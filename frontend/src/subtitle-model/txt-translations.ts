import { describe, MessageError } from '../contracts/messages';
import type { AssDocument } from '../contracts/subtitles';
import { orderCues } from './cue-order';

export interface TranslationLine { sourceLine: number; text: string }
export interface TxtTranslations { lines: TranslationLine[]; skippedBlankLines: number }

/** Only CR/LF delimit rows. Preserve nonblank text verbatim for the ASS validator. */
export function parseTxtTranslations(source: string): TxtTranslations {
  const rows = source.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  // A final line terminator does not introduce an additional physical row.
  if (rows.at(-1) === '') rows.pop();
  const lines: TranslationLine[] = [];
  let skippedBlankLines = 0;
  rows.forEach((text, index) => {
    if (!text.trim()) { skippedBlankLines++; return; }
    if (lines.length === 5000) throw new MessageError(describe('workspaceUi.txtLineLimit', 'TXT 须包含 1–5000 行非空译文。'));
    lines.push({ sourceLine: index + 1, text });
  });
  return { lines, skippedBlankLines };
}

/** Map exactly to the selected visible rows; never overwrite text or partially apply. */
export function fillTxtTranslations(document: AssDocument, ids: readonly string[], lines: readonly TranslationLine[]): AssDocument {
  const selected = new Set(ids);
  const targets = orderCues(document.cues).filter(cue => selected.has(cue.id));
  if (!ids.length || selected.size !== ids.length || targets.length !== ids.length) {
    throw new MessageError(describe('workspaceUi.txtSelectionRequired', '请先选择要填入的空字幕行。'));
  }
  if (!lines.length || lines.length > 5000) throw new MessageError(describe('workspaceUi.txtLineLimit', 'TXT 须包含 1–5000 行非空译文。'));
  if (targets.length !== lines.length) throw new MessageError(describe('workspaceUi.txtCountMismatch', '译文有 {{lines}} 行，选中了 {{targets}} 行。请调整 TXT 或选择范围后重试，未填入任何内容。', { lines: lines.length, targets: targets.length }));
  if (targets.some(cue => cue.text.trim())) throw new MessageError(describe('workspaceUi.txtNonemptyTargets', '选中的字幕行已有文字。请仅选择空字幕行，未填入任何内容。'));
  const replacements = new Map(targets.map((cue, index) => [cue.id, { ...cue, text: lines[index].text }]));
  return { ...document, cues: document.cues.map(cue => replacements.get(cue.id) ?? cue) };
}
