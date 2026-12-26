/** Explicit command results; never a document snapshot or a diagnostic recorder dependency. */
export interface TimingSample { cueId: string; before: { start_ms: number; end_ms: number }; after: { start_ms: number; end_ms: number } }
export interface TextSample { cueId: string; beforeText: string; afterText: string }
interface BatchCount { affectedCueCount: number; safetyTruncated?: true }
export type BatchChange = BatchCount & (
  | { kind: 'time_shift'; scope: 'all' | 'selection'; offsetMs: number; samples: TimingSample[] }
  | { kind: 'timing_post_processing'; samples: TimingSample[] }
  | { kind: 'qc_fix'; samples: never[] }
  | { kind: 'replace_all'; query: string; replacement: string; replacementCount: number; samples: TextSample[] }
);
export interface BatchOperation { operationId: string; change: BatchChange; safetyTruncated?: true }
export const BATCH_SAMPLE_TEXT_LIMIT = 512;

