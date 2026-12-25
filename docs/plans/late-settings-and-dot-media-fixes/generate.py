from pathlib import Path
import json,subprocess,os
t=Path(os.environ['T'])
s=t/'synth';s.mkdir()
subprocess.run('ffmpeg -v error -f lavfi -i color=s=160x90:r=10:d=3 -f lavfi -i anullsrc=r=48000:cl=mono:d=3 -c:v libx264 -pix_fmt yuv420p -c:a aac'.split()+[s/'alpha.mp4'],check=True)
(s/'beta.mp4').write_bytes((s/'alpha.mp4').read_bytes())
(s/'alpha.SrT').write_text('1\n00:00:00,200 --> 00:00:01,900\nA\n')
(s/'beta.AsS').write_text('[Events]\nFormat: Start, End, Style, Text\nDialogue: 0:00:00.20,0:00:01.00,s,B\nDialogue: 0:00:01.10,0:00:02.70,s,C\n')
def sample(id,start=0,role='tune',match='alpha',styles=['s']):return dict(id=id,match=match,role=role,styles=styles,startMs=start,basis=match)
def save(name,data):(t/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False))
mixed=[sample('outside',2000),sample('boundary',1900),sample('hold',0,'validation','beta'),sample('甲🍃 &"%?#/</script><b id="marker">x</b>',1000),sample('second',0,'tune','beta'),sample('unrated',0,'unscored'),sample('empty',0,'validation','beta',[]),sample('__proto__',0,'unscored'),sample('.',0,'unscored'),sample('..',0,'unscored')]
save('mixed',mixed);save('windows',mixed[:2])
for name,id in dict(numeric=7,boolean=True,null=None,obj={},arr=['a'],blank='\u3000 \t\n',empty='',dup='ok').items():save(name,[sample('ok'),sample(id,0,'tune','beta')])
save('missing',[{}])
