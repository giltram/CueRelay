import { readVideoKeyframes } from './video-keyframes';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<File>) => void) | null;
  postMessage: (message: Float64Array | null, transfer: Transferable[]) => void;
};
scope.onmessage = async event => {
  try {
    const times = await readVideoKeyframes(event.data);
    scope.postMessage(times, [times.buffer as ArrayBuffer]);
  } catch { scope.postMessage(null, []); }
};
