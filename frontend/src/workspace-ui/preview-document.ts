import { describe } from "../contracts/messages";
import type { AssDocument } from '../contracts/subtitles';
import { parseTime, validateInterval } from '../media/playback';
import type { CueTimingDraft } from '../contracts/timing-draft';
import { applyTimingDrafts } from './linked-boundaries';

/** Project a valid timing draft for rendering; never commit it to the editor. */
export function previewDocument(document: AssDocument | null, selectedId: string | null, start: string, end: string, linkedTiming?: readonly CueTimingDraft[]) {
  if (!document || !selectedId || !document.cues.some(cue => cue.id === selectedId)) return { document };
  try {
    const start_ms = parseTime(start), end_ms = parseTime(end);
    validateInterval(start_ms, end_ms);
    return { document: applyTimingDrafts(document, [...(linkedTiming ?? []), { cueId: selectedId, startMs: start_ms, endMs: end_ms }]) };
  } catch {
    return { document, warning: describe("workspaceUi.invalidTimeDraftPreviewUsesTheOriginalLine", "时间草稿无效，预览使用字幕行原有时间。") };
  }
}
