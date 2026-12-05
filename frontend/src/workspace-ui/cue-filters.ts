import type { Cue } from '../contracts/subtitles';
import { orderCues } from '../subtitle-model/cue-order';
import { foldEnglish, projectCueText } from './cue-search';

export interface CueFilters {
  /** null means unrestricted; an empty array deliberately matches no styles. */
  styleIds: readonly string[] | null;
  contains: string;
  textState: 'all' | 'empty' | 'nonempty';
}
export const emptyCueFilters: CueFilters = { styleIds: null, contains: '', textState: 'all' };
export function hasCueFilters(filters: CueFilters) {
  return filters.styleIds !== null || filters.contains !== '' || filters.textState !== 'all';
}

/** Presentation projection only: never changes ASS event order or document identity. */
export function filterCueRows(cues: readonly Cue[], filters: CueFilters, activeId: string | null) {
  const ordered = orderCues(cues);
  const numbers = new Map(ordered.map((cue, index) => [cue.id, index + 1]));
  const styleIds = filters.styleIds === null ? null : new Set(filters.styleIds);
  const needle = foldEnglish(filters.contains);
  const matching = ordered.filter(cue => {
    if (styleIds && !styleIds.has(cue.style_id)) return false;
    if (!needle && filters.textState === 'all') return true;
    const visible = projectCueText(cue.text).visible;
    if (filters.textState === 'empty' && visible.trim() !== '') return false;
    if (filters.textState === 'nonempty' && visible.trim() === '') return false;
    return foldEnglish(visible).includes(needle);
  });
  const matchingIds = new Set(matching.map(cue => cue.id));
  const retainedId = activeId && numbers.has(activeId) && !matchingIds.has(activeId) ? activeId : null;
  const visible = retainedId ? ordered.filter(cue => matchingIds.has(cue.id) || cue.id === retainedId) : matching;
  return { matching, matchingIds, visible, numbers, retainedId };
}

/** Keep the active editing row and its draft; remove only hidden bulk selections. */
export function visibleCueSelection(ids: readonly string[], visible: readonly Cue[]) {
  const allowed = new Set(visible.map(cue => cue.id));
  return ids.filter(id => allowed.has(id));
}
