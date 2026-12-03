import { speakerPrefix } from './speaker-rules';
/** Personal local recovery data. Never part of the server ASS document DTO. */
export interface TxtTarget { cueId: string; startMs: number; endMs: number }
export interface TxtPrefixRange { start: number; end: number }
export interface TxtAssignment {
  /** Exact source ranges omitted from the resulting body; absent in legacy drafts. */
  removedPrefixes?: TxtPrefixRange[];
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
export function validTxtPrefixes(text: string, ranges: unknown): ranges is TxtPrefixRange[] {
  if (!Array.isArray(ranges) || ranges.length > 5000) return false;
  let previousEnd = 0;
  return ranges.every(range => {
    if (!range || !Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < previousEnd
      || range.start < 0 || range.end <= range.start || range.end > text.length
      || range.start > 0 && !/[\r\n]/.test(text[range.start - 1])) return false;
    const match = speakerPrefix.exec(text.slice(range.start));
    previousEnd = range.end;
    return Boolean(match && range.start + match[0].length === range.end);
  });
}
export function txtSourceToCueText(text: string, ranges: readonly TxtPrefixRange[] = []): string {
  let body = '', offset = 0;
  for (const range of ranges) { body += text.slice(offset, range.start); offset = range.end; }
  return (body + text.slice(offset)).replace(/\r\n|\r|\n/g, '\\N');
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
