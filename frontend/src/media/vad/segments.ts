/** Seconds on the original container clock. No subtitle or UI dependency. */
export interface SpeechRange {
  start: number;
  end: number;
}

/** Hysteresis avoids brief dropouts; bounded output, no per-frame history. */
export class SpeechSegmenter {
  readonly ranges: SpeechRange[] = [];
  private start: number | null = null;
  private quiet: number | null = null;
  push(probability: number, time: number) {
    if (probability >= 0.5) {
      this.start ??= time;
      this.quiet = null;
    } else if (probability < 0.35 && this.start !== null) {
      this.quiet ??= time;
      if (time + 0.032 - this.quiet >= 0.3) this.close(this.quiet);
    }
    if (this.start !== null && time + 0.032 - this.start >= 12) this.close(time + 0.032);
  }
  private close(end: number) {
    if (this.start !== null && end - this.start >= 0.25) {
      const start = Math.max(0, this.start - 0.08),
        paddedEnd = end + 0.12;
      const previous = this.ranges.at(-1);
      if (previous && previous.end > start) previous.end = start;
      this.ranges.push({ start, end: paddedEnd });
      if (this.ranges.length > 5000) throw new Error('range-limit');
    }
    this.start = null;
    this.quiet = null;
  }
  finish(end: number) {
    this.close(this.quiet ?? end);
    for (const range of this.ranges) range.end = Math.min(end, range.end);
    return this.ranges.filter((range) => range.end > range.start);
  }
}
