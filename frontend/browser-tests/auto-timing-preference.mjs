// Real App/PersonalPanel wiring with isolated HTTP preferences; backend persistence
// and migration semantics are exercised separately by Django tests.
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createServer} from 'vite';
import {chromium,expect} from 'playwright/test';
import {installI18nFixtures} from './i18n-fixtures.mjs';

const artifacts=mkdtempSync(join(tmpdir(),'cuerelay-vad-preference-'));
const media=join(artifacts,'silence.mp4');
execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=160x90:r=10:d=5','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','5','-c:v','libx264','-c:a','aac',media]);
const server=await createServer({root:resolve('frontend'),envFile:false,cacheDir:join(artifacts,'vite-cache'),server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();
const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
const browser=await chromium.launch({headless:true});
try {
  const context=await browser.newContext({locale:'zh-CN',viewport:{width:1440,height:1000}});
  const {state,errors}=await installI18nFixtures(context,Buffer.from('unused'));
  const defaults=()=>({language_preference:'zh-CN',handbook_seen:true,shortcut_overrides:{},audio_display_mode:'spectrum',mouse_sets_cue_boundary:true,show_keyframes:true,show_video_keyframes:true,show_auto_timing:false});
  const preferences={1:defaults(),2:defaults()};
  let failSave=false,failRead=false,holdRead,holdPatch;
  const patches=[];
  await context.route('**/api/me/settings',async route=>{
    const actor=state.user.id;
    if(route.request().method()==='GET' && failRead)return route.fulfill({status:503,json:{error:{code:'unavailable',message:'设置读取失败'}}});
    if(route.request().method()==='PATCH'){
      if(failSave)return route.fulfill({status:503,json:{error:{code:'unavailable',message:'实验设置保存失败'}}});
      patches.push(route.request().postDataJSON());
      Object.assign(preferences[actor],route.request().postDataJSON());
      if(holdPatch){const capture=holdPatch;holdPatch=null;capture({route,snapshot:structuredClone(preferences[actor])});return;}
    }else if(holdRead){const capture=holdRead;holdRead=null;capture({route,snapshot:structuredClone(preferences[actor])});return;}
    return route.fulfill({json:preferences[actor]});
  });
  await context.addInitScript(()=>{
    const Native=window.Worker;
    window.__vadWorkers={started:0,terminated:0};
    window.Worker=class {
      constructor(url,options){
        if(!String(url).includes('vad.worker'))return new Native(url,options);
        window.__vadWorkers.started++;
      }
      postMessage(){}
      terminate(){window.__vadWorkers.terminated++;}
    };
  });
  const page=await context.newPage();
  const button=()=>page.getByRole('button',{name:'自动打空轴',exact:true});
  const checkbox=()=>page.getByRole('checkbox',{name:'显示自动打空轴按钮（实验功能，效果不稳定，谨慎尝试）',exact:true});
  const settings=async()=>{await page.goto(origin+'/settings');await checkbox().waitFor();};
  const workspace=async()=>{await page.goto(origin+'/workspace/local');await page.locator('main.editor-workbench').waitFor();await expect(page.locator('.subtitle-export')).toBeEnabled();};
  await workspace();
  await expect(button()).toHaveCount(0);
  await settings();
  await expect(checkbox()).not.toBeChecked();
  await checkbox().check();
  failSave=true;
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  await page.getByText('实验设置保存失败',{exact:true}).waitFor();
  await expect(checkbox()).toBeChecked();
  assert.equal(preferences[1].show_auto_timing,false);
  failSave=false;
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  await page.getByText('已保存',{exact:true}).waitFor();
  assert.equal(preferences[1].show_auto_timing,true);
  await page.reload();await expect(checkbox()).toBeChecked();
  // Untouched experimental preferences follow accepted remote reads and are omitted on save.
  async function refreshSettings() {
    const response=page.waitForResponse(r=>r.url()===origin+'/api/me/settings' && r.request().method()==='GET');
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await (await response).finished();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  }
  preferences[1].show_auto_timing=false;
  await refreshSettings();
  await expect(checkbox()).not.toBeChecked();
  await page.getByRole('combobox',{name:'音频显示模式',exact:true}).selectOption('waveform');
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  await page.getByText('已保存',{exact:true}).waitFor();
  assert.equal(preferences[1].show_auto_timing,false);
  assert(!Object.hasOwn(patches.at(-1),'show_auto_timing'));
  // Explicit unsaved edits survive a remote refresh, including a value equal to the old baseline.
  await checkbox().check(); await checkbox().uncheck();
  preferences[1].show_auto_timing=true;
  await refreshSettings();
  await expect(checkbox()).not.toBeChecked();
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  await page.getByText('已保存',{exact:true}).waitFor();
  assert.equal(patches.at(-1).show_auto_timing,false);
  await checkbox().check();
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  await page.getByText('已保存',{exact:true}).waitFor();
  // An untouched field in a delayed PATCH response must not overwrite a newer accepted GET.
  const patchCaptured=new Promise(resolve=>{holdPatch=resolve;});
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  const pendingPatch=await patchCaptured;
  assert(!Object.hasOwn(patches.at(-1),'show_auto_timing'));
  preferences[1].show_auto_timing=false;
  await refreshSettings(); await expect(checkbox()).not.toBeChecked();
  await pendingPatch.route.fulfill({json:pendingPatch.snapshot});
  await page.getByText('已保存',{exact:true}).waitFor();
  await expect(checkbox()).not.toBeChecked();
  // Two pages explicitly write the same preference; A's committed success arrives last.
  const second=await context.newPage();
  await checkbox().check();
  const explicitCaptured=new Promise(resolve=>{holdPatch=resolve;});
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  const explicit=await explicitCaptured;
  await second.goto(origin+'/settings');
  const secondCheckbox=second.getByRole('checkbox',{name:'显示自动打空轴按钮（实验功能，效果不稳定，谨慎尝试）',exact:true});
  await expect(secondCheckbox).toBeChecked();
  await secondCheckbox.uncheck();
  await second.getByRole('button',{name:'保存显示设置',exact:true}).click();
  await second.getByText('已保存',{exact:true}).waitFor();
  await refreshSettings();
  await explicit.route.fulfill({json:explicit.snapshot});
  await page.getByText('已保存',{exact:true}).waitFor();
  await expect(checkbox()).not.toBeChecked();
  await page.getByRole('link',{name:'组织设置',exact:true}).click();
  await page.getByRole('link',{name:'个人设置',exact:true}).click();
  await expect(checkbox()).not.toBeChecked();
  assert.equal(preferences[1].show_auto_timing,false);
  await second.close();
  // A failed authoritative read must not clear the explicit draft or publish stale success.
  await checkbox().check();
  const failedCaptured=new Promise(resolve=>{holdPatch=resolve;});
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  const failedPending=await failedCaptured;
  preferences[1].show_auto_timing=false;
  await refreshSettings();
  failRead=true;
  await failedPending.route.fulfill({json:failedPending.snapshot});
  await page.getByText('设置读取失败',{exact:true}).waitFor();
  await expect(checkbox()).toBeChecked();
  assert.equal(preferences[1].show_auto_timing,false);
  failRead=false;

  await checkbox().check();
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  await page.getByText('已保存',{exact:true}).waitFor();
  await workspace();await expect(button()).toBeVisible();
  await page.getByLabel('导入本地视频',{exact:true}).setInputFiles(media);
  await expect(button()).toBeEnabled();
  const before=await page.locator('tr[data-cue-id]').count();
  await button().click();
  await expect(page.locator('.auto-timing-notice')).toContainText('正在本机检测语音：0%');
  // Saved preference changes from another tab are consumed by the existing focus refresh.
  preferences[1].show_auto_timing=false;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(button()).toHaveCount(0);
  await expect(page.locator('.auto-timing-notice')).toHaveCount(0);
  assert.deepEqual(await page.evaluate(()=>window.__vadWorkers),{started:1,terminated:1});
  assert.equal(await page.locator('tr[data-cue-id]').count(),before);
  await settings();await expect(checkbox()).not.toBeChecked();
  // A stale settings GET cannot override a newer successful save of the opt-in.
  const captured=new Promise(resolve=>{holdRead=resolve;});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const pending=await captured;
  await checkbox().check();
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  await page.getByText('已保存',{exact:true}).waitFor();
  const received=page.waitForResponse(response=>response.request()===pending.route.request());
  await pending.route.fulfill({json:pending.snapshot});
  await (await received).finished();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.getByRole('link',{name:'组织设置',exact:true}).click();
  await page.getByRole('link',{name:'个人设置',exact:true}).click();
  await expect(checkbox()).toBeChecked();
  await workspace();await expect(button()).toBeVisible();
  await settings();await checkbox().uncheck();
  await page.getByRole('button',{name:'保存显示设置',exact:true}).click();
  await page.getByText('已保存',{exact:true}).waitFor();
  await page.screenshot({path:join(artifacts,'settings.png'),fullPage:true});
  await workspace();await expect(button()).toHaveCount(0);
  state.user={id:2,username:'other',is_dev:false};
  await workspace();await expect(button()).toHaveCount(0);
  assert.equal(preferences[2].show_auto_timing,false);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({artifacts,checks:['default hidden','experimental checkbox','failure preserves draft','save and reload','workspace entry','disable cancels worker without editing cues','stale GET respects saved opt-in','disable hides entry','account isolation','remote untouched preference omitted','local edited preference survives refresh','untouched delayed PATCH cannot overwrite newer GET','two-page explicit delayed PATCH revalidates','failed revalidation preserves draft'],errors},null,2));
  await context.close();
} catch(error) {
  const pages=browser.contexts().flatMap(context=>context.pages());
  if(pages[0]) {
    await pages[0].screenshot({path:join(artifacts,'failure.png'),fullPage:true});
    console.error('Failure artifacts:',artifacts,await pages[0].locator('body').innerText());
  }
  throw error;
} finally {await browser.close();await server.close();}
process.exit(0);
