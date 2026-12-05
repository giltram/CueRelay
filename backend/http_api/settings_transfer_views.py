"""Session/CSRF/account guarded settings transfer endpoints."""
from functools import wraps
from application import settings_transfer
from glossary.services import GlossaryConflict
from organizations.style_templates import TemplateConflict
from organizations.qc_rules import QcRulesConflict
from organizations.speaker_rules import SpeakerRulesConflict
from organizations.permissions import PermissionConflict
from .identity_views import payload, error
from .project_views import project_endpoint


def transfer_endpoint(methods):
    def decorate(function):
        @project_endpoint(methods)
        @wraps(function)
        def view(*args, **kwargs):
            try:
                return function(*args, **kwargs)
            except settings_transfer.TransferConflict as failure:
                return error('settings_transfer_conflict', failure.args[0], 409)
            except (GlossaryConflict, TemplateConflict, QcRulesConflict, SpeakerRulesConflict, PermissionConflict) as failure:
                from message_contracts import localized
                message = getattr(failure, 'message', None) or (failure.args[0] if failure.args else
                    localized('settingsTransfer.conflict', '设置已变化或预览已过期，请重新选择文件并核对后导入。'))
                return error('settings_transfer_conflict', message, 409)
        return view
    return decorate


def arguments(organization_id, project_id):
    return {'scope': 'project' if project_id is not None else 'organization' if organization_id is not None else 'personal',
            'organization_id': organization_id, 'project_id': project_id}


@transfer_endpoint(['GET'])
def export(request, organization_id=None, project_id=None):
    return {'bundle': settings_transfer.export_settings(request.user, **arguments(organization_id, project_id))}


@transfer_endpoint(['POST'])
def preview(request, organization_id=None, project_id=None):
    return settings_transfer.preview_settings(request.user, **arguments(organization_id, project_id), **payload(request, ['bundle']))


@transfer_endpoint(['POST'])
def apply(request, organization_id=None, project_id=None):
    return settings_transfer.import_settings(request.user, **arguments(organization_id, project_id),
                                            **payload(request, ['bundle', 'sections', 'token']))
