"""Session JSON boundary. Django CSRF middleware protects anonymous writes too."""
from message_contracts import localized, wire_messages, Message
import json
from functools import wraps
from uuid import uuid4
from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.core.exceptions import ObjectDoesNotExist, PermissionDenied, ValidationError, RequestDataTooBig
from django.http import JsonResponse, HttpResponse
from django.middleware.csrf import get_token
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters, sensitive_variables
from accounts import services as accounts
from organizations import services as organizations
from organizations.models import Organization, OrganizationMembership as Membership
from .session_middleware import observe_session_user


def error(code, message, status, details=None):
    value = {'code': code, 'message': message}
    if details is not None:
        value['details'] = details
    response = JsonResponse(wire_messages({'error': value}), status=status)
    response.diagnostic_code = code
    return response


def validation_detail(item):
    value = wire_messages({'message': item.message, 'params': item.params or {}})
    if 'reason' not in value and str(item.code).startswith('password_'):
        value['reason'] = 'password.' + item.code
    return value


@never_cache
def csrf_failure(request, reason=''):
    return error('csrf_failed', localized('server.securityCheckFailedRefreshSessionInformationBeforeRetrying', '安全校验失败，请重试前刷新会话信息。', {}), 403)


def endpoint(methods, anonymous=False):
    def decorate(function):
        @never_cache
        @wraps(function)
        def view(request, *args, **kwargs):
            if request.method not in methods:
                return error('method_not_allowed', localized('server.unsupportedRequestMethod', '不支持的请求方法。', {}), 405)
            if not anonymous and (not request.user.is_authenticated or not request.user.is_active):
                return error('authentication_required', localized('server.signInAgainYourCurrentEditsHaveBeenKept', '请重新登录，当前编辑内容已保留。', {}), 401)
            expected_user = request.headers.get('X-CueRelay-User')
            if not anonymous and expected_user and expected_user != str(request.user.pk):
                return error('account_changed', localized('server.anotherTabChangedAccountsHandleYourLocalDraftBefore', '其他标签页已切换账号，请处理本地稿件后重新登录。', {}), 409)
            try:
                result = function(request, *args, **kwargs)
                return result if isinstance(result, HttpResponse) else JsonResponse(result)
            except PermissionDenied as exception:
                return error('permission_denied', exception.args[0] if exception.args and isinstance(exception.args[0], Message) else localized('server.youDoNotHavePermissionForThisOrganizationOperation', '没有此组织的操作权限。', {}), 403)
            except ObjectDoesNotExist:
                return error('not_found', localized('server.recordNotFound', '记录不存在。', {}), 404)
            except ValidationError as exception:
                groups = exception.error_dict.values() if hasattr(exception, 'error_dict') else [exception.error_list]
                details = [validation_detail(item) for group in groups for item in group]
                return error('invalid_request', '；'.join(exception.messages), 400, details=details)
            except RequestDataTooBig:
                return error('too_large', localized('server.requestBodyIsTooLargeDetail', '请求体过大。', {}), 413)
        return view
    return decorate


def payload(request, fields, partial=False):
    if request.content_type != 'application/json':
        raise ValidationError(localized('server.useAJsonRequest', '请使用 JSON 请求。', {}))
    try:
        value = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        raise ValidationError(localized('server.invalidJson', '无效的 JSON。', {}))
    if not isinstance(value, dict):
        raise ValidationError(localized('server.submitAJsonObject', '请提交 JSON 对象。', {}))
    actual, allowed = set(value), set(fields)
    if (partial and (not actual or not actual <= allowed)) or (not partial and actual != allowed):
        raise ValidationError(localized('server.onlyTheseFieldsAreAcceptedValue', '仅接受字段：{{v0}}', {'v0': ', '.join(fields)}))
    return value


def string(value, max_length=150):
    if not isinstance(value, str) or len(value) > max_length:
        raise ValidationError(localized('server.invalidFieldTypeOrLength', '字段类型或长度无效。', {}))
    try:
        value.encode()
    except UnicodeError:
        raise ValidationError(localized('server.invalidFieldEncoding', '字段编码无效。', {}))
    return value


DIAGNOSTIC_GENERATION_COOKIE = 'cuerelay_diagnostic_generation'
DIAGNOSTIC_GENERATION_HEADER = 'X-CueRelay-Diagnostic-Generation'
LEGACY_DIAGNOSTIC_COOKIE = 'cuerelay_diagnostic_identity'


def session_response(request, user, *, identity_changed=False):
    response = JsonResponse({'user': accounts.safe_user(user) if user is not None else None, 'csrf_token': get_token(request)})
    if identity_changed:
        # Only explicit auth transitions write this cookie. The browser applies
        # Set-Cookie before JavaScript can discard a stale session observation.
        generation = uuid4().hex
        max_age = None if request.session.get_expire_at_browser_close() else request.session.get_expiry_age()
        response.set_cookie(DIAGNOSTIC_GENERATION_COOKIE, generation,
                            max_age=max_age, secure=settings.SESSION_COOKIE_SECURE, samesite='Lax')
        response.headers[DIAGNOSTIC_GENERATION_HEADER] = generation
        if LEGACY_DIAGNOSTIC_COOKIE in request.COOKIES:
            response.delete_cookie(LEGACY_DIAGNOSTIC_COOKIE, samesite='Lax')
    return response


@endpoint(['GET'], anonymous=True)
def session(request):
    user = observe_session_user(request)
    response = session_response(request, user if user.is_authenticated else None)
    # Django would otherwise expire a stale session cookie in this response.
    # Its headers may reach the browser after a different account signs in.
    response.session_cookie_read_only = True
    return response


@endpoint(['POST'], anonymous=True)
@sensitive_post_parameters()
@sensitive_variables()
def sign_in(request):
    data = payload(request, ['username', 'password'])
    username = string(data['username'])
    password = string(data['password'], settings.ACCOUNT_PASSWORD_MAX_LENGTH)
    user = authenticate(request, username=username, password=password)
    if user is None:
        return error('invalid_credentials', localized('server.incorrectUsernameOrPassword', '用户名或密码不正确。', {}), 401)
    login(request, user)
    return session_response(request, user, identity_changed=True)


@endpoint(['POST'])
def sign_out(request):
    payload(request, [])
    logout(request)
    return session_response(request, None, identity_changed=True)


@endpoint(['GET'])
def me(request):
    return {'user': accounts.safe_user(request.user)}


@endpoint(['POST'])
@sensitive_post_parameters()
@sensitive_variables()
def password(request):
    data = payload(request, ['old_password', 'new_password', 'new_password_confirmation'])
    new_password = string(data['new_password'], settings.ACCOUNT_PASSWORD_MAX_LENGTH)
    confirmation = string(data['new_password_confirmation'], settings.ACCOUNT_PASSWORD_MAX_LENGTH)
    if new_password != confirmation:
        raise ValidationError(localized('server.theNewPasswordsDoNotMatch', '两次输入的新密码不一致。', {}))
    accounts.change_password(request, string(data['old_password'], settings.ACCOUNT_PASSWORD_MAX_LENGTH),
                             new_password)
    return {'csrf_token': get_token(request)}


@endpoint(['GET', 'PATCH'])
def personal_settings(request):
    if request.method == 'PATCH':
        return accounts.save_settings(request.user, payload(request, ['shortcut_overrides', 'slow_audition_rate', 'audio_display_mode', 'mouse_sets_cue_boundary', 'language_preference', 'show_keyframes', 'show_video_keyframes', 'show_auto_timing'], partial=True))
    return accounts.settings_for(request.user)


@endpoint(['POST'])
def acknowledge_handbook(request):
    payload(request, [])
    return accounts.acknowledge_handbook(request.user)


def organization_data(org, actor):
    role = Membership.objects.filter(organization=org, user=actor).values_list('role', flat=True).first()
    return {'id': org.pk, 'name': org.name, 'role': role, 'can_manage': actor.is_superuser or role == 'organizer',
            'effective_permissions': organizations.effective_permissions(actor, org)}


def member_data(member):
    return {'id': member.pk, 'username': member.user.username,
            'role': member.role, 'is_active': member.user.is_active, 'user_id': member.user_id}


@endpoint(['GET'])
def organization_list(request):
    query = Organization.objects.all() if request.user.is_superuser else Organization.objects.filter(memberships__user=request.user)
    return {'organizations': [organization_data(org, request.user) for org in query.order_by('id')]}


def accessible(request, organization_id, manage=False):
    org = Organization.objects.get(pk=organization_id)
    organizations.require_access(request.user, org, manage)
    return org


@endpoint(['GET', 'PATCH'])
def organization_detail(request, organization_id):
    org = accessible(request, organization_id)
    if request.method == 'PATCH':
        org = organizations.rename_organization(request.user, organization_id, payload(request, ['name'])['name'])
    return {'organization': organization_data(org, request.user)}


@endpoint(['GET', 'POST'])
def members(request, organization_id):
    org = accessible(request, organization_id, request.method == 'POST')
    if request.method == 'POST':
        username = string(payload(request, ['username'])['username'])
        organizations.add_member(request.user, organization_id, username)
    return {'members': [member_data(member) for member in org.memberships.select_related('user').order_by('id')]}


@endpoint(['PATCH', 'DELETE'])
def member(request, organization_id, membership_id):
    accessible(request, organization_id, True)
    if request.method == 'PATCH':
        role = payload(request, ['role'])['role']
        if role not in ['organizer', 'member']:
            raise ValidationError(localized('server.invalidOrganizationRole', '无效的组织角色。', {}))
        organizations.change_member(request.user, organization_id, membership_id, role=role)
    else:
        payload(request, [])
        organizations.change_member(request.user, organization_id, membership_id)
    return {'ok': True}


@endpoint(['POST'])
def leave(request, organization_id):
    accessible(request, organization_id)
    payload(request, [])
    organizations.change_member(request.user, organization_id, leave=True)
    return {'ok': True}


@endpoint(['GET', 'PUT'])
def member_permissions(request, organization_id):
    if request.method == 'GET':
        return organizations.read_permissions(request.user, organization_id)
    # Authorization precedes parsing, and is rechecked within the write lock.
    accessible(request, organization_id, True)
    try:
        return organizations.save_permissions(request.user, organization_id, **payload(request, ['permissions', 'revision']))
    except organizations.PermissionConflict as failure:
        return error('permissions_conflict', failure.args[0], 409)
