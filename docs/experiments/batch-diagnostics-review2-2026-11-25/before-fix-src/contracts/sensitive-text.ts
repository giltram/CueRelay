/** Shared text-only rules. No recorder, workspace or model dependency.
 * Quoted assignments also match an unterminated prefix: callers may bound input
 * before scanning, without exposing the remainder of a cut quoted credential. */
const rules: readonly [RegExp, string][] = [
  [/\b(?:Bearer|Basic)\s+[^\s,;]+/gi, '[credential]'],
  [/\b(password|passwd|cookie|session(?:[_-]?id)?|csrf(?:[_-]?token)?|authorization|api[ _-]?key|lease[ _-]?token|token)\b\s*[=:]\s*(?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^\s,;]+)/gi, '$1=[redacted]'],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, '[credential]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[credential]'],
  [/(?:https?|file|blob):\/\/[^\s<>"']+/gi, '[url]'],
  [/(?:[A-Za-z]:\\|\/(?:Users|home|private|tmp)\/)[^\s<>"']+/g, '[path]'],
];

export function redactSensitiveText(value: string): string {
  for (const [pattern, replacement] of rules) value = value.replace(pattern, replacement);
  return value;
}

export interface SensitiveRange { start: number; end: number }
/** Source offsets, before redaction; used only on bounded subtitle lines. */
export function sensitiveTextRanges(value: string): SensitiveRange[] {
  return rules.flatMap(([pattern]) => Array.from(value.matchAll(pattern), match => ({ start: match.index, end: match.index + match[0].length })));
}

export function overlapsSensitiveText(ranges: readonly SensitiveRange[], start: number, end: number): boolean {
  return ranges.some(range => start === end ? range.start <= start && start < range.end : start < range.end && end > range.start);
}
