import { redactSensitiveText, sensitiveTextRanges, mergeSensitiveRanges, overlapsSensitiveText, type SensitiveRange } from '../contracts/sensitive-text';
import { BATCH_SAMPLE_TEXT_LIMIT, type BatchChange, type TextSample } from '../contracts/batch-edit';
import { batchSamples } from '../subtitle-model/batch-samples';
import type { MessageValue } from '../contracts/messages';
import type { AssDocument } from '../contracts/subtitles';
import { appendSourceRanges, foldEnglish, literalMatches, projectCueText, type SearchCursor, type TextRange } from './cue-search';

export interface ReplaceCueRequest {
  query: string;
  replacement: string;
  target: 'all' | SearchCursor;
  /** Frozen matching IDs at operation start, including unmounted rows. */
  scopeCueIds?: readonly string[];
}

export type ReplaceFeedback = { count: number } | { message: MessageValue };
export type ReplaceFailure = 'invalid-input' | 'stale-match' | 'changed-syntax' | 'text-too-long' | 'document-too-large';
type ReplaceResult = { document: AssDocument; count: number; change?: BatchChange } | { reason: ReplaceFailure };

// Allocation bounds from the codec's 16384 Unicode characters per line and 1 MiB file budget.
// The serializer still checks exact character counts and the complete file.
const MAX_TEXT_CODE_UNITS = 2 * 16_384;
const MAX_ASS_BYTES = 1024 * 1024;
const REDACTED = '[redacted]';
const MAX_SENSITIVE_VALUES = 256;

/** Prepare an immutable snapshot. The caller validates it with the ASS serializer before applying it. */
export function replaceCueText(document: AssDocument, { query, replacement, target, scopeCueIds }: ReplaceCueRequest): ReplaceResult {
  if (!query) return { document, count: 0 };
  if (/[{}\\]/.test(replacement)) return { reason: 'invalid-input' };
  const encoded = replacement.replace(/\r\n?|\n/g, '\\N');
  const visibleReplacement = replacement.replace(/\r\n?|\n/g, ' ');
  const cues = [...document.cues];
  const encoder = new TextEncoder();
  const scope = scopeCueIds ? new Set(scopeCueIds) : null;
  let affectedCueCount = 0, sensitiveEdit = false;
  const parameters = target === 'all' ? [query, replacement, encoded, visibleReplacement].map(foldEnglish) : [];
  const sensitiveValues = new Set<string>();
  const rememberSensitiveValue = (value: string) => {
    const folded = foldEnglish(value);
    if (sensitiveValues.has(folded)) return false;
    sensitiveValues.add(folded);
    // Withhold the text if a batch exceeds the bounded work for checking samples.
    return sensitiveValues.size > MAX_SENSITIVE_VALUES || parameters.some(parameter => parameter.includes(folded));
  };
  let count = 0, changedBytes = 0, targetFound = false;
  for (const [index, cue] of document.cues.entries()) {
    if (scope && !scope.has(cue.id)) continue;
    if (target !== 'all' && cue.id !== target.cueId) continue;
    if (target !== 'all' && cue.text !== target.source) return { reason: 'stale-match' };
    const result = replaceInSource(cue.text, query, encoded, visibleReplacement, target === 'all' ? undefined : target.start,
      target === 'all' && !sensitiveEdit ? rememberSensitiveValue : undefined);
    if ('reason' in result) return result;
    targetFound ||= result.found;
    sensitiveEdit ||= result.sensitive;
    if (!result.count) continue;
    changedBytes += encoder.encode(result.text).byteLength;
    if (changedBytes > MAX_ASS_BYTES) return { reason: 'document-too-large' };
    cues[index] = { ...cue, text: result.text };
    count += result.count;
    affectedCueCount++;
  }
  if (target !== 'all' && !targetFound) return { reason: 'stale-match' };
  const result = { document: count ? { ...document, cues } : document, count };
  if (!count || target !== 'all') return result;

  let safetyTruncated = false;
  const samples = batchSamples<TextSample>(document.cues, cues, affectedCueCount, (before, after) => {
    const beforeText = sensitiveEdit ? null : sampleText(before.text, sensitiveValues);
    const afterText = sensitiveEdit ? null : sampleText(after.text, sensitiveValues);
    sensitiveEdit ||= beforeText === null || afterText === null;
    safetyTruncated ||= beforeText !== before.text || afterText !== after.text;
    return { cueId: after.id, beforeText: beforeText ?? REDACTED, afterText: afterText ?? REDACTED };
  });
  if (sensitiveEdit) for (const sample of samples) sample.beforeText = sample.afterText = REDACTED;
  return { ...result, change: { kind: 'replace_all', query: sensitiveEdit ? REDACTED : query,
    replacement: sensitiveEdit ? REDACTED : replacement, replacementCount: count, affectedCueCount, samples,
    ...(safetyTruncated ? { safetyTruncated: true } : {}),
  } };
}

function replaceInSource(source: string, query: string, encoded: string, visibleReplacement: string, targetStart?: number, rememberSensitiveValue?: (value: string) => boolean):
  { text: string; count: number; found: boolean; sensitive: boolean } | { reason: ReplaceFailure } {
  const projection = projectCueText(source);
  const { visible, offsets } = projection;
  const rawParts: string[] = [], visibleParts: string[] = [];
  let rawEnd = 0, visibleEnd = 0, count = 0, written = 0, found = false, sensitive = false;
  let sensitiveBefore: SensitiveRange[] | undefined;
  const inserted: SensitiveRange[] = [];
  const visitValue = rememberSensitiveValue && ((value: string) => { sensitive ||= rememberSensitiveValue(value); });
  for (const { start, end } of literalMatches(visible, query, targetStart !== undefined)) {
    if (targetStart !== undefined && offsets[start].start !== targetStart) continue;
    found = true;
    const ranges: TextRange[] = [];
    appendSourceRanges(ranges, offsets, start, end);
    const matchedRaw = ranges.map(range => source.slice(range.start, range.end)).join('');
    if (visitValue && !sensitive) {
      const beforeRanges = sensitiveBefore ??= projectedSensitiveRanges(source, projection, true, visitValue);
      // A case-insensitive hit can still expose its value through other changed rows.
      sensitive ||= ranges.some(range => overlapsSensitiveText(beforeRanges, range.start, range.end));
      // Keep offsets into the actual output, including preserved intervening tags.
      if (!sensitive && matchedRaw !== encoded) {
        const start = written + ranges[0].start - rawEnd;
        inserted.push({ start, end: start + encoded.length });
      }
    }
    if (matchedRaw === encoded) continue;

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
  if (!count) return { text: source, count, found, sensitive };
  if (written + source.length - rawEnd > MAX_TEXT_CODE_UNITS) return { reason: 'text-too-long' };
  const text = rawParts.join('') + source.slice(rawEnd);
  if (text === source) return { text, count: 0, found, sensitive };
  // Repairs to an invalid draft must not accidentally turn its remaining literal text into ASS syntax.
  const afterProjection = projectCueText(text);
  if (afterProjection.visible !== visibleParts.join('') + visible.slice(visibleEnd)) {
    return { reason: 'changed-syntax' };
  }
  if (visitValue && !sensitive) {
    const sensitiveAfter = projectedSensitiveRanges(text, afterProjection, true, visitValue);
    sensitive ||= inserted.some(range => overlapsSensitiveText(sensitiveAfter, range.start, range.end));
  }
  return { text, count, found, sensitive };
}

/** Detect both literal ASS source and its searchable text. Map visible credentials
 * back to source once, keeping formatting bytes inside the protected span. */
function projectedSensitiveRanges(source: string, { visible, offsets }: ReturnType<typeof projectCueText>, includeLeadingBoundary: boolean,
  visitValue?: (value: string) => void): SensitiveRange[] {
  const raw = sensitiveTextRanges(source, includeLeadingBoundary, visitValue);
  if (source === visible) return raw;
  return mergeSensitiveRanges([...raw, ...mapVisibleRanges(sensitiveTextRanges(visible, includeLeadingBoundary, visitValue), offsets, includeLeadingBoundary)]);
}

function mapVisibleRanges(ranges: SensitiveRange[], offsets: readonly TextRange[], includeLeadingBoundary: boolean) {
  return ranges.map(range => ({
    // Deleting the first visible character can leave leading tags before the newly exposed label.
    start: includeLeadingBoundary && range.start === 0 ? 0 : offsets[range.start].start,
    end: offsets[range.end - 1].end,
  }));
}

/** Redaction preserves assignment labels. Check the resulting text, including
 * copies that cross from ordinary text into a retained label. */
function containsRetainedValue(text: string, values: ReadonlySet<string>) {
  const folded = foldEnglish(text);
  for (const value of values) if (folded.includes(value)) return true;
  return false;
}

/** Project the full cue before truncating, so a cut credential cannot lose its
 * identifying syntax. Only sampled rows need this projection. */
function sampleText(source: string, values: ReadonlySet<string>): string | null {
  if (!values.size) return source.slice(0, BATCH_SAMPLE_TEXT_LIMIT);
  let projected = source;
  if (/[{\\]/.test(source)) {
    const { visible, offsets } = projectCueText(source);
    if (source !== visible) {
      if (containsRetainedValue(redactSensitiveText(visible), values)) return null;
      const ranges = mergeSensitiveRanges([...sensitiveTextRanges(source), ...mapVisibleRanges(sensitiveTextRanges(visible), offsets, false)]);
      let end = 0;
      const parts: string[] = [];
      for (const range of ranges) {
        parts.push(source.slice(end, range.start), REDACTED);
        end = range.end;
      }
      projected = parts.join('') + source.slice(end);
    }
  }
  const redacted = redactSensitiveText(projected);
  if (containsRetainedValue(redacted, values)) return null;
  return redacted.slice(0, BATCH_SAMPLE_TEXT_LIMIT);
}
