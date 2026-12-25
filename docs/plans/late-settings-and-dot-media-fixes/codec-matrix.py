from ass_format import paste_lines,empty_document
from itertools import combinations
from copy import deepcopy
r=paste_lines(empty_document(),'A\nB\nC\nD',None,[])
ids=r['selected_ids'];assert r['overwritten_ids']==[]
doc=r['document'];original=deepcopy(doc)
n=0
for selection,targets in [([2,0],[0,2]),([3,1,0],[0,1,3]),([1],[1,2,3]),([3],[3])]:
 selected=[ids[i] for i in selection]
 for count in range(1,6):
  for length in range(1,5):
   for fields in combinations(['text','style_id','start_ms','end_ms'],length):
    result=paste_lines(doc,'\n \n'.join(['Dialogue: 0,0:00:01.50,0:00:02.60,Default,,0,0,0,,changed']*count),selected[0],selected,list(fields))
    assert result['selected_ids']==selected and result['overwritten_ids']==[ids[i] for i in targets[:count]]
    assert doc==original
    for index,cue in enumerate(result['document']['cues']):
     expected=doc['cues'][index].copy()
     if index in targets[:count]:expected.update({k:v for k,v in dict(start_ms=1500,end_ms=2600,text='changed').items() if k in fields})
     assert cue==expected
    n+=1
print(n,'combinations verified')
