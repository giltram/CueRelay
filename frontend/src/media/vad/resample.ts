import type { PcmChunk } from '../audio/local-audio';

/** One bounded source window with FIR guard samples. Downmix by channel mean.
 * Absolute 16k grid and symmetric low-pass filter preserve PTS and chunk boundaries. */
export function mixChunk(target: Float32Array, origin: number, rate: number, chunk: PcmChunk) {
  if (chunk.sampleRate !== rate) throw new Error('sample-rate-change');
  const offset = Math.round((chunk.timestamp - origin) * rate);
  for (let i = 0; i < chunk.channels[0].length; i++) {
    const index = offset + i;
    if (index < 0 || index >= target.length) continue;
    let sum = 0;
    for (const channel of chunk.channels) sum += channel[i];
    target[index] = sum / chunk.channels.length;
  }
}
export function resampleWindow(
  source: Float32Array,
  origin: number,
  rate: number,
  first: number,
  count: number,
) {
  const output = new Float32Array(count);
  const cutoff = 0.47 * Math.min(1, 16000 / rate);
  const radius = Math.ceil(16 * Math.max(1, rate / 16000));
  for (let i = 0; i < count; i++) {
    const position = ((first + i) / 16000 - origin) * rate;
    const center = Math.floor(position);
    let sum = 0,
      weights = 0;
    for (let j = center - radius + 1; j <= center + radius; j++) {
      const delta = j - position;
      const x = 2 * cutoff * delta;
      const weight =
        2 *
        cutoff *
        (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) *
        (0.5 + 0.5 * Math.cos((Math.PI * delta) / radius));
      if (j >= 0 && j < source.length) sum += source[j] * weight;
      weights += weight;
    }
    output[i] = weights ? sum / weights : 0;
  }
  return output;
}
