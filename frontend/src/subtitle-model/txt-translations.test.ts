import { expect, it } from 'vitest';
import type { AssDocument, Cue } from '../contracts/subtitles';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import { fillTxtTranslations, parseTxtTranslations } from './txt-translations';

const cue = (id: string, start: number, text = ''): Cue => ({ id, start_ms: start, end_ms: start + 1000, text, style_id: 'Default' });
const documentWith = (...cues: Cue[]): AssDocument => ({ schema_version: 2, source: 'original', script: testScript, styles: [testStyle('Default')], cues });

it('skips blank physical lines, strips a BOM and preserves text and original line numbers', () => {
  expect(parseTxtTranslations('\ufeff  第一行 😀  \r\n\t \r第二行\n\n{\\i1}第三行\\N继续\n')).toEqual({
    lines: [{ sourceLine: 1, text: '  第一行 😀  ' }, { sourceLine: 3, text: '第二行' }, { sourceLine: 5, text: '{\\i1}第三行\\N继续' }],
    skippedBlankLines: 2,
  });
  expect(parseTxtTranslations('')).toEqual({ lines: [], skippedBlankLines: 0 });
  expect(parseTxtTranslations('\n\n')).toEqual({ lines: [], skippedBlankLines: 2 });
  expect(parseTxtTranslations('a\u2028b').lines).toEqual([{ sourceLine: 1, text: 'a\u2028b' }]);
});

it('fills only selected rows in stable table order while preserving event order and metadata', () => {
  const late = { ...cue('late', 4000), source_id: 'source-3', ass_fields: { Layer: '2', Name: 'speaker', MarginL: '0010', MarginR: '0020', MarginV: '0030' } };
  const tied = cue('tied', 1000, '  '), early = cue('early', 1000), untouched = cue('other', 2000, 'existing');
  const original = documentWith(late, tied, untouched, early);
  const before = structuredClone(original);
  const filled = fillTxtTranslations(original, ['late', 'early', 'tied'], parseTxtTranslations('一\n二\n三').lines);
  expect(filled).toEqual({ ...original, cues: [{ ...late, text: '三' }, { ...tied, text: '一' }, untouched, { ...early, text: '二' }] });
  expect(filled.cues[2]).toBe(untouched);
  expect(filled.cues[0].ass_fields).toBe(late.ass_fields);
  expect(filled.styles).toBe(original.styles);
  expect(filled.script).toBe(original.script);
  expect(original).toEqual(before);
});

it('accepts 5000 translations and rejects an oversized batch before retaining more rows', () => {
  const parsed = parseTxtTranslations(Array(5000).fill('same').join('\n'));
  expect(parsed.lines).toHaveLength(5000);
  const original = documentWith(...Array.from({ length: 5000 }, (_, index) => cue(`new-${index}`, 0)));
  const filled = fillTxtTranslations(original, original.cues.map(cue => cue.id), parsed.lines);
  expect(filled.cues.every(cue => cue.text === 'same')).toBe(true);
  expect(original.cues.every(cue => cue.text === '')).toBe(true);
  expect(() => parseTxtTranslations(Array(5001).fill('same').join('\n'))).toThrow();
});

it.each([[], ['missing'], ['a', 'missing'], ['a', 'a']].map(ids => ({ ids })))('rejects invalid selection $ids atomically', ({ ids }) => {
  const original = documentWith(cue('a', 0));
  expect(() => fillTxtTranslations(original, ids, parseTxtTranslations('text').lines)).toThrow();
  expect(original.cues[0].text).toBe('');
});

it('rejects mismatches in both directions, blank files, excessive lines and any nonempty target', () => {
  const original = documentWith(cue('a', 0), cue('b', 1000));
  for (const text of ['', '\n ', 'one', 'one\ntwo\nthree', Array(5001).fill('row').join('\n')]) {
    expect(() => fillTxtTranslations(original, ['a', 'b'], parseTxtTranslations(text).lines)).toThrow();
    expect(original.cues.map(cue => cue.text)).toEqual(['', '']);
  }
  const nonempty = documentWith(cue('a', 0), cue('b', 1000, '{\\i1}'));
  expect(() => fillTxtTranslations(nonempty, ['a', 'b'], parseTxtTranslations('one\ntwo').lines))
    .toThrow(expect.objectContaining({ descriptor: expect.objectContaining({ key: 'workspaceUi.txtNonemptyTargets' }) }));
  expect(nonempty.cues[0].text).toBe('');
});
