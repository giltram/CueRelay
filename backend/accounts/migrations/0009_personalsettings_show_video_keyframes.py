from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('accounts', '0008_personalsettings_show_keyframes')]
    operations = [migrations.AddField(
        model_name='personalsettings', name='show_video_keyframes',
        field=models.BooleanField(default=True),
    )]
