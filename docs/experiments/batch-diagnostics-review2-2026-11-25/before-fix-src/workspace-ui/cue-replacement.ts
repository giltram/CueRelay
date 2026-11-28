import { sensitiveTextRanges, overlapsSensitiveText, type SensitiveRange } from '../contracts/sensitive-text';
import type { BatchChange } from '../contracts/batch-edit';
import { batchSamples } from '../subtitle-model/batch-samples';
import type { MessageValue } from '../contracts/messages';
import type { AssDocument } from '../contracts/subtitles';
import { appendSourceRanges, literalMatches, projectCueText, type SearchCursor, type TextRange } from './cue-search';

export interface ReplaceCueRequest {
  query: string;
  replacement: string;
  target: 'all' | SearchCursor;
}

export type ReplaceFeedback = { count: number } | { message: MessageValue };
export type ReplaceFailure = 'invalid-input' | 'stale-match' | 'changed-syntax' | 'text-too-long' | 'document-too-large';
type ReplaceResult = { document: AssDocument; count: number; change?: BatchChange } | { reason: ReplaceFailure };

// Allocation bounds from the codec's 16384 Unicode characters per line and 1 MiB file budget.
// The serializer still checks exact character counts and the complete file.
const MAX_TEXT_CODE_UNITS = 2 * 16_384;
const MAX_ASS_BYTES = 1024 * 1024;

/** Prepare an immutable snapshot. The caller validates it with the ASS serializer before applying it. */
export function replaceCueText(document: AssDocument, { query, replacement, target }: ReplaceCueRequest): ReplaceResult {
  if (!query) return { document, count: 0 };
  if (/[{}\\]/.test(replacement)) return { reason: 'invalid-input' };
  const encoded = replacement.replace(/\r\n?|\n/g, '\\N');
  const visibleReplacement = replacement.replace(/\r\n?|\n/g, ' ');
  const cues = [...document.cues];
  const encoder = new TextEncoder();
  let affectedCueCount = 0, sensitiveParameters = false;
  let count = 0, changedBytes = 0, targetFound = false;
  for (const [index, cue] of document.cues.entries()) {
    if (target !== 'all' && cue.id !== target.cueId) continue;
    if (target !== 'all' && cue.text !== target.source) return { reason: 'stale-match' };
    const result = replaceInSource(cue.text, query, encoded, visibleReplacement, target === 'all' ? undefined : target.start, target === 'all' && !sensitiveParameters);
    if ('reason' in result) return result;
    targetFound ||= result.found;
    if (!result.count) continue;
    changedBytes += encoder.encode(result.text).byteLength;
    if (changedBytes > MAX_ASS_BYTES) return { reason: 'document-too-large' };
    cues[index] = { ...cue, text: result.text };
    count += result.count;
    affectedCueCount++;
    sensitiveParameters ||= result.sensitive;
  }
  if (target !== 'all' && !targetFound) return { reason: 'stale-match' };
  return { document: count ? { ...document, cues } : document, count,
    ...(count && target === 'all' ? { change: { kind: 'replace_all' as const, query: sensitiveParameters ? '[redacted]' : query, replacement: sensitiveParameters ? '[redacted]' : replacement,
      ...(sensitiveParameters ? { safetyTruncated: true as const } : {}), replacementCount: count, affectedCueCount,
      samples: batchSamples(document.cues, cues, affectedCueCount, (before, after) => ({ cueId: after.id, beforeText: before.text, afterText: after.text })),
    } } : {}) };
}

function replaceInSource(source: string, query: string, encoded: string, visibleReplacement: string, targetStart?: number, checkSensitive = false):
  { text: string; count: number; found: boolean; sensitive: boolean } | { reason: ReplaceFailure } {
  const { visible, offsets } = projectCueText(source);
  const rawParts: string[] = [], visibleParts: string[] = [];
  let rawEnd = 0, visibleEnd = 0, count = 0, written = 0, found = false, sensitive = false;
  let sensitiveBefore: SensitiveRange[] | undefined;
  const inserted: SensitiveRange[] = [];
  for (const { start, end } of literalMatches(visible, query, targetStart !== undefined)) {
    if (targetStart !== undefined && offsets[start].start !== targetStart) continue;
    found = true;
    const ranges: TextRange[] = [];
    appendSourceRanges(ranges, offsets, start, end);
    const matchedRaw = ranges.map(range => source.slice(range.start, range.end)).join('');
    if (matchedRaw === encoded) continue;
    if (checkSensitive && !sensitive) {
      sensitiveBefore ??= sensitiveTextRanges(source);
      sensitive = ranges.some(range => overlapsSensitiveText(sensitiveBefore!, range.start, range.end));
      // Keep offsets into the actual output, including preserved intervening tags.
      const start = written + ranges[0].start - rawEnd;
      inserted.push({ start, end: start + encoded.length });
    }

    visibleParts.push(visible.slice(visibleEnd, start), visibleReplacement);
    visibleEnd = end;
    rawParts.push(source.slice(rawEnd, ranges[0].start), encoded);
    written += ranges[0].start - rawEnd + encoded.length;
    // Keep intervening tags at their original positions relative to the remaining source.
    for (const range of ranges) {
      if (range.start !== ranges[0].start) {
        rawParts.push(source.slice(rawEnd, range.start));
        written += range.start - rawEnd;
      }
      rawEnd = range.end;
    }
    if (written > MAX_TEXT_CODE_UNITS) return { reason: 'text-too-long' };
    count++;
  }
  if (!count) return { text: source, count, found, sensitive: false };
  if (written + source.length - rawEnd > MAX_TEXT_CODE_UNITS) return { reason: 'text-too-long' };
  const text = rawParts.join('') + source.slice(rawEnd);
  if (text === source) return { text, count: 0, found, sensitive: false };
  // Repairs to an invalid draft must not accidentally turn its remaining literal text into ASS syntax.
  if (projectCueText(text).visible !== visibleParts.join('') + visible.slice(visibleEnd)) {
    return { reason: 'changed-syntax' };
  }
  if (checkSensitive && !sensitive) {
    const sensitiveAfter = sensitiveTextRanges(text);
    sensitive = inserted.some(range => overlapsSensitiveText(sensitiveAfter, range.start, range.end));
  }
  return { text, count, found, sensitive };
}
