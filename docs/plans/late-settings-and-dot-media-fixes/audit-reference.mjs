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
 for(const scenario of ['retry','retry-failure','late-patch'].filter(name=>!process.argv[2]||name===process.argv[2])) {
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
  const stateOfForm=async()=>[await check().isChecked(),await audio().inputValue()];
  const serverState=()=>[preferences[1].show_auto_timing,preferences[1].audio_display_mode];
  const record={scenario,patches,first:serverState()};
  const release=async held=>{
   const response=page.waitForResponse(r=>r.request()===held.route.request());
   await held.route.fulfill({json:held.snapshot});await(await response).finished();await settle(page);
  };
  let held=patch;
  if(scenario!=='late-patch'){
    await refresh();
    const get=new Promise(resolve=>{captureRead=resolve});await release(patch);held=await get;
  }
  await remount();record.initialRemount=await stateOfForm();
  await check().check();await check().uncheck();await audio().selectOption('spectrum');await save();await saved();
  record.second=await stateOfForm();record.secondServer=serverState();record.readsBefore=reads;
  assert.deepEqual(record.second,[false,'spectrum']);assert.deepEqual(record.secondServer,record.second);
  if(scenario!=='late-patch'){
   const next=new Promise(resolve=>{captureRead=resolve});
   await release(held);
   const retry=await Promise.race([next,new Promise((_,reject)=>setTimeout(()=>reject(Error('no automatic retry')),3000).unref())]);
   record.whileHeld=await stateOfForm();record.retry=retry.snapshot;
   assert.equal(reads,record.readsBefore+1);assert.deepEqual(record.whileHeld,record.second);
   if(scenario==='retry-failure'){await retry.route.fulfill({status:503,json:{error:{code:'unavailable',message:'retry failed'}}});await settle(page)}
   else await release(retry);
  }else await release(held);
  record.after=await stateOfForm();record.readsAfter=reads;
  await remount();record.remount=await stateOfForm();record.server=serverState();
  await refresh();record.afterFocus=await stateOfForm();
  await check().check();await save();await saved();
  record.lastServer=serverState();record.errors=errors;console.log(JSON.stringify(record));
  assert.deepEqual(errors,[]);assert.deepEqual(record.after,record.second);assert.deepEqual(record.remount,record.second);
  assert.equal(patches.length,3);assert.equal(patches[2].show_auto_timing,true);assert.equal(patches[2].audio_display_mode,'spectrum');assert.deepEqual(record.lastServer,[true,'spectrum']);
  await context.close();
 }
}finally{await browser.close();await server.close()}
