# 复现探针与扫描记录

仅供在固定终点的临时副本中复跑。以下代码块是本轮临时文件的内容，未加入项目测试入口。使用副本的 node_modules、许可缓存、已有 Python 环境和临时 HOME、TMPDIR、缓存目录。T 指向临时根，repo 是终点副本，base 是起点的 backend、frontend/src、frontend/benchmark 和 shared。浏览器使用配套 Chromium、独立上下文，合成视频依赖 FFmpeg。运行时设 CUERELAY_API_TARGET=http://127.0.0.1:1，禁用开发代理回退。先确认本机 54692 空闲，两个入口串行运行。

## 浏览器

在副本 frontend 执行 node run-probe.mjs 和 node run-audio.mjs。QC 文件复用了固定终点 browser-tests/qc-fixes.mjs 第一个顶层 try 之前的原有夹具定义。输出见 results.json 的 qcBrowser 和 audioBrowser。日志只含测试标记。音频的 first 为首个绝对振幅大于 0.0001 的输出采样下标，-1 表示无。

### run-probe.mjs

```js
import {createServer} from 'vite';
const server=await createServer({envFile:false, cacheDir:process.env.T+'/probe-cache',server:{host:'127.0.0.1',port:54692,strictPort:true,proxy:{'/api':'http://127.0.0.1:1'}}});
try {await server.listen();process.env.QC_FIXES_URL='http://127.0.0.1:54692';await import('./browser-tests/probe.mjs')}finally{await server.close()}
```

### browser-tests/probe.mjs 追加到上述夹具定义之后的部分

```js
const chosen = page => page.locator('tr[aria-selected="true"] .row-number').allTextContents();
const diagnostic = async page => page.evaluate(async () => {
 const data = await (await import('/src/diagnostics/export.ts')).diagnosticReport();
 const db = await new Promise(resolve => {const req=indexedDB.open('cuerelay-diagnostics-v1'); req.onsuccess=()=>resolve(req.result)});
 const stored = await new Promise(resolve=>{const req=db.transaction('events').objectStore('events').getAll(); req.onsuccess=()=>resolve(req.result)}); db.close();
 return {isolated:data.metadata.coverage.accountIsolated, storedMarker:JSON.stringify(stored).includes('REVIEW_MARKER'), events:data.events.filter(ev=>ev.data.cueId).map(ev=>[ev.action, ev.data.before?.text,ev.data.after?.text])};
});
try {
 {
  const f=await fixture(['token=REVIEW_MARKER','token=EXAMPLE'],['terminology'],[{translation:'令牌',non_recommended:['token']}]), {page}=f;
  await load(f);
  await h.rowButton(page,'new-qc-0').click(); await h.rowButton(page,'new-qc-1').click({modifiers:[h.modifier]});
  console.log('multi before filter',await chosen(page));
  await page.locator('.cue-text-heading .cue-filter-trigger').click();
  await page.locator('.cue-filter-panel:popover-open').getByLabel('包含文字',{exact:true}).fill('token');
  await page.keyboard.press('Escape');
  await h.button(page,'字幕质量检查').click();
  const action=panel(page).getByRole('button',{name:/全部替换同写法/}).first();
  await action.waitFor();
  console.log('before',await chosen(page),await diagnostic(page));
  await action.click();
  await expect(text(page)).toHaveValue('令牌=EXAMPLE');
  await expect(panel(page).locator('.qc-status')).not.toContainText('正在检查');
  console.log('after',await chosen(page),await diagnostic(page),await panel(page).locator('.qc-note').allTextContents());
  await h.history(page); await expect(text(page)).toHaveValue('token=EXAMPLE');
  console.log('undo',await chosen(page),await diagnostic(page),await panel(page).locator('.qc-note').allTextContents());
  await h.history(page,true);await expect(text(page)).toHaveValue('令牌=EXAMPLE');
  console.log('redo',await chosen(page),await diagnostic(page));
  await finish(f,'term observations');
 }
 {
  const f=await fixture([' 甲'],['edge-space','terminology']), {page}=f;
  await f.context.route('**/glossary/qc-snapshot', route=>route.fulfill({status:503,json:{error:{code:'unavailable',message:'synthetic'}}}));
  await load(f); await inspect(page);
  const one=panel(page).getByRole('button',{name:'修复此处'});
  console.log('incomplete',await panel(page).innerText(),await one.isEnabled(),await batch(panel(page)).isEnabled());
  await one.click(); await expect(panel(page).locator('.qc-note').first()).toBeVisible();
  console.log('clicked',await panel(page).innerText(),await text(page).inputValue());
  await finish(f,'unavailable glossary');
 }
} finally {await h.browser.close()}
```

### run-audio.mjs

```js
import {createServer} from 'vite';
const server=await createServer({envFile:false, cacheDir:process.env.T+'/probe-cache',server:{host:'127.0.0.1',port:54692,strictPort:true,proxy:{'/api':'http://127.0.0.1:1'}}});
try {await server.listen();process.env.QC_FIXES_URL='http://127.0.0.1:54692';await import('./browser-tests/probe-audio.mjs')}finally{await server.close()}
```

### browser-tests/probe-audio.mjs

```js
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();
 await page.route('**/blank',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>audio</title>'}));
 await page.goto(process.env.QC_FIXES_URL+'/blank');
 console.log(await page.evaluate(async()=>{
  const {AudioAuditionController}=await import('/src/media/audio/audition-controller.ts');
  const {TempoStretcher}=await import('/src/media/audio/tempo-stretcher.ts');
  const results=[],sr=48000;
  for(const rate of [1,.5,.6,.75]) for(const shrink of [false,true]){
   const original=shrink?2:1;
   const x=Float32Array.from({length:sr*2},(_,i)=>i<sr?0:.5*Math.sin(2*Math.PI*1000*i/sr));
   const ctx=new OfflineAudioContext(1,Math.round(sr*2.3),sr);
   const clock={get currentTime(){return ctx.currentTime},sampleRate:sr,destination:ctx.destination,
    createBuffer:ctx.createBuffer.bind(ctx),createBufferSource:ctx.createBufferSource.bind(ctx),
    createGain:ctx.createGain.bind(ctx),state:'running',resume:async()=>{}};
   const processor=new TempoStretcher(sr,1,rate,0);
   const reader={open:async()=>({channels:1,sampleRate:sr}),dispose(){},
    read:async(a,b,limit)=>{
      const chunks=[{timestamp:a,sampleRate:sr,channels:[x.slice(a*sr,b*sr)]}];
      return rate===1?chunks:processor.render(chunks,a,b,limit);
    }};
   const control=new AudioAuditionController(()=>reader,()=>{},()=>clock);
   await control.start({start:0,end:original*1000},true,{rate});
   if(control.state.phase!=='playing')throw Error(JSON.stringify(control.state));
   if(shrink&&!control.updateEnd(1000))throw Error('update failed');
   const out=(await ctx.startRendering()).getChannelData(0);
   const deadline=Math.round(sr*(.05+1/rate));
   const peak=a=>a.reduce((x,y)=>Math.max(x,Math.abs(y)),0);
   results.push({rate,shrink,deadline,first:out.findIndex(x=>Math.abs(x)>.0001),before:peak(out.slice(0,deadline)),after:peak(out.slice(deadline))});
   control.stop();
  }
  return results;
 }));
}finally{await browser.close()}
```

## 纯函数测量

副本 frontend 内运行 node_modules/.bin/vitest run probe-pure.test.ts --cache=false --reporter=verbose --silent=false。该文件只测量并打印，退出码不代表行为正确。

### probe-pure.test.ts

```ts
import {it} from 'vitest';
import {TempoStretcher} from './src/media/audio/tempo-stretcher';
import {checkSubtitles} from './src/subtitle-qc/check-subtitles';
import {qcFixCatalog,planQcFixes} from './src/subtitle-qc/plan-fixes';
import {defaultQcRules} from './src/contracts/qc-rules';
import {testStyle,testScript} from './src/contracts/subtitles.test-fixtures';
it('check catalog and audio endpoint',()=>{
 const rules=structuredClone(defaultQcRules);rules.enabled['invisible-character']=true;
 for(const n of [512,1024,2048,4096,8192]){
 const doc={schema_version:2 as const,styles:[testStyle('Dialogue')],script:testScript,source:'',cues:[{id:'new-1',style_id:'Dialogue', text:'甲\u200b'.repeat(n),start_ms:0,end_ms:3000}]};
 let t=performance.now(); const issues=checkSubtitles(doc,{rules});const a=performance.now(); const catalog=qcFixCatalog(doc,issues,rules);const b=performance.now();
 const plan=planQcFixes(doc,catalog,{kinds:['invisible-character']},rules);
 console.log('catalog',n,'issues',issues.length,'fixes',catalog.fixes.length,'check / catalog / plan ms',a-t,b-a,performance.now()-b,plan.changes.length);
 }
 const sr=48000;
 for (const rate of [.5,.6,.7,.75,.8,.9]) {
 const data=new Float32Array(sr*2); data.fill(.5,sr);
 const processor=new TempoStretcher(sr,1,rate,0);
 const output=processor.render([{timestamp:0,sampleRate:sr,channels:[data]}],0,2,2)[0].channels[0];
 const cut=Math.round(sr/rate);const prior=output.slice(0,cut);
 console.log('shrink',rate,'out-of-range frames',prior.filter(x=>x>0).length,'peak',prior.reduce((x,y)=>Math.max(x,y),0));
 }
},30000)
```

## 静态依赖图

在 T 目录运行 node repo/frontend/scan.mjs >graph-input.json，再运行 python3 graph.py。边按源文件和目标文件去重。

### repo/frontend/scan.mjs

```js
import {parseSync} from 'rolldown/utils';
import fs from 'node:fs';
import path from 'node:path';
const all={};
for (const root of ['base','repo']){
 const refs={};
 for(const dir of ['frontend/src','frontend/benchmark']){
  for(const name of fs.readdirSync(root+'/'+dir,{recursive:true})){
   if(!/\.(?:tsx?|m?js)$/.test(name))continue;
   const p=dir+'/'+name;
   refs[p]=[];
   const ast=parseSync(p,fs.readFileSync(root+'/'+p,'utf8'));
   if(ast.errors.length) throw Error(p+JSON.stringify(ast.errors));
   function visit(n){
    if(!n || typeof n!=='object')return;
    let v;
    if(['ExportNamedDeclaration','ExportAllDeclaration','ImportDeclaration','ImportExpression'].includes(n.type))v=n.source;
    if(n.type==='TSImportType')v=n.source??n.argument?.literal;
    if(n.type==='NewExpression'&&n.callee.name==='URL'||n.type==='CallExpression'&&n.callee.name==='require')v=n.arguments[0];
    if(typeof v?.value==='string'&&v.value.startsWith('.'))refs[p].push(path.normalize(path.join(path.dirname(p),v.value.split('?')[0])));
    for(const child of Object.values(n))visit(child);
   }
   visit(ast.program);
  }
 }
 all[root]=refs;
}
console.log(JSON.stringify(all));
```

### graph.py

```python
import json,graphlib,ast,os
from pathlib import Path
def graph(root,lang):
 if lang=='ts':
  imports=json.load(open('graph-input.json'))[root]
  g={p:set() for p in imports}
  unresolved=set()
  for p,refs in imports.items():
   for q in refs:
    paths=[q+ext for ext in ('','.ts','.tsx','.js','.mjs','/index.ts','/index.tsx')]
    if q.endswith('.js'): paths.extend([q[:-3]+'.ts',q[:-3]+'.tsx'])
    dest=next((x for x in paths if x in g),None)
    if dest:g[p].add(dest)
    elif not Path(root,q).is_file():unresolved.add(q)
  print('unresolved',len(unresolved),sorted(unresolved)[:8])
 else:
  g={str(p.relative_to(root)):set() for p in Path(root,'backend').rglob('*.py')}
  for p in g:
   for n in ast.walk(ast.parse(Path(root,p).read_text())):
    if isinstance(n,ast.Import):base=Path('backend'); names=[a.name for a in n.names]
    elif isinstance(n,ast.ImportFrom):
     base=Path(p).parents[n.level-1] if n.level else Path('backend')
     names=[n.module or '']+[(n.module+'.' if n.module else '')+a.name for a in n.names]
    else:continue
    for name in names:
     q=base.joinpath(*name.split('.'))
     for dest in [str(q)+'.py',str(q/'__init__.py')]:
      if dest in g and dest!=p:g[p].add(dest)
 edges={(k,v) for k,vs in g.items() for v in vs}
 print(root,lang,len(g),len(edges),'sorted',len(list(graphlib.TopologicalSorter(g).static_order())))
 return edges
for lang in ('ts','py'):
 old=graph('base',lang); new=graph('repo',lang)
 def group(p):
  if p.startswith('frontend/src/'):return '/'.join(p.split('/')[:3])
  return '/'.join(p.split('/')[:2])
 diff={(group(a),group(b)) for a,b in new-old if group(a)!=group(b)}
 print('added edges',len(new-old),'removed',len(old-new),'cross',sorted(diff))
 print('reverse to benchmark',[(a,b) for a,b in new if a.startswith('frontend/src/') and b.startswith('frontend/benchmark/')])
```
