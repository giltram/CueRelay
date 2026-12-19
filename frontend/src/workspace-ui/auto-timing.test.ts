import { expect, it } from 'vitest';
import { appendSpeechRanges } from './auto-timing';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import type { AssDocument } from '../contracts/subtitles';
import { createHistory, record, undo, redo } from './edit-history';
const doc: AssDocument = {
  schema_version: 2,
  source: 'source',
  script: testScript,
  styles: [testStyle('Default')],
  cues: [{ id: 'existing', start_ms: 0, end_ms: 2000, text: '', style_id: 'Default' }],
};
it('preserves existing/default cues, skips overlap and repeated application', () => {
  const ranges = [
      { start: 1, end: 3 },
      { start: 3.004, end: 4.008 },
    ],
    next = appendSpeechRanges(doc, ranges, () => 'new');
  expect(next.cues).toHaveLength(2);
  expect(next.cues[0]).toBe(doc.cues[0]);
  expect(next.cues[1]).toMatchObject({ start_ms: 3000, end_ms: 4010, text: '' });
  expect(appendSpeechRanges(next, ranges, () => 'duplicate')).toBe(next);
  expect(appendSpeechRanges(doc, [], () => 'none')).toBe(doc);
});
it('rejects the entire batch over 5000 rows', () => {
  const full = { ...doc, cues: Array.from({ length: 5000 }, () => doc.cues[0]) };
  expect(() => appendSpeechRanges(full, [{ start: 3, end: 4 }], () => 'new')).toThrow('range-limit');
  expect(full.cues).toHaveLength(5000);
});
it('one history step restores exact selection and raw timing drafts', () => {
  const before = {
    document: doc,
    selectedId: 'existing',
    startText: '0:00:00.12',
    endText: '0:00:02.00',
    selectedIds: ['existing'],
  };
  const after = {
    ...before,
    document: appendSpeechRanges(
      doc,
      [
        { start: 3, end: 4 },
        { start: 5, end: 6 },
      ],
      () => crypto.randomUUID(),
    ),
  };
  const h = record(createHistory(before), after);
  expect(undo(h).present).toEqual(before);
  expect(redo(undo(h)).present).toEqual(after);
});

it('checks nested, unordered existing intervals and candidate duplicates after quantization', () => {
  const nested = {...doc, cues: [
    {...doc.cues[0], id: 'late', start_ms: 5000, end_ms: 8000},
    {...doc.cues[0], id: 'outer', start_ms: 1000, end_ms: 6000},
    {...doc.cues[0], id: 'point', start_ms: 9000, end_ms: 9000},
  ]};
  const next = appendSpeechRanges(nested, [
    {start: 8, end: 10}, {start: 2, end: 3}, {start: 8.001, end: 10.002},
    {start: NaN, end: Infinity}, {start: 11, end: 11.001},
  ], () => 'new');
  expect(next.cues).toHaveLength(4);
  expect(next.cues[3]).toMatchObject({start_ms: 8000, end_ms: 10000});
});
