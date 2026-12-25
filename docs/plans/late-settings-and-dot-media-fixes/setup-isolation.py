import pathlib, tempfile, shutil, json, hashlib
root=pathlib.Path('/Users/wezy/Documents/code/CueRelay'); out=pathlib.Path(tempfile.mkdtemp(prefix='cuerelay-final-fixes-')); repo=out/'repo'
shutil.copytree(root,repo,ignore=shutil.ignore_patterns('.git','.env','.env.*','node_modules','.venv','vid_test','.local-vad-benchmark','dist','__pycache__','.pytest_cache','.local*'))
shutil.copytree(root/'frontend/node_modules',repo/'frontend/node_modules',symlinks=True)
old=pathlib.Path('/private/tmp/cuerelay-audit-moGfAzGY')
for n in ['graph.py','codec-matrix.py']:
 if (old/n).exists(): shutil.copy2(old/n,out/n)
shutil.copy2(old/'repo/frontend/browser-tests/audit.mjs',repo/'frontend/browser-tests/audit-reference.mjs')
config=repo/'frontend/vite.config.ts'; config.write_text(config.read_text().replace('export default defineConfig({','export default defineConfig({\n  envFile: false,\n  cacheDir: '+json.dumps(str(out/'vite-cache'))+','))
(out/'before.json').write_text(json.dumps({str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for base in ['docs/plans','docs/reviews'] for p in (root/base).rglob('*') if p.is_file()},indent=2))
pathlib.Path('/tmp/cuerelay-final-location').write_text(str(out)); print(out)
