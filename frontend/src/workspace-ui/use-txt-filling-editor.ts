import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { TxtFillingDraft } from '../contracts/txt-filling';
import { restoreTxtFragmentSelection, txtEditingSelection, txtFragmentSelection, txtSourceOffset, txtTextareaOffset, type TxtFragmentSelection } from './txt-filling-selection';

interface Options {
  draft?: TxtFillingDraft;
  root: RefObject<HTMLDivElement | null>;
  editing: string | null;
  disabled: boolean;
  beginEditing: (id: string) => boolean;
  endEditing: () => void;
}

/** Transient source-edit target and DOM handoff. Nothing here changes a draft or history. */
export function useTxtFillingEditor({ draft, root, editing, disabled, beginEditing, endEditing }: Options) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const remembered = useRef<{ draftId: string; reading: TxtFillingDraft['reading']; selection: TxtFragmentSelection } | null>(null);
  const transfer = useRef<{ selection: TxtFragmentSelection; scrollTop: number; reveal: boolean } | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  function remember(selection: TxtFragmentSelection | null) {
    if (!draft || !selection || !draft.fragments.some(part => part.id === selection.fragmentId && !part.assignment)) return;
    remembered.current = { draftId: draft.id, reading: draft.reading, selection };
    setUnavailable(false);
  }
  function textareaSelection(): TxtFragmentSelection | null {
    const input = editor.current, part = draft?.fragments.find(part => part.id === editing);
    return input && part ? { fragmentId: part.id,
      start: txtSourceOffset(part.text, input.selectionStart), end: txtSourceOffset(part.text, input.selectionEnd),
      direction: input.selectionDirection === 'backward' ? 'backward' : 'forward' } : null;
  }
  function rememberSelection(target: EventTarget | null) {
    if (!root.current || editing) return;
    const selection = txtFragmentSelection(root.current, window.getSelection());
    const part = target instanceof Element ? target.closest<HTMLElement>('[data-fragment-id]') : null;
    // A drag across protected text still remembers the unfilled block where it ends.
    const editableSelection = selection && draft?.fragments.some(part => part.id === selection.fragmentId && !part.assignment) ? selection : null;
    remember(editableSelection ?? (part && root.current.contains(part)
      ? { fragmentId: part.dataset.fragmentId!, start: 0, end: 0, direction: 'forward' } : null));
  }
  function blur() { remember(textareaSelection()); endEditing(); }

  useLayoutEffect(() => {
    const viewport = root.current, pending = transfer.current;
    if (!viewport || !pending) return;
    transfer.current = null;
    const input = editor.current;
    if (editing && input) {
      input.focus({ preventScroll: true });
      const text = draft?.fragments.find(part => part.id === editing)?.text ?? '';
      input.setSelectionRange(txtTextareaOffset(text, pending.selection.start), txtTextareaOffset(text, pending.selection.end), pending.selection.direction);
    } else {
      viewport.focus({ preventScroll: true });
      restoreTxtFragmentSelection(viewport, pending.selection);
    }
    viewport.scrollTop = pending.scrollTop;
    if (pending.reveal && input) {
      const bounds = viewport.getBoundingClientRect(), rect = input.getBoundingClientRect();
      if (rect.bottom < bounds.top || rect.top > bounds.bottom) viewport.scrollTop += rect.top - bounds.top - 12;
    }
  }, [editing, draft, root]);

  /** Called only by the workbench's keyboard dispatcher, before ordinary timing shortcuts. */
  function keydown(event: KeyboardEvent, composing: boolean): boolean {
    const tab = event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
    const escape = event.key === 'Escape' && event.target === editor.current && Boolean(editing);
    if ((!tab && !escape) || disabled || !draft || !root.current || event.defaultPrevented
      || composing || event.isComposing || event.keyCode === 229) return false;
    const target = event.target;
    if (target instanceof Element && (target.closest('dialog, [role="dialog"]')
      || target !== editor.current && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]'))) return false;
    event.preventDefault();
    if (event.repeat) return true;
    if (editing) {
      const selection = textareaSelection();
      if (selection) {
        remember(selection);
        transfer.current = { selection, scrollTop: root.current.scrollTop, reveal: false };
      }
      endEditing();
    } else {
      // Only a caret/selection in the source can update the remembered target.
      // Other controls may replace the browser Selection without changing our edit target.
      const fromSource = target instanceof Node && root.current.contains(target);
      if (fromSource) rememberSelection(null);
      const saved = remembered.current;
      const selection = txtEditingSelection(draft, saved?.draftId === draft.id && saved.reading === draft.reading ? saved.selection : null);
      if (!selection) { setUnavailable(true); return true; }
      remember(selection);
      transfer.current = { selection, scrollTop: root.current.scrollTop, reveal: !fromSource };
      if (!beginEditing(selection.fragmentId)) transfer.current = null;
    }
    return true;
  }
  return { editor, keydown, rememberSelection, blur,
    unavailable: unavailable && !draft?.fragments.some(part => !part.assignment) };
}
