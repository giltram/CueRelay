import { useEffect, useRef, useState } from 'react';
import { diagnostics } from '../diagnostics';
import { EMPTY_KEYFRAMES } from './keyframe-index';

/** One disposable index task per current File; no old File can publish into a
 * replacement session. Disabling/hiding cancels unfinished work; ready data is reused. */
export function useVideoKeyframes(file: File | null, enabled: boolean): Float64Array {
  const [ready, setReady] = useState<{ file: File; times: Float64Array } | null>(null);
  const cache = useRef(ready);
  useEffect(() => {
    if (cache.current?.file !== file) { cache.current = null; setReady(null); }
    if (!file || !enabled || cache.current?.file === file) return;
    const scope = diagnostics.scope(), context = diagnostics.contextSnapshot();
    let active = true;
    let worker: Worker;
    try { worker = new Worker(new URL('./keyframes.worker.ts', import.meta.url), { type: 'module' }); }
    catch { diagnostics.record('media', 'keyframe_index', 'error', {}, scope, context); return; }
    const finish = (times: Float64Array) => {
      if (active) { cache.current = { file, times }; setReady(cache.current); }
      worker.terminate();
    };
    const failed = () => {
      if (!active) return;
      diagnostics.record('media', 'keyframe_index', 'error', {}, scope, context);
      finish(EMPTY_KEYFRAMES);
    };
    worker.onmessage = (event: MessageEvent<Float64Array | null>) => event.data === null ? failed() : finish(event.data);
    worker.onerror = worker.onmessageerror = failed;
    worker.postMessage(file);
    return () => { active = false; worker.onmessage = worker.onerror = worker.onmessageerror = null; worker.terminate(); };
  }, [file, enabled]);
  return enabled && ready?.file === file ? ready.times : EMPTY_KEYFRAMES;
}
