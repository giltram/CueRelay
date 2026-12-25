// Synthetic report data and media through the real isolated HTTP server.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {evaluate,aggregate} from './evaluate.mjs';
import {renderReport} from './report.mjs';
import {selectTuningSample} from './search.mjs';
const samples=['outside','inside<&','second','hold','unrated','.','..','__proto__','甲🍃 &"%?#/</script><b id="marker">x</b>'].map((id,i)=>{
 const parsed={rows:[{id:'ref',start:200,end:1900}],styleCounts:{},excluded:[],warnings:[]};
 const s={id,role:i>=4?'unscored':i===3?'validation':'tune',startMs:i===0?2000:0,duration:3,parsed,video:'synthetic.mp4',basis:'synthetic'};
 const e=evaluate(parsed.rows,[],s.startMs,3000,s.role!=='unscored');
 return {...s,baseline:e,selected:e,fullPredictions:[]};
});
const tuningId=selectTuningSample(samples).id;
const report={samples,search:{tuningId,rule:'仅 '+tuningId+'：按预定规则',candidates:1,selectedName:'default',elapsedMs:0},ranking:[{name:'default',parameters:{},quality:samples[1].baseline.quality}],aggregate:{baseline:aggregate(samples.map(s=>s.baseline)),selected:aggregate(samples.map(s=>s.selected))}};
// Exercise the real HTTP server with a private synthetic map, never repository output.
const artifacts=await mkdtemp(join(tmpdir(),'cuerelay-report-http-'));
const out=join(artifacts,'.local-vad-benchmark');
await mkdir(join(artifacts,'frontend/benchmark/vad'),{recursive:true});await mkdir(out);
await copyFile(new URL('./serve.mjs',import.meta.url),join(artifacts,'frontend/benchmark/vad/serve.mjs'));
const media=join(artifacts,'synthetic.mp4');
execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=160x90:r=10:d=1','-c:v','libx264','-pix_fmt','yuv420p',media]);
const bytes=await readFile(media),map=Object.fromEntries(await Promise.all(samples.map(async(s,i)=>{
 const file=join(artifacts,i+'.mp4');await writeFile(file,Buffer.concat([bytes,Buffer.from(String(i))]));return [s.id,file];
})));
await writeFile(join(out,'media-map.json'),JSON.stringify(map));
await writeFile(join(out,'report.html'),renderReport(report));
await writeFile(join(out,'results.json'),JSON.stringify(report));
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');
const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
const service=spawn(process.execPath,[join(artifacts,'frontend/benchmark/vad/serve.mjs')],{env:{...process.env,VAD_REPORT_PORT:String(port)},stdio:['ignore','pipe','pipe']});
await Promise.race([once(service.stdout,'data'),once(service,'exit').then(([code])=>{throw Error('report server exited '+code);})]);
const origin='http://127.0.0.1:'+port;
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent(renderReport(report));
 const findings=await page.locator('#findings').innerText();
 assert(findings.includes('second：'));assert(findings.includes('未参与本轮选择'));
 assert.equal(findings.split('此片参与调参').length-1,1);
 assert((await page.locator('#mode').innerText()).includes(tuningId));
 assert((await page.locator('#tuning-name').innerText()).includes(tuningId));
 assert(!(await page.locator('body').innerText()).includes('Dream'));
 assert(findings.includes('unrated：清单指定不评分'));
 await page.selectOption('#sample','unrated');
 for(const mode of ['baseline','selected']){await page.selectOption('#mode',mode);assert((await page.locator('#scope').innerText()).includes('清单指定不评分'));assert((await page.locator('#errors').innerText()).includes('清单指定不评分'));}
 const requests=[];page.on('request',request=>requests.push(request.url()));
 await page.goto(origin);
 for(const s of samples){
  await page.selectOption('#sample',s.id);
  await page.waitForFunction(()=>document.querySelector('video').readyState>=1||document.querySelector('video').error);
  const loaded=await page.locator('video').evaluate(v=>({src:v.currentSrc,duration:v.duration,error:v.error?.code??0}));
  console.log(JSON.stringify({id:s.id,loaded}));
  assert.equal(loaded.error,0,'HTTP media for '+s.id);assert.equal(loaded.duration,1);
  const response=await fetch(loaded.src);assert.equal(response.status,200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),await readFile(map[s.id]));
  const head=await fetch(loaded.src,{method:'HEAD'});assert.equal(Number(head.headers.get('content-length')),(await readFile(map[s.id])).length);
  const partial=await fetch(loaded.src,{headers:{Range:'bytes=0-9'}});assert.equal(partial.status,206);assert.deepEqual(Buffer.from(await partial.arrayBuffer()),bytes.subarray(0,10));
 }
 // Older reports keep working through the legacy encoded-path route.
 const legacy=await fetch(origin+'/media/'+encodeURIComponent('inside<&'));assert.equal(legacy.status,200);
 for(const path of ['/media/not-listed','/media/constructor','/media?id=not-listed','/media?id=constructor'])assert.equal((await fetch(origin+path)).status,404);
 assert.equal(await page.locator('#marker').count(),0);assert.deepEqual(await page.locator('#data').evaluate(e=>JSON.parse(e.textContent)),report);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({tuningId,findings,errors}));
} finally {await browser.close();service.kill();await once(service,'exit');await rm(artifacts,{recursive:true,force:true});}
