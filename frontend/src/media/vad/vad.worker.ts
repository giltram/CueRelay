import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import mjsUrl from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';
import { LocalAudioSource } from '../audio/local-audio';
import { mixChunk, resampleWindow } from './resample';
import { SpeechSegmenter } from './segments';
import type { VadResponse } from './protocol';

const send = (message: VadResponse) => postMessage(message);
onmessage = async ({ data }: MessageEvent<{ file: File; duration: number }>) => {
  let source: LocalAudioSource | undefined, session: ort.InferenceSession | undefined;
  try {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = {
      wasm: new URL(wasmUrl, location.href).href,
      mjs: new URL(mjsUrl, location.href).href,
    };
    session = await ort.InferenceSession.create(`${import.meta.env.BASE_URL}vad/silero-v6.2.onnx`, {
      executionProviders: ['wasm'],
    });
    source = await LocalAudioSource.open(data.file);
    const rate = source.metadata.sampleRate;
    const end = data.duration;
    if (!Number.isFinite(end) || end <= 0) throw new Error('duration');
    const segmenter = new SpeechSegmenter();
    let state: ort.Tensor = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128]);
    const context = new Float32Array(64),
      frame = new Float32Array(512);
    let filled = 0,
      clock = 0;
    const infer = async () => {
      const input = new Float32Array(576);
      input.set(context);
      input.set(frame, 64);
      const result = await session!.run({
        input: new ort.Tensor('float32', input, [1, 576]),
        state,
        sr: new ort.Tensor('int64', BigInt64Array.of(16000n), []),
      });
      state = result.stateN;
      context.set(frame.subarray(448));
      segmenter.push(Number(result.output.data[0]), clock / 16000);
      clock += 512;
    };
    // At most 2s / 4MiB decoded multichannel PCM plus FIR guards; never full-file PCM.
    const step = Math.max(
      512,
      Math.floor((Math.min(2, (3 * 1024 ** 2) / (rate * source.metadata.channels * 4)) * 16000) / 512) * 512,
    );
    const total = Math.ceil(end * 16000);
    for (let first = 0; first < total; first += step) {
      const count = Math.min(step, total - first);
      const start = Math.max(0, first / 16000 - 0.003),
        stop = Math.min(end, (first + count) / 16000 + 0.003);
      const mono = new Float32Array(Math.ceil((stop - start) * rate) + 1);
      await source.readRange(start, stop, (chunk) => mixChunk(mono, start, rate, chunk));
      const samples = resampleWindow(mono, start, rate, first, count);
      for (const value of samples) {
        frame[filled++] = value;
        if (filled === 512) {
          await infer();
          filled = 0;
        }
      }
      send({ type: 'progress', progress: (first + count) / total });
    }
    if (filled) {
      frame.fill(0, filled);
      await infer();
    }
    send({ type: 'done', ranges: segmenter.finish(end) });
  } catch (error) {
    send({
      type: 'error',
      reason: error instanceof Error && error.message === 'range-limit' ? 'limit' : 'failed',
    });
  } finally {
    source?.dispose();
    await session?.release();
  }
};
