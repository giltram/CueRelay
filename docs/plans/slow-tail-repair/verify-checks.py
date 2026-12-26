from pathlib import Path
import os,subprocess,json,time
run=Path(__file__).parent;repo=run/'final';env={'PATH':'/Users/wezy/.pyenv/versions/3.11.8/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin','HOME':str(run/'home'),'TMPDIR':str(run/'tmp'),'XDG_CACHE_HOME':str(run/'cache'),'npm_config_cache':str(run/'cache/npm'),'PYTHONDONTWRITEBYTECODE':'1','CUERELAY_API_TARGET':'http://127.0.0.1:1','NO_COLOR':'1'}
checks=[('unit',['npm','run','test','--','run','--cache=false','--silent=false']),('i18n',['npm','run','i18n:check']),('typecheck',['npm','run','typecheck']),('build',['npm','run','build'])]
results=[]
for label,cmd in checks:
 t=time.monotonic()
 with (run/('final-'+label+'.log')).open('w') as log:p=subprocess.run(cmd,cwd=repo/'frontend',env=env,stdout=log,stderr=subprocess.STDOUT)
 result={'check':label,'exit':p.returncode,'seconds':time.monotonic()-t};results.append(result);print(result,flush=True)
(run/'final-checks.json').write_text(json.dumps(results,indent=2))
raise SystemExit(any(r['exit'] for r in results))
