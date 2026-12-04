from django.db import migrations


DEFAULT_PAIRS = ['()', '[]', '（）', '【】', '「」', '『』', '“”', '""']


def add_pairs(apps, schema_editor):
    Organization = apps.get_model('organizations', 'Organization')
    for organization in Organization.objects.using(schema_editor.connection.alias).all().iterator():
        if 'punctuationPairs' not in organization.qc_rules:
            organization.qc_rules = {**organization.qc_rules, 'punctuationPairs': list(DEFAULT_PAIRS)}
            organization.save(using=schema_editor.connection.alias, update_fields=['qc_rules'])


def remove_pairs(apps, schema_editor):
    Organization = apps.get_model('organizations', 'Organization')
    for organization in Organization.objects.using(schema_editor.connection.alias).all().iterator():
        rules = dict(organization.qc_rules)
        rules.pop('punctuationPairs', None)
        organization.qc_rules = rules
        organization.save(using=schema_editor.connection.alias, update_fields=['qc_rules'])


class Migration(migrations.Migration):
    dependencies = [('organizations', '0005_organization_qc_rules_organization_qc_rules_version')]
    operations = [migrations.RunPython(add_pairs, remove_pairs)]
