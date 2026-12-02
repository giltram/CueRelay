import { describe, expect, it } from 'vitest';
import { txtSourceOffset, txtTextareaOffset } from './txt-filling-selection';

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
