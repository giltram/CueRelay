import type { SpeakerRules } from '../contracts/speaker-rules';
import { SpeakerSelectionError } from '../subtitle-model/txt-speakers';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { Cue } from '../contracts/subtitles';
import { exportAss } from '../project-data/ass-api';
import { readTranslationFile } from '../project-data/subtitle-api';
import { checkTxtRelease, createTxtFilling, currentTxtTarget, editTxtFragment, FillingError, prepareTxtFill, prepareTxtRelease, retargetTxtFilling, txtAuditionTarget, txtCurrentTarget, type TxtReleaseDecision } from '../subtitle-model/txt-filling';
import { msg } from '../i18n';
import { useMessageState } from '../i18n/react';
import type { EditState } from './edit-history';
import { allowsShortcutFocus, isShortcutSuppressed } from '../media/playback';
import { timingShortcut, type ShortcutOverrides } from './timing-shortcuts';
import { txtReadingViewport, txtSelectionOffsets, type TxtFragmentSelection } from './txt-filling-selection';

interface Options {
  selected?: Cue;
  speakerRules?: SpeakerRules;
  current: () => EditState;
  edit: (state: EditState, inputKey?: string) => void;
  navigate: (state: EditState) => void;
  blocked: boolean;
  finish: () => void;
  travel: (direction: 'undo' | 'redo') => void;
  active: boolean;
  pending: RefObject<boolean>;
  onBusy: (value: boolean) => void;
  play: (cue: Cue) => Promise<void>;
  stop: () => void;
}
export const fillingErrorKeys = {
  unproven: 'workspaceUi.fillingUnproven', modified: 'workspaceUi.fillingModified',
  selection: 'workspaceUi.fillingSelection', assigned: 'workspaceUi.fillingAssigned',
  finished: 'workspaceUi.fillingFinished', 'linked-target': 'workspaceUi.fillingLinkedTarget', target: 'workspaceUi.fillingTarget', nonempty: 'workspaceUi.fillingNonempty', source: 'workspaceUi.fillingSource',
} as const;

/** Owns mode/UI lifetime, never the document or a second persistence store. */
export function useTxtFilling(options: Options) {
  const [enabled, setEnabled] = useState(false);
  const [startCueId, setStartCueId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useMessageState('');
  // Entry errors describe the ordinary editor target. In-mode errors belong to the TXT session.
  const hasText = Boolean(options.selected?.text.trim());
  useEffect(() => { if (!enabled) setError(''); }, [enabled, options.selected?.id, hasText]);
  const root = useRef<HTMLDivElement>(null);
  const historyTravel = useRef<'undo' | 'redo' | null>(null);
  const releasedSelection = useRef<TxtFragmentSelection | null>(null);
  const opening = useRef<EditState | null>(null);
  const available = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const lifecycle = useRef(0);
  const opts = useRef(options); opts.current = options;
  useLayoutEffect(() => {
    available.current = options.active && enabled && window.document.visibilityState !== 'hidden';
    lifecycle.current++;
    if (!available.current) { controller.current?.abort(); setEditing(null); opts.current.stop(); }
    return () => { available.current = false; lifecycle.current++; controller.current?.abort(); };
  }, [options.active, enabled]);
  useEffect(() => {
    const changed = () => {
      available.current = opts.current.active && enabled && window.document.visibilityState !== 'hidden';
      if (!available.current) { lifecycle.current++; controller.current?.abort(); setEditing(null); opts.current.stop(); }
    };
    window.document.addEventListener('visibilitychange', changed);
    return () => window.document.removeEventListener('visibilitychange', changed);
  }, [enabled]);
  useEffect(() => () => { controller.current?.abort(); }, []);
  function fail(error: unknown) { setError(error instanceof SpeakerSelectionError ? msg(`speakerRules.${error.reason}`, error.params) : error instanceof FillingError ? msg(fillingErrorKeys[error.reason]) : error instanceof Error ? error : msg('workspaceUi.fillingFailed')); }
  function enter(replace = false) {
    if (!opts.current.active || opts.current.blocked || opts.current.pending.current) return;
    try {
      const before = opts.current.current();
      if (!before.document) return;
      const cue = before.document.cues.find(cue => cue.id === before.selectedId);
      if (!before.txtFilling || replace) {
        if (!cue) throw new FillingError('target');
        if (cue.text.trim()) { setError(msg('workspaceUi.fillingChooseEmptyLine')); return; }
        opening.current = before;
      } else {
        // Refresh leaves ordinary selection empty. Resume the saved TXT destination until
        // the user explicitly selects another row; deleted destinations remain unselected.
        const previousTarget = txtCurrentTarget(before.txtFilling);
        const target = cue ?? before.document.cues.find(cue => cue.id === previousTarget?.cueId);
        opts.current.navigate({ ...before, txtFilling: retargetTxtFilling(before.document, before.txtFilling, target?.id ?? null) });
      }
      setStartCueId(cue?.id ?? null);
      setChoosing(!before.txtFilling || replace);
      setError(''); setEnabled(true); setEditing(null); opts.current.finish(); opts.current.stop();
    } catch (error) { fail(error); }
  }
  function exit() {
    lifecycle.current++; controller.current?.abort(); setEnabled(false); setEditing(null); setError('');
    opts.current.finish(); opts.current.stop();
  }
  async function open(file: File) {
    if (!available.current || opts.current.blocked || opts.current.pending.current) return;
    const before = opts.current.current(), epoch = lifecycle.current;
    try {
      const source = await readTranslationFile(file);
      if (!available.current || epoch !== lifecycle.current || opts.current.current() !== before) return;
      const draft = createTxtFilling(before.document!, (opening.current ?? before).selectedId, source, () => crypto.randomUUID());
      opts.current.edit({ ...before, txtFilling: draft });
      setChoosing(false);
      setError('');
    } catch (error) { if (available.current && epoch === lifecycle.current) fail(error); }
  }
  async function applyAssignment(release?: TxtReleaseDecision) {
    if (!available.current || opts.current.blocked || opts.current.pending.current || editing || choosing) return;
    const before = opts.current.current(), epoch = lifecycle.current;
    const validation = new AbortController();
    const rules = opts.current.speakerRules;
    try {
      const { document, txtFilling } = before;
      if (!document || !txtFilling) throw new FillingError('source');
      let operation;
      let selection: TxtFragmentSelection | null = null;
      if (release) {
        operation = prepareTxtRelease(document, txtFilling, release);
        selection = { ...operation.range, direction: 'forward' };
      } else {
        currentTxtTarget(txtFilling, document);
        const offsets = txtSelectionOffsets(root.current, window.getSelection());
        if (!offsets) throw new FillingError('selection');
        operation = prepareTxtFill(document, txtFilling, offsets.start, offsets.end, () => crypto.randomUUID(), rules?.rules);
      }
      // Source-only unlink has no ASS candidate. All G operations and withdrawals
      // use the same validation and immutable-state/lifecycle acceptance boundary.
      if (release?.kind !== 'unlink') {
        controller.current = validation;
        opts.current.pending.current = true; opts.current.onBusy(true);
        await exportAss(operation.document, validation.signal);
      }
      if (!available.current || !opts.current.active || epoch !== lifecycle.current || validation.signal.aborted || opts.current.current() !== before) return;
      if (!release && opts.current.speakerRules !== rules) { setError(msg('speakerRules.rulesChanged')); return; }
      if (release) checkTxtRelease(document, txtFilling, release);
      else currentTxtTarget(txtFilling, document);
      // The release changes marks, but the source text and its offsets are
      // identical. Capture the intended scroll for redo while the old mark exists.
      const nextDraft = release && root.current ? { ...operation.draft,
        viewportTop: txtReadingViewport(root.current, release.fragmentId, 0) } : operation.draft;
      const next = { ...before, document: operation.document, txtFilling: nextDraft };
      releasedSelection.current = selection;
      if (operation.changed) opts.current.edit(next);
      else opts.current.navigate(next);
      if (!selection) window.getSelection()?.removeAllRanges();
      opts.current.stop(); setError('');
    } catch (error) {
      if (available.current && epoch === lifecycle.current && opts.current.current() === before && !validation.signal.aborted) fail(error);
    } finally {
      if (controller.current === validation) { controller.current = null; opts.current.pending.current = false; opts.current.onBusy(false); }
    }
  }
  function update(fragmentId: string, text: string) {
    if (!available.current || opts.current.blocked || opts.current.pending.current) return;
    const before = opts.current.current();
    if (!before.txtFilling) return;
    opts.current.edit({ ...before, txtFilling: editTxtFragment(before.txtFilling, fragmentId, text) }, `txt:${fragmentId}`);
  }
  function selectTarget(cueId: string) {
    if (!available.current || opts.current.blocked || opts.current.pending.current) return;
    const before = opts.current.current();
    if (!before.document) return;
    const cueExists = before.document.cues.some(cue => cue.id === cueId);
    if (choosing || !before.txtFilling) {
      if (!cueExists) return;
      opening.current = { ...before, selectedId: cueId };
      setStartCueId(cueId);
    } else {
      try { opts.current.navigate({ ...before, txtFilling: retargetTxtFilling(before.document, before.txtFilling, cueId) }); }
      catch (error) { fail(error); return; }
      if (!cueExists && root.current) {
        const source = before.txtFilling.fragments.find(part => part.assignment?.cueId === cueId);
        if (source) root.current.scrollTop = txtReadingViewport(root.current, source.id, 0);
      }
    }
    opts.current.stop(); setError(''); window.getSelection()?.removeAllRanges();
  }
  function rememberViewport(top: number) {
    if (!available.current || opts.current.pending.current || !Number.isFinite(top)) return;
    const before = opts.current.current();
    if (!before.txtFilling || before.txtFilling.viewportTop === top) return;
    opts.current.navigate({ ...before, txtFilling: { ...before.txtFilling, viewportTop: Math.max(0, top) } });
  }
  function endEditing() { setEditing(null); opts.current.finish(); }
  function keydown(event: KeyboardEvent, composing: boolean, overrides: ShortcutOverrides) {
    if (!enabled) return false;
    if (event.target instanceof Element && event.target.closest('dialog, [role="dialog"], form, [data-cue-qc], [data-glossary], [data-reference-subtitles], [data-reference-toggle], [data-workspace-drafts]')) return true;
    if (event.repeat && (event.code === 'KeyG' || event.code === 'Space') && !editing
      && available.current && allowsShortcutFocus({ ...event, target: event.target, code: event.code, repeat: false,
        ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, shiftKey: event.shiftKey,
        isComposing: event.isComposing, keyCode: event.keyCode }, composing)) event.preventDefault();
    // Mode owns dispatch: no ordinary timing, append, row commands or text-focus bindings leak through.
    if (!available.current || opts.current.blocked || opts.current.pending.current || choosing || editing || isShortcutSuppressed(event, composing)) return true;
    if (!allowsShortcutFocus(event, composing)) return true;
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    if (plain && (event.code === 'KeyG' || event.code === 'Space')) {
      event.preventDefault();
      if (event.code === 'KeyG') void applyAssignment();
      else {
        const state = opts.current.current();
        try {
          if (!state.txtFilling || !state.document) throw new FillingError('source');
          const cue = txtAuditionTarget(state.txtFilling, state.document);
          setError('');
          const epoch = lifecycle.current;
          void opts.current.play(cue).catch(error => { if (available.current && epoch === lifecycle.current) fail(error); });
        } catch (error) { fail(error); }
      }
    } else {
      const command = timingShortcut(event, composing, overrides);
      if (command === 'undo' || command === 'redo') {
        event.preventDefault(); opts.current.stop();
        const previous = opts.current.current().txtFilling;
        opts.current.travel(command);
        if (previous !== opts.current.current().txtFilling) historyTravel.current = command;
        setError('');
      }
    }
    return true;
  }
  return { speakerRules: options.speakerRules, enabled, choosing, startCueId, selectTarget, editing, error, root, enter, exit, open, applyAssignment, releasedSelection, historyTravel, update, rememberViewport, endEditing, keydown,
    beginEditing: (id: string) => {
      const part = opts.current.current().txtFilling?.fragments.find(part => part.id === id);
      if (available.current && !opts.current.blocked && !opts.current.pending.current && part && !part.assignment) {
        opts.current.finish(); setEditing(id); setError('');
        return true;
      }
      return false;
    } };
}
