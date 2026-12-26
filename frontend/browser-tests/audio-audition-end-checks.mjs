import assert from 'node:assert/strict';

/** Production controller + WSOLA, memory PCM, real Chromium render thread.
 * Inspect BOTH sides of the new out point; a gain-only cutoff passes an after-only test.
 */
export async function checkDynamicAuditionEnd(page) {
  const results = await page.evaluate(async () => {
    const { AudioAuditionController } = await import('/src/media/audio/audition-controller.ts');
    const { TempoStretcher } = await import('/src/media/audio/tempo-stretcher.ts');
    const sr = 48000, results = [];
    const source = Float32Array.from({ length: sr * 3 }, (_, i) => i < sr ? 0 : .5 * Math.sin(2 * Math.PI * 1000 * i / sr));
    const peak = values => values.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
    const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
    for (const rate of [1, .5, .6, .7, .75, .8, .9]) {
      for (const mode of ['direct', 'shrink', 'extend', 'live-shrink', 'live-extend']) {
        const ctx = new OfflineAudioContext(1, Math.ceil(sr * (2 / rate + .2)), sr);
        const clock = { get currentTime() { return ctx.currentTime; }, sampleRate: sr, destination: ctx.destination,
          createBuffer: ctx.createBuffer.bind(ctx), createBufferSource: ctx.createBufferSource.bind(ctx),
          createGain: ctx.createGain.bind(ctx), state: 'running', resume: async () => {}, close: async () => {} };
        // Each reader owns a fresh processor, just like WorkerAuditionReader.
        const factory = () => {
          let processor, origin = 0;
          return { open: async tempo => {
            origin = tempo?.start ?? 0;
            processor = tempo ? new TempoStretcher(sr, 1, rate, origin) : null;
            return { channels: 1, sampleRate: sr };
          }, dispose() {}, read: async (a, b, limit = b) => {
            const first = processor ? Math.max(origin, a - .08) : a;
            const last = processor ? Math.min(limit, b + .08) : b;
            const chunks = [{ timestamp: first, sampleRate: sr, channels: [source.slice(Math.round(first * sr), Math.round(last * sr))] }];
            return processor ? processor.render(chunks, a, b, limit) : chunks;
          } };
        };
        const controller = new AudioAuditionController(factory, () => {}, () => clock);
        try {
          await controller.start({ start: 0, end: mode === 'direct' ? 1000 : 2000 }, true, { rate });
          let rendering, position = 0;
          if (mode.startsWith('live-')) {
            const suspended = ctx.suspend(.5); rendering = ctx.startRendering(); await suspended;
            position = controller.getPosition();
          }
          if (mode !== 'direct') { controller.updateEnd(1000); await settle(); }
          if (mode.endsWith('extend')) { controller.updateEnd(1500); await settle(); }
          if (controller.state.phase !== 'playing') throw Error(JSON.stringify(controller.state));
          const sameClock = controller.getPosition() === position;
          if (rendering) await ctx.resume(); else rendering = ctx.startRendering();
          const output = (await rendering).getChannelData(0);
          const end = mode.endsWith('extend') ? 1.5 : 1;
          const deadline = Math.round(sr * (.05 + end / rate));
          results.push({ rate, mode, sameClock, deadline,
            first: output.findIndex(value => Math.abs(value) > .0001),
            before: peak(output.subarray(0, deadline)), after: peak(output.subarray(deadline)),
            extended: peak(output.subarray(Math.round(sr * (.05 + 1.1 / rate)), deadline)) });
        } finally { controller.dispose(); }
      }
    }
    return results;
  });
  for (const result of results) {
    assert.equal(result.sameClock, true, JSON.stringify(result));
    assert.equal(result.after, 0, JSON.stringify(result));
    if (result.mode.endsWith('extend')) assert(result.extended > .4, JSON.stringify(result));
    else { assert.equal(result.before, 0, JSON.stringify(result)); assert.equal(result.first, -1); }
  }
  return results;
}
