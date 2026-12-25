// Deterministic real App regression: freeze HTTP snapshots at request handling time.
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from 'playwright/test';
import {sameTab} from './link-navigation.mjs';
import {installI18nFixtures} from './i18n-fixtures.mjs';
const artifacts=mkdtempSync(join(tmpdir(),'cuerelay-settings-reread-'));
const server=await createServer({root:resolve(dirname(fileURLToPath(import.meta.url)),'..'),envFile:false,cacheDir:join(artifacts,'cache'),server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();
const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
const browser=await chromium.launch({headless:true});
const settle=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
try {
 for(const scenario of ['same-field','retry-failure','late-patch','late-patch-cross-field','late-patch-account','cross-field','refresh-order','account'].filter(name=>!process.argv[2]||name===process.argv[2])) {
  const context=await browser.newContext({locale:'zh-CN'});
  const {state,errors}=await installI18nFixtures(context,Buffer.from('unused'));
  const defaults=()=>({language_preference:'zh-CN',handbook_seen:true,shortcut_overrides:{},audio_display_mode:'spectrum',mouse_sets_cue_boundary:true,show_keyframes:true,show_video_keyframes:true,show_auto_timing:false});
  const preferences={1:defaults(),2:defaults()},patches=[];
  let capturePatch,captureRead,reads=0;
  await context.route('**/api/me/settings',async route=>{
   const method=route.request().method(),actor=state.user.id;
   if(method==='PATCH'){const body=route.request().postDataJSON();patches.push(body);Object.assign(preferences[actor],body);}
   else reads++;
   const snapshot=structuredClone(preferences[actor]);
   const capture=method==='PATCH'?capturePatch:captureRead;
   if(capture){if(method==='PATCH')capturePatch=null;else captureRead=null;capture({route,snapshot});return;}
   await route.fulfill({json:snapshot});
  });
  const page=await context.newPage();
  context.setDefaultTimeout(10000);
  const check=()=>page.getByRole('checkbox',{name:'显示自动打空轴按钮（实验功能，效果不稳定，谨慎尝试）',exact:true});
  const audio=()=>page.getByRole('combobox',{name:'音频显示模式',exact:true});
  const save=()=>page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  const saved=()=>page.getByText('已保存',{exact:true}).waitFor();
  const remount=async()=>{await page.getByRole('link',{name:'组织设置',exact:true}).click();await page.getByRole('link',{name:'个人设置',exact:true}).click();};
  const refresh=async()=>{const r=page.waitForResponse(r=>r.url()===origin+'/api/me/settings'&&r.request().method()==='GET');await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await(await r).finished();await settle(page);};
  await page.goto(origin+'/settings');await check().waitFor();
  await check().check();await audio().selectOption('waveform');
  const first=new Promise(resolve=>{capturePatch=resolve;});await save();const patch=await first;
  let stale=patch;
  if(!scenario.startsWith('late-patch')) {
   await refresh();
   const reread=new Promise(resolve=>{captureRead=resolve;});await patch.route.fulfill({json:patch.snapshot});stale=await reread;
  }
  await remount();
  if(scenario==='cross-field'||scenario==='late-patch-cross-field'){
   await page.getByRole('checkbox',{name:'鼠标点击设置字幕边界',exact:true}).uncheck();
   await page.getByRole('button',{name:'保存快捷键',exact:true}).click();await saved();
  }else if((scenario==='account'||scenario==='late-patch-account')){
   state.user={...state.user,id:2,username:'second-user'};await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await page.getByRole('dialog').getByRole('button',{name:'明确放弃并继续',exact:true}).click();
   // Account adoption redirects through entry; wait for that route before navigating.
   await page.getByRole('dialog').waitFor({state:'hidden'});
   await page.waitForURL(origin+'/');await settle(page);
   await sameTab(page.getByRole('link',{name:'设置',exact:true}));
   await check().waitFor();await expect(check()).not.toBeChecked();
  }else{
   await check().check();await check().uncheck();await audio().selectOption('spectrum');await save();await saved();
  }
  if(scenario==='refresh-order'){
   const oldRead=new Promise(resolve=>{captureRead=resolve;});await page.evaluate(()=>window.dispatchEvent(new Event('focus')));const old=await oldRead;
   await refresh();await old.route.fulfill({json:{...old.snapshot,show_auto_timing:true,audio_display_mode:'waveform'}});await settle(page);
  }
  const beforeRelease=reads;
  const needsRetry=['same-field','retry-failure','late-patch','refresh-order'].includes(scenario);
  const retryRequest=needsRetry?new Promise(resolve=>{captureRead=resolve;}):null;
  await stale.route.fulfill({json:stale.snapshot});await settle(page);
  if(retryRequest) {
   // Observe the App's own GET before any focus, remount or third save.
   const retry=await Promise.race([retryRequest,new Promise((_,reject)=>setTimeout(()=>reject(Error('no automatic authoritative reread')),3000).unref())]);
   assert.equal(reads,beforeRelease+1);
   await expect(check()).not.toBeChecked();await expect(audio()).toHaveValue('spectrum');
   if(scenario==='retry-failure')await retry.route.fulfill({status:503,json:{error:{code:'unavailable',message:'retry failed'}}});
   else await retry.route.fulfill({json:retry.snapshot});
   await settle(page);
  }
  if((scenario==='account'||scenario==='late-patch-account')){
   await expect(check()).not.toBeChecked();await remount();await expect(audio()).toHaveValue('spectrum');
  }else if(scenario==='cross-field'||scenario==='late-patch-cross-field'){
   await expect(check()).toBeChecked();await remount();await expect(audio()).toHaveValue('waveform');
   assert.equal(reads,beforeRelease,'unrelated shortcut save must not force a reread');assert.equal(preferences[1].mouse_sets_cue_boundary,false);
  }else{
   // Observe through remount and a third save before asserting, preserving writeback evidence.
   await remount();
   const remounted={experimental:await check().isChecked(),audio:await audio().inputValue()};
   await check().check();await save();await saved();
   console.log(JSON.stringify({scenario,remounted,patches,reads,preferences}));
   assert.deepEqual(remounted,{experimental:false,audio:'spectrum'});
   assert.equal(patches.length,3);assert.equal(patches[2].audio_display_mode,'spectrum');assert.equal(patches[2].show_auto_timing,true);assert.equal(preferences[1].audio_display_mode,'spectrum');
   assert(reads>beforeRelease,'superseded same-field reread must be retried');
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({scenario,patches,reads,preferences}));await context.close();
 }
}finally{await browser.close();await server.close();}
