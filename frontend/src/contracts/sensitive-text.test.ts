import { expect, it } from 'vitest';
import { mergeSensitiveRanges, overlapsSensitiveText, sensitiveTextRanges } from './sensitive-text';

it('merges overlapping credential rules and queries half-open or empty edit spans', () => {
  const ranges = mergeSensitiveRanges([{ start: 8, end: 12 }, { start: 1, end: 5 }, { start: 3, end: 8 }, { start: 20, end: 25 }]);
  expect(ranges).toEqual([{ start: 1, end: 12 }, { start: 20, end: 25 }]);
  for (let start = 0; start <= 26; start++) for (let end = start; end <= 26; end++) {
    expect(overlapsSensitiveText(ranges, start, end)).toBe(ranges.some(range => start === end
      ? range.start <= start && start < range.end : start < range.end && end > range.start));
  }
  expect(overlapsSensitiveText([], 0, 0)).toBe(false);
});

it('normalizes overlapping source rules before dense lookup', () => {
  const source = 'token=https://example.test/value token=v zzzz';
  const ranges = sensitiveTextRanges(source);
  expect(ranges).toEqual([{ start: 0, end: 32 }, { start: 33, end: 40 }]);
  expect(overlapsSensitiveText(ranges, source.indexOf('zzzz'), source.length)).toBe(false);
});
