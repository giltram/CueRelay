import { invalidateTxtAssignments } from '../subtitle-model/txt-filling';
import type { BatchOperation } from '../contracts/batch-edit';
import type { TxtFillingDraft } from '../contracts/txt-filling';
import type { AssDocument } from '../contracts/subtitles';
import type { CueTimingDraft } from '../contracts/timing-draft';

/** Local edit state, including the personal TXT draft and its reading position.
 * Media and server persistence metadata remain outside history. */
export interface EditState {
  document: AssDocument | null;
  txtFilling?: TxtFillingDraft;
  selectedId: string | null;
  selectedIds?: readonly string[];
  selectionAnchorId?: string | null;
  startText: string;
  endText: string;
  linkedTiming?: readonly CueTimingDraft[];
  /** Untouched out-point with no active row. Selection resets it to zero. */
  unselectedEndMs?: number;
}
export interface EditStep { before: EditState; after: EditState; batch?: BatchOperation }
export interface EditHistory {
  present: EditState;
  past: readonly EditStep[];
  future: readonly EditStep[];
  group: string | null;
  groupBase: Pick<EditHistory, 'present' | 'past' | 'future'> | null;
  limit: number;
}
/** Local proof invalidation is part of the same state as the ordinary edit. */
export function protectTxtAssignments(state: EditState): EditState {
  if (!state.txtFilling) return state;
  const txtFilling = invalidateTxtAssignments(state.document, state.txtFilling);
  return txtFilling === state.txtFilling ? state : { ...state, txtFilling };
}
export function createHistory(present: EditState, limit = 100): EditHistory {
  present = protectTxtAssignments(present);
  return { present, past: [], future: [], group: null, groupBase: null, limit };
}
/** Input can return to its original value using a newly allocated cue. Compare
 * only the cue records when all other immutable document parts are shared. */
function sameDocument(a: AssDocument | null, b: AssDocument | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.schema_version !== b.schema_version || a.source !== b.source
    || a.script !== b.script || a.styles !== b.styles || a.cues.length !== b.cues.length) return false;
  return a.cues.every((cue, index) => {
    const other = b.cues[index];
    return cue === other || (Object.keys(cue).length === Object.keys(other).length
      && Object.entries(cue).every(([key, value]) => other[key as keyof typeof other] === value));
  });
}
/** Native textarea undo may recreate the original fragment value. Let input
 * grouping collapse that round trip without dropping earlier cue-fill history. */
function sameTxtDraft(a: TxtFillingDraft | undefined, b: TxtFillingDraft | undefined): boolean {
  return a === b || Boolean(a && b && a.id === b.id && a.originalText === b.originalText
    && a.currentTarget === b.currentTarget && a.lastTargetId === b.lastTargetId
    && a.targets === b.targets && a.targetIndex === b.targetIndex && a.viewportTop === b.viewportTop
    && a.reading?.fragmentId === b.reading?.fragmentId && a.reading?.offset === b.reading?.offset
    && a.fragments.length === b.fragments.length && a.fragments.every((part, index) => {
      const other = b.fragments[index];
      return part === other || (part.id === other.id && part.text === other.text && part.assignment === other.assignment);
    }));
}
export function sameEdit(a: EditState, b: EditState): boolean {
  const aIds = a.selectedIds ?? (a.selectedId ? [a.selectedId] : []);
  const bIds = b.selectedIds ?? (b.selectedId ? [b.selectedId] : []);
  const aTiming = a.linkedTiming ?? [], bTiming = b.linkedTiming ?? [];
  return aTiming.length === bTiming.length && aTiming.every((draft, index) => {
    const other = bTiming[index];
    return draft.cueId === other.cueId && draft.startMs === other.startMs && draft.endMs === other.endMs;
  }) && sameTxtDraft(a.txtFilling, b.txtFilling) && sameDocument(a.document, b.document) && a.selectedId === b.selectedId && a.startText === b.startText && a.endText === b.endText
    && (a.unselectedEndMs ?? 0) === (b.unselectedEndMs ?? 0)
    && aIds.length === bIds.length && aIds.every((id, index) => id === bIds[index])
    && (a.selectionAnchorId ?? a.selectedId) === (b.selectionAnchorId ?? b.selectedId);
}
export function endGroup(history: EditHistory): EditHistory {
  return history.group === null ? history : { ...history, group: null, groupBase: null };
}
/** Selection is transient, but the next step captures its exact before state. */
export function navigate(history: EditHistory, present: EditState): EditHistory {
  return { ...endGroup(history), present: protectTxtAssignments(present) };
}
export function record(history: EditHistory, present: EditState, group: string | null = null, batch?: BatchOperation): EditHistory {
  present = protectTxtAssignments(present);
  if (sameEdit(history.present, present)) return history;
  const base = group !== null && history.group === group ? history.groupBase! : history;
  const before = base.present;
  const unchanged = sameEdit(before, present);
  // Retain the group's original branches until it ends. Returning to origin
  // must not consume a redo branch or evict a step at the history limit.
  return { ...history, present: unchanged ? before : present,
    past: unchanged ? base.past : [...base.past, { before, after: present, ...(batch ? { batch } : {}) }].slice(-history.limit),
    future: unchanged ? base.future : [], group,
    groupBase: group === null ? null : { present: before, past: base.past, future: base.future },
  };
}
export function undo(history: EditHistory): EditHistory {
  const step = history.past.at(-1);
  if (!step) return endGroup(history);
  return { ...history, present: step.before, past: history.past.slice(0, -1), future: [...history.future, step], group: null, groupBase: null };
}
export function redo(history: EditHistory): EditHistory {
  const step = history.future.at(-1);
  if (!step) return endGroup(history);
  return { ...history, present: step.after, past: [...history.past, step], future: history.future.slice(0, -1), group: null, groupBase: null };
}
