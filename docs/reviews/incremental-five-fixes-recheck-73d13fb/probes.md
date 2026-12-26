# 复审探针

以下代码只在临时副本使用。结果见 [波形数据](waveforms.json) 和 [其他检查](results.json)。T 指向临时根，repo 为待审快照，head 是完整 73d13fb 归档，base 含相同提交的 frontend/src、frontend/benchmark、backend 及 shared。每次使用新的临时目录，独立 HOME、TMPDIR、缓存、依赖副本与许可缓存，不复制 .env。设置 BROWSER_TEST_CHANNEL=bundled、PLAYWRIGHT_BROWSERS_PATH 指向已有 Chromium、CUERELAY_API_TARGET=http://127.0.0.1:1。使用空闲回环端口。不要复用本次临时路径。

在 repo/frontend 执行 node review-run.mjs audio-audition 生成唯一一组合成 MP4，再运行 node review-run.mjs stack-audio worker-audio 和 node review-run.mjs edge-audio。基准版在 head/frontend 使用同一个 runner 和 stack-audio，结果另存 head-pcm.json。两份额外离线探针只用内存 PCM。live 为每次操作后仍持有 buffer 的源节点数，times 依次为实际 AudioContext 秒、更新前后源毫秒、阶段。peakGap 和 gap 计连续精确零帧。worker 的 nodes 为排程时刻与计划起播时刻，at 为相对 origin 的帧下标。真实 Worker 结果取决于调度，受控时序以 OfflineAudioContext 为准。

纯函数用 T/performance 下的 node 环境 Vitest，依赖解析指向同一份隔离依赖。性能对照复用实施记录中的 performance-comparison.test.ts。额外 QC 测试复用原专项夹具，凭证场景在下载后先轮询 readDrafts，再点保存项目，核对 f.saves[0] 与保存后的 verifyDiagnostics。权限探针以下只列追加在原夹具定义后的代码。首次临时探针只拦截整行清理后的候选，单项只移除一侧空格，已改用下方条件重新运行。

## review-run.mjs

```js
import {createServer} from 'vite'
const server=await createServer({envFile:false,cacheDir:process.env.T+'/vite-'+process.argv[2],server:{host:'127.0.0.1',port:55736,strictPort:true,proxy:{'/api':'http://127.0.0.1:1'}}});
try {await server.listen();for (const key of ['AUDIO_AUDITION_URL','CUE_FILTERS_URL','QC_FIXES_URL']) process.env[key]='http://127.0.0.1:55736';
for (const f of process.argv.slice(2)) { console.log('running',f); await import('./browser-tests/'+f+'.mjs') }
}finally{await server.close()}

```

## browser-tests/stack-audio.mjs

```js
import { chromium } from 'playwright';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({headless:true})
try{
const page=await browser.newPage();
await page.goto(process.env.AUDIO_AUDITION_URL+'/experiments/audio-audition.html')
const results=await page.evaluate(async()=>{
const {AudioAuditionController}=await import('/src/media/audio/audition-controller.ts');
const {TempoStretcher}=await import('/src/media/audio/tempo-stretcher.ts');
const sr=48000;
async function run(rate,updates,block=false,firstEnd=2000,level=.5){
 const ctx=new OfflineAudioContext(1,Math.ceil(sr*(firstEnd/1000/rate+.25)),sr);
 const nodes=[];const live=[];const clock={get currentTime(){return ctx.currentTime},sampleRate:sr,destination:ctx.destination,createBuffer:ctx.createBuffer.bind(ctx),createBufferSource:()=>{const n=ctx.createBufferSource();nodes.push(n);return n},createGain:ctx.createGain.bind(ctx),state:'running',resume:async()=>{},close:async()=>{}};
 const reads=[],opens=[],times=[],disposals=[];let release;
 const factory=()=>{let p,origin,id=opens.length;
 return {async open(t){origin=t?.start??0;opens.push(origin);if(block && id===1)await new Promise(r=>release=r);p=t?new TempoStretcher(sr,1,rate,origin):null;return {channels:1,sampleRate:sr}},
 async read(a,b,limit=b){reads.push([id,a,b,limit]);const from=p?Math.max(origin,a-.08):a,to=p?Math.min(limit,b+.08):b;
 const chunks=[{timestamp:from,sampleRate:sr,channels:[new Float32Array(Math.round((to-from)*sr)).fill(level)]}];return p?p.render(chunks,a,b,limit):chunks},
 dispose(){disposals.push(id)}}};
 const c=new AudioAuditionController(factory,()=>{},()=>clock);
 const flush=async()=>{for(let i=0;i<14;i++)await Promise.resolve()};
 try{
 await c.start({start:0,end:firstEnd},true,{rate});
 const stops=updates.map(([time])=>ctx.suspend(time));const output=ctx.startRendering();
 for(let i=0;i<updates.length;i++){await stops[i];const t=ctx.currentTime;const position=c.getPosition(); c.updateEnd(updates[i][1]);await flush();if(i===updates.length-1){release?.();await flush()}
 live.push(nodes.filter(n=>n.buffer).length);times.push([t,position,c.getPosition(),c.state.phase]);await ctx.resume()}
 const pcm=(await output).getChannelData(0),end=Math.round(sr*(.05+updates.at(-1)[1]/1000/rate)),lo=2401,hi=end-2;
 let min=Infinity,max=-Infinity,jump=0,worstAt=-1,gap=0,peakGap=0,gapAt=-1;
 for(let i=lo;i<hi;i++){min=Math.min(min,pcm[i]);max=Math.max(max,pcm[i]);let j=Math.abs(pcm[i]-pcm[i-1]);if(j>jump){jump=j;worstAt=i}
 gap=pcm[i]===0?gap+1:0;if(gap>peakGap){peakGap=gap;gapAt=i+1-gap}}
 c.dispose();return {live,rate,updates,block,firstEnd,times,opens,reads,disposals,min,max,jump,worstAt,peakGap,gapAt,gapSeconds:peakGap/sr};
 } finally{c.dispose()}
}
const rows=[];
for(const [rate,t] of [[.5,1.72],[.6,1.44],[.7,1.23],[.75,1.16],[.8,1.08],[.9,.96],[1,.88]]){
 for(const mode of ['single','pending','resolved','rapid']){
 const updates=mode==='single'?[[t,990]]:[[t,1000],[t+(mode==='rapid'?.006:.024),990]];
 rows.push({mode,...await run(rate,updates,mode==='pending')})}
}
for (const end of [10,20,60,80,100,160]) rows.push({mode:'before-start',...await run(.5,[[.016,end]])});
rows.push({mode:'cross-window',...await run(.5,[[3.997,2150]],false,4000)});
rows.push({mode:'nearby',...await run(.5,[[3.997,2180]],false,4000)});
rows.push({mode:'stack',...await run(.5,[[1.688,1000],[1.696,990],[1.704,980],[1.712,970],[1.720,960],[1.728,950]])});
rows.push({mode:'stack16',...await run(.5,[[1.688,1000],[1.704,990],[1.720,980],[1.736,970],[1.752,960]])});
for(const a of [0.002,0.008,0.016])rows.push({mode:'tiny',...await run(.5,[[a,20]])});
return rows;
});
writeFileSync(process.env.T+'/stack.json',JSON.stringify(results,null,2));
for (const {mode,rate,updates,times,opens,min,max,jump,peakGap,gapAt} of results) console.log(JSON.stringify({mode,rate,updates,phase:times.at(-1)[3],opens,min,max,jump,peakGap,gapAt}));
}finally{await browser.close()}

```

## browser-tests/edge-audio.mjs

```js
// 与 stack-audio.mjs 相同的 run 函数，另在 dispose 前记录 around = Array.from(pcm.slice(worstAt-2,worstAt+4)) 并返回。以下替换从 const rows 开始的后半段。
const rows=[];
for (const rate of [.5,.6,.7,.75,.8,.9]){
for (const end of [10,20,80,100]){
 rows.push({mode:'at-zero',...await run(rate,[[0,end]])})
 rows.push({mode:'after-one-quantum',...await run(rate,[[.002,end]])})
}
}
for(let i=0;i<3;i++){
rows.push({mode:'one-window',...await run(.8,[[1.08,990]])});
rows.push({mode:'boundary',...await run(.5,[[3.997,2150]],false,4000)});
}
return rows;
});
writeFileSync(process.env.T+'/edge.json',JSON.stringify(results,null,2));
for (const {mode,rate,updates,times,opens,min,max,jump,peakGap,gapAt} of results) console.log(JSON.stringify({mode,rate,updates,phase:times.at(-1)[3],opens,min,max,jump,peakGap,gapAt}));
}finally{await browser.close()}

```

## browser-tests/worker-audio.mjs

```js
import {chromium} from 'playwright'
import {writeFileSync, readdirSync} from 'node:fs'
const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
try {
 const p=await browser.newPage();await p.goto(process.env.AUDIO_AUDITION_URL+'/experiments/audio-audition.html')
 const file=process.env.T+'/tmp/'+readdirSync(process.env.T+'/tmp').find(x=>x.startsWith('cuerelay-audition-'))+'/stereo.mp4';
 await p.locator('#file').setInputFiles(file);
 const result=await p.evaluate(async()=>{
 const {AudioAuditionController}=await import('/src/media/audio/audition-controller.ts');
 const {WorkerAuditionReader}=await import('/src/media/audio/audition-reader.ts');
 const file=document.querySelector('#file').files[0],out=[];
 for(const delta of [0,.024,.024,.032]){
 const ctx=new AudioContext({sampleRate:48000});await ctx.audioWorklet.addModule('/experiments/audition-capture.worklet.js')
 const capture=new AudioWorkletNode(ctx,'audition-capture',{outputChannelCount:[2]}); capture.connect(ctx.destination);
 const blocks=[];capture.port.onmessage=e=>blocks.push(e.data);
 const makeGain=ctx.createGain.bind(ctx);ctx.createGain=()=>{const g=makeGain();g.connect=d=>AudioNode.prototype.connect.call(g,d===ctx.destination?capture:d);return g}
 let origin;const nodes=[];const create=ctx.createBufferSource.bind(ctx);ctx.createBufferSource=()=>{const n=create(),start=n.start.bind(n);n.start=(t)=>{origin??=t;nodes.push([ctx.currentTime,t]);start(t)};return n};
 const c=new AudioAuditionController(()=>new WorkerAuditionReader(file),()=>{},()=>ctx)
 try{
 await c.start({start:0,end:2000},true,{rate:.5});
 const wait=async t=>{while(ctx.currentTime<t)await new Promise(r=>setTimeout(r,2))};
 await wait(origin+1.67);const a=ctx.currentTime;c.updateEnd(delta?1000:990);
 if(delta){await wait(a+delta);c.updateEnd(990)}
 const b=ctx.currentTime;await wait(origin+2.12)
 const pcm=new Float32Array(48000*2);for(const block of blocks){for(let i=0;i<128;i++){const j=block.frame+i-Math.round(origin*48000);if(j>=0&&j<pcm.length)pcm[j]=block.channels[0]?.[i]??0}}
 let zero=0,gap=0,at=-1,jump=0;for(let i=1.5*48000;i<1.95*48000;i++){zero=pcm[i]===0?zero+1:0;if(zero>gap){gap=zero;at=i+1-zero}jump=Math.max(jump,Math.abs(pcm[i]-pcm[i-1]))}
 out.push({delta,origin,a,b,nodes,phase:c.state.phase,gap,at,jump})
 } finally{c.dispose();capture.disconnect()}
 }
 return out;
 });
 console.log(result);writeFileSync(process.env.T+'/worker.json',JSON.stringify(result,null,2))
}finally{await browser.close()}

```

## browser-tests/permission.mjs

```js
try {
  {
    const f = await fixture([' 甲 '], ['edge-space']), { page, context } = f;
    await load(f); await inspect(page);
    await context.route('**/api/ass/export', route => route.request().postDataJSON().document.cues[0].text !== ' 甲 '
      ? route.fulfill({ status: 422, json: { detail: '候选文档超过大小限制。' } }) : route.fallback());
    await batch(panel(page)).click(); await h.button(dialog(page), '应用修复').click();
    await expect(dialog(page).getByRole('alert')).toContainText('候选文档超过大小限制');
    await expect(text(page)).toHaveValue(' 甲 '); await h.button(dialog(page), '取消').click();
    await h.button(panel(page), '重新检查').click(); await expect(batch(panel(page))).toBeEnabled();
    await expect(panel(page)).not.toContainText('候选文档超过大小限制');
    await panel(page).getByRole('button',{name:'修复此处', exact:true}).first().click();
    await expect(panel(page)).toContainText('候选文档超过大小限制');
    f.state.project.effective_permissions={edit_subtitles:false}; await refresh(page); await expect(text(page)).toBeDisabled();

    await expect(panel(page)).not.toContainText('候选文档超过大小限制');
    assert.equal(f.saves.length,0);
    await finish(f, 'format rejection preserves document and draft, no history edit');
  }
} finally {await h.browser.close()}

```

## ../../performance/differential.test.ts

```ts
import {it} from 'vitest';
import {qcFixCatalog as beforeCatalog,planQcFixes as beforePlan} from '../base/frontend/src/subtitle-qc/plan-fixes';
import {qcFixCatalog as afterCatalog,planQcFixes as afterPlan,cleanupKinds} from '../repo/frontend/src/subtitle-qc/plan-fixes';
import {checkSubtitles} from '../repo/frontend/src/subtitle-qc/check-subtitles';
import {defaultQcRules} from '../repo/frontend/src/contracts/qc-rules';
import {testStyle,testScript} from '../repo/frontend/src/contracts/subtitles.test-fixtures';
it('fixed seed compares all catalog entries and single or bulk plans to the full source projection',()=>{
 const rules=structuredClone(defaultQcRules);for(let k in rules.enabled)rules.enabled[k]=true;
 const terms=[{translation:'N',non_recommended:['甲','乙甲']},{translation:'h',non_recommended:['🙂','é']},{translation:'x',non_recommended:['甲\u00a0乙']}];
 const tokens=['\\','\\N','\\h','\\n','{\\i1}','{\\i0}','\t','\r','\n','\r\n',' ','　','  ','\u00a0','\u200b','\u2060','\ufeff','N','n','h','甲','乙','é','🙂','👩‍💻',',','，'];
 let seed=20261226;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 let count=0;
 for(let i=0;i<20000;i++){
 const text=Array.from({length:rand(21)+1},()=>tokens[rand(tokens.length)]).join('');
 const d={schema_version:2 as const,source:'',script:testScript,styles:[testStyle('Dialogue')],cues:[{id:'new-1',style_id:'Dialogue',text,start_ms:0,end_ms:3000}]};
 const issues=checkSubtitles(d,{rules,terms}),a=beforeCatalog(d,issues,rules),b=afterCatalog(d,issues,rules);
 if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({text,a,b}));
 for(const sel of [{kinds:cleanupKinds},...a.fixes.map(f=>({ids:[f.id]}))]){
 if(JSON.stringify(beforePlan(d,a,sel,rules))!==JSON.stringify(afterPlan(d,b,sel,rules)))throw Error(JSON.stringify({text,sel}));
 count++;
 }
 }
 console.log('20000 cases',count,'plans')
},45000);

```

## ../../performance/other.test.ts

```ts
import {it,expect} from 'vitest';
import {qcFixCatalog} from '../repo/frontend/src/subtitle-qc/plan-fixes';
import {checkSubtitles} from '../repo/frontend/src/subtitle-qc/check-subtitles';
import {defaultQcRules} from '../repo/frontend/src/contracts/qc-rules';
import {testStyle,testScript} from '../repo/frontend/src/contracts/subtitles.test-fixtures';
import {AudioAuditionController} from '../repo/frontend/src/media/audio/audition-controller';
it('old read rejection after shrink while preparing',async()=>{
for(const rejectOld of [false,true]){
const calls=[];let done;
const reader=()=>({open:async()=>({channels:1,sampleRate:48000}),read:(a,b,limit)=>{calls.push([a,b,limit]);if(limit===2)return new Promise((res,rej)=>{done=()=>rejectOld?rej(new Error('bad suffix')):res([])});return Promise.resolve([])},dispose(){}});
const clock={state:'running',currentTime:0,resume:async()=>{},close:async()=>{},createGain:()=>({connect(){},disconnect(){},gain:{cancelScheduledValues(){},setValueAtTime(){}}})};
const c=new AudioAuditionController(reader,()=>{},()=>clock);
try{
 const ready=c.start({start:0,end:2000},true,{rate:.5});await Promise.resolve();c.updateEnd(1000);
 done();await ready;console.log(JSON.stringify({rejectOld,calls,phase:c.state.phase}));
 await c.start({start:0,end:1000},true,{rate:.5});expect(c.state.phase).toBe('playing')
}finally{c.dispose()}
}
});
it('hard spaces plus dense terms',()=>{
 const rules=structuredClone(defaultQcRules);rules.enabled.terminology=true;
 for(const n of [128,1024,2048,4096,8192]){
 for(const suffix of ['\\h','乙乙']){
 const text='甲'.repeat(n)+suffix.repeat(n/2);
 const d={schema_version:2 as const,source:'',script:testScript,styles:[testStyle('Dialogue')],cues:[{id:'new-1',style_id:'Dialogue',text,start_ms:0,end_ms:3000}]};
 const issues=checkSubtitles(d,{rules,terms:[{translation:'乙',non_recommended:['甲']}]});
 const ms=[];for(let i=0;i<7;i++){const t=performance.now(),c=qcFixCatalog(d,issues,rules);ms.push(performance.now()-t);expect(c.fixes.length).toBe(n)}
 console.log(n,suffix,ms.sort((a,b)=>a-b)[3])
 }
 }
});

```
