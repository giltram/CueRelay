import {chromium} from 'playwright';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {readFile,writeFile,mkdir,copyFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {renderReport} from './benchmark/vad/report.mjs';
import {validateSampleIds} from './benchmark/vad/manifest.mjs';
const mode=process.argv[2],cli=mode==='cli', lone=mode==='lone'||mode==='prior-lone';
const dir=cli?resolve('..'):await mkdtemp(tmpdir()+'/probe-media-'),out=dir+'/.local-vad-benchmark',serve=dir+'/frontend/benchmark/vad/serve.mjs';
const report=JSON.parse(await readFile('../.local-vad-benchmark/results.json'));
const ids=['.','..','.+','.. ',' .','%2e','%2E%2E','/','%2F','+','%','a b','a+b','a%20b','甲🍃',"'!?/#&=;","x\r\ny","a\0b",'\uFEFFa','a','é','e\u0301','__proto__','constructor','toString','../a','a\\b','7','07','</script><i id=marker>'];
if(lone)ids.splice(0,ids.length,'safe','raw\uD800');
if(!cli){
 await mkdir(out);await mkdir(dir+'/frontend/benchmark/vad',{recursive:true});await copyFile('benchmark/vad/serve.mjs',serve);
 const sample=report.samples[3],bytes=await readFile(process.env.T+'/synth/alpha.mp4');
 report.samples=ids.map(id=>({...sample,id}));report.search.tuningId=ids[0];validateSampleIds(report.samples);
 const map=Object.fromEntries(await Promise.all(ids.map(async(id,i)=>{const f=dir+'/'+i+'.mp4';await writeFile(f,Buffer.concat([bytes,Buffer.from([i])]));return [id,f]})));
 const render=mode==='prior-lone'?(await import('./prior-report.mjs')).renderReport:renderReport;
 await writeFile(out+'/report.html',render(report));await writeFile(out+'/media-map.json',JSON.stringify(map));
} else {
 assert.equal(report.search.tuningId,report.samples[3].id);assert.equal(report.ranking.length,41);
 for(const total of Object.values(report.aggregate)){assert.equal(total.precision,0);assert.equal(total.referenceCount,5)}
 assert.deepEqual(report.samples.slice(1,3).map(s=>s.parsed.rows.length),[1,2]);
}
const map=JSON.parse(await readFile(out+'/media-map.json'));
const portFinder=createServer();portFinder.listen(0,'127.0.0.1');await once(portFinder,'listening');const port=portFinder.address().port;
await new Promise(r=>portFinder.close(r));const base='http://127.0.0.1:'+port;
const service=spawn(process.execPath,[serve],{env:{...process.env,VAD_REPORT_PORT:String(port)}});
let browser;const done=once(service,'exit');
try{
 await Promise.race([once(service.stdout,'data'),done.then(()=>{throw Error('serve exited')})]);
 browser=await chromium.launch();const p=await browser.newPage();p.setDefaultTimeout(4500);const errors=[];
 p.on('pageerror',e=>errors.push(e.message));await p.goto(base);
 assert.deepEqual(await p.locator('#data').evaluate(e=>JSON.parse(e.textContent)),report);
 for(const [i,s] of report.samples.entries()){
  await p.selectOption('#sample',{index:i});
  if(lone&&i>0){
   await p.waitForTimeout(200);console.log(JSON.stringify({mode,id:s.id,errors,src:await p.locator('#video').getAttribute('src')}));
   assert.deepEqual(errors,[]);continue;
  }
  await p.waitForFunction(()=>{const v=document.querySelector('video');return v.readyState||v.error});
  const v=await p.locator('video').evaluate(v=>[v.currentSrc,v.duration,v.error?.code||0]);
  const [url,duration,error]=v,id=s.id,bytes=await readFile(map[id]);
  assert.equal(error,0);assert.equal(duration,3);if(!lone){assert.equal(new URL(url).pathname,'/media');assert.equal(new URL(url).searchParams.get('id'),id)}
  if(cli)assert.equal(map[id],process.env.T+'/synth/'+s.video);
  const get=await fetch(url);assert.equal(get.status,200);assert.deepEqual(Buffer.from(await get.arrayBuffer()),bytes);
  const head=await fetch(url,{method:'HEAD'});assert.equal(head.status,200);assert.equal(+head.headers.get('content-length'),bytes.length);assert.equal((await head.arrayBuffer()).byteLength,0);
  const start=bytes.length-5;
  for(const range of ['bytes='+start+'-','bytes='+start+'-'+(bytes.length+5)]){
   const partial=await fetch(url,{headers:{Range:range}});assert.equal(partial.status,206);assert.equal(partial.headers.get('content-range'),'bytes '+start+'-'+(bytes.length-1)+'/'+bytes.length);
   assert.deepEqual(Buffer.from(await partial.arrayBuffer()),bytes.subarray(start));
  }
  const bad=await fetch(url,{headers:{Range:'bytes='+bytes.length+'-'}});assert.equal(bad.status,416);assert.equal(bad.headers.get('content-range'),'bytes */'+bytes.length);
  const legacy=!['.','..'].includes(id);
  if(legacy){const old=await fetch(base+'/media/'+encodeURIComponent(id));assert.equal(old.status,200);assert.deepEqual(Buffer.from(await old.arrayBuffer()),bytes)}
  if(cli)for(const variant of ['selected','baseline']){
   await p.selectOption('#mode',variant);
   if(!s[variant].scored)for(const key of ['#scope','#errors'])assert((await p.locator(key).innerText()).includes(s.role==='unscored'?'清单指定不评分':'缺少有效对白参考'));
  }
  console.log(JSON.stringify({id,url,duration,error,bytes:bytes.length,tail:bytes.at(-1),head:head.status,ranges:[206,206,416],legacy}));
 }
 for(const path of ['/media','/media?id=','/media?id=not-listed','/media?id=valueOf','/media/valueOf','/media/not-listed','/media?id=..%2Fresults.json']){
  assert.equal((await fetch(base+path)).status,404);
 }
 assert.equal((await fetch(base+'/media?id=.',{method:'POST'})).status,405);
 assert.deepEqual(errors,[]);assert.equal(await p.locator('#marker').count(),0);
 console.log(JSON.stringify({mode,count:report.samples.length,errors,unknown404:7,post:405}));
}finally{try{await browser?.close()}finally{service.kill();await done}}
