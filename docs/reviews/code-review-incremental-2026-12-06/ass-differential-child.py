import sys,json
sys.path.insert(0,sys.argv[1])
from ass_format import parse_ass,serialize_ass,AssError
result={}
for name,source in json.load(open(sys.argv[2])).items():
 try:
  doc=parse_ass(source); result[name]={'accepted':True,'serialized':serialize_ass(doc)}
 except AssError as e: result[name]={'accepted':False,'issue':e.issue}
print(json.dumps(result,ensure_ascii=False))
