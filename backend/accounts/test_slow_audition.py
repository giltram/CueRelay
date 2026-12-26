from django.core.exceptions import ValidationError
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TestCase, TransactionTestCase
from accounts.models import User, PersonalSettings
from accounts.services import settings_for, save_settings, SLOW_AUDITION_RATES


class SlowAuditionSettingsTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('slow-listener')
        self.other = User.objects.create_user('other-listener')

    def test_default_validation_partial_updates_and_account_isolation(self):
        self.assertEqual(settings_for(self.user)['slow_audition_rate'], .75)
        self.assertFalse(PersonalSettings.objects.filter(user=self.user).exists())
        for rate in SLOW_AUDITION_RATES:
            self.assertEqual(save_settings(self.user, {'slow_audition_rate': rate})['slow_audition_rate'], rate)
        save_settings(self.user, {'audio_display_mode': 'waveform', 'shortcut_overrides': {'commit': ['KeyR']}})
        self.assertEqual(settings_for(self.user)['slow_audition_rate'], .9)
        for invalid in (True, False, None, '0.75', .4, 1, float('nan'), [], {}):
            with self.subTest(invalid=invalid), self.assertRaises(ValidationError):
                save_settings(self.user, {'slow_audition_rate': invalid, 'audio_display_mode': 'spectrum'})
            self.assertEqual(settings_for(self.user)['audio_display_mode'], 'waveform')
            self.assertEqual(settings_for(self.user)['slow_audition_rate'], .9)
        self.assertEqual(settings_for(self.other)['slow_audition_rate'], .75)

    def test_http_partial_patch_and_get(self):
        self.client.force_login(self.user)
        self.assertEqual(self.client.patch('/api/me/settings', {'slow_audition_rate': .7}, content_type='application/json').status_code, 200)
        self.assertEqual(self.client.get('/api/me/settings').json()['slow_audition_rate'], .7)
        rejected = self.client.patch('/api/me/settings', {'slow_audition_rate': .5}, content_type='application/json', HTTP_X_CUERELAY_USER=str(self.other.pk))
        self.assertEqual(rejected.status_code, 409)
        self.assertEqual(settings_for(self.user)['slow_audition_rate'], .7)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get('/api/me/settings').json()['slow_audition_rate'], .75)


class SlowAuditionMigrationTests(TransactionTestCase):
    def test_old_account_keeps_overrides_and_gets_default_without_touching_timestamp(self):
        executor = MigrationExecutor(connection)
        latest = executor.loader.graph.leaf_nodes()
        try:
            executor.migrate([('accounts', '0010_personalsettings_show_auto_timing')])
            current = MigrationExecutor(connection)
            apps = current.loader.project_state(list(current.loader.applied_migrations)).apps
            user = apps.get_model('accounts', 'User').objects.create(username='old-slow-listener')
            old = apps.get_model('accounts', 'PersonalSettings').objects.create(user_id=user.pk, audio_display_mode='waveform', shortcut_overrides={'split-text': ['Shift+KeyS']})
            executor = MigrationExecutor(connection)
            executor.migrate(latest)
            after = executor.loader.project_state(latest).apps.get_model('accounts', 'PersonalSettings').objects.get(pk=user.pk)
            self.assertEqual(after.slow_audition_rate, .75)
            self.assertEqual(after.shortcut_overrides, old.shortcut_overrides)
            self.assertEqual(after.audio_display_mode, 'waveform')
            self.assertEqual(after.updated_at, old.updated_at)
        finally:
            MigrationExecutor(connection).migrate(latest)
