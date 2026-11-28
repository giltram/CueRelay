import type { DiagnosticEvent } from './schema';
import { byteSize, LIMITS } from './schema';
import { safeData, safeText } from './safety';
export const BATCH_EVENT_BYTES = LIMITS.batchEventBytes;

/** Includes the final event envelope. Reuses the successful size for storage. */
export function fitBatchEvent(event: DiagnosticEvent): number {
  // Public EventData allows ordinary fields too. Enforce the batch-only boundary
  // here as well as at projection, including when persisted rows are read back.
  event.data = safeData(event.data);
  event.module = safeText(event.module, 100);
  event.action = safeText(event.action, 100);
  const batch = event.data.batch!;
  if (batch.safetyTruncated) event.truncated = true;
  let bytes = byteSize(event);
  for (let limit = 256; bytes > BATCH_EVENT_BYTES && batch.kind === 'replace_all' && limit >= 32; limit /= 2) {
    batch.samples = batch.samples.map(sample => ({ ...sample, beforeText: sample.beforeText.slice(0, limit), afterText: sample.afterText.slice(0, limit) }));
    batch.safetyTruncated = true; event.truncated = true;
    bytes = byteSize(event);
  }
  while (bytes > BATCH_EVENT_BYTES && batch.samples.length) {
    const size = Math.floor(batch.samples.length / 2);
    const samples = batch.samples;
    batch.samples = Array.from({ length: size }, (_, index) => samples[size === 1 ? 0 : Math.round(index * (samples.length - 1) / (size - 1))]) as typeof batch.samples;
    batch.sampledCueCount = size; batch.omittedCueCount = batch.affectedCueCount - size;
    batch.sampleBudgetReduced = true; event.truncated = true;
    bytes = byteSize(event);
  }
  return bytes;
}
