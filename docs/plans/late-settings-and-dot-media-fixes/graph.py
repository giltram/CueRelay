import ast,re,graphlib
from pathlib import Path
for lang in ['py','ts']:
 old=set()
 for phase in ['repo']:
  r=Path('/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-final-fixes-peu8vle5')/phase
  files={p.relative_to(r) for folder in (['backend'] if lang=='py' else ['frontend/src','frontend/benchmark']) for p in (r/folder).rglob('*') if p.suffix in (['.py'] if lang=='py' else ['.ts','.tsx','.mjs','.js']) and 'probe-extra' not in p.name}
  g={p:set() for p in files}
  for p in files:
   data=(r/p).read_text()
   if lang=='py':
    for n in ast.walk(ast.parse(data)):
     if isinstance(n,ast.Import): names=[a.name for a in n.names]
     elif isinstance(n,ast.ImportFrom):
      path=p.parents[n.level-1] if n.level else Path('backend')
      names=[n.module or '']+[((n.module+'.') if n.module else '')+x.name for x in n.names]
     else:continue
     if isinstance(n,ast.Import):path=Path('backend')
     for name in names:
      base=path.joinpath(*name.split('.'))
      for dest in [base.with_suffix('.py'),base/'__init__.py']:
       if dest in files and dest!=p:g[p].add(dest)
   else:
    for imp in re.findall(r"""(?:\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*)['"](\.[^'"]+)['"]""",data):
     base=Path(__import__('os').path.normpath(r/p.parent/imp.split('?')[0])).relative_to(r)
     for dest in [base]+[Path(str(base)+ext) for ext in ['.ts','.tsx','.js','.mjs','/index.ts','/index.tsx']]:
      if dest in files:g[p].add(dest);break
  assert len(list(graphlib.TopologicalSorter(g).static_order()))==len(g)
  edges={(str(a),str(b)) for a in g for b in g[a]}
  print(lang,phase,len(files),len(edges),'up',[(a,b) for a,b in edges if a.startswith('frontend/src/') and b.startswith('frontend/benchmark/')], 'added',edges-old if old else '')
  old=edges
