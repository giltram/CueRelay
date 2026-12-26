import type { PcmChunk } from './local-audio';
import { TEMPO_CONTEXT_SECONDS, type AuditionChunk } from './audition-protocol';

/** Streaming WSOLA. All channels share one alignment; no resampling or playbackRate changes.
 * Input is timestamped, bounded PCM including CONTEXT_SECONDS around the requested window.
 * Output timestamps use original media seconds; sample counts use stretched output seconds.
 */
export class TempoStretcher {
  private readonly hop: number;
  private readonly seek: number;
  private frame = 0;
  private tail: Float32Array[] | null = null;
  private pending: Float32Array[] = [];
  private consumed = 0;
  constructor(private sampleRate: number, private channels: number, private rate: number, private origin: number) {
    this.hop = Math.max(1, Math.round(sampleRate * .02));
    this.seek = Math.round(sampleRate * .01);
  }
  render(chunks: PcmChunk[], start: number, end: number, limit = end): AuditionChunk[] {
    const inputStart = Math.max(this.origin, start - TEMPO_CONTEXT_SECONDS);
    const first = Math.floor((inputStart - this.origin) * this.sampleRate);
    // Include real timestamp gaps through the read boundary, including a silent track tail.
    const last = Math.max(first, Math.ceil((Math.min(limit, end + TEMPO_CONTEXT_SECONDS) - this.origin) * this.sampleRate - 1e-6));
    const sourceEnd = Math.ceil((limit - this.origin) * this.sampleRate - 1e-6);
    const outputEnd = Math.round((limit - this.origin) / this.rate * this.sampleRate);
    const input = Array.from({ length: this.channels }, () => new Float32Array(last - first));
    for (const chunk of chunks) {
      const offset = Math.round((chunk.timestamp - this.origin) * this.sampleRate) - first;
      const skip = Math.max(0, -offset), target = Math.max(0, offset);
      if (target >= input[0].length) continue;
      chunk.channels.forEach((c, channel) => input[channel].set(c.subarray(skip, skip + input[channel].length - target), target));
    }
    const sample = (channel: number, index: number) => {
      // A sub-grain selection repeats only its own samples, never adjacent audio or padding.
      const length = last - first;
      const local = length > 0 && length < this.hop * 2 ? ((index - first) % length + length) % length : index - first;
      return input[channel][local] ?? 0;
    };
    const outputStart = this.frame;
    const count = Math.max(0, Math.round((end - this.origin) / this.rate * this.sampleRate) - outputStart);
    const output = Array.from({ length: this.channels }, () => new Float32Array(count));
    let written = 0;
    while (written < count) {
      if (!this.pending.length || this.consumed === this.hop) {
        const nominal = Math.round(this.frame * this.rate);
        const remaining = outputEnd - this.frame;
        const closing = remaining > 0 && remaining <= this.hop;
        // Anchor the final grain at the actual source end. Repeating a full earlier grain
        // here would fade away short final phonemes. Partial hops still end on the last sample.
        let chosen = closing ? Math.max(0, sourceEnd - remaining) : nominal;
        if (this.tail && !closing) {
          // Normalized correlation avoids preferring louder candidates. Evaluate every channel,
          // so antiphase stereo and silent leading channels cannot destroy alignment.
          let best = -Infinity;
          const stride = Math.max(1, Math.round(this.sampleRate / 8000));
          const score = (offset: number) => {
            let dot = 0, energy = 1e-12;
            for (let c = 0; c < this.channels; c++) for (let i = 0; i < this.hop; i += stride) {
              const value = sample(c, offset + i);
              dot += this.tail![c][i] * value; energy += value * value;
            }
            return dot / Math.sqrt(energy);
          };
          const low = Math.max(first, Math.min(nominal - this.seek, last - this.hop * 2)), high = Math.max(low, Math.min(last - this.hop * 2, nominal + this.seek));
          const step = Math.max(1, Math.round(this.sampleRate / 12000));
          for (let offset = low; offset <= high; offset += step) {
            const value = score(offset);
            if (value > best) { best = value; chosen = offset; }
          }
          const coarse = chosen;
          for (let offset = Math.max(low, coarse - step); offset <= Math.min(high, coarse + step); offset++) {
            const value = score(offset);
            if (value > best) { best = value; chosen = offset; }
          }
        }
        const previous = this.tail;
        this.pending = Array.from({ length: this.channels }, (_, c) => Float32Array.from({ length: this.hop }, (_, i) => {
          const weight = closing ? Math.min(1, (i + 1) / remaining) : i / this.hop;
          return previous ? previous[c][i] * (1 - weight) + sample(c, chosen + i) * weight : sample(c, chosen + i);
        }));
        this.tail = Array.from({ length: this.channels }, (_, c) => Float32Array.from({ length: this.hop }, (_, i) => sample(c, chosen + this.hop + i)));
        this.consumed = 0;
      }
      const take = Math.min(count - written, this.hop - this.consumed);
      output.forEach((channel, c) => channel.set(this.pending[c].subarray(this.consumed, this.consumed + take), written));
      written += take; this.consumed += take; this.frame += take;
    }
    if (end >= limit) {
      // A later live extension joins the real source endpoint, rather than stale padded PCM.
      // Keep the absolute output frame counter (and therefore the playback clock) unchanged.
      this.tail = null; this.pending = []; this.consumed = 0;
    }
    return count ? [{ timestamp: this.origin + outputStart / this.sampleRate * this.rate, sampleRate: this.sampleRate, channels: output }] : [];
  }
}
