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
  return mergeSensitiveRanges(rules.flatMap(([pattern]) => Array.from(value.matchAll(pattern), match => ({ start: match.index, end: match.index + match[0].length }))));
}

/** Sorted, disjoint ranges allow logarithmic lookup for dense replacement matches. */
export function mergeSensitiveRanges(ranges: SensitiveRange[]): SensitiveRange[] {
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: SensitiveRange[] = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (previous && range.start <= previous.end) previous.end = Math.max(previous.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
}

/** Requires sorted, disjoint ranges from sensitiveTextRanges/mergeSensitiveRanges. */
export function overlapsSensitiveText(ranges: readonly SensitiveRange[], start: number, end: number): boolean {
  let low = 0, high = ranges.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (ranges[middle].end <= start) low = middle + 1;
    else high = middle;
  }
  return low < ranges.length && (start === end ? ranges[low].start <= start : ranges[low].start < end);
}
