import pathlib,subprocess,os,json,sys,time
out=pathlib.Path('/tmp/cuerelay-final-location').read_text(); t=pathlib.Path(out); name=sys.argv[1]; cmd=sys.argv[2]; cwd=t/'repo/frontend'; env=os.environ.copy(); env.update(T=out,npm_config_cache=str(t/'npm-cache'),TMPDIR=str(t/'tmp'))
(t/'tmp').mkdir(exist_ok=True)
with (t/(name+'.log')).open('w') as f:
 p=subprocess.run(cmd,shell=True,cwd=cwd,env=env,stdout=f,stderr=subprocess.STDOUT)
with (t/'commands.jsonl').open('a') as f:f.write(json.dumps(dict(name=name,command=cmd,cwd=str(cwd),exit=p.returncode))+'\n')
print(name,p.returncode); print((t/(name+'.log')).read_text()[-3000:])
