import { expect, it } from 'vitest';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import { prepareCueSplit, splitCursor } from './cue-splitting';
import type { EditState } from './edit-history';

const state = (): EditState => ({ document: { schema_version: 2, source: '', script: testScript, styles: [testStyle('s')], cues: [
  { id: 'a', text: '你知道吗，我昨天在学校碰到了一个老朋友', start_ms: 10000, end_ms: 15000, style_id: 's' },
  { id: 'b', text: '其他', start_ms: 15000, end_ms: 18000, style_id: 's' },
] }, selectedId: 'a', selectedIds: ['a', 'b'], selectionAnchorId: 'b', startText: '0:00:10.00', endText: '0:00:15.00' });

it('freezes only the active target with displayed and linked timing, preserving the original', () => {
  const before = state(); before.endText = '0:00:16.00'; before.linkedTiming = [{ cueId: 'b', startMs: 16000, endMs: 18000 }];
  const result = prepareCueSplit(before, 'smart', 5, 11.203);
  expect(result).toMatchObject({ cue_id: 'a', mode: 'smart', position: 5, split_at: 11200 });
  expect(result.document.cues.map(c => [c.start_ms, c.end_ms])).toEqual([[10000, 16000], [16000, 18000]]);
  expect(before.document!.cues[0].end_ms).toBe(15000);
  expect(before.linkedTiming).toHaveLength(1);
});

it('keeps old modes separate and never replaces explicit smart timing with a ratio', () => {
  const before = state();
  expect(prepareCueSplit(before, 'text', 5, NaN)).toMatchObject({ mode: 'text', position: 5 });
  expect(prepareCueSplit(before, 'playhead', null, 11.203)).toMatchObject({ mode: 'playhead', position: 11200 });
  expect(() => prepareCueSplit(before, 'smart', 5, 10)).toThrow();
  expect(() => prepareCueSplit(before, 'smart', 5, 15)).toThrow();
  before.startText = '0:';
  expect(() => prepareCueSplit(before, 'smart', 5, 11.2)).toThrow();
  expect(before.startText).toBe('0:');
});

it('only strictly empty text omits the smart cursor', () => {
  const before = state(); before.document!.cues[0].text = '';
  expect(prepareCueSplit(before, 'smart', 3, 11.2)).toMatchObject({ position: null });
  before.document!.cues[0].text = ' ';
  expect(prepareCueSplit(before, 'smart', 3, 11.2)).toMatchObject({ position: 3 });
});

it('maps physical newlines to raw ASS offsets and rejects ranges or mismatched text versions', () => {
  expect(splitCursor('a', '甲\\N😀乙', 2, { value: '甲\n😀乙', selectionStart: 4, selectionEnd: 4 }))
    .toEqual({ cueId: 'a', text: '甲\\N😀乙', epoch: 2, position: 5 });
  expect(splitCursor('a', '甲\\N乙', 2, { value: '甲\\N乙', selectionStart: 3, selectionEnd: 3 })?.position).toBe(3);
  expect(splitCursor('a', '新文本', 2, { value: '旧文本', selectionStart: 1, selectionEnd: 1 })).toBeNull();
  expect(splitCursor('a', '甲乙', 2, { value: '甲乙', selectionStart: 0, selectionEnd: 1 })).toBeNull();
});
