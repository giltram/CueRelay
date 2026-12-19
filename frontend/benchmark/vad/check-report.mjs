import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
const url=process.env.VAD_REPORT_URL||'http://127.0.0.1:5199/';
const browser=await chromium.launch({channel:'chrome',headless:true});
const evidence={errors:[],external:[],samples:[]};
try{
 const page=await browser.newPage({viewport:{width:1440,height:1100}});
 page.on('pageerror',e=>evidence.errors.push(String(e)));
 page.on('request',r=>{if(!r.url().startsWith(url)&&!r.url().startsWith('blob:')&&!r.url().startsWith('file:'))evidence.external.push(r.url());});
 await page.goto(url);
 assert.equal(await page.locator('#metrics tr').count(),7);
 for(const id of ['dream','buttons','sexy']) {
   await page.locator('#sample').selectOption(id);
   await page.waitForFunction(()=>document.querySelector('video').readyState>=1);
   await page.locator('#filter').selectOption('merge');
   const merges=await page.locator('#cases tr').count()-1;
   const row={id,merges};
   if(merges){await page.locator('#cases button').first().click();await page.waitForFunction(()=>document.querySelector('video').currentTime>0 && !document.querySelector('video').paused);row.casePosition=await page.locator('#video').evaluate(v=>v.currentTime);}
   else {await page.locator('#video').evaluate(async v=>{v.currentTime=5;await v.play()});}
   const before=await page.locator('#video').evaluate(v=>v.currentTime);
   await page.waitForTimeout(400);
   assert(await page.locator('#video').evaluate(v=>v.currentTime)>before,'播放时钟前进 '+id);
   row.playing=true;
   await page.locator('#video').evaluate(v=>v.pause());
   await page.locator('#mode').selectOption('selected');
   await page.locator('#filter').selectOption('all');
   if(id==='buttons')assert((await page.locator('#scope').textContent()).includes('0:15:59.920'));
   if(id==='sexy')assert((await page.locator('#errors').textContent()).includes('N/A'));
   evidence.samples.push(row);
 }
 await page.locator('#sample').selectOption('buttons');
 await page.locator('#mode').selectOption('baseline');
 await page.locator('#position').fill('960');
 await page.locator('#timeline').screenshot({path:resolve('../.local-vad-benchmark/timeline.png')});
 await page.screenshot({path:resolve('../.local-vad-benchmark/report.png'),fullPage:true});
 // Direct local HTML also renders without HTTP; media is supplied by the explicit file input.
 await page.goto('file://'+resolve('../.local-vad-benchmark/report.html'));
 assert.equal(await page.locator('#metrics tr').count(),7);
 const map=JSON.parse(await readFile('../.local-vad-benchmark/media-map.json','utf8'));
 await page.locator('#file').setInputFiles(map.dream);
 await page.waitForFunction(()=>document.querySelector('video').readyState>=1);
 evidence.filePicker=true;
 assert.equal(evidence.errors.length,0);assert.equal(evidence.external.length,0);
 await writeFile('../.local-vad-benchmark/browser-check.json',JSON.stringify(evidence,null,2));
 console.log(JSON.stringify(evidence,null,2));
}finally{await browser.close();}
