"""Project-owned snapshots and glossary import for the upper settings coordinator."""
from copy import deepcopy
from django.db import transaction
from glossary import settings_transfer as glossary_transfer
from glossary.services import copy_table
from .models import Project
from .services import organization_for, require_active
from . import glossary_services


def lock_project(actor, organization_id, project_id, *, write=False):
    """Caller holds an atomic transaction; retain User -> Organization -> Project."""
    org, _ = organization_for(actor, organization_id, lock=True)
    project = Project.objects.select_for_update().get(pk=project_id, organization=org)
    if write:
        require_active(project)
    return project


def glossary_snapshot(actor, project):
    table = glossary_services.effective_table(actor, project)
    return {
        'association_version': project.glossary_version,
        'table_id': table['id'] if table else None,
        'uses_organization_default': project.glossary_id is None,
        'needs_project_copy': project.glossary_id is None or (table is not None and glossary_services.project_count(project.organization_id, table) > 1),
        'entries': glossary_transfer.snapshot(actor, project.organization_id, table['id']) if table else [],
    }


@transaction.atomic
def import_glossary(actor, organization_id, project_id, entries):
    project = glossary_services.context_project(actor, organization_id, project_id, write=True, permission='edit_project_glossary')
    table = glossary_services.effective_table(actor, project)
    if project.glossary_id is None:
        glossary_services.change_association(actor, organization_id, project_id,
            association_version=project.glossary_version, glossary_id=table['id'] if table else None, fork=True)
        project.refresh_from_db()
    elif glossary_services.project_count(organization_id, table) > 1:
        # Legacy shared tables must not turn a project import into changes to
        # other projects. The project module alone owns the new association.
        copied = copy_table(actor, organization_id, table['id'], project.name)
        project.glossary_id = copied['id']
        project.glossary_version += 1
        project.save(update_fields=['glossary', 'glossary_version'])
    return glossary_transfer.merge_entries(actor, organization_id, project.glossary_id, entries)


def style_values(project):
    return [{'name': row['name'], 'fields': deepcopy(row['fields'])} for row in project.document['styles']]
