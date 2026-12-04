import { Input, BlobSource } from 'mediabunny';
import {readVideoKeyframes} from '../src/media/video-keyframes';
export async function measure(file:File){
 let largestRead=0,largestBuffer=0,retainedPayload=0,largestBacking=0;
 const read=BlobSource.prototype._read,primary=Input.prototype.getPrimaryVideoTrack;
 BlobSource.prototype._read=function(...args){largestRead=Math.max(largestRead,args[1]-args[0]);const r=read.apply(this,args);const inspect=(x:any)=>{if(x)largestBuffer=Math.max(largestBuffer,x.bytes.buffer.byteLength);return x;};return r instanceof Promise?r.then(inspect):inspect(r);};
 Input.prototype.getPrimaryVideoTrack=async function(...args){const track=await primary.apply(this,args);const dispose=this.dispose.bind(this);this.dispose=()=>{const cluster=(track as any)?._backing.internalTrack.segment.lastReadCluster;if(cluster)for(const t of cluster.trackData.values())for(const b of t.blocks){retainedPayload+=b.data.byteLength;largestBacking=Math.max(largestBacking,b.data.buffer.byteLength);}dispose();};return track;};
 try {const times=await readVideoKeyframes(file);return {fileBytes:file.size,keyframes:Array.from(times),largestRead,largestBuffer,retainedPayload,largestBacking};}
 finally{BlobSource.prototype._read=read;Input.prototype.getPrimaryVideoTrack=primary;}
}
