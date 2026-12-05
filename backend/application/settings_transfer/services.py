"""Atomic read/preview/apply orchestration through public business interfaces."""
from django.core import signing
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone
from accounts.models import User
from accounts import services as accounts
from organizations.models import Organization
from organizations import services as organizations, style_templates, qc_rules, speaker_rules
from glossary import services as glossary, settings_transfer as glossary_transfer
from projects import settings_transfer as project_transfer
from projects import qc_rules as project_qc, speaker_rules as project_speakers
from projects.style_services import import_settings_styles
from ass_format import merge_settings_styles
from message_contracts import localized
from .format import validate_bundle, check_size, fingerprint, SCOPE_SECTIONS, invalid
from .snapshots import personal_snapshot, organization_snapshot, project_snapshot, portable_sections, abilities

SALT = 'cuerelay.settings-transfer.v1'


class TransferConflict(Exception):
    pass


def conflict():
    raise TransferConflict(localized('settingsTransfer.conflict', '设置已变化或预览已过期，请重新选择文件并核对后导入。'))


def context(actor, scope, organization_id, project_id, *, write=False):
    actor = User.objects.select_for_update().get(pk=actor.pk, is_active=True)
    if scope not in SCOPE_SECTIONS:
        invalid()
    if scope == 'personal':
        return actor, None, None, False, personal_snapshot(actor)
    org = Organization.objects.select_for_update().get(pk=organization_id)
    role = organizations.require_access(actor, org)
    manager = actor.is_superuser or role == 'organizer'
    if scope == 'organization':
        return actor, org, None, manager, organization_snapshot(actor, org, manager)
    project = project_transfer.lock_project(actor, organization_id, project_id, write=write)
    return actor, org, project, manager, project_snapshot(actor, project)


def binding(actor, scope, organization_id, project_id):
    return [actor.pk, scope, organization_id, project_id]


@transaction.atomic
def export_settings(actor, scope, organization_id=None, project_id=None):
    actor, org, project, manager, state = context(actor, scope, organization_id, project_id)
    bundle = {'format': 'cuerelay-settings', 'version': 1, 'scope': scope,
              'exported_at': timezone.now().isoformat(), 'sections': portable_sections(scope, state)}
    check_size(bundle)
    return bundle


def changes(key, incoming, current):
    if key in ('styles', 'templates', 'glossary'):
        identity = glossary_transfer.entry_key if key == 'glossary' else lambda row: row['name']
        existing = {identity(row): row for row in current}
        added = sum(identity(row) not in existing for row in incoming)
        updated = sum(identity(row) in existing and row != existing[identity(row)] for row in incoming)
        return {'added': added, 'updated': updated, 'unchanged': len(incoming) - added - updated}
    return {'changed': incoming != current}


@transaction.atomic
def preview_settings(actor, scope, bundle, organization_id=None, project_id=None):
    incoming = validate_bundle(bundle, scope)
    actor, org, project, manager, state = context(actor, scope, organization_id, project_id)
    allowed = abilities(scope, actor, org, project, manager, state, incoming)
    current = portable_sections(scope, state)
    # Validate each available group against the target without side effects.
    if scope == 'project' and (('styles' in incoming and allowed['styles']) or ('script' in incoming and allowed['script'])):
        merge_settings_styles(project.document,
            incoming.get('styles') if allowed['styles'] else None,
            incoming.get('script') if allowed['script'] else None)
    if scope == 'organization' and allowed['templates']:
        names = {row['name'] for row in current['templates']} | {row['name'] for row in incoming.get('templates', [])}
        if len(names) > 1000:
            raise ValidationError(localized('server.anOrganizationCanHaveAtMost1000Templates', '当前组织最多保存 1000 个模板。'))
    sections = []
    for key, value in incoming.items():
        item = {'key': key, 'allowed': allowed.get(key, False)}
        if key == 'glossary' and item['allowed']:
            conflicts = glossary_transfer.conflicting_originals(value, current[key])
            if conflicts:
                item.update(allowed=False, conflicting_originals=conflicts[:10])
        if item['allowed']:
            item.update(changes(key, value, current[key]))
        if key == 'glossary' and project is not None:
            item['creates_project_copy'] = state['glossary']['needs_project_copy']
        sections.append(item)
    token = signing.dumps({'target': binding(actor, scope, organization_id, project_id),
                           'file': fingerprint(bundle), 'state': {key: fingerprint(value) for key, value in state.items()}},
                          salt=SALT, compress=True)
    return {'token': token, 'sections': sections}


def merge_templates(actor, organization_id, incoming, current):
    existing = {row['name']: row for row in current}
    for value in incoming:
        row = existing.get(value['name'])
        if row:
            style_templates.update_template(actor, organization_id, row['id'], revision=row['revision'], **value)
        else:
            style_templates.create_template(actor, organization_id, **value)


@transaction.atomic
def import_settings(actor, scope, bundle, sections, token, organization_id=None, project_id=None):
    incoming = validate_bundle(bundle, scope)
    if (not isinstance(sections, list) or not sections or any(not isinstance(key, str) for key in sections)
            or len(set(sections)) != len(sections) or not set(sections) <= set(incoming) or not isinstance(token, str)):
        invalid()
    try:
        proof = signing.loads(token, salt=SALT, max_age=900)
    except signing.BadSignature:
        conflict()
    actor, org, project, manager, state = context(actor, scope, organization_id, project_id, write=True)
    if proof.get('target') != binding(actor, scope, organization_id, project_id) or proof.get('file') != fingerprint(bundle):
        conflict()
    allowed = abilities(scope, actor, org, project, manager, state, incoming)
    if any(not allowed.get(key, False) for key in sections):
        raise PermissionDenied
    if any(proof.get('state', {}).get(key) != fingerprint(state[key]) for key in sections):
        conflict()
    selected = {key: incoming[key] for key in sections}
    personal = None
    if scope == 'personal':
        changeset = {field: value for group in selected.values() for field, value in group.items()}
        saved = accounts.save_settings(actor, changeset)
        personal = {field: saved[field] for field in changeset}
    else:
        ids = (org.pk,) if project is None else (org.pk, project.pk)
        if 'qc' in selected:
            operation = qc_rules.replace_rules if project is None else project_qc.replace_rules
            operation(actor, *ids, version=state['qc']['version'], rules=selected['qc'])
        if 'speakers' in selected:
            operation = speaker_rules.replace_rules if project is None else project_speakers.replace_rules
            operation(actor, *ids, version=state['speakers']['version'], rules=selected['speakers'])
        if 'templates' in selected:
            merge_templates(actor, org.pk, selected['templates'], state['templates'])
        if 'styles' in selected or 'script' in selected:
            import_settings_styles(actor, org.pk, project.pk, revision=project.revision,
                                   styles=selected.get('styles'), script=selected.get('script'))
        if 'glossary' in selected:
            if project is None:
                table = glossary.organization_table(actor, org.pk, create=True)
                glossary_transfer.merge_entries(actor, org.pk, table['id'], selected['glossary'])
            else:
                project_transfer.import_glossary(actor, org.pk, project.pk, selected['glossary'])
        # Identity authority is fixed. Updating business defaults comes last and
        # never authorizes any other group in this same import.
        if 'permissions' in selected:
            organizations.save_permissions(actor, org.pk, permissions=selected['permissions'], revision=state['permissions']['revision'])
    return {'sections': sections, 'personal': personal}
