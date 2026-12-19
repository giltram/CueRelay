import type { TxtFillingDraft } from '../contracts/txt-filling';
import type { AssDocument } from '../contracts/subtitles';
import type { CueTimingDraft } from '../contracts/timing-draft';

export interface TimingDraft {
  cueId: string | null;
  startText: string;
  endText: string;
  unselectedEndMs?: number;
  linkedTiming?: readonly CueTimingDraft[];
}

export interface DraftContent {
  document: AssDocument;
  txtFilling?: TxtFillingDraft;
  timing: TimingDraft | null;
  baseRevision: number | null;
  /** Unchanged local baseline accompanying raw timing or a personal TXT draft. */
  localTimingOnly?: true;
}

export interface WorkspaceDraft extends DraftContent {
  id: string;
  scope: string;
  tabId: string;
  version: string;
  updatedAt: number;
  schemaVersion: 1;
}

export function draftScope(userId: number, organizationId?: number, projectId?: number): string {
  return JSON.stringify([userId, organizationId ?? null, projectId ?? null]);
}

export function sameDraftContent(a: DraftContent | null, b: DraftContent | null): boolean {
  return a === b || Boolean(a && b && a.document === b.document && a.txtFilling === b.txtFilling && a.baseRevision === b.baseRevision
    && a.localTimingOnly === b.localTimingOnly
    && a.timing?.cueId === b.timing?.cueId && a.timing?.startText === b.timing?.startText
    && a.timing?.endText === b.timing?.endText
    && a.timing?.unselectedEndMs === b.timing?.unselectedEndMs
    && a.timing?.linkedTiming === b.timing?.linkedTiming);
}
