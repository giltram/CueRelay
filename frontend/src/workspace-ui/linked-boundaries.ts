import type { AssDocument, Cue } from '../contracts/subtitles';
import type { CueBoundaryTarget, CueTimingDraft } from '../contracts/timing-draft';
import { formatTime, parseTime } from '../media/playback';
import { validateInterval } from '../subtitle-model/timing';
import type { EditState } from './edit-history';
import { selectedLineIds } from './line-selection';

/** Freeze selected, exactly coincident endpoints at pointerdown, using draft times. */
export function linkedBoundaryTargets(state: EditState, point: 'start' | 'end'): CueBoundaryTarget[] {
  if (!state.selectedId) return [];
  const time = parseTime(point === 'start' ? state.startText : state.endText);
  const selected = new Set(selectedLineIds(state));
  const drafts = new Map(state.linkedTiming?.map(draft => [draft.cueId, draft]));
  return (state.document?.cues ?? []).flatMap(cue => {
    if (cue.id === state.selectedId || !selected.has(cue.id)) return [];
    const draft = drafts.get(cue.id);
    const targets: CueBoundaryTarget[] = [];
    if ((draft?.startMs ?? cue.start_ms) === time) targets.push({ cueId: cue.id, point: 'start' });
    if ((draft?.endMs ?? cue.end_ms) === time) targets.push({ cueId: cue.id, point: 'end' });
    return targets;
  });
}

export function changeBoundaryDraft(state: EditState, point: 'start' | 'end', time: number,
  targets: readonly CueBoundaryTarget[] = []): EditState {
  const drafts = new Map(state.linkedTiming?.map(draft => [draft.cueId, draft]));
  for (const target of targets) {
    const cue = state.document?.cues.find(cue => cue.id === target.cueId);
    if (!cue || cue.id === state.selectedId) continue;
    const draft = drafts.get(cue.id) ?? { cueId: cue.id, startMs: cue.start_ms, endMs: cue.end_ms };
    drafts.set(cue.id, { ...draft, [target.point === 'start' ? 'startMs' : 'endMs']: time });
  }
  const linkedTiming = [...drafts.values()].filter(draft => {
    const cue = state.document?.cues.find(cue => cue.id === draft.cueId);
    return cue && (cue.start_ms !== draft.startMs || cue.end_ms !== draft.endMs);
  });
  return { ...state, [point === 'start' ? 'startText' : 'endText']: formatTime(time),
    linkedTiming: linkedTiming.length ? linkedTiming : undefined };
}

/** Validate the entire candidate before returning any document changes. */
export function applyTimingDrafts(document: AssDocument, drafts: readonly CueTimingDraft[] = []): AssDocument {
  const byId = new Map(drafts.map(draft => [draft.cueId, draft]));
  let changed = false;
  const cues = document.cues.map(cue => {
    const draft = byId.get(cue.id);
    if (!draft) return cue;
    validateInterval(draft.startMs, draft.endMs);
    if (draft.startMs === cue.start_ms && draft.endMs === cue.end_ms) return cue;
    changed = true;
    return { ...cue, start_ms: draft.startMs, end_ms: draft.endMs };
  });
  return changed ? { ...document, cues } : document;
}

/** Paste replaces only explicit fields on actual target rows; retain every other draft endpoint. */
export function overwriteTimingDrafts(state: EditState, document: AssDocument,
  fields: readonly (keyof Cue)[], overwrittenIds: readonly string[]): EditState {
  const targets = new Set(overwrittenIds);
  const cues = new Map(document.cues.map(cue => [cue.id, cue]));
  const linkedTiming = (state.linkedTiming ?? []).flatMap(draft => {
    const cue = cues.get(draft.cueId);
    if (!cue) return [];
    const next = { ...draft,
      startMs: targets.has(cue.id) && fields.includes('start_ms') ? cue.start_ms : draft.startMs,
      endMs: targets.has(cue.id) && fields.includes('end_ms') ? cue.end_ms : draft.endMs };
    return next.startMs === cue.start_ms && next.endMs === cue.end_ms ? [] : [next];
  });
  const active = state.selectedId ? cues.get(state.selectedId) : undefined;
  return { ...state, document, linkedTiming: linkedTiming.length ? linkedTiming : undefined,
    startText: active && targets.has(active.id) && fields.includes('start_ms') ? formatTime(active.start_ms) : state.startText,
    endText: active && targets.has(active.id) && fields.includes('end_ms') ? formatTime(active.end_ms) : state.endText };
}
