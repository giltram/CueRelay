/** Seconds on the original container clock. No subtitle or UI dependency. */
export interface SpeechRange {
  start: number;
  end: number;
}

export interface SegmentParameters {
  enter: number; exit: number; silence: number; minimum: number; pre: number; post: number; maximum: number;
}
export const DEFAULT_PARAMETERS: Readonly<SegmentParameters> = Object.freeze({
  enter: 0.5, exit: 0.35, silence: 0.3, minimum: 0.25, pre: 0.08, post: 0.12, maximum: 12,
});

/** Hysteresis avoids brief dropouts; bounded output, no per-frame history. */
export class SpeechSegmenter {
  private readonly parameters: Readonly<SegmentParameters>;
  constructor(parameters: Readonly<SegmentParameters> = DEFAULT_PARAMETERS) { this.parameters = parameters; }
  readonly ranges: SpeechRange[] = [];
  private start: number | null = null;
  private quiet: number | null = null;
  push(probability: number, time: number) {
    if (probability >= this.parameters.enter) {
      this.start ??= time;
      this.quiet = null;
    } else if (probability < this.parameters.exit && this.start !== null) {
      this.quiet ??= time;
      if (time + 0.032 - this.quiet >= this.parameters.silence) this.close(this.quiet);
    }
    if (this.start !== null && time + 0.032 - this.start >= this.parameters.maximum) this.close(time + 0.032);
  }
  private close(end: number) {
    if (this.start !== null && end - this.start >= this.parameters.minimum) {
      const start = Math.max(0, this.start - this.parameters.pre),
        paddedEnd = end + this.parameters.post;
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
