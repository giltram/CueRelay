from django.db import migrations


def add_rule(apps, schema_editor):
    Resource = apps.get_model('organizations', 'Organization')
    alias = schema_editor.connection.alias
    for resource in Resource.objects.using(alias).all().iterator():
        if 'redundant-break' not in resource.qc_rules['enabled']:
            resource.qc_rules = {**resource.qc_rules, 'enabled': {**resource.qc_rules['enabled'], 'redundant-break': False}}
            resource.save(using=alias, update_fields=['qc_rules'])


def remove_rule(apps, schema_editor):
    Resource = apps.get_model('organizations', 'Organization')
    alias = schema_editor.connection.alias
    for resource in Resource.objects.using(alias).all().iterator():
        enabled = {key: value for key, value in resource.qc_rules['enabled'].items() if key != 'redundant-break'}
        resource.qc_rules = {**resource.qc_rules, 'enabled': enabled}
        resource.save(using=alias, update_fields=['qc_rules'])


class Migration(migrations.Migration):
    dependencies = [('organizations', '0007_qc_length_weights')]
    operations = [migrations.RunPython(add_rule, remove_rule)]
