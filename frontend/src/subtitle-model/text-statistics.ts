import type { QcThresholds } from '../contracts/qc-rules';
import { isEastAsianWide } from './east-asian-width';

const graphemes = new Intl.Segmenter('und', { granularity: 'grapheme' });

/** Display projection only; ASS validity is exclusively owned by the codec. */
export function visibleSubtitleText(text: string): string {
  return text.replace(/\{[^}]*\}/g, '').replace(/\\[Nnh]/g, ' ');
}

/** Preserve the table's Aegisub-style count: graphemes, excluding space/punctuation. */
export function subtitleCharacterCount(text: string): number {
  let count = 0;
  for (const { segment } of graphemes.segment(visibleSubtitleText(text))) {
    if (!/^[\p{White_Space}\p{P}]/u.test(segment)) count++;
  }
  return count;
}

export interface SubtitleLineLength {
  lineNumber: number;
  fullWidthCharacters: number;
  halfWidthCharacters: number;
  weightedLength: number;
}

/** Approximate layout length only; never use these weights for CPS. */
export function subtitleLineLengths(text: string, weights: Pick<QcThresholds, 'fullWidthCharacterWeight' | 'halfWidthCharacterWeight'>): SubtitleLineLength[] {
  const visible = text.replace(/\{[^}]*\}/g, '').replace(/\\[Nn]/g, '\n').replace(/\\h/g, '\u00a0');
  return visible.split(/\r\n|[\r\n]/).map((line, index) => {
    let fullWidthCharacters = 0, halfWidthCharacters = 0;
    for (const { segment } of graphemes.segment(line)) {
      // Marks and formatting controls contribute only through their base cluster.
      const bases = [...segment].filter(character => !/[\p{M}\p{Cf}\p{Cc}]/u.test(character));
      if (!bases.length && segment !== '\t') continue;
      const emoji = /\p{Emoji_Presentation}/u.test(segment)
        || /\p{Extended_Pictographic}.*\uFE0F/u.test(segment) || /[0-9#*]\uFE0F?\u20E3/u.test(segment);
      if (emoji || bases.some(character => isEastAsianWide(character.codePointAt(0)!))) fullWidthCharacters++;
      else halfWidthCharacters++;
    }
    // Weights have two decimal places; round once to avoid floating point boundary warnings.
    const weightedLength = Math.round((fullWidthCharacters * weights.fullWidthCharacterWeight
      + halfWidthCharacters * weights.halfWidthCharacterWeight) * 100) / 100;
    return { lineNumber: index + 1, fullWidthCharacters, halfWidthCharacters, weightedLength };
  });
}
