import assert from 'node:assert/strict';

/** Non-silent control signal detects holes, overlapping gains and one-frame spikes.
 * The offline render clock advances across real render quanta; internal gains are untouched.
 */
export async function checkAuditionContinuity(page) {
  const results = await page.evaluate(async () => {
    const { AudioAuditionController } = await import('/src/media/audio/audition-controller.ts');
    const { TempoStretcher } = await import('/src/media/audio/tempo-stretcher.ts');
    const rows = [];
    const settle = async () => { for (let i = 0; i < 24; i++) await Promise.resolve(); };
    async function run(mode, rate, updates, firstEnd = 2000, sr = 48000) {
      const ctx = new OfflineAudioContext(1, Math.ceil(sr * (firstEnd / 1000 / rate + .2)), sr);
      const nodes = [], opens = [], disposals = [], times = [], live = [], bytes = [];
      const clock = { get currentTime() { return ctx.currentTime; }, sampleRate: sr, destination: ctx.destination,
        createBuffer: ctx.createBuffer.bind(ctx), createGain: ctx.createGain.bind(ctx), state: 'running',
        resume: async () => {}, close: async () => {}, createBufferSource: () => {
          const node = ctx.createBufferSource(); nodes.push(node); return node;
        } };
      let release;
      const factory = () => {
        const id = opens.length;
        let processor, origin = 0;
        return { async open(tempo) {
          origin = tempo?.start ?? 0; opens.push(origin);
          if (mode.includes('open') && id === 1) await new Promise(resolve => { release = resolve; });
          processor = tempo ? new TempoStretcher(sr, 1, rate, origin) : null;
          return { channels: 1, sampleRate: sr };
        }, async read(a, b, limit = b) {
          if (mode.includes('read') && id === 1) await new Promise(resolve => { release = resolve; });
          const first = processor ? Math.max(origin, a - .08) : a;
          const last = processor ? Math.min(limit, b + .08) : b;
          const chunks = [{ timestamp: first, sampleRate: sr,
            channels: [new Float32Array(Math.round((last - first) * sr)).fill(.5)] }];
          return processor ? processor.render(chunks, a, b, limit) : chunks;
        }, dispose() { disposals.push(id); } };
      };
      const controller = new AudioAuditionController(factory, () => {}, () => clock);
      try {
        await controller.start({ start: 0, end: firstEnd }, true, { rate });
        const pauses = updates.map(([at]) => ctx.suspend(at)), rendering = ctx.startRendering();
        for (let i = 0; i < updates.length; i++) {
          await pauses[i]; const before = controller.getPosition();
          controller.updateEnd(updates[i][1]); await settle();
          if (i === updates.length - 1) { release?.(); await settle(); }
          times.push({ at: ctx.currentTime, before, after: controller.getPosition(), phase: controller.state.phase });
          live.push(nodes.filter(node => node.buffer).length);
          bytes.push(nodes.reduce((total, node) => total + (node.buffer?.length ?? 0) * 4, 0));
          await ctx.resume();
        }
        const pcm = (await rendering).getChannelData(0);
        const deadline = sr * (.05 + updates.at(-1)[1] / 1000 / rate);
        let min = Infinity, max = -Infinity, jump = 0, zeroRun = 0, gap = 0, after = 0;
        // Ignore only the initial/final boundary sample, never a rebuild seam.
        for (let i = Math.ceil(sr * .05) + 1; i < Math.floor(deadline) - 1; i++) {
          min = Math.min(min, pcm[i]); max = Math.max(max, pcm[i]);
          jump = Math.max(jump, Math.abs(pcm[i] - pcm[i - 1]));
          zeroRun = pcm[i] === 0 ? zeroRun + 1 : 0; gap = Math.max(gap, zeroRun);
        }
        for (let i = Math.ceil(deadline); i < pcm.length; i++) after = Math.max(after, Math.abs(pcm[i]));
        controller.dispose();
        return { mode, rate, sr, times, opens, disposals, live, bytes, min, max, jump, gap, after,
          released: nodes.every(node => node.buffer === null) };
      } finally { controller.dispose(); }
    }
    for (const [rate, t] of [[.5, 1.72], [.6, 1.44], [.7, 1.23], [.75, 1.16], [.8, 1.08], [.9, .96], [1, .88]]) {
      for (const mode of ['single', 'pending-open', 'pending-read', 'resolved', 'rapid']) {
        rows.push(await run(mode, rate, mode === 'single' ? [[t, 990]]
          : [[t, 1000], [t + (mode === 'rapid' ? .008 : .024), 990]]));
      }
    }
    for (const sr of [44100, 48000, 96000]) {
      rows.push(await run('boundary', .5, [[3.997, 2150]], 4000, sr));
      rows.push(await run('boundary-control', .5, [[3.997, 2180]], 4000, sr));
      rows.push(await run('fractional-frame', .8, [[1.08, 990]], 2000, sr));
    }
    for (const interval of [.008, .016]) rows.push(await run('stack', .5,
      Array.from({ length: 6 }, (_, i) => [1.688 + i * interval, 1000 - i * 10])));
    // The second edit happens after the first fade has begun, then while its successor is pending.
    rows.push(await run('active-fade', .5, [[1.72, 1000], [1.774, 990], [1.782, 980], [1.79, 970]]));
    rows.push(await run('unsafe-active-fade', .5, [[1.72, 1000], [1.771, 990], [1.774, 944]]));
    for (const mode of ['late-open', 'late-read']) rows.push(await run(mode, .5, [[1.72, 1000], [1.8, 990]]));
    for (const rate of [.5, .6, .7, .75, .8, .9]) for (const end of [10, 20, 80]) {
      for (const at of [0, .002, .016]) rows.push(await run('before-start', rate, [[at, end]]));
    }
    return rows;
  });
  for (const result of results) {
    const detail = JSON.stringify(result);
    assert.equal(result.released, true, detail);
    assert(result.live.every(count => count <= 3), detail);
    assert(result.bytes.every(bytes => bytes <= 3 * 2 * 1024 * 1024), detail);
    assert.equal(new Set(result.disposals).size, result.disposals.length, detail);
    assert.equal(result.after, 0, detail);
    if (result.mode.startsWith('late-') || result.mode === 'unsafe-active-fade') {
      assert.equal(result.times.at(-1).phase, 'error', detail);
      assert.equal(result.live.at(-1), 0, detail);
    } else {
      assert(result.times.every(time => time.phase === 'playing' && time.before === time.after), detail);
      assert.equal(result.gap, 0, detail);
      assert(Math.abs(result.min - .5) < 1e-6 && Math.abs(result.max - .5) < 1e-6, detail);
      assert(result.jump < 1e-6, detail);
    }
  }
  return results;
}
