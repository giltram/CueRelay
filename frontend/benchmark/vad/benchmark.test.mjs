import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,clip,union,aggregate} from './evaluate.mjs';
import {parseSubtitles} from './subtitles.mjs';
import {cacheKey,validCache} from './cache.mjs';
import {replay,DEFAULT_PARAMETERS,candidates,selectTuningSample} from './search.mjs';
import {SpeechSegmenter} from '../../src/media/vad/segments.ts';
const r=(start,end)=>({start,end});
const ev=(a,b)=>evaluate(a,b,0,10000);
test('exact, slight shifts and 50/100/200ms usable thresholds',()=>{
 const a=ev([r(1000,2000)],[r(1000,2000)]);assert.equal(a.quality.usable50,1);
 const b=ev([r(1000,2000)],[r(1150,2150)]);assert.equal(b.quality.usable100,0);assert.equal(b.quality.usable200,1);assert.equal(b.quality.entry.signedMean,150);
});
test('touching and tiny accidental crossings do not create chains',()=>{
 assert.deepEqual(ev([r(0,1000)],[r(1000,2000)]).cases.map(c=>c.type),['miss','falsePositive']);
 assert.equal(ev([r(0,1000),r(1000,2000)],[r(0,1020),r(1020,2000)]).cases.filter(c=>c.type==='one').length,2);
});
test('merge split complex, nesting, short utterance and unique ownership',()=>{
 assert.equal(ev([r(0,800),r(1000,1800)],[r(0,1800)]).cases[0].type,'merge');
 assert.equal(ev([r(0,1800)],[r(0,800),r(1000,1800)]).cases[0].type,'split');
 const e=ev([r(0,2000),r(100,300)],[r(0,800),r(900,2000)]);assert.equal(e.cases[0].type,'complex');assert.equal(e.quality.scenes.overlap.reference,2);
 assert.equal(ev([r(50,100)],[r(50,100)]).quality.usable50,1);
 for(const field of ['refs','preds']){const ids=e.cases.flatMap(c=>c[field]);assert.equal(ids.length,new Set(ids).size);assert.equal(ids.length,2);}
});
test('union coverage never double-counts overlapping speakers',()=>{const e=ev([r(0,2000),r(500,1500)],[r(0,2000)]);assert.equal(e.quality.referenceMs,2000);assert.equal(e.quality.f1,1);assert.equal(union([r(0,1),r(1,2)]).length,1)});
test('empty prediction is zero, no reference is N/A',()=>{assert.equal(ev([r(0,1000)],[]).quality.f1,0);assert.equal(ev([],[r(0,1000)]).quality,null)});
test('window invariance and clipped boundaries never become perfect',()=>{
 const refs=[r(500,2000),r(3000,4000)],preds=[r(500,2000),r(3000,4000)];
 const a=evaluate(refs,preds,1000,5000),b=evaluate(refs,[r(0,400),...preds],1000,5000);
 assert.deepEqual(a.quality,b.quality);assert.equal(a.quality.usable200,1);assert.equal(a.quality.entry.n,1);assert.equal(a.quality.exit.n,2);
 assert.equal(clip([r(0,11000)],0,10000)[0].clippedEnd,true);
});
test('cache content/version/browser changes invalidate; truncated cache rejected',()=>{
 const key=cacheKey({media:'a',version:1,browser:'x'});assert.notEqual(key,cacheKey({media:'b',version:1,browser:'x'}));assert.notEqual(key,cacheKey({media:'a',version:2,browser:'x'}));
 assert(validCache({key,end:.032,frames:[[0,.5]]},key,.032));assert(!validCache({key,end:.032,frames:[]},key,.032));assert(!validCache({key:'other',end:.032,frames:[[0,.5]]},key,.032));
});
test('cache replay agrees with default production segmenter incl tail, pauses, hard cuts',()=>{
 const frames=Array.from({length:1000},(_,i)=>[i*512/16000,i<3||i>800?.1:.9]);const d=new SpeechSegmenter();for(const [t,p]of frames)d.push(p,t);
 assert.deepEqual(replay(frames,31.999,DEFAULT_PARAMETERS),d.finish(31.999).map(r=>({start:Math.round(r.start*100)*10,end:Math.round(r.end*100)*10})));assert(candidates().length<100);
});
test('ASS BOM format commas comments tags and empty; SRT supported',()=>{
 const a=parseSubtitles('\uFEFF[Events]\nFormat: Layer, Start, End, Style, Text\nDialogue: 0,0:00:01.00,0:00:02.00,s,{\\b1}a,b\nComment: 0,0:00:01.00,0:00:02.00,s,comment\nDialogue: 0,0:00:01.00,0:00:02.00,s,{\\b1}', '.ass',['s']);assert.equal(a.rows.length,1);assert.equal(a.excluded.length,2);assert(!JSON.stringify(a).includes('a,b'));
 assert.equal(parseSubtitles('\uFEFF1\n00:00:01,000 --> 00:00:02,000\nhi', '.srt',[]).rows.length,1);
});
test('report safely embeds hostile filenames as JSON data',async()=>{
 const {renderReport}=await import('./report.mjs');
 const html=renderReport({video:'</script><script>alert(1)</script>',subtitle:'<img onerror=alert(1)>'});
 assert(!html.includes('</script><script>alert'));
 assert(html.includes('\\u003c/script>'));
});

test('format dispatch accepts mixed-case SRT and ASS extensions',()=>{
 const text='1\n00:00:00,200 --> 00:00:01,900\nExample\n';
 for(const ext of ['.SRT','.sRt'])assert.deepEqual(parseSubtitles(text,ext,[]),parseSubtitles(text,'.srt',[]));
 const ass='[Events]\nFormat: Layer, Start, End, Style, Text\nDialogue: 0,0:00:01.00,0:00:02.00,s,hi';
 assert.deepEqual(parseSubtitles(ass,'.AsS',['s']),parseSubtitles(ass,'.ass',['s']));
});
test('tuning selection requires references inside the scoring window',()=>{
 const sample=(id,startMs,role='tune')=>({id,startMs,role,duration:3,parsed:{rows:[r(200,1900)]}});
 const invalid=sample('outside',2000),valid=sample('inside',1000);
 assert.equal(selectTuningSample([invalid,valid]),valid);
 assert.throws(()=>selectTuningSample([invalid,sample('validation',0,'validation')]),/outside.*2000.*3000/);
});
test('serialized aggregate preserves zero predictions and excludes unscored samples',()=>{
 const zero=ev([r(0,1000)],[]),unscored=ev([],[r(0,1000)]);
 const total=JSON.parse(JSON.stringify(aggregate([zero,unscored])));
 for(const k of ['precision','recall','f1','iou','usableRate'])assert.equal(total[k],0);
 assert.equal(total.referenceCount,1);
 assert.equal(aggregate([unscored]),null);
 const mixed=aggregate([zero,ev([r(0,1000)],[r(0,1000)])]);
 assert.equal(mixed.precision,1);assert.equal(mixed.recall,.5);
});


test('manifest IDs are nonempty unique strings before any media access',async()=>{
 const {validateSampleIds}=await import('./manifest.mjs');
 for(const id of [7,null,undefined,'','  ',{},true])assert.throws(()=>validateSampleIds([{id}]),/第 1 项.*非空字符串/);
 assert.throws(()=>validateSampleIds([{id:'same'},{id:'same'}]),/第 2 项.*重复 ID/);
 assert.throws(()=>validateSampleIds({}),/数组/);
 assert.doesNotThrow(()=>validateSampleIds([{id:'甲<&"</script>'},{id:'7'}]));
});
