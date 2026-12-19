import { inferSpeech } from '../../src/media/vad/inference';
onmessage = async ({ data }: MessageEvent<{file: File; duration: number}>) => {
  try {
    const frames: [number, number][] = [];
    const result = await inferSpeech(data.file, data.duration, undefined, (time, probability) => frames.push([time, probability]));
    postMessage({ ...result, frames, end: data.duration });
  } catch (error) { postMessage({ error: String(error) }); }
};
