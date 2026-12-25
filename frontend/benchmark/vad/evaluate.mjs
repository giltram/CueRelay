// All times in milliseconds, half-open intervals on the original container clock.
export function union(rows) {
  const out=[];
  for (const r of [...rows].sort((a,b)=>a.start-b.start || a.end-b.end)) {
    const last=out.at(-1);
    if (last && last.end>=r.start) last.end=Math.max(last.end,r.end);
    else out.push({start:r.start,end:r.end});
  }
  return out;
}
const length=rows=>union(rows).reduce((n,r)=>n+r.end-r.start,0);
export function clip(rows,start,end) {
  return rows.filter(r=>r.end>start && r.start<end).map(r=>({...r,
    clippedStart:!!r.clippedStart || r.start<start, clippedEnd:!!r.clippedEnd || r.end>end,
    start:Math.max(start,r.start),end:Math.min(end,r.end)})).filter(r=>r.end>r.start);
}
const overlap=(a,b)=>Math.max(0,Math.min(a.end,b.end)-Math.max(a.start,b.start));
export function stats(values) {
  const abs=values.map(Math.abs).sort((a,b)=>a-b),n=abs.length;
  const q=p=>n?abs[Math.ceil(p*n)-1]:null;
  return {n,signedMean:n?values.reduce((a,b)=>a+b,0)/n:null,mae:n?abs.reduce((a,b)=>a+b,0)/n:null,median:q(.5),p90:q(.9),p95:q(.95),values};
}
export function evaluate(reference,predictions,start,end,scored=true) {
  const refs=clip(reference,start,end),preds=clip(predictions,start,end);
  if (!scored || !refs.length) return {scored:false,reference:refs,predictions:preds,quality:null,cases:[]};
  const ru=union(refs),pu=union(preds),r=length(ru),p=length(pu);
  let intersection=0;
  for(const a of ru) for(const b of pu) intersection+=overlap(a,b);
  // A substantial overlap must cover >=20% of the shorter interval and >=min(100ms, half shorter).
  // Small accidental boundary intersections cannot connect otherwise independent groups.
  const edges=Array.from({length:refs.length+preds.length},()=>[]);
  refs.forEach((a,i)=>preds.forEach((b,j)=>{
    const shorter=Math.min(a.end-a.start,b.end-b.start),o=overlap(a,b);
    if(o>0 && o>=Math.min(100,shorter*.5) && o/shorter>=.2) {
      edges[i].push(refs.length+j);edges[refs.length+j].push(i);
    }
  }));
  const visited=new Set(),cases=[];
  for(let i=0;i<edges.length;i++) {
    if(visited.has(i))continue;
    const stack=[i],rs=[],ps=[];visited.add(i);
    while(stack.length){const n=stack.pop();(n<refs.length?rs:ps).push(n<refs.length?n:n-refs.length);
      for(const k of edges[n])if(!visited.has(k)){visited.add(k);stack.push(k);}}
    const type=!rs.length?'falsePositive':!ps.length?'miss':rs.length===1&&ps.length===1?'one':ps.length===1?'merge':rs.length===1?'split':'complex';
    const overlapping=rs.some(x=>refs.some((b,y)=>y!==x&&overlap(refs[x],b)>0));
    const c={type,refs:rs,preds:ps,overlapping,start:Math.min(...rs.map(x=>refs[x].start),...ps.map(x=>preds[x].start))};
    if(type==='one') {
      const a=refs[rs[0]],b=preds[ps[0]];
      c.entry=a.clippedStart||b.clippedStart?null:b.start-a.start;
      c.exit=a.clippedEnd||b.clippedEnd?null:b.end-a.end;
    }
    cases.push(c);
  }
  const one=cases.filter(c=>c.type==='one');
  const usable=t=>one.filter(c=>c.entry!==null&&c.exit!==null&&Math.abs(c.entry)<=t&&Math.abs(c.exit)<=t).length;
  const counts=Object.fromEntries(['one','miss','falsePositive','merge','split','complex'].map(type=>{
    const cs=cases.filter(c=>c.type===type),rc=cs.reduce((n,c)=>n+c.refs.length,0),pc=cs.reduce((n,c)=>n+c.preds.length,0);
    return [type,{groups:cs.length,refs:rc,preds:pc,refRate:rc/refs.length,predRate:preds.length?pc/preds.length:0}];
  }));
  const scenes=Object.fromEntries([false,true].map(flag=>{
    const ids=refs.map((a,i)=>refs.some((b,j)=>i!==j&&overlap(a,b)>0)===flag?i:-1).filter(i=>i>=0);
    const good=one.filter(c=>ids.includes(c.refs[0])&&c.entry!==null&&c.exit!==null&&Math.abs(c.entry)<=200&&Math.abs(c.exit)<=200).length;
    return [flag?'overlap':'single',{reference:ids.length,usable:good,rate:ids.length?good/ids.length:null}];
  }));
  return {scored:true,reference:refs,predictions:preds,cases,quality:{referenceCount:refs.length,predictionCount:preds.length,
    referenceMs:r,predictedMs:p,intersectionMs:intersection,precision:p?intersection/p:0,recall:r?intersection/r:0,
    f1:r+p?2*intersection/(r+p):0,iou:r+p-intersection?intersection/(r+p-intersection):0,coverage:r/(end-start),
    continuousBaseline:{precision:r/(end-start),recall:1,f1:2*r/(end-start+r),iou:r/(end-start)},
    usable50:usable(50),usable100:usable(100),usable200:usable(200),usableRate:usable(200)/refs.length,
    entry:stats(one.filter(c=>c.entry!==null).map(c=>c.entry)),exit:stats(one.filter(c=>c.exit!==null).map(c=>c.exit)),counts,scenes}};
}

/** Duration-weighted totals across scored samples; absent references remain N/A. */
export function aggregate(evaluations) {
  const qs=evaluations.filter(e=>e.scored).map(e=>e.quality);
  const sum=k=>qs.reduce((n,q)=>n+q[k],0),r=sum('referenceMs'),p=sum('predictedMs'),i=sum('intersectionMs');
  if(!qs.length)return null;
  return {referenceCount:sum('referenceCount'),usable200:sum('usable200'),usableRate:sum('usable200')/sum('referenceCount'),precision:p?i/p:0,recall:i/r,f1:2*i/(p+r),iou:i/(p+r-i)};
}
