"""Opt-in disposable PostgreSQL + fresh Vite cache/evidence per scenario; never reads .env.

Use --suite all/features/full/targeted/backend/platform/media/production/specialists/feature-specialists. --pg-bin must point to
an installed PostgreSQL bin directory; no existing cluster is used or kept.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
TARGETED = ['test_auxiliary_handbook', 'test_auxiliary_diagnostics', 'test_unknown_split',
            'test_unknown_styles', 'test_network_transport', 'test_network_session', 'test_network_revocation_recovery']
BACKEND = ['accounts', 'ass_format', 'srt_format', 'http_api', 'organizations', 'projects',
           'diagnostics', 'application.settings_transfer.tests']
FEATURE_ENTRIES = ['test_transfer_personal', 'test_transfer_organization', 'test_transfer_project',
                   'test_filtered_document_persistence', 'test_txt_mapping_persistence',
                   'test_txt_save_conflict', 'test_ass_source_report',
                   'test_reference_timing_creation', 'test_reference_timing_workspace', 'test_qc_fixes_workspace']
FEATURE_MANIFEST = ROOT / 'scripts/browser-regression/feature-specialists.json'
VAD_SPEECH_SHA256 = '89f17d9c94c4b31eb320f424628bcbc920abaddbee6e2760fd868bfb1d9a2e47'
ALL_CHECKS = [
    ('scripts', [sys.executable, '-m', 'unittest', 'discover', '-s', 'scripts', '-p', 'test_*.py']),
    ('unit', ['npm', '--prefix', 'frontend', 'run', 'test', '--', '--run']),
    ('vad-benchmark', ['node', '--test', 'frontend/benchmark/vad/benchmark.test.mjs']),
    ('vad-typecheck', ['frontend/node_modules/.bin/tsc', '--noEmit', '-p', 'frontend/benchmark/vad/tsconfig.json']),
    ('ass-engine', ['npm', '--prefix', 'frontend', 'run', 'test:ass-compatibility']),
    ('build', ['npm', '--prefix', 'frontend', 'run', 'build']),
]


def worker():
    sys.path.insert(0, str(ROOT / 'backend'))
    os.environ['DJANGO_SETTINGS_MODULE'] = 'application.test_settings'
    import django
    django.setup()
    from browser_tests.regression import WorkspaceRegressionTests

    def run_browser(self, scenario):
        folder = Path(os.environ['CUERELAY_E2E_RUN']) / 'scenarios' / scenario.replace(' ', '-')
        folder.mkdir(parents=True, exist_ok=False)
        env = {**os.environ, 'CUERELAY_E2E_EVIDENCE': str(folder),
               'CUERELAY_API_TARGET': self.live_server_url,
               'CUERELAY_REGRESSION_FIXTURES': json.dumps(self.fixtures)}
        env['PLAYWRIGHT_BROWSERS_PATH'] = '/Users/wezy/Library/Caches/ms-playwright'
        if scenario == 'media existing file handle timeline and rendered PCM specialists':
            env['CUERELAY_E2E_SUITE'] = 'specialists'
        elif scenario == 'media bounded 180 second six channel seek preview audition and cleanup':
            env['CUERELAY_E2E_SUITE'] = 'media'
            env['CUERELAY_E2E_PRODUCTION'] = '1'
        else:
            env['CUERELAY_E2E_SUITE'] = 'full'
        if scenario == 'feature specialist: ':
            env['CUERELAY_FEATURE_SPECIALISTS'] = '1'
        command = ['node', 'node_modules/playwright/cli.js', 'test', '--config',
                   str(ROOT / 'scripts/browser-regression/playwright.config.mjs'), '--grep', scenario,
                   '--output', str(folder / 'test-results')]
        if os.environ.get('CUERELAY_WEBKIT_DRIVER'):
            command = ['node', 'platform-tests/frozen-webkit.mjs']
        started = time.monotonic()
        with (folder / 'playwright.log').open('w') as log:
            result = subprocess.run(command, cwd=ROOT / 'frontend', env=env, stdout=log,
                                    stderr=subprocess.STDOUT, timeout=3600 if scenario == 'feature specialist: ' else 300)
        print((folder / 'playwright.log').read_text(), flush=True)
        with (Path(os.environ['CUERELAY_E2E_RUN']) / 'scenario-results.jsonl').open('a') as log:
            log.write(json.dumps({'entry': self._testMethodName, 'scenario': scenario,
                                  'exit': result.returncode, 'seconds': time.monotonic() - started}) + '\n')
        result.check_returncode()
    WorkspaceRegressionTests.run_browser = run_browser
    from browser_tests.platforms import PlatformRegressionTests
    PlatformRegressionTests.run_browser = run_browser
    suite = os.environ['CUERELAY_E2E_SUITE']
    entries = json.loads(os.environ.get('CUERELAY_E2E_ENTRIES', '[]'))
    if entries:
        targets = ['browser_tests.regression.WorkspaceRegressionTests.' + method for method in entries]
    elif suite in {'platform', 'media', 'production', 'specialists', 'feature-specialists'}:
        from browser_tests.platforms import PlatformRegressionTests
        PlatformRegressionTests.run_browser = run_browser
        targets = ['browser_tests.platforms.PlatformRegressionTests.test_' + ('features' if suite == 'feature-specialists' else suite)]
    elif suite in {'all', 'features'}:
        from browser_tests.platforms import PlatformRegressionTests
        PlatformRegressionTests.run_browser = run_browser
        targets = (BACKEND + ['browser_tests.regression'] if suite == 'all' else
                   ['browser_tests.regression.WorkspaceRegressionTests.' + method for method in FEATURE_ENTRIES])
        targets += ['browser_tests.platforms.PlatformRegressionTests.test_features']
    elif suite == 'backend':
        targets = ['browser_tests.regression.WorkspaceRegressionTests.test_workspace_draft_leave', 'browser_tests.regression.WorkspaceRegressionTests.test_workspace_merge_project', 'browser_tests.regression.WorkspaceRegressionTests.test_workspace_post_processing_project', 'browser_tests.regression.WorkspaceRegressionTests.test_workspace_protects_deleted_history_styles', 'browser_tests.regression.WorkspaceRegressionTests.test_workspace_saves_after_style_changes', 'browser_tests.regression.WorkspaceRegressionTests.test_workspace_time_shift_project', 'browser_tests.platforms.PlatformRegressionTests.test_media', 'browser_tests.platforms.PlatformRegressionTests.test_specialists']
    elif suite == 'targeted':
        targets = ['browser_tests.regression.WorkspaceRegressionTests.' + method for method in TARGETED]
    else:
        targets = ['browser_tests.regression']
    from django.core.management import call_command, execute_from_command_line
    if suite in {'all', 'backend'}:
        call_command('check')
        call_command('makemigrations', check=True, dry_run=True)
    execute_from_command_line(['manage.py', 'test', *targets, '--settings=application.test_settings',
                              '--testrunner=browser_tests.result_runner.RecordingDiscoverRunner', '--noinput', '-v', '2'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--suite', choices=['all', 'features', 'full', 'targeted', 'backend', 'platform', 'media', 'production', 'specialists', 'feature-specialists'], required=True)
    parser.add_argument('--entry', action='append', help='Run an explicit unified Django test method (repeatable; no specialist scripts)')
    parser.add_argument('--feature-specialist', choices=[item['script'] for item in json.loads(FEATURE_MANIFEST.read_text())], help='Select one script in --suite feature-specialists')
    parser.add_argument('--browser', choices=['chromium', 'firefox', 'webkit'], default='chromium')
    parser.add_argument('--specialist', choices=['video-restore', 'audio-timeline', 'audio-audition'], help='Run one named specialist explicitly; default runs all three')
    parser.add_argument('--production-app', action='store_true', help='Use an already built production bundle for platform/media evaluation')
    parser.add_argument('--webkit-driver', type=Path, help='Isolated playwright package for frozen macOS WebKit compatibility evaluation only')
    parser.add_argument('--pg-bin', type=Path, required=True)
    parser.add_argument('--nginx', type=Path, help='Explicit Nginx executable for real reverse-proxy tests')
    parser.add_argument('--vad-human-wav', type=Path, help='Official Silero speech fixture required by the auto-timing specialist')
    args = parser.parse_args()
    if args.entry and args.suite not in {'full', 'targeted', 'features'}:
        parser.error('--entry requires full/targeted/features')
    if args.feature_specialist and args.suite != 'feature-specialists':
        parser.error('--feature-specialist requires --suite feature-specialists')
    if args.suite not in {'platform', 'media', 'production', 'specialists'} and args.browser != 'chromium':
        parser.error('Unified suite remains Chromium; use --suite platform for compatibility evaluation')
    if args.specialist and args.suite != 'specialists':
        parser.error('--specialist requires --suite specialists')
    if args.production_app and args.suite not in {'platform', 'media'}:
        parser.error('--production-app applies only to platform/media')
    if args.webkit_driver and (args.suite != 'platform' or args.browser != 'webkit'):
        parser.error('--webkit-driver applies only to --suite platform --browser webkit')
    specialists = json.loads(FEATURE_MANIFEST.read_text())
    selected_specialists = [item for item in specialists
                            if not args.feature_specialist or item['script'] == args.feature_specialist]
    needs_speech = (not args.entry and args.suite in {'all', 'features', 'feature-specialists'}
                    and any(item.get('requiresSpeech') for item in selected_specialists))
    if needs_speech and (not args.vad_human_wav or not args.vad_human_wav.is_file()):
        parser.error('auto-timing requires --vad-human-wav /path/to/official/silero/test.wav; see docs/testing.md')
    speech_sha256 = hashlib.sha256(args.vad_human_wav.read_bytes()).hexdigest() if needs_speech else None
    if needs_speech and speech_sha256 != VAD_SPEECH_SHA256:
        parser.error('auto-timing speech fixture SHA-256 mismatch; use the pinned sample in docs/testing.md')
    pg = args.pg_bin.resolve()
    for binary in ['initdb', 'pg_ctl', 'psql']:
        if not (pg / binary).is_file():
            parser.error(f'Missing PostgreSQL binary: {pg / binary}')
    run = Path(tempfile.mkdtemp(prefix=f'cuerelay-aux-media-failures-{args.suite}-{args.browser}-', dir='/private/tmp'))
    env = {key: os.environ[key] for key in ['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL'] if key in os.environ}
    env.update(CUERELAY_E2E_RUN=str(run), CUERELAY_E2E_SUITE=args.suite, CUERELAY_E2E_BROWSER=args.browser,
               PYTHONUNBUFFERED='1', NO_COLOR='1', DEBUG='vite:deps,pw:webserver')
    if args.entry:
        env['CUERELAY_E2E_ENTRIES'] = json.dumps(args.entry)
    if args.feature_specialist:
        env['CUERELAY_FEATURE_SPECIALIST'] = args.feature_specialist
    if args.nginx:
        env['NGINX_BINARY'] = str(args.nginx.resolve())
    if args.vad_human_wav:
        env['VAD_HUMAN_WAV'] = str(args.vad_human_wav.resolve())
    if args.specialist:
        env['CUERELAY_SPECIALIST'] = args.specialist
    if args.production_app:
        env['CUERELAY_E2E_PRODUCTION'] = '1'
    if args.webkit_driver:
        env['CUERELAY_WEBKIT_DRIVER'] = str(args.webkit_driver.resolve())
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        port = listener.getsockname()[1]
    env.update(CUERELAY_TEST_PGPORT=str(port), PGPASSWORD='cuerelay-test-only', PSQLRC='/dev/null')
    meta = {'suite': args.suite, 'browser': args.browser, 'port': port, 'envFile': False, 'keepdb': False,
            'retries': 0, 'run': str(run), 'entries': args.entry, 'feature_specialist': args.feature_specialist,
            'production_app': args.production_app, 'webkit_driver': str(args.webkit_driver) if args.webkit_driver else None}
    if needs_speech:
        meta['speech_sha256'] = speech_sha256
    def snapshot(name):
        paths = subprocess.check_output(['git', 'ls-files', '--cached', '--others', '--exclude-standard'], cwd=ROOT, text=True).splitlines()
        # Only repository source, never ignored private files, logs or .env.
        files = [p for p in paths if (ROOT / p).is_file() and '.env' not in Path(p).name]
        hashes = {p: hashlib.sha256((ROOT / p).read_bytes()).hexdigest() for p in files}
        (run / name).write_text(json.dumps(hashes, indent=2))
        return hashes
    def cache_hashes():
        cache = ROOT / 'frontend/node_modules/.vite'
        return {str(path.relative_to(cache)): hashlib.sha256(path.read_bytes()).hexdigest()
                for path in cache.rglob('*') if path.is_file()}
    meta['default_cache_before'] = cache_hashes()
    before = snapshot('source-before.json')
    for source in before:
        target = run / 'source-before' / source
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / source, target)
    shutil.copy2(__file__, run / 'orchestrator.py')
    def logged(command, name, **options):
        print('COMMAND', command, 'LOG', run / name, flush=True)
        with (run / name).open('w') as log:
            return subprocess.run([str(part) for part in command], cwd=ROOT, env=env,
                                  stdout=log, stderr=subprocess.STDOUT, **options)
    password = run / 'password'
    password.write_text('cuerelay-test-only\n'); password.chmod(0o600)
    started = False
    print('RUN_DIRECTORY=' + str(run), flush=True)
    try:
        checks = []
        if args.suite == 'all':
            for name, command in ALL_CHECKS:
                result = logged(command, name + '.log', timeout=600)
                checks.append({'check': name, 'exit': result.returncode})
            meta['checks'] = checks
        logged([pg / 'initdb', '-D', run / 'data', '-U', 'cuerelay_test', '--auth=scram-sha-256',
                f'--pwfile={password}', '--encoding=UTF8', '--locale=C'], 'initdb.log', check=True, timeout=60)
        password.unlink()
        logged([pg / 'pg_ctl', '-D', run / 'data', '-l', run / 'postgres.log', '-o',
                f'-h 127.0.0.1 -p {port} -k {run}', '-w', 'start'], 'start.log', check=True, timeout=60)
        started = True
        start = time.monotonic()
        result = logged([sys.executable, __file__, '--worker'], 'django.log', timeout=10800)
        meta.update(exit=result.returncode or int(any(item['exit'] for item in checks)), seconds=time.monotonic() - start)
        logged([pg / 'psql', '-X', '-h', '127.0.0.1', '-p', port, '-U', 'cuerelay_test', '-d', 'postgres',
                '-At', '-c', 'SELECT datname FROM pg_database ORDER BY datname'], 'databases-after.txt', check=True, timeout=30)
    finally:
        password.unlink(missing_ok=True)
        if started or (run / 'data/postmaster.pid').exists():
            meta['stop'] = logged([pg / 'pg_ctl', '-D', run / 'data', '-m', 'fast', '-w', 'stop'], 'stop.log', timeout=60).returncode
            meta['status'] = logged([pg / 'pg_ctl', '-D', run / 'data', 'status'], 'status.log', timeout=30).returncode
            meta['postmaster_pid_exists'] = (run / 'data/postmaster.pid').exists()
        meta['source_unchanged'] = before == snapshot('source-after.json')
        meta['default_cache_after'] = cache_hashes()
        meta['default_cache_unchanged'] = meta['default_cache_before'] == meta['default_cache_after']
        if (run / 'django-results.json').exists():
            meta['django'] = json.loads((run / 'django-results.json').read_text())
        (run / 'metadata.json').write_text(json.dumps(meta, indent=2))
        print(json.dumps({key: value for key, value in meta.items() if key not in {'default_cache_before', 'default_cache_after'}}), flush=True)
    return meta.get('exit', 1)


if __name__ == '__main__':
    if sys.argv[1:] == ['--worker']:
        worker()
    else:
        sys.exit(main())
