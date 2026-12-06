from pathlib import Path
import ast,subprocess,json,re,posixpath
r=Path.cwd(); tmp=Path(Path('/private/tmp/cuerelay-current-review-path').read_text()); manifest=json.loads((tmp/'manifest.json').read_text()); changed=set(manifest['scope'])
paths=[p for p in manifest['files'] if (p.startswith('frontend/src/') and p.endswith(('.ts','.tsx')) or p.startswith('backend/') and p.endswith('.py')) and not re.search(r'(^|/)(test[^/]*|migrations|browser_tests)(/|\.)|\.test\.',p)]
def source(p,rev=None):
 if rev:
  out=subprocess.run(['git','show',rev+':'+p],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
  return out.stdout.decode() if out.returncode==0 else None
 return (r/p).read_text()
def graph(rev=None):
 contents={p:source(p,rev) for p in paths}; contents={p:s for p,s in contents.items() if s is not None}; g={p:set() for p in contents}
 for p,s in contents.items():
  if p.endswith('.py'):
   mod=p.removeprefix('backend/').removesuffix('.py').replace('/','.'); package=mod.removesuffix('.__init__') if mod.endswith('.__init__') else mod.rsplit('.',1)[0]
   for n in ast.walk(ast.parse(s)):
    refs=[]
    if isinstance(n,ast.Import): refs=[a.name for a in n.names]
    if isinstance(n,ast.ImportFrom):
     base=n.module or ''
     if n.level: base='.'.join(package.split('.')[:len(package.split('.'))-n.level+1]+([base] if base else []))
     refs=[base]+[base+'.'+a.name for a in n.names]
    for ref in refs:
     base='backend/'+ref.replace('.','/')
     for candidate in [base+'.py',base+'/__init__.py']:
      if candidate in g and candidate!=p: g[p].add(candidate)
  else:
   for ref in re.findall(r'(?:from\s+|import\s*\(\s*|import\s*)[\'"](\.[^\'\"]+)[\'\"]',s):
    base=posixpath.normpath(posixpath.join(posixpath.dirname(p),ref))
    for candidate in [base,base+'.ts',base+'.tsx',base+'/index.ts',base+'/index.tsx']:
     if candidate in g and candidate!=p: g[p].add(candidate);break
 return g
def components(g):
 idx={};low={};stack=[];active=set();result=[]
 def visit(v):
  idx[v]=low[v]=len(idx);stack.append(v);active.add(v)
  for w in g[v]:
   if w not in idx:visit(w);low[v]=min(low[v],low[w])
   elif w in active:low[v]=min(low[v],idx[w])
  if low[v]==idx[v]:
   comp=[]
   while True:
    w=stack.pop();active.remove(w);comp.append(w)
    if w==v:break
   if len(comp)>1:result.append(sorted(comp))
 for v in g:
  if v not in idx:visit(v)
 return sorted(result)
base=graph('ed602c4'); now=graph(); b=components(base); n=components(now)
out={'method':'Python AST imports and conservative TypeScript relative import regex (includes type-only); product sources exclude tests/migrations/browser_tests. Dynamic computed imports not covered. Compared SCC against ed602c4.', 'nodes':len(now),'edges':sum(map(len,now.values())),'baseline_cycles':b,'current_cycles':n,'new_cycles':[c for c in n if c not in b], 'new_edges':sorted([ [p,q] for p,qs in now.items() for q in qs if q not in base.get(p,set())])}
(tmp/'dependencies.json').write_text(json.dumps(out,indent=2));print(json.dumps({k:v for k,v in out.items() if k!='new_edges'},indent=2)); print('new edges',len(out['new_edges']))
