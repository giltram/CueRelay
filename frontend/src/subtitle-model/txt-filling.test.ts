import { expect, it } from 'vitest';
import type { AssDocument, Cue } from '../contracts/subtitles';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import { createTxtFilling, currentTxtTarget, editTxtFragment, hasBody, prepareTxtFill, txtAssociation, retargetTxtFilling, txtAuditionTarget, txtTargetDecision } from './txt-filling';
import { createHistory, record, undo, redo, navigate, type EditState } from '../workspace-ui/edit-history';
import { isTxtFillingDraft } from '../workspace-drafts/txt-filling-validation';

let sequence = 0;
const id = () => String(++sequence);
const cue = (id: string, start_ms: number, text = ''): Cue => ({ id, start_ms, end_ms: start_ms + 1000, text, style_id: 'Default', source_id: `source-${id}` });
const doc = (): AssDocument => ({ schema_version: 2, source: 'original', script: testScript, styles: [testStyle('Default')],
  cues: [cue('c', 3000), cue('a', 1000), cue('b', 2000), cue('other', 5000, 'untouched')] });
const source = 's: 我刚才已经去过那边了，但是那里什么都没有，我们换个地方找吧。';

it('fills one paragraph three times preserving punctuation, metadata, event order and IDs', () => {
  let document = doc();
  const original = structuredClone(document);
  let draft = createTxtFilling(document, 'a', source, id);
  for (const text of ['我刚才已经去过那边了', '但是那里什么都没有', '我们换个地方找吧']) {
    const start = source.indexOf(text);
    const result = prepareTxtFill(document, draft, start, start + text.length, id);
    document = result.document; draft = result.draft;
    expect(draft.fragments.map(part => part.text).join('')).toBe(source);
    expect(isTxtFillingDraft(draft)).toBe(true);
  }
  expect(document.cues.map(cue => cue.text)).toEqual(['我们换个地方找吧', '我刚才已经去过那边了', '但是那里什么都没有', 'untouched']);
  expect(document.cues.map(({ text: _text, ...cue }) => cue)).toEqual(original.cues.map(({ text: _text, ...cue }) => cue));
  expect(draft.targetIndex).toBe(3);
  expect(draft.reading).toBeNull();
  expect(draft.fragments.filter(part => !part.assignment).map(part => part.text).join('')).toBe('s: ，，。');
  expect(() => currentTxtTarget(draft, document)).toThrow(expect.objectContaining({ reason: 'finished' }));
});

it('protects filled fragment identity through edits before and after it, including emoji', () => {
  let document = doc();
  let draft = createTxtFilling(document, 'a', '前😀，中😀，后😀', id);
  ({ document, draft } = prepareTxtFill(document, draft, 4, 7, id));
  const assigned = draft.fragments.find(part => part.assignment)!;
  const [prefix, , suffix] = draft.fragments;
  draft = editTxtFragment(draft, prefix.id, '新的前😀，');
  draft = editTxtFragment(draft, suffix.id, '，新的后😀');
  expect(draft.fragments.find(part => part.assignment)).toBe(assigned);
  expect(txtAssociation(assigned, document.cues.find(cue => cue.id === assigned.assignment?.cueId))).toBe('filled');
  expect(() => editTxtFragment(draft, assigned.id, 'overwrite')).toThrow();
  const text = draft.fragments.map(part => part.text).join(''), start = text.indexOf('新的后😀');
  ({ document, draft } = prepareTxtFill(document, draft, start, text.length, id));
  expect(document.cues.find(cue => cue.id === 'b')?.text).toBe('新的后😀');
  expect(draft.originalText).toBe('前😀，中😀，后😀');
});

it('rejects invalid, cross-paragraph, reused, deleted, changed and nonempty targets without advancing', () => {
  const document = doc(), draft = createTxtFilling(document, 'a', '😀甲\r\n乙', id);
  for (const [start, end, reason] of [[0, 0, 'selection'], [1, 2, 'selection'], [0, 99, 'selection'], [0, 6, 'paragraph']] as const) {
    expect(() => prepareTxtFill(document, draft, start, end, id)).toThrow(expect.objectContaining({ reason }));
  }
  const first = prepareTxtFill(document, draft, 0, 3, id);
  expect(() => prepareTxtFill(first.document, first.draft, 0, 2, id)).toThrow(expect.objectContaining({ reason: 'assigned' }));
  for (const changed of [document.cues.filter(cue => cue.id !== 'a'), document.cues.map(cue => cue.id === 'a' ? { ...cue, start_ms: 2 } : cue)]) {
    expect(() => prepareTxtFill({ ...document, cues: changed }, draft, 0, 3, id)).toThrow(expect.objectContaining({ reason: 'target' }));
  }
  expect(() => prepareTxtFill({ ...document, cues: document.cues.map(cue => cue.id === 'a' ? { ...cue, text: 'occupied' } : cue) }, draft, 0, 3, id))
    .toThrow(expect.objectContaining({ reason: 'nonempty' }));
  expect(draft.targetIndex).toBe(0);
});

it('keeps prior missed body discoverable while navigation follows this selection, skipping punctuation', () => {
  const document = doc(), draft = createTxtFilling(document, 'a', '漏选，选这段，。 下一段', id);
  const next = prepareTxtFill(document, draft, 3, 6, id).draft;
  const reading = next.fragments.find(part => part.id === next.reading?.fragmentId)!;
  expect(reading.text.slice(next.reading!.offset)).toBe('下一段');
  expect(next.fragments.filter(part => !part.assignment && hasBody(part.text)).map(part => part.text)).toEqual(['漏选，', '，。 下一段']);
});

it('records cue and source atomically in history, preserving rewrites and interleaved ordinary edits', () => {
  const document = doc(), draft = createTxtFilling(document, 'a', 'old words', id);
  const rewritten = editTxtFragment(draft, draft.fragments[0].id, '改写😀');
  const before: EditState = { document, txtFilling: rewritten, selectedId: 'a', startText: 'partial:', endText: 'draft' };
  const result = prepareTxtFill(document, rewritten, 0, 4, id);
  const after = { ...before, document: result.document, txtFilling: result.draft };
  let history = record(createHistory(before), after);
  history = record(history, { ...after, document: { ...after.document, cues: after.document.cues.map(cue => cue.id === 'other' ? { ...cue, text: 'manual edit' } : cue) } });
  history = undo(history);
  expect(history.present).toBe(after);
  history = undo(history);
  expect(history.present).toBe(before);
  expect(history.present.txtFilling!.fragments[0].text).toBe('改写😀');
  history = redo(history);
  expect(history.present).toBe(after);
  expect(history.present.startText).toBe('partial:');
});

it('keeps historical source association after ordinary cue edits, clears or deletion', () => {
  const document = doc(), draft = createTxtFilling(document, 'a', 'word', id);
  const next = prepareTxtFill(document, draft, 0, 4, id), part = next.draft.fragments[0];
  expect(txtAssociation(part, next.document.cues.find(cue => cue.id === 'a'))).toBe('filled');
  expect(txtAssociation(part, document.cues.find(cue => cue.id === 'a'))).toBe('changed');
  expect(txtAssociation(part, undefined)).toBe('deleted');
  expect(next.draft.targetIndex).toBe(1);
});

it('accepts valid recovery data and refuses malformed or ambiguous references', () => {
  const draft = createTxtFilling(doc(), 'a', 'body', id);
  expect(isTxtFillingDraft(structuredClone(draft))).toBe(true);
  for (const invalid of [null, {}, { ...draft, reading: undefined }, { ...draft, targetIndex: 1 }, { ...draft, fragments: [...draft.fragments, ...draft.fragments] },
    { ...draft, targets: [...draft.targets, ...draft.targets] }, { ...draft, reading: { fragmentId: 'missing', offset: 0 } }]) {
    expect(isTxtFillingDraft(invalid)).toBe(false);
  }
});


it('native source undo returning to origin keeps earlier fill history and avoids a no-op undo step', () => {
  const document = doc(), draft = createTxtFilling(document, 'a', '甲，乙', id);
  const before: EditState = { document, txtFilling: draft, selectedId: 'a', startText: 'raw', endText: 'raw' };
  const result = prepareTxtFill(document, draft, 0, 1, id);
  const filled = { ...before, document: result.document, txtFilling: result.draft };
  const suffix = result.draft.fragments.at(-1)!;
  let history = record(createHistory(before), filled);
  history = record(history, { ...filled, txtFilling: editTxtFragment(result.draft, suffix.id, '改写') }, 'source-input');
  history = record(history, { ...filled, txtFilling: editTxtFragment(history.present.txtFilling!, suffix.id, suffix.text) }, 'source-input');
  expect(history.past).toHaveLength(1);
  expect(undo(history).present).toBe(before);
});

it('starts at the active cue and advances to later empty rows, skipping existing text', () => {
  const document = doc();
  const draft = createTxtFilling(document, 'b', '甲乙', id);
  expect(currentTxtTarget(draft, document).id).toBe('b');
  const next = prepareTxtFill(document, draft, 0, 1, id);
  expect(currentTxtTarget(next.draft, next.document).id).toBe('c');
  const last = prepareTxtFill(next.document, next.draft, 1, 2, id);
  expect(last.draft.currentTarget).toBeNull();
  expect(last.document.cues.find(cue => cue.id === 'a')?.text).toBe('');
  expect(last.document.cues.find(cue => cue.id === 'other')?.text).toBe('untouched');
});

it('rebinds a legacy last-row-only draft to the current selection without replacing its source', () => {
  const document = doc(), draft = createTxtFilling(document, 'c', 'original source', id);
  const { currentTarget: _cursor, ...legacy } = { ...draft, targets: draft.targets.filter(target => target.cueId === 'c') };
  expect(isTxtFillingDraft(legacy)).toBe(true);
  const resumed = retargetTxtFilling(document, legacy, 'a');
  expect(currentTxtTarget(resumed, document).id).toBe('a');
  expect(resumed.fragments).toBe(draft.fragments);
  expect(resumed.originalText).toBe('original source');
  expect(resumed.id).toBe(draft.id);
  expect(isTxtFillingDraft(resumed)).toBe(true);
});

it('manually navigates backwards and forwards without changing assignments; fill history remains atomic', () => {
  const document = doc(), draft = createTxtFilling(document, 'c', '甲乙丙', id);
  const first = prepareTxtFill(document, draft, 0, 1, id);
  expect(isTxtFillingDraft(first.draft)).toBe(true); // Assignment is not a prefix of the table order.
  const chosen = retargetTxtFilling(first.document, first.draft, 'a');
  expect(chosen.fragments).toBe(first.draft.fragments);
  expect(chosen.targetIndex).toBe(1);
  const before: EditState = { document: first.document, txtFilling: chosen, selectedId: 'c', startText: 'raw', endText: 'raw' };
  const second = prepareTxtFill(first.document, chosen, 1, 2, id);
  expect(currentTxtTarget(second.draft, second.document).id).toBe('b');
  const history = record(createHistory(before), { ...before, document: second.document, txtFilling: second.draft });
  expect(undo(history).present).toBe(before);
  expect(redo(undo(history)).present.txtFilling).toBe(second.draft);
  expect(isTxtFillingDraft(structuredClone(second.draft))).toBe(true);
});

it('retains associations to removed cues and refuses nonempty or cleared linked targets', () => {
  const document = doc(), first = prepareTxtFill(document, createTxtFilling(document, 'a', '甲乙', id), 0, 1, id);
  const nonempty = retargetTxtFilling(first.document, first.draft, 'other');
  expect(() => currentTxtTarget(nonempty, first.document)).toThrow(expect.objectContaining({ reason: 'nonempty' }));
  const cleared = retargetTxtFilling(document, first.draft, 'a');
  expect(() => currentTxtTarget(cleared, document)).toThrow(expect.objectContaining({ reason: 'linked-target' }));
  const removed = { ...first.document, cues: first.document.cues.filter(cue => cue.id !== 'a') };
  const resumed = retargetTxtFilling(removed, first.draft, 'b');
  expect(resumed.fragments).toBe(first.draft.fragments);
  expect(isTxtFillingDraft(resumed)).toBe(true);
  expect(txtAssociation(resumed.fragments.find(part => part.assignment)!, undefined)).toBe('deleted');
});


it('auditions existing and previously filled cues using latest applied times, with separate write protection', () => {
  const document = doc(), draft = createTxtFilling(document, 'a', '甲乙', id);
  const existing = retargetTxtFilling(document, draft, 'other');
  expect(txtAuditionTarget(existing, document)).toBe(document.cues.find(cue => cue.id === 'other'));
  expect(() => prepareTxtFill(document, existing, 0, 1, id)).toThrow(expect.objectContaining({ reason: 'nonempty' }));
  const first = prepareTxtFill(document, draft, 0, 1, id);
  const linked = retargetTxtFilling(first.document, first.draft, 'a');
  expect(txtAuditionTarget(linked, first.document).text).toBe('甲');
  expect(prepareTxtFill(first.document, linked, 1, 2, id).document.cues.find(cue => cue.id === 'a')?.text).toBe('乙');
  expect(txtAuditionTarget(linked, document).text).toBe(''); // Cleared but still source-linked.
  expect(() => currentTxtTarget(linked, document)).toThrow(expect.objectContaining({ reason: 'linked-target' }));
  const changed = { ...first.document, cues: first.document.cues.map(cue => cue.id === 'a' ? { ...cue, start_ms: 1230, end_ms: 2340 } : cue) };
  expect(txtAuditionTarget(linked, changed)).toMatchObject({ start_ms: 1230, end_ms: 2340 });
  expect(() => currentTxtTarget(linked, changed)).toThrow(expect.objectContaining({ reason: 'target' }));
  expect(first.draft.targetIndex).toBe(1);
  expect(document.cues.find(cue => cue.id === 'a')?.text).toBe('');
});

it('audition rejects missing or exhausted targets without reviving rows', () => {
  const document = doc(), draft = createTxtFilling(document, 'a', '甲', id);
  expect(() => txtAuditionTarget(draft, { ...document, cues: [] })).toThrow(expect.objectContaining({ reason: 'target' }));
  expect(() => txtAuditionTarget({ ...draft, currentTarget: null }, document)).toThrow(expect.objectContaining({ reason: 'finished' }));
});


it.each([[1, 3], [0, 4], [2, 3], [5, 7], [0, 2]])('replaces an own selection (%i,%i), releases old text and keeps one assignment', (start, end) => {
  const document = doc(), source = '甲乙丙丁，戊己';
  const first = prepareTxtFill(document, createTxtFilling(document, 'a', source, id), 0, 2, id);
  const back = retargetTxtFilling(first.document, first.draft, 'a');
  expect(txtTargetDecision(back, first.document).kind).toBe('replace');
  const next = prepareTxtFill(first.document, back, start, end, id);
  expect(next.document.cues.find(cue => cue.id === 'a')?.text).toBe(source.slice(start, end));
  expect(next.document.cues.filter(cue => cue.id !== 'a')).toEqual(document.cues.filter(cue => cue.id !== 'a'));
  expect(next.document.cues.map(({ text: _text, ...cue }) => cue)).toEqual(document.cues.map(({ text: _text, ...cue }) => cue));
  expect(next.draft.fragments.map(part => part.text).join('')).toBe(source);
  expect(next.draft.fragments.filter(part => part.assignment)).toHaveLength(1);
  expect(next.draft.fragments.find(part => part.assignment)?.text).toBe(source.slice(start, end));
  expect(next.draft.targetIndex).toBe(1);
  expect(isTxtFillingDraft(structuredClone(next.draft))).toBe(true);
  expect(next.changed).toBe(start !== 0 || end !== 2);
  if (!next.changed) {
    expect(next.document).toBe(first.document);
    expect(next.draft.fragments).toBe(back.fragments);
  }
  const state: EditState = { document: first.document, txtFilling: back, selectedId: 'a', startText: 'raw:', endText: 'raw:' };
  const history = record(createHistory(state), { ...state, document: next.document, txtFilling: next.draft });
  if (next.changed) {
    expect(undo(history).present).toBe(state);
    expect(redo(undo(history)).present.txtFilling).toBe(next.draft);
  }
});

it('refuses another cue assignment while permitting a replacement across its own mark and adjacent unfilled text', () => {
  const document = doc();
  const first = prepareTxtFill(document, createTxtFilling(document, 'a', '甲乙丙丁戊己', id), 1, 3, id);
  const second = prepareTxtFill(first.document, first.draft, 4, 6, id);
  const back = retargetTxtFilling(second.document, second.draft, 'a');
  expect(() => prepareTxtFill(second.document, back, 2, 5, id)).toThrow(expect.objectContaining({ reason: 'assigned' }));
  const next = prepareTxtFill(second.document, back, 0, 4, id);
  expect(next.draft.fragments.filter(part => part.assignment)).toHaveLength(2);
  expect(next.draft.targetIndex).toBe(2);
  expect(isTxtFillingDraft(next.draft)).toBe(true);
  expect(next.document.cues.find(cue => cue.id === 'b')?.text).toBe('戊己');
});

it('requires current draft proof after recovery and checks actual cue/style snapshots', () => {
  const document = doc(), first = prepareTxtFill(document, createTxtFilling(document, 'a', '甲乙', id), 0, 1, id);
  const back = structuredClone(retargetTxtFilling(first.document, first.draft, 'a'));
  expect(txtTargetDecision(back, structuredClone(first.document)).kind).toBe('replace');
  for (const proof of [undefined, { ...back.fragments[0].assignment!.proof!, draftId: 'other-draft' }]) {
    const draft = { ...back, fragments: back.fragments.map(part => part.assignment ? { ...part, assignment: { ...part.assignment, proof } } : part) };
    expect(isTxtFillingDraft(draft)).toBe(true);
    expect(txtTargetDecision(draft, first.document)).toEqual({ kind: 'blocked', reason: 'unproven' });
  }
  const styleChange = { ...first.document, styles: first.document.styles.map(style => ({ ...style, name: 'changed' })) };
  expect(txtTargetDecision(back, styleChange)).toEqual({ kind: 'blocked', reason: 'modified' });
  const changed = (patch: Partial<Cue>) => ({ ...first.document, cues: first.document.cues.map(cue => cue.id === 'a' ? { ...cue, ...patch } : cue) });
  for (const patch of [{ text: '外部文字' }, { style_id: 'other' }, { source_id: 'new-source' }]) {
    expect(txtTargetDecision(back, changed(patch))).toEqual({ kind: 'blocked', reason: 'modified' });
  }
  expect(txtTargetDecision(back, changed({ text: '' }))).toEqual({ kind: 'blocked', reason: 'linked-target' });
  expect(txtTargetDecision(back, changed({ start_ms: 2000 }))).toEqual({ kind: 'blocked', reason: 'target' });
  expect(txtTargetDecision(back, { ...first.document, cues: [] })).toEqual({ kind: 'blocked', reason: 'target' });
  expect(txtTargetDecision({ ...back, id: 'new-draft' }, first.document)).toEqual({ kind: 'blocked', reason: 'unproven' });
});

it('invalidates ordinary edits even when changed back, persists invalidation and restores eligibility only with undo', () => {
  const document = doc(), first = prepareTxtFill(document, createTxtFilling(document, 'a', '甲乙丙', id), 0, 1, id);
  const back = retargetTxtFilling(first.document, first.draft, 'a');
  const before: EditState = { document: first.document, txtFilling: back, selectedId: 'a', startText: 'raw', endText: 'raw' };
  const replaced = prepareTxtFill(first.document, back, 1, 3, id);
  let history = record(createHistory(before), { ...before, document: replaced.document, txtFilling: replaced.draft });
  const filled = history.present;
  const modifiedDocument = { ...replaced.document, cues: replaced.document.cues.map(cue => cue.id === 'a' ? { ...cue, text: '普通编辑' } : cue) };
  history = record(history, { ...history.present, document: modifiedDocument }, 'input');
  history = record(history, { ...history.present, document: replaced.document }, 'input');
  const restored = structuredClone(history.present);
  expect(isTxtFillingDraft(restored.txtFilling)).toBe(true);
  expect(txtTargetDecision(retargetTxtFilling(restored.document!, restored.txtFilling!, 'a'), restored.document!)).toEqual({ kind: 'blocked', reason: 'modified' });
  history = undo(history);
  expect(history.present).toBe(filled);
  expect(txtTargetDecision(retargetTxtFilling(history.present.document!, history.present.txtFilling!, 'a'), history.present.document!).kind).toBe('replace');
  history = undo(history);
  expect(history.present).toBe(before);
  history = redo(history);
  expect(history.present.txtFilling!.fragments.filter(part => part.assignment).map(part => part.text)).toEqual(['乙丙']);
  expect(history.present.txtFilling!.fragments[0].text).toBe('甲'); // Old source released.
  history = redo(history);
  expect(history.present.txtFilling!.fragments.find(part => part.assignment)?.assignment?.proof?.invalidated).toBe(true);
});


it('navigates an unchanged assignment without consuming redo or creating a history step', () => {
  const document = doc(), first = prepareTxtFill(document, createTxtFilling(document, 'a', '甲乙', id), 0, 1, id);
  const back = retargetTxtFilling(first.document, first.draft, 'a');
  const before: EditState = { document: first.document, txtFilling: back, selectedId: 'a', startText: 'raw', endText: 'raw' };
  const replacement = prepareTxtFill(first.document, back, 1, 2, id);
  const history = undo(record(createHistory(before), { ...before, document: replacement.document, txtFilling: replacement.draft }));
  const same = prepareTxtFill(first.document, back, 0, 1, id);
  expect(same.changed).toBe(false);
  const moved = navigate(history, { ...before, document: same.document, txtFilling: same.draft });
  expect(moved.past).toBe(history.past);
  expect(moved.future).toBe(history.future);
  expect(redo(moved).present.txtFilling).toBe(replacement.draft);
});

it('invalidates native-history/new baseline and deletion states while rejecting malformed proof records', () => {
  const document = doc(), first = prepareTxtFill(document, createTxtFilling(document, 'a', '甲乙', id), 0, 1, id);
  const back = retargetTxtFilling(first.document, first.draft, 'a');
  const before: EditState = { document: first.document, txtFilling: back, selectedId: 'a', startText: 'raw', endText: 'raw' };
  const baseline = createHistory({ ...before, document: { ...first.document, cues: [] } }).present;
  expect(baseline.txtFilling!.fragments[0].assignment!.proof!.invalidated).toBe(true);
  const restored = createHistory({ ...baseline, document: first.document }).present;
  expect(txtTargetDecision(restored.txtFilling!, restored.document!)).toEqual({ kind: 'blocked', reason: 'modified' });
  for (const proof of [null, false, {}, { draftId: back.id, cue: 'x', style: 'y', invalidated: false }]) {
    const invalid = { ...back, fragments: back.fragments.map(part => part.assignment ? { ...part, assignment: { ...part.assignment, proof } } : part) };
    expect(isTxtFillingDraft(invalid)).toBe(false);
  }
});
