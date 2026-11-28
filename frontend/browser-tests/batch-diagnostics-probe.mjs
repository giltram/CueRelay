// Measurement-only probe; requires instrument.py in isolated copies. Derived from the 2026-11-23 combined audit; real ASS/WASM, generated media and 5000 references.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performanceDocument } from './performance-fixtures.mjs';
import { referenceFixture, referenceMedia } from './reference-scroll-fixtures.mjs';
import { codec } from './ass-codec.mjs';
const variants=(process.env.BATCH_PERF_URLS || 'before=http://127.0.0.1:58174,after=http://127.0.0.1:58175').split(',').map(item=>{const i=item.indexOf('=');return {name:item.slice(0,i),url:item.slice(i+1)}});
let origin; const output=process.env.AUDIT_OUTPUT; const rounds=Number(process.env.BATCH_PERF_ROUNDS||5);
const media=referenceMedia(mkdtempSync(join(tmpdir(),'audit-combined-'))), refs=referenceFixture(5000);
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-audio-output','--autoplay-policy=no-user-gesture-required']});
const report={browser:browser.version(),origin,reference:refs.metadata,media:media.media,mainCounts:(process.env.BATCH_PERF_COUNTS||'2000,5000').split(',').map(Number),rates:[4],rounds,variants,runs:[],errors:[],lifecycle:[]};
const save=()=>writeFileSync(output,JSON.stringify(report,null,2));
const summary=xs=>{const a=[...xs].sort((a,b)=>a-b);return {n:a.length,p50:a[Math.floor(a.length*.5)]??0,p95:a[Math.min(a.length-1,Math.floor(a.length*.95))]??0,max:a.at(-1)??0,total:a.reduce((a,b)=>a+b,0)}};
function observe(){
 const d=window.__audit={inputs:[],tasks:[],frames:[],last:0,running:false,workers:0,terminated:0,contexts:0,closed:0,urls:0,revoked:0,rafCalls:0,workerPosts:0};
 new PerformanceObserver(l=>d.tasks.push(...l.getEntries().map(e=>({at:e.startTime,ms:e.duration})))).observe({type:'longtask',buffered:true});
 const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>{d.rafCalls++;return raf(fn)};
 const frame=t=>{if(d.running&&d.last)d.frames.push(t-d.last);d.last=t;raf(frame)};raf(frame);
 document.addEventListener('input',e=>{if(!e.target.matches('textarea,.cue-search-bar input'))return;const at=performance.now();raf(()=>raf(()=>d.inputs.push({at,ms:performance.now()-at})))},true);
 const W=window.Worker;window.Worker=class extends W{constructor(...a){super(...a);d.workers++}terminate(){if(!this._auditClosed){d.terminated++;this._auditClosed=true}return super.terminate()}postMessage(...a){d.workerPosts++;return super.postMessage(...a)}};
 const A=window.AudioContext;window.AudioContext=class extends A{constructor(...a){super(...a);d.contexts++}close(){if(!this._auditClosed){d.closed++;this._auditClosed=true}return super.close()}};
 const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);URL.createObjectURL=(...a)=>{d.urls++;return create(...a)};URL.revokeObjectURL=(...a)=>{d.revoked++;return revoke(...a)};
}
async function fixtures(context,count){
 const doc=performanceDocument(count);
 const glossary={association_version:1,table:null,uses_organization_default:true,archived:false,entries:[],total:0,page:1,has_more:false,empty:true};
 await context.route('**/api/**',route=>{const path=new URL(route.request().url()).pathname;
 if(['/api/ass/export','/api/ass/import','/api/ass/inspect'].includes(path))return route.continue();
 const project=id=>({id,organization_id:1,name:`audit ${id}`,description:'',status:'active',revision:1,media:media.media,document:doc,reference:{version:1,cues:refs.cues}});
 const values={'/api/auth/session':{user:{id:1,username:'audit-fixture',is_dev:false}},'/api/organizations':{organizations:[{id:1,name:'audit',role:'organizer',can_manage:true}]},'/api/me/settings':{handbook_seen:true,shortcut_overrides:{},audio_display_mode:'spectrum',mouse_sets_cue_boundary:true},'/api/organizations/1/projects':{projects:[project(7),project(8)].map(({document,reference,media,...summary})=>summary),total:2,page:1,has_more:false},'/api/organizations/1/projects/7':{project:project(7)},'/api/organizations/1/projects/8':{project:project(8)},'/api/organizations/1/glossary':glossary,'/api/organizations/1/projects/7/glossary':glossary,'/api/organizations/1/projects/8/glossary':glossary};
 if(values[path])return route.fulfill({json:values[path]});report.errors.push(`unexpected ${route.request().method()} ${path}`);return route.abort();});
 return doc;
}
const metric=async c=>Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
async function stage(page,cdp,network,expectedDocument,action){
 const expectedContent=codec('export',{document:expectedDocument}).body.text;
 const before=await metric(cdp), n=network.length;
 const start=await page.evaluate(content=>{const current=window.__batchPreviewCurrent;if(!current)throw Error('preview session has not updated');window.__batchPreview=undefined;window.__batchExpected={session:current.session,version:current.version+1,content,actionId:crypto.randomUUID()};const d=window.__audit;window.__batchRecord=undefined;window.__batchEdit=undefined;window.__batchPrepare=undefined;window.__batchSamples=undefined;d.running=true;d.frames=[];d.last=0;return {at:performance.now(),raf:d.rafCalls,posts:d.workerPosts,actionId:window.__batchExpected.actionId,version:window.__batchExpected.version,session:current.session}},expectedContent);
 const result=await action();await page.waitForFunction(s=>window.__batchPreview?.at>=s.at&&window.__batchPreview?.actionId===s.actionId&&window.__batchPreview?.version===s.version&&window.__batchPreview?.session===s.session&&window.__batchPreview?.contentMatched===true,start);await page.waitForTimeout(300);
 const after=await metric(cdp),detail=await page.evaluate(s=>{const d=window.__audit;d.running=false;return {record:window.__batchRecord,edit:window.__batchEdit,prepare:window.__batchPrepare,sample:window.__batchSamples,previewReadyMs:window.__batchPreview.at-s.at,previewCompletion:window.__batchPreview,elapsedMs:performance.now()-s.at,inputs:d.inputs.filter(x=>x.at>=s.at).map(x=>x.ms),tasks:d.tasks.filter(x=>x.at>=s.at).map(x=>x.ms),frames:d.frames,rafCalls:d.rafCalls-s.raf,workerPosts:d.workerPosts-s.posts,dom:document.querySelectorAll('*').length,mainRows:document.querySelectorAll('tr[data-cue-id]').length,referenceRows:document.querySelectorAll('.reference-content p').length,cacheBytes:Number(document.querySelector('.audio-timeline')?.dataset.cacheBytes)}} ,start);
 return {...detail,inputs:summary(detail.inputs),tasks:summary(detail.tasks),frames:summary(detail.frames),taskMs:(after.TaskDuration-before.TaskDuration)*1000,scriptMs:(after.ScriptDuration-before.ScriptDuration)*1000,layoutMs:(after.LayoutDuration-before.LayoutDuration)*1000,heap:after.JSHeapUsedSize,actionResult:result,network:network.slice(n)};
}
async function clickUntil(page,selector,test){return page.evaluate(async({selector,test})=>{const start=performance.now();document.querySelector(selector).click();const ready=()=>test==='replace'?document.querySelector('.cue-replace-feedback')?.textContent.includes('已替换'):!document.querySelector('dialog');for(let i=0;i<600;i++){await new Promise(requestAnimationFrame);if(ready()){await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return performance.now()-start}}throw Error('action did not settle')},{selector,test})}
async function setup(count,rate){
 const context=await browser.newContext({locale:'zh-CN',viewport:{width:1440,height:900},deviceScaleFactor:1});const doc=await fixtures(context,count);await context.addInitScript(observe);
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>report.errors.push(String(e)));
 const network=[];page.on('request',r=>{if(r.url().includes('/api/'))network.push({at:Date.now(),requestId:r.headers()['x-request-id'],method:r.method(),path:new URL(r.url()).pathname,bodyBytes:r.postDataBuffer()?.length??0})});
 page.on('response',async r=>{if(r.url().includes('/api/')){const item=network.findLast(x=>x.path===new URL(r.url()).pathname&&!x.status);if(item){item.durationMs=Date.now()-item.at;item.status=r.status();item.responseBytes=(await r.body().catch(()=>Buffer.alloc(0))).length;}}});
 const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');await cdp.send('Emulation.setCPUThrottlingRate',{rate});
 await page.goto(`${origin}/organizations/1/projects/7/workspace`);await page.locator('.video-stage input[type=file]').setInputFiles(media.file);
 await page.waitForFunction(()=>document.querySelector('.audio-timeline')?.dataset.state==='ready'&&document.querySelector('.ass-preview-status')?.dataset.phase==='ready');
 await page.getByRole('button',{name:'选择第 1 行',exact:true}).click();await page.waitForTimeout(500);
 return {context,page,cdp,network,doc};
}
try{
 for(const count of report.mainCounts)for(const rate of report.rates)for(let round=0;round<rounds;round++)for(const variant of variants){
 origin=variant.url;
 const {context,page,cdp,network,doc}=await setup(count,rate);
 const replaced={...doc,cues:doc.cues.map(c=>({...c,text:c.text.replaceAll('性能测量','测量替换')}))};
 const shifted={...doc,cues:doc.cues.map(c=>({...c,start_ms:c.start_ms+10,end_ms:c.end_ms+10}))};
 try{const run={count,rate,variant:variant.name,round,samples:[]};report.runs.push(run);
 {
 const s={round};run.samples.push(s);
 await page.getByRole('button',{name:'查找字幕',exact:true}).click();const search=page.getByRole('textbox',{name:'查找字幕文本',exact:true});await search.fill('');
 await search.fill('性能测量');
 await page.locator('.cue-search-actions button[aria-expanded]').click();await page.getByRole('textbox',{name:'替换文本',exact:true}).fill('测量替换');
 s.replace=await stage(page,cdp,network,replaced,()=>clickUntil(page,'.cue-search-row:nth-child(2) .cue-search-actions button:last-child','replace'));
 assert((await page.locator('.cue-replace-feedback').textContent()).includes(String(count)));
 await page.getByRole('button',{name:'查找字幕',exact:true}).click();await page.locator('main.editor-workbench').focus();
 s.undoReplace=await stage(page,cdp,network,doc,async()=>{await page.keyboard.press('Control+z');await page.waitForFunction(()=>document.querySelector('textarea[aria-label="字幕中文文本"]')?.value.includes('性能测量'))});
 const oldStart=await page.locator('.cue-fields input').first().inputValue();
 await page.getByRole('button',{name:'时间平移',exact:true}).click();await page.getByLabel('时间偏移（毫秒）',{exact:true}).fill('+10');await page.getByLabel('平移范围',{exact:true}).selectOption('all');
 s.shift=await stage(page,cdp,network,shifted,()=>clickUntil(page,'dialog button[type=submit]','shift'));
 assert.notEqual(await page.locator('.cue-fields input').first().inputValue(),oldStart);
 await page.locator('main.editor-workbench').focus();s.undoShift=await stage(page,cdp,network,doc,async()=>{await page.keyboard.press('Control+z');await page.waitForFunction(value=>document.querySelector('.cue-fields input')?.value===value,oldStart)});
 s.previewAtEnd=await page.locator('.ass-preview-status').getAttribute('data-phase');assert.equal(s.previewAtEnd,'ready');
 save();console.log(JSON.stringify({variant:variant.name,count,rate,round,replace:s.replace.actionResult,shift:s.shift.actionResult}));
 }
 }finally{await context.close()}}
 assert.deepEqual(report.errors,[]);
}catch(e){report.failure=String(e);console.error(e);process.exitCode=1}
finally{save();await Promise.race([browser.close(),new Promise(r=>setTimeout(r,3000).unref())]);process.exit(process.exitCode||0)}
