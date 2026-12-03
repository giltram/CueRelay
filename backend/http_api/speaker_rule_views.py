"""Session/CSRF/account-bound adapters for independently versioned speaker rules."""
from organizations import speaker_rules as organizations
from projects import speaker_rules as projects
from projects.services import read_project
from .project_views import project_endpoint
from .identity_views import payload, error


def write(operation, request, *ids):
    try:
        return {'speaker_rules': operation(request.user, *ids, **payload(request, ['version', 'rules']))}
    except organizations.SpeakerRulesConflict as failure:
        return error('speaker_rules_conflict', failure.args[0], 409)


@project_endpoint(['GET', 'PUT'])
def organization_rules(request, organization_id):
    if request.method == 'GET':
        return {'speaker_rules': organizations.read_rules(request.user, organization_id)}
    return write(organizations.replace_rules, request, organization_id)


@project_endpoint(['GET', 'PUT'])
def project_rules(request, organization_id, project_id):
    if request.method == 'GET':
        project, _ = read_project(request.user, organization_id, project_id)
        return {'speaker_rules': organizations.rules_data(project)}
    return write(projects.replace_rules, request, organization_id, project_id)
