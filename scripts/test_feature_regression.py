"""Guard the executable specialist inventory without starting a browser or database."""
import json
import ast
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / 'scripts/browser-regression/feature-specialists.json'


class FeatureRegressionTests(unittest.TestCase):
    def test_targeted_entries_exist_in_unified_suite_and_backend_includes_transfer(self):
        from scripts import run_isolated_regression as runner
        module = ast.parse((ROOT / 'backend/browser_tests/regression.py').read_text())
        cls = next(node for node in module.body if isinstance(node, ast.ClassDef) and node.name == 'WorkspaceRegressionTests')
        entries = {node.name for node in cls.body if isinstance(node, ast.FunctionDef) and node.name.startswith('test_')}
        self.assertEqual(len(runner.FEATURE_ENTRIES), len(set(runner.FEATURE_ENTRIES)))
        self.assertTrue(set(runner.FEATURE_ENTRIES).issubset(entries))
        self.assertIn('application.settings_transfer.tests', runner.BACKEND)

    def test_inventory_discovers_each_script_once_and_supports_individual_selection(self):
        inventory = json.loads(MANIFEST.read_text())
        names = [item['script'] for item in inventory]
        self.assertEqual(len(names), len(set(names)))
        self.assertEqual(len(inventory), 12)
        for item in inventory:
            self.assertTrue((ROOT / 'frontend/browser-tests' / (item['script'] + '.mjs')).is_file())
            self.assertTrue(item['variable'].endswith('_URL'))
        env = {**os.environ, 'CUERELAY_API_TARGET': 'http://127.0.0.1:1',
               'CUERELAY_REGRESSION_FIXTURES': '{}', 'CUERELAY_E2E_SUITE': 'feature-specialists',
               'CUERELAY_FEATURE_SPECIALISTS': '1'}
        env.pop('CUERELAY_FEATURE_SPECIALIST', None)
        module = ast.parse((ROOT / 'backend/browser_tests/platforms.py').read_text())
        entry = next(node for node in ast.walk(module) if isinstance(node, ast.FunctionDef) and node.name == 'test_features')
        call = next(node for node in ast.walk(entry) if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == 'run_browser')
        selector = ast.literal_eval(call.args[0])
        # Exercise the actual process-adapter config and Django selector, discovery only.
        with tempfile.TemporaryDirectory() as directory:
            env['CUERELAY_E2E_EVIDENCE'] = directory
            config = ROOT / 'scripts/browser-regression/playwright.config.mjs'
            def titles(selection=None):
                selected_env = {**env}
                if selection:
                    selected_env['CUERELAY_FEATURE_SPECIALIST'] = selection
                result = subprocess.run(['node', 'node_modules/playwright/cli.js', 'test',
                    '--config', str(config), '--list', '--reporter=json', '--grep', selector], cwd=ROOT / 'frontend',
                    env=selected_env, capture_output=True, text=True, timeout=30)
                self.assertEqual(result.returncode, 0, result.stderr or result.stdout)
                report = json.loads(result.stdout)
                self.assertEqual(report['errors'], [])
                return [spec['title'] for suite in report['suites'] for spec in suite['specs']]
            self.assertEqual(titles(), ['feature specialist: ' + name for name in names])
            for name in names:
                with self.subTest(script=name):
                    self.assertEqual(titles(name), ['feature specialist: ' + name])
