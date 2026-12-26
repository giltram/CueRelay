import assert from 'node:assert/strict';

/** Input is the synthetic antiphase 440Hz MP4 owned by audio-audition.mjs. */
export async function measureWorkerAuditionContinuity(page, {
  rates = [1, .5, .6, .7, .75, .8, .9], modes = ['direct', 'pending-open', 'pending-read', 'tight-deadline'],
} = {}) {
  return page.evaluate(async ({ rates, modes }) => {
    const { AudioAuditionController } = await import('/src/media/audio/audition-controller.ts');
    const { WorkerAuditionReader } = await import('/src/media/audio/audition-reader.ts');
    const { legacyMessage } = await import('/src/contracts/messages.ts');
    const file = window.__pureToneFile, rows = [];
    for (const rate of rates) {
      for (const mode of modes) {
        const ctx = new AudioContext({ sampleRate: 48000 });
        await ctx.audioWorklet.addModule('/experiments/audition-continuity-capture.worklet.js');
        const capture = new AudioWorkletNode(ctx, 'audition-continuity-capture', { outputChannelCount: [2] });
        capture.connect(ctx.destination);
        const blocks = [], nodes = [], live = [], bytes = [], phases = [];
        capture.port.onmessage = event => blocks.push(event.data);
        const createGain = ctx.createGain.bind(ctx), createSource = ctx.createBufferSource.bind(ctx);
        ctx.createGain = () => {
          const gain = createGain();
          gain.connect = destination => AudioNode.prototype.connect.call(gain, destination === ctx.destination ? capture : destination);
          return gain;
        };
        let origin, created = 0, release;
        const schedule = [];
        ctx.createBufferSource = () => {
          const node = createSource(), start = node.start.bind(node); nodes.push(node);
          node.start = time => { origin ??= time; schedule.push({ at: ctx.currentTime, start: time }); start(time); }; return node;
        };
        const factory = () => {
          const id = created++, reader = new WorkerAuditionReader(file);
          const pending = id === 1 ? new Promise(resolve => { release = resolve; }) : Promise.resolve();
          return { async open(tempo) {
            if (mode === 'pending-open') await pending;
            return reader.open(tempo);
          }, async read(...args) {
            if (mode === 'pending-read') await pending;
            return reader.read(...args);
          }, dispose() { reader.dispose(); } };
        };
        const controller = new AudioAuditionController(factory, state => phases.push(state.phase), () => ctx);
        const resources = () => {
          live.push(nodes.filter(node => node.buffer).length);
          bytes.push(nodes.reduce((total, node) => total + (node.buffer ? node.buffer.length * node.buffer.numberOfChannels * 4 : 0), 0));
        };
        const wait = async time => {
          while (ctx.currentTime < time) await new Promise(resolve => setTimeout(resolve, 2));
        };
        try {
          await controller.start({ start: 0, end: mode === 'direct' ? 990 : 2000 }, true, { rate });
          if (origin === undefined) throw Error('Worker preparation failed: ' + JSON.stringify(controller.state));
          await wait(origin + (mode === 'tight-deadline' ? .835 : .70) / rate);
          const first = ctx.currentTime, before = controller.getPosition();
          if (mode !== 'direct') controller.updateEnd(1000);
          resources();
          await wait(first + .024);
          const second = ctx.currentTime;
          if (mode !== 'direct') controller.updateEnd(990);
          release?.();
          const position = controller.getPosition(), readAt = ctx.currentTime;
          const clockError = position === null ? 0 : Math.abs(position - Math.min(990, (readAt - origin) * 1000 * rate));
          const sameClock = clockError <= 128 / ctx.sampleRate * 1000 * rate + 1e-6;
          resources();
          await wait(origin + .99 / rate + .15);
          // Worklet messages are asynchronously delivered after rendering.
          await new Promise(resolve => setTimeout(resolve, 30));
          const pcm = new Float32Array(Math.ceil(48000 * (.99 / rate + .1)));
          let after = 0, stereo = 0;
          for (const block of blocks) for (let i = 0; i < (block.channels[0]?.length ?? 0); i++) {
            const frame = block.renderFrame + i - Math.round(origin * 48000);
            if (frame >= 0 && frame < pcm.length) pcm[frame] = block.channels[0][i];
            if (frame >= Math.ceil(.99 / rate * 48000)) after = Math.max(after, Math.abs(block.channels[0][i]));
            stereo = Math.max(stereo, Math.abs(block.channels[0][i] + (block.channels[1]?.[i] ?? 0)));
          }
          let run = 0, gap = 0, gapAt = -1, jump = 0, peak = 0;
          for (let i = Math.ceil(.60 / rate * 48000); i < Math.floor(.97 / rate * 48000); i++) {
            run = pcm[i] === 0 ? run + 1 : 0;
            if (run > gap) { gap = run; gapAt = i + 1 - run; }
            jump = Math.max(jump, Math.abs(pcm[i] - pcm[i - 1])); peak = Math.max(peak, Math.abs(pcm[i]));
          }
          resources();
          const state = controller.state;
          controller.dispose();
          const gapFrame = Math.round(origin * 48000) + gapAt;
          const gapBlocks = gap ? blocks.filter(block => block.renderFrame >= gapFrame - 128 && block.renderFrame <= gapFrame + gap + 128)
            .map(block => ({ frame: block.frame, renderFrame: block.renderFrame, channels: block.channels.length,
              peak: Math.max(0, ...block.channels[0]?.map(Math.abs) ?? []) })) : [];
          const frameCorrections = blocks.filter(block => block.frame !== block.renderFrame).length;
          const contiguousBlocks = blocks.every((block, i) => i === 0 || block.renderFrame === blocks[i - 1].renderFrame + 128);
          rows.push({ rate, mode, origin, first, second, before, sameClock, clockError, phases, phase: state.phase,
            message: legacyMessage(state.message), finalPosition: state.position, gap, gapAt, gapBlocks, schedule,
            frameCorrections, contiguousBlocks, jump, peak, stereo, after, live, bytes,
            released: nodes.every(node => node.buffer === null) });
        } finally { release?.(); controller.dispose(); capture.disconnect(); }
      }
    }
    return rows;
  }, { rates, modes });
}

export async function checkWorkerAuditionContinuity(page) {
  const rows = await measureWorkerAuditionContinuity(page);
  assertWorkerAuditionContinuity(rows);
  return rows;
}

export function assertWorkerAuditionContinuity(rows) {
  for (const row of rows) {
    const detail = JSON.stringify(row);
    assert(row.sameClock && row.released && row.contiguousBlocks, detail);
    // Normal AAC keeps individual decoded chunks; WSOLA returns one source per window.
    if (row.rate !== 1) assert(row.live.every(count => count <= 3), detail);
    assert(row.bytes.every(bytes => bytes <= 16 * 1024 * 1024), detail);
    assert.equal(row.after, 0, detail);
    // Tight real-time deadlines may legitimately fail, but may never finish with missing PCM.
    if (row.mode === 'tight-deadline' && row.phase === 'error') {
      assert.match(row.message, /预取未及时完成/, detail); continue;
    }
    assert.equal(row.phase, 'finished', detail);
    assert.equal(row.finalPosition, 990, detail);
    assert(row.gap <= 8 && row.jump < .02, detail);
    assert(row.peak > .1 && row.peak < .16 && row.stereo < .01, detail);
  }
}
