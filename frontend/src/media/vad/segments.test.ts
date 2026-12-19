import { expect, it } from 'vitest';
import { SpeechSegmenter } from './segments';
import { mixChunk, resampleWindow } from './resample';
it('drops noise, bridges short pauses and keeps tail on original timestamps', () => {
  const d = new SpeechSegmenter();
  for (let i = 0; i < 160; i++) d.push(i < 3 || (i >= 64 && i < 78) || i >= 81 ? 0.9 : 0, i * 0.032);
  const ranges = d.finish(5.1);
  expect(ranges).toHaveLength(1);
  expect(ranges[0].start).toBeCloseTo(64 * 0.032 - 0.08);
  expect(ranges[0].end).toBe(5.1);
});
it('splits long speech without overlap', () => {
  const d = new SpeechSegmenter();
  for (let i = 0; i < 800; i++) d.push(0.9, i * 0.032);
  const ranges = d.finish(25.6);
  expect(ranges).toHaveLength(3);
  expect(ranges[0].end).toBeLessThanOrEqual(ranges[1].start);
});
it('silence produces no ranges', () => {
  const d = new SpeechSegmenter();
  for (let i = 0; i < 100; i++) d.push(0, i * 0.032);
  expect(d.finish(3.2)).toEqual([]);
});
it('downmixes channels, preserves gaps and PTS, filters aliased frequencies', () => {
  const rate = 48000,
    buffer = new Float32Array(rate);
  const tone = (f: number) =>
    Float32Array.from({ length: rate / 2 }, (_, i) => Math.sin((2 * Math.PI * f * i) / rate));
  mixChunk(buffer, 2, rate, { timestamp: 2.25, sampleRate: rate, channels: [tone(1000), tone(1000)] });
  const output = resampleWindow(buffer, 2, rate, 32000, 16000);
  expect(output.slice(0, 3900).every((v) => v === 0)).toBe(true);
  const rms = (v: Float32Array) => Math.sqrt(v.reduce((a, b) => a + b * b, 0) / v.length);
  expect(rms(output.slice(5000, 10000))).toBeGreaterThan(0.65);
  buffer.fill(0);
  mixChunk(buffer, 2, rate, { timestamp: 2.25, sampleRate: rate, channels: [tone(12000)] });
  expect(rms(resampleWindow(buffer, 2, rate, 37000, 5000))).toBeLessThan(0.01);
});
it('uses the same absolute resampling grid across windows', () => {
  const rate = 44100,
    samples = Float32Array.from({ length: rate * 2 }, (_, i) => Math.sin(i * 0.12));
  const whole = resampleWindow(samples, 0, rate, 0, 32000),
    split = resampleWindow(samples.slice(22050), 0.5, rate, 16000, 16000);
  for (let i = 0; i < split.length; i++) expect(Math.abs(split[i] - whole[16000 + i])).toBeLessThan(1e-6);
});
