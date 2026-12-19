import { describe, expect, it } from 'vitest';
import type { AssDocument } from '../contracts/subtitles';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import { changeBoundaryDraft, linkedBoundaryTargets } from './linked-boundaries';
import { createHistory, record, undo, redo, type EditState } from './edit-history';
import { commitTiming } from './commit-timing';
import { previewDocument } from './preview-document';
import { workspaceChanges } from './workspace-changes';

const document: AssDocument = { schema_version: 2, source: 'ASS', script: testScript, styles: [testStyle('Default')],
  cues: [[1000, 3000], [3000, 5000], [3000, 6000], [5010, 7000]].map(([start_ms, end_ms], i) =>
    ({ id: String(i), start_ms, end_ms, text: String(i), style_id: 'Default', source_id: `source-${i}` })) };
const initial: EditState = { document, selectedId: '1', selectedIds: ['0', '1'], startText: '0:00:03.00', endText: '0:00:05.00' };

describe('linked boundary timing drafts', () => {
  it('freezes only selected exactly coincident endpoints, including both ends of a zero-length cue', () => {
    expect(linkedBoundaryTargets(initial, 'start')).toEqual([{ cueId: '0', point: 'end' }]);
    expect(linkedBoundaryTargets({ ...initial, selectedIds: ['1'] }, 'start')).toEqual([]);
    expect(linkedBoundaryTargets({ ...initial, selectedIds: ['1', '3'] }, 'end')).toEqual([]);
    const zero = { ...document, cues: [...document.cues, { ...document.cues[0], id: 'zero', start_ms: 3000, end_ms: 3000 }] };
    expect(linkedBoundaryTargets({ ...initial, document: zero, selectedIds: ['1', 'zero'] }, 'start'))
      .toEqual([{ cueId: 'zero', point: 'start' }, { cueId: 'zero', point: 'end' }]);
  });

  it('previews and commits both sides atomically while preserving source, order and unrelated cues', () => {
    const targets = linkedBoundaryTargets(initial, 'start');
    const state = changeBoundaryDraft(initial, 'start', 3500, targets);
    expect(state.document).toBe(document);
    const preview = previewDocument(document, state.selectedId, state.startText, state.endText, state.linkedTiming);
    expect(preview.document?.cues.slice(0, 2).map(cue => [cue.start_ms, cue.end_ms])).toEqual([[1000, 3500], [3500, 5000]]);
    expect(preview.document?.cues[2]).toBe(document.cues[2]);
    expect(preview.document?.source).toBe(document.source);
    const committed = commitTiming(document, '1', 3500, 5000, () => 'new', state.linkedTiming);
    expect(committed.document).toEqual(preview.document);
    expect(committed.selected).toBe(committed.document.cues[2]); // Successor chosen before retiming.
    expect(workspaceChanges(state, document)).toMatchObject({ documentChanged: false, unsaved: true,
      timingDraft: { linkedTiming: state.linkedTiming } });
    expect(document.cues[0].end_ms).toBe(3000);
  });

  it('can link again from draft endpoints, without permanently binding later ordinary edits', () => {
    const moved = changeBoundaryDraft(initial, 'start', 3500, linkedBoundaryTargets(initial, 'start'));
    expect(linkedBoundaryTargets(moved, 'start')).toEqual([{ cueId: '0', point: 'end' }]);
    const plain = changeBoundaryDraft(moved, 'start', 3600);
    expect(plain.linkedTiming?.[0].endMs).toBe(3500);
    expect(linkedBoundaryTargets(plain, 'start')).toEqual([]);
  });

  it('rejects the whole commit and preview when either side is inverted', () => {
    for (const time of [500, 5500]) {
      const state = changeBoundaryDraft(initial, 'start', time, linkedBoundaryTargets(initial, 'start'));
      const preview = previewDocument(document, '1', state.startText, state.endText, state.linkedTiming);
      expect(preview.document).toBe(document);
      expect(preview.warning).toBeTruthy();
      expect(() => commitTiming(document, '1', time, 5000, () => 'new', state.linkedTiming)).toThrow();
    }
  });

  it('groups an entire drag, restores both sides, and collapses a round trip', () => {
    const targets = linkedBoundaryTargets(initial, 'start');
    let history = createHistory(initial);
    for (const time of [3100, 3200, 3500]) history = record(history, changeBoundaryDraft(history.present, 'start', time, targets), 'drag');
    expect(history.past).toHaveLength(1);
    expect(undo(history).present).toBe(initial);
    expect(redo(undo(history)).present).toBe(history.present);
    history = record(history, changeBoundaryDraft(history.present, 'start', 3000, targets), 'drag');
    expect(history.past).toHaveLength(0);
    expect(history.present).toBe(initial);
  });

  it('still protects counterpart-only drafts after a plain edit restores the active endpoint', () => {
    const moved = changeBoundaryDraft(initial, 'start', 3500, linkedBoundaryTargets(initial, 'start'));
    const state = changeBoundaryDraft(moved, 'start', 3000);
    expect(workspaceChanges(state, document).timingDraft?.linkedTiming).toEqual(moved.linkedTiming);
  });

  it('selects the successor with its newly committed time when the active cue is on the left', () => {
    const state = { ...initial, selectedId: '0', startText: '0:00:01.00', endText: '0:00:03.00' };
    const draft = changeBoundaryDraft(state, 'end', 3500, linkedBoundaryTargets(state, 'end'));
    const result = commitTiming(document, '0', 1000, 3500, () => 'new', draft.linkedTiming);
    expect(result.selected).toBe(result.document.cues[1]);
    expect(result.selected.start_ms).toBe(3500);
  });
});
