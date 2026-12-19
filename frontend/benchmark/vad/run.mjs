import {readFile,writeFile,mkdir,readdir,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cpus,platform,totalmem} from 'node:os';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {parseSubtitles} from './subtitles.mjs';
import {evaluate} from './evaluate.mjs';
import {cacheKey,validCache} from './cache.mjs';
import {replay,candidates,rank} from './search.mjs';
import {renderReport} from './report.mjs';
const here=dirname(fileURLToPath(import.meta.url)),front=resolve(here,'../..'),root=resolve(front,'..');
const out=resolve(root,'.local-vad-benchmark');
const manifest=JSON.parse(await readFile(process.env.VAD_MANIFEST||resolve(here,'samples.json'),'utf8'));
const input=resolve(process.env.VAD_INPUT||resolve(root,'vid_test'));
await mkdir(resolve(out,'cache'),{recursive:true});
const hashFile=async path=>{const h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);return h.digest('hex');};
const sources=['src/media/vad/inference.ts','src/media/vad/resample.ts','src/media/audio/local-audio.ts','public/vad/silero-v6.2.onnx','node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm','node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs','package-lock.json'];
const implementation=await Promise.all(sources.map(async p=>[p,await hashFile(resolve(front,p))]));
const names=await readdir(input),samples=[];
for(const config of manifest) {
  const videos=names.filter(n=>n.includes(config.match)&&extname(n).toLowerCase()==='.mp4');
  assert.equal(videos.length,1,'每个清单项必须匹配唯一 MP4: '+config.id);
  const video=videos[0],stem=video.slice(0,-4),subs=names.filter(n=>n.slice(0,-4)===stem&&['.ass','.srt'].includes(extname(n).toLowerCase()));
  assert.equal(subs.length,1,'必须有唯一 ASS/SRT: '+config.id);
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-show_streams','-of','json',resolve(input,video)],{encoding:'utf8'}));
  const duration=Number(probe.format.duration),parsed=parseSubtitles(await readFile(resolve(input,subs[0]),'utf8'),extname(subs[0]),config.styles);
  assert(Number.isFinite(duration)&&duration>0&&config.startMs<duration*1000);
  const anomalies=parsed.rows.filter(r=>r.start<0||r.end>duration*1000).map(r=>({id:r.id,reason:'超出媒体范围，评测裁剪',start:r.start,end:r.end}));
  const s={...config,video,subtitle:subs[0],duration,parsed,anomalies,codecs:probe.streams.map(s=>({type:s.codec_type,codec:s.codec_name})),mediaHash:await hashFile(resolve(input,video))};
  if(!parsed.rows.length)s.warning='缺少有效对白参考，未评分；如已补充对白请更新清单样式及角色';
  console.log(JSON.stringify({id:s.id,video,subtitle:s.subtitle,duration,styles:parsed.styleCounts,valid:parsed.rows.length,excluded:parsed.excluded.length,anomalies,warning:s.warning}));
  samples.push(s);
}
const server=await createServer({configFile:false,envFile:false,root:front,optimizeDeps:{noDiscovery:true,include:[]},server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();
const address=server.httpServer.address(),origin=`http://127.0.0.1:${address.port}`;
const browser=await chromium.launch({channel:'chrome',headless:true}).catch(async error=>{await server.close();throw error;});
const report={schemaVersion:1,createdAt:new Date().toISOString(),environment:{browser:browser.version(),cpu:cpus()[0].model,logicalCpus:cpus().length,platform:platform(),ramBytes:totalmem(),memory:'未实测进程/原生/WASM峰值驻留',inference:'Silero v6.2 / ORT WASM 单线程；每片新 Worker，含模型加载，本地浏览器资源可能热缓存'},implementation,samples:[]};
try {
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();
  for(const s of samples) {
    const descriptor={schema:1,media:s.mediaHash,duration:s.duration,implementation,browser:browser.version()},key=cacheKey(descriptor),path=resolve(out,'cache',key+'.json');
    let cached;const cacheStart=performance.now();
    try {cached=JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code!=='ENOENT')console.warn('缓存读取失败，将刷新',e.message);}
    const cacheReadMs=performance.now()-cacheStart;
    const hit=!process.argv.includes('--refresh')&&validCache(cached,key,s.duration);
    if(cached && !hit)console.log('缓存失效或强制刷新',s.id);
    if(!hit){
      await page.goto(origin+'/benchmark/vad/probe.html');
      await page.waitForFunction(()=>typeof window.runBenchmark==='function');
      await page.locator('input').setInputFiles(resolve(input,s.video));
      console.log('真实推理开始',s.id);
      const raw=await page.evaluate(duration=>window.runBenchmark(duration),s.duration);
      cached={...raw,key,descriptor};
      assert(validCache(cached,key,s.duration),'概率缓存完整性');
      // Independent emitted production default and cache replay must match at product 10ms grid.
      const grid=raw.ranges.map(r=>({start:Math.max(0,Math.round(r.start*100)*10),end:Math.round(r.end*100)*10})).filter(r=>r.end>r.start);
      assert.deepEqual(replay(raw.frames,s.duration),grid);
      cached.baselineConsistent=true;
      await writeFile(path,JSON.stringify(cached));
    }
    assert(cached.baselineConsistent);
    assert.deepEqual(replay(cached.frames,s.duration),cached.ranges.map(r=>({
      start:Math.max(0,Math.round(r.start*100)*10),end:Math.round(r.end*100)*10,
    })).filter(r=>r.end>r.start),'缓存与原默认区间不一致，需 --refresh');
    const replayStarted=performance.now(),predictions=replay(cached.frames,s.duration),replayMs=performance.now()-replayStarted;
    const scored=s.role!=='unscored'&&s.parsed.rows.length>0;
    report.samples.push({...s,cache:{hit,key,readMs:cacheReadMs,replayMs,baselineConsistent:true},performance:{elapsedMs:cached.elapsedMs,speed:s.duration/(cached.elapsedMs/1000),maxTimerGapMs:cached.maxTimerGapMs},frames:undefined,
      baseline:evaluate(s.parsed.rows,predictions,s.startMs,s.duration*1000,scored),fullPredictions:predictions});
    s.frames=cached.frames;
    console.log('完成',s.id,{hit,elapsedMs:cached.elapsedMs,predictions:predictions.length});
  }
  const tune=samples.find(s=>s.role==='tune'&&s.parsed.rows.length);
  assert(tune,'至少一个有效调参样本');
  const start=performance.now();
  report.ranking=candidates().map((c,order)=>({...c,order,quality:evaluate(tune.parsed.rows,replay(tune.frames,tune.duration,c.parameters),tune.startMs,tune.duration*1000).quality})).sort(rank);
  report.search={tuningId:tune.id,candidates:report.ranking.length,elapsedMs:performance.now()-start,selected:report.ranking[0].parameters,selectedName:report.ranking[0].name,defaultRank:report.ranking.findIndex(c=>c.name==='default')+1,rule:'仅 Dream：直接可用率200ms降序、拆分+复杂人工行比例升序、覆盖F1降序、预定序号；选定后只评一次留出片，绝不反向挑参'};
  for(const s of report.samples){const original=samples.find(x=>x.id===s.id);s.selected=evaluate(s.parsed.rows,replay(original.frames,s.duration,report.search.selected),s.startMs,s.duration*1000,s.baseline.scored);}
  for(const mode of ['baseline','selected']) {
    const qs=report.samples.filter(s=>s[mode].scored).map(s=>s[mode].quality);
    const sum=k=>qs.reduce((n,q)=>n+q[k],0),r=sum('referenceMs'),p=sum('predictedMs'),i=sum('intersectionMs');
    (report.aggregate??={})[mode]={referenceCount:sum('referenceCount'),usable200:sum('usable200'),usableRate:sum('usable200')/sum('referenceCount'),precision:i/p,recall:i/r,f1:2*i/(p+r),iou:i/(p+r-i)};
  }
  await writeFile(resolve(out,'results.json'),JSON.stringify(report,null,2));
  await writeFile(resolve(out,'report.html'),renderReport(report));
  // Local server resolves IDs through this private map; it never accepts filesystem paths.
  await writeFile(resolve(out,'media-map.json'),JSON.stringify(Object.fromEntries(samples.map(s=>[s.id,resolve(input,s.video)])),null,2));
  console.log(JSON.stringify({report:resolve(out,'report.html'),search:report.search,aggregate:report.aggregate},null,2));
} finally {await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,5000))]);await server.close();}
process.exit(0);
