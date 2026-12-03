import type { SpeakerRule } from '../contracts/speaker-rules';
import { resolveTxtSpeaker, txtSpeakerBodySource } from './txt-speakers';
import type { AssDocument, Cue } from '../contracts/subtitles';
import type { TxtFillingDraft, TxtFragment, TxtTarget } from '../contracts/txt-filling';
import { txtSourceToCueText } from '../contracts/txt-filling';
import { orderCues } from './cue-order';
import { sameSnapshotValue } from './snapshot-equality';

export type FillingFailure = 'selection' | 'assigned' | 'finished' | 'target' | 'nonempty' | 'source' | 'linked-target' | 'unproven' | 'modified';
export class FillingError extends Error {
  constructor(public readonly reason: FillingFailure) { super(reason); }
}
export const hasBody = (text: string) => /[^\p{P}\p{Z}\s]/u.test(text);
const cueTarget = (cue: Cue): TxtTarget => ({ cueId: cue.id, startMs: cue.start_ms, endMs: cue.end_ms });

/** Retain assignment snapshots, including deleted cues; only navigation changes. */
export function retargetTxtFilling(document: AssDocument, draft: TxtFillingDraft, cueId: string | null): TxtFillingDraft {
  const assignedIds = new Set(draft.fragments.flatMap(part => part.assignment ? [part.assignment.cueId] : []));
  const assignedTargets = draft.targets.filter(target => assignedIds.has(target.cueId));
  const targets = [...assignedTargets, ...orderCues(document.cues).filter(cue => !assignedIds.has(cue.id)).map(cueTarget)];
  const currentTarget = targets.find(target => target.cueId === cueId) ?? null;
  if (cueId !== null && !currentTarget) throw new FillingError('target');
  return { ...draft, targets, currentTarget, lastTargetId: txtLastTargetId(draft) };
}
export function txtLastTargetId(draft: TxtFillingDraft) {
  return draft.lastTargetId ?? (draft.currentTarget === undefined ? draft.targets[draft.targetIndex - 1]?.cueId : undefined);
}
export function createTxtFilling(document: AssDocument, cueId: string | null, source: string, id: () => string): TxtFillingDraft {
  const cue = document.cues.find(cue => cue.id === cueId);
  if (!cue) throw new FillingError('target');
  if (cue.text.trim()) throw new FillingError('nonempty');
  if (!hasBody(source)) throw new FillingError('source');
  const fragment = { id: id(), text: source };
  return { version: 1, id: id(), originalText: source, fragments: [fragment],
    targets: orderCues(document.cues).map(cueTarget), targetIndex: 0, currentTarget: cueTarget(cue),
    reading: { fragmentId: fragment.id, offset: 0 } };
}
export function txtCurrentTarget(draft: TxtFillingDraft): TxtTarget | null {
  return draft.currentTarget === undefined ? draft.targets[draft.targetIndex] ?? null : draft.currentTarget;
}
/** Read-only audition follows the cue's latest applied interval, regardless of text/assignments. */
export function txtAuditionTarget(draft: TxtFillingDraft, document: AssDocument): Cue {
  const target = txtCurrentTarget(draft);
  if (!target) throw new FillingError('finished');
  const cue = document.cues.find(cue => cue.id === target.cueId);
  if (!cue) throw new FillingError('target');
  return cue;
}
/** One target decision shared by command preparation and presentation. */
export type TxtTargetDecision = { kind: 'fill' | 'replace'; cue: Cue } | { kind: 'blocked'; reason: FillingFailure };
const cueSnapshot = (cue: Cue) => JSON.stringify(cue);
const styleSnapshot = (document: AssDocument, cue: Cue) => JSON.stringify(document.styles.find(style => style.id === cue.style_id)) ?? '';
/** Keep existing serialized proofs readable across JSONB object key reordering. */
function sameProofSnapshot(before: string, after: string): boolean {
  if (before === '' || after === '') return before === after; // Existing missing-style snapshot.
  try { return sameSnapshotValue(JSON.parse(before), JSON.parse(after)); }
  catch { return false; }
}
function matchesProof(document: AssDocument, cue: Cue | undefined, part: TxtFragment): boolean {
  const a = part.assignment!;
  return Boolean(cue && a.proof && !a.proof.invalidated && sameProofSnapshot(a.proof.cue, cueSnapshot(cue))
    && sameProofSnapshot(a.proof.style, styleSnapshot(document, cue)) && txtAssociation(part, cue) === 'filled');
}
/** Called at ordinary edit boundaries, not undo/redo. A changed-then-restored
 * value stays invalid until history restores the earlier complete edit state. */
export function invalidateTxtAssignments(document: AssDocument | null, draft: TxtFillingDraft): TxtFillingDraft {
  const cues = new Map(document?.cues.map(cue => [cue.id, cue]));
  let changed = false;
  const fragments = draft.fragments.map(part => {
    const a = part.assignment;
    if (!a?.proof || a.proof.invalidated || (document && matchesProof(document, cues.get(a.cueId), part))) return part;
    changed = true;
    return { ...part, assignment: { ...a, proof: { ...a.proof, invalidated: true as const } } };
  });
  return changed ? { ...draft, fragments } : draft;
}
export function txtTargetDecision(draft: TxtFillingDraft, document: AssDocument): TxtTargetDecision {
  const target = txtCurrentTarget(draft);
  if (!target) return { kind: 'blocked', reason: 'finished' };
  const cue = document.cues.find(cue => cue.id === target.cueId);
  if (!cue || cue.start_ms !== target.startMs || cue.end_ms !== target.endMs) return { kind: 'blocked', reason: 'target' };
  const assigned = draft.fragments.filter(part => part.assignment?.cueId === cue.id);
  if (assigned.length) {
    if (!cue.text.trim()) return { kind: 'blocked', reason: 'linked-target' };
    if (assigned.length !== 1 || assigned[0].assignment?.proof?.draftId !== draft.id) return { kind: 'blocked', reason: 'unproven' };
    if (!matchesProof(document, cue, assigned[0])) return { kind: 'blocked', reason: 'modified' };
    return { kind: 'replace', cue };
  }
  return cue.text.trim() ? { kind: 'blocked', reason: 'nonempty' } : { kind: 'fill', cue };
}
export function currentTxtTarget(draft: TxtFillingDraft, document: AssDocument): Cue {
  const decision = txtTargetDecision(draft, document);
  if (decision.kind === 'blocked') throw new FillingError(decision.reason);
  return decision.cue;
}
/** Releasing one's old mark can join adjacent unfilled fragments. Preserve the
 * first ID so unrelated source and viewport anchors remain stable. */
function releaseTarget(draft: TxtFillingDraft, cueId: string) {
  let range: { fragmentId: string; start: number; end: number } | null = null;
  const parts: TxtFragment[] = [];
  for (const part of draft.fragments) {
    let next = part;
    const previous = parts.at(-1);
    if (part.assignment?.cueId === cueId) {
      next = { id: part.id, text: part.text };
      const left = previous && !previous.assignment ? previous : null;
      const start = left?.text.length ?? 0;
      range = { fragmentId: left?.id ?? part.id, start, end: start + part.text.length };
    }
    if (previous && !previous.assignment && !next.assignment) parts[parts.length - 1] = { ...previous, text: previous.text + next.text };
    else parts.push(next);
  }
  return { fragments: parts, range };
}

/** Operate only on the current association. A deleted cue can be explicitly
 * targeted through its retained snapshot. Clearing uses exactly G’s proof. */
export interface TxtReleaseDecision {
  kind: 'withdraw' | 'unlink';
  draftId: string;
  cueId: string;
  fragmentId: string;
}
export function txtReleaseDecision(draft: TxtFillingDraft, document: AssDocument): TxtReleaseDecision | null {
  const cueId = txtCurrentTarget(draft)?.cueId;
  const part = cueId && draft.fragments.find(part => part.assignment?.cueId === cueId);
  if (!part) return null;
  const kind = txtTargetDecision(draft, document).kind === 'replace' ? 'withdraw' : 'unlink';
  return { kind, draftId: draft.id, cueId, fragmentId: part.id };
}
export function checkTxtRelease(document: AssDocument, draft: TxtFillingDraft, expected: TxtReleaseDecision) {
  const decision = txtReleaseDecision(draft, document);
  if (!decision || decision.draftId !== expected.draftId || decision.kind !== expected.kind || decision.cueId !== expected.cueId || decision.fragmentId !== expected.fragmentId) {
    throw new FillingError('target');
  }
}
export function prepareTxtRelease(document: AssDocument, draft: TxtFillingDraft, decision: TxtReleaseDecision) {
  checkTxtRelease(document, draft, decision);
  const { cueId } = decision;
  const nextDocument = decision.kind === 'withdraw'
    ? { ...document, cues: document.cues.map(cue => cue.id === cueId ? { ...cue, text: '' } : cue) }
    : document;
  const { fragments, range } = releaseTarget(draft, cueId);
  if (!range) throw new FillingError('target');
  const last = txtLastTargetId(draft);
  const nextDraft = { ...draft, fragments, reading: { fragmentId: range.fragmentId, offset: range.start }, targetIndex: draft.targetIndex - 1,
    currentTarget: null, lastTargetId: last === cueId ? undefined : last };
  const currentId = nextDocument.cues.some(cue => cue.id === cueId) ? cueId : null;
  return { changed: true, document: nextDocument, draft: retargetTxtFilling(nextDocument, nextDraft, currentId), range };
}
function splitsSurrogate(text: string, offset: number) {
  return offset > 0 && offset < text.length && /[\uD800-\uDBFF]/.test(text[offset - 1]) && /[\uDC00-\uDFFF]/.test(text[offset]);
}
/** Prepare one explicit text operation against an immutable document/draft pair. */
export function prepareTxtFill(document: AssDocument, draft: TxtFillingDraft, start: number, end: number, id: () => string, rules?: readonly SpeakerRule[]) {
  const cue = currentTxtTarget(draft, document);
  const text = draft.fragments.map(part => part.text).join('');
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > text.length || start >= end
    || splitsSurrogate(text, start) || splitsSurrogate(text, end) || !text.slice(start, end).trim()) throw new FillingError('selection');
  const old = draft.fragments.find(part => part.assignment?.cueId === cue.id);
  let oldStart = 0;
  for (const part of draft.fragments) { if (part === old) break; oldStart += part.text.length; }
  const unchanged = Boolean(old && oldStart === start && oldStart + old.text.length === end);
  const projection = rules !== undefined && !unchanged ? resolveTxtSpeaker(text, start, end, rules, document)
    : { text: unchanged ? old!.assignment!.text : txtSourceToCueText(text.slice(start, end)), styleId: cue.style_id, removedPrefixes: undefined };
  const chosen = projection.text;
  if (!chosen.trim()) throw new FillingError('selection');
  const updatedCue = chosen === cue.text && projection.styleId === cue.style_id ? cue : { ...cue, text: chosen, style_id: projection.styleId };
  const fragments: TxtFragment[] = [];
  let offset = 0;
  for (const part of releaseTarget(draft, cue.id).fragments) {
    const next = offset + part.text.length;
    if (start < next && end > offset) {
      if (part.assignment) throw new FillingError('assigned');
      // All unassigned neighbours are kept separate only by filled fragments.
      const from = Math.max(0, start - offset), to = Math.min(part.text.length, end - offset);
      if (from > 0) fragments.push({ id: part.id, text: part.text.slice(0, from) });
      fragments.push({ id: id(), text: part.text.slice(from, to), assignment: {
        ...(projection.removedPrefixes?.length ? { removedPrefixes: projection.removedPrefixes } : {}),
        cueId: cue.id, proof: { draftId: draft.id, cue: cueSnapshot(updatedCue), style: styleSnapshot(document, updatedCue) }, text: chosen, styleId: updatedCue.style_id, startMs: cue.start_ms, endMs: cue.end_ms,
      } });
      if (to < part.text.length) fragments.push({ id: id(), text: part.text.slice(to) });
    } else fragments.push(part);
    offset = next;
  }
  // Follow forward from this selection, never rewind over leftover punctuation.
  const bodySource = rules === undefined ? text : txtSpeakerBodySource(text);
  let position = 0;
  let reading: TxtFillingDraft['reading'] = null;
  for (const part of fragments) {
    if (!reading && !part.assignment && position + part.text.length > end) {
      const from = Math.max(0, end - position);
      const match = /[^\p{P}\p{Z}\s]/u.exec(bodySource.slice(position + from, position + part.text.length));
      if (match) reading = { fragmentId: part.id, offset: from + match.index };
    }
    position += part.text.length;
  }
  let nextDraft: TxtFillingDraft = { ...draft, fragments, targetIndex: draft.targetIndex + (old ? 0 : 1), reading, lastTargetId: cue.id };
  if (draft.currentTarget !== undefined) {
    const ordered = orderCues(document.cues);
    const assignedIds = new Set(fragments.flatMap(part => part.assignment ? [part.assignment.cueId] : []));
    const next = ordered.slice(ordered.findIndex(item => item.id === cue.id) + 1)
      .find(item => !item.text.trim() && !assignedIds.has(item.id));
    nextDraft = next ? retargetTxtFilling(document, nextDraft, next.id) : { ...nextDraft, currentTarget: null };
  }
  // Repeating the exact allocation is navigation only, preserving history/redo.
  if (unchanged) nextDraft = { ...nextDraft, fragments: draft.fragments, reading: draft.reading };
  return {
    changed: !unchanged,
    document: updatedCue === cue ? document : { ...document, cues: document.cues.map(item => item.id === cue.id ? updatedCue : item) },
    draft: nextDraft,
  };
}
export function editTxtFragment(draft: TxtFillingDraft, fragmentId: string, text: string): TxtFillingDraft {
  const fragment = draft.fragments.find(part => part.id === fragmentId);
  if (!fragment || fragment.assignment) throw new FillingError('assigned');
  if (text === fragment.text) return draft;
  return { ...draft, fragments: draft.fragments.map(part => part === fragment ? { ...part, text } : part),
    reading: draft.reading?.fragmentId === fragmentId ? { fragmentId, offset: Math.min(draft.reading.offset, text.length) } : draft.reading };
}
export function txtAssociation(part: TxtFragment, cue: Cue | undefined): 'filled' | 'changed' | 'deleted' {
  const a = part.assignment;
  if (!a) return 'filled';
  if (!cue || cue.id !== a.cueId) return 'deleted';
  return !a.proof?.invalidated && cue.text === a.text && cue.style_id === a.styleId && cue.start_ms === a.startMs && cue.end_ms === a.endMs ? 'filled' : 'changed';
}

/** Count actual unfilled content, excluding role markers left outside body selections. */
export function txtRemainingFragments(draft: TxtFillingDraft, recognizeSpeakers = false) {
  const source = draft.fragments.map(part => part.text).join('');
  const body = recognizeSpeakers ? txtSpeakerBodySource(source) : source;
  let offset = 0, count = 0;
  for (const part of draft.fragments) {
    if (!part.assignment && hasBody(body.slice(offset, offset + part.text.length))) count++;
    offset += part.text.length;
  }
  return count;
}
