import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performanceDocument } from './performance-fixtures.mjs';
import { referenceFixture, referenceMedia } from './reference-scroll-fixtures.mjs';
import { sameTab } from './link-navigation.mjs';
const origin=process.env.PERF_URL, output=process.env.AUDIT_OUTPUT;
const media=referenceMedia(mkdtempSync(join(tmpdir(),'audit-combined-'))), refs=referenceFixture(5000);
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-audio-output','--autoplay-policy=no-user-gesture-required']});
const report={browser:browser.version(),origin,reference:refs.metadata,media:media.media,mainCounts:[5000],rates:[4],rounds:3,runs:[],errors:[],lifecycle:[]};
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
 const values={'/api/auth/session':{user:{id:1,username:'audit-fixture',is_dev:false}},'/api/organizations':{organizations:[{id:1,name:'audit',role:'organizer',can_manage:true}]},'/api/me/settings':{handbook_seen:true,shortcut_overrides:{},audio_display_mode:'spectrum',mouse_sets_cue_boundary:true},'/api/organizations/1/projects':{projects:[project(7),project(8)],total:2,page:1,has_more:false},'/api/organizations/1/projects/7':{project:project(7)},'/api/organizations/1/projects/8':{project:project(8)},'/api/organizations/1/glossary':glossary,'/api/organizations/1/projects/7/glossary':glossary,'/api/organizations/1/projects/8/glossary':glossary};
 if(values[path])return route.fulfill({json:values[path]});report.errors.push(`unexpected ${route.request().method()} ${path}`);return route.abort();});
}
const metric=async c=>Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
async function stage(page,cdp,network,action){
 const before=await metric(cdp), n=network.length;
 const start=await page.evaluate(()=>{const d=window.__audit;d.running=true;d.frames=[];d.last=0;return {at:performance.now(),raf:d.rafCalls,posts:d.workerPosts,record:{...(window.__auditRecord??{calls:0,ms:0})}}});
 const result=await action();await page.waitForTimeout(300);
 const after=await metric(cdp),detail=await page.evaluate(s=>{const d=window.__audit;d.running=false;return {diagnosticCalls:(window.__auditRecord?.calls??0)-s.record.calls,diagnosticMs:(window.__auditRecord?.ms??0)-s.record.ms,elapsedMs:performance.now()-s.at,inputs:d.inputs.filter(x=>x.at>=s.at).map(x=>x.ms),tasks:d.tasks.filter(x=>x.at>=s.at).map(x=>x.ms),frames:d.frames,rafCalls:d.rafCalls-s.raf,workerPosts:d.workerPosts-s.posts,dom:document.querySelectorAll('*').length,mainRows:document.querySelectorAll('tr[data-cue-id]').length,referenceRows:document.querySelectorAll('.reference-content p').length,cacheBytes:Number(document.querySelector('.audio-timeline')?.dataset.cacheBytes)}} ,start);
 return {...detail,inputs:summary(detail.inputs),tasks:summary(detail.tasks),frames:summary(detail.frames),taskMs:(after.TaskDuration-before.TaskDuration)*1000,scriptMs:(after.ScriptDuration-before.ScriptDuration)*1000,layoutMs:(after.LayoutDuration-before.LayoutDuration)*1000,heap:after.JSHeapUsedSize,actionResult:result,network:network.slice(n)};
}
async function clickUntil(page,selector,test){return page.evaluate(async({selector,test})=>{const start=performance.now();document.querySelector(selector).click();const ready=()=>test==='replace'?document.querySelector('.cue-replace-feedback')?.textContent.includes('已替换'):!document.querySelector('dialog');for(let i=0;i<600;i++){await new Promise(requestAnimationFrame);if(ready()){await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return performance.now()-start}}throw Error('action did not settle')},{selector,test})}
async function setup(count,rate){
 const context=await browser.newContext({locale:'zh-CN',viewport:{width:1440,height:900},deviceScaleFactor:1});await fixtures(context,count);await context.addInitScript(observe);
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>report.errors.push(String(e)));
 const network=[];page.on('request',r=>{if(r.url().includes('/api/'))network.push({at:Date.now(),method:r.method(),path:new URL(r.url()).pathname,bodyBytes:r.postDataBuffer()?.length??0})});
 page.on('response',async r=>{if(r.url().includes('/api/')){const item=network.findLast(x=>x.path===new URL(r.url()).pathname&&!x.status);if(item){item.status=r.status();item.responseBytes=(await r.body().catch(()=>Buffer.alloc(0))).length;}}});
 const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');await cdp.send('Emulation.setCPUThrottlingRate',{rate});
 await page.goto(`${origin}/organizations/1/projects/7/workspace`);await page.locator('.video-stage input[type=file]').setInputFiles(media.file);
 await page.waitForFunction(()=>document.querySelector('.audio-timeline')?.dataset.state==='ready'&&document.querySelector('.ass-preview-status')?.dataset.phase==='ready');
 await page.getByRole('button',{name:'选择第 1 行',exact:true}).click();await page.waitForTimeout(500);
 return {context,page,cdp,network};
}
try{
 for(const count of report.mainCounts)for(const rate of report.rates){
 const {context,page,cdp,network}=await setup(count,rate);
 try{const run={count,rate,samples:[]};report.runs.push(run);
 for(let round=0;round<3;round++){
 const s={round};run.samples.push(s);
 await page.getByRole('textbox',{name:'字幕中文文本',exact:true}).focus();
 s.typing=await stage(page,cdp,network,()=>page.keyboard.type('abcdefghijklmnopqrstuvwx',{delay:50}));
 s.slowTyping=await stage(page,cdp,network,()=>page.keyboard.type('abcdefghijkl',{delay:180}));
 await page.getByRole('button',{name:'查找字幕',exact:true}).click();const search=page.getByRole('textbox',{name:'查找字幕文本',exact:true});await search.fill('');
 s.search=await stage(page,cdp,network,()=>search.pressSequentially('性能测量',{delay:80}));
 await page.locator('.cue-search-actions button[aria-expanded]').click();await page.getByRole('textbox',{name:'替换文本',exact:true}).fill('测量替换');
 s.replace=await stage(page,cdp,network,()=>clickUntil(page,'.cue-search-row:nth-child(2) .cue-search-actions button:last-child','replace'));
 assert((await page.locator('.cue-replace-feedback').textContent()).includes(String(count)));
 await page.getByRole('button',{name:'查找字幕',exact:true}).click();await page.locator('main.editor-workbench').focus();
 s.undoReplace=await stage(page,cdp,network,async()=>{await page.keyboard.press('Control+z');await page.waitForFunction(()=>document.querySelector('textarea[aria-label="字幕中文文本"]')?.value.includes('性能测量'))});
 const oldStart=await page.locator('.cue-fields input').first().inputValue();
 await page.getByRole('button',{name:'时间平移',exact:true}).click();await page.getByLabel('时间偏移（毫秒）',{exact:true}).fill('+10');await page.getByLabel('平移范围',{exact:true}).selectOption('all');
 s.shift=await stage(page,cdp,network,()=>clickUntil(page,'dialog button[type=submit]','shift'));
 assert.notEqual(await page.locator('.cue-fields input').first().inputValue(),oldStart);
 await page.locator('main.editor-workbench').focus();s.undoShift=await stage(page,cdp,network,async()=>{await page.keyboard.press('Control+z');await page.waitForFunction(value=>document.querySelector('.cue-fields input')?.value===value,oldStart)});
 s.play=await stage(page,cdp,network,async()=>{await page.locator('video').evaluate(async v=>{v.currentTime=0;v.muted=true;await v.play()});await page.waitForTimeout(3000);await page.locator('video').evaluate(v=>v.pause())});
 await page.locator('[data-reference-toggle]').click();
 s.collapsedPlay=await stage(page,cdp,network,async()=>{await page.locator('video').evaluate(async v=>{v.currentTime=0;await v.play()});await page.waitForTimeout(3000);await page.locator('video').evaluate(v=>v.pause())});
 await page.locator('[data-reference-toggle]').click();
 s.scroll=await stage(page,cdp,network,()=>page.evaluate(async()=>{for(let i=0;i<30;i++){for(const el of document.querySelectorAll('.table-scroll,.reference-content'))el.scrollTop+=(i<15?1:-1)*80;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}}));
 save();console.log(JSON.stringify({count,rate,round,typing:s.typing.inputs.p95,replace:s.replace.actionResult,shift:s.shift.actionResult}));
 }
 }finally{await context.close()}}
 if(process.env.AUDIT_DIAGNOSTIC) { assert.deepEqual(report.errors,[]); save(); await browser.close(); process.exit(0); }
 const {context,page,cdp,network}=await setup(5000,1);
 try{
 for(let cycle=0;cycle<3;cycle++){
 const life={cycle};report.lifecycle.push(life);
 life.visible=await stage(page,cdp,network,()=>page.waitForTimeout(cycle===0?31000:2000));
 await sameTab(page.getByRole('link',{name:'项目列表',exact:true}));await page.locator('main.editor-workbench').waitFor({state:'hidden'});
 life.hidden=await stage(page,cdp,network,()=>page.waitForTimeout(cycle===0?31000:2000));
 await page.goBack();await page.locator('main.editor-workbench').waitFor({state:'visible'});await page.waitForTimeout(400);
 life.returned=await page.evaluate(()=>({...window.__audit,inputs:undefined,tasks:undefined,frames:undefined}));
 // A real same-tab project route replacement, followed by selecting its media.
 await sameTab(page.getByRole('link',{name:'项目列表',exact:true}));
 const id=cycle%2===0?8:7;await sameTab(page.locator(`a[href="/organizations/1/projects/${id}/workspace"]`));
 await page.locator('.video-stage input[type=file]').setInputFiles(media.file);await page.waitForFunction(()=>document.querySelector('.ass-preview-status')?.dataset.phase==='ready'&&document.querySelector('.audio-timeline')?.dataset.state==='ready');
 life.replaced=await page.evaluate(()=>({...window.__audit,inputs:undefined,tasks:undefined,frames:undefined}));save();
 }
 }finally{await context.close()}
 assert.deepEqual(report.errors,[]);
}catch(e){report.failure=String(e);console.error(e);process.exitCode=1}
finally{save();await Promise.race([browser.close(),new Promise(r=>setTimeout(r,3000).unref())]);process.exit(process.exitCode||0)}
