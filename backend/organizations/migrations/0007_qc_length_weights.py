from django.db import migrations


# Frozen defaults: future system defaults must not rewrite this migration.
DEFAULT_WEIGHTS = {'fullWidthCharacterWeight': 1, 'halfWidthCharacterWeight': 0.5}


def add_weights(apps, schema_editor):
    Resource = apps.get_model('organizations', 'Organization')
    alias = schema_editor.connection.alias
    for resource in Resource.objects.using(alias).all().iterator():
        thresholds = resource.qc_rules['thresholds']
        if any(key not in thresholds for key in DEFAULT_WEIGHTS):
            resource.qc_rules = {**resource.qc_rules, 'thresholds': {**DEFAULT_WEIGHTS, **thresholds}}
            resource.save(using=alias, update_fields=['qc_rules'])


def remove_weights(apps, schema_editor):
    Resource = apps.get_model('organizations', 'Organization')
    alias = schema_editor.connection.alias
    for resource in Resource.objects.using(alias).all().iterator():
        thresholds = {key: value for key, value in resource.qc_rules['thresholds'].items() if key not in DEFAULT_WEIGHTS}
        resource.qc_rules = {**resource.qc_rules, 'thresholds': thresholds}
        resource.save(using=alias, update_fields=['qc_rules'])


class Migration(migrations.Migration):
    dependencies = [('organizations', '0006_qc_punctuation_pairs')]
    operations = [migrations.RunPython(add_weights, remove_weights)]
