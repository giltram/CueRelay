from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('accounts', '0007_personalsettings_language_preference')]
    operations = [migrations.AddField(
        model_name='personalsettings', name='show_keyframes',
        field=models.BooleanField(default=True),
    )]
