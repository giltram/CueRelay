import { checkDynamicAuditionEnd } from './audio-audition-end-checks.mjs';
import { checkAuditionContinuity } from './audio-audition-continuity-checks.mjs';
import { checkWorkerAuditionContinuity } from './audio-audition-worker-continuity.mjs';
import { sameTab } from './link-navigation.mjs';
// Actual Web Audio render-thread PCM, MP4/WebCodecs and workbench lifecycle checks.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { codec, uiDocument } from './ass-codec.mjs';
import { checkShortcutFocus } from './shortcut-focus-checks.mjs';
import { unavailableAssPreview } from './ass-preview-fixture.mjs';

const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-audition-'));
const bounded = join(artifacts, 'bounded.mp4');
const file = join(artifacts, 'stereo.mp4'), silent = join(artifacts, 'silent.mp4'), unsupported = join(artifacts, 'unsupported.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
  'testsrc2=size=160x90:rate=25:duration=18', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=18',
  '-af', 'pan=stereo|c0=c0|c1=-1*c0', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', file]);
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'lavfi', '-i', 'aevalsrc=if(between(t\\,10\\,13)\\,0.125*sin(2*PI*440*t)\\,0.8*sin(2*PI*3000*t)):s=48000:d=18', '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', bounded]);
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-c:v', 'copy', '-an', silent]);
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-c:v', 'copy', '-c:a', 'alac', unsupported]);
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });
const page = await context.newPage(), errors = [], unexpected = [];
page.on('pageerror', error => errors.push(String(error)));
let overrides = {}, slowRate = .75, actor = 1, rejectSlowSave = false;
const settingPatches = [];
await context.route('**/api/**', async route => {
  if (await unavailableAssPreview(route)) return;
  if (new URL(route.request().url()).pathname === '/api/ass/import') {
    const result = codec('parse', route.request().postDataJSON());
    return route.fulfill({ status: result.status, json: result.body });
  }
  const path = new URL(route.request().url()).pathname;
  if (path === '/api/me/settings' && route.request().method() === 'PATCH') {
    const body = route.request().postDataJSON(); settingPatches.push(body);
    if (rejectSlowSave && body.slow_audition_rate !== undefined) return route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: '慢速试听保存失败' } } });
    if (body.slow_audition_rate !== undefined) slowRate = body.slow_audition_rate;
    if (body.shortcut_overrides !== undefined) overrides = body.shortcut_overrides;
    return route.fulfill({ json: { ...body, slow_audition_rate: slowRate, shortcut_overrides: overrides, audio_display_mode: 'spectrum', show_keyframes: true, show_video_keyframes: true, mouse_sets_cue_boundary: true } });
  }
  const fixtures = {
    '/api/auth/session': { user: { id: actor, username: 'audition-fixture', is_dev: false } },
    '/api/organizations': { organizations: [] },
    '/api/me/settings': { slow_audition_rate: actor === 1 ? slowRate : .75, shortcut_overrides: overrides, audio_display_mode: 'spectrum', mouse_sets_cue_boundary: true },
    '/api/ass/empty': { document: uiDocument() },
  };
  if (route.request().method() === 'GET' && fixtures[path]) return route.fulfill({ json: fixtures[path] });
  unexpected.push(`${route.request().method()} ${path}`); return route.abort();
});
// Observe native starts/stops, connections and closed contexts without changing output routing.
await context.addInitScript(() => {
  window.__audio = { contexts: [], nodes: [], workers: 0 };
  const Native = window.AudioContext;
  window.AudioContext = class extends Native {
    constructor(...args) {
      super(...args); window.__audio.contexts.push(this);
      const create = this.createBufferSource.bind(this);
      this.createBufferSource = () => {
        const node = create(), info = { node, connected: false, starts: [], stops: [] };
        window.__audio.nodes.push(info);
        const connect = node.connect.bind(node), disconnect = node.disconnect.bind(node), start = node.start.bind(node), stop = node.stop.bind(node);
        node.connect = (...args) => { info.connected = true; return connect(...args); };
        node.disconnect = (...args) => { info.connected = false; return disconnect(...args); };
        node.start = (...args) => { info.starts.push(args); return start(...args); };
        node.stop = (...args) => { info.stops.push(args); return stop(...args); };
        return node;
      };
    }
  };
  const WorkerNative = window.Worker;
  window.Worker = class extends WorkerNative {
    constructor(...args) { super(...args); window.__audio.workers++; }
    terminate() { window.__audio.workers--; return super.terminate(); }
  };
});
const base = process.env.AUDIO_AUDITION_URL || 'http://127.0.0.1:5173';
const report = { browser: browser.version(), artifacts };
try {
  await page.goto(`${base}/experiments/audio-audition.html`);
  // Test the production scheduler's rendered PCM, including a test tone immediately AFTER out.
  report.offline = await page.evaluate(async () => {
    const { scheduleAuditionChunks } = await import('/src/media/audio/audition-controller.ts');
    const sr = 48000, results = [];
    for (const [start, end] of [[.010, .011], [1.99, 2.03], [.123, 15.123]]) {
      const length = Math.ceil((end + .05) * sr), channels = [new Float32Array(length), new Float32Array(length)];
      for (let i = 0; i < length; i++) {
        const selected = i >= Math.round(start * sr) && i < Math.round(end * sr);
        // Nonselected test signal uses much larger amplitude to detect contamination.
        channels[0][i] = selected ? .125 : .875; channels[1][i] = -channels[0][i];
      }
      const context = new OfflineAudioContext(2, Math.ceil((end - start + .1) * sr), sr);
      const nodes = new Set();
      // Simulate segmented PCM with preserved timestamps; the range crosses the 2s boundary.
      for (let frame = 0; frame < length; frame += 2 * sr) {
        scheduleAuditionChunks(context, [{ timestamp: frame / sr, sampleRate: sr,
          channels: channels.map(c => c.subarray(frame, Math.min(length, frame + 2 * sr))) }],
        { start: start * 1000, end: end * 1000 }, .025, nodes);
      }
      const rendered = await context.startRendering();
      const first = Math.round(.025 * sr), last = first + Math.round((end - start) * sr);
      let outside = 0, error = 0;
      for (let c = 0; c < 2; c++) {
        const data = rendered.getChannelData(c);
        for (let i = 0; i < data.length; i++) {
          if (i < first || i >= last) outside = Math.max(outside, Math.abs(data[i]));
          else error = Math.max(error, Math.abs(data[i] - (c ? -.125 : .125)));
        }
      }
      results.push({ start, end, outside, error });
    }
    return results;
  });
  for (const result of report.offline) { assert.equal(result.outside, 0); assert.equal(result.error, 0); }

  // Actual browser-rendered PCM: production WSOLA + scheduler, every allowed speed,
  // long multi-window selections, antiphase channels, hard sample-bound range.
  report.slowOffline = await page.evaluate(async () => {
    const { scheduleAuditionChunks } = await import('/src/media/audio/audition-controller.ts');
    const { TempoStretcher } = await import('/src/media/audio/tempo-stretcher.ts');
    const { TEMPO_CONTEXT_SECONDS } = await import('/src/media/audio/audition-protocol.ts');
    const sr = 48000, start = 10, end = 17.123, results = [];
    for (const rate of [.5, .6, .7, .75, .8, .9]) {
      const processor = new TempoStretcher(sr, 2, rate, start);
      const duration = (end - start) / rate;
      const ctx = new OfflineAudioContext(2, Math.ceil((duration + .1) * sr), sr);
      for (let a = start; a < end; a += 2) {
        const b = Math.min(end, a + 2), lo = Math.max(start, a - TEMPO_CONTEXT_SECONDS), hi = Math.min(end, b + TEMPO_CONTEXT_SECONDS);
        const channels = Array.from({ length: 2 }, (_, c) => Float32Array.from({ length: Math.round((hi - lo) * sr) }, (_, i) => (c ? -1 : 1) * .25 * Math.sin(2 * Math.PI * 440 * (lo - start + i / sr))));
        const chunks = processor.render([{ timestamp: lo, sampleRate: sr, channels }], a, b, end);
        scheduleAuditionChunks(ctx, chunks, { start: start * 1000, end: b * 1000 }, .025, new Set(), ctx.destination, rate);
      }
      const data = await ctx.startRendering(), left = data.getChannelData(0), right = data.getChannelData(1);
      let crossings = 0, discontinuity = 0, outside = 0, stereoError = 0;
      for (let i = 0; i < left.length; i++) {
        if (i < .025 * sr || i >= Math.ceil((duration + .025) * sr)) outside = Math.max(outside, Math.abs(left[i]));
        if (i > sr && i < left.length - sr) {
          if (left[i - 1] <= 0 && left[i] > 0) crossings++;
          discontinuity = Math.max(discontinuity, Math.abs(left[i] - left[i - 1]));
        }
        stereoError = Math.max(stereoError, Math.abs(left[i] + right[i]));
      }
      results.push({ rate, sourceSeconds: end - start, outputSeconds: duration, frequency: crossings / ((left.length - 2 * sr - 1) / sr), discontinuity, outside, stereoError });
    }
    return results;
  });
  for (const result of report.slowOffline) {
    assert(Math.abs(result.frequency - 440) < 1, JSON.stringify(result));
    assert(result.discontinuity < .025, JSON.stringify(result));
    assert.equal(result.outside, 0); assert.equal(result.stereoError, 0);
  }

  report.slowTail = await page.evaluate(async () => {
    const { scheduleAuditionChunks } = await import('/src/media/audio/audition-controller.ts');
    const { TempoStretcher } = await import('/src/media/audio/tempo-stretcher.ts');
    const sr = 48000, results = [];
    for (const duration of [3, 3.003]) {
      const input = new Float32Array(Math.round(duration * sr)); input.fill(.125, input.length - 240);
      const processor = new TempoStretcher(sr, 1, .75, 0);
      const chunks = processor.render([{ timestamp: 0, sampleRate: sr, channels: [input] }], 0, duration);
      const ctx = new OfflineAudioContext(1, Math.ceil((duration / .75 + .1) * sr), sr);
      scheduleAuditionChunks(ctx, chunks, { start: 0, end: duration * 1000 }, .025, new Set(), ctx.destination, .75);
      const pcm = (await ctx.startRendering()).getChannelData(0);
      const finalFrame = Math.round((.025 + duration / .75) * sr) - 1;
      let outside = 0;
      for (let i = finalFrame + 1; i < pcm.length; i++) outside = Math.max(outside, Math.abs(pcm[i]));
      results.push({ duration, lastSample: pcm[finalFrame], outside });
    }
    return results;
  });
  for (const result of report.slowTail) { assert.equal(result.lastSample, .125); assert.equal(result.outside, 0); }

  report.stall = await page.evaluate(async () => {
    const { AudioAuditionController } = await import('/src/media/audio/audition-controller.ts');
    const ctx = new AudioContext({ sampleRate: 48000 });
    await ctx.audioWorklet.addModule('/experiments/audition-capture.worklet.js');
    const capture = new AudioWorkletNode(ctx, 'audition-capture', { outputChannelCount: [2] }); capture.connect(ctx.destination);
    const blocks = [];
    capture.port.onmessage = event => blocks.push(event.data);
    const create = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => { const node = create(); node.connect = () => AudioNode.prototype.connect.call(node, capture); return node; };
    const sr = 48000, samples = new Float32Array(sr).fill(.125);
    // Selected 200ms has amplitude .125; a loud 3kHz test tone starts exactly at out.
    for (let i = 9600; i < samples.length; i++) samples[i] = .8 * Math.sin(2 * Math.PI * 3000 * i / sr);
    const reader = { open: async () => ({ sampleRate: sr, channels: 2 }), dispose() {},
      // Deliberately return uncropped source: the scheduler must enforce the boundary too.
      read: async () => [{ timestamp: 0, sampleRate: sr, channels: [samples, samples] }] };
    const controller = new AudioAuditionController(() => reader, () => {}, () => ctx);
    await controller.start({ start: 0, end: 200 });
    const origin = window.__audio.nodes.at(-1).starts[0][0];
    while (ctx.currentTime < origin + .17) await new Promise(resolve => setTimeout(resolve, 5));
    const before = ctx.currentTime, until = performance.now() + 80;
    while (performance.now() < until) {} // Cross the scheduled out point while JS is blocked.
    const after = ctx.currentTime;
    await new Promise(resolve => setTimeout(resolve, 150));
    let peak = 0, afterOutPeak = 0;
    for (const block of blocks) for (const channel of block.channels) for (let i = 0; i < channel.length; i++) {
      peak = Math.max(peak, Math.abs(channel[i]));
      if ((block.frame + i) / sr >= origin + .2 + 1e-6) afterOutPeak = Math.max(afterOutPeak, Math.abs(channel[i]));
    }
    const result = { before, after, out: origin + .2, peak, afterOutPeak, blocks: blocks.length, phase: controller.state.phase };
    controller.dispose(); capture.disconnect(); return result;
  });
  assert(report.stall.before < report.stall.out && report.stall.after > report.stall.out, JSON.stringify(report.stall));
  assert(report.stall.blocks > 20); assert.equal(report.stall.peak, .125); assert.equal(report.stall.afterOutPeak, 0); assert.equal(report.stall.phase, 'finished');

  // Route only the final output through capture; retain internal window gains.
  // Capture actual rendered audio: shortened deadlines remain sample-bounded, and extending
  // beyond the originally decoded end fetches a continuous continuation on the same clock.
  report.liveEnd = await page.evaluate(async () => {
    const { AudioAuditionController } = await import('/src/media/audio/audition-controller.ts');
    const results = [];
    for (const [originalEnd, edits, finalEnd] of [[1200, [650], 650], [800, [500, 1200], 1200]]) {
      const ctx = new AudioContext({ sampleRate: 48000 });
      await ctx.audioWorklet.addModule('/experiments/audition-capture.worklet.js');
      const capture = new AudioWorkletNode(ctx, 'audition-capture', { outputChannelCount: [2] });
      capture.connect(ctx.destination);
      const blocks = []; capture.port.onmessage = event => blocks.push(event.data);
      const createGain = ctx.createGain.bind(ctx);
      ctx.createGain = () => {
        const output = createGain();
        output.connect = destination => AudioNode.prototype.connect.call(output, destination === ctx.destination ? capture : destination);
        return output;
      };
      const source = { open: async () => ({ sampleRate: 48000, channels: 2 }), dispose() {},
        read: async (start, end) => [{ timestamp: start, sampleRate: 48000,
          channels: [new Float32Array(Math.round((end - start) * 48000)).fill(.125)] }] };
      const controller = new AudioAuditionController(() => source, () => {}, () => ctx);
      await controller.start({ start: 0, end: originalEnd }, true);
      const origin = window.__audio.nodes.at(-1).starts[0][0];
      while (ctx.currentTime < origin + .1) await new Promise(resolve => setTimeout(resolve, 5));
      for (const end of edits) controller.updateEnd(end);
      while (ctx.currentTime < origin + finalEnd / 1000 + .1) await new Promise(resolve => setTimeout(resolve, 10));
      await new Promise(resolve => setTimeout(resolve, 100));
      let insideError = 0, afterOutPeak = 0, insideFrames = 0, firstMismatch = null;
      for (const block of blocks) for (let i = 0; i < (block.channels[0]?.length ?? 0); i++) {
        const time = (block.frame + i) / 48000, value = block.channels[0][i];
        if (time > origin + .001 && time < origin + finalEnd / 1000 - .001) {
          insideError = Math.max(insideError, Math.abs(value - .125)); insideFrames++;
          if (value !== .125 && firstMismatch === null) firstMismatch = time - origin;
        }
        if (time > origin + finalEnd / 1000 + .001) afterOutPeak = Math.max(afterOutPeak, Math.abs(value));
      }
      results.push({ originalEnd, finalEnd, insideError, insideFrames, firstMismatch, afterOutPeak, phase: controller.state.phase });
      controller.dispose(); capture.disconnect();
    }
    return results;
  });
  for (const result of report.liveEnd) {
    assert(result.insideFrames > 30000); assert.equal(result.insideError, 0, JSON.stringify(result));
    assert.equal(result.afterOutPeak, 0); assert.equal(result.phase, 'finished');
  }

  // Actual independent Worker: MP4 decode, long streaming, replacement, errors, hide and unmount.
  await page.locator('#file').setInputFiles(file);
  const probePhase = phase => page.waitForFunction(phase => JSON.parse(document.querySelector('#state').textContent).phase === phase, phase);
  await page.evaluate(() => { window.__pureToneFile = document.querySelector('#file').files[0]; });
  await page.locator('#file').setInputFiles(bounded);
  // Real MP4 -> production Worker -> Web Audio output, independent from video speed.
  report.slowWorker = await page.evaluate(async () => {
    const { AudioAuditionController } = await import('/src/media/audio/audition-controller.ts');
    const { WorkerAuditionReader } = await import('/src/media/audio/audition-reader.ts');
    const boundedFile = document.querySelector('#file').files[0];
    const results = [];
    for (const edit of ['none', 'shorten', 'extend']) {
      const ctx = new AudioContext({ sampleRate: 48000 });
      await ctx.audioWorklet.addModule('/experiments/audition-capture.worklet.js');
      const capture = new AudioWorkletNode(ctx, 'audition-capture', { outputChannelCount: [2] }); capture.connect(ctx.destination);
      const blocks = []; capture.port.onmessage = event => blocks.push(event.data);
      const createGain = ctx.createGain.bind(ctx);
      ctx.createGain = () => { const gain = createGain(); gain.connect = destination => AudioNode.prototype.connect.call(gain, destination === ctx.destination ? capture : destination); return gain; };
      const controller = new AudioAuditionController(() => new WorkerAuditionReader(edit === 'extend' ? window.__pureToneFile : boundedFile), () => {}, () => ctx);
      const before = performance.now();
      await controller.start({ start: 10000, end: edit === 'extend' ? 11200 : 13000 }, true, { rate: .75 });
      const latencyMs = performance.now() - before;
      // Earliest start in this controller is the source origin (not the last scheduled window).
      const nodes = window.__audio.nodes.filter(n => n.node.context === ctx);
      const actualOrigin = Math.min(...nodes.flatMap(n => n.starts.map(a => a[0])));
      while (ctx.currentTime < actualOrigin + .4) await new Promise(r => setTimeout(r, 5));
      if (edit === 'shorten') controller.updateEnd(11500);
      if (edit === 'extend') controller.updateEnd(14000);
      while (ctx.currentTime < actualOrigin + 2) await new Promise(r => setTimeout(r, 5));
      const positionAtTwoSeconds = controller.getPosition();
      while (controller.state.phase === 'playing') await new Promise(r => setTimeout(r, 10));
      await new Promise(r => setTimeout(r, 100));
      const final = edit === 'shorten' ? 11500 : edit === 'extend' ? 14000 : 13000;
      const duration = (final - 10000) / 1000 / .75;
      let crossings = 0, first = Infinity, last = -Infinity, afterOut = 0, stereoError = 0, discontinuity = 0, previous = 0, measuredFrames = 0, lowRe = 0, lowIm = 0, highRe = 0, highIm = 0;
      for (const block of blocks) for (let i = 0; i < (block.channels[0]?.length ?? 0); i++) {
        const time = (block.frame + i) / 48000 - actualOrigin, value = block.channels[0][i];
        if (Math.abs(value) > .005) { first = Math.min(first, time); last = Math.max(last, time); }
        if (time > duration + .001) afterOut = Math.max(afterOut, Math.abs(value));
        // Boundary contamination includes the first/last grains, where reading adjacent
        // speech would leak. Only pitch counting excludes AAC/transient edge effects.
        if (time >= 0 && time < duration) {
          lowRe += value * Math.cos(2 * Math.PI * 440 * time); lowIm += value * Math.sin(2 * Math.PI * 440 * time);
          highRe += value * Math.cos(2 * Math.PI * 3000 * time); highIm += value * Math.sin(2 * Math.PI * 3000 * time);
        }
        if (time > .1 && time < duration - .1) {
          if (previous <= 0 && value > 0) crossings++;
          measuredFrames++;
          discontinuity = Math.max(discontinuity, Math.abs(value - previous));
          stereoError = Math.max(stereoError, Math.abs(value + (block.channels[1]?.[i] ?? 0)));
        }
        previous = value;
      }
      results.push({ edit, latencyMs, duration, audibleSeconds: last - first, frequency: crossings / (measuredFrames / 48000), positionAtTwoSeconds, adjacentToneRatio: Math.hypot(highRe, highIm) / Math.hypot(lowRe, lowIm), afterOut, stereoError, discontinuity, phase: controller.state.phase, finalPosition: controller.getPosition() });
      controller.dispose(); capture.disconnect();
    }
    return results;
  });
  for (const result of report.slowWorker) {
    assert.equal(result.phase, 'finished', JSON.stringify(result));
    assert(Math.abs(result.frequency - 440) < 2, JSON.stringify(result));
    assert(Math.abs(result.audibleSeconds - result.duration) < .04, JSON.stringify(result));
    assert(Math.abs(result.positionAtTwoSeconds - 11500) < 45, JSON.stringify(result));
    assert(result.adjacentToneRatio < .02, JSON.stringify(result));
    assert.equal(result.afterOut, 0); if (result.edit === 'extend') assert(result.stereoError < .01); assert(result.discontinuity < .08, JSON.stringify(result));
  }
  await page.locator('#file').setInputFiles(file);
  await page.locator('#long').click(); await probePhase('playing');
  await page.waitForTimeout(2300);
  assert(Number(await page.locator('#position').textContent()) > 2000);
  await probePhase('finished'); assert.equal(JSON.parse(await page.locator('#state').textContent()).position, 15000);
  await page.locator('#start').click(); await probePhase('finished');
  assert.equal(JSON.parse(await page.locator('#state').textContent()).position, 1870);
  await page.locator('#long').click(); await probePhase('playing');
  await page.locator('#file').setInputFiles(silent); await probePhase('idle');
  await page.locator('#start').click(); await probePhase('error'); assert.match(await page.locator('#state').textContent(), /没有音轨/);
  await page.locator('#file').setInputFiles(unsupported); await probePhase('idle');
  await page.locator('#slow').click(); await probePhase('error'); assert.match(await page.locator('#state').textContent(), /无法.*解码/);
  assert.equal(JSON.parse(await page.locator('#state').textContent()).rate, undefined);
  await page.locator('#file').setInputFiles(file); await probePhase('idle');
  await page.locator('#slow-long').click(); await probePhase('playing');
  await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).rate === .75);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide'))); await probePhase('idle');
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await page.locator('#slow-long').click(); await probePhase('playing');
  await page.locator('#hide').click(); await probePhase('idle');
  await page.locator('#hide').click();
  await page.locator('#slow-long').click(); await probePhase('playing');
  await page.locator('#mount').click();
  await page.waitForFunction(() => window.__audio.contexts.every(c => c.state === 'closed') && window.__audio.nodes.every(n => !n.connected));
  assert.equal(await page.evaluate(() => window.__audio.workers), 0);
  report.lifecycle = true;

  await page.goto(`${base}/workspace/local`);
  await page.getByLabel('导入本地视频').setInputFiles(file);
  const timeline = page.locator('.audio-timeline'), video = page.locator('video');
  await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.state === 'ready');
  const phase = p => page.waitForFunction(p => document.querySelector('.audio-timeline')?.dataset.auditionPhase === p, p);
  const start = page.getByRole('textbox', { name: '入点', exact: true }), end = page.getByRole('textbox', { name: '出点', exact: true });
  await start.fill('0:00:01.23'); await end.fill('0:00:01.87');
  await video.evaluate(v => { v.currentTime = 5; }); await page.waitForFunction(() => !document.querySelector('video').seeking);
  const snapshot = await page.locator('.cue-list tbody').innerText();
  const audition = async key => { await page.locator('main').focus(); await page.keyboard.press(key); await phase('playing'); };
  await video.evaluate(v => { v.playbackRate = 1.5; });
  await audition('Shift+S'); await page.locator('.audio-audition-rate').waitFor();
  assert.equal(await page.locator('.audio-audition-rate').textContent(), '0.75×');
  await timeline.screenshot({ path: join(artifacts, 'slow-timeline.png') });
  assert.equal(await page.locator('.audio-audition-rate').evaluate(e => getComputedStyle(e).pointerEvents), 'none');
  assert.equal(await video.evaluate(v => v.playbackRate), 1.5);
  await audition('Shift+S'); // restarts from the same draft in point
  assert(Number(await timeline.getAttribute('data-audition-time')) < 1400);
  await audition('Space');
  assert.equal(await page.locator('.audio-audition-rate').count(), 0);
  await phase('finished');
  await audition('Shift+S'); await phase('finished');
  assert.equal(await page.locator('.audio-audition-rate').count(), 0);
  await video.evaluate(v => { v.playbackRate = 1; });
  await audition('Space');
  await page.waitForFunction(() => Number(document.querySelector('.audio-timeline').dataset.auditionTime) > 1400);
  assert(await video.evaluate(v => v.paused && v.currentTime === 5));
  assert.equal(await page.locator('.video-progress').inputValue(), '5000');
  await phase('finished'); assert.equal(await timeline.getAttribute('data-audition-time'), '1870');
  // Shift+Space repeats the draft selection without moving video, then synchronously stops.
  const beforeLoop = await page.evaluate(() => window.__audio.nodes.length);
  await audition('Shift+Space');
  await page.waitForFunction(count => window.__audio.nodes.length >= count + 3, beforeLoop);
  assert(await video.evaluate(v => v.paused && v.currentTime === 5));
  assert.equal(await page.locator('.cue-list tbody').innerText(), snapshot);
  await page.evaluate(() => document.querySelector('main').dispatchEvent(new KeyboardEvent('keydown', {
    code: 'Space', shiftKey: true, repeat: true, bubbles: true,
  })));
  assert.equal(await timeline.getAttribute('data-audition-phase'), 'playing');
  await page.keyboard.press('Shift+Space'); await phase('idle');
  const stoppedCount = await page.evaluate(() => window.__audio.nodes.length);
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => window.__audio.nodes.length), stoppedCount);
  assert(await page.evaluate(() => window.__audio.nodes.every(n => !n.connected)));
  await start.focus(); await page.keyboard.press('Shift+Space');
  assert.equal(await timeline.getAttribute('data-audition-phase'), 'idle');
  await start.fill('0:00:01.23');
  // A single audition replaces a loop and finishes instead of restarting it.
  await audition('Shift+Space'); await audition('Space'); await phase('finished');
  await page.waitForTimeout(900);
  assert.equal(await timeline.getAttribute('data-audition-phase'), 'finished');
  report.loopSelection = true;
  // Q/W/E/D keep their existing interval calculations, all without moving video.
  for (const [key, endpoint] of [['KeyQ', 1230], ['KeyW', 2370], ['KeyE', 1730], ['KeyD', 1870]]) {
    await audition(key); await phase('finished');
    assert.equal(Number(await timeline.getAttribute('data-audition-time')), endpoint);
    assert(await video.evaluate(v => v.paused && v.currentTime === 5));
  }
  const clickEnd = async time => {
    const stage = page.locator('.audio-stage'), rect = await stage.boundingBox();
    const view = await timeline.evaluate(el => ({ start: +el.dataset.start, end: +el.dataset.end }));
    await stage.click({ button: 'right', position: { x: (time / 1000 - view.start) / (view.end - view.start) * rect.width, y: rect.height * .65 } });
  };
  await start.fill('0:00:00.00'); await end.fill('0:00:02.00');
  await audition('Space'); await clickEnd(3300);
  await page.waitForFunction(() => +document.querySelector('.audio-timeline').dataset.auditionTime > 2100);
  assert.equal(await timeline.getAttribute('data-audition-phase'), 'playing');
  await phase('finished'); assert.equal(await timeline.getAttribute('data-audition-time'), '3300');
  await end.fill('0:00:04.00'); await audition('Space'); await clickEnd(1500);
  await phase('finished'); assert.equal(await timeline.getAttribute('data-audition-time'), '1500');
  await end.fill('0:00:04.00'); await audition('Space');
  const endHandle = page.getByRole('slider', { name: /^字幕出点/ });
  const handleRect = await endHandle.boundingBox(), stageRect = await page.locator('.audio-stage').boundingBox();
  const view = await timeline.evaluate(el => ({ start: +el.dataset.start, end: +el.dataset.end }));
  await page.mouse.move(handleRect.x + handleRect.width / 2, handleRect.y + handleRect.height / 2);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(stageRect.x + (2.2 - view.start) / (view.end - view.start) * stageRect.width, handleRect.y + handleRect.height / 2, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  await phase('finished'); assert.equal(await timeline.getAttribute('data-audition-time'), '2200');
  await end.fill('0:00:04.00'); await audition('Space');
  await page.waitForFunction(() => +document.querySelector('.audio-timeline').dataset.auditionTime > 800);
  await clickEnd(300); await phase('finished');
  assert.equal(await timeline.getAttribute('data-audition-time'), '300');
  assert(await page.evaluate(() => window.__audio.nodes.every(n => !n.connected)));
  assert(await video.evaluate(v => v.paused && v.currentTime === 5));
  report.liveBoundaryEdits = true;
  // Repeated requests start afresh; frequency view requests never cancel the audition.
  await start.fill('0:00:00.00'); await end.fill('0:00:15.00');
  await audition('Space'); await page.waitForTimeout(350);
  await page.keyboard.press('KeyS'); await phase('playing');
  assert(Number(await timeline.getAttribute('data-audition-time')) < 350);
  const stage = page.locator('.audio-stage'); await stage.hover();
  await page.mouse.wheel(0, 200); await page.keyboard.down('Shift'); await page.mouse.wheel(0, -100); await page.keyboard.up('Shift');
  await page.waitForTimeout(400); assert.equal(await timeline.getAttribute('data-audition-phase'), 'playing');
  // Ordinary playback and active seek synchronously cancel every scheduled audition node.
  await page.getByRole('button', { name: '播放 / 暂停', exact: true }).click();
  await phase('idle'); await page.waitForFunction(() => !document.querySelector('video').paused);
  assert(await page.evaluate(() => window.__audio.nodes.every(n => !n.connected)));
  await audition('Space'); assert(await video.evaluate(v => v.paused));
  await page.locator('.video-progress').fill('7000'); await phase('idle');
  assert(await video.evaluate(v => v.paused && Math.abs(v.currentTime - 7) < .01));
  assert(await page.evaluate(() => window.__audio.nodes.every(n => !n.connected)));
  // Focus / IME guards and personal shortcut configuration remain in control.
  await start.focus(); await page.keyboard.press('Space'); assert.equal(await timeline.getAttribute('data-audition-phase'), 'idle');
  await start.fill('0:00:00.00'); await page.locator('main').focus();
  await page.locator('main').dispatchEvent('compositionstart'); await page.keyboard.press('Space');
  await page.locator('main').dispatchEvent('compositionend'); assert.equal(await timeline.getAttribute('data-audition-phase'), 'idle');
  await start.focus(); await page.keyboard.press('Shift+S');
  assert.equal(await timeline.getAttribute('data-audition-phase'), 'idle');
  await start.fill('0:00:00.00');
  await page.locator('main').focus();
  await page.locator('main').dispatchEvent('compositionstart'); await page.keyboard.press('Shift+S');
  await page.locator('main').dispatchEvent('compositionend');
  await page.locator('main').dispatchEvent('keydown', { code: 'KeyS', shiftKey: true, repeat: true, bubbles: true });
  assert.equal(await timeline.getAttribute('data-audition-phase'), 'idle');
  overrides = { selection: ['Shift+KeyS'] }; // legacy binding retains normal speed
  await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === '/api/me/settings'), page.evaluate(() => dispatchEvent(new Event('focus')))]);
  await audition('Shift+S'); await page.waitForTimeout(100);
  assert.equal(await page.locator('.audio-audition-rate').count(), 0);
  overrides = { 'slow-selection': ['KeyT'] }; slowRate = .6;
  await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === '/api/me/settings'), page.evaluate(() => dispatchEvent(new Event('focus')))]);
  await audition('KeyT'); await page.locator('.audio-audition-rate').waitFor();
  assert.equal(await page.locator('.audio-audition-rate').textContent(), '0.6×');
  await audition('Shift+Space'); assert.equal(await page.locator('.audio-audition-rate').count(), 0);
  await audition('KeyT'); await page.locator('.audio-audition-rate').waitFor();
  await page.keyboard.press('Shift+Space'); await phase('playing');
  assert.equal(await page.locator('.audio-audition-rate').count(), 0);
  await page.keyboard.press('Shift+Space'); await phase('idle');
  overrides = { selection: ['KeyR'] };
  await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === '/api/me/settings'), page.evaluate(() => dispatchEvent(new Event('focus')))]);
  await page.waitForTimeout(50); await page.keyboard.press('Space'); assert.equal(await timeline.getAttribute('data-audition-phase'), 'idle');
  await audition('KeyR');
  const beforeFullscreen = await video.evaluate(v => v.currentTime);
  await page.getByRole('button', { name: '切换视频全屏', exact: true }).click(); await phase('idle');
  assert(await video.evaluate((v, t) => v.paused && v.currentTime === t, beforeFullscreen));
  await page.keyboard.press('Space'); await page.waitForFunction(() => !document.querySelector('video').paused);
  await page.keyboard.press('Space'); assert(await video.evaluate(v => v.paused));
  await page.evaluate(() => document.exitFullscreen());
  assert.equal(await page.locator('.cue-list tbody').innerText(), snapshot);
  assert.equal(await start.inputValue(), '0:00:00.00'); assert.equal(await end.inputValue(), '0:00:15.00');
  await audition('KeyR');
  await sameTab(page.getByRole('link', { name: 'CueRelay', exact: true }));
  await page.getByRole('dialog').getByRole('button', { name: '明确放弃并继续', exact: true }).click();
  await page.waitForFunction(() => window.__audio.contexts.every(c => c.state === 'closed'));
  assert(await page.evaluate(() => window.__audio.nodes.every(n => !n.connected)));
  report.workbench = true;
  overrides = {};
  report.shortcutFocus = await checkShortcutFocus({ newPage: options => context.newPage(options) }, `${base}/workspace/local`, file);
  slowRate = .75; overrides = {};
  const settingsPage = await context.newPage();
  settingsPage.on('pageerror', e => errors.push(String(e)));
  await settingsPage.goto(`${base}/settings`);
  const rateChoice = settingsPage.getByLabel('慢速试听速度', { exact: true });
  await rateChoice.waitFor(); assert.equal(await rateChoice.inputValue(), '0.75');
  assert.deepEqual(await rateChoice.locator('option').evaluateAll(options => options.map(o => o.value)), ['0.5', '0.6', '0.7', '0.75', '0.8', '0.9']);
  await rateChoice.selectOption('0.6');
  slowRate = .9;
  await Promise.all([settingsPage.waitForResponse(r => new URL(r.url()).pathname === '/api/me/settings'), settingsPage.evaluate(() => dispatchEvent(new Event('focus')))]);
  assert.equal(await rateChoice.inputValue(), '0.6'); // unsaved local choice survives refresh
  rejectSlowSave = true;
  await settingsPage.getByRole('button', { name: '保存显示设置', exact: true }).click();
  await settingsPage.getByText('慢速试听保存失败', { exact: true }).waitFor();
  assert.equal(await rateChoice.inputValue(), '0.6'); assert.equal(slowRate, .9);
  rejectSlowSave = false;
  await settingsPage.getByRole('button', { name: '保存显示设置', exact: true }).click();
  await settingsPage.getByText('已保存', { exact: true }).waitFor();
  assert.equal(slowRate, .6); assert.equal(settingPatches.at(-1).slow_audition_rate, .6);
  await settingsPage.reload(); await rateChoice.waitFor(); assert.equal(await rateChoice.inputValue(), '0.6');
  slowRate = .8;
  await Promise.all([settingsPage.waitForResponse(r => new URL(r.url()).pathname === '/api/me/settings'), settingsPage.evaluate(() => dispatchEvent(new Event('focus')))]);
  await settingsPage.waitForFunction(() => [...document.querySelectorAll('select')].some(s => s.getAttribute('aria-label') === '慢速试听速度' && s.value === '0.8'));
  await settingsPage.getByRole('button', { name: '保存快捷键', exact: true }).click();
  await settingsPage.getByText('已保存', { exact: true }).waitFor();
  assert(!('slow_audition_rate' in settingPatches.at(-1)));
  await settingsPage.screenshot({ path: join(artifacts, 'slow-settings.png'), fullPage: true });
  actor = 2; await settingsPage.reload(); await rateChoice.waitFor();
  assert.equal(await rateChoice.inputValue(), '0.75');
  actor = 1; await settingsPage.close(); report.slowSettings = true;
  report.dynamicEnd = await checkDynamicAuditionEnd(page);
  report.continuity = await checkAuditionContinuity(page);
  const continuityPage = await context.newPage();
  try {
    await continuityPage.goto(`${base}/experiments/audio-audition.html`);
    await continuityPage.locator('#file').setInputFiles(file);
    await continuityPage.evaluate(() => { window.__pureToneFile = document.querySelector('#file').files[0]; });
    report.workerContinuity = await checkWorkerAuditionContinuity(continuityPage);
  } finally { await continuityPage.close(); }
  assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
  writeFileSync(join(artifacts, 'result.json'), JSON.stringify(report, null, 2));
  console.log('PASS', JSON.stringify(report, null, 2));
} catch (error) {
  await page.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {});
  console.error('artifacts:', artifacts, error); throw error;
} finally { await context.close(); await browser.close(); }
