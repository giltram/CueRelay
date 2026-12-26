"""Independent QC settings, compatibility, glossary snapshots and access boundaries."""
from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from django.db import connection, connections
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase
from projects.models import Project
from ass_format import AssError
from django.core.exceptions import ValidationError
from django.test import Client, TestCase
from accounts.models import User
from organizations.services import create_organization, add_member, change_member
from organizations.qc_defaults import default_rules
from organizations.qc_rules import replace_rules as replace_organization, validate_rules, QcRulesConflict
from projects.qc_rules import replace_rules
from projects.services import create_project, set_archived, save_document
from projects import glossary_services
from glossary.services import save_organization_entry
from glossary.models import Entry

MEDIA = {'sha256': 'b' * 64, 'size': 100, 'duration_ms': 5000}


class QcRulesTests(TestCase):
    def setUp(self):
        self.actor = User.objects.create_user('qc-organizer')
        self.member = User.objects.create_user('qc-member')
        self.stranger = User.objects.create_user('qc-stranger')
        self.org = create_organization('QC', self.actor.pk)
        add_member(self.actor, self.org.pk, self.member.username)
        self.project = self.create()
        self.client = Client(enforce_csrf_checks=True)
        self.client.force_login(self.actor)
        self.client.get('/api/auth/session')
        self.base = f'/api/organizations/{self.org.pk}/projects/{self.project.pk}'
        self.url = self.base + '/qc-rules'
        self.rules = default_rules()
        self.rules['enabled']['short-gap'] = True

    def create(self):
        return create_project(self.actor, self.org.pk, name='QC', description='', media=MEDIA, source=None)

    def put(self, rules=None, version=1, url=None, **headers):
        return self.client.put(url or self.url, {'version': version, 'rules': rules or self.rules},
                               content_type='application/json', HTTP_X_CSRFTOKEN=self.client.cookies['csrftoken'].value, **headers)

    def test_redundant_break_default_validation_legacy_save_and_independent_snapshot(self):
        self.assertFalse(default_rules()['enabled']['redundant-break'])
        rules = deepcopy(self.rules)
        rules['enabled']['redundant-break'] = True
        rules['enabled']['edge-space'] = False
        rules['thresholds']['maximumCharacters'] = 42
        for url in [self.url, f'/api/organizations/{self.org.pk}/qc-rules']:
            saved = self.put(rules, url=url).json()['qc_rules']
            legacy = deepcopy(rules); del legacy['enabled']['redundant-break']
            self.assertEqual(self.put(legacy, version=2, url=url).json()['qc_rules'], saved)
            invalid = deepcopy(rules); invalid['enabled']['redundant-break'] = 1
            self.assertEqual(self.put(invalid, version=2, url=url).status_code, 400)
            invalid = deepcopy(rules); del invalid['enabled']['tab']
            self.assertEqual(self.put(invalid, version=2, url=url).status_code, 400)
        copied = self.create()
        self.assertEqual(copied.qc_rules, rules)
        self.project.refresh_from_db()
        self.assertEqual(self.project.revision, 1)

    def test_atomic_creation_snapshot_and_bidirectional_isolation(self):
        self.assertEqual(self.org.qc_rules['thresholds']['maximumCharacters'], 16)
        self.assertEqual(self.project.qc_rules['thresholds']['maximumCharacters'], 16)
        replace_organization(self.actor, self.org.pk, version=1, rules=self.rules)
        created = self.create()
        self.assertEqual(created.qc_rules, self.rules)
        self.assertEqual(created.qc_rules_version, 1)
        replace_organization(self.actor, self.org.pk, version=2, rules=default_rules())
        created.refresh_from_db()
        self.assertEqual(created.qc_rules, self.rules)
        replace_rules(self.member, self.org.pk, created.pk, version=1, rules=default_rules())
        self.org.refresh_from_db(); self.project.refresh_from_db()
        self.assertEqual(self.org.qc_rules, default_rules())
        self.assertEqual(self.project.qc_rules, default_rules())
        before = self.org.projects.count()
        with self.assertRaises(AssError):
            create_project(self.actor, self.org.pk, name='Bad', description='', media=MEDIA, source='invalid ASS')
        self.assertEqual(self.org.projects.count(), before)

    def test_settings_do_not_change_subtitles_revision_or_summary(self):
        before = self.client.get(self.base).json()['project']
        self.assertEqual(self.put().status_code, 200)
        after = self.client.get(self.base).json()['project']
        self.assertEqual({k: v for k, v in before.items() if k != 'qc_rules'}, {k: v for k, v in after.items() if k != 'qc_rules'})
        doc = deepcopy(self.project.document); doc['cues'][0]['text'] = 'changed'
        save_document(self.member, self.org.pk, self.project.pk, 1, doc)
        self.assertEqual(self.put(default_rules(), 2).status_code, 200)
        self.project.refresh_from_db()
        self.assertEqual(self.project.document, doc)
        self.assertEqual(self.project.revision, 2)

    def test_noop_and_conflicts_use_independent_version(self):
        self.assertEqual(self.put().json()['qc_rules']['version'], 2)
        self.assertEqual(self.put(version=2).json()['qc_rules']['version'], 2)
        self.assertEqual(self.put(default_rules(), 1).json()['error']['code'], 'qc_rules_conflict')
        with self.assertRaises(QcRulesConflict):
            replace_rules(self.actor, self.org.pk, self.project.pk, version=1, rules=default_rules())
        self.assertEqual(self.client.get(self.url).json()['qc_rules']['rules'], self.rules)

    def test_settings_permissions_archive_csrf_and_identity(self):
        org_url = f'/api/organizations/{self.org.pk}/qc-rules'
        self.client.force_login(self.member)
        self.assertEqual(self.client.get(org_url).status_code, 200)
        self.assertEqual(self.put(url=org_url).status_code, 403)
        self.assertEqual(self.put().status_code, 200)
        self.assertEqual(self.put(version=2, HTTP_X_CUERELAY_USER=str(self.actor.pk)).status_code, 409)
        self.assertEqual(self.client.put(self.url, {'version': 2, 'rules': self.rules}, content_type='application/json').status_code, 403)
        change_member(self.actor, self.org.pk, self.org.memberships.get(user=self.member).pk)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        other = create_organization('Other', self.stranger.pk)
        self.assertEqual(self.client.get(f'/api/organizations/{other.pk}/projects/{self.project.pk}/qc-rules').status_code, 403)
        self.client.force_login(self.stranger)
        self.assertEqual(self.client.get(f'/api/organizations/{other.pk}/projects/{self.project.pk}/qc-rules').status_code, 404)
        self.assertEqual(self.put().status_code, 403)
        self.client.force_login(self.actor)
        set_archived(self.actor, self.org.pk, self.project.pk, 1, archived=True)
        self.assertEqual(self.put(version=2).json()['error']['code'], 'project_archived')
        self.assertEqual(self.client.get(self.url).status_code, 200)

    def test_strict_validation_and_keyword_normalization(self):
        for version in [True, 0, '1', None]:
            self.assertEqual(self.put(version=version).status_code, 400)
        invalid = []
        for key, value in [('minimumDurationMs', 501), ('maximumCps', True), ('minimumOverlapRatio', .255), ('minimumGapMs', -10), ('minimumGapMs', float('inf')), ('maximumCharacters', 10001)]:
            rules = deepcopy(self.rules); rules['thresholds'][key] = value; invalid.append(rules)
        rules = deepcopy(self.rules); rules['enabled']['missing-style'] = False; invalid.append(rules)
        rules = deepcopy(self.rules); rules['enabled']['short-gap'] = 1; invalid.append(rules)
        rules = deepcopy(self.rules); rules['thresholds']['minimumDurationMs'] = 8000; invalid.append(rules)
        for keywords in [['x'*101], [5], ['x\n'], ['\ud800'], ['x']*101]:
            rules = deepcopy(self.rules); rules['leftoverKeywords'] = keywords; invalid.append(rules)
        for rules in invalid:
            with self.assertRaises(ValidationError): validate_rules(rules)
        rules = deepcopy(self.rules); rules['leftoverKeywords'] = [' TODO ', '', 'TODO', '待确认', 'todo']
        self.assertEqual(validate_rules(rules)['leftoverKeywords'], ['TODO', '待确认', 'todo'])
        self.assertEqual(self.project.qc_rules, default_rules())

    def organization_entry(self, original='Alan', translation='艾伦', variants=None, **extra):
        return save_organization_entry(self.actor, self.org.pk, association_version=1, glossary_id=None,
                                       original=original, translation=translation, note='', non_recommended=variants, **extra)

    def test_length_weights_validate_persist_copy_and_preserve_legacy_requests(self):
        for key in ['fullWidthCharacterWeight', 'halfWidthCharacterWeight']:
            for value in [True, None, '0.5', 0, -1, 100.01, .005, float('inf'), float('nan')]:
                rules = deepcopy(self.rules); rules['thresholds'][key] = value
                with self.subTest(key=key, value=value), self.assertRaises(ValidationError):
                    validate_rules(rules)
        for value in [.01, .07, .5, 1, 1.25, 100]:
            rules = deepcopy(self.rules); rules['thresholds']['halfWidthCharacterWeight'] = value
            self.assertEqual(validate_rules(rules)['thresholds']['halfWidthCharacterWeight'], value)
        for key in ['maximumCharacters', 'maximumCps']:
            rules = deepcopy(self.rules); del rules['thresholds'][key]
            with self.assertRaises(ValidationError): validate_rules(rules)
        rules = deepcopy(self.rules); rules['thresholds']['unknownWeight'] = .5
        with self.assertRaises(ValidationError): validate_rules(rules)

        rules = deepcopy(self.rules)
        rules['thresholds'].update(fullWidthCharacterWeight=1.25, halfWidthCharacterWeight=.75, maximumCharacters=33)
        rules['punctuationPairs'] = ['〈〉']
        legacy = deepcopy(rules)
        del legacy['thresholds']['fullWidthCharacterWeight']
        del legacy['thresholds']['halfWidthCharacterWeight']
        del legacy['punctuationPairs']
        org_url = f'/api/organizations/{self.org.pk}/qc-rules'
        for url in [self.url, org_url]:
            saved = self.put(rules, url=url).json()['qc_rules']
            self.assertEqual(saved, {'version': 2, 'rules': rules})
            self.assertEqual(self.put(legacy, version=2, url=url).json()['qc_rules'], saved)
            partial = deepcopy(legacy); partial['thresholds']['halfWidthCharacterWeight'] = .25
            saved = self.put(partial, version=2, url=url).json()['qc_rules']
            self.assertEqual(saved['version'], 3)
            self.assertEqual(saved['rules']['thresholds']['fullWidthCharacterWeight'], 1.25)
            self.assertEqual(saved['rules']['thresholds']['halfWidthCharacterWeight'], .25)
        copied = self.create()
        self.assertEqual(copied.qc_rules, saved['rules'])
        reset = self.put(default_rules(), version=3).json()['qc_rules']['rules']
        self.assertEqual(reset['thresholds']['maximumCharacters'], 16)
        self.assertEqual(reset['thresholds']['halfWidthCharacterWeight'], .5)
        copied.refresh_from_db()
        self.assertEqual(copied.qc_rules['thresholds']['halfWidthCharacterWeight'], .25)
        self.project.refresh_from_db()
        self.assertEqual(self.project.revision, 1)

    def test_punctuation_pairs_validation_persistence_and_legacy_saves(self):
        for pairs in [None, '()', [5], ['('], ['abc'], ['( )'], ['{}'], ['\\/'], [',;'], ['，。'], ['ab'],
                      ['\ud800)'], ['()', '(]'], ['()'] * 33]:
            rules = deepcopy(self.rules); rules['punctuationPairs'] = pairs
            with self.assertRaises(ValidationError):
                validate_rules(rules)
        rules = deepcopy(self.rules)
        rules['punctuationPairs'] = [' 〈〉 ', '', '〈〉', '""', '🙶🙷']
        self.assertEqual(self.put(rules).json()['qc_rules']['rules']['punctuationPairs'], ['〈〉', '""', '🙶🙷'])
        legacy = deepcopy(self.rules); del legacy['punctuationPairs']
        self.assertEqual(self.put(legacy, version=2).json()['qc_rules']['rules']['punctuationPairs'], ['〈〉', '""', '🙶🙷'])
        self.assertEqual(self.client.get(self.url).json()['qc_rules']['version'], 2)
        org_url = f'/api/organizations/{self.org.pk}/qc-rules'
        self.assertEqual(self.put(rules, url=org_url).status_code, 200)
        self.assertEqual(self.put(legacy, version=2, url=org_url).json()['qc_rules']['rules']['punctuationPairs'], ['〈〉', '""', '🙶🙷'])
        copied = self.create()
        self.assertEqual(copied.qc_rules['punctuationPairs'], ['〈〉', '""', '🙶🙷'])
        rules['punctuationPairs'] = []
        self.assertEqual(self.put(rules, version=2).json()['qc_rules']['rules']['punctuationPairs'], [])
        self.assertEqual(self.put(legacy, version=3).json()['qc_rules']['rules']['punctuationPairs'], [])
        self.project.refresh_from_db()
        self.assertEqual(self.project.revision, 1)

    def test_glossary_variants_legacy_compatibility_validation_and_entry_cas(self):
        entry = self.organization_entry(variants=['艾倫', ' 埃伦 ', '', '艾倫'])
        self.assertEqual(entry['non_recommended'], ['艾倫', '埃伦'])
        # Old API callers omit the new field and must not clear it.
        value = self.organization_entry(entry_id=entry['id'], revision=1)
        self.assertEqual(value['non_recommended'], ['艾倫', '埃伦'])
        self.assertEqual(value['revision'], 1)
        value = self.organization_entry(variants=['埃伦'], entry_id=entry['id'], revision=1)
        self.assertEqual(value['revision'], 2)
        for variants in [['艾伦'], [5], '艾倫', ['x'*201], ['x']*101, ['艾\n倫'], ['\ud800']]:
            with self.assertRaises(ValidationError):
                self.organization_entry(variants=variants, entry_id=entry['id'], revision=2)

    def test_complete_glossary_snapshot_is_unfiltered_includes_all_pages_and_fork(self):
        for index in range(30): self.organization_entry(f'A{index:02}', f'T{index}', [f'bad{index}'])
        first = glossary_services.read_context(self.member, self.org.pk, self.project.pk)
        self.assertLess(len(first['entries']), 30)
        snapshot = glossary_services.qc_snapshot(self.member, self.org.pk, self.project.pk)
        self.assertEqual(len(snapshot['entries']), 30)
        self.assertTrue(any(row['non_recommended'] == ['bad29'] for row in snapshot['entries']))
        fork = glossary_services.change_association(self.member, self.org.pk, self.project.pk, association_version=1,
                                                   glossary_id=first['table']['id'], fork=True)
        copied = glossary_services.qc_snapshot(self.member, self.org.pk, self.project.pk)
        self.assertNotEqual(snapshot['table_id'], copied['table_id'])
        self.assertEqual(copied['association_version'], 2)
        self.assertEqual(len(copied['entries']), 30)
        self.assertEqual(sorted(row['non_recommended'] for row in copied['entries']), sorted(row['non_recommended'] for row in snapshot['entries']))
        self.organization_entry('Later', '以后', ['after'])
        self.assertEqual(glossary_services.qc_snapshot(self.member, self.org.pk, self.project.pk), copied)
        self.assertEqual(Entry.objects.filter(glossary_id=fork['table']['id']).count(), 30)
        self.assertEqual(self.client.get(self.base + '/glossary/qc-snapshot').status_code, 200)
        self.client.force_login(self.stranger)
        self.assertEqual(self.client.get(self.base + '/glossary/qc-snapshot').status_code, 403)

    def test_http_variants_compatibility_and_strict_payload(self):
        url = f'/api/organizations/{self.org.pk}/glossary'
        data = dict(association_version=1, glossary_id=None, original='Alan', translation='艾伦', note='')
        def post(values):
            return self.client.post(url, values, content_type='application/json', HTTP_X_CSRFTOKEN=self.client.cookies['csrftoken'].value)
        self.assertEqual(post({**data, 'non_recommended': None}).status_code, 400)
        self.assertEqual(post({**data, 'document': {}}).status_code, 400)
        self.assertEqual(post(data).json()['entry']['non_recommended'], [])
        result = post({**data, 'original': 'B', 'non_recommended': ['艾倫']})
        self.assertEqual(result.json()['entry']['non_recommended'], ['艾倫'])




class QcRulesTransactionTests(TransactionTestCase):
    def test_redundant_break_migrations_preserve_switches_thresholds_and_versions(self):
        actor = User.objects.create_user('old-breaks')
        org = create_organization('Old breaks', actor.pk)
        project = create_project(actor, org.pk, name='Old breaks', description='', media=MEDIA, source=None)
        original_document, original_updated_at = deepcopy(project.document), project.updated_at
        executor = MigrationExecutor(connection)
        old = [('organizations', '0007_qc_length_weights'), ('projects', '0009_qc_length_weights')]
        executor.migrate(old)
        legacy = default_rules(); del legacy['enabled']['redundant-break']
        legacy['enabled']['edge-space'] = True
        legacy['enabled']['text-long'] = False
        legacy['thresholds']['maximumCharacters'] = 37
        explicit = deepcopy(legacy); explicit['enabled']['redundant-break'] = True
        try:
            apps = executor.loader.project_state(old).apps
            apps.get_model('organizations', 'Organization').objects.filter(pk=org.pk).update(qc_rules=explicit, qc_rules_version=7)
            apps.get_model('projects', 'Project').objects.filter(pk=project.pk).update(qc_rules=legacy, qc_rules_version=4)
        finally:
            executor = MigrationExecutor(connection); executor.migrate(executor.loader.graph.leaf_nodes())
        org.refresh_from_db(); project.refresh_from_db()
        self.assertEqual(org.qc_rules, explicit)
        expected = deepcopy(legacy); expected['enabled']['redundant-break'] = False
        self.assertEqual(project.qc_rules, expected)
        self.assertEqual((org.qc_rules_version, project.qc_rules_version, project.revision), (7, 4, 1))
        self.assertEqual(project.document, original_document)
        self.assertEqual(project.updated_at, original_updated_at)

    def test_weight_migrations_only_fill_missing_keys_and_preserve_resource_state(self):
        actor = User.objects.create_user('old-length-weights')
        org = create_organization('Old lengths', actor.pk)
        project = create_project(actor, org.pk, name='Old lengths', description='', media=MEDIA, source=None)
        original_document, original_updated_at = deepcopy(project.document), project.updated_at
        executor = MigrationExecutor(connection)
        old = [('organizations', '0006_qc_punctuation_pairs'), ('projects', '0008_qc_punctuation_pairs')]
        executor.migrate(old)
        legacy = default_rules()
        del legacy['thresholds']['fullWidthCharacterWeight']
        del legacy['thresholds']['halfWidthCharacterWeight']
        legacy['thresholds']['maximumCharacters'] = 37
        legacy['enabled']['text-long'] = False
        legacy['punctuationPairs'] = ['〈〉']
        partial = deepcopy(legacy); partial['thresholds']['fullWidthCharacterWeight'] = 1.75
        try:
            apps = executor.loader.project_state(old).apps
            apps.get_model('organizations', 'Organization').objects.filter(pk=org.pk).update(qc_rules=partial, qc_rules_version=7)
            apps.get_model('projects', 'Project').objects.filter(pk=project.pk).update(qc_rules=legacy, qc_rules_version=4)
        finally:
            executor = MigrationExecutor(connection); executor.migrate(executor.loader.graph.leaf_nodes())
        org.refresh_from_db(); project.refresh_from_db()
        expected = deepcopy(legacy)
        expected['thresholds'].update(fullWidthCharacterWeight=1, halfWidthCharacterWeight=.5)
        self.assertEqual(project.qc_rules, expected)
        expected['thresholds']['fullWidthCharacterWeight'] = 1.75
        self.assertEqual(org.qc_rules, expected)
        self.assertEqual((org.qc_rules_version, project.qc_rules_version, project.revision), (7, 4, 1))
        self.assertEqual(project.document, original_document)
        self.assertEqual(project.updated_at, original_updated_at)

    def test_pair_migrations_preserve_existing_configuration_versions_and_subtitles(self):
        actor = User.objects.create_user('old-pairs')
        org = create_organization('Old pairs', actor.pk)
        project = create_project(actor, org.pk, name='Old pairs', description='', media=MEDIA, source=None)
        original_document = deepcopy(project.document)
        executor = MigrationExecutor(connection)
        old = [('organizations', '0005_organization_qc_rules_organization_qc_rules_version'),
               ('projects', '0007_project_qc_rules_project_qc_rules_version')]
        executor.migrate(old)
        old_rules = default_rules(); del old_rules['punctuationPairs']
        old_rules['enabled']['unpaired-punctuation'] = True
        old_rules['thresholds']['maximumCps'] = 35
        try:
            apps = executor.loader.project_state(old).apps
            apps.get_model('organizations', 'Organization').objects.filter(pk=org.pk).update(qc_rules=old_rules, qc_rules_version=4)
            apps.get_model('projects', 'Project').objects.filter(pk=project.pk).update(qc_rules=old_rules, qc_rules_version=3)
        finally:
            executor = MigrationExecutor(connection); executor.migrate(executor.loader.graph.leaf_nodes())
        org.refresh_from_db(); project.refresh_from_db()
        expected = {**old_rules, 'punctuationPairs': default_rules()['punctuationPairs']}
        self.assertEqual(org.qc_rules, expected)
        self.assertEqual(project.qc_rules, expected)
        self.assertEqual((org.qc_rules_version, project.qc_rules_version, project.revision), (4, 3, 1))
        self.assertEqual(project.document, original_document)

    def test_same_project_version_has_one_winner(self):
        actor = User.objects.create_user('qc-racer')
        org = create_organization('Race', actor.pk)
        project = create_project(actor, org.pk, name='Race', description='', media=MEDIA, source=None)
        barrier = Barrier(2)
        def write(keyword):
            connections.close_all()
            try:
                barrier.wait(timeout=10)
                rules = default_rules(); rules['leftoverKeywords'] = [keyword]
                replace_rules(actor, org.pk, project.pk, version=1, rules=rules)
                return 'saved'
            except QcRulesConflict:
                return 'conflict'
            finally:
                connections.close_all()
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertCountEqual(pool.map(write, ['One', 'Two']), ['saved', 'conflict'])
        self.assertEqual(Project.objects.get(pk=project.pk).qc_rules_version, 2)

    def test_migrations_initialize_independent_compatibility_rules_and_empty_variants(self):
        actor = User.objects.create_user('old-qc')
        org = create_organization('Old', actor.pk)
        executor = MigrationExecutor(connection)
        old = [('organizations', '0004_organization_speaker_rules_and_more'), ('projects', '0006_project_speaker_rules_project_speaker_rules_version'), ('glossary', '0002_glossary_is_organization_default_and_more')]
        executor.migrate(old)
        try:
            apps = executor.loader.project_state(old).apps
            from ass_format import empty_document
            doc = empty_document()
            project = apps.get_model('projects', 'Project').objects.create(organization_id=org.pk, name='Old', document=doc,
                media=MEDIA, created_by_id=actor.pk, updated_by_id=actor.pk)
            table = apps.get_model('glossary', 'Glossary').objects.create(organization_id=org.pk, name='Old', created_by_id=actor.pk)
            entry = apps.get_model('glossary', 'Entry').objects.create(glossary_id=table.pk, original='A', translation='甲', updated_by_id=actor.pk)
        finally:
            executor = MigrationExecutor(connection); executor.migrate(executor.loader.graph.leaf_nodes())
        project = Project.objects.get(pk=project.pk)
        from organizations.models import Organization
        org = Organization.objects.get(pk=org.pk)
        # Historical migrations keep their frozen length limit when system defaults change.
        compatibility_rules = default_rules()
        compatibility_rules['thresholds']['maximumCharacters'] = 80
        self.assertEqual(project.qc_rules, compatibility_rules)
        self.assertEqual(org.qc_rules, compatibility_rules)
        self.assertEqual(project.qc_rules_version, 1)
        self.assertEqual(Entry.objects.get(pk=entry.pk).non_recommended, [])
        self.assertEqual(project.revision, 1)
        self.assertEqual(project.document, doc)
        org.qc_rules['enabled']['short-gap'] = True; org.save(update_fields=['qc_rules'])
        project.refresh_from_db(); self.assertFalse(project.qc_rules['enabled']['short-gap'])
