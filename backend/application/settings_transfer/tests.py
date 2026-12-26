"""Portable files, atomic application and existing permission/revision contracts."""
from copy import deepcopy
from unittest.mock import patch
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from django.db import connections
from django.core.exceptions import PermissionDenied, ValidationError
from django.test import Client, TestCase, TransactionTestCase
from accounts.models import User
from accounts.services import save_settings, settings_for
from ass_format import empty_document, apply_style_operation, AssError
from organizations import services as organizations, qc_rules, style_templates
from projects.services import create_project, set_archived
from projects.style_services import change_styles
from projects.models import Project
from projects import glossary_services
from glossary import services as glossary
from glossary.models import Entry, Glossary
from .services import export_settings, preview_settings, import_settings, TransferConflict

MEDIA = {'sha256': 'a' * 64, 'size': 100, 'duration_ms': 5000}


class SettingsTransferTests(TestCase):
    def setUp(self):
        self.actor = User.objects.create_user('transfer-owner')
        self.member = User.objects.create_user('transfer-member')
        self.other = User.objects.create_user('transfer-outsider')
        self.org = organizations.create_organization('Source', self.actor.pk)
        organizations.add_member(self.actor, self.org.pk, self.member.username)
        self.target_org = organizations.create_organization('Target', self.actor.pk)
        self.project = create_project(self.actor, self.org.pk, name='Project', description='keep', media=MEDIA, source=None)
        self.target = create_project(self.actor, self.org.pk, name='Target', description='', media=MEDIA, source=None)

    def bundle(self, scope, keys=None):
        result = export_settings(self.actor, scope, self.org.pk if scope != 'personal' else None,
                                 self.project.pk if scope == 'project' else None)
        if keys is not None:
            result['sections'] = {key: result['sections'][key] for key in keys}
        return result

    def preview_apply(self, bundle, keys, scope='organization', org=None, project=None, actor=None):
        args = dict(actor=actor or self.actor, scope=scope, bundle=bundle,
                    organization_id=org or self.org.pk if scope != 'personal' else None, project_id=project)
        preview = preview_settings(**args)
        return import_settings(**args, sections=keys, token=preview['token'])

    def test_qc_redundant_break_roundtrip_and_legacy_v1_files(self):
        for scope in ['organization', 'project']:
            bundle = self.bundle(scope, ['qc'])
            bundle['sections']['qc']['enabled']['redundant-break'] = True
            bundle['sections']['qc']['thresholds']['maximumCharacters'] = 29
            args = {'scope': scope, 'project': self.project.pk if scope == 'project' else None}
            self.preview_apply(bundle, ['qc'], **args)
            exported = self.bundle(scope, ['qc'])
            self.assertEqual(exported['sections']['qc'], bundle['sections']['qc'])
            # Legacy v1 has a defined false default, rather than inheriting true.
            del bundle['sections']['qc']['enabled']['redundant-break']
            self.preview_apply(bundle, ['qc'], **args)
            exported = self.bundle(scope, ['qc'])
            self.assertFalse(exported['sections']['qc']['enabled']['redundant-break'])
            self.assertEqual(exported['sections']['qc']['thresholds']['maximumCharacters'], 29)
            self.assertFalse(exported['sections']['qc']['enabled']['edge-space'])
            self.project.refresh_from_db(); self.assertEqual(self.project.revision, 1)

    def test_personal_selected_groups_only_and_no_identity_data(self):
        save_settings(self.actor, {'audio_display_mode': 'waveform', 'show_keyframes': False})
        bundle = self.bundle('personal')
        self.assertEqual(set(bundle['sections']), {'language', 'display', 'shortcuts'})
        serialized = str(bundle)
        for excluded in ('handbook_seen', 'password', 'username', 'defaults'):
            self.assertNotIn(excluded, serialized)
        preview = preview_settings(self.member, 'personal', bundle)
        result = import_settings(self.member, 'personal', bundle, ['display'], preview['token'])
        self.assertEqual(set(result['personal']), {'slow_audition_rate', 'audio_display_mode', 'show_keyframes', 'show_video_keyframes'})
        self.assertEqual(settings_for(self.member)['audio_display_mode'], 'waveform')
        self.assertEqual(settings_for(self.member)['shortcut_overrides'], {})

    def test_slow_audition_roundtrip_and_old_v1_display_preserve_missing_rate(self):
        save_settings(self.actor, {'slow_audition_rate': .6, 'audio_display_mode': 'waveform'})
        bundle = export_settings(self.actor, 'personal')
        self.assertEqual(bundle['sections']['display']['slow_audition_rate'], .6)
        preview = preview_settings(self.member, 'personal', bundle)
        imported = import_settings(self.member, 'personal', bundle, ['display'], preview['token'])
        self.assertEqual(imported['personal']['slow_audition_rate'], .6)
        self.assertEqual(settings_for(self.member)['slow_audition_rate'], .6)
        legacy = deepcopy(bundle)
        del legacy['sections']['display']['slow_audition_rate']
        save_settings(self.member, {'slow_audition_rate': .9})
        preview = preview_settings(self.member, 'personal', legacy)
        result = import_settings(self.member, 'personal', legacy, ['display'], preview['token'])
        self.assertNotIn('slow_audition_rate', result['personal'])
        self.assertEqual(settings_for(self.member)['slow_audition_rate'], .9)

    def test_org_qc_speakers_and_permissions_are_independent_of_project(self):
        bundle = self.bundle('organization', ['qc', 'speakers', 'permissions'])
        bundle['sections']['qc']['enabled']['short-gap'] = True
        bundle['sections']['speakers'] = [{'aliases': ['hero'], 'style_name': 'Hero'}]
        bundle['sections']['permissions']['edit_subtitles'] = False
        self.preview_apply(bundle, ['qc', 'speakers', 'permissions'])
        self.org.refresh_from_db(); self.project.refresh_from_db()
        self.assertTrue(self.org.qc_rules['enabled']['short-gap'])
        self.assertEqual(self.org.speaker_rules, bundle['sections']['speakers'])
        self.assertFalse(self.org.member_permissions['edit_subtitles'])
        self.assertFalse(self.project.qc_rules['enabled']['short-gap'])
        self.assertEqual(self.project.revision, 1)

    def test_project_styles_preserve_ids_cues_source_and_extra_styles(self):
        base = self.target.document
        self.target = change_styles(self.actor, self.org.pk, self.target.pk, self.target.revision, base,
            {'type': 'create', 'name': 'Keep', 'fields': base['styles'][0]['fields']})
        before = deepcopy(self.target.document)
        bundle = self.bundle('project', ['styles'])
        bundle['sections']['styles'][0]['fields']['Fontsize'] = '42'
        bundle['sections']['styles'].append({'name': 'Imported', 'fields': deepcopy(before['styles'][0]['fields'])})
        self.preview_apply(bundle, ['styles'], scope='project', project=self.target.pk)
        self.target.refresh_from_db()
        doc = self.target.document
        self.assertEqual(doc['cues'], before['cues'])
        self.assertEqual(doc['source'], before['source'])
        self.assertEqual(doc['styles'][0]['id'], before['styles'][0]['id'])
        self.assertEqual(doc['styles'][0]['source_name'], before['styles'][0]['source_name'])
        self.assertEqual(doc['styles'][0]['fields']['Fontsize'], '42')
        self.assertEqual(doc['styles'][1], before['styles'][1])
        self.assertIsNone(doc['styles'][2]['origin'])
        self.assertEqual(self.target.revision, 3)

    def test_templates_update_by_name_preserve_identity_and_keep_missing(self):
        fields = self.project.document['styles'][0]['fields']
        reference = {'play_res_x': 1920, 'play_res_y': 1080, 'scaled_border_and_shadow': True}
        source = style_templates.create_template(self.actor, self.org.pk, name='Main', fields=fields, reference=reference, source_label='source')
        existing = style_templates.create_template(self.actor, self.target_org.pk, name='Main', fields={**fields, 'Fontsize': '30'}, reference=reference, source_label='target')
        style_templates.create_template(self.actor, self.target_org.pk, name='Keep', fields=fields, reference=reference, source_label='')
        bundle = self.bundle('organization', ['templates'])
        self.assertNotIn('id', bundle['sections']['templates'][0])
        self.preview_apply(bundle, ['templates'], org=self.target_org.pk)
        rows = style_templates.list_templates(self.actor, self.target_org.pk)
        self.assertEqual(len(rows), 2)
        main = next(row for row in rows if row['name'] == 'Main')
        self.assertEqual(main['id'], existing['id'])
        self.assertNotEqual(main['id'], source['id'])
        self.assertEqual(main['fields'], fields)

    def test_stale_selected_group_rejected_but_unselected_changes_do_not_block(self):
        bundle = self.bundle('organization', ['qc', 'speakers'])
        bundle['sections']['speakers'] = [{'aliases': ['a'], 'style_name': 'Default'}]
        preview = preview_settings(self.actor, 'organization', bundle, self.org.pk)
        rules = deepcopy(self.org.qc_rules); rules['enabled']['short-gap'] = True
        qc_rules.replace_rules(self.actor, self.org.pk, version=1, rules=rules)
        with self.assertRaises(TransferConflict):
            import_settings(self.actor, 'organization', bundle, ['qc', 'speakers'], preview['token'], self.org.pk)
        self.org.refresh_from_db(); self.assertEqual(self.org.speaker_rules, [])
        import_settings(self.actor, 'organization', bundle, ['speakers'], preview['token'], self.org.pk)
        self.org.refresh_from_db(); self.assertEqual(self.org.speaker_rules, bundle['sections']['speakers'])

    def test_file_target_account_and_expiry_bound_to_preview(self):
        bundle = self.bundle('organization', ['qc'])
        preview = preview_settings(self.actor, 'organization', bundle, self.org.pk)
        changed = deepcopy(bundle); changed['sections']['qc']['enabled']['short-gap'] = True
        with self.assertRaises(TransferConflict):
            import_settings(self.actor, 'organization', changed, ['qc'], preview['token'], self.org.pk)
        with self.assertRaises(TransferConflict):
            import_settings(self.actor, 'organization', bundle, ['qc'], preview['token'], self.target_org.pk)
        with self.assertRaises(TransferConflict):
            import_settings(self.member, 'organization', bundle, ['qc'], preview['token'], self.org.pk)
        with patch('django.core.signing.time.time', return_value=10_000_000_000):
            with self.assertRaises(TransferConflict):
                import_settings(self.actor, 'organization', bundle, ['qc'], preview['token'], self.org.pk)

    def test_atomic_rollback_after_an_earlier_group_saved(self):
        bundle = self.bundle('organization', ['qc', 'templates'])
        bundle['sections']['qc']['enabled']['short-gap'] = True
        bundle['sections']['templates'] = [{'name': 'Added', 'fields': self.project.document['styles'][0]['fields'],
            'reference': {'play_res_x': 1920, 'play_res_y': 1080, 'scaled_border_and_shadow': True}, 'source_label': ''}]
        preview = preview_settings(self.actor, 'organization', bundle, self.org.pk)
        with patch('organizations.style_templates.create_template', side_effect=ValidationError('injected failure')):
            with self.assertRaises(ValidationError):
                import_settings(self.actor, 'organization', bundle, ['qc', 'templates'], preview['token'], self.org.pk)
        self.org.refresh_from_db()
        self.assertEqual(self.org.qc_rules_version, 1)
        self.assertFalse(self.org.qc_rules['enabled']['short-gap'])

    def test_member_permissions_are_rechecked_after_preview(self):
        permissions = organizations.read_permissions(self.actor, self.org.pk)
        organizations.save_permissions(self.actor, self.org.pk,
            permissions={**permissions['permissions'], 'manage_project_styles': False}, revision=permissions['revision'])
        bundle = self.bundle('project', ['qc', 'styles'])
        preview = preview_settings(self.member, 'project', bundle, self.org.pk, self.project.pk)
        groups = {row['key']: row for row in preview['sections']}
        self.assertTrue(groups['qc']['allowed']); self.assertFalse(groups['styles']['allowed'])
        with self.assertRaises(PermissionDenied):
            import_settings(self.member, 'project', bundle, ['styles'], preview['token'], self.org.pk, self.project.pk)
        organizations.change_member(self.actor, self.org.pk, self.org.memberships.get(user=self.member).pk)
        with self.assertRaises(PermissionDenied):
            import_settings(self.member, 'project', bundle, ['qc'], preview['token'], self.org.pk, self.project.pk)

    def test_archived_project_can_export_but_cannot_import(self):
        bundle = self.bundle('project', ['qc'])
        preview = preview_settings(self.actor, 'project', bundle, self.org.pk, self.project.pk)
        set_archived(self.actor, self.org.pk, self.project.pk, 1, archived=True)
        self.assertEqual(export_settings(self.actor, 'project', self.org.pk, self.project.pk)['scope'], 'project')
        from projects.services import ProjectConflict
        with self.assertRaises(ProjectConflict):
            import_settings(self.actor, 'project', bundle, ['qc'], preview['token'], self.org.pk, self.project.pk)

    def test_strict_file_validation_and_preview_has_no_side_effects(self):
        bundle = self.bundle('organization', ['qc'])
        before = self.org.qc_rules_version
        for mutate in (
            lambda value: value.update(version=True),
            lambda value: value.update(scope='project'),
            lambda value: value['sections'].update(password='secret'),
            lambda value: value['sections']['qc']['thresholds'].update(maximumCps=float('nan')),
        ):
            invalid = deepcopy(bundle); mutate(invalid)
            with self.assertRaises(ValidationError):
                preview_settings(self.actor, 'organization', invalid, self.org.pk)
        preview_settings(self.actor, 'organization', bundle, self.org.pk)
        self.org.refresh_from_db(); self.assertEqual(self.org.qc_rules_version, before)

    def test_http_session_csrf_account_and_roundtrip(self):
        client = Client(enforce_csrf_checks=True)
        base = f'/api/organizations/{self.org.pk}/settings-transfer'
        self.assertEqual(client.get(base + '/export').status_code, 401)
        client.force_login(self.actor); client.get('/api/auth/session')
        bundle = client.get(base + '/export').json()['bundle']
        bundle['sections'] = {'qc': bundle['sections']['qc']}
        self.assertEqual(client.post(base + '/preview', {'bundle': bundle}, content_type='application/json').status_code, 403)
        headers = {'HTTP_X_CSRFTOKEN': client.cookies['csrftoken'].value}
        response = client.post(base + '/preview', {'bundle': bundle}, content_type='application/json', **headers)
        self.assertEqual(response.status_code, 200, response.content)
        data = {'bundle': bundle, 'sections': ['qc'], 'token': response.json()['token']}
        self.assertEqual(client.post(base + '/apply', data, content_type='application/json', **headers, HTTP_X_CUERELAY_USER='999999').status_code, 409)
        self.assertEqual(client.post(base + '/apply', data, content_type='application/json', **headers).status_code, 200)
        client.force_login(self.member)
        exported = client.get(base + '/export').json()['bundle']
        self.assertNotIn('permissions', exported['sections'])

    def add_term(self, original, translation, org=None, note='', non_recommended=None):
        org = org or self.org
        table = glossary.organization_table(self.actor, org.pk)
        return glossary.save_organization_entry(self.actor, org.pk, association_version=1,
            glossary_id=table['id'] if table else None, original=original, translation=translation,
            note=note, non_recommended=non_recommended or [])

    def glossary_file(self, terms, scope='organization'):
        bundle = self.bundle(scope, ['glossary'])
        bundle['sections']['glossary'] = [dict(original=original, translation=translation, note='imported', non_recommended=[])
                                          for original, translation in terms]
        return bundle

    def test_glossary_overwrites_translation_by_original_and_preserves_other_terms(self):
        existing = self.add_term('Sakura', '樱花', org=self.target_org, note='old', non_recommended=['小樱'])
        keep = self.add_term('Keep', '保留', org=self.target_org)
        bundle = self.glossary_file([('Sakura', '小樱'), ('New', '新增')])
        preview = preview_settings(self.actor, 'organization', bundle, self.target_org.pk)
        item = preview['sections'][0]
        self.assertEqual((item['added'], item['updated'], item['unchanged']), (1, 1, 0))
        import_settings(self.actor, 'organization', bundle, ['glossary'], preview['token'], self.target_org.pk)
        row = Entry.objects.get(pk=existing['id'])
        self.assertEqual((row.original, row.translation, row.note, row.non_recommended, row.revision),
                         ('Sakura', '小樱', 'imported', [], 2))
        self.assertEqual(Entry.objects.get(pk=keep['id']).translation, '保留')
        self.assertEqual(Entry.objects.filter(glossary_id=row.glossary_id).count(), 3)
        self.preview_apply(bundle, ['glossary'], org=self.target_org.pk)
        row.refresh_from_db(); self.assertEqual(row.revision, 2)

    def test_project_glossary_import_forks_default_without_touching_org_or_document(self):
        source = self.add_term('Sakura', '樱花')
        self.add_term('Keep', '保留')
        before = deepcopy(self.project.document)
        bundle = self.glossary_file([('Sakura', '小樱')], 'project')
        preview = preview_settings(self.actor, 'project', bundle, self.org.pk, self.project.pk)
        self.assertTrue(preview['sections'][0]['creates_project_copy'])
        import_settings(self.actor, 'project', bundle, ['glossary'], preview['token'], self.org.pk, self.project.pk)
        self.project.refresh_from_db()
        self.assertEqual(self.project.revision, 1)
        self.assertEqual(self.project.document, before)
        self.assertEqual(self.project.glossary_version, 2)
        row = Entry.objects.get(glossary_id=self.project.glossary_id, original='Sakura')
        self.assertNotEqual(str(row.pk), source['id'])
        self.assertEqual(row.translation, '小樱')
        self.assertEqual(Entry.objects.get(pk=source['id']).translation, '樱花')
        self.assertEqual(Entry.objects.get(glossary_id=self.project.glossary_id, original='Keep').translation, '保留')
        table_id = self.project.glossary_id
        self.preview_apply(bundle, ['glossary'], scope='project', project=self.project.pk)
        self.project.refresh_from_db(); self.assertEqual(self.project.glossary_id, table_id)

    def test_full_files_roundtrip_in_all_three_scopes(self):
        self.add_term('Sakura', '樱花')
        for scope in ('personal', 'organization', 'project'):
            bundle = self.bundle(scope)
            args = dict(actor=self.actor, scope=scope, bundle=bundle,
                        organization_id=self.target_org.pk if scope == 'organization' else self.org.pk if scope == 'project' else None,
                        project_id=self.target.pk if scope == 'project' else None)
            preview = preview_settings(**args)
            keys = [row['key'] for row in preview['sections'] if row['allowed']]
            self.assertEqual(set(keys), set(bundle['sections']))
            import_settings(**args, sections=keys, token=preview['token'])
            after = export_settings(self.actor, scope, args['organization_id'], args['project_id'])
            self.assertEqual(after['sections'], bundle['sections'])

    def test_glossary_conflict_disables_only_that_group_and_never_picks_a_translation(self):
        self.add_term('Sakura', '樱花')
        self.add_term('Sakura', '小樱')
        bundle = self.glossary_file([('Sakura', '新译名')])
        bundle['sections']['qc'] = deepcopy(self.org.qc_rules)
        bundle['sections']['qc']['enabled']['short-gap'] = True
        preview = preview_settings(self.actor, 'organization', bundle, self.org.pk)
        item = next(row for row in preview['sections'] if row['key'] == 'glossary')
        self.assertFalse(item['allowed']); self.assertEqual(item['conflicting_originals'], ['Sakura'])
        with self.assertRaises(ValidationError):
            import_settings(self.actor, 'organization', bundle, ['qc', 'glossary'], preview['token'], self.org.pk)
        self.org.refresh_from_db(); self.assertEqual(self.org.qc_rules_version, 1)
        self.assertEqual(set(Entry.objects.filter(original='Sakura').values_list('translation', flat=True)), {'樱花', '小樱'})
        import_settings(self.actor, 'organization', bundle, ['qc'], preview['token'], self.org.pk)
        self.org.refresh_from_db(); self.assertTrue(self.org.qc_rules['enabled']['short-gap'])

    def test_multiple_incoming_translations_are_ambiguous_but_unmentioned_terms_are_preserved(self):
        self.add_term('Sakura', '樱花'); self.add_term('Sakura', '小樱')
        bundle = self.glossary_file([('Other', '其他'), ('Other', '另一译名')])
        preview = preview_settings(self.actor, 'organization', bundle, self.org.pk)
        self.assertEqual(preview['sections'][0]['conflicting_originals'], ['Other'])
        bundle = self.glossary_file([('Other', '其他')])
        self.preview_apply(bundle, ['glossary'])
        self.assertEqual(Entry.objects.filter(original='Sakura').count(), 2)
        self.assertEqual(Entry.objects.get(original='Other').translation, '其他')

    def test_glossary_changes_after_preview_are_detected_before_any_group_writes(self):
        row = self.add_term('Sakura', '樱花')
        bundle = self.glossary_file([('Sakura', '小樱')])
        bundle['sections']['qc'] = deepcopy(self.org.qc_rules)
        bundle['sections']['qc']['enabled']['short-gap'] = True
        preview = preview_settings(self.actor, 'organization', bundle, self.org.pk)
        glossary.save_organization_entry(self.actor, self.org.pk, association_version=1, glossary_id=str(Entry.objects.get(pk=row['id']).glossary_id),
            entry_id=row['id'], revision=1, original='Sakura', translation='远端译名', note='remote')
        with self.assertRaises(TransferConflict):
            import_settings(self.actor, 'organization', bundle, ['qc', 'glossary'], preview['token'], self.org.pk)
        self.org.refresh_from_db(); self.assertEqual(self.org.qc_rules_version, 1)
        self.assertEqual(Entry.objects.get(pk=row['id']).translation, '远端译名')

    def test_project_import_requires_existing_fork_and_edit_capabilities(self):
        bundle = self.glossary_file([('Sakura', '小樱')], 'project')
        permissions = organizations.read_permissions(self.actor, self.org.pk)
        organizations.save_permissions(self.actor, self.org.pk,
            permissions={**permissions['permissions'], 'fork_project_glossary': False}, revision=permissions['revision'])
        preview = preview_settings(self.member, 'project', bundle, self.org.pk, self.project.pk)
        self.assertFalse(preview['sections'][0]['allowed'])
        with self.assertRaises(PermissionDenied):
            import_settings(self.member, 'project', bundle, ['glossary'], preview['token'], self.org.pk, self.project.pk)
        self.assertFalse(Glossary.objects.filter(is_organization_default=False).exists())

    def test_failed_project_glossary_merge_rolls_back_copy_association_and_qc(self):
        self.add_term('Sakura', '樱花'); self.add_term('Sakura', '小樱')
        bundle = self.glossary_file([('Sakura', '新译名')], 'project')
        bundle['sections']['qc'] = deepcopy(self.project.qc_rules)
        bundle['sections']['qc']['enabled']['short-gap'] = True
        preview = preview_settings(self.actor, 'project', bundle, self.org.pk, self.project.pk)
        count = Glossary.objects.count()
        with self.assertRaises(ValidationError):
            import_settings(self.actor, 'project', bundle, ['qc', 'glossary'], preview['token'], self.org.pk, self.project.pk)
        self.project.refresh_from_db()
        self.assertIsNone(self.project.glossary_id)
        self.assertEqual(self.project.glossary_version, 1)
        self.assertEqual(self.project.qc_rules_version, 1)
        self.assertEqual(Glossary.objects.count(), count)

    def test_legacy_shared_project_glossary_is_copied_before_import(self):
        self.add_term('Sakura', '樱花')
        table = glossary_services.change_association(self.actor, self.org.pk, self.project.pk,
            association_version=1, glossary_id=None, fork=True)['table']
        # Reproduce a supported legacy shared association without adding a new
        # production API for choosing arbitrary tables.
        Project.objects.filter(pk=self.target.pk).update(glossary_id=table['id'])
        bundle = self.glossary_file([('Sakura', '小樱')], 'project')
        preview = preview_settings(self.actor, 'project', bundle, self.org.pk, self.project.pk)
        self.assertTrue(preview['sections'][0]['creates_project_copy'])
        import_settings(self.actor, 'project', bundle, ['glossary'], preview['token'], self.org.pk, self.project.pk)
        self.project.refresh_from_db(); self.target.refresh_from_db()
        self.assertNotEqual(self.project.glossary_id, self.target.glossary_id)
        self.assertEqual(Entry.objects.get(glossary_id=self.target.glossary_id, original='Sakura').translation, '樱花')
        self.assertEqual(Entry.objects.get(glossary_id=self.project.glossary_id, original='Sakura').translation, '小樱')


class ConcurrentSettingsImportTests(TransactionTestCase):
    def test_competing_imports_cannot_overwrite_the_first_result(self):
        actor = User.objects.create_user('concurrent-transfer')
        org = organizations.create_organization('Concurrent', actor.pk)
        row = glossary.save_organization_entry(actor, org.pk, association_version=1, glossary_id=None,
            original='Sakura', translation='樱花', note='')
        bundle = export_settings(actor, 'organization', org.pk)
        bundle['sections'] = {'glossary': [dict(original='Sakura', translation='小樱', note='', non_recommended=[])]}
        preview = preview_settings(actor, 'organization', bundle, org.pk)
        barrier = Barrier(2)

        def run(_):
            try:
                barrier.wait(timeout=10)
                import_settings(actor, 'organization', bundle, ['glossary'], preview['token'], org.pk)
                return 'saved'
            except TransferConflict:
                return 'conflict'
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(run, range(2)))
        self.assertCountEqual(outcomes, ['saved', 'conflict'])
        entry = Entry.objects.get(pk=row['id'])
        self.assertEqual((entry.translation, entry.revision), ('小樱', 2))
