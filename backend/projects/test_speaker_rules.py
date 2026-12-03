"""Real persistence, permissions, snapshot inheritance and independent CAS."""
from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from django.core.exceptions import ValidationError
from django.db import connections
from django.test import Client, TestCase, TransactionTestCase
from accounts.models import User
from organizations.services import create_organization, add_member, change_member, read_permissions, save_permissions
from organizations.speaker_rules import replace_rules as replace_organization, SpeakerRulesConflict, validate_rules
from projects.speaker_rules import replace_rules
from projects.services import create_project, save_document, set_archived
from projects.models import Project

MEDIA = {'sha256': 'b' * 64, 'size': 100, 'duration_ms': 5000}
RULES = [{'aliases': ['b', 'bbh', 'badboyhalo'], 'style_name': 'BBH'}, {'aliases': ['s', 'skeppy'], 'style_name': 'Skeppy'}]


class SpeakerRulesTests(TestCase):
    def setUp(self):
        self.actor = User.objects.create_user('speaker-organizer')
        self.member = User.objects.create_user('speaker-member')
        self.stranger = User.objects.create_user('speaker-stranger')
        self.dev = User.objects.create_superuser('speaker-dev', password='test-only')
        self.org = create_organization('Speakers', self.actor.pk)
        self.other = create_organization('Other', self.stranger.pk)
        add_member(self.actor, self.org.pk, self.member.username)
        self.project = self.create()
        self.client = Client(enforce_csrf_checks=True)
        self.client.force_login(self.actor)
        self.client.get('/api/auth/session')
        self.org_url = f'/api/organizations/{self.org.pk}/speaker-rules'
        self.project_url = f'/api/organizations/{self.org.pk}/projects/{self.project.pk}'
        self.url = self.project_url + '/speaker-rules'

    def create(self):
        return create_project(self.actor, self.org.pk, name='Speakers', description='', media=MEDIA, source=None)

    def write(self, url=None, version=1, rules=None, **headers):
        return self.client.put(url or self.url, {'version': version, 'rules': RULES if rules is None else rules},
            content_type='application/json', HTTP_X_CSRFTOKEN=self.client.cookies['csrftoken'].value, **headers)

    def test_create_copies_current_organization_rules_once_and_existing_projects_stay_empty(self):
        self.assertEqual(self.write(self.org_url).status_code, 200)
        created = self.create()
        self.assertEqual(created.speaker_rules, RULES)
        self.project.refresh_from_db()
        self.assertEqual(self.project.speaker_rules, [])
        replace_organization(self.actor, self.org.pk, version=2, rules=[])
        created.refresh_from_db()
        self.assertEqual(created.speaker_rules, RULES)
        self.assertEqual(created.speaker_rules_version, 1)
        replace_rules(self.member, self.org.pk, created.pk, version=1, rules=[])
        self.org.refresh_from_db()
        self.assertEqual(self.org.speaker_rules, [])

    def test_all_members_can_edit_project_but_only_organizer_or_dev_can_edit_organization(self):
        self.client.force_login(self.member)
        self.assertEqual(self.client.get(self.org_url).status_code, 200)
        self.assertEqual(self.write(self.org_url).status_code, 403)
        config = read_permissions(self.actor, self.org.pk)
        save_permissions(self.actor, self.org.pk, permissions={key: False for key in config['permissions']}, revision=config['revision'])
        self.assertEqual(self.write().status_code, 200)
        self.client.force_login(self.dev)
        self.assertEqual(self.write(self.org_url).status_code, 200)
        self.assertEqual(self.write(version=2, rules=[]).status_code, 200)

    def test_noop_conflict_strict_fields_and_invalid_rules_are_atomic(self):
        self.assertEqual(self.write().json()['speaker_rules'], {'version': 2, 'rules': RULES})
        self.assertEqual(self.write(version=2).json()['speaker_rules']['version'], 2)
        before = self.client.get(self.project_url).json()
        self.assertEqual(self.write(version=1, rules=[]).json()['error']['code'], 'speaker_rules_conflict')
        for version in [True, 0, '2']:
            self.assertEqual(self.write(version=version).status_code, 400)
        for rules in [{}, [{'aliases': ['b'], 'style_name': ''}], [{'aliases': ['b', 'B'], 'style_name': 'BBH'}],
                      [{'aliases': ['b:'], 'style_name': 'BBH'}], [{'aliases': [], 'style_name': 'BBH'}],
                      [{'aliases': ['b'], 'style_name': 'BBH', 'document': {}}], RULES * 101]:
            self.assertEqual(self.write(version=2, rules=rules).status_code, 400)
        response = self.client.put(self.url, {'version': 2, 'rules': [], 'document': {}}, content_type='application/json',
            HTTP_X_CSRFTOKEN=self.client.cookies['csrftoken'].value)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.get(self.project_url).json(), before)

    def test_document_save_and_rule_save_have_independent_versions_and_payloads(self):
        before = self.client.get(self.project_url).json()['project']
        self.write()
        after = self.client.get(self.project_url).json()['project']
        self.assertEqual({k: v for k, v in after.items() if k != 'speaker_rules'}, {k: v for k, v in before.items() if k != 'speaker_rules'})
        doc = deepcopy(self.project.document)
        doc['cues'][0]['text'] = '正文'
        save_document(self.member, self.org.pk, self.project.pk, 1, doc)
        self.assertEqual(self.write(version=2, rules=[]).status_code, 200)
        self.project.refresh_from_db()
        self.assertEqual(self.project.revision, 2)
        self.assertEqual(self.project.document, doc)
        self.assertEqual(self.project.speaker_rules_version, 3)

    def test_revoked_cross_org_archived_csrf_and_account_checks(self):
        self.assertEqual(self.write(HTTP_X_CUERELAY_USER=str(self.member.pk)).status_code, 409)
        self.assertEqual(self.client.put(self.url, {'version': 1, 'rules': []}, content_type='application/json').status_code, 403)
        other_url = f'/api/organizations/{self.other.pk}/projects/{self.project.pk}/speaker-rules'
        self.assertEqual(self.write(other_url).status_code, 403)
        self.client.force_login(self.stranger)
        self.assertEqual(self.write(other_url).status_code, 404)
        self.assertEqual(self.write().status_code, 403)
        self.client.force_login(self.actor)
        membership = self.org.memberships.get(user=self.member)
        change_member(self.actor, self.org.pk, membership.pk)
        self.client.force_login(self.member)
        self.assertEqual(self.write().status_code, 403)
        self.client.force_login(self.actor)
        set_archived(self.actor, self.org.pk, self.project.pk, 1, archived=True)
        self.assertEqual(self.write().json()['error']['code'], 'project_archived')
        self.project.refresh_from_db()
        self.assertEqual(self.project.speaker_rules, [])

    def test_aliases_are_normalized_but_target_names_remain_exact(self):
        self.assertEqual(validate_rules([{'aliases': ['BBH', '中文'], 'style_name': 'BBH'}]),
            [{'aliases': ['bbh', '中文'], 'style_name': 'BBH'}])
        with self.assertRaises(ValidationError):
            validate_rules([{'aliases': ['b'], 'style_name': 'BBH'}, {'aliases': ['B'], 'style_name': 'Other'}])


class SpeakerRulesConcurrencyTests(TransactionTestCase):
    def test_same_project_version_has_one_winner(self):
        actor = User.objects.create_user('speaker-racer')
        org = create_organization('Race', actor.pk)
        project = create_project(actor, org.pk, name='Race', description='', media=MEDIA, source=None)
        barrier = Barrier(2)
        def write(name):
            connections.close_all()
            try:
                barrier.wait(timeout=10)
                replace_rules(actor, org.pk, project.pk, version=1, rules=[{'aliases': ['b'], 'style_name': name}])
                return 'saved'
            except SpeakerRulesConflict:
                return 'conflict'
            finally:
                connections.close_all()
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertCountEqual(pool.map(write, ['One', 'Two']), ['saved', 'conflict'])
        self.assertEqual(Project.objects.get(pk=project.pk).speaker_rules_version, 2)


class SpeakerRulesMigrationTests(TransactionTestCase):
    def test_existing_organization_and_project_get_independent_empty_defaults(self):
        from django.db import connection
        from django.db.migrations.executor import MigrationExecutor
        actor = User.objects.create_user('speaker-before-migration')
        org = create_organization('Before', actor.pk)
        executor = MigrationExecutor(connection)
        target = [('organizations', '0003_organization_member_permissions_and_more'), ('projects', '0005_project_reference')]
        executor.migrate(target)
        try:
            historical = executor.loader.project_state(target).apps.get_model('projects', 'Project')
            from ass_format import empty_document
            doc = empty_document()
            project = historical.objects.create(organization_id=org.pk, name='Existing', description='Keep', document=doc,
                media=MEDIA, created_by_id=actor.pk, updated_by_id=actor.pk)
        finally:
            executor = MigrationExecutor(connection)
            executor.migrate(executor.loader.graph.leaf_nodes())
        org.refresh_from_db()
        project = Project.objects.get(pk=project.pk)
        self.assertEqual((org.speaker_rules, org.speaker_rules_version), ([], 1))
        self.assertEqual((project.speaker_rules, project.speaker_rules_version), ([], 1))
        self.assertEqual(project.document, doc)
        self.assertEqual(project.revision, 1)
