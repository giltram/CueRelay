import { describe, expect, it } from 'vitest';
import rates from '../../../../shared/audio-audition-rates.json';
import { TempoStretcher } from './tempo-stretcher';
import { TEMPO_CONTEXT_SECONDS } from './audition-protocol';

const sr = 48000;
function tone(start: number, end: number, origin = 10) {
  const length = Math.round((end - start) * sr);
  const left = Float32Array.from({ length }, (_, i) => .25 * Math.sin(2 * Math.PI * 440 * (start - origin + i / sr)));
  return { timestamp: start, sampleRate: sr, channels: [left, Float32Array.from(left, x => -x)] };
}
describe('bounded, channel-synchronous tempo stretching', () => {
  for (const rate of rates) it(`preserves 440Hz and exact duration across windows at ${rate}`, () => {
    const processor = new TempoStretcher(sr, 2, rate, 10);
    const outputs: Float32Array[] = [];
    for (let start = 10; start < 17; start += 2) {
      const end = Math.min(17, start + 2);
      const chunks = processor.render([tone(Math.max(10, start - TEMPO_CONTEXT_SECONDS), Math.min(17, end + TEMPO_CONTEXT_SECONDS))], start, end, 17);
      expect(chunks[0].timestamp).toBeCloseTo(start, 4);
      expect(chunks[0].channels[1]).toEqual(Float32Array.from(chunks[0].channels[0], x => -x));
      outputs.push(chunks[0].channels[0]);
    }
    const data = new Float32Array(outputs.reduce((n, c) => n + c.length, 0));
    let offset = 0;
    outputs.forEach(c => { data.set(c, offset); offset += c.length; });
    expect(data.length).toBe(Math.round(7 / rate * sr));
    let crossings = 0, discontinuity = 0;
    for (let i = sr; i < data.length - sr; i++) {
      if (data[i - 1] <= 0 && data[i] > 0) crossings++;
      discontinuity = Math.max(discontinuity, Math.abs(data[i] - data[i - 1]));
    }
    expect(crossings / ((data.length - 2 * sr) / sr)).toBeCloseTo(440, 0);
    expect(discontinuity).toBeLessThan(.025);
  });
  it('never reads past selection, and very short selections still fill their stretched duration', () => {
    const processor = new TempoStretcher(sr, 2, .5, 10);
    const data = processor.render([{ timestamp: 10, sampleRate: sr, channels: [new Float32Array(48).fill(.125), new Float32Array(48).fill(-.125)] }], 10, 10.001)[0];
    expect(data.channels[0]).toHaveLength(96);
    expect([...data.channels[0]]).toEqual(new Array(96).fill(.125));
  });
});

it('retains a brief sound at the very end instead of repeating an earlier grain over it', () => {
  for (const duration of [3, 3.003]) {
    const length = Math.round(duration * sr), samples = new Float32Array(length);
    samples.fill(.125, length - 240);
    const processor = new TempoStretcher(sr, 1, .75, 0);
    const chunks = processor.render([{ timestamp: 0, sampleRate: sr, channels: [samples] }], 0, duration);
    const output = chunks[0].channels[0];
    expect(output.at(-1)).toBe(.125);
    if (duration === 3) expect([...output.slice(-240)]).toEqual(new Array(240).fill(.125));
  }
});

it('retains timestamp gaps and a silent track tail instead of repeating earlier sound', () => {
  const processor = new TempoStretcher(sr, 1, .75, 0);
  const chunks = processor.render([{ timestamp: 1, sampleRate: sr, channels: [new Float32Array(sr).fill(.125)] }], 0, 3);
  const output = chunks[0].channels[0];
  expect([...output.subarray(0, sr)]).toEqual(new Array(sr).fill(0));
  expect([...output.subarray(3 * sr)]).toEqual(new Array(sr).fill(0));
});
