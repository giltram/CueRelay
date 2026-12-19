from django.contrib import admin
from django.contrib.sessions.models import Session
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.test import Client, TestCase
from django.utils import timezone
from accounts.models import User, PersonalSettings
from application.identity_admin import save_account
from http_api.identity_views import DIAGNOSTIC_GENERATION_COOKIE, DIAGNOSTIC_GENERATION_HEADER, LEGACY_DIAGNOSTIC_COOKIE
from organizations.models import Organization, OrganizationMembership as Membership
from organizations.services import create_organization, add_member, change_member

PASSWORD = 'test-only-long-password-927!'


class IdentityTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('alice', password=PASSWORD)
        self.other = User.objects.create_user('bob', password=PASSWORD)
        self.dev = User.objects.create_superuser('dev', password=PASSWORD)
        self.client = Client(enforce_csrf_checks=True)
        self.client.get('/api/auth/session')

    def send(self, path, data=None, method='POST', client=None):
        client = client or self.client
        return getattr(client, method.lower())('/api' + path, data or {}, content_type='application/json',
                                              HTTP_X_CSRFTOKEN=client.cookies['csrftoken'].value)

    def login(self, user=None, client=None):
        return self.send('/auth/login', {'username': (user or self.user).username, 'password': PASSWORD}, client=client)

    def test_real_csrf_anonymous_login_and_rotation(self):
        token = self.client.cookies['csrftoken'].value
        for header in [{}, {'HTTP_X_CSRFTOKEN': 'x' * 32}]:
            response = self.client.post('/api/auth/login', {'username': 'alice', 'password': PASSWORD}, content_type='application/json', **header)
            self.assertEqual(response.status_code, 403)
            self.assertEqual(response.json()['error']['code'], 'csrf_failed')
        result = self.login()
        self.assertEqual(result.status_code, 200)
        self.assertNotEqual(token, self.client.cookies['csrftoken'].value)
        self.assertTrue(self.client.cookies['sessionid']['httponly'])
        self.assertNotIn('password', result.json()['user'])
        self.assertEqual(self.client.get('/api/auth/session').json()['user'], {'id': self.user.pk, 'username': 'alice', 'is_dev': False})
        self.assertEqual(self.client.get('/api/auth/logout').status_code, 405)
        self.assertEqual(self.send('/auth/logout').status_code, 200)
        self.assertIsNone(self.client.get('/api/auth/session').json()['user'])
        self.assertEqual(self.client.get('/api/me/settings').json()['error']['code'], 'authentication_required')

    def test_invalid_credentials_limit_and_inactive_session(self):
        for username in ['missing', 'alice']:
            response = self.send('/auth/login', {'username': username, 'password': 'wrong'})
            self.assertEqual(response.json()['error']['code'], 'invalid_credentials')
        self.login()
        self.user.is_active = False
        save_account(self.user)
        self.assertEqual(self.client.get('/api/organizations').status_code, 401)
        self.assertIsNone(self.client.get('/api/auth/session').json()['user'])
        for _ in range(10):
            self.send('/auth/login', {'username': 'alice', 'password': 'wrong'})
        self.assertEqual(self.send('/auth/login', {'username': 'alice', 'password': PASSWORD}).status_code, 429)

    def test_diagnostic_generation_rotates_without_exposing_the_session_credential(self):
        self.assertNotIn(DIAGNOSTIC_GENERATION_COOKIE, self.client.get('/api/auth/session').cookies)
        generations = []
        for user in [self.user, self.other, self.user, None]:
            response = self.login(user) if user else self.send('/auth/logout')
            self.assertEqual(response.status_code, 200)
            marker = response.cookies[DIAGNOSTIC_GENERATION_COOKIE]
            generation = marker.value
            self.assertRegex(generation, r'^[0-9a-f]{32}$')
            self.assertEqual(response.headers[DIAGNOSTIC_GENERATION_HEADER], generation)
            self.assertNotEqual(generation, self.client.cookies['sessionid'].value)
            self.assertEqual(marker['samesite'], 'Lax')
            self.assertEqual(marker['path'], '/')
            self.assertFalse(marker['httponly'])
            self.assertGreater(int(marker['max-age']), 0)
            self.assertNotIn(DIAGNOSTIC_GENERATION_COOKIE, response.json())
            self.assertNotIn(DIAGNOSTIC_GENERATION_COOKIE, self.client.get('/api/auth/session').cookies)
            generations.append(generation)
        self.assertEqual(len(set(generations)), len(generations))
        self.client.force_login(self.other)
        observed = self.client.get('/api/auth/session')
        self.assertEqual(observed.json()['user']['id'], self.other.pk)
        self.assertNotIn(DIAGNOSTIC_GENERATION_COOKIE, observed.cookies)
        marker_only = Client()
        marker_only.cookies[DIAGNOSTIC_GENERATION_COOKIE] = generations[-1]
        self.assertEqual(marker_only.get('/api/auth/me').status_code, 401)

    def test_anonymous_session_observation_does_not_replace_an_authenticated_diagnostic_generation(self):
        for cookie_present in [False, True]:
            with self.subTest(cookie_present=cookie_present):
                self.login()
                if cookie_present:
                    Session.objects.filter(session_key=self.client.cookies['sessionid'].value).update(expire_date=timezone.now())
                else:
                    del self.client.cookies['sessionid']
                observed = self.client.get('/api/auth/session')
                self.assertIsNone(observed.json()['user'])
                self.assertNotIn('sessionid', observed.cookies)
                self.assertNotIn(DIAGNOSTIC_GENERATION_COOKIE, observed.cookies)
                self.assertNotIn(DIAGNOSTIC_GENERATION_HEADER, observed.headers)
                self.assertIn('Cookie', observed.headers['Vary'])

    def test_session_observation_does_not_refresh_the_session_cookie(self):
        self.login()
        with self.settings(SESSION_SAVE_EVERY_REQUEST=True):
            observed = self.client.get('/api/auth/session')
        self.assertEqual(observed.json()['user']['id'], self.user.pk)
        self.assertNotIn('sessionid', observed.cookies)

        anonymous = Client(enforce_csrf_checks=True)
        initialized = anonymous.get('/api/auth/session')
        self.assertIn('csrftoken', initialized.cookies)
        self.assertNotIn('sessionid', initialized.cookies)
        self.assertEqual(self.login(client=anonymous).status_code, 200)
        signed_out = self.send('/auth/logout', client=anonymous)
        self.assertEqual(signed_out.cookies['sessionid']['max-age'], 0)

    def test_session_observation_leaves_fallback_key_available_for_normal_rotation(self):
        old_secret = 'test-only-old-session-signing-key'
        with self.settings(SECRET_KEY=old_secret):
            self.assertEqual(self.login().status_code, 200)
        old_session_key = self.client.cookies['sessionid'].value
        original = Session.objects.values('session_data', 'expire_date').get(session_key=old_session_key)
        with self.settings(SECRET_KEY='test-only-new-session-signing-key', SECRET_KEY_FALLBACKS=[old_secret],
                           SESSION_SAVE_EVERY_REQUEST=True):
            observed = self.client.get('/api/auth/session')
            self.assertEqual(observed.json()['user'], {'id': self.user.pk, 'username': 'alice', 'is_dev': False})
            self.assertNotIn('sessionid', observed.cookies)
            self.assertNotIn(DIAGNOSTIC_GENERATION_COOKIE, observed.cookies)
            after_observation = Session.objects.values('session_data', 'expire_date').filter(session_key=old_session_key).first()
            profile = self.client.get('/api/auth/me')
            self.assertEqual(profile.status_code, 200)
            self.assertEqual(after_observation, original)
            self.assertEqual(profile.json()['user']['id'], self.user.pk)
            self.assertNotEqual(profile.cookies['sessionid'].value, old_session_key)
            self.assertFalse(Session.objects.filter(session_key=old_session_key).exists())
        with self.settings(SECRET_KEY='test-only-new-session-signing-key'):
            self.assertEqual(self.client.get('/api/auth/me').status_code, 200)

    def test_pre_upgrade_session_observes_without_resending_legacy_cookie_and_rotates_on_login(self):
        self.client.force_login(self.user)
        self.client.cookies[LEGACY_DIAGNOSTIC_COOKIE] = f'{self.user.pk}.' + 'a' * 32
        response = self.client.get('/api/auth/session')
        self.assertEqual(response.json()['user']['id'], self.user.pk)
        self.assertNotIn(LEGACY_DIAGNOSTIC_COOKIE, response.cookies)
        self.assertNotIn(DIAGNOSTIC_GENERATION_COOKIE, response.cookies)
        login_response = self.login(self.other)
        self.assertEqual(login_response.cookies[LEGACY_DIAGNOSTIC_COOKIE]['max-age'], 0)
        self.assertRegex(login_response.cookies[DIAGNOSTIC_GENERATION_COOKIE].value, r'^[0-9a-f]{32}$')

    def test_profile_is_read_only(self):
        for actor in [self.user, self.other, self.dev]:
            self.login(actor)
            self.assertEqual(self.client.get('/api/auth/me').json()['user'], {'id': actor.pk, 'username': actor.username, 'is_dev': actor.is_superuser})
            self.assertEqual(self.send('/auth/me', {'display_name': '中文名'}, 'PATCH').status_code, 405)
            actor.refresh_from_db()
            self.assertNotIn('display_name', {field.name for field in actor._meta.fields})

    def test_members_and_admin_use_username_without_display_name(self):
        org = create_organization('Username organization', self.user.pk)
        self.login()
        members = self.client.get(f'/api/organizations/{org.pk}/members').json()['members']
        self.assertEqual(members, [{
            'id': org.memberships.get().pk, 'user_id': self.user.pk,
            'username': 'alice', 'role': 'organizer', 'is_active': True,
        }])
        self.client.force_login(self.dev)
        for path in ['/admin/accounts/user/add/', f'/admin/accounts/user/{self.user.pk}/change/']:
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertNotContains(response, 'name="display_name"')

    def test_password_confirmation_and_other_session_invalidation(self):
        self.login()
        other_client = Client(enforce_csrf_checks=True)
        other_client.get('/api/auth/session'); self.login(client=other_client)
        for values in [('bad', PASSWORD), (PASSWORD, '123')]:
            self.assertEqual(self.send('/auth/password', {'old_password': values[0], 'new_password': values[1], 'new_password_confirmation': values[1]}).status_code, 400)
        for confirmation in [None, PASSWORD, 123, 'x' * 1025]:
            data = {'old_password': PASSWORD, 'new_password': PASSWORD + '-new'}
            if confirmation is not None:
                data['new_password_confirmation'] = confirmation
            self.assertEqual(self.send('/auth/password', data).status_code, 400)
            self.user.refresh_from_db()
            self.assertTrue(self.user.check_password(PASSWORD))
            self.assertEqual(other_client.get('/api/auth/session').json()['user']['id'], self.user.pk)
        self.assertEqual(self.send('/auth/password', {'old_password': PASSWORD, 'new_password': PASSWORD + '-new', 'new_password_confirmation': PASSWORD + '-new'}).status_code, 200)
        self.assertEqual(self.client.get('/api/auth/session').json()['user']['id'], self.user.pk)
        self.assertIsNone(other_client.get('/api/auth/session').json()['user'])
        # Missing CSRF is rejected even for already authenticated profile/password writes.
        for path in ['me', 'password', 'logout']:
            response = self.client.post('/api/auth/' + path, {}, content_type='application/json')
            self.assertEqual(response.json()['error']['code'], 'csrf_failed')

    def test_settings_isolation_restore_and_validation(self):
        self.login()
        initial = self.client.get('/api/me/settings').json()
        self.assertEqual(initial['shortcut_overrides'], {})
        self.assertEqual(initial['audio_display_mode'], 'spectrum')
        self.assertFalse(PersonalSettings.objects.exists())
        overrides = {'commit': ['Shift+KeyG', 'Enter', 'NumpadEnter']}
        self.assertEqual(self.send('/me/settings', {'shortcut_overrides': overrides}, 'PATCH').json()['shortcut_overrides'], overrides)
        self.assertEqual(self.client.get('/api/me/settings').json()['shortcut_overrides'], overrides)
        for invalid in [{'missing': []}, {'commit': ['KeyS']}, {'commit': ['KeyZ', 'KeyZ']}, {'commit': ['Ctrl+KeyL']}, {'commit': ['Escape']}, {'commit': ['Shift+Escape']}, {'commit': 'KeyG'}]:
            self.assertEqual(self.send('/me/settings', {'shortcut_overrides': invalid}, 'PATCH').status_code, 400, invalid)
        self.assertEqual(self.send('/me/settings', {'shortcut_overrides': {}, 'user_id': self.other.pk}, 'PATCH').status_code, 400)
        self.send('/me/settings', {'shortcut_overrides': {'commit': initial['defaults']['commit']['bindings']}}, 'PATCH')
        self.assertEqual(self.client.get('/api/me/settings').json()['shortcut_overrides'], {})
        self.login(self.other)
        self.assertEqual(self.client.get('/api/me/settings').json()['shortcut_overrides'], {})
        self.assertFalse(PersonalSettings.objects.filter(user=self.other).exists())

    def test_handbook_confirmation_is_personal_idempotent_and_protected(self):
        self.assertEqual(self.send('/me/handbook').status_code, 401)
        self.login()
        self.assertFalse(self.client.get('/api/me/settings').json()['handbook_seen'])
        self.assertEqual(self.client.get('/api/me/handbook').status_code, 405)
        self.assertEqual(self.send('/me/handbook', {'user_id': self.other.pk}).status_code, 400)
        self.assertEqual(self.send('/me/settings', {'handbook_seen': True}, 'PATCH').status_code, 400)
        response = self.client.post('/api/me/handbook', {}, content_type='application/json')
        self.assertEqual(response.status_code, 403)
        response = self.client.post('/api/me/handbook', {}, content_type='application/json',
                                    HTTP_X_CSRFTOKEN=self.client.cookies['csrftoken'].value,
                                    HTTP_X_CUERELAY_USER=str(self.other.pk))
        self.assertEqual(response.status_code, 409)
        self.user.refresh_from_db()
        self.assertFalse(self.user.handbook_seen)
        for _ in range(2):
            self.assertEqual(self.send('/me/handbook').json(), {'handbook_seen': True})
        self.assertTrue(self.client.get('/api/me/settings').json()['handbook_seen'])
        self.assertFalse(PersonalSettings.objects.exists())
        self.assertEqual(self.send('/me/settings', {'audio_display_mode': 'waveform'}, 'PATCH').status_code, 200)
        self.assertTrue(self.client.get('/api/me/settings').json()['handbook_seen'])
        another_browser = Client()
        another_browser.force_login(self.user)
        self.assertTrue(another_browser.get('/api/me/settings').json()['handbook_seen'])
        self.login(self.other)
        self.assertFalse(self.client.get('/api/me/settings').json()['handbook_seen'])
        self.login()
        self.assertTrue(self.client.get('/api/me/settings').json()['handbook_seen'])

    def test_subtitle_focus_shortcut_persistence_validation_and_restore(self):
        self.login()
        initial = self.client.get('/api/me/settings').json()
        self.assertEqual(initial['defaults']['toggle-text-focus']['bindings'], ['Tab'])
        custom = {'toggle-text-focus': ['Ctrl+Space']}
        response = self.send('/me/settings', {'shortcut_overrides': custom}, 'PATCH')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get('/api/me/settings').json()['shortcut_overrides'], custom)
        # Updating a different preference must preserve the chosen focus key.
        self.assertEqual(self.send('/me/settings', {'audio_display_mode': 'waveform'}, 'PATCH').json()['shortcut_overrides'], custom)
        for bindings in [[], ['Tab', 'Ctrl+Space'], ['KeyT'], ['Shift+KeyT'], ['Space'], ['Meta+Space']]:
            response = self.send('/me/settings', {'shortcut_overrides': {'toggle-text-focus': bindings}, 'mouse_sets_cue_boundary': False}, 'PATCH')
            self.assertEqual(response.status_code, 400, bindings)
            current = self.client.get('/api/me/settings').json()
            self.assertEqual(current['shortcut_overrides'], custom)
            self.assertTrue(current['mouse_sets_cue_boundary'])
        conflict = {**custom, 'split-text': ['Ctrl+Space']}
        self.assertEqual(self.send('/me/settings', {'shortcut_overrides': conflict}, 'PATCH').status_code, 400)
        self.login(self.other)
        self.assertEqual(self.client.get('/api/me/settings').json()['shortcut_overrides'], {})
        self.login()
        for overrides in [{'toggle-text-focus': ['Tab']}, {}]:
            self.assertEqual(self.send('/me/settings', {'shortcut_overrides': overrides}, 'PATCH').json()['shortcut_overrides'], {})

    def test_delete_shortcut_override_persistence_validation_and_restore(self):
        self.login()
        initial = self.client.get('/api/me/settings').json()
        defaults = ['Ctrl+Delete', 'Meta+Delete', 'Ctrl+Backspace', 'Meta+Backspace']
        self.assertEqual(initial['defaults']['delete-row']['bindings'], defaults)
        for bindings in [defaults, ['Shift+KeyX'], [], ['Meta+Backspace']]:
            overrides = {'delete-row': bindings}
            expected = {} if bindings == defaults else overrides
            response = self.send('/me/settings', {'shortcut_overrides': overrides}, 'PATCH')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()['shortcut_overrides'], expected)
            self.assertEqual(self.client.get('/api/me/settings').json()['shortcut_overrides'], expected)
        for invalid in [
            {'delete-row': ['Delete']}, {'delete-row': ['Backspace']},
            {'delete-row': ['Ctrl+KeyX']}, {'delete-row': ['Ctrl+Meta+Delete']},
            {'delete-row': ['Shift+Meta+Backspace']}, {'delete-row': ['Alt+Delete']},
            {'delete-row': ['KeyG']}, {'delete-row': ['KeyX', 'KeyX']},
            {'commit': ['Meta+Delete']}, {'commit': ['KeyX'], 'delete-row': ['KeyX']},
        ]:
            self.assertEqual(self.send('/me/settings', {'shortcut_overrides': invalid}, 'PATCH').status_code, 400, invalid)
            self.assertEqual(self.client.get('/api/me/settings').json()['shortcut_overrides'], {'delete-row': ['Meta+Backspace']})
        for overrides in [{'delete-row': defaults}, {}]:
            response = self.send('/me/settings', {'shortcut_overrides': overrides}, 'PATCH')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()['shortcut_overrides'], {})

    def test_mouse_boundary_preference_is_partial_boolean_and_personal(self):
        self.client.force_login(self.user)
        self.assertIs(self.client.get('/api/me/settings').json()['mouse_sets_cue_boundary'], True)
        changed = self.send('/me/settings', {'mouse_sets_cue_boundary': False}, 'PATCH')
        self.assertEqual(changed.status_code, 200)
        self.assertIs(changed.json()['mouse_sets_cue_boundary'], False)
        self.assertIs(self.send('/me/settings', {'shortcut_overrides': {}}, 'PATCH').json()['mouse_sets_cue_boundary'], False)
        for invalid in [None, 0, 1, 'false', [], {}]:
            self.assertEqual(self.send('/me/settings', {'mouse_sets_cue_boundary': invalid}, 'PATCH').status_code, 400)
        self.assertIs(self.client.get('/api/me/settings').json()['mouse_sets_cue_boundary'], False)
        self.client.force_login(self.other)
        self.assertIs(self.client.get('/api/me/settings').json()['mouse_sets_cue_boundary'], True)
        self.client.force_login(self.user)
        self.assertIs(self.client.get('/api/me/settings').json()['mouse_sets_cue_boundary'], False)

    def test_keyframe_display_preference_is_partial_boolean_and_personal(self):
        self.client.force_login(self.user)
        self.assertIs(self.client.get('/api/me/settings').json()['show_keyframes'], True)
        self.assertFalse(PersonalSettings.objects.filter(user=self.user).exists())
        changed = self.send('/me/settings', {'show_keyframes': False}, 'PATCH')
        self.assertEqual(changed.status_code, 200)
        self.assertIs(changed.json()['show_keyframes'], False)
        self.assertIs(self.send('/me/settings', {'shortcut_overrides': {}}, 'PATCH').json()['show_keyframes'], False)
        for invalid in [None, 0, 1, 'false', [], {}]:
            self.assertEqual(self.send('/me/settings', {'show_keyframes': invalid, 'audio_display_mode': 'waveform'}, 'PATCH').status_code, 400)
        self.assertIs(self.client.get('/api/me/settings').json()['show_keyframes'], False)
        self.assertEqual(self.client.get('/api/me/settings').json()['audio_display_mode'], 'spectrum')
        self.client.force_login(self.other)
        self.assertIs(self.client.get('/api/me/settings').json()['show_keyframes'], True)
        self.client.force_login(self.user)
        self.assertIs(self.client.get('/api/me/settings').json()['show_keyframes'], False)

    def test_video_keyframe_preference_is_independent_partial_boolean_and_personal(self):
        self.client.force_login(self.user)
        initial = self.client.get('/api/me/settings').json()
        self.assertTrue(initial['show_keyframes'])
        self.assertTrue(initial['show_video_keyframes'])
        self.assertFalse(PersonalSettings.objects.filter(user=self.user).exists())
        for changes, audio, video in [
            ({'show_keyframes': False}, False, True),
            ({'show_video_keyframes': False}, False, False),
            ({'show_keyframes': True}, True, False),
            ({'show_video_keyframes': True}, True, True),
        ]:
            response = self.send('/me/settings', changes, 'PATCH')
            self.assertEqual(response.status_code, 200)
            self.assertIs(response.json()['show_keyframes'], audio)
            self.assertIs(response.json()['show_video_keyframes'], video)
        for invalid in [None, 0, 1, 'false', [], {}]:
            response = self.send('/me/settings', {'show_video_keyframes': invalid, 'show_keyframes': False}, 'PATCH')
            self.assertEqual(response.status_code, 400)
            current = self.client.get('/api/me/settings').json()
            self.assertTrue(current['show_keyframes'])
            self.assertTrue(current['show_video_keyframes'])
        self.send('/me/settings', {'show_keyframes': False, 'show_video_keyframes': False}, 'PATCH')
        retained = self.send('/me/settings', {'shortcut_overrides': {}}, 'PATCH').json()
        self.assertFalse(retained['show_keyframes'])
        self.assertFalse(retained['show_video_keyframes'])
        self.client.force_login(self.other)
        self.assertTrue(self.client.get('/api/me/settings').json()['show_video_keyframes'])
        self.client.force_login(self.user)
        self.assertFalse(self.client.get('/api/me/settings').json()['show_video_keyframes'])

    def test_editing_shortcuts_default_to_unbound_and_validate_conflicts(self):
        self.client.force_login(self.user)
        initial = self.client.get('/api/me/settings').json()
        for action in ['set-start-playhead', 'set-end-playhead', 'split-playhead', 'split-text']:
            self.assertEqual(initial['defaults'][action]['bindings'], [])
        overrides = {'set-start-playhead': ['Ctrl+KeyB'], 'split-text': ['Meta+Shift+KeyT']}
        self.assertEqual(self.send('/me/settings', {'shortcut_overrides': overrides}, 'PATCH').json()['shortcut_overrides'], overrides)
        for invalid in [{'set-start-playhead': ['KeyQ']}, {'split-text': ['Enter']},
                        {'split-text': ['Ctrl+KeyB'], 'split-playhead': ['Ctrl+KeyB']}]:
            self.assertEqual(self.send('/me/settings', {'shortcut_overrides': invalid}, 'PATCH').status_code, 400)

    def test_history_shortcuts_preserve_legacy_overrides_and_reject_explicit_conflicts(self):
        self.client.force_login(self.user)
        initial = self.client.get('/api/me/settings').json()
        self.assertEqual(initial['defaults']['undo']['bindings'], ['Ctrl+KeyZ', 'Meta+KeyZ'])
        self.assertEqual(initial['defaults']['redo']['bindings'], ['Ctrl+Shift+KeyZ', 'Meta+Shift+KeyZ'])
        legacy = {'split-text': ['Ctrl+KeyZ'], 'split-playhead': ['Meta+Shift+KeyZ']}
        PersonalSettings.objects.create(user=self.user, shortcut_overrides=legacy)
        self.assertEqual(self.client.get('/api/me/settings').json()['shortcut_overrides'], legacy)
        accepted = self.send('/me/settings', {'shortcut_overrides': legacy}, 'PATCH')
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(accepted.json()['shortcut_overrides'], legacy)
        self.assertEqual(self.send('/me/settings', {'shortcut_overrides': {**legacy, 'undo': ['Ctrl+KeyZ']}}, 'PATCH').status_code, 400)
        self.assertEqual(self.client.get('/api/me/settings').json()['shortcut_overrides'], legacy)
        disabled = {**legacy, 'undo': [], 'redo': []}
        self.assertEqual(self.send('/me/settings', {'shortcut_overrides': disabled}, 'PATCH').json()['shortcut_overrides'], disabled)

    def test_audio_display_settings_are_partial_validated_and_account_scoped(self):
        self.login()
        overrides = {'commit': ['Shift+KeyT']}
        self.assertEqual(self.send('/me/settings', {'shortcut_overrides': overrides}, 'PATCH').status_code, 200)
        changed = self.send('/me/settings', {'audio_display_mode': 'waveform'}, 'PATCH').json()
        self.assertEqual(changed['audio_display_mode'], 'waveform')
        self.assertEqual(changed['shortcut_overrides'], overrides)
        with self.assertRaises(IntegrityError), transaction.atomic():
            PersonalSettings.objects.filter(user=self.user).update(audio_display_mode='invalid')
        self.assertEqual(self.client.get('/api/me/settings').json()['audio_display_mode'], 'waveform')
        self.assertEqual(self.send('/me/settings', {'shortcut_overrides': {}}, 'PATCH').json()['audio_display_mode'], 'waveform')
        for invalid in ['Waveform', 'unknown', '', None, True, 1, [], {}]:
            response = self.send('/me/settings', {'audio_display_mode': invalid, 'shortcut_overrides': overrides}, 'PATCH')
            self.assertEqual(response.status_code, 400, invalid)
            current = self.client.get('/api/me/settings').json()
            self.assertEqual(current['audio_display_mode'], 'waveform')
            self.assertEqual(current['shortcut_overrides'], {})
        for invalid in [{}, {'audio_display_mode': 'spectrum', 'user_id': self.other.pk}]:
            self.assertEqual(self.send('/me/settings', invalid, 'PATCH').status_code, 400)
        self.login(self.other)
        self.assertEqual(self.client.get('/api/me/settings').json()['audio_display_mode'], 'spectrum')
        self.assertFalse(PersonalSettings.objects.filter(user=self.other).exists())
        self.login()
        restored = self.send('/me/settings', {'audio_display_mode': 'spectrum', 'shortcut_overrides': overrides}, 'PATCH').json()
        self.assertEqual(restored['audio_display_mode'], 'spectrum')
        self.assertEqual(restored['shortcut_overrides'], overrides)

    def test_roles_scope_fields_uniqueness_and_dev(self):
        a = create_organization('A', self.user.pk)
        b = create_organization('B', self.other.pk)
        member = add_member(self.other, b.pk, self.user.username)
        self.login()
        orgs = self.client.get('/api/organizations').json()['organizations']
        self.assertEqual([org['role'] for org in orgs], ['organizer', 'member'])
        self.assertEqual(self.client.get(f'/api/organizations/{b.pk}/members').status_code, 200)
        for suffix, data, method in [('', {'name': 'wrong'}, 'PATCH'), ('/members', {'username': 'dev'}, 'POST'), (f'/members/{member.pk}', {'role': 'organizer'}, 'PATCH')]:
            self.assertEqual(self.send(f'/organizations/{b.pk}{suffix}', data, method).json()['error']['code'], 'permission_denied')
        self.assertEqual(self.send(f'/organizations/{a.pk}', {'name': 'A2'}, 'PATCH').status_code, 200)
        for data in [{'username': 'bob', 'is_staff': True}, {'user_id': self.other.pk}, {'username': 'bob', 'role': 'organizer'}]:
            self.assertEqual(self.send(f'/organizations/{a.pk}/members', data).status_code, 400)
        self.assertEqual(self.send(f'/organizations/{a.pk}/members', {'username': 'bob'}).status_code, 200)
        self.assertEqual(self.send(f'/organizations/{a.pk}/members/{member.pk}', {'role': 'member'}, 'PATCH').status_code, 404)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Membership.objects.create(organization=b, user=self.user, role='member')
        with self.assertRaises(IntegrityError), transaction.atomic():
            Membership.objects.create(organization=b, user=self.dev, role='dev')
        self.send(f'/organizations/{a.pk}/members/{a.memberships.get(user=self.other).pk}', {}, 'DELETE')
        self.assertTrue(User.objects.filter(pk=self.other.pk).exists())
        self.assertTrue(Membership.objects.filter(pk=member.pk).exists())
        stranger = User.objects.create_user('stranger', password=PASSWORD, is_staff=True)
        self.login(stranger)
        self.assertEqual(self.client.get(f'/api/organizations/{a.pk}').status_code, 403)
        self.assertEqual(self.client.get('/api/organizations').json()['organizations'], [])
        self.login(self.dev)
        self.assertTrue(all(org['can_manage'] for org in self.client.get('/api/organizations').json()['organizations']))
        self.assertFalse(Membership.objects.filter(user=self.dev).exists())
        self.assertEqual(self.send(f'/organizations/{a.pk}', {'name': 'dev renamed'}, 'PATCH').status_code, 200)

    def test_organizers_cannot_remove_or_demote_each_other(self):
        org = create_organization('peers', self.user.pk)
        peer = add_member(self.dev, org.pk, self.other.username)
        change_member(self.user, org.pk, peer.pk, role='organizer')
        first = org.memberships.get(user=self.user)
        for actor, target in [(self.user, peer), (self.other, first)]:
            self.login(actor)
            for data, method in [({}, 'DELETE'), ({'role': 'member'}, 'PATCH')]:
                self.assertEqual(self.send(f'/organizations/{org.pk}/members/{target.pk}', data, method).status_code, 403)
                target.refresh_from_db()
                self.assertEqual(target.role, 'organizer')
            with self.assertRaises(PermissionDenied):
                change_member(actor, org.pk, target.pk)
        # Leaving oneself remains supported; the last organizer is still protected.
        self.assertEqual(self.send(f'/organizations/{org.pk}/leave').status_code, 200)
        self.assertFalse(Membership.objects.filter(pk=peer.pk).exists())
        peer = add_member(self.dev, org.pk, self.other.username)
        change_member(self.dev, org.pk, peer.pk, role='organizer')
        self.login(self.dev)
        self.assertEqual(self.send(f'/organizations/{org.pk}/members/{peer.pk}', {}, 'DELETE').status_code, 200)
        self.assertEqual(self.send(f'/organizations/{org.pk}/members/{first.pk}', {}, 'DELETE').status_code, 400)

    def test_last_active_organizer_all_supported_entries(self):
        org = create_organization('A', self.user.pk)
        membership = org.memberships.get()
        self.login()
        for suffix, data, method in [(f'/members/{membership.pk}', {'role': 'member'}, 'PATCH'), (f'/members/{membership.pk}', {}, 'DELETE'), ('/leave', {}, 'POST')]:
            self.assertEqual(self.send(f'/organizations/{org.pk}{suffix}', data, method).status_code, 400)
            self.assertTrue(Membership.objects.filter(pk=membership.pk, role='organizer').exists())
        self.user.is_active = False
        with self.assertRaises(ValidationError):
            save_account(self.user)
        self.user.refresh_from_db(); self.assertTrue(self.user.is_active)
        self.other.is_active = False; save_account(self.other)
        with self.assertRaises(ValidationError):
            create_organization('incomplete', self.other.pk)
        self.assertFalse(Organization.objects.filter(name='incomplete').exists())
        # Actual Admin POST must roll back deactivation and display an error.
        self.client.force_login(self.dev)
        response = self.send_admin_user_change(self.user)
        self.assertEqual(response.status_code, 302)
        self.user.refresh_from_db(); self.assertTrue(self.user.is_active)
        request = type('Request', (), {'user': self.dev})()
        self.assertFalse(admin.site._registry[User].has_delete_permission(request, self.user))
        self.assertFalse(admin.site._registry[Membership].has_change_permission(request, membership))
        with self.assertRaises(ValidationError): self.user.delete()

    def send_admin_user_change(self, user):
        return self.client.post(f'/admin/accounts/user/{user.pk}/change/', {
            'username': user.username, 'first_name': '', 'last_name': '', 'email': '',
            'date_joined_0': '2026-10-23', 'date_joined_1': '00:00:00', '_save': 'Save',
        }, HTTP_X_CSRFTOKEN=self.client.cookies['csrftoken'].value)

    def test_ass_remains_public_with_csrf_client_and_expired_session(self):
        self.login(); self.send('/auth/logout')
        empty = self.client.get('/api/ass/empty').json()['document']
        self.assertEqual(self.client.post('/api/ass/export', {'document': empty}, content_type='application/json').status_code, 200)

    def test_other_tab_account_switch_cannot_write_wrong_settings(self):
        self.login(self.other)
        response = self.client.patch('/api/me/settings', {'shortcut_overrides': {'commit': []}}, content_type='application/json',
            HTTP_X_CSRFTOKEN=self.client.cookies['csrftoken'].value, HTTP_X_CUERELAY_USER=str(self.user.pk))
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()['error']['code'], 'account_changed')
        self.assertFalse(PersonalSettings.objects.filter(user=self.other).exists())


    def test_admin_creation_and_member_table_are_guarded(self):
        self.client.force_login(self.dev)
        response = self.client.post('/admin/organizations/organization/add/', {
            'name': 'Admin 创建组织', 'initial_organizer': self.user.pk, '_save': 'Save',
        }, HTTP_X_CSRFTOKEN=self.client.cookies['csrftoken'].value)
        self.assertEqual(response.status_code, 302)
        org = Organization.objects.get(name='Admin 创建组织')
        self.assertEqual(org.memberships.get().user, self.user)
        member = org.memberships.get()
        response = self.client.post(f'/admin/organizations/organizationmembership/{member.pk}/change/', {
            'role': 'member', '_save': 'Save',
        }, HTTP_X_CSRFTOKEN=self.client.cookies['csrftoken'].value)
        self.assertEqual(response.status_code, 403)
        member.refresh_from_db(); self.assertEqual(member.role, 'organizer')
        self.user.is_staff = True; self.user.save(update_fields=['is_staff'])
        self.client.force_login(self.user)
        self.assertEqual(self.client.get(f'/admin/accounts/user/{self.other.pk}/change/').status_code, 403)

    def test_inactive_organizer_does_not_satisfy_last_organizer_rule(self):
        org = create_organization('active rule', self.user.pk)
        secondary = add_member(self.dev, org.pk, self.other.username)
        change_member(self.dev, org.pk, secondary.pk, role='organizer')
        self.other.is_active = False; save_account(self.other)
        last = org.memberships.get(user=self.user)
        with self.assertRaises(ValidationError):
            change_member(self.dev, org.pk, last.pk, role='member')
        self.assertTrue(Membership.objects.filter(pk=last.pk, role='organizer').exists())

    def test_auto_timing_opt_in_is_strict_partial_and_personal(self):
        self.client.force_login(self.user)
        self.assertIs(self.client.get('/api/me/settings').json()['show_auto_timing'], False)
        self.assertFalse(PersonalSettings.objects.filter(user=self.user).exists())
        changed = self.send('/me/settings', {'show_auto_timing': True}, 'PATCH')
        self.assertEqual(changed.status_code, 200)
        self.assertIs(changed.json()['show_auto_timing'], True)
        self.assertIs(self.send('/me/settings', {'audio_display_mode': 'waveform'}, 'PATCH').json()['show_auto_timing'], True)
        for invalid in [None, 0, 1, 'true', [], {}]:
            response = self.send('/me/settings', {'show_auto_timing': invalid, 'audio_display_mode': 'spectrum'}, 'PATCH')
            self.assertEqual(response.status_code, 400)
        current = self.client.get('/api/me/settings').json()
        self.assertIs(current['show_auto_timing'], True)
        self.assertEqual(current['audio_display_mode'], 'waveform')
        self.client.force_login(self.other)
        self.assertIs(self.client.get('/api/me/settings').json()['show_auto_timing'], False)
        self.client.force_login(self.user)
        self.assertIs(self.client.get('/api/me/settings').json()['show_auto_timing'], True)
        self.assertIs(self.send('/me/settings', {'show_auto_timing': False}, 'PATCH').json()['show_auto_timing'], False)
