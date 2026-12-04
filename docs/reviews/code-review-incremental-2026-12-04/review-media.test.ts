import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';
import {Input,BlobSource} from 'mediabunny';
import {readVideoKeyframes} from './src/media/video-keyframes';
it('measures real WebM cluster payload retained despite metadataOnly',async()=>{
 const file=process.env.REVIEW_DIR+'/single-cluster.webm';
 execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s=1280x720:r=30:d=4','-an','-c:v','libvpx-vp9','-lossless','1','-deadline','realtime','-cpu-used','8','-g','120','-cluster_time_limit','30000','-cluster_size_limit','100000000',file]);
 const bytes=readFileSync(file);let largestRead=0,largestBuffer=0,retainedPayload=0,largestBacking=0;
 const read=BlobSource.prototype._read;
 const spy=vi.spyOn(BlobSource.prototype,'_read').mockImplementation(function(...args){
  largestRead=Math.max(largestRead,args[1]-args[0]);
  const result=read.apply(this,args);
  const inspect=(x:any)=>{if(x)largestBuffer=Math.max(largestBuffer,x.bytes.buffer.byteLength);return x;};
  return result instanceof Promise?result.then(inspect):inspect(result);
 });
 const primary=Input.prototype.getPrimaryVideoTrack;
 const trackSpy=vi.spyOn(Input.prototype,'getPrimaryVideoTrack').mockImplementation(async function(...args){
  const track=await primary.apply(this,args); const original=this.dispose.bind(this);
  this.dispose=()=>{
   const clusters=(track as any)?._backing.internalTrack.segment.lastReadCluster;
   if(clusters)for(const t of clusters.trackData.values())for(const b of t.blocks){retainedPayload+=b.data.byteLength;largestBacking=Math.max(largestBacking,b.data.buffer.byteLength);}
   original();
  };return track;
 });
 try{const times=await readVideoKeyframes(new Blob([bytes]));const result={fileBytes:bytes.length,keyframes:Array.from(times),largestRead,largestBuffer,retainedPayload,largestBacking};
 console.log(JSON.stringify(result));writeFileSync(process.env.REVIEW_DIR+'/media-payload.json',JSON.stringify(result,null,2));
 expect(times.length).toBe(1);expect(largestRead).toBeGreaterThan(1024*1024);expect(retainedPayload).toBeGreaterThan(1024*1024);
 }finally{spy.mockRestore();trackSpy.mockRestore();}
},30000);
