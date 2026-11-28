import type { Cue } from '../contracts/subtitles';

/** Stable event order, including both ends. Only eight rows are projected.
 * The transform already counted changed rows and retained unchanged references;
 * this scan does no field diff and allocates neither per-row events nor snapshots. */
export function batchSamples<T>(before: readonly Cue[], after: readonly Cue[], count: number, project: (before: Cue, after: Cue) => T): T[] {
  const size = Math.min(8, count);
  const ordinals = new Set(Array.from({ length: size }, (_, index) => size === 1 ? 0 : Math.round(index * (count - 1) / (size - 1))));
  const samples: T[] = [];
  let ordinal = 0;
  for (let index = 0; index < after.length && samples.length < size; index++) {
    if (before[index] === after[index]) continue;
    if (ordinals.has(ordinal)) samples.push(project(before[index], after[index]));
    ordinal++;
  }
  return samples;
}
