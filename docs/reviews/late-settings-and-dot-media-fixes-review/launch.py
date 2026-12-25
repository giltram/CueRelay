import os,pathlib,subprocess,signal,time,json
t=pathlib.Path(os.environ['T'])
d=t/'launch-test';d.mkdir()
def children():
 rows=subprocess.check_output(['ps','-axo','pid=,ppid=,command='],text=True).splitlines()
 return [r.strip() for r in rows if str(d)+'/cuerelay-report-http-' in r and r.endswith('/frontend/benchmark/vad/serve.mjs')]
with open(t/'missing-browser.log','w') as f:
 p=subprocess.Popen(['node','benchmark/vad/report-browser.mjs'],env=dict(os.environ,TMPDIR=str(d),PLAYWRIGHT_BROWSERS_PATH=str(d/'empty')),stdout=f,stderr=f,start_new_session=True)
 try:
  code=p.wait(timeout=25)
  time.sleep(1)
  left=children()
  print(json.dumps(dict(parent=p.pid,exit=code,after1s=left,files=[str(x) for x in d.glob('cuerelay-report-http-*')])))
  assert 'Executable doesn' in (t/'missing-browser.log').read_text()
 finally:
  for row in children():
   pid=int(row.split()[0])
   if os.getpgid(pid)==p.pid:os.kill(pid,signal.SIGTERM)
  time.sleep(.4)
  print('remaining',children())
  assert not children()
 assert not left,'report service outlived failed test'
