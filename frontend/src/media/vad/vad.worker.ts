import { inferSpeech } from './inference';
import type { VadResponse } from './protocol';
const send = (message: VadResponse) => postMessage(message);
onmessage = async ({ data }: MessageEvent<{ file: File; duration: number }>) => {
  try {
    const { ranges } = await inferSpeech(data.file, data.duration,
      progress => send({ type: 'progress', progress }));
    send({ type: 'done', ranges });
  } catch (error) {
    send({ type: 'error', reason: error instanceof Error && error.message === 'range-limit' ? 'limit' : 'failed' });
  }
};
