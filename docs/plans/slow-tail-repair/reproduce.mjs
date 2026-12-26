import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
try {
 const page=await browser.newPage(); await page.goto(process.env.AUDIO_AUDITION_URL+'/experiments/audio-audition.html');
 const results=await page.evaluate(async()=>{
 const {AudioAuditionController}=await import('/src/media/audio/audition-controller.ts');
 const {TempoStretcher}=await import('/src/media/audio/tempo-stretcher.ts');
 const sr=48000, rows=[];
 async function run(mode,rate,updates,firstEnd=2000) {
 const ctx=new OfflineAudioContext(1,Math.ceil(sr*(firstEnd/1000/rate+.2)),sr),nodes=[],opens=[],reads=[],phases=[],live=[];
 const clock={get currentTime(){return ctx.currentTime},sampleRate:sr,destination:ctx.destination,createBuffer:ctx.createBuffer.bind(ctx),createBufferSource:()=>{const n=ctx.createBufferSource();nodes.push(n);return n},createGain:ctx.createGain.bind(ctx),state:'running',resume:async()=>{},close:async()=>{}};
 let release; const factory=()=>{let processor,origin=0;const id=opens.length;
 return {async open(t){opens.push(t?.start??0);origin=t?.start??0;if(mode==='pending-open'&&id===1)await new Promise(r=>release=r);processor=t?new TempoStretcher(sr,1,rate,origin):null;return {channels:1,sampleRate:sr}},async read(a,b,limit=b){reads.push([id,a,b,limit]);if(mode==='pending-read'&&id===1)await new Promise(r=>release=r);const first=processor?Math.max(origin,a-.08):a,last=processor?Math.min(limit,b+.08):b,chunks=[{timestamp:first,sampleRate:sr,channels:[new Float32Array(Math.round((last-first)*sr)).fill(.5)]}];return processor?processor.render(chunks,a,b,limit):chunks},dispose(){}}};
 const c=new AudioAuditionController(factory,s=>phases.push(s.phase),()=>clock),settle=async()=>{for(let i=0;i<24;i++)await Promise.resolve()};
 try {await c.start({start:0,end:firstEnd},true,{rate});const pauses=updates.map(([t])=>ctx.suspend(t)),rendering=ctx.startRendering(),times=[];
 for(let i=0;i<updates.length;i++){await pauses[i];const position=c.getPosition();c.updateEnd(updates[i][1]);await settle();if(i===updates.length-1){release?.();await settle()};times.push([ctx.currentTime,position,c.getPosition(),c.state.phase]);live.push(nodes.filter(n=>n.buffer).length);await ctx.resume()}
 const pcm=(await rendering).getChannelData(0),deadline=Math.round(sr*(.05+updates.at(-1)[1]/1000/rate));let min=1,max=0,jump=0,gap=0,peakGap=0,worst=-1;
 for(let i=Math.round(sr*.05)+1;i<deadline-2;i++){min=Math.min(min,pcm[i]);max=Math.max(max,pcm[i]);const delta=Math.abs(pcm[i]-pcm[i-1]);if(delta>jump){jump=delta;worst=i};gap=pcm[i]===0?gap+1:0;peakGap=Math.max(gap,peakGap)}
 c.dispose();return {mode,rate,updates,times,opens,reads,live,min,max,jump,peakGap,worst,around:Array.from(pcm.slice(worst-2,worst+4)),released:nodes.every(n=>n.buffer===null)};
 }finally{c.dispose()}}
 for(const [rate,t] of [[.5,1.72],[.6,1.44],[.7,1.23],[.75,1.16],[.8,1.08],[.9,.96],[1,.88]])for(const mode of ['single','pending-open','pending-read','resolved','rapid'])rows.push(await run(mode,rate,mode==='single'?[[t,990]]:[[t,1000],[t+(mode==='rapid'?.008:.024),990]]));
 rows.push(await run('boundary',.5,[[3.997,2150]],4000));rows.push(await run('boundary-control',.5,[[3.997,2180]],4000));
 rows.push(await run('stack',.5,Array.from({length:6},(_,i)=>[1.688+i*.008,1000-i*10])));
 rows.push(await run('stack16',.5,Array.from({length:5},(_,i)=>[1.688+i*.016,1000-i*10])));
 for(const rate of [.5,.6,.7,.75,.8,.9])for(const end of [10,20,80])for(const t of [0,.002])rows.push(await run('before-start',rate,[[t,end]]));
 const preparation=[];
 for(const rejectOld of [false,true]){let complete;const calls=[];const clock={state:'running',currentTime:0,resume:async()=>{},close:async()=>{},createGain:()=>({connect(){},disconnect(){},gain:{cancelScheduledValues(){},setValueAtTime(){}}})};
 const c=new AudioAuditionController(()=>({open:async()=>({channels:1,sampleRate:sr}),read:(a,b,limit)=>{calls.push([a,b,limit]);return limit===2?new Promise((res,rej)=>complete=()=>rejectOld?rej(Error('discarded suffix')):res([])):Promise.resolve([])},dispose(){}}),()=>{},()=>clock);
 const ready=c.start({start:0,end:2000},true,{rate:.5});await Promise.resolve();c.updateEnd(1000);complete();await ready;preparation.push({rejectOld,calls,phase:c.state.phase});c.dispose()}
 return {rows,preparation};});
 writeFileSync(process.env.REPAIR_OUTPUT,JSON.stringify(results,null,2));console.log(JSON.stringify({cases:results.rows.length,pending:results.rows.filter(r=>r.mode==='pending-open').map(r=>[r.rate,r.peakGap]),stack:results.rows.filter(r=>r.mode==='stack'),preparation:results.preparation}));
} finally {await browser.close()}
