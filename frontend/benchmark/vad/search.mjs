import {clip} from './evaluate.mjs';
import {SpeechSegmenter,DEFAULT_PARAMETERS} from '../../src/media/vad/segments.ts';
export {DEFAULT_PARAMETERS};
export function replay(frames,end,parameters=DEFAULT_PARAMETERS) {
  const d=new SpeechSegmenter(parameters);
  for(const [t,p] of frames)d.push(p,t);
  return d.finish(end).map(r=>({start:Math.max(0,Math.round(r.start*100)*10),end:Math.round(r.end*100)*10})).filter(r=>r.end>r.start);
}
// Bounded coordinate candidates, fixed before validation is evaluated. No full Cartesian product.
export function candidates() {
  const out=[{name:'default',parameters:{...DEFAULT_PARAMETERS}}];
  const add=(name,delta)=>out.push({name,parameters:{...DEFAULT_PARAMETERS,...delta}});
  for(const silence of [.1,.15,.2,.4,.5,.6])add('silence '+silence,{silence});
  for(const minimum of [.08,.12,.18,.32,.4])add('minimum '+minimum,{minimum});
  for(const maximum of [4,6,8,10,15])add('maximum '+maximum,{maximum});
  for(const [enter,exit] of [[.4,.25],[.6,.4],[.7,.5]])add('threshold '+enter,{enter,exit});
  for(const [pre,post] of [[0,0],[.04,.06],[.12,.18]])add('padding '+pre,{pre,post});
  // Predeclared small joint search focusing on pause/minimum tradeoff.
  for(const silence of [.1,.2,.4])for(const minimum of [.08,.18,.4])for(const maximum of [4,8])
    add(`joint ${silence}/${minimum}/${maximum}`,{silence,minimum,maximum});
  return out;
}
export const rank=(a,b)=>b.quality.usableRate-a.quality.usableRate ||
  (a.quality.counts.split.refRate+a.quality.counts.complex.refRate)-(b.quality.counts.split.refRate+b.quality.counts.complex.refRate) ||
  b.quality.f1-a.quality.f1 || a.order-b.order;

export function selectTuningSample(samples) {
  const tuning=samples.filter(s=>s.role==='tune');
  const sample=tuning.find(s=>clip(s.parsed.rows,s.startMs,s.duration*1000).length);
  if(!sample)throw Error('没有评分窗口内含有效参考的调参样本: '+tuning.map(s=>`${s.id} [${s.startMs}, ${s.duration*1000})ms`).join(', '));
  return sample;
}
