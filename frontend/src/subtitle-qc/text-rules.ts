import type { QcAdvisory, QcRules, QcTerm } from '../contracts/qc-rules';

export interface TextFinding { type: QcAdvisory; start: number; end: number; evidence: string; recommendation?: string; ambiguous?: boolean }
interface Projection { text: string; offsets: number[]; ends: number[]; hardSpaces: number[] }
/** Display-only projection with original UTF-16 offsets; never validates ASS syntax. */
export function qcText(text: string): Projection {
  let visible = ''; const offsets: number[] = [], ends: number[] = [], hardSpaces: number[] = [];
  for (let index = 0; index < text.length;) {
    if (text[index] === '{') {
      const end = text.indexOf('}', index + 1);
      if (end >= 0) { index = end + 1; continue; }
    }
    if (text[index] === '\r') {
      const end = index + (text[index + 1] === '\n' ? 2 : 1);
      visible += '\n'; offsets.push(index); ends.push(end); index = end; continue;
    }
    if (text[index] === '\\' && /[Nnh]/.test(text[index + 1] ?? '')) {
      // Explicit hard spaces are protected from accidental-space checks.
      if (text[index + 1] === 'h') hardSpaces.push(visible.length);
      visible += text[index + 1] === 'h' ? '\u00a0' : '\n'; offsets.push(index); ends.push(index + 2); index += 2;
    } else { visible += text[index]; offsets.push(index); ends.push(index + 1); index++; }
  }
  offsets.push(text.length);
  return { text: visible, offsets, ends, hardSpaces };
}

/** ASCII words have explicit ASCII boundaries; other literal terms match substrings. */
export function literalMatches(text: string, word: string): number[] {
  if (!word) return [];
  const result: number[] = [], asciiWord = /^[A-Za-z0-9_]+$/.test(word);
  let at = 0;
  while ((at = text.indexOf(word, at)) >= 0) {
    if (!asciiWord || (!/[A-Za-z0-9_]/.test(text[at - 1] ?? '') && !/[A-Za-z0-9_]/.test(text[at + word.length] ?? ''))) result.push(at);
    at += word.length;
  }
  return result;
}

export function checkTextRules(raw: string, rules: QcRules, terms: readonly QcTerm[]): TextFinding[] {
  const textTypes = ['edge-space', 'repeated-space', 'tab', 'invisible-character', 'redundant-break', 'unpaired-punctuation', 'mixed-punctuation', 'terminology', 'leftover'] as const;
  if (!textTypes.some(type => rules.enabled[type])) return [];
  const { text, offsets, ends, hardSpaces } = qcText(raw), result: TextFinding[] = [];
  const add = (type: QcAdvisory, start: number, length: number, recommendation?: string) => {
    if (!rules.enabled[type]) return;
    const end = ends[Math.min(text.length, start + length) - 1];
    result.push({ type, start: offsets[start], end, evidence: raw.slice(offsets[start], end), recommendation });
  };
  const spaceProjection = text.split('');
  for (const index of hardSpaces) spaceProjection[index] = '\0';
  const spaces = spaceProjection.join('');
  const scan = (type: QcAdvisory, pattern: RegExp, input = text) => { if (!rules.enabled[type]) return; for (const match of input.matchAll(pattern)) add(type, match.index, match[0].length); };
  scan('edge-space', /^[ \u00a0\u3000]+|[ \u00a0\u3000]+$/gmu, spaces);
  scan('repeated-space', /[ \u00a0\u3000]{2,}/gu, spaces);
  scan('tab', /\t/gu);
  scan('invisible-character', /[\u200b\u2060\ufeff]/gu);
  scan('redundant-break', /^\n+|\n+$|(?<=\n)\n+/gu);
  const hasUrl = /(?:https?:\/\/|www\.)/i.test(text);
  if (rules.enabled['unpaired-punctuation'] && !hasUrl) {
    const pairs = new Map(rules.punctuationPairs.map(pair => [...pair] as [string, string]));
    const closing = new Set(pairs.values());
    const stack: { character: string; index: number }[] = [];
    const quotes = new Map<string, number>();
    let index = 0;
    for (const character of text) {
      const i = index;
      index += character.length;
      if (pairs.get(character) === character) {
        // A bare quote after a digit commonly denotes inches; closing quotes still pair.
        if (quotes.has(character)) quotes.delete(character);
        else if (character !== '"' || !/[0-9]/.test(text[i - 1] ?? '')) quotes.set(character, i);
        continue;
      }
      if (pairs.has(character)) stack.push({ character, index: i });
      else if (closing.has(character)) {
        if (stack.length && pairs.get(stack[stack.length - 1].character) === character) stack.pop();
        else add('unpaired-punctuation', i, character.length);
      }
    }
    for (const item of stack) add('unpaired-punctuation', item.index, item.character.length);
    for (const [character, at] of quotes) add('unpaired-punctuation', at, character.length);
  }
  if (rules.enabled['mixed-punctuation'] && !hasUrl) {
    const full: Record<string, string> = { ',': '，', ';': '；', ':': '：', '!': '！', '?': '？' };
    for (let i = 0; i < text.length; i++) {
      if (full[text[i]] && text.includes(full[text[i]]) && /\p{Script=Han}/u.test((text[i - 1] ?? '') + (text[i + 1] ?? ''))) add('mixed-punctuation', i, 1, full[text[i]]);
    }
  }
  if (rules.enabled.leftover) for (const word of rules.leftoverKeywords) for (const at of literalMatches(text, word)) add('leftover', at, word.length);
  if (rules.enabled.terminology) {
    const translations = new Map<string, Set<string>>();
    for (const term of terms) for (const word of term.non_recommended) {
      if (!translations.has(word)) translations.set(word, new Set());
      translations.get(word)!.add(term.translation);
    }
    for (const [word, values] of translations) for (const at of literalMatches(text, word)) {
      add('terminology', at, word.length, values.size === 1 ? [...values][0] : undefined);
      if (values.size > 1) result[result.length - 1].ambiguous = true;
    }
  }
  return result;
}
