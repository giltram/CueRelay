import type { TxtFillingDraft } from '../contracts/txt-filling';
import { txtSourceToCueText, validTxtPrefixes } from '../contracts/txt-filling';

/** Treat IndexedDB as untrusted recovery input. IDs/offsets must remain unambiguous. */
export function isTxtFillingDraft(value: unknown): value is TxtFillingDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as TxtFillingDraft;
  if (draft.version !== 1 || typeof draft.id !== 'string' || typeof draft.originalText !== 'string'
    || !Array.isArray(draft.fragments) || !draft.fragments.length || !Array.isArray(draft.targets) || (!draft.targets.length && draft.currentTarget !== null)
    || (draft.viewportTop !== undefined && (!Number.isFinite(draft.viewportTop) || draft.viewportTop < 0))
    || !Number.isInteger(draft.targetIndex) || draft.targetIndex < 0 || draft.targetIndex > draft.targets.length) return false;
  const fragmentIds = new Set<string>(), cueIds = new Set<string>();
  if (!draft.targets.every(target => target && typeof target.cueId === 'string' && !cueIds.has(target.cueId)
    && cueIds.add(target.cueId) && Number.isSafeInteger(target.startMs) && Number.isSafeInteger(target.endMs)
    && target.startMs >= 0 && target.endMs >= target.startMs)) return false;
  const assigned = new Set<string>();
  let previousUnfilled = false;
  for (const part of draft.fragments) {
    if (!part || typeof part.id !== 'string' || fragmentIds.has(part.id) || typeof part.text !== 'string') return false;
    if (previousUnfilled && !part.assignment) return false;
    previousUnfilled = !part.assignment;
    fragmentIds.add(part.id);
    const a = part.assignment;
    if (a) {
      const target = draft.targets.find(target => target.cueId === a.cueId);
      if (a.removedPrefixes !== undefined && !validTxtPrefixes(part.text, a.removedPrefixes)) return false;
      if (!target || target.startMs !== a.startMs || target.endMs !== a.endMs || assigned.has(a.cueId) || a.text !== txtSourceToCueText(part.text, a.removedPrefixes) || typeof a.styleId !== 'string'
        || !Number.isSafeInteger(a.startMs) || !Number.isSafeInteger(a.endMs)) return false;
      if (a.proof !== undefined && (!a.proof || typeof a.proof !== 'object' || typeof a.proof.draftId !== 'string' || typeof a.proof.cue !== 'string' || typeof a.proof.style !== 'string'
        || (a.proof.invalidated !== undefined && a.proof.invalidated !== true))) return false;
      assigned.add(a.cueId);
    }
  }
  if (assigned.size !== draft.targetIndex) return false;
  if (draft.currentTarget === undefined) {
    if (!draft.targets.slice(0, draft.targetIndex).every(target => assigned.has(target.cueId))) return false;
  } else if (draft.currentTarget !== null) {
    const current = draft.currentTarget;
    if (!draft.targets.some(target => target.cueId === current?.cueId && target.startMs === current.startMs && target.endMs === current.endMs)) return false;
  }
  if (draft.lastTargetId !== undefined && !assigned.has(draft.lastTargetId)) return false;
  if (draft.reading !== null) {
    const part = draft.fragments.find(part => part.id === draft.reading?.fragmentId);
    if (!part || part.assignment || !Number.isInteger(draft.reading.offset) || draft.reading.offset < 0 || draft.reading.offset > part.text.length) return false;
  }
  return true;
}
