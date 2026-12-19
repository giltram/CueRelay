import { useEffect, useRef, useState } from 'react';
import type { VadResponse } from './protocol';
import type { SpeechRange } from './segments';

type State = {
  phase: 'idle' | 'running' | 'ready' | 'error';
  progress: number;
  ranges: SpeechRange[];
  reason?: 'limit' | 'failed';
};
const idle: State = { phase: 'idle', progress: 0, ranges: [] };
/** Each explicit run owns a fresh worker. Termination cancels decoding and inference. */
export function useVad(file: File | null, duration: number, active: boolean, epoch: number) {
  const worker = useRef<Worker | null>(null);
  const [state, setState] = useState(idle);
  const scope = useRef({ file, active, epoch });
  scope.current = { file, active, epoch };
  const owner = useRef<typeof scope.current | null>(null);
  const valid = () =>
    owner.current?.file === scope.current.file &&
    owner.current?.epoch === scope.current.epoch &&
    scope.current.active;
  const cancel = () => {
    worker.current?.terminate();
    worker.current = null;
    setState(idle);
  };
  useEffect(() => {
    cancel();
    const hide = () => {
      if (document.hidden) cancel();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', cancel);
    return () => {
      worker.current?.terminate();
      worker.current = null;
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', cancel);
    };
  }, [file, active, epoch]);
  const start = () => {
    if (!active || !file || duration <= 0) return;
    cancel();
    owner.current = scope.current;
    setState({ phase: 'running', progress: 0, ranges: [] });
    try {
      const next = new Worker(new URL('./vad.worker.ts', import.meta.url), { type: 'module' });
      worker.current = next;
      const fail = (reason: 'limit' | 'failed' = 'failed') => {
        if (worker.current !== next || !valid()) return;
        next.terminate();
        worker.current = null;
        setState({ phase: 'error', progress: 0, ranges: [], reason });
      };
      next.onerror = () => fail();
      next.onmessageerror = () => fail();
      next.onmessage = ({ data }: MessageEvent<VadResponse>) => {
        if (worker.current !== next || !valid()) return;
        if (data.type === 'progress') setState({ phase: 'running', progress: data.progress, ranges: [] });
        else if (data.type === 'error') fail(data.reason);
        else {
          next.terminate();
          worker.current = null;
          setState({ phase: 'ready', progress: 1, ranges: data.ranges });
        }
      };
      next.postMessage({ file, duration: duration / 1000 });
    } catch {
      worker.current?.terminate();
      worker.current = null;
      setState({ phase: 'error', progress: 0, ranges: [] });
    }
  };
  return { ...(valid() ? state : idle), start, cancel };
}
