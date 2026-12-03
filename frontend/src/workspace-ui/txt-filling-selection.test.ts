import { describe, expect, it } from 'vitest';
import type { TxtFillingDraft } from '../contracts/txt-filling';
import { txtEditingSelection, txtSourceOffset, txtTextareaOffset } from './txt-filling-selection';

describe('TXT source and textarea offsets', () => {
  it('round trips UTF-16 offsets across mixed line endings and emoji', () => {
    const source = '甲\r\n乙😀\r丙\n丁', input = '甲\n乙😀\n丙\n丁';
    const sourceOffsets = [0, 1, 3, 4, 5, 6, 7, 8, 9, 10];
    for (let offset = 0; offset <= input.length; offset++) {
      expect(txtSourceOffset(source, offset)).toBe(sourceOffsets[offset]);
      expect(txtTextareaOffset(source, sourceOffsets[offset])).toBe(offset);
    }
    expect(source.slice(txtSourceOffset(source, 2), txtSourceOffset(source, 5))).toBe('乙😀');
  });

  it('keeps offsets unchanged for empty and LF text after a native edit', () => {
    expect(txtSourceOffset('', 0)).toBe(0);
    expect(txtTextareaOffset('', 0)).toBe(0);
    const text = '甲\n乙😀';
    for (let offset = 0; offset <= text.length; offset++) {
      expect(txtSourceOffset(text, offset)).toBe(offset);
      expect(txtTextareaOffset(text, offset)).toBe(offset);
    }
  });
});

describe('TXT editing target without a browser selection', () => {
  const draft: TxtFillingDraft = { version: 1, id: 'draft', originalText: 'beforefilledafter', targets: [], targetIndex: 1,
    fragments: [{ id: 'before', text: 'before' }, { id: 'filled', text: 'filled', assignment: {
      cueId: 'cue', text: 'filled', styleId: 'style', startMs: 0, endMs: 1000,
    } }, { id: 'after', text: 'after' }], reading: { fragmentId: 'after', offset: 2 } };
  const remembered = { fragmentId: 'before', start: 1, end: 4, direction: 'backward' as const };

  it('keeps a remembered unfilled block and its directional selection', () => {
    expect(txtEditingSelection(draft, remembered)).toEqual(remembered);
  });
  it('follows the post-fill reading position when there is no remembered block', () => {
    expect(txtEditingSelection(draft, null)).toEqual({ fragmentId: 'after', start: 2, end: 2, direction: 'forward' });
  });
  it('never edits filled or obsolete blocks after assignment and history changes', () => {
    for (const fragmentId of ['filled', 'removed']) {
      expect(txtEditingSelection(draft, { ...remembered, fragmentId })?.fragmentId).toBe('after');
    }
  });
  it('starts at the first unfilled block when there is no valid reading anchor', () => {
    expect(txtEditingSelection({ ...draft, reading: null }, null)?.fragmentId).toBe('before');
    expect(txtEditingSelection({ ...draft, reading: { fragmentId: 'filled', offset: 0 } }, null)?.fragmentId).toBe('before');
  });
  it('keeps empty blocks editable and bounds saved offsets after text is shortened', () => {
    expect(txtEditingSelection({ ...draft, fragments: [{ id: 'before', text: '' }] }, remembered))
      .toEqual({ ...remembered, start: 0, end: 0 });
  });
  it('returns no target when all remaining text is protected', () => {
    expect(txtEditingSelection({ ...draft, fragments: draft.fragments.filter(part => part.assignment) }, remembered)).toBeNull();
  });
});
