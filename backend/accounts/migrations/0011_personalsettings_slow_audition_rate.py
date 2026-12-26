from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('accounts', '0010_personalsettings_show_auto_timing')]
    operations = [
        migrations.AddField(model_name='personalsettings', name='slow_audition_rate', field=models.FloatField(default=0.75)),
        migrations.AddConstraint(model_name='personalsettings', constraint=models.CheckConstraint(
            condition=models.Q(slow_audition_rate__in=[0.5, 0.6, 0.7, 0.75, 0.8, 0.9]), name='accounts_valid_slow_audition_rate')),
    ]
