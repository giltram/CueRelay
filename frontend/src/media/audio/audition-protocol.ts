import type { AudioMetadata } from './local-audio';

// Two scheduled windows + one read + one transient AudioBuffer copy <= 16 MiB PCM.
export const TEMPO_CONTEXT_SECONDS = 0.08;
/** Audition output PCM: timestamp is original media seconds; sampleRate/count describe
 * rendered output. At rate != 1 a sample advances media time by rate/sampleRate.
 * LocalAudioSource's PcmChunk contract remains unchanged.
 */
export interface AuditionChunk {
  timestamp: number;
  sampleRate: number;
  channels: Float32Array[];
}
export const AUDITION_WINDOW_BYTES = 4 * 1024 * 1024;
export const AUDITION_WINDOW_SECONDS = 2;
export type AuditionRequest = { type: 'open'; file: File; tempo?: { rate: number; start: number } } | { type: 'read'; start: number; end: number; limit?: number };
export type AuditionResponse =
  | { type: 'ready'; metadata: AudioMetadata }
  | { type: 'pcm'; chunks: AuditionChunk[] }
  | { type: 'error'; diagnostic?: import('../../diagnostics/schema').SafeError; message: import('../../contracts/messages').MessageValue };

export function auditionWindowSeconds(metadata: AudioMetadata, rate = 1): number {
  if (rate !== 1) {
    // Reserve decoder/context/planar working space; slowed output stays below half a window.
    const seconds = AUDITION_WINDOW_BYTES / 2 / (metadata.channels * 4 * metadata.sampleRate);
    return Math.min(AUDITION_WINDOW_SECONDS, (seconds - TEMPO_CONTEXT_SECONDS * 2) * rate);
  }
  return Math.min(AUDITION_WINDOW_SECONDS,
    Math.floor(AUDITION_WINDOW_BYTES / (metadata.channels * 4)) / metadata.sampleRate);
}
