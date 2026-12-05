import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { useEditHistory } from './use-edit-history';
import { selectedLineIds } from './line-selection';
import { emptyCueFilters, filterCueRows, hasCueFilters, visibleCueSelection, type CueFilters } from './cue-filters';

/** Workspace-instance state, deliberately outside EditState, drafts and persistence. */
export function useCueFilters(edits: ReturnType<typeof useEditHistory>, filling: boolean) {
  const [filters, setFilters] = useState<CueFilters>(emptyCueFilters);
  const [clearedForNavigation, setClearedForNavigation] = useState(false);
  const active = hasCueFilters(filters);
  const { document, selectedId } = edits.state;
  const projection = useMemo(() => filterCueRows(document?.cues ?? [], filters, selectedId), [document?.cues, filters, selectedId]);
  const previousId = useRef(selectedId);
  useLayoutEffect(() => {
    const moved = previousId.current !== selectedId;
    previousId.current = selectedId;
    if (!active) return;
    // Existing commands own full-document targets. Reveal a new hidden target by
    // lifting the restriction, instead of changing timing/TXT/undo semantics.
    if (filling || (moved && selectedId && !projection.matchingIds.has(selectedId))) {
      setFilters(emptyCueFilters); setClearedForNavigation(true); return;
    }
    const state = edits.current(), ids = selectedLineIds(state);
    const kept = visibleCueSelection(ids, projection.visible);
    if (kept.length !== ids.length) edits.navigate({ ...state, selectedIds: kept,
      selectionAnchorId: projection.visible.some(cue => cue.id === state.selectionAnchorId) ? state.selectionAnchorId : state.selectedId });
  }, [active, filling, edits.state, projection]);
  return { ...projection, filters, active, clearedForNavigation,
    change(value: CueFilters) { setClearedForNavigation(false); setFilters(value); },
    clear() { setClearedForNavigation(false); setFilters(emptyCueFilters); },
  };
}
export type CueFilterState = ReturnType<typeof useCueFilters>;
