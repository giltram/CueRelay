import { expect, it } from 'vitest';
import type { AssDocument, Cue } from '../contracts/subtitles';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import { emptyCueFilters, filterCueRows, hasCueFilters, visibleCueSelection } from './cue-filters';
import { lineSelection } from './line-selection';
import { replaceCueText } from './cue-replacement';
import type { EditState } from './edit-history';

const cues: Cue[] = [
  { id: 'late', start_ms: 3000, end_ms: 4000, style_id: 'a', text: 'Hello' },
  { id: 'early', start_ms: 1000, end_ms: 2000, style_id: 'b', text: '{\\b1}HELLO\\hworld' },
  { id: 'tie', start_ms: 1000, end_ms: 2000, style_id: 'c', text: 'hello' },
];
const document: AssDocument = { schema_version: 2, source: '', script: testScript, styles: ['a', 'b', 'c'].map(testStyle), cues };
it('uses stable style IDs with same-column OR, cross-column AND and literal English folding', () => {
  const result = filterCueRows(cues, { styleIds: ['a', 'b'], contains: 'HeLLo', textState: 'nonempty' }, null);
  expect(result.matching.map(cue => cue.id)).toEqual(['early', 'late']);
  expect(filterCueRows(cues, { ...emptyCueFilters, contains: 'hello world' }, null).matching).toEqual([cues[1]]);
  expect(filterCueRows(cues, { ...emptyCueFilters, contains: '.*' }, null).matching).toEqual([]);
});
it('distinguishes unrestricted styles, explicit all IDs and zero selected IDs', () => {
  expect(hasCueFilters(emptyCueFilters)).toBe(false);
  expect(hasCueFilters({ ...emptyCueFilters, styleIds: [] })).toBe(true);
  expect(filterCueRows(cues, { ...emptyCueFilters, styleIds: [] }, null).matching).toEqual([]);
  expect(filterCueRows(cues, { ...emptyCueFilters, styleIds: ['a', 'b', 'c'] }, null).matching).toHaveLength(3);
});
it('projects whitespace, supported tags and ASS escapes instead of counting raw syntax', () => {
  const sources = ['', ' \t\u3000', '{\\b1}', '{\\an7\\pos(20,30)\\alpha&H80&}\\N\\n\\h', '{\\b1} X', '{unsupported}'];
  const rows = sources.map((text, index) => ({ ...cues[0], id: String(index), text }));
  expect(filterCueRows(rows, { ...emptyCueFilters, textState: 'empty' }, null).matching.map(cue => cue.text)).toEqual(sources.slice(0, 4));
  expect(filterCueRows(rows, { ...emptyCueFilters, textState: 'nonempty' }, null).matching.map(cue => cue.text)).toEqual(sources.slice(4));
  expect(filterCueRows(rows, { ...emptyCueFilters, textState: 'empty', contains: 'X' }, null).matching).toEqual([]);
});
it('preserves original complete-list numbers, stable ties, cue identity and ASS event order', () => {
  const result = filterCueRows(cues, { ...emptyCueFilters, styleIds: ['a', 'b'] }, null);
  expect(result.visible.map(cue => result.numbers.get(cue.id))).toEqual([1, 3]);
  expect(filterCueRows(cues, emptyCueFilters, null).visible.map(cue => cue.id)).toEqual(['early', 'tie', 'late']);
  expect(result.matching[1]).toBe(cues[0]);
  expect(document.cues.map(cue => cue.id)).toEqual(['late', 'early', 'tie']);
});
it('keeps only the active nonmatching row until leaving it, outside the true result count', () => {
  const filters = { ...emptyCueFilters, contains: 'world' };
  const first = filterCueRows(cues, filters, 'late');
  expect(first.matching.map(cue => cue.id)).toEqual(['early']);
  expect(first.visible.map(cue => cue.id)).toEqual(['early', 'late']);
  expect(first.retainedId).toBe('late');
  const next = filterCueRows(cues, filters, 'early');
  expect(next.visible).toEqual(next.matching); expect(next.retainedId).toBeNull();
  expect(filterCueRows([], filters, 'deleted').retainedId).toBeNull();
});
it('prunes hidden bulk selection and uses only visible IDs for Shift ranges', () => {
  const result = filterCueRows(cues, { ...emptyCueFilters, styleIds: ['a', 'b'] }, 'early');
  const state: EditState = { document, selectedId: 'early', selectedIds: visibleCueSelection(['early', 'tie', 'late'], result.visible),
    selectionAnchorId: 'early', startText: '0:', endText: 'unfinished' };
  expect(state.selectedIds).toEqual(['early', 'late']);
  expect(lineSelection(state, 'late', result.visible.map(cue => cue.id), { shiftKey: true }).selectedIds).toEqual(['early', 'late']);
  expect(state.startText).toBe('0:');
});
it('returns all matching IDs independent of a virtual window and clears without changing source', () => {
  const many = Array.from({ length: 600 }, (_, index) => ({ ...cues[0], id: String(index) }));
  expect(filterCueRows(many, { ...emptyCueFilters, contains: 'hello' }, null).matchingIds.size).toBe(600);
  expect(filterCueRows(cues, emptyCueFilters, 'late').matching).toHaveLength(3);
});
it('freezes replacement targets while validating and returning a full document in original order', () => {
  const filters = { ...emptyCueFilters, styleIds: ['a', 'b'], contains: 'hello' };
  const scopeCueIds = filterCueRows(cues, filters, null).matching.map(cue => cue.id);
  const result = replaceCueText(document, { query: 'hello', replacement: 'gone', target: 'all', scopeCueIds });
  if ('reason' in result) throw Error(result.reason);
  expect(result.count).toBe(2);
  expect(result.document.cues[2]).toBe(cues[2]);
  expect(result.document.cues.map(cue => cue.id)).toEqual(cues.map(cue => cue.id));
  expect(filterCueRows(result.document.cues, filters, null).matching).toHaveLength(0);
  expect(replaceCueText(document, { query: 'hello', replacement: 'gone', target: 'all', scopeCueIds: [] })).toEqual({ document, count: 0 });
  expect(replaceCueText(document, { query: 'hello', replacement: 'gone', target: { cueId: 'tie', source: 'hello', start: 0 }, scopeCueIds })).toEqual({ reason: 'stale-match' });
});
