import type { AssDocument } from '../contracts/subtitles';
import type { SpeechRange } from '../media/vad/segments';
import { MAX_TIME_MS } from '../media/playback';

/** Conservative append: existing cues (including blank/default rows) always win.
 * Quantize before overlap checks, making repeat application idempotent. */
export function availableSpeechRanges(document: AssDocument, ranges: readonly SpeechRange[]) {
  const occupied = document.cues
    .filter(cue => cue.end_ms > cue.start_ms)
    .map(cue => ({ start: cue.start_ms, end: cue.end_ms }))
    .sort((a, b) => a.start - b.start);
  const union: { start: number; end: number }[] = [];
  for (const range of occupied) {
    const previous = union.at(-1);
    if (previous && previous.end >= range.start) previous.end = Math.max(previous.end, range.end);
    else union.push({ ...range });
  }
  const candidates = ranges.map(range => ({
    start: Math.max(0, Math.round(range.start * 100) * 10),
    end: Math.min(MAX_TIME_MS, Math.round(range.end * 100) * 10),
  })).filter(range => Number.isFinite(range.start) && Number.isFinite(range.end) && range.end > range.start)
    .sort((a, b) => a.start - b.start);
  const result: { start: number; end: number }[] = [];
  let index = 0;
  for (const candidate of candidates) {
    while (index < union.length && union[index].end <= candidate.start) index++;
    if (union[index] && union[index].start < candidate.end) continue;
    if ((result.at(-1)?.end ?? -Infinity) > candidate.start) continue;
    result.push(candidate);
  }
  return result;
}
export function appendSpeechRanges(
  document: AssDocument,
  ranges: readonly SpeechRange[],
  createId: () => string,
): AssDocument {
  const available = availableSpeechRanges(document, ranges);
  if (document.cues.length + available.length > 5000) throw new Error('range-limit');
  if (!available.length || !document.styles.length) return document;
  return {
    ...document,
    cues: [
      ...document.cues,
      ...available.map((range) => ({
        id: createId(),
        start_ms: range.start,
        end_ms: range.end,
        text: '',
        style_id: document.styles[0].id,
      })),
    ],
  };
}
