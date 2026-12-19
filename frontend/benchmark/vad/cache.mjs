import {createHash} from 'node:crypto';
export const cacheKey=descriptor=>createHash('sha256').update(JSON.stringify(descriptor)).digest('hex');
export function validCache(cache,key,end) {
  return cache?.key===key && cache.end===end && cache.frames?.length===Math.ceil(Math.ceil(end*16000)/512)
    && cache.frames.every(([t,p],i)=>t===i*512/16000&&Number.isFinite(p)&&p>=0&&p<=1);
}
