from django.db import migrations


DEFAULT_PAIRS = ['()', '[]', '（）', '【】', '「」', '『』', '“”', '""']


def add_pairs(apps, schema_editor):
    Project = apps.get_model('projects', 'Project')
    for project in Project.objects.using(schema_editor.connection.alias).all().iterator():
        if 'punctuationPairs' not in project.qc_rules:
            project.qc_rules = {**project.qc_rules, 'punctuationPairs': list(DEFAULT_PAIRS)}
            project.save(using=schema_editor.connection.alias, update_fields=['qc_rules'])


def remove_pairs(apps, schema_editor):
    Project = apps.get_model('projects', 'Project')
    for project in Project.objects.using(schema_editor.connection.alias).all().iterator():
        rules = dict(project.qc_rules)
        rules.pop('punctuationPairs', None)
        project.qc_rules = rules
        project.save(using=schema_editor.connection.alias, update_fields=['qc_rules'])


class Migration(migrations.Migration):
    dependencies = [('projects', '0007_project_qc_rules_project_qc_rules_version')]
    operations = [migrations.RunPython(add_pairs, remove_pairs)]
