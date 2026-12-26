import type { ReferenceCue } from '../contracts/projects';
import type { AssDocument, Cue } from '../contracts/subtitles';
import { MAX_TIME_MS } from './timing';

export interface ReferenceTimingPreview {
  total: number;
  invalid: number;
  covered: number;
  ranges: { start_ms: number; end_ms: number }[];
  exceedsLimit: boolean;
}

/** The complete applied document is a fixed baseline. New candidates never
 * block each other; source order breaks identical-time ties. No text is copied. */
export function previewReferenceTiming(document: AssDocument, references: readonly ReferenceCue[]): ReferenceTimingPreview {
  const occupied = document.cues.filter(cue => cue.end_ms > cue.start_ms)
    .map(cue => ({ start_ms: cue.start_ms, end_ms: cue.end_ms }))
    .sort((a, b) => a.start_ms - b.start_ms);
  const union: typeof occupied = [];
  for (const interval of occupied) {
    const previous = union.at(-1);
    if (previous && previous.end_ms >= interval.start_ms) previous.end_ms = Math.max(previous.end_ms, interval.end_ms);
    else union.push({ ...interval });
  }
  let invalid = 0, covered = 0, index = 0;
  const valid: typeof occupied = [];
  for (const cue of references) {
    const { start_ms: start, end_ms: end } = cue;
    if (![start, end].every(time => Number.isInteger(time) && time >= 0 && time <= MAX_TIME_MS) || end <= start) {
      invalid++; continue;
    }
    const start_ms = Math.floor((start + 5) / 10) * 10, end_ms = Math.floor((end + 5) / 10) * 10;
    if (end_ms <= start_ms) { invalid++; continue; }
    valid.push({ start_ms, end_ms });
  }
  valid.sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);
  const ranges: typeof occupied = [];
  for (const range of valid) {
    while (index < union.length && union[index].end_ms <= range.start_ms) index++;
    if (union[index] && union[index].start_ms < range.end_ms) covered++;
    else ranges.push(range);
  }
  return { total: references.length, invalid, covered, ranges, exceedsLimit: document.cues.length + ranges.length > 5000 };
}

export function appendReferenceTiming(document: AssDocument, preview: ReferenceTimingPreview, createId: () => string): AssDocument {
  if (preview.exceedsLimit) throw new Error('reference-timing-limit');
  if (!preview.ranges.length) return document;
  const style_id = document.styles[0].id;
  const cues: Cue[] = preview.ranges.map(range => ({ ...range, id: createId(), style_id, text: '' }));
  return { ...document, cues: [...document.cues, ...cues] };
}
