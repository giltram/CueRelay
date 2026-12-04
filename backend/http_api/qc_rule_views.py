"""Session/CSRF/account-bound adapters for independently versioned QC rules."""
from organizations import qc_rules as organizations
from projects import qc_rules as projects
from projects.services import read_project
from .project_views import project_endpoint
from .identity_views import payload, error


def write(operation, request, *ids):
    try:
        return {'qc_rules': operation(request.user, *ids, **payload(request, ['version', 'rules']))}
    except organizations.QcRulesConflict as failure:
        return error('qc_rules_conflict', failure.args[0], 409)


@project_endpoint(['GET', 'PUT'])
def organization_rules(request, organization_id):
    if request.method == 'GET':
        return {'qc_rules': organizations.read_rules(request.user, organization_id)}
    return write(organizations.replace_rules, request, organization_id)


@project_endpoint(['GET', 'PUT'])
def project_rules(request, organization_id, project_id):
    if request.method == 'GET':
        project, _ = read_project(request.user, organization_id, project_id)
        return {'qc_rules': organizations.rules_data(project)}
    return write(projects.replace_rules, request, organization_id, project_id)
