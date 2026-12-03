import { describe, expect, it } from 'vitest';
import type { AssDocument } from '../contracts/subtitles';
import { createHistory, record, redo, undo, type EditState } from './edit-history';
import { isSavedTxtDraft, workspaceChanges } from './workspace-changes';
import type { WorkspaceDraft } from '../workspace-drafts/model';

const saved = { schema_version: 2, source: '', script: {}, styles: [{ id: 'style' }], cues: [
  { id: 'a', text: 'saved', style_id: 'style', start_ms: 0, end_ms: 2000 },
] } as AssDocument;
const initial: EditState = { document: saved, selectedId: 'a', startText: '0:00:00.00', endText: '0:00:02.00' };
const changed = { ...saved, cues: [{ ...saved.cues[0], text: 'edited' }] };

describe('saved TXT recovery eligibility', () => {
  const draft: WorkspaceDraft = { id: 'draft', scope: '[1,2,3]', tabId: 'tab', version: 'write', schemaVersion: 1,
    updatedAt: 1, baseRevision: 2, timing: null, document: structuredClone(saved),
    txtFilling: { version: 1, id: 'txt', originalText: 'source', fragments: [{ id: 'part', text: 'source' }],
      targets: [{ cueId: 'a', startMs: 0, endMs: 2000 }], targetIndex: 0, reading: null } };

  it('recognizes saved subtitles with personal TXT, independent of object key order', () => {
    expect(isSavedTxtDraft(draft, saved, 2)).toBe(true);
    expect(isSavedTxtDraft({ ...draft, document: Object.fromEntries(Object.entries(saved).reverse()) as unknown as AssDocument }, saved, 2)).toBe(true);
  });

  it('requires a matching project revision, TXT and no unapplied time inputs', () => {
    expect(isSavedTxtDraft(draft, saved, 3)).toBe(false);
    expect(isSavedTxtDraft({ ...draft, baseRevision: null }, saved, 2)).toBe(false);
    expect(isSavedTxtDraft({ ...draft, txtFilling: undefined }, saved, 2)).toBe(false);
    expect(isSavedTxtDraft({ ...draft, timing: { cueId: 'a', startText: '0:', endText: '0:00:02.00' } }, saved, 2)).toBe(false);
  });

  it('refuses any document difference, including cues, source, styles and script settings', () => {
    for (const document of [changed, { ...saved, source: 'different' }, { ...saved, styles: [] },
      { ...saved, script: { ...saved.script, play_res_x: 1920 } },
      { ...saved, cues: [{ ...saved.cues[0], start_ms: 100 }] }]) {
      expect(isSavedTxtDraft({ ...draft, document }, saved, 2)).toBe(false);
    }
  });
});

describe('workspace unsaved changes', () => {
  it('treats saved content as clean even when loaded or reverted in a different object', () => {
    expect(workspaceChanges(initial, saved).unsaved).toBe(false);
    expect(workspaceChanges({ ...initial, document: structuredClone(saved) }, saved).unsaved).toBe(false);
    expect(workspaceChanges({ ...initial, document: changed }, saved).unsaved).toBe(true);
  });

  it('compares edits and undo/redo against the latest successful save rather than an ever-edited flag', () => {
    let history = record(createHistory(initial), { ...initial, document: changed });
    expect(workspaceChanges(history.present, saved).unsaved).toBe(true);
    history = undo(history);
    expect(workspaceChanges(history.present, saved).unsaved).toBe(false);
    history = redo(history);
    expect(workspaceChanges(history.present, changed).unsaved).toBe(false);
    expect(workspaceChanges(undo(history).present, changed).unsaved).toBe(true);
  });

  it('keeps timing-only edits unsaved after saving the document, including incomplete and invalid inputs', () => {
    for (const startText of ['0:00:01.00', '0:', '', 'invalid']) {
      const state = { ...initial, startText };
      const changes = workspaceChanges(state, saved);
      expect(changes.documentChanged).toBe(false);
      expect(changes.unsaved).toBe(true);
      expect(changes.timingDraft).toMatchObject({ cueId: 'a', startText });
    }
    const applied = { ...saved, cues: [{ ...saved.cues[0], start_ms: 1000 }] };
    const state = { ...initial, document: applied, startText: '0:00:01.00' };
    expect(workspaceChanges(state, saved)).toMatchObject({ unsaved: true, timingDraft: null });
    expect(workspaceChanges(state, applied).unsaved).toBe(false);
  });

  it('protects an empty local workspace time draft using its recorded unselected baseline', () => {
    const document = { ...saved, cues: [] };
    const state = { ...initial, document, selectedId: null, unselectedEndMs: 2000 };
    expect(workspaceChanges(state, document).unsaved).toBe(false);
    expect(workspaceChanges({ ...state, endText: '0:' }, document)).toMatchObject({
      documentChanged: false, unsaved: true,
      timingDraft: { cueId: null, unselectedEndMs: 2000, endText: '0:' },
    });
  });

  it('counts local imports and style/script changes without requiring a text edit', () => {
    expect(workspaceChanges(initial, { ...saved, cues: [] }).unsaved).toBe(true);
    expect(workspaceChanges({ ...initial, document: { ...saved, source: 'different source' } }, saved).unsaved).toBe(true);
    expect(workspaceChanges({ ...initial, document: { ...saved, styles: [] } }, saved).unsaved).toBe(true);
  });
});
