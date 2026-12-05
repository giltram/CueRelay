// Real encoded media, Worker cancellation, canvas coordinates, settings and history.
// Isolated HTTP fixtures; no application database or development account writes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect } from 'playwright/test';
import { uiDocument } from './ass-codec.mjs';
import { unavailableAssPreview } from './ass-preview-fixture.mjs';

const dir = mkdtempSync(join(tmpdir(), 'cuerelay-keyframes-browser-'));
const file = join(dir, 'keyframes.mp4'), silent = join(dir, 'silent.mp4');
const largeCluster = join(dir, 'large-cluster.webm');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
  'testsrc2=s=1280x720:r=30:d=4', '-an', '-c:v', 'libvpx-vp9', '-lossless', '1',
  '-deadline', 'realtime', '-cpu-used', '8', '-g', '120', '-cluster_time_limit', '30000',
  '-cluster_size_limit', '100000000', largeCluster]);
for (const [path, audio] of [[file, true], [silent, false]]) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=160x90:r=24:d=20',
    ...(audio ? ['-f', 'lavfi', '-i', 'sine=frequency=1000:sample_rate=48000:duration=20'] : []),
    '-c:v', 'libx264', '-g', audio ? '24' : '48', '-keyint_min', audio ? '24' : '48', '-sc_threshold', '0', '-bf', '3',
    '-pix_fmt', 'yuv420p', ...(audio ? ['-c:a', 'aac'] : []), path]);
}
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true });
const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });
const errors = [], unexpected = [];
context.on('page', p => p.on('pageerror', error => errors.push(String(error))));
const settings = { handbook_seen: true, shortcut_overrides: {}, audio_display_mode: 'spectrum', mouse_sets_cue_boundary: true, show_keyframes: true, show_video_keyframes: true };
const empty = uiDocument(); empty.cues = [];
const document = { ...empty, cues: [[1000, 2000], [3000, 5000], [6040, 7000]].map(([start_ms, end_ms], i) =>
  ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, start_ms, end_ms, style_id: empty.styles[0].id, text: '' })) };
await context.route('**/api/**', async route => {
  if (await unavailableAssPreview(route)) return;
  const path = new URL(route.request().url()).pathname;
  if (path === '/api/me/settings') {
    if (route.request().method() === 'PATCH') Object.assign(settings, route.request().postDataJSON());
    return route.fulfill({ json: settings });
  }
  const fixtures = { '/api/auth/session': { user: { id: 1, username: 'keyframe-fixture', is_dev: false } },
    '/api/organizations': { organizations: [] }, '/api/ass/empty': { document: empty }, '/api/ass/import': { document } };
  if (fixtures[path]) return route.fulfill({ json: fixtures[path] });
  unexpected.push(`${route.request().method()} ${path}`); await route.abort();
});
await context.addInitScript(() => {
  // Retain callbacks explicitly to simulate a queued result delivered after cleanup.
  window.__keyframeTasks = []; window.__holdKeyframes = false; window.__keyframeReplies = [];
  const Native = window.Worker;
  window.Worker = class extends Native {
    constructor(url, options) {
      super(url, options);
      if (!String(url).includes('keyframes.worker')) return;
      const task = { terminated: false }; window.__keyframeTasks.push(task);
      const stop = this.terminate.bind(this);
      this.terminate = () => { task.terminated = true; stop(); };
      let handler;
      Object.defineProperty(this, 'onmessage', { get: () => handler, set: value => { handler = value; } });
      this.addEventListener('message', event => {
        const callback = handler;
        const deliver = () => callback?.(event);
        if (window.__holdKeyframes) window.__keyframeReplies.push(deliver); else deliver();
      });
    }
  };
});
const page = await context.newPage(); page.setDefaultTimeout(20000);
const stage = page.locator('.audio-stage');
const start = page.getByRole('textbox', { name: '入点', exact: true });
const end = page.getByRole('textbox', { name: '出点', exact: true });
const readView = () => page.locator('.audio-timeline').evaluate(el => ({ start: +el.dataset.start, span: +el.dataset.end - +el.dataset.start }));
async function reset() {
  await start.fill('0:00:03.00'); await end.fill('0:00:05.00');
  await expect(page.locator('.audio-boundary.start')).toHaveAttribute('aria-valuenow', '3000');
  await expect(page.locator('.audio-boundary.end')).toHaveAttribute('aria-valuenow', '5000');
}
async function near(time, offset = 6, button = 'left', shift = false) {
  const box = await stage.boundingBox(), view = await readView();
  await stage.click({ button, modifiers: shift ? ['Shift'] : [], position: { x: (time - view.start) / view.span * box.width + offset, y: box.height * .65 } });
}
async function drag(point, time, shift = false) {
  const slider = page.getByRole('slider', { name: point === 'start' ? /^字幕入点/ : /^字幕出点/ });
  const handle = await slider.boundingBox(), box = await stage.boundingBox(), view = await readView();
  const button = point === 'start' ? 'left' : 'right';
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down({ button });
  await page.mouse.move(box.x + (time - view.start) / view.span * box.width + 6, handle.y + handle.height / 2, { steps: 6 });
  await page.mouse.up({ button }); if (shift) await page.keyboard.up('Shift');
}
const ink = (p, selector) => p.locator(selector).evaluate(c => Array.from(c.getContext('2d').getImageData(0, 0, c.width, 1).data).filter((_, i) => i % 4 === 3).filter(Boolean).length);
async function ready(p = page) { await expect.poll(() => ink(p, '.video-keyframes')).toBeGreaterThan(5); }
async function changeDisplay(show, videoShow = true, mode = 'spectrum') {
  const popup = context.waitForEvent('page'); await page.getByRole('link', { name: '设置', exact: true }).click();
  const p = await popup;
  await expect(p.getByLabel('显示音频关键帧并吸附', { exact: true })).toBeChecked({ checked: settings.show_keyframes });
  await p.getByLabel('显示音频关键帧并吸附', { exact: true }).setChecked(show);
  await expect(p.getByLabel('显示视频进度条关键帧', { exact: true })).toBeChecked({ checked: settings.show_video_keyframes });
  await p.getByLabel('显示视频进度条关键帧', { exact: true }).setChecked(videoShow);
  await p.getByLabel('音频显示模式', { exact: true }).selectOption(mode);
  await p.getByRole('button', { name: '保存显示设置', exact: true }).click(); await p.getByText('已保存', { exact: true }).waitFor();
  await p.reload(); await expect(p.getByLabel('显示音频关键帧并吸附', { exact: true })).toBeChecked({ checked: show });
  await expect(p.getByLabel('显示视频进度条关键帧', { exact: true })).toBeChecked({ checked: videoShow });
  await p.screenshot({ path: join(dir, 'settings.png'), fullPage: true }); await p.close();
  await page.bringToFront(); await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => ink(page, '.video-keyframes')).toBe(videoShow ? 20 : 0);
  if (show) await expect.poll(() => ink(page, '.audio-keyframes')).toBeGreaterThan(0);
  else await expect.poll(() => ink(page, '.audio-keyframes')).toBe(0);
}
try {
  await page.goto((process.env.KEYFRAMES_URL || 'http://127.0.0.1:5251') + '/workspace/local');
  await page.getByLabel('导入本地视频').setInputFiles(file); await ready();
  await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.state === 'ready');
  await page.getByLabel('导入 ASS / SRT 字幕').setInputFiles({ name: 'keyframes.ass', mimeType: 'text/plain', buffer: Buffer.from('fixture') });
  await page.getByRole('button', { name: '选择第 2 行', exact: true }).click();
  await page.locator('video').evaluate(video => { video.currentTime = 4.5; });
  await page.waitForFunction(() => !document.querySelector('video').seeking);
  for (const shift of [false, true]) {
    await reset(); await near(8, 6, 'left', shift); assert.equal((await start.inputValue()) === '0:00:08.00', !shift);
    await near(9, -6, 'right', shift); assert.equal((await end.inputValue()) === '0:00:09.00', !shift);
    for (const point of ['start', 'end']) {
      await reset(); await drag(point, point === 'start' ? 8 : 9, shift);
      const input = point === 'start' ? start : end, expected = point === 'start' ? '0:00:08.00' : '0:00:09.00';
      if (shift) await expect(input).not.toHaveValue(expected);
      else await expect(input, `drag ${point} snaps`).toHaveValue(expected);
    }
  }
  await reset(); await near(8, 12); assert.notEqual(await start.inputValue(), '0:00:08.00');
  await reset(); await near(6.04, 0); assert.equal(await start.inputValue(), '0:00:06.04'); // Cue endpoint wins over keyframe at 6.
  await reset(); await drag('end', 9);
  await page.locator('main.editor-workbench').focus(); await page.keyboard.press('Control+z'); assert.equal(await end.inputValue(), '0:00:05.00');
  await page.keyboard.press('Control+Shift+z'); assert.equal(await end.inputValue(), '0:00:09.00');
  assert.equal(await page.locator('video').evaluate(v => v.currentTime), 4.5);
  assert.deepEqual(await page.locator('.cue-list tbody tr').nth(1).locator('.time-cell').allTextContents(), ['0:00:03.00', '0:00:05.00']);
  // Read actual canvas pixels at the shared time-coordinate projection.
  assert(await page.locator('.audio-keyframes').evaluate(c => {
    const p = c.closest('.audio-timeline'), viewStart = +p.dataset.start, span = +p.dataset.end - viewStart;
    const x = Math.round((8 - viewStart) / span * c.width);
    return c.getContext('2d').getImageData(x, 0, 1, 1).data[3] > 0;
  }));
  await page.screenshot({ path: join(dir, 'timeline.png'), fullPage: true });
  await reset(); await near(8); await near(9, -6, 'right');
  await page.locator('main.editor-workbench').focus(); await page.keyboard.press('g');
  const committed = page.locator(`[data-cue-id="${document.cues[1].id}"]`).locator('.time-cell');
  await expect(committed).toHaveText(['0:00:08.00', '0:00:09.00']);
  await page.keyboard.press('Control+z'); await expect(committed).toHaveText(['0:00:03.00', '0:00:05.00']);
  await page.keyboard.press('Control+Shift+z'); await expect(committed).toHaveText(['0:00:08.00', '0:00:09.00']);
  const original = await page.evaluate(() => { window.__video = document.querySelector('video'); return window.__keyframeTasks.length; });
  await changeDisplay(false); assert.equal(await ink(page, '.audio-keyframes'), 0);
  await reset(); await near(4); assert.notEqual(await start.inputValue(), '0:00:04.00');
  await changeDisplay(true, false);
  await reset(); await near(4); assert.equal(await start.inputValue(), '0:00:04.00'); // Video hidden, audio snap active.
  await changeDisplay(false, false);
  await reset(); await near(4); assert.notEqual(await start.inputValue(), '0:00:04.00');
  await changeDisplay(true, true, 'waveform'); await ready(); assert(await ink(page, '.audio-keyframes') > 0);
  assert.equal(await page.evaluate(() => window.__keyframeTasks.length), original); // Ready index reused.
  assert(await page.evaluate(() => window.__video === document.querySelector('video')));
  await page.getByLabel('切换视频全屏', { exact: true }).click();
  await page.waitForFunction(() => !!document.fullscreenElement);
  assert(await ink(page, '.video-keyframes') > 0);
  await expect(page.locator('.video-fullscreen-progress .video-progress-track')).toHaveCount(1);
  await page.evaluate(() => document.exitFullscreen());
  await changeDisplay(true, false, 'waveform');
  await page.getByLabel('切换视频全屏', { exact: true }).click();
  await expect(page.locator('.video-fullscreen-progress .video-keyframes')).toBeVisible();
  await expect.poll(() => ink(page, '.video-keyframes')).toBe(0);
  await page.evaluate(() => document.exitFullscreen());
  await changeDisplay(true, true);
  // Fresh local workspace with video-only media: keyframes survive failed audio analysis.
  const silentPage = await context.newPage();
  await silentPage.goto((process.env.KEYFRAMES_URL || 'http://127.0.0.1:5251') + '/workspace/local');
  await silentPage.getByLabel('导入本地视频').setInputFiles(silent);
  await ready(silentPage);
  await expect.poll(() => silentPage.locator('.audio-timeline').getAttribute('data-state')).toBe('error');
  assert(await ink(silentPage, '.audio-keyframes') > 0);
  assert(await silentPage.evaluate(() => window.__keyframeTasks.every(task => task.terminated)));
  await silentPage.close();
  // Real large-cluster WebM hits the byte budget in the actual Worker. Index
  // failure must leave the playable video and subtitle editor usable.
  const budgetPage = await context.newPage();
  await budgetPage.goto((process.env.KEYFRAMES_URL || 'http://127.0.0.1:5251') + '/workspace/local');
  await budgetPage.getByLabel('导入本地视频').setInputFiles(largeCluster);
  await budgetPage.waitForFunction(() => window.__keyframeTasks.length === 1 && window.__keyframeTasks[0].terminated);
  assert.equal(await ink(budgetPage, '.video-keyframes'), 0);
  await budgetPage.locator('video').evaluate(async video => { await video.play(); });
  await budgetPage.waitForFunction(() => document.querySelector('video').currentTime > 0.1);
  await budgetPage.locator('video').evaluate(video => video.pause());
  await budgetPage.getByLabel('导入 ASS / SRT 字幕').setInputFiles({ name: 'budget.ass', mimeType: 'text/plain', buffer: Buffer.from('fixture') });
  await budgetPage.getByRole('button', { name: '选择第 2 行', exact: true }).click();
  await budgetPage.getByRole('textbox', { name: '字幕中文文本', exact: true }).fill('budget fallback still editable');
  await expect(budgetPage.getByRole('textbox', { name: '字幕中文文本', exact: true })).toHaveValue('budget fallback still editable');
  await budgetPage.close();
  // Explicitly cancel A, replace it with B, and deliver A's queued response late.
  const lifecycle = await context.newPage();
  await lifecycle.goto((process.env.KEYFRAMES_URL || 'http://127.0.0.1:5251') + '/settings');
  await lifecycle.evaluate(async () => {
    window.__holdKeyframes = true;
    const { mountKeyframeFixture } = await import('/browser-tests/keyframe-hook-fixture.tsx');
    window.__unmountKeyframeFixture = mountKeyframeFixture();
  });
  const count = lifecycle.locator('#keyframe-fixture-count');
  await lifecycle.getByLabel('fixture file', { exact: true }).setInputFiles(file);
  await lifecycle.waitForFunction(() => window.__keyframeReplies.length === 1);
  await lifecycle.getByLabel('fixture enabled', { exact: true }).uncheck();
  assert(await lifecycle.evaluate(() => window.__keyframeTasks[0].terminated));
  await lifecycle.getByLabel('fixture file', { exact: true }).setInputFiles(silent);
  await lifecycle.getByLabel('fixture enabled', { exact: true }).check();
  await lifecycle.waitForFunction(() => window.__keyframeReplies.length === 2);
  await lifecycle.evaluate(() => window.__keyframeReplies.shift()());
  await expect(count).toHaveText('0'); // Old A cannot publish while B is pending.
  await lifecycle.evaluate(() => window.__keyframeReplies.shift()());
  await expect(count).toHaveText('10');
  await lifecycle.getByLabel('fixture enabled', { exact: true }).uncheck(); await expect(count).toHaveText('0');
  await lifecycle.getByLabel('fixture enabled', { exact: true }).check(); await expect(count).toHaveText('10');
  assert.equal(await lifecycle.evaluate(() => window.__keyframeTasks.length), 2);
  await lifecycle.getByLabel('fixture file', { exact: true }).setInputFiles(file);
  await lifecycle.waitForFunction(() => window.__keyframeReplies.length === 1);
  await lifecycle.evaluate(() => { window.__unmountKeyframeFixture(); window.__keyframeReplies.shift()(); });
  assert(await lifecycle.evaluate(() => window.__keyframeTasks.every(task => task.terminated)));
  // The full result budget still renders one canvas and at most one line per pixel.
  await lifecycle.evaluate(async () => {
    window.__keyframeDrawXs = [];
    const original = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function(x, ...rest) {
      if (this.canvas.classList.contains('fixture-dense-keyframes')) window.__keyframeDrawXs.push(x);
      return original.call(this, x, ...rest);
    };
    const { mountDenseKeyframeFixture } = await import('/browser-tests/keyframe-hook-fixture.tsx');
    window.__unmountDenseKeyframes = mountDenseKeyframeFixture();
  });
  await expect.poll(() => ink(lifecycle, '.fixture-dense-keyframes')).toBeGreaterThan(0);
  assert(await lifecycle.evaluate(() => {
    const canvas = document.querySelector('.fixture-dense-keyframes');
    let previous = -1, lines = 0;
    for (const x of window.__keyframeDrawXs) {
      if (x <= previous) lines = 0;
      if (++lines > canvas.width) return false;
      previous = x;
    }
    window.__unmountDenseKeyframes();
    return true;
  }));
  await lifecycle.close();
  assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
  console.log(JSON.stringify({ browser: browser.version(), clicks: true, drags: true, shift: true, nearest: true, history: true, commitUndoRedo: true,
    settings: true, independentVideoSetting: true, fourSettingCombinations: true, hiddenNoSnap: true, waveform: true, fullscreen: true, videoOnly: true, readBudgetFallback: true, staleFileReplies: true, canceledWorkers: true, denseIndex: true, artifacts: dir }));
} catch (error) {
  await page.screenshot({ path: join(dir, 'failure.png'), fullPage: true });
  console.error(JSON.stringify({ artifacts: dir, start: await start.inputValue(), end: await end.inputValue(), view: await readView(), errors, unexpected }));
  throw error;
} finally { await browser.close(); }
