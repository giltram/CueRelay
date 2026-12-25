import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {installI18nFixtures} from './i18n-fixtures.mjs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
const mode=process.argv[2], baseline=mode==='prior', trace=[];
const server=await createServer({envFile:false,cacheDir:mkdtempSync(tmpdir()+'/order-'),server:{host:'127.0.0.1',port:0},logLevel:'error'});
let browser;
try {
 await server.listen();
 const origin='http://127.0.0.1:'+server.httpServer.address().port;
 browser=await chromium.launch();
 const context=await browser.newContext({locale:'zh-CN'});context.setDefaultTimeout(6000);
 const {errors}=await installI18nFixtures(context,Buffer.from(''));
 const a=await context.newPage();
 await a.addInitScript(()=>{window.events=[];for(const k of ['focus','visibilitychange']) addEventListener(k,()=>window.events.push(k));});
 const prefs={audio_display_mode:'spectrum',show_auto_timing:false,language_preference:'zh-CN',handbook_seen:true,shortcut_overrides:{},mouse_sets_cue_boundary:true,show_keyframes:true,show_video_keyframes:true};
 const pair=x=>[x.show_auto_timing,x.audio_display_mode];
 let reads=0, holdPatch=true, holdReads=false;
 const patches=[], queue=[];
 await context.route('**/api/me/settings',async route=>{
   const req=route.request(),local=req.frame().page()===a,write=req.method()==='PATCH';
   if(write){Object.assign(prefs,req.postDataJSON());if(local)patches.push(req.postDataJSON())}
   else if(local)reads++;
   const snapshot=structuredClone(prefs),held=local&&(write?holdPatch:holdReads);
   trace.push([local?'A':'B',req.method(),pair(snapshot),held?'held':'sent']);
   if(held){queue.push({route,snapshot});if(write)holdPatch=false;return}
   await route.fulfill({json:snapshot});
 });
 const wait=async()=>{for(let n=0;n<300;n++){if(queue.length)return queue.shift();await new Promise(r=>setTimeout(r,10))}throw Error('missing automatic request')};
 const settle=()=>a.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 async function release({route,snapshot},status=200){
   trace.push(['release',route.request().method(),pair(snapshot),status]);
   const response=a.waitForResponse(r=>r.request()===route.request());
   await route.fulfill({status,json:status===200?snapshot:{error:{code:'unavailable',message:'503'}}});
   await (await response).finished();await settle();
 }
 const check=p=>p.getByRole('checkbox',{name:/显示自动打空轴按钮/});
 const audio=p=>p.getByRole('combobox',{name:'音频显示模式',exact:true});
 const save=async(p,ready=true)=>{await p.getByRole('button',{name:'保存显示设置'}).click();if(ready)await p.getByText('已保存',{exact:true}).waitFor()};
 const form=async()=>[await check(a).isChecked(),await audio(a).inputValue()];
 const remount=async()=>{for(const name of ['组织设置','个人设置'])await a.getByRole('link',{name,exact:true}).click()};
 const focus=()=>a.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await a.goto(origin+'/settings');await check(a).waitFor();await a.evaluate(()=>window.events=[]);
 await check(a).check();await audio(a).selectOption('waveform');await save(a,false);
 const first=await wait();assert.deepEqual(pair(first.snapshot),[true,'waveform']);
 await remount();await check(a).check();await check(a).uncheck();await audio(a).selectOption('spectrum');await save(a);
 assert.deepEqual(pair(prefs),[false,'spectrum']);assert.equal(patches[1].show_auto_timing,false);assert.equal(reads,1);
 holdReads=true;await release(first);
 const auth=baseline?null:await wait();
 assert.equal(reads,baseline?1:2);
 trace.push(['beforeFocus',reads,await form(),await a.evaluate(()=>window.events)]);
 assert.deepEqual(await a.evaluate(()=>window.events),[]);
 if(auth)assert.deepEqual(await form(),[false,'spectrum']);
 const concurrent=['prior','focus-first','auth-first'].includes(mode);
 if(concurrent){
   const b=await context.newPage();await b.goto(origin+'/settings');await audio(b).selectOption('waveform');await save(b);
   assert.deepEqual(pair(prefs),[false,'waveform']);
   await focus();const fresh=await wait();
   assert.deepEqual(pair(fresh.snapshot),pair(prefs));
   if(mode==='auth-first'){await release(auth);await release(fresh)}
   else {await release(fresh);if(auth){await release(auth);await release(await wait())}}
 } else await release(auth,mode==='failure'?503:200);
 holdReads=false;await settle();trace.push(['preRemount',await form(),pair(prefs)]);
 await remount();const mounted=await form(),expected=pair(prefs);
 await check(a).check();await save(a);await settle();
 console.log(JSON.stringify({mode,trace,mounted,expected,patches,reads,server:pair(prefs),errors,events:await a.evaluate(()=>window.events)}));
 assert.deepEqual(errors,[]);assert.equal(patches.length,3);assert.equal(patches[2].show_auto_timing,true);
 assert.equal(patches[2].audio_display_mode,expected[1]);assert.deepEqual(mounted,expected);assert.deepEqual(pair(prefs),[true,expected[1]]);
 if(!concurrent)assert.equal(reads,2);
} catch(e){console.error(JSON.stringify(trace));throw e}
finally {try{await browser?.close()}finally{await server.close()}}
