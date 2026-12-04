import { expect, it } from 'vitest';
import { defaultQcRules } from '../contracts/qc-rules';
import { subtitleCharacterCount, subtitleLineLengths } from './text-statistics';

const lengths = (text: string) => subtitleLineLengths(text, defaultQcRules.thresholds);

it('weights mixed fullwidth and halfwidth graphemes, including punctuation and spaces', () => {
  expect(lengths('中Ａ１，　A1, ')).toEqual([
    { lineNumber: 1, fullWidthCharacters: 5, halfWidthCharacters: 4, weightedLength: 7 },
  ]);
  expect(lengths('Hello, world!')[0].weightedLength).toBe(6.5);
  expect(lengths('你好，世界！')[0].weightedLength).toBe(6);
  expect(lengths('ｶﾞ')[0]).toMatchObject({ fullWidthCharacters: 0, halfWidthCharacters: 1, weightedLength: 0.5 });
});

it('removes only ASS blocks, counts hard spaces, and preserves explicit empty lines', () => {
  const text = '{\\pos(12,34)\\i1}中{\\i0}A\\h\\N\\nＢ\r\nC\rＤ\n';
  expect(lengths(text).map(line => [line.lineNumber, line.weightedLength])).toEqual([
    [1, 2], [2, 0], [3, 1], [4, 0.5], [5, 1], [6, 0],
  ]);
  expect(lengths('A\\NB')[0].halfWidthCharacters).toBe(1);
});

it('keeps composed graphemes, supplementary CJK, and emoji sequences whole', () => {
  expect(lengths('é' + 'e\u0301')[0]).toMatchObject({ halfWidthCharacters: 2, weightedLength: 1 });
  expect(lengths('𠮷👨‍👩‍👧‍👦👍🏽🇨🇳1️⃣©️')[0]).toMatchObject({ fullWidthCharacters: 6, halfWidthCharacters: 0, weightedLength: 6 });
  expect(lengths('한한あ')[0]).toMatchObject({ fullWidthCharacters: 3, weightedLength: 3 });
});

it('uses halfwidth for ambiguous/other scripts and private characters, zero for standalone marks and controls', () => {
  expect(lengths('ΩЖé©·\ue000\u0378')[0]).toMatchObject({ fullWidthCharacters: 0, halfWidthCharacters: 7 });
  expect(lengths('العربية')[0].fullWidthCharacters).toBe(0);
  expect(lengths('\u0301\u200b\u2060\ufeff\u200d\u0000')[0].weightedLength).toBe(0);
  expect(lengths('\t\u00a0')[0].weightedLength).toBe(1);
});

it('supports custom decimal weights without rounding noise and leaves CPS counts independent', () => {
  const weights = { fullWidthCharacterWeight: 0.07, halfWidthCharacterWeight: 0.03 };
  expect(subtitleLineLengths('中'.repeat(10) + 'A'.repeat(10), weights)[0].weightedLength).toBe(1);
  expect(subtitleLineLengths('中A， ', { fullWidthCharacterWeight: 2, halfWidthCharacterWeight: 0.25 })[0].weightedLength).toBe(4.5);
  expect(subtitleCharacterCount('中A， \\N👨‍👩‍👧‍👦')).toBe(3);
});
