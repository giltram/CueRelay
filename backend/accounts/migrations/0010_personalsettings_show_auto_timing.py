from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('accounts', '0009_personalsettings_show_video_keyframes')]
    operations = [migrations.AddField(
        model_name='personalsettings', name='show_auto_timing',
        field=models.BooleanField(default=False),
    )]
