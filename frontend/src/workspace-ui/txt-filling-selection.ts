import type { TxtFillingDraft } from '../contracts/txt-filling';

/** DOM Range offsets are UTF-16, matching draft fragment offsets (including emoji).
 * Range.toString handles text nodes inside marks without counting UI chrome. */
export function txtSelectionOffsets(root: HTMLElement | null, selection: Selection | null): { start: number; end: number } | null {
  if (!root || !selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const prefix = root.ownerDocument.createRange();
  prefix.selectNodeContents(root);
  prefix.setEnd(range.startContainer, range.startOffset);
  return { start: prefix.toString().length, end: prefix.toString().length + range.toString().length };
}

export interface TxtFragmentSelection {
  fragmentId: string;
  start: number;
  end: number;
  direction: 'forward' | 'backward';
}

/** Native textarea values normalize CRLF/CR to LF; source fragments stay verbatim. */
export function txtTextareaOffset(text: string, sourceOffset: number): number {
  return text.slice(0, sourceOffset).replace(/\r\n?/g, '\n').length;
}

export function txtSourceOffset(text: string, textareaOffset: number): number {
  let sourceOffset = 0;
  for (let offset = 0; offset < textareaOffset && sourceOffset < text.length; offset++, sourceOffset++) {
    if (text[sourceOffset] === '\r' && text[sourceOffset + 1] === '\n') sourceOffset++;
  }
  return sourceOffset;
}

/** Editing is confined to one fragment; collapsed native carets are valid too. */
export function txtFragmentSelection(root: HTMLElement, selection: Selection | null): TxtFragmentSelection | null {
  if (!selection || selection.rangeCount !== 1) return null;
  const range = selection.getRangeAt(0);
  const element = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  const part = element?.closest<HTMLElement>('[data-fragment-id]');
  if (!part || !root.contains(part) || !part.contains(range.endContainer)) return null;
  const prefix = root.ownerDocument.createRange();
  prefix.selectNodeContents(part);
  prefix.setEnd(range.startContainer, range.startOffset);
  return { fragmentId: part.dataset.fragmentId!, start: prefix.toString().length,
    end: prefix.toString().length + range.toString().length,
    direction: selection.anchorNode === range.endContainer && selection.anchorOffset === range.endOffset ? 'backward' : 'forward' };
}

export function restoreTxtFragmentSelection(root: HTMLElement, saved: TxtFragmentSelection) {
  const part = root.querySelector<HTMLElement>(`[data-fragment-id="${CSS.escape(saved.fragmentId)}"]`);
  if (!part) return;
  // Empty fragments use the element boundary without mutating React's children.
  const text = part.firstChild ?? part;
  const start = Math.min(saved.start, text.textContent?.length ?? 0), end = Math.min(saved.end, text.textContent?.length ?? 0);
  root.ownerDocument.getSelection()?.setBaseAndExtent(text, saved.direction === 'backward' ? end : start,
    text, saved.direction === 'backward' ? start : end);
}

/** Keep the anchor in view with two lines of context; only scroll the TXT viewport. */
export function txtReadingViewport(root: HTMLElement, fragmentId: string, offset: number): number {
  const part = root.querySelector<HTMLElement>(`[data-fragment-id="${CSS.escape(fragmentId)}"]`);
  const text = part?.firstChild;
  if (!text || text.nodeType !== Node.TEXT_NODE) return root.scrollTop;
  const range = root.ownerDocument.createRange(), length = text.textContent?.length ?? 0;
  range.setStart(text, Math.min(offset, length));
  range.setEnd(text, Math.min(offset + 1, length));
  const rect = range.getBoundingClientRect(), viewport = root.getBoundingClientRect();
  if (rect.top >= viewport.top && rect.bottom <= viewport.bottom) return root.scrollTop;
  return Math.max(0, Math.min(root.scrollHeight - root.clientHeight, root.scrollTop + rect.top - viewport.top - 48));
}

/** Selection is optional: prefer the remembered unfilled block, then G's reading anchor, then the first free block. */
export function txtEditingSelection(draft: TxtFillingDraft, remembered: TxtFragmentSelection | null): TxtFragmentSelection | null {
  const saved = remembered && draft.fragments.find(part => part.id === remembered.fragmentId && !part.assignment);
  if (saved) return { ...remembered, fragmentId: saved.id,
    start: Math.min(remembered.start, saved.text.length), end: Math.min(remembered.end, saved.text.length) };
  const anchor = draft.reading;
  const reading = anchor && draft.fragments.find(part => part.id === anchor.fragmentId && !part.assignment);
  const part = reading || draft.fragments.find(part => !part.assignment);
  if (!part) return null;
  const offset = reading && anchor ? Math.min(anchor.offset, part.text.length) : 0;
  return { fragmentId: part.id, start: offset, end: offset, direction: 'forward' };
}
