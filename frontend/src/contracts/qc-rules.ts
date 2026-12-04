import schema from '../../../shared/qc-rules.json';
export type QcAdvisory = keyof typeof schema.enabled;
/** Length weights apply only to text-long; CPS uses its own unweighted count. */
export type QcThresholds = { [K in keyof typeof schema.thresholds]: number };
export interface QcRules { enabled: Record<QcAdvisory, boolean>; thresholds: QcThresholds; leftoverKeywords: string[]; punctuationPairs: string[] }
export interface VersionedQcRules { version: number; rules: QcRules }
export const defaultQcRules: QcRules = { enabled: schema.enabled, thresholds: schema.thresholds, leftoverKeywords: schema.leftoverKeywords, punctuationPairs: schema.punctuationPairs };
export const qcThresholdBounds = schema.bounds;
export function newestQcRules(current: VersionedQcRules | undefined, incoming: VersionedQcRules | undefined) {
  return incoming && (!current || incoming.version > current.version) ? incoming : current;
}
export interface QcTerm { translation: string; non_recommended: readonly string[] }
export interface QcGlossarySnapshot { association_version: number; table_id: string | null; entries: (QcTerm & { id: string; revision: number })[] }
