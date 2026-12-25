import os,subprocess,pathlib,json,shutil
p=pathlib.Path(os.environ['T']);out=p/'repo/.local-vad-benchmark';saved=p/'mixed-output';out.rename(saved)
records=[]
try:
 for name in ['numeric','boolean','null','obj','arr','blank','empty','dup','missing']:
  env={**os.environ,'VAD_MANIFEST':str(p/(name+'.json')),'VAD_INPUT':str(p/'does-not-exist')}
  result=subprocess.run(['node','benchmark/vad/run.mjs'],env=env,capture_output=True,text=True)
  (p/('negative-'+name+'.log')).write_text(result.stdout+result.stderr)
  records.append({'manifest':name,'exit':result.returncode,'outputAbsent':not out.exists()})
  assert result.returncode==1 and not out.exists(),records[-1]
finally:saved.rename(out)
(p/'negative-cli.json').write_text(json.dumps(records,indent=2));print(json.dumps(records))
