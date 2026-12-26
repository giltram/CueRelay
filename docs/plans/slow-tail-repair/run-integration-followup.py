from pathlib import Path
import os,subprocess
r=Path(__file__).parent
env={'PATH':'/Users/wezy/.pyenv/versions/3.11.8/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin','HOME':str(r/'home'),'TMPDIR':str(r/'tmp'),'XDG_CACHE_HOME':str(r/'cache'),'PYTHONDONTWRITEBYTECODE':'1'}
with (r/'integration-followup.log').open('w') as log:
 result=subprocess.run(['/usr/bin/caffeinate','-i',str(r/'final/.venv/bin/python'),'scripts/slow-tail-validation-followup.py','--suite','backend','--pg-bin','/private/tmp/cuerelay-regression-tools/postgres/bin','--nginx','/private/tmp/cuerelay-regression-tools/nginx/sbin/nginx'],cwd=r/'final',env=env,stdout=log,stderr=subprocess.STDOUT)
print('integration exit',result.returncode)
raise SystemExit(result.returncode)
