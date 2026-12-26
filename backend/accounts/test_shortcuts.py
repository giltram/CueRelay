from django.core.exceptions import ValidationError
from django.test import SimpleTestCase
from .shortcuts import DEFAULTS, effective_bindings, validate_overrides


class SubtitleFocusShortcutTests(SimpleTestCase):
    def test_defaults_and_exact_choices(self):
        self.assertEqual(DEFAULTS['toggle-text-focus']['bindings'], ['Tab'])
        self.assertEqual(validate_overrides({'toggle-text-focus': ['Tab']}), {})
        custom = {'toggle-text-focus': ['Ctrl+Space']}
        self.assertEqual(validate_overrides(custom), custom)
        for invalid in [[], ['Tab', 'Ctrl+Space'], ['KeyT'], ['Shift+KeyT'], ['Space'],
                        ['Meta+Space'], ['Ctrl+Shift+Space'], ['Shift+Tab'], [None], [{}]]:
            with self.subTest(invalid=invalid), self.assertRaises(ValidationError):
                validate_overrides({'toggle-text-focus': invalid})

    def test_choice_conflicts_with_other_commands(self):
        validate_overrides({'split-text': ['Ctrl+Space']})
        with self.assertRaises(ValidationError):
            validate_overrides({'toggle-text-focus': ['Ctrl+Space'], 'split-text': ['Ctrl+Space']})


class LoopShortcutTests(SimpleTestCase):
    def test_default_custom_disable_and_conflicts(self):
        self.assertEqual(DEFAULTS['loop-selection']['bindings'], ['Shift+Space'])
        for value in [{}, {'loop-selection': ['Shift+Space']}, {'loop-selection': []},
                      {'loop-selection': ['KeyR']}]:
            validate_overrides(value)
        legacy = {'split-text': ['Shift+Space']}
        self.assertEqual(validate_overrides(legacy), legacy)
        self.assertEqual(effective_bindings('loop-selection', legacy), [])
        with self.assertRaises(ValidationError):
            validate_overrides({**legacy, 'loop-selection': ['Shift+Space']})


class HistoryShortcutTests(SimpleTestCase):
    def test_shared_defaults_and_custom_history_bindings(self):
        self.assertEqual(DEFAULTS['undo']['bindings'], ['Ctrl+KeyZ', 'Meta+KeyZ'])
        self.assertEqual(DEFAULTS['redo']['bindings'], ['Ctrl+Shift+KeyZ', 'Meta+Shift+KeyZ'])
        for value in [{}, {'undo': []}, {'redo': ['Alt+KeyR']}, {'undo': DEFAULTS['undo']['bindings']}]:
            validate_overrides(value)

    def test_legacy_explicit_bindings_win_over_new_defaults(self):
        legacy = {'split-text': ['Ctrl+KeyZ'], 'split-playhead': ['Meta+Shift+KeyZ']}
        self.assertEqual(validate_overrides(legacy), legacy)
        self.assertEqual(effective_bindings('undo', legacy), ['Meta+KeyZ'])
        self.assertEqual(effective_bindings('redo', legacy), ['Ctrl+Shift+KeyZ'])
        for undo in [['Ctrl+KeyZ'], DEFAULTS['undo']['bindings']]:
            with self.assertRaises(ValidationError):
                validate_overrides({**legacy, 'undo': undo})

    def test_explicit_conflicts_and_invalid_bindings_still_fail(self):
        for value in [{'undo': ['KeyG']}, {'redo': ['Meta+Delete']}, {'undo': ['Ctrl+z']},
                      {'undo': ['Alt+KeyZ'], 'redo': ['Alt+KeyZ']}]:
            with self.assertRaises(ValidationError):
                validate_overrides(value)


class LineShortcutTests(SimpleTestCase):
    def test_defaults_custom_disable_and_legacy_precedence(self):
        validate_overrides({})
        validate_overrides({'insert-before': ['Alt+KeyI'], 'paste-lines': []})
        legacy = {'split-text': ['Ctrl+KeyD']}
        self.assertEqual(validate_overrides(legacy), legacy)
        self.assertEqual(effective_bindings('split-frame-before', legacy), ['Meta+KeyD'])
        with self.assertRaises(ValidationError):
            validate_overrides({**legacy, 'split-frame-before': ['Ctrl+KeyD']})


class SmartSplitShortcutTests(SimpleTestCase):
    def test_smart_split_defaults_respect_old_explicit_bindings(self):
        legacy = {'split-text': ['Ctrl+Enter']}
        self.assertEqual(validate_overrides(legacy), legacy)
        self.assertEqual(effective_bindings('smart-split', legacy), ['Meta+Enter'])
        self.assertEqual(validate_overrides({'smart-split': []}), {'smart-split': []})
        self.assertEqual(validate_overrides({'smart-split': ['Alt+KeyJ']}), {'smart-split': ['Alt+KeyJ']})
        with self.assertRaises(ValidationError):
            validate_overrides({**legacy, 'smart-split': ['Ctrl+Enter']})


class SlowAuditionShortcutsTests(SimpleTestCase):
    def test_old_explicit_binding_wins(self):
        self.assertEqual(DEFAULTS['slow-selection']['bindings'], ['Shift+KeyS'])
        legacy = {'split-text': ['Shift+KeyS']}
        self.assertEqual(effective_bindings('slow-selection', legacy), [])
        self.assertEqual(validate_overrides(legacy), legacy)
        with self.assertRaises(ValidationError):
            validate_overrides({**legacy, 'slow-selection': ['Shift+KeyS']})
        self.assertEqual(validate_overrides({'slow-selection': []}), {'slow-selection': []})
