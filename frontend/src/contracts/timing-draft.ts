/** Unapplied timing for another cue in the active timing draft group. */
export interface CueTimingDraft {
  cueId: string;
  startMs: number;
  endMs: number;
}

export interface CueBoundaryTarget {
  cueId: string;
  point: 'start' | 'end';
}
