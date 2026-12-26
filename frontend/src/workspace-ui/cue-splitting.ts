import { describe, MessageError } from '../contracts/messages';
import type { SplitRequest } from '../contracts/subtitles';
import { parseTime, snapTime } from '../media/playback';
import type { EditState } from './edit-history';
import { applyTimingDrafts } from './linked-boundaries';

export type SplitMode = SplitRequest['mode'];
export interface SplitCursor { cueId: string; text: string; epoch: number; position: number }

/** Map a native textarea caret to the codec's raw ASS UTF-16 contract. */
export function splitCursor(cueId: string, text: string, epoch: number,
  input: { value: string; selectionStart: number; selectionEnd: number }): SplitCursor | null {
  if (input.selectionStart !== input.selectionEnd || input.value.replace(/\r?\n/g, '\\N') !== text) return null;
  return { cueId, text, epoch, position: input.value.slice(0, input.selectionStart).replace(/\r?\n/g, '\\N').length };
}

/** Freeze displayed timing, including linked drafts, without editing any state. */
export function prepareCueSplit(state: EditState, mode: SplitMode, position: number | null, seconds: number): SplitRequest {
  const document = state.document, selected = document?.cues.find(cue => cue.id === state.selectedId);
  if (!document || !selected) throw new MessageError(describe('workspaceUi.selectASubtitleLineFirst', '请先选择一条字幕行'));
  const snapshot = applyTimingDrafts(document, [...(state.linkedTiming ?? []),
    { cueId: selected.id, startMs: parseTime(state.startText), endMs: parseTime(state.endText) }]);
  const target = { document: snapshot, cue_id: selected.id };
  if (mode === 'smart') {
    const split_at = snapTime(seconds);
    const cue = snapshot.cues.find(cue => cue.id === selected.id)!;
    if (!Number.isFinite(split_at) || !(cue.start_ms < split_at && split_at < cue.end_ms)) {
      throw new MessageError(describe('server.theSplitPointMustBeStrictlyBetweenStartAnd', '拆分点必须严格位于入点和出点之间，时间须足够形成两条至少 10ms 的字幕。'));
    }
    return { ...target, mode, position: selected.text === '' ? null : position, split_at };
  }
  return { ...target, mode, position: mode === 'playhead' ? snapTime(seconds) : position! };
}
