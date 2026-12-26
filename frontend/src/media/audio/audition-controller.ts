import { type MessageValue, describe, MessageError } from '../../contracts/messages';
import type { PlaybackRange } from '../playback';
import rates from '../../../../shared/audio-audition-rates.json';
import { TEMPO_CONTEXT_SECONDS, auditionWindowSeconds, type AuditionChunk } from './audition-protocol';
import type { AuditionReader } from './audition-reader';

export interface AuditionState {
  phase: 'idle' | 'preparing' | 'playing' | 'finished' | 'error';
  /** Milliseconds on the container presentation timeline; null delegates to video. */
  position: number | null;
  message: MessageValue;
  /** Present only during actual slow output. */
  rate?: number;
}
interface ScheduledWindow {
  start: number; end: number; nodes: Set<AudioBufferSourceNode>; output?: GainNode;
  /** Actual render endpoint, including buffer exhaustion and any earlier tail cut. */
  until: number;
}
const TAIL_CROSSFADE_SECONDS = .01;
function renderFrameTime(context: BaseAudioContext, time: number) {
  return context.sampleRate ? Math.round(time * context.sampleRate) / context.sampleRate : time;
}
interface Session {
  reader: AuditionReader;
  range: PlaybackRange;
  origin: number;
  next: number;
  span: number;
  windows: ScheduledWindow[];
  loading: boolean;
  revision: number;
  tail?: { start: number; until: number };
  followEnd: boolean;
  loop: boolean;
  output: GainNode;
  rate: number;
}

/** Copy only selected sample frames. Timestamps retain offsets and gaps, never concatenate time. */
export function scheduleAuditionChunks(
  context: BaseAudioContext, chunks: AuditionChunk[], range: PlaybackRange, origin: number,
  nodes: Set<AudioBufferSourceNode>,
  destination: AudioNode = context.destination,
  rate = 1,
) {
  const start = range.start / 1000, end = range.end / 1000;
  let until = -Infinity;
  for (const chunk of chunks) {
    const first = Math.max(0, Math.ceil((start - chunk.timestamp) / rate * chunk.sampleRate - 1e-6));
    const last = Math.min(chunk.channels[0].length, Math.ceil((end - chunk.timestamp) / rate * chunk.sampleRate - 1e-6));
    if (last <= first) continue;
    const buffer = context.createBuffer(chunk.channels.length, last - first, chunk.sampleRate);
    chunk.channels.forEach((channel, index) => buffer.getChannelData(index).set(channel.subarray(first, last)));
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(destination);
    nodes.add(node);
    node.onended = () => { node.disconnect(); node.buffer = null; nodes.delete(node); };
    const timestamp = chunk.timestamp + first / chunk.sampleRate * rate;
    const at = origin + (timestamp - start) / rate;
    const scheduledAt = rate === 1 ? at : renderFrameTime(context, at);
    node.start(scheduledAt);
    // The rendering clock enforces the boundary even if JS cannot run at the out point.
    const stop = origin + (Math.min(end, chunk.timestamp + last / chunk.sampleRate * rate) - start) / rate;
    node.stop(stop);
    until = Math.max(until, Math.min(stop, scheduledAt + (last - first) / chunk.sampleRate));
  }
  return until;
}

function releaseWindow(window: ScheduledWindow) {
  for (const node of window.nodes) {
    node.onended = null; node.stop(); node.disconnect(); node.buffer = null;
  }
  window.nodes.clear(); window.output?.disconnect();
}

/** Sole authority for audition position, preparation, scheduling and cancellation. No video writes. */
export class AudioAuditionController {
  private context: AudioContext | null = null;
  private session: Session | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  private snapshot: AuditionState = { phase: 'idle', position: null, message: '' };
  get state(): Readonly<AuditionState> { return this.snapshot; }
  get isLooping(): boolean { return this.session?.loop ?? false; }

  constructor(
    private createReader: () => AuditionReader,
    private changed: (state: AuditionState) => void,
    private createContext: () => AudioContext = () => new AudioContext(),
  ) {}

  private publish(state: AuditionState) { this.snapshot = state; this.changed(state); }
  private release() {
    const session = this.session; this.session = null;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    session?.windows.forEach(releaseWindow);
    session?.reader.dispose();
    session?.output.disconnect();
  }
  stop() {
    this.release();
    this.publish({ phase: 'idle', position: null, message: '' });
  }
  dispose() {
    this.disposed = true;
    this.release();
    void this.context?.close().catch(() => {});
    this.context = null;
  }
  private fail(session: Session | null, error: unknown) {
    if (this.session !== session || this.disposed) return;
    this.release();
    this.publish({ phase: 'error', position: null, message: describe("media.audioPlaybackFailedValue", "音频试听失败：{{v0}}", { v0: error as Error }) });
  }

  async start(range: PlaybackRange, followEnd = false, options: { loop?: boolean; rate?: number } = {}) {
    if (this.disposed) return;
    this.stop();
    const rate = options.rate ?? 1;
    let session: Session | null = null;
    try {
      if (!Number.isFinite(range.start) || !Number.isFinite(range.end) || range.start < 0 || range.end <= range.start) {
        throw new MessageError(describe("media.invalidAudioPlaybackInterval", "试听区间无效"));
      }
      if ((rate !== 1 && !rates.includes(rate)) || (rate !== 1 && options.loop)) {
        throw new MessageError(describe("media.invalidSlowAuditionRate", "慢速试听速度无效"));
      }
      // Called synchronously from the user gesture, before waiting for decode/Worker startup.
      const context = this.context ??= this.createContext();
      const resumed = context.resume();
      // Attach rejection immediately, even while the reader is still opening.
      void resumed.catch(() => {});
      const output = context.createGain();
      output.connect(context.destination);
      session = { reader: this.createReader(), range: { ...range }, origin: 0, next: range.start / 1000,
        span: 0, windows: [], loading: false, revision: 0, followEnd, loop: options.loop ?? false, output, rate };
      this.session = session;
      this.publish({ phase: 'preparing', position: range.start, message: describe("media.preparingAudioPlayback", "正在准备音频试听…") });
      let prepared: { start: number; end: number; chunks: AuditionChunk[] }[];
      for (;;) {
        const revision = session.revision;
        prepared = []; session.next = range.start / 1000;
        try {
          const metadata = await session.reader.open(rate === 1 ? undefined : { rate, start: range.start / 1000 });
          if (this.session !== session) return;
          session.span = auditionWindowSeconds(metadata, rate);
          if (!Number.isFinite(session.span) || session.span <= 0) {
            throw new MessageError(rate === 1 ? describe("media.invalidAudioSampleFormat", "音轨采样格式无效")
              : describe("media.slowAuditionFormatUnsupported", "该音轨采样格式超过慢速试听内存预算，无法保调试听"));
          }
          // Short ranges are fully prepared; long ranges start with two bounded windows.
          while (revision === session.revision && prepared.length < 2 && session.next < session.range.end / 1000) {
            const start = session.next, end = Math.min(session.range.end / 1000, start + session.span);
            const chunks = await this.read(session, start, end);
            if (this.session !== session) return;
            if (revision !== session.revision) break;
            prepared.push({ start, end, chunks }); session.next = end;
          }
        } catch (error) {
          if (this.session !== session) return;
          if (revision === session.revision) throw error;
        }
        // Context failure belongs to the session, never to a discarded reader generation.
        await resumed;
        if (this.session !== session) return;
        if (revision === session.revision) break;
        // Also covers end edits while resume() was pending: nothing has sounded yet.
        session.reader.dispose(); session.reader = this.createReader();
      }
      if (context.state !== 'running') throw new MessageError(describe("media.theBrowserHasNotAllowedAudioOutputStart", "浏览器尚未允许音频输出，请再次触发试听"));
      session.origin = context.currentTime + 0.05;
      this.scheduleEnd(session);
      for (const window of prepared) this.schedule(session, window.start, window.end, window.chunks);
      if (context.currentTime >= session.origin) throw new MessageError(describe("media.audioSchedulingDidNotFinishInTimeTry", "音频排程未及时完成，请重新试听"));
      this.publish({ phase: 'playing', position: range.start, message: '' });
      this.timer = setInterval(() => this.tick(session!), 25);
    } catch (error) { this.fail(session, error); }
  }

  private read(session: Session, start: number, end: number) {
    return session.rate === 1 ? session.reader.read(start, end) : session.reader.read(start, end, session.range.end / 1000);
  }
  private schedule(session: Session, start: number, end: number, chunks: AuditionChunk[], fadeUntil?: number) {
    const context = this.context!;
    const output = session.rate !== 1 ? context.createGain() : undefined;
    if (fadeUntil !== undefined) {
      const at = renderFrameTime(context, session.origin + (start - session.range.start / 1000) / session.rate);
      // AudioBufferSource start and AudioParam automation must use the same render frame.
      // Default gain=1 before a fractional start can otherwise leak one full-gain sample.
      output!.gain.setValueAtTime(0, 0);
      output!.gain.setValueAtTime(0, at);
      output!.gain.linearRampToValueAtTime(1, fadeUntil);
    }
    output?.connect(session.output);
    const window: ScheduledWindow = { start, end, nodes: new Set<AudioBufferSourceNode>(), output, until: -Infinity };
    session.windows.push(window);
    // Normal PCM can be retained across end edits; slow PCM must be rebuilt below.
    window.until = scheduleAuditionChunks(context, chunks, { start: session.range.start, end: end * 1000 },
      session.origin, window.nodes, window.output ?? session.output, session.rate);
  }
  private scheduleEnd(session: Session) {
    const gain = session.output.gain;
    gain.cancelScheduledValues(0);
    gain.setValueAtTime(1, this.context!.currentTime);
    gain.setValueAtTime(0, session.origin + (session.range.end - session.range.start) / 1000 / session.rate);
  }
  /** Update a live selection without seeking/restarting; fixed 500ms auditions stay fixed. */
  updateEnd(end: number): boolean {
    const session = this.session;
    if (!session?.followEnd || !Number.isFinite(end)) return false;
    // The current pass stays finished; a loop restarts with the latest range.
    const expired = this.state.phase === 'playing' && this.getPosition()! >= session.range.end;
    if (expired && !session.loop) { this.finish(session); return true; }
    const previousEnd = session.range.end;
    session.range.end = Math.max(session.range.start, end);
    if (expired) { this.finish(session); return true; }
    if (session.range.end <= this.getPosition()!) { this.finish(session); return true; }
    if (this.state.phase === 'preparing' && session.rate !== 1 && session.range.end < previousEnd) session.revision++;
    if (this.state.phase === 'playing') {
      this.scheduleEnd(session);
      if (session.rate !== 1 && session.range.end < previousEnd
          && session.range.end / 1000 < session.next + (session.loading ? session.span : 0) + TEMPO_CONTEXT_SECONDS) {
        // WSOLA uses source lookahead and a final grain anchored at the out point.
        // Cutting gain alone cannot remove out-of-range samples mixed before it.
        const context = this.context!, begin = session.range.start / 1000;
        const tail = Math.max(begin, session.range.end / 1000 - TEMPO_CONTEXT_SECONDS * 2);
        const safe = Math.max(begin, session.range.end / 1000 - TEMPO_CONTEXT_SECONDS);
        const pending = session.tail && context.currentTime < renderFrameTime(context,
          session.origin + (session.tail.start - begin) / session.rate);
        const desired = pending ? Math.min(safe, session.tail!.start)
          : Math.min(tail, Math.max(begin, session.next - TEMPO_CONTEXT_SECONDS));
        // If the preferred seam has sounded, move it forward only while the old
        // WSOLA context is still guaranteed to precede the new source boundary.
        // Before origin nothing has sounded. An unheard seam already has its own
        // deadline: a second edit must not add another 50ms and skip uncovered PCM.
        const earliest = context.currentTime < session.origin || pending ? begin
          : begin + (Math.max(context.currentTime + .05, session.tail?.until ?? 0) - session.origin) * session.rate;
        const start = Math.max(desired, earliest);
        if (start > desired && start > safe) {
          this.fail(session, new MessageError(describe("media.audioPrefetchDidNotFinishInTimeTry", "音频预取未及时完成，请重新试听")));
          return true;
        }
        void this.rebuildTail(session, start);
      } else if (session.rate !== 1 && session.range.end > previousEnd && !session.loading && session.next < session.range.end / 1000 && session.windows.length < 3) {
        // PCM bounded by the old end is safe to keep. Prepare the continuation
        // immediately, including extensions after a tail rebuild retained a prefix.
        void this.prefetch(session);
      }
      this.tick(session);
    }
    return true;
  }
  /** Replace only unheard tail PCM; preserve the original output-to-media clock. */
  private async rebuildTail(session: Session, start: number) {
    const revision = ++session.revision;
    const context = this.context!;
    const at = renderFrameTime(context, session.origin + (start - session.range.start / 1000) / session.rate);
    if (this.context!.currentTime >= at) {
      this.fail(session, new MessageError(describe("media.audioPrefetchDidNotFinishInTimeTry", "音频预取未及时完成，请重新试听")));
      return;
    }
    // Only one window may cross this seam. A previously started transition must
    // finish before the next seam; an unheard transition is replaced in place.
    const crossing = session.windows.filter(window => window.start < start && window.end > start);
    if (crossing.length > 1) {
      // A new boundary pulled the pending seam back into an already sounding fade.
      // There is no safe seam after that fade: do not reset both envelopes to 1.
      this.fail(session, new MessageError(describe("media.audioPrefetchDidNotFinishInTimeTry", "音频预取未及时完成，请重新试听")));
      return;
    }
    const until = renderFrameTime(context, Math.max(at, Math.min(at + TAIL_CROSSFADE_SECONDS, crossing[0]?.until ?? at)));
    session.tail = { start, until };
    const retained: ScheduledWindow[] = [];
    for (const window of session.windows) {
      if (window.start >= start) releaseWindow(window);
      else {
        if (window.end > start) {
          // The replacement processor can have a different waveform phase. Blend
          // inside the safe source context instead of introducing a hard splice.
          window.output!.gain.cancelScheduledValues(at);
          window.output!.gain.setValueAtTime(1, at);
          window.output!.gain.linearRampToValueAtTime(0, until);
          for (const node of window.nodes) node.stop(until);
          window.until = until;
          window.end = session.range.start / 1000 + (until - session.origin) * session.rate;
        }
        retained.push(window);
      }
    }
    session.windows = retained;
    session.reader.dispose();
    const reader = this.createReader(); session.reader = reader;
    // next is the accepted continuous prefix, never a future requested seam.
    session.next = Math.min(session.next, start); session.loading = true;
    try {
      await reader.open({ rate: session.rate, start });
      if (this.session !== session || revision !== session.revision) return;
      await this.prefetch(session, start, until > at ? until : undefined);
    } catch (error) { if (revision === session.revision) this.fail(session, error); }
  }

  private finish(session: Session) {
    if (session.loop && session.range.end > session.range.start) {
      // Each pass keeps the same bounded preparation and cancellation contract.
      void this.start(session.range, session.followEnd, { loop: true });
      return;
    }
    this.release();
    this.publish({ phase: 'finished', position: session.range.end, message: '' });
  }
  getPosition(): number | null {
    const session = this.session;
    if (!session || this.state.phase !== 'playing') return this.state.position;
    return Math.min(session.range.end,
      session.range.start + Math.max(0, this.context!.currentTime - session.origin) * 1000 * session.rate);
  }
  private tick(session: Session) {
    if (this.session !== session) return;
    const context = this.context!;
    const position = this.getPosition()!;
    if (session.next < session.range.end / 1000 &&
        context.currentTime >= session.origin + (session.next - session.range.start / 1000) / session.rate) {
      this.fail(session, new MessageError(describe("media.audioPrefetchDidNotFinishInTimeTry", "音频预取未及时完成，请重新试听")));
      return;
    }
    // currentTime can lead the last render quantum. Disconnecting its graph immediately
    // may truncate that quantum even though the scheduled gain deadline is sample-exact.
    // Let two render quanta drain; the gain already enforces silence after the deadline.
    const drainSeconds = 256 / context.sampleRate || 0;
    if (position >= session.range.end) {
      const deadline = session.origin + (session.range.end - session.range.start) / 1000 / session.rate;
      if (context.currentTime < deadline + drainSeconds) return;
      this.finish(session);
      return;
    }
    if (context.state !== 'running') { this.fail(session, new MessageError(describe("media.browserAudioOutputWasInterruptedTryPlaybackAgain", "浏览器音频输出已中断，请重新试听"))); return; }
    while (session.windows[0]?.end <= position / 1000 - drainSeconds * session.rate) releaseWindow(session.windows.shift()!);
    this.publish({ phase: 'playing', position, message: '', ...(session.rate !== 1 && context.currentTime >= session.origin ? { rate: session.rate } : {}) });
    if (!session.loading && session.windows.length < 2 && session.next < session.range.end / 1000) {
      void this.prefetch(session);
    }
  }
  private async prefetch(session: Session, start = session.next, fadeUntil?: number) {
    session.loading = true;
    const revision = session.revision;
    const end = Math.min(session.range.end / 1000, start + session.span);
    try {
      const chunks = await this.read(session, start, end);
      if (this.session !== session || revision !== session.revision) return;
      // Never start late buffers at 'now', skip speech, or change the PTS mapping on underrun.
      const deadline = session.origin + (start - session.range.start / 1000) / session.rate;
      if (this.context!.currentTime >= (session.rate === 1 ? deadline : renderFrameTime(this.context!, deadline))) {
        throw new MessageError(describe("media.audioPrefetchDidNotFinishInTimeTry", "音频预取未及时完成，请重新试听"));
      }
      this.schedule(session, start, end, chunks, fadeUntil); session.next = end;
    } catch (error) { if (revision === session.revision) this.fail(session, error); }
    finally { if (revision === session.revision) session.loading = false; }
  }
}
