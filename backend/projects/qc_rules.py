"""Project-owned QC rules; all current members may configure active projects."""
from django.db import transaction
from organizations.qc_rules import validate_rules, rules_data, check_version, retain_optional_fields
from .models import Project
from .services import organization_for, require_active


@transaction.atomic
def replace_rules(actor, organization_id, project_id, *, version, rules):
    rules = validate_rules(rules)
    org, _ = organization_for(actor, organization_id, lock=True)
    project = Project.objects.select_for_update().get(pk=project_id, organization=org)
    require_active(project)
    check_version(project, version)
    retain_optional_fields(rules, project.qc_rules)
    if project.qc_rules != rules:
        project.qc_rules = rules
        project.qc_rules_version += 1
        project.save(update_fields=['qc_rules', 'qc_rules_version'])
    return rules_data(project)
