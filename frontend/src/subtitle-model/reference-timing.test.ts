import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appendReferenceTiming, previewReferenceTiming } from './reference-timing';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import type { AssDocument } from '../contracts/subtitles';
const samples = JSON.parse(readFileSync(new URL('../../../backend/srt_format/fixtures/reference-timing.json', import.meta.url), 'utf8'));
const empty: AssDocument = { schema_version: 2, source: 'source', script: testScript, styles: [testStyle('First'), testStyle('Second')], cues: [] };
const cue = (id: string, start_ms: number, end_ms: number, text = '') => ({ id, start_ms, end_ms, text, style_id: 'Second', ass_fields: { Layer: '2', Name: 'actor', MarginL: '0010', MarginR: '0020', MarginV: '0030' } });
describe('reference timing', () => {
  it('matches shared backend fixtures and keeps independent overlapping/blank reference segments', () => {
    const original = structuredClone(samples.references);
    const preview = previewReferenceTiming(empty, samples.references);
    expect(preview).toEqual({ total: samples.references.length, invalid: samples.invalid, covered: 0, ranges: samples.ranges, exceedsLimit: false });
    let id = 0;
    const next = appendReferenceTiming(empty, preview, () => `new-${++id}`);
    expect(next.cues.map(({ start_ms, end_ms }) => ({ start_ms, end_ms }))).toEqual(samples.ranges);
    expect(next.cues.every(cue => cue.text === '' && cue.style_id === 'First')).toBe(true);
    expect(new Set(next.cues.map(cue => cue.id)).size).toBe(next.cues.length);
    expect(samples.references).toEqual(original);
    expect(previewReferenceTiming(next, samples.references).ranges).toEqual([]);
    expect(appendReferenceTiming(next, previewReferenceTiming(next, samples.references), () => 'unused')).toBe(next);
  });
  it('uses every original row as a fixed baseline, preserves objects and event order, allows touching and zero points', () => {
    const document = { ...empty, cues: [cue('late', 5000, 8000, 'unsaved'), cue('outer', 1000, 6000), cue('point', 9000, 9000)] };
    const refs = [[0, 1000], [8000, 9000], [8990, 9010], [999, 1005], [3000, 4000], [7000, 9000]].map(([start_ms, end_ms]) => ({ start_ms, end_ms, text: '' }));
    const preview = previewReferenceTiming(document, refs);
    expect(preview.covered).toBe(3);
    expect(preview.ranges).toEqual([{ start_ms: 0, end_ms: 1000 }, { start_ms: 8000, end_ms: 9000 }, { start_ms: 8990, end_ms: 9010 }]);
    const next = appendReferenceTiming(document, preview, () => crypto.randomUUID());
    document.cues.forEach((cue, i) => expect(next.cues[i]).toBe(cue));
  });
  it('blocks the entire batch over the row limit and never creates history-worthy zero changes', () => {
    const refs = [{ start_ms: 1000, end_ms: 2000, text: '' }];
    for (const count of [4999, 5000]) {
      const document = { ...empty, cues: Array.from({ length: count }, (_, i) => cue(`id-${i}`, 0, 0)) };
      const preview = previewReferenceTiming(document, refs);
      expect(preview.exceedsLimit).toBe(count === 5000);
      if (count === 5000) expect(() => appendReferenceTiming(document, preview, () => 'new')).toThrow('reference-timing-limit');
      else expect(appendReferenceTiming(document, preview, () => 'new').cues).toHaveLength(5000);
    }
    expect(appendReferenceTiming(empty, previewReferenceTiming(empty, []), () => 'new')).toBe(empty);
  });
  it('rejects invalid raw bounds before rounding', () => {
    const refs = [[1234, 1231], [-1, 10], [0, 35999991], [NaN, 20], [1.5, 20], [Infinity, Infinity]].map(([start_ms, end_ms]) => ({ start_ms, end_ms, text: '' }));
    expect(previewReferenceTiming(empty, refs)).toMatchObject({ invalid: refs.length, ranges: [] });
  });
});
