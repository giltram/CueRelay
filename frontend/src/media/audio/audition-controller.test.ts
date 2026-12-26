import { legacyMessage } from '../../contracts/messages';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioAuditionController, scheduleAuditionChunks } from './audition-controller';
import { auditionWindowSeconds, AUDITION_WINDOW_BYTES } from './audition-protocol';
import type { AuditionReader } from './audition-reader';
import type { AudioMetadata, PcmChunk } from './local-audio';

const metadata: AudioMetadata = { sampleRate: 48000, channels: 2, codec: 'mp4a.40.2', firstTimestamp: 0, endTimestamp: 36000 };
function audioClock() {
  const nodes: any[] = [];
  const gain = { cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
  let outputs = 0;
  const output = { gain, connect: vi.fn(), disconnect: vi.fn() };
  const context = {
    currentTime: 10, state: 'running', destination: {},
    resume: vi.fn().mockResolvedValue(undefined), close: vi.fn().mockResolvedValue(undefined),
    createGain: () => outputs++ === 0 ? output : { gain: { cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() },
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { getChannelData: (i: number) => data[i], length, sampleRate, data };
    }),
    createBufferSource: () => {
      const node = { buffer: null, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() };
      nodes.push(node); return node;
    },
  };
  return { context: context as unknown as AudioContext, nodes, gain, output };
}
function reader(): AuditionReader {
  return { open: vi.fn().mockResolvedValue(metadata), dispose: vi.fn(),
    read: vi.fn(async (start, end) => [{ timestamp: start, sampleRate: 48000,
      channels: [new Float32Array(Math.round((end - start) * 48000)), new Float32Array(Math.round((end - start) * 48000))] }]) };
}
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('sample-bounded scheduling', () => {
  it('excludes samples before in and at/after out; preserves channels and PTS gaps', () => {
    const { context, nodes } = audioClock();
    const chunks: PcmChunk[] = [
      { timestamp: 2.5, sampleRate: 1000, channels: [Float32Array.of(9, 1, 2, 3, 9), Float32Array.of(-9, -1, -2, -3, -9)] },
      { timestamp: 2.508, sampleRate: 1000, channels: [Float32Array.of(4, 9), Float32Array.of(-4, -9)] },
    ];
    scheduleAuditionChunks(context, chunks, { start: 2501, end: 2509 }, 20, new Set());
    expect([...nodes[0].buffer.data[0]]).toEqual([1, 2, 3, 9]);
    expect([...nodes[0].buffer.data[1]]).toEqual([-1, -2, -3, -9]);
    expect([...nodes[1].buffer.data[0]]).toEqual([4]);
    expect(nodes[0].start).toHaveBeenCalledWith(20);
    expect(nodes[1].start.mock.calls[0][0]).toBeCloseTo(20.007);
    expect(nodes[1].stop.mock.calls[0][0]).toBeCloseTo(20.008);
  });
  it('clamps the rendering stop to a fractional sample boundary without early compensation', () => {
    const { context, nodes } = audioClock();
    scheduleAuditionChunks(context, [{ timestamp: 0, sampleRate: 1000, channels: [Float32Array.of(1, 2, 3, 99)] }],
      { start: .5, end: 2.5 }, 20, new Set());
    expect([...nodes[0].buffer.data[0]]).toEqual([2, 3]);
    expect(nodes[0].start.mock.calls[0][0]).toBeCloseTo(20.0005);
    expect(nodes[0].stop.mock.calls[0][0]).toBeCloseTo(20.002);
  });
  it('shrinks windows for high channel/rate tracks within the same budget', () => {
    for (const sampleRate of [48000, 192000]) for (const channels of [2, 8, 32]) {
      const span = auditionWindowSeconds({ ...metadata, sampleRate, channels });
      expect(span).toBeLessThanOrEqual(2);
      expect(Math.ceil(span * sampleRate) * channels * 4).toBeLessThanOrEqual(AUDITION_WINDOW_BYTES);
    }
  });
});

describe('independent audition session', () => {
  it('uses the latest end when an expired loop restarts between timer ticks', async () => {
    const { context } = audioClock();
    const sources: AuditionReader[] = [];
    const controller = new AudioAuditionController(() => { const source = reader(); sources.push(source); return source; }, vi.fn(), () => context);
    await controller.start({ start: 1000, end: 1500 }, true, { loop: true });
    Object.assign(context, { currentTime: 10.551 });
    expect(controller.updateEnd(1800)).toBe(true); await flush();
    Object.assign(context, { currentTime: 11.402 }); vi.advanceTimersByTime(25); await flush();
    expect(sources.map(source => vi.mocked(source.read).mock.calls[0])).toEqual([[1, 1.5], [1, 1.8], [1, 1.8]]);
    controller.dispose();
  });
  it('stops an expired loop if the latest end makes the interval empty', async () => {
    const { context } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 1000, end: 1500 }, true, { loop: true });
    Object.assign(context, { currentTime: 10.551 });
    controller.updateEnd(900); await flush();
    expect(controller.state.phase).toBe('finished'); expect(controller.isLooping).toBe(false);
    controller.dispose();
  });
  it('repeats the selected range with bounded resources until stopped', async () => {
    const { context, nodes } = audioClock();
    const sources: AuditionReader[] = [];
    const controller = new AudioAuditionController(() => { const source = reader(); sources.push(source); return source; }, vi.fn(), () => context);
    await controller.start({ start: 1000, end: 1500 }, true, { loop: true });
    expect(controller.isLooping).toBe(true);
    controller.updateEnd(1700); await flush();
    for (let pass = 0; pass < 3; pass++) {
      Object.assign(context, { currentTime: context.currentTime + .8 });
      vi.advanceTimersByTime(25); await flush();
      expect(controller.state.phase).toBe('playing');
      expect(controller.getPosition()).toBe(1000);
      expect(sources.at(-1)!.read).toHaveBeenCalledExactlyOnceWith(1, 1.7);
      expect(sources[pass].dispose).toHaveBeenCalledOnce();
      expect(nodes.filter(node => node.buffer !== null)).toHaveLength(1);
    }
    controller.stop();
    expect(controller.isLooping).toBe(false);
    expect(nodes.every(node => node.buffer === null)).toBe(true);
    vi.advanceTimersByTime(1000); await flush();
    expect(controller.state.phase).toBe('idle');
    expect(sources).toHaveLength(4);
    controller.dispose();
  });
  it('cancels loop preparation and never restarts after an error or replacement', async () => {
    const { context, nodes } = audioClock(); const source = reader();
    let complete!: (chunks: PcmChunk[]) => void;
    vi.mocked(source.read).mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    const preparing = controller.start({ start: 0, end: 500 }, true, { loop: true }); await flush();
    expect(controller.isLooping).toBe(true);
    controller.stop(); complete([]); await preparing;
    expect(controller.state.phase).toBe('idle'); expect(nodes).toHaveLength(0);
    vi.mocked(source.open).mockRejectedValueOnce(Error('decode failed'));
    await controller.start({ start: 0, end: 500 }, true, { loop: true });
    expect(controller.state.phase).toBe('error'); expect(controller.isLooping).toBe(false);
    await controller.start({ start: 0, end: 500 }, true, { loop: true });
    await controller.start({ start: 1000, end: 1500 });
    expect(controller.isLooping).toBe(false);
    Object.assign(context, { currentTime: 10.6 }); vi.advanceTimersByTime(25); await flush();
    expect(controller.state.phase).toBe('finished'); controller.dispose();
  });
  it('shortens and re-extends a live selection on the same clock without discarding decoded audio', async () => {
    const { context, nodes, gain } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 1000, end: 4000 }, true);
    const originalNodes = [...nodes];
    Object.assign(context, { currentTime: 10.55 });
    expect(controller.updateEnd(2000)).toBe(true);
    expect(gain.setValueAtTime).toHaveBeenLastCalledWith(0, 11.05);
    expect(controller.getPosition()).toBeCloseTo(1500);
    controller.updateEnd(3500);
    expect(gain.setValueAtTime).toHaveBeenLastCalledWith(0, 12.55);
    expect(nodes).toEqual(originalNodes);
    expect(source.read).toHaveBeenCalledTimes(2);
    expect(source.dispose).not.toHaveBeenCalled();
    Object.assign(context, { currentTime: 12.56 }); vi.advanceTimersByTime(25);
    expect(controller.state).toEqual({ phase: 'finished', position: 3500, message: '' });
    controller.dispose();
  });
  it('extends beyond the original decoded end by fetching only the continuation', async () => {
    const { context, gain } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 1000, end: 1800 }, true);
    Object.assign(context, { currentTime: 10.25 });
    controller.updateEnd(2800); await flush();
    expect(source.read).toHaveBeenLastCalledWith(1.8, 2.8);
    expect(controller.getPosition()).toBeCloseTo(1200);
    expect(gain.setValueAtTime.mock.lastCall![1]).toBeCloseTo(11.85);
    Object.assign(context, { currentTime: 10.95 }); vi.advanceTimersByTime(25);
    expect(controller.state.phase).toBe('playing');
    Object.assign(context, { currentTime: 11.86 }); vi.advanceTimersByTime(25);
    expect(controller.state.position).toBe(2800);
    controller.dispose();
  });
  it('immediately finishes when the new out point is behind the playhead', async () => {
    const { context, nodes, output } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 1000, end: 4000 }, true);
    Object.assign(context, { currentTime: 11.05 });
    controller.updateEnd(1500);
    expect(controller.state).toEqual({ phase: 'finished', position: 1500, message: '' });
    expect(nodes.every(node => node.buffer === null)).toBe(true);
    expect(output.disconnect).toHaveBeenCalledOnce();
    expect(controller.updateEnd(5000)).toBe(false);
    controller.dispose();
  });
  it('uses end edits made during preparation, including an in-flight read', async () => {
    const { context, gain } = audioClock(); const source = reader();
    let complete!: (chunks: PcmChunk[]) => void;
    vi.mocked(source.read).mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    const preparing = controller.start({ start: 1000, end: 1800 }, true); await flush();
    controller.updateEnd(2500); complete([]); await preparing;
    expect(source.read).toHaveBeenLastCalledWith(1.8, 2.5);
    expect(gain.setValueAtTime).toHaveBeenLastCalledWith(0, 11.55);
    expect(controller.state.phase).toBe('playing'); controller.dispose();
  });
  it('does not revive an elapsed range or change fixed auditions', async () => {
    const { context } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 0, end: 500 });
    expect(controller.updateEnd(900)).toBe(false);
    await controller.start({ start: 0, end: 500 }, true);
    Object.assign(context, { currentTime: 10.6 });
    controller.updateEnd(1500);
    expect(controller.state).toEqual({ phase: 'finished', position: 500, message: '' });
    controller.dispose();
  });
  it('fully prepares a short selection and ends by audio clock, with no boundary callback required', async () => {
    const { context, nodes } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 1234, end: 1294 });
    expect(source.read).toHaveBeenCalledExactlyOnceWith(1.234, 1.294);
    expect(context.resume).toHaveBeenCalledOnce();
    const stop = nodes[0].stop.mock.calls[0][0];
    expect(stop).toBeCloseTo(10.11);
    // No JS tick is delivered until 80ms AFTER out; native stop was already scheduled.
    Object.assign(context, { currentTime: 10.19 });
    expect(nodes[0].stop.mock.calls[0][0]).toBe(stop);
    vi.advanceTimersByTime(25);
    expect(controller.state).toEqual({ phase: 'finished', position: 1294, message: '' });
    expect(source.dispose).toHaveBeenCalledOnce();
    controller.dispose();
  });
  it('streams long ranges across windows with only two scheduled plus one pending read', async () => {
    const { context, nodes } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 1900, end: 31900 });
    expect(source.read).toHaveBeenCalledTimes(2);
    expect(controller.state.phase).toBe('playing');
    for (let elapsed = 2; elapsed < 30; elapsed += 2) {
      Object.assign(context, { currentTime: 10.05 + elapsed + .001 });
      vi.advanceTimersByTime(25); await flush();
      expect(controller.state.phase).toBe('playing');
      expect(nodes.filter(n => n.buffer !== null).length).toBeLessThanOrEqual(2);
    }
    expect(source.read).toHaveBeenCalledTimes(15);
    expect(source.read).toHaveBeenLastCalledWith(29.9, 31.9);
    Object.assign(context, { currentTime: 40.06 }); vi.advanceTimersByTime(25);
    expect(controller.state.position).toBe(31900); expect(controller.state.phase).toBe('finished');
    controller.dispose();
  });
  it('retains silence gaps and completes ranges without any PCM', async () => {
    const { context, nodes } = audioClock(); const source = reader();
    vi.mocked(source.read).mockResolvedValue([]);
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 0, end: 500 });
    expect(nodes).toEqual([]);
    Object.assign(context, { currentTime: 10.6 }); vi.advanceTimersByTime(25);
    expect(controller.state).toEqual({ phase: 'finished', position: 500, message: '' });
    controller.dispose();
  });
  it('retrigger stops/disconnects old nodes and cancels stale preparation', async () => {
    const { context, nodes } = audioClock(); const sources = [reader(), reader(), reader()]; let index = 0;
    const controller = new AudioAuditionController(() => sources[index++], vi.fn(), () => context);
    await controller.start({ start: 0, end: 500 });
    const old = nodes[0];
    await controller.start({ start: 1000, end: 1500 });
    expect(old.stop).toHaveBeenLastCalledWith(); expect(old.disconnect).toHaveBeenCalled(); expect(old.buffer).toBeNull();
    expect(sources[0].dispose).toHaveBeenCalledOnce();
    let finish!: (chunks: PcmChunk[]) => void;
    vi.mocked(sources[2].read).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const preparing = controller.start({ start: 2000, end: 2500 }); await flush();
    controller.stop(); finish([{ timestamp: 2, sampleRate: 1000, channels: [Float32Array.of(99)] }]);
    await preparing;
    expect(controller.state.phase).toBe('idle'); expect(nodes).toHaveLength(2);
    controller.dispose(); expect(context.close).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
  });
  it('reports starvation even when JS resumes after the requested out point', async () => {
    const { context } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 0, end: 15000 });
    expect(source.read).toHaveBeenCalledTimes(2);
    // Only the first four seconds were scheduled; a late tick cannot call the whole range finished.
    Object.assign(context, { currentTime: 30 }); vi.advanceTimersByTime(25);
    expect(controller.state.phase).toBe('error'); expect(legacyMessage(controller.state.message)).toContain('预取');
    expect(source.dispose).toHaveBeenCalledOnce(); controller.dispose();
  });
  it('reports decode/open/no-audio failures without an alternate player', async () => {
    const { context, nodes } = audioClock(); const source = reader();
    vi.mocked(source.open).mockRejectedValue(Error('视频没有音轨'));
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 0, end: 500 });
    expect(controller.state.phase).toBe('error'); expect(legacyMessage(controller.state.message)).toContain('没有音轨');
    expect(source.dispose).toHaveBeenCalledOnce(); expect(nodes).toEqual([]); controller.dispose();
  });
  it('stops safely on prefetch underrun and ignores a stale rejected read', async () => {
    const { context } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 0, end: 20000 });
    let fail!: (reason: Error) => void;
    vi.mocked(source.read).mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
    Object.assign(context, { currentTime: 12.1 }); vi.advanceTimersByTime(25); await flush();
    controller.stop(); fail(Error('stale')); await flush(); expect(controller.state.phase).toBe('idle');
    vi.mocked(source.read).mockResolvedValue([]);
    Object.assign(context, { currentTime: 20 }); await controller.start({ start: 0, end: 20000 });
    Object.assign(context, { currentTime: 25 }); vi.advanceTimersByTime(25); await flush();
    expect(controller.state.phase).toBe('error'); expect(legacyMessage(controller.state.message)).toContain('预取'); controller.dispose();
  });
});

describe('one-shot slow audition clock', () => {
  it('maps elapsed output time to source time, rescales deadlines and releases on completion', async () => {
    const { context, gain } = audioClock(); const sources: AuditionReader[] = [];
    const controller = new AudioAuditionController(() => { const source = reader(); sources.push(source); return source; }, vi.fn(), () => context);
    await controller.start({ start: 10000, end: 13000 }, true, { rate: .75 });
    expect(sources[0].open).toHaveBeenCalledWith({ rate: .75, start: 10 });
    expect(gain.setValueAtTime).toHaveBeenLastCalledWith(0, 14.05);
    expect(controller.state.rate).toBeUndefined();
    Object.assign(context, { currentTime: 12.05 }); vi.advanceTimersByTime(25); await flush();
    expect(controller.getPosition()).toBeCloseTo(11500);
    expect(controller.state.rate).toBe(.75);
    controller.updateEnd(12000);
    expect(gain.setValueAtTime.mock.lastCall![1]).toBeCloseTo(10.05 + 2 / .75);
    controller.updateEnd(14000); await flush();
    expect(gain.setValueAtTime.mock.lastCall![1]).toBeCloseTo(10.05 + 4 / .75);
    Object.assign(context, { currentTime: 13 }); vi.advanceTimersByTime(25); await flush();
    Object.assign(context, { currentTime: 15.4 }); vi.advanceTimersByTime(25); await flush();
    expect(controller.state).toMatchObject({ phase: 'finished', position: 14000 });
    expect(controller.state.rate).toBeUndefined(); expect(sources.every(source => vi.mocked(source.dispose).mock.calls.length === 1)).toBe(true);
    controller.dispose();
  });
  it('restarts from in, replaces slow/normal/loop without retaining speed or a second clock', async () => {
    const { context, nodes } = audioClock(); const sources: AuditionReader[] = [];
    const controller = new AudioAuditionController(() => { const s = reader(); sources.push(s); return s; }, vi.fn(), () => context);
    for (const options of [{ rate: .5 }, { rate: .75 }, {}, { loop: true }, { rate: .9 }]) {
      const old = nodes.slice();
      await controller.start({ start: 1000, end: 3000 }, true, options);
      expect(controller.getPosition()).toBe(1000);
      for (const node of old) expect(node.buffer).toBeNull();
    }
    expect(context.resume).toHaveBeenCalledTimes(5);
    expect(sources.slice(0, -1).every(s => vi.mocked(s.dispose).mock.calls.length === 1)).toBe(true);
    controller.stop(); expect(controller.state.rate).toBeUndefined();
    controller.dispose();
  });
  it('clears slow state on errors, rejects unsupported rates and slow loops explicitly', async () => {
    const { context } = audioClock(); const source = reader();
    const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
    await controller.start({ start: 0, end: 2000 }, true, { rate: .75 });
    Object.assign(context, { currentTime: 10.1 }); vi.advanceTimersByTime(25);
    expect(controller.state.rate).toBe(.75);
    Object.assign(context, { state: 'suspended' }); vi.advanceTimersByTime(25);
    expect(controller.state.phase).toBe('error'); expect(controller.state.rate).toBeUndefined();
    for (const options of [{ rate: .4 }, { rate: NaN }, { rate: .75, loop: true }]) {
      await controller.start({ start: 0, end: 2000 }, true, options);
      expect(controller.state.phase).toBe('error'); expect(controller.state.rate).toBeUndefined();
    }
    controller.dispose();
  });
});

it('keeps slow output and context allocations bounded, and explicitly rejects oversized formats', async () => {
  for (const sampleRate of [48000, 96000, 192000]) for (const channels of [1, 2, 8, 32]) {
    const span = auditionWindowSeconds({ ...metadata, sampleRate, channels }, .5);
    if (span <= 0) continue;
    expect(Math.ceil(span / .5 * sampleRate) * channels * 4).toBeLessThanOrEqual(AUDITION_WINDOW_BYTES / 2);
    expect(Math.ceil((span + .16) * sampleRate) * channels * 4).toBeLessThanOrEqual(AUDITION_WINDOW_BYTES);
  }
  const { context } = audioClock(); const source = reader();
  vi.mocked(source.open).mockResolvedValue({ ...metadata, sampleRate: 192000, channels: 32 });
  const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
  await controller.start({ start: 0, end: 2000 }, true, { rate: .5 });
  expect(controller.state.phase).toBe('error');
  expect(legacyMessage(controller.state.message)).toContain('无法保调试听');
  expect(source.read).not.toHaveBeenCalled(); expect(source.dispose).toHaveBeenCalledOnce();
  controller.dispose();
});

it('lets the final render quantum drain after its precise gain deadline before disconnecting', async () => {
  const { context, nodes, gain } = audioClock(); Object.assign(context, { sampleRate: 48000 });
  const controller = new AudioAuditionController(reader, vi.fn(), () => context);
  await controller.start({ start: 0, end: 500 });
  expect(gain.setValueAtTime).toHaveBeenLastCalledWith(0, 10.55);
  Object.assign(context, { currentTime: 10.551 }); vi.advanceTimersByTime(25);
  expect(controller.getPosition()).toBe(500);
  expect(controller.state.phase).toBe('playing'); expect(nodes[0].disconnect).not.toHaveBeenCalled();
  Object.assign(context, { currentTime: 10.56 }); vi.advanceTimersByTime(25);
  expect(controller.state.phase).toBe('finished'); expect(nodes[0].disconnect).toHaveBeenCalledOnce();
  controller.dispose();
});

it('replaces the unheard slow tail and rejects an old in-flight prefetch without moving the clock', async () => {
  const { context, nodes, gain } = audioClock(); const sources: AuditionReader[] = [];
  const controller = new AudioAuditionController(() => { const source = reader(); sources.push(source); return source; }, vi.fn(), () => context);
  await controller.start({ start: 0, end: 10000 }, true, { rate: .5 });
  let complete!: (chunks: PcmChunk[]) => void;
  vi.mocked(sources[0].read).mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
  Object.assign(context, { currentTime: 14.1 }); vi.advanceTimersByTime(25); await flush();
  const position = controller.getPosition();
  controller.updateEnd(3000); await flush();
  expect(controller.getPosition()).toBe(position);
  expect(sources[0].dispose).toHaveBeenCalledOnce();
  expect(sources[1].open).toHaveBeenCalledWith({ rate: .5, start: 2.84 });
  expect(sources[1].read).toHaveBeenCalledWith(2.84, 3, 3);
  const accepted = nodes.length;
  complete([{ timestamp: 4, sampleRate: 48000, channels: [Float32Array.of(99)] }]); await flush();
  expect(nodes).toHaveLength(accepted); expect(controller.state.phase).toBe('playing');
  controller.updateEnd(4000); await flush();
  expect(controller.getPosition()).toBe(position);
  expect(sources).toHaveLength(2); // Extending keeps already-safe PCM and its reader.
  expect(gain.setValueAtTime.mock.lastCall![1]).toBeCloseTo(18.05);
  controller.dispose(); expect(sources.every(source => vi.mocked(source.dispose).mock.calls.length === 1)).toBe(true);
});

it('drops stale slow tail openings on rapid updates and cancellation', async () => {
  const { context, nodes } = audioClock(); const sources: AuditionReader[] = [];
  let opened!: (metadata: AudioMetadata) => void;
  const controller = new AudioAuditionController(() => {
    const source = reader(); if (sources.length === 1) vi.mocked(source.open).mockImplementation(() => new Promise(resolve => { opened = resolve; }));
    sources.push(source); return source;
  }, vi.fn(), () => context);
  await controller.start({ start: 0, end: 2000 }, true, { rate: .6 });
  controller.updateEnd(1500); controller.updateEnd(1000); await flush();
  const accepted = nodes.length;
  opened(metadata); await flush(); expect(sources[1].read).not.toHaveBeenCalled(); expect(nodes).toHaveLength(accepted);
  controller.stop(); await flush(); expect(nodes.every(node => node.buffer === null)).toBe(true);
  expect(controller.state.phase).toBe('idle'); controller.dispose();
});

it.each(['read', 'resume'])('rebuilds slow preparation after an end edit during pending %s', async pending => {
  const { context, nodes } = audioClock(); const sources: AuditionReader[] = [];
  let resolve!: (value: PcmChunk[] | undefined) => void;
  const gate = { promise: new Promise<any>(done => { resolve = done; }), resolve: (value: PcmChunk[] | undefined) => resolve(value) };
  if (pending === 'resume') vi.mocked(context.resume).mockReturnValue(gate.promise);
  const controller = new AudioAuditionController(() => {
    const source = reader(); if (!sources.length && pending === 'read') vi.mocked(source.read).mockReturnValueOnce(gate.promise);
    sources.push(source); return source;
  }, vi.fn(), () => context);
  const preparing = controller.start({ start: 0, end: 2000 }, true, { rate: .5 }); await flush();
  controller.updateEnd(1000); gate.resolve(pending === 'read' ? [{ timestamp: 0, sampleRate: 48000, channels: [Float32Array.of(99)] }] : undefined);
  await preparing;
  expect(controller.state.phase).toBe('playing');
  expect(sources).toHaveLength(2); expect(sources[0].dispose).toHaveBeenCalledOnce();
  expect(sources[1].read).toHaveBeenCalledWith(0, 1, 1);
  expect(nodes.every(node => !node.buffer.data.some((data: Float32Array) => data.includes(99)))).toBe(true);
  controller.dispose();
});

it('moves a slow tail seam forward on the same clock while still before the new boundary context', async () => {
  const { context } = audioClock(); const sources: AuditionReader[] = [];
  const controller = new AudioAuditionController(() => { const source = reader(); sources.push(source); return source; }, vi.fn(), () => context);
  await controller.start({ start: 0, end: 2000 }, true, { rate: .5 });
  Object.assign(context, { currentTime: 11.8 });
  const position = controller.getPosition(); controller.updateEnd(1000); await flush();
  expect(controller.getPosition()).toBe(position); expect(controller.state.phase).toBe('playing');
  expect(vi.mocked(sources[1].open).mock.calls[0][0]!.start).toBeCloseTo(.9);
  controller.dispose();
});

it('keeps slow windows whose source context precedes a shortened end', async () => {
  const { context, nodes } = audioClock(); const source = reader();
  const controller = new AudioAuditionController(() => source, vi.fn(), () => context);
  await controller.start({ start: 0, end: 10000 }, true, { rate: .5 });
  const original = [...nodes]; controller.updateEnd(8000); await flush();
  expect(source.open).toHaveBeenCalledOnce(); expect(source.dispose).not.toHaveBeenCalled();
  expect(nodes).toEqual(original); expect(controller.getPosition()).toBe(0); controller.dispose();
});

it('bounds retained slow nodes across repeated pre-render end edits', async () => {
  const { context, nodes } = audioClock(); const sources: AuditionReader[] = [];
  const controller = new AudioAuditionController(() => { const source = reader(); sources.push(source); return source; }, vi.fn(), () => context);
  await controller.start({ start: 0, end: 2000 }, true, { rate: .5 });
  for (let i = 0; i < 30; i++) {
    controller.updateEnd(1900 - i * 10); await flush();
    expect(nodes.filter(node => node.buffer !== null).length).toBeLessThanOrEqual(2);
    expect(controller.getPosition()).toBe(0); expect(controller.state.phase).toBe('playing');
  }
  controller.dispose();
  expect(nodes.every(node => node.buffer === null)).toBe(true);
  expect(sources.every(source => vi.mocked(source.dispose).mock.calls.length === 1)).toBe(true);
});

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

it.each(['open', 'read'] as const)('keeps the original seam when a second edit overtakes pending %s', async pending => {
  const { context, nodes } = audioClock(); Object.assign(context, { sampleRate: 48000 });
  const sources: AuditionReader[] = [], gate = deferred<any>();
  const controller = new AudioAuditionController(() => {
    const source = reader();
    // Real slow readers return output-duration PCM, not source-duration PCM.
    vi.mocked(source.read).mockImplementation(async (start, end) => [{ timestamp: start, sampleRate: 48000,
      channels: [new Float32Array(Math.round((end - start) / .5 * 48000)).fill(.5)] }]);
    if (sources.length === 1) vi.mocked(source[pending]).mockReturnValueOnce(gate.promise);
    sources.push(source); return source;
  }, vi.fn(), () => context);
  await controller.start({ start: 0, end: 2000 }, true, { rate: .5 });
  Object.assign(context, { currentTime: 11.72 }); controller.updateEnd(1000); await flush();
  const firstSeam = vi.mocked(sources[1].open).mock.calls[0][0]!.start;
  Object.assign(context, { currentTime: 11.744 }); const position = controller.getPosition();
  controller.updateEnd(990); await flush();
  expect(vi.mocked(sources[2].open).mock.calls[0][0]!.start).toBe(firstSeam);
  expect(controller.state.phase).toBe('playing'); expect(controller.getPosition()).toBe(position);
  const accepted = nodes.length; gate.reject(new Error('discarded reader')); await flush();
  expect(controller.state.phase).toBe('playing'); expect(nodes).toHaveLength(accepted);
  expect(nodes.filter(node => node.buffer).length).toBeLessThanOrEqual(3);
  controller.dispose(); expect(nodes.every(node => node.buffer === null)).toBe(true);
  expect(sources.every(source => vi.mocked(source.dispose).mock.calls.length === 1)).toBe(true);
});

it.each(['open', 'read'] as const)('fails explicitly when a replacement %s misses the original seam', async pending => {
  const { context, nodes } = audioClock(); const gate = deferred<any>(); let created = 0;
  const controller = new AudioAuditionController(() => {
    const source = reader(); if (created++ === 1) vi.mocked(source[pending]).mockReturnValueOnce(gate.promise);
    return source;
  }, vi.fn(), () => context);
  await controller.start({ start: 0, end: 2000 }, true, { rate: .5 });
  Object.assign(context, { currentTime: 11.72 }); controller.updateEnd(1000); await flush();
  Object.assign(context, { currentTime: 11.80 }); vi.advanceTimersByTime(25);
  expect(controller.state.phase).toBe('error');
  expect(legacyMessage(controller.state.message)).toContain('预取未及时完成');
  gate.resolve(pending === 'open' ? metadata : []); await flush();
  expect(controller.state.phase).toBe('error'); expect(nodes.every(node => node.buffer === null)).toBe(true);
  controller.dispose();
});

it.each(['open', 'read'] as const)('isolates stale preparation %s success and rejection while preserving current errors', async pending => {
  for (const outcome of ['success', 'rejection', 'current-error', 'cancel'] as const) {
    const { context, nodes } = audioClock(), gate = deferred<any>(); const sources: AuditionReader[] = [];
    const controller = new AudioAuditionController(() => {
      const source = reader();
      if (!sources.length) vi.mocked(source[pending]).mockReturnValueOnce(gate.promise);
      else if (outcome === 'current-error') vi.mocked(source.read).mockRejectedValueOnce(new Error('current decode failed'));
      sources.push(source); return source;
    }, vi.fn(), () => context);
    const ready = controller.start({ start: 0, end: 2000 }, true, { rate: .5 }); await flush();
    controller.updateEnd(1000);
    if (outcome === 'cancel') controller.stop();
    if (outcome === 'success') gate.resolve(pending === 'open' ? metadata : []);
    else gate.reject(new Error('discarded suffix failed'));
    await ready;
    expect(controller.state.phase).toBe(outcome === 'cancel' ? 'idle' : outcome === 'current-error' ? 'error' : 'playing');
    if (outcome === 'current-error') expect(legacyMessage(controller.state.message)).toContain('current decode failed');
    if (outcome !== 'cancel') expect(sources[1].read).toHaveBeenCalledWith(0, 1, 1);
    controller.dispose(); expect(nodes.every(node => node.buffer === null)).toBe(true);
    expect(sources.every(source => vi.mocked(source.dispose).mock.calls.length === 1)).toBe(true);
  }
});

it('does not discard a real resume rejection together with stale preparation', async () => {
  const { context } = audioClock(), reading = deferred<PcmChunk[]>(), resumed = deferred<void>(); let created = 0;
  vi.mocked(context.resume).mockReturnValue(resumed.promise);
  const controller = new AudioAuditionController(() => {
    const source = reader(); if (!created++) vi.mocked(source.read).mockReturnValueOnce(reading.promise);
    return source;
  }, vi.fn(), () => context);
  const ready = controller.start({ start: 0, end: 2000 }, true, { rate: .5 }); await flush();
  controller.updateEnd(1000); reading.reject(new Error('stale decode')); resumed.reject(new Error('real context failure'));
  await ready;
  expect(controller.state.phase).toBe('error'); expect(legacyMessage(controller.state.message)).toContain('real context failure');
  controller.dispose();
});

it.each([10, 20, 80])('rebuilds a %ims end during start lead time but still enforces the original origin', async end => {
  const { context, gain, nodes } = audioClock(); const sources: AuditionReader[] = [], gate = deferred<PcmChunk[]>();
  const controller = new AudioAuditionController(() => {
    const source = reader(); if (sources.length === 1) vi.mocked(source.read).mockReturnValueOnce(gate.promise);
    sources.push(source); return source;
  }, vi.fn(), () => context);
  await controller.start({ start: 0, end: 2000 }, true, { rate: .5 });
  Object.assign(context, { currentTime: 10.0026666667 }); controller.updateEnd(end); await flush();
  expect(controller.state.phase).toBe('playing'); expect(sources[1].open).toHaveBeenCalledWith({ rate: .5, start: 0 });
  expect(gain.setValueAtTime.mock.lastCall![1]).toBeCloseTo(10.05 + end / 500);
  Object.assign(context, { currentTime: 10.051 }); gate.resolve([]); await flush();
  expect(controller.state.phase).toBe('error'); expect(nodes.every(node => node.buffer === null)).toBe(true);
  controller.dispose();
});
