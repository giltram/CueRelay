"""Consistent snapshots and current abilities, called under the coordinator's locks."""
from copy import deepcopy
from accounts import services as accounts
from organizations import services as organizations, style_templates
from organizations.qc_rules import rules_data as qc_data
from organizations.speaker_rules import rules_data as speaker_data
from glossary import services as glossary, settings_transfer as glossary_transfer
from projects import settings_transfer as project_transfer
from .format import PERSONAL_FIELDS


def personal_snapshot(actor):
    settings = accounts.settings_for(actor)
    return {key: {field: settings[field] for field in fields} for key, fields in PERSONAL_FIELDS.items()}


def organization_snapshot(actor, org, manager):
    table = glossary.organization_table(actor, org.pk)
    state = {
        'qc': qc_data(org), 'speakers': speaker_data(org),
        'templates': style_templates.list_templates(actor, org.pk),
        'glossary': {'table_id': table['id'] if table else None,
                     'entries': glossary_transfer.snapshot(actor, org.pk, table['id']) if table else []},
    }
    if manager:
        state['permissions'] = organizations.read_permissions(actor, org.pk)
    return state


def project_snapshot(actor, project):
    return {
        'qc': qc_data(project), 'speakers': speaker_data(project),
        'styles': {'revision': project.revision, 'values': project_transfer.style_values(project)},
        'script': {'revision': project.revision, 'value': deepcopy(project.document['script'])},
        'glossary': project_transfer.glossary_snapshot(actor, project),
    }


def portable_sections(scope, state):
    if scope == 'personal':
        return deepcopy(state)
    result = {'qc': state['qc']['rules'], 'speakers': state['speakers']['rules'],
              'glossary': [glossary_transfer.portable_entry(row) for row in state['glossary']['entries']]}
    if scope == 'organization':
        result['templates'] = [{key: row[key] for key in ('name', 'fields', 'reference', 'source_label')}
                               for row in state['templates']]
        if 'permissions' in state:
            result['permissions'] = state['permissions']['permissions']
    else:
        result['styles'] = state['styles']['values']
        result['script'] = state['script']['value']
    return deepcopy(result)


def abilities(scope, actor, org, project, manager, state, incoming):
    if scope == 'personal':
        return dict.fromkeys(incoming, True)
    permissions = organizations.effective_permissions(actor, org)
    if scope == 'organization':
        known = {row['name'] for row in state['templates']}
        templates = incoming.get('templates', [])
        return {
            'qc': manager, 'speakers': manager, 'permissions': manager,
            'glossary': permissions['edit_organization_glossary'],
            'templates': (all(permissions['edit_style_template'] if row['name'] in known else permissions['create_style_template']
                              for row in templates)),
        }
    active = project.status == 'active'
    return {'qc': active, 'speakers': active,
            'styles': active and permissions['manage_project_styles'],
            'script': active and permissions['manage_project_styles'],
            'glossary': active and permissions['edit_project_glossary']
                and (not state['glossary']['needs_project_copy'] or permissions['fork_project_glossary'])}
