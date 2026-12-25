import { expect, it } from 'vitest';
import type { AssDocument, Cue } from '../contracts/subtitles';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import { defaultPostProcessing as defaults, postProcessTimes, type PostProcessingOptions, type PostProcessingContext } from './timeline-post-processing';
import { MAX_TIME_MS } from './timing';
const cue = (id: string, start: number, end: number, style = 'Default'): Cue => ({ id, start_ms: start, end_ms: end, style_id: style, text: id, ass_fields: { Layer: '2', Name: 'speaker', MarginL: '0010', MarginR: '0020', MarginV: '0030' } });
const doc = (cues: Cue[]): AssDocument => ({ schema_version: 2, source: 'template', script: testScript, styles: [testStyle('Default'), testStyle('Other')], cues });
const run = (cues: Cue[], options: Partial<PostProcessingOptions> = {}, targets: 'all' | Set<string> = 'all', context: PostProcessingContext = {}) => postProcessTimes(doc(cues), targets, { ...defaults, ...options }, context);
const times = (result: ReturnType<typeof run>) => result.document.cues.map(c => [c.start_ms, c.end_ms]);
it('closes only preceding ends across interleaved styles, preserves event order and metadata', () => {
  const cues = [cue('b', 1090, 2000), cue('other', 500, 1500, 'Other'), cue('a', 0, 1000)];
  const result = run(cues);
  expect(times(result)).toEqual([[1090, 2000], [500, 1500], [0, 1090]]);
  expect(result.changes[0]).toMatchObject({ row: 1, before: cues[2], reasons: ['gaps'] });
  expect(result.document.cues[2].ass_fields).toBe(cues[2].ass_fields);
  expect(result.document.cues[0]).toBe(cues[0]);
});
it.each([0, 100, 110])('does not close gap at equality or outside threshold: %s', gap => {
  expect(run([cue('a', 0, 1000), cue('b', 1000 + gap, 2000)]).changes).toHaveLength(0);
});
it('never crosses unselected same-style boundaries or falls back from empty selection', () => {
  const cues = [cue('a', 0, 1000), cue('b', 1040, 2000), cue('c', 2040, 3000)];
  expect(run(cues, {}, new Set(['a', 'c'])).changes).toHaveLength(0);
  expect(run(cues, { extend: true }, new Set()).changes).toHaveLength(0);
});
it('repairs an isolated crossing at inclusive overlap limit, respecting QC duration', () => {
  const cues = [cue('a', 0, 1000), cue('b', 950, 2000)];
  expect(times(run(cues, { overlap: true }))).toEqual([[0, 950], [950, 2000]]);
  expect(run(cues, { overlap: true, overlapMs: 40 }).changes).toHaveLength(0);
  expect(run(cues, { overlap: true }, 'all', { minimumDurationMs: 960 }).changes).toHaveLength(0);
});
it.each([
  [cue('a', 0, 2000), cue('b', 1000, 1500)],
  [cue('a', 0, 1000), cue('b', 0, 1500)],
  [cue('a', 0, 2000), cue('b', 1000, 2100), cue('c', 1500, 3000)],
  [cue('a', 1000, 1000)],
].map(cues => ({ cues })))('freezes complex overlaps and zero durations', ({ cues }) => {
  expect(run(cues, { overlap: true, extend: true, snap: true }, 'all', { keyframes: new Float64Array([0, 1020, 2020]) }).changes).toHaveLength(0);
});
it('allocates insufficient space proportionally on grid, respects fixed neighbors and bounds', () => {
  const cues = [cue('a', 0, 1000), cue('b', 1150, 2000)];
  expect(times(run(cues, { extend: true }, 'all', { durationMs: 2000 }))).toEqual([[0, 1100], [1100, 2000]]);
  expect(times(run(cues, { extend: true }, new Set(['a']), { durationMs: 2000 }))).toEqual([[0, 1150], [1150, 2000]]);
  expect(times(run([cue('x', MAX_TIME_MS - 1000, MAX_TIME_MS)], { extend: true }))[0][1]).toBe(MAX_TIME_MS);
});
it('runs extension before closing remaining short gaps', () => {
  const result = run([cue('a', 1000, 2000), cue('b', 2380, 4000)], { extend: true });
  expect(times(result)).toEqual([[900, 2280], [2280, 4200]]);
  expect(result.changes[0].reasons).toEqual(['extend', 'gaps']);
  expect(result.stats.gaps.gaps).toBe(1);
});
it.each([
  ['startEarlierMs', 1000, 2000, 940, [940, 2000]],
  ['startLaterMs', 1000, 2000, 1060, [1060, 2000]],
  ['endEarlierMs', 1000, 2000, 1940, [1000, 1940]],
  ['endLaterMs', 1000, 2000, 2060, [1000, 2060]],
] as const)('honors independent direction %s, with other directions disabled', (key, start, end, frame, expected) => {
  const options = { gaps: false, snap: true, startEarlierMs: 0, startLaterMs: 0, endEarlierMs: 0, endLaterMs: 0, [key]: 60 };
  expect(times(run([cue('a', start, end)], options, 'all', { keyframes: new Float64Array([frame]) }))).toEqual([expected]);
});
it('moves shared boundaries together within the intersection of asymmetric ranges', () => {
  const cues = [cue('a', 0, 1000), cue('b', 1000, 2000)];
  const context = { keyframes: new Float64Array([1060]) };
  expect(times(run(cues, { snap: true, endLaterMs: 120, startLaterMs: 60 }, 'all', context))).toEqual([[0, 1060], [1060, 2000]]);
  expect(run(cues, { snap: true, startLaterMs: 50 }, 'all', context).changes).toHaveLength(0);
  expect(run(cues, { snap: true }, new Set(['a']), context).changes).toHaveLength(0);
});
it('keeps newly closed boundaries joined and chooses earlier equidistant frame with rounding', () => {
  const result = run([cue('a', 0, 1000), cue('b', 1080, 2000)], { snap: true }, 'all', { keyframes: new Float64Array([1045, 1115]) });
  expect(times(result)).toEqual([[0, 1050], [1050, 2000]]);
});
it('rejects unsafe snapping duration and overlap and validates input parameters', () => {
  expect(run([cue('a', 0, 510), cue('b', 600, 1500)], { gaps: false, snap: true }, 'all', { keyframes: new Float64Array([450, 650]) }).stats.snap.skipped).toBeGreaterThan(0);
  for (const gapMs of [-10, 1, Infinity, NaN]) expect(() => run([], { gapMs })).toThrow();
});
it('does not mutate snapshots, does not accumulate previews, scales to 5000 cues', () => {
  const source = doc(Array.from({ length: 5000 }, (_, i) => cue(String(i), i * 1100, i * 1100 + 1010)));
  const original = JSON.stringify(source);
  const a = postProcessTimes(source, 'all', defaults), b = postProcessTimes(source, 'all', defaults);
  expect(a.changes).toHaveLength(4999); expect(b.document).toEqual(a.document); expect(JSON.stringify(source)).toBe(original);
});
it('preserves safety across deterministic mixed overlap/selection combinations', () => {
  let seed = 17;
  const random = (max: number) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % max; };
  for (let trial = 0; trial < 150; trial++) {
    const cues = Array.from({ length: 30 }, (_, i) => { const start = random(300) * 10; return cue(String(i), start, start + random(110) * 10, random(2) ? 'Default' : 'Other'); });
    const selected = new Set(cues.filter(() => random(2)).map(c => c.id));
    const result = run(cues, { overlap: true, extend: true, snap: true }, selected, { keyframes: new Float64Array(Array.from({ length: 100 }, (_, i) => i * 50 + 3)) });
    result.document.cues.forEach((after, i) => {
      const before = cues[i];
      expect(after.start_ms).toBeLessThanOrEqual(after.end_ms);
      expect(after.start_ms % 10).toBe(0); expect(after.end_ms % 10).toBe(0);
      if (!selected.has(before.id) || before.start_ms === before.end_ms) expect(after).toBe(before);
      for (let j = i + 1; j < cues.length; j++) {
        if (before.style_id !== cues[j].style_id) continue;
        const oldOverlap = Math.max(0, Math.min(before.end_ms, cues[j].end_ms) - Math.max(before.start_ms, cues[j].start_ms));
        const b = result.document.cues[j];
        const newOverlap = Math.max(0, Math.min(after.end_ms, b.end_ms) - Math.max(after.start_ms, b.start_ms));
        expect(newOverlap).toBeLessThanOrEqual(oldOverlap);
      }
    });
  }
});
it('uses the furthest preceding end beyond contained immediate neighbors', () => {
  const cues = [cue('outer', 0, 1500), cue('inner', 500, 1000), cue('next', 1500, 2500)];
  const result = run(cues, { extend: true, snap: true }, 'all', { keyframes: new Float64Array([1440, 1560]) });
  expect(result.document.cues[0]).toBe(cues[0]);
  expect(result.document.cues[1]).toBe(cues[1]);
  expect(result.document.cues[2].start_ms).toBe(1500);
});
it('validates only enabled rule parameters, and validates them again when re-enabled', () => {
  const cues = [cue('a', 0, 1000), cue('b', 1080, 2080)];
  for (const overlapMs of [51, -10, NaN, Infinity]) {
    expect(times(run(cues, { overlap: false, overlapMs }))).toEqual([[0, 1080], [1080, 2080]]);
    expect(() => run(cues, { overlap: true, overlapMs })).toThrow('Invalid milliseconds: overlapMs');
  }
  expect(() => run(cues, { extend: true, leadMs: 11 })).toThrow();
  expect(() => run(cues, { snap: true, startLaterMs: 11 })).toThrow();
});
it('counts only scope-related blocked pairs without changing selection protection', () => {
  const cues = Array.from({ length: 20 }, (_, i) => cue(String(i), i * 1080, i * 1080 + 1000));
  const first = run(cues, {}, new Set(['0']));
  expect(first.document.cues).toEqual(cues);
  expect(first.stats.gaps.skipped).toBe(1);
  expect(run(cues, {}, new Set()).stats.gaps.skipped).toBe(0);
  expect(run(cues, {}, new Set(['10'])).stats.gaps.skipped).toBe(2);
  expect(run(cues, {}, new Set(['19'])).stats.gaps.skipped).toBe(1);
  expect(run(cues, {}, new Set(['0', '1'])).stats.gaps).toMatchObject({ rows: 1, skipped: 1 });
  expect(run(cues).stats.gaps).toMatchObject({ rows: 19, skipped: 0 });
  const overlaps = cues.map((c, i) => ({ ...c, start_ms: i * 950, end_ms: i * 950 + 1000 }));
  expect(run(overlaps, { gaps: false, overlap: true }, new Set(['0'])).stats.overlap.skipped).toBe(2);
  expect(run(overlaps, { gaps: false, overlap: true }, new Set()).stats.overlap.skipped).toBe(0);
});
