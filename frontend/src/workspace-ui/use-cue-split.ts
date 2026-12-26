import { useLayoutEffect, useRef, type RefObject } from 'react';
import { describe, MessageError } from '../contracts/messages';
import type { SplitResult } from '../contracts/subtitles';
import { splitAss } from '../project-data/ass-api';
import type { EditState } from './edit-history';
import { prepareCueSplit, splitCursor, type SplitCursor, type SplitMode } from './cue-splitting';

interface Options {
  state: EditState; epoch: number; current: () => EditState;
  editor: RefObject<HTMLTextAreaElement | null>;
  pending: RefObject<boolean>; composing: RefObject<boolean>;
  active: boolean; editable: boolean; video: HTMLVideoElement | null; duration: number;
  getAuditionPosition: () => number | null; stopAudition: () => void;
  onTime: (milliseconds: number) => void; onBusy: (busy: boolean) => void;
  apply: (before: EditState, result: SplitResult, second: boolean) => void;
}

/** Owns only ephemeral caret/request state. Document, history and saved baseline
 * stay with the workbench; all modes use the same stateless codec endpoint. */
export function useCueSplit({ state, epoch, current, editor, pending, composing, active, editable,
  video, duration, getAuditionPosition, stopAudition, onTime, onBusy, apply }: Options) {
  const cue = state.document?.cues.find(cue => cue.id === state.selectedId);
  const caret = useRef<SplitCursor | null>(null);
  const preservedSelection = useRef<string | null>(null);
  if (preservedSelection.current !== state.selectedId) preservedSelection.current = null;
  const version = useRef({ id: state.selectedId, text: cue?.text, epoch });
  if (version.current.id !== state.selectedId || version.current.text !== cue?.text || version.current.epoch !== epoch) {
    caret.current = null; version.current = { id: state.selectedId, text: cue?.text, epoch };
  }
  const availability = useRef({ active, editable });
  const request = useRef<AbortController | null>(null);
  const restore = useRef<{ start: number; end: number; direction: 'forward' | 'backward' | 'none' } | null>(null);
  useLayoutEffect(() => {
    availability.current = { active, editable };
    return () => { availability.current = { active: false, editable: false }; request.current?.abort(); restore.current = null; };
  }, [active, editable]);
  useLayoutEffect(() => {
    const target = restore.current;
    if (!pending.current && target && editor.current && active && editable) {
      restore.current = null;
      editor.current.focus({ preventScroll: true });
      editor.current.setSelectionRange(target.start, target.end, target.direction);
      remember();
    }
  });
  function remember() {
    const before = current(), cue = before.document?.cues.find(cue => cue.id === before.selectedId);
    caret.current = cue && before.selectedId === state.selectedId && editor.current && !composing.current
      ? splitCursor(cue.id, cue.text, epoch, editor.current) : null;
  }
  async function split(mode: SplitMode) {
    if (pending.current || composing.current || !availability.current.active) return;
    if (!availability.current.editable) throw new MessageError(describe('workspaceUi.theProjectIsReadOnlyOrTheLocal', '项目只读或尚未验证本地片源。'));
    const before = current(), cue = before.document?.cues.find(cue => cue.id === before.selectedId);
    if (!cue) throw new MessageError(describe('workspaceUi.selectASubtitleLineFirst', '请先选择一条字幕行'));
    const input = editor.current, focused = input === window.document.activeElement;
    let position: number | null = null;
    if (mode === 'text' || mode === 'smart' && cue.text !== '') {
      if (focused) remember(); // Keyboard-time DOM positions take precedence over React events.
      if (focused && input && input.selectionStart !== input.selectionEnd) {
        throw new MessageError(describe('workspaceUi.placeATextCursorWithoutSelectingTextTo', '请选择一个文本光标位置，不能拆分选中文字。'));
      }
      const saved = caret.current;
      if (mode === 'text' && !focused || !saved || saved.cueId !== cue.id || saved.text !== cue.text || saved.epoch !== epoch) {
        throw new MessageError(describe('workspaceUi.placeTheCursorInsideTheSubtitleText', '请将光标放在字幕文本内部。'));
      }
      position = saved.position;
    }
    if (mode !== 'text' && (!video || !duration)) throw new MessageError(describe('workspaceUi.loadAPlayableVideoFirst', '请先加载可播放的视频'));
    // Read the actual displayed clock synchronously BEFORE stop/pause/network.
    const auditionPosition = mode === 'smart' ? getAuditionPosition() : null;
    const seconds = auditionPosition === null ? video?.currentTime ?? 0 : auditionPosition / 1000;
    const payload = prepareCueSplit(before, mode, position, seconds);
    const originalSelection = focused && input ? { start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection } : null;
    const stillCurrent = () => current() === before && availability.current.active && availability.current.editable && !controller.signal.aborted;
    const controller = new AbortController(); request.current = controller;
    if (mode === 'smart') {
      stopAudition(); video!.pause(); video!.currentTime = payload.mode === 'smart' ? payload.split_at / 1000 : seconds;
      onTime(video!.currentTime * 1000);
    }
    pending.current = true; onBusy(true);
    try {
      const result = await splitAss(payload, controller.signal);
      if (!stillCurrent()) return;
      preservedSelection.current = mode === 'smart' ? result.second_id : null;
      apply(before, result, mode === 'smart');
      stopAudition();
      if (mode === 'text' || mode === 'smart' && cue.text !== '') {
        const first = result.document.cues.find(cue => cue.id === result.first_id)!;
        const cursor = mode === 'smart' ? 0 : first.text.length;
        restore.current = { start: cursor, end: cursor, direction: 'none' };
      }
    } catch (error) {
      if (!stillCurrent()) return;
      restore.current = originalSelection;
      throw error;
    } finally { request.current = null; pending.current = false; onBusy(false); }
  }
  return { split, remember, preserveSelectionView: preservedSelection.current === state.selectedId && state.selectedId !== null };
}
