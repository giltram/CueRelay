import type { SpeechRange } from './segments';
export type VadResponse =
  | { type: 'progress'; progress: number }
  | { type: 'done'; ranges: SpeechRange[] }
  | { type: 'error'; reason: 'limit' | 'failed' };
