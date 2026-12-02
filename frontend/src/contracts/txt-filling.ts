/** Personal local recovery data. Never part of the server ASS document DTO. */
export interface TxtTarget { cueId: string; startMs: number; endMs: number }
export interface TxtAssignment {
  cueId: string;
  /** Absent in legacy records: those keep their marks but cannot overwrite. */
  proof?: { draftId: string; cue: string; style: string; invalidated?: true };
  /** ASS body; source CR/LF remain verbatim in TxtFragment.text. */
  text: string;
  styleId: string;
  startMs: number;
  endMs: number;
}
export interface TxtFragment { id: string; text: string; assignment?: TxtAssignment }
/** Shared by fill preparation and local recovery validation. */
export function txtSourceToCueText(text: string): string {
  return text.replace(/\r\n|\r|\n/g, '\\N');
}
export interface TxtFillingDraft {
  version: 1;
  id: string;
  originalText: string;
  fragments: readonly TxtFragment[];
  /** Timing snapshots for linked/current cues, not a frozen selection range. */
  targets: readonly TxtTarget[];
  /** Number of assigned fragments; independent of the current destination. */
  targetIndex: number;
  /** Undefined only in legacy fixed-range drafts. Null means no current cue (exhausted or released deleted target). */
  currentTarget?: TxtTarget | null;
  lastTargetId?: string;
  /** Personal text viewport, independent of unfilled-body navigation. */
  viewportTop?: number;
  /** A stable unfilled fragment and UTF-16 offset, separate from completion. */
  reading: { fragmentId: string; offset: number } | null;
}
