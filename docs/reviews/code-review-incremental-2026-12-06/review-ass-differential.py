from pathlib import Path
import subprocess,json,os
r=Path.cwd(); tmp=Path(Path('/private/tmp/cuerelay-current-review-path').read_text()); s=tmp/'snapshot'; old=tmp/'ass-baseline'; old.mkdir(exist_ok=True)
for p in subprocess.check_output(['git','ls-tree','-r','--name-only','ed602c4','backend/ass_format','backend/message_contracts'],text=True).splitlines():
 if not p.endswith('.py'): continue
 dest=old/Path(p).relative_to('backend'); dest.parent.mkdir(parents=True,exist_ok=True); dest.write_bytes(subprocess.check_output(['git','show','ed602c4:'+p]))
sources={str(p.relative_to(s)):p.read_text() for p in (s/'backend/ass_format/fixtures').rglob('*.ass')}
basic=(s/'backend/ass_format/fixtures/basic.ass').read_text(); lines=basic.splitlines()
for i,line in enumerate(lines):
 for op,value in [('remove',''),('duplicate',line+'\n'+line),('indent','  '+line),('suffix',line+' '),('bad',line.replace(':', ':bad',1))]:
  sources[f'{i}:{op}']='\n'.join(lines[:i]+[value]+lines[i+1:])+'\n'
for value in [r'{\b1}ok',r'{\b2}bad',r'{\move(1,2,3,4)\k20}bad',r'{\pos(1,2)\pos(3,4)}bad',r'bad{',r'bad\x','\u2028','\u0000','🙂']:
 sources['text:'+repr(value)]=basic.replace('你好，世界',value)
(tmp/'ass-differential-corpus.json').write_text(json.dumps(sources,ensure_ascii=False))
probe=tmp/'ass-differential-child.py'; probe.write_text('''import sys,json\nsys.path.insert(0,sys.argv[1])\nfrom ass_format import parse_ass,serialize_ass,AssError\nresult={}\nfor name,source in json.load(open(sys.argv[2])).items():\n try:\n  doc=parse_ass(source); result[name]={'accepted':True,'serialized':serialize_ass(doc)}\n except AssError as e: result[name]={'accepted':False,'issue':e.issue}\nprint(json.dumps(result,ensure_ascii=False))\n''')
results=[]
for root in [old,s/'backend']:
 out=subprocess.check_output([str(r/'.venv/bin/python'),str(probe),str(root),str(tmp/'ass-differential-corpus.json')],env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'},text=True); results.append(json.loads(out))
diff=[{'case':key,'old':results[0][key],'new':results[1][key]} for key in sources if results[0][key]!=results[1][key]]
report={'baseline':'ed602c4','head':'48b02379fe63c938b588907f07d1224ffe879bc3','cases':len(sources),'old_accepted':sum(x['accepted'] for x in results[0].values()),'new_accepted':sum(x['accepted'] for x in results[1].values()),'differences':diff}
(tmp/'ass-differential.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)); print(json.dumps(report,ensure_ascii=False,indent=2))
