// Real Fullscreen API and MP4 playback; isolated identity fixtures, no database writes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { uiDocument } from './ass-codec.mjs';
import { unavailableAssPreview } from './ass-preview-fixture.mjs';

const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-fullscreen-playback-'));
console.log(`artifacts: ${artifacts}`);
const file = join(artifacts, 'video.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
  'testsrc2=size=320x180:rate=25:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });
context.setDefaultTimeout(10000);
const page = await context.newPage();
const errors = [], unexpected = [];
let overrides = {};
page.on('pageerror', error => errors.push(String(error)));
await context.route('**/api/**', async route => {
  if (await unavailableAssPreview(route)) return;
  const fixtures = {
    '/api/auth/session': { user: { id: 1, username: 'fullscreen-fixture', is_dev: false } },
    '/api/organizations': { organizations: [] },
    '/api/me/settings': { shortcut_overrides: overrides, audio_display_mode: 'waveform', mouse_sets_cue_boundary: true },
    '/api/ass/empty': { document: uiDocument() },
  };
  const request = route.request(), path = new URL(request.url()).pathname;
  if (request.method() === 'GET' && fixtures[path]) return route.fulfill({ json: fixtures[path] });
  unexpected.push(`${request.method()} ${path}`); return route.abort();
});
const video = page.locator('video');
const slider = page.getByRole('slider', { name: '视频进度', exact: true });
const play = page.getByRole('button', { name: '播放 / 暂停', exact: true });
const speed = page.getByRole('combobox', { name: '播放速度', exact: true });
const fullscreen = page.getByRole('button', { name: '切换视频全屏', exact: true });
const main = page.locator('main');
const start = page.getByRole('textbox', { name: '入点', exact: true });
const end = page.getByRole('textbox', { name: '出点', exact: true });
// fullscreenElement changes before fullscreenchange dispatch + React's icon update.
const active = () => page.waitForFunction(() => document.fullscreenElement === document.querySelector('.video-stage')
  && document.querySelector('.video-fullscreen')?.getAttribute('aria-pressed') === 'true');
const normal = () => page.waitForFunction(() => document.fullscreenElement === null
  && document.querySelector('.video-fullscreen')?.getAttribute('aria-pressed') === 'false');
const playingPast = time => page.waitForFunction(time => {
  const video = document.querySelector('video');
  return !video.paused && !video.seeking && video.currentTime > time;
}, time);
async function seek(time) {
  await video.evaluate((el, time) => { el.currentTime = time; }, time);
  await page.waitForFunction(time => !document.querySelector('video').seeking && Math.abs(document.querySelector('video').currentTime - time) < .15, time);
}
async function pausedAt(time) {
  await page.waitForFunction(time => {
    const video = document.querySelector('video');
    return video.paused && !video.seeking && Math.abs(video.currentTime - time) < .05;
  }, time);
}
async function clickProgress(fraction) {
  const box = await slider.boundingBox();
  await slider.click({ position: { x: box.width * fraction, y: box.height / 2 } });
}
async function dragProgress(from, to) {
  const box = await slider.boundingBox();
  await page.mouse.move(box.x + box.width * from, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
}
const sliderAppearance = () => slider.evaluate(el => {
  const style = getComputedStyle(el), track = getComputedStyle(el, '::-webkit-slider-runnable-track');
  const thumb = getComputedStyle(el, '::-webkit-slider-thumb');
  return { height: style.height, accent: style.getPropertyValue('--accent'), border: style.getPropertyValue('--border'),
    trackSize: track.getPropertyValue('--slider-track-size'), thumbSize: thumb.getPropertyValue('--slider-thumb-size') };
});
async function previewSelection() {
  await main.focus(); await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.auditionPhase === 'playing');
}
async function openSpeedPicker(screenshot) {
  await speed.click();
  await page.waitForFunction(() => document.querySelector('.video-playback-speed').matches(':open'));
  assert.equal(await speed.evaluate(el => getComputedStyle(el, '::picker-icon').rotate), '180deg');
  const layout = await speed.evaluate(el => {
    const button = el.getBoundingClientRect();
    return { buttonTop: button.top, width: innerWidth, height: innerHeight,
      options: [...el.options].map(option => {
        const { left, right, top, bottom, height } = option.getBoundingClientRect();
        return { left, right, top, bottom, height };
      }) };
  });
  assert.equal(layout.options.length, 6);
  for (const box of layout.options) {
    assert(box.height >= 28);
    assert(box.left >= 0 && box.right <= layout.width);
    assert(box.top >= 0 && box.bottom < layout.buttonTop);
  }
  await page.screenshot({ path: join(artifacts, screenshot) });
}
try {
  await page.goto(`${process.env.FULLSCREEN_PLAYBACK_URL || 'http://127.0.0.1:5173'}/workspace/local`);
  await page.getByLabel('导入本地视频').setInputFiles(file);
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
  await page.getByLabel('字幕中文文本').fill('保留字幕与时间草稿');
  const rows = await page.locator('.cue-list tbody').innerText();
  const videoIdentity = await video.elementHandle();
  const normalSliderAppearance = await sliderAppearance();
  const rect = await fullscreen.boundingBox();
  assert.equal(rect.width, 28); assert.equal(rect.height, 28);
  assert.equal(await fullscreen.innerText(), '');
  assert.equal(await fullscreen.locator('svg').getAttribute('width'), '16');
  assert.equal(await fullscreen.getAttribute('title'), '进入全屏');
  const enterIcon = await fullscreen.locator('path').getAttribute('d');
  await fullscreen.screenshot({ path: join(artifacts, 'fullscreen-icon.png') });

  // Ordinary Space still auditions the subtitle and stops at its end.
  await previewSelection();
  await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.auditionPhase === 'finished');
  assert(await video.evaluate(el => el.paused && el.currentTime === 0));
  await seek(3.5);
  await video.click(); await pausedAt(3.5);
  // Entering fullscreen while paused never seeks or starts playback by itself.
  await fullscreen.click(); await active();
  assert.equal(await fullscreen.getAttribute('aria-pressed'), 'true');
  assert.equal(await fullscreen.getAttribute('title'), '退出全屏');
  assert.notEqual(await fullscreen.locator('path').getAttribute('d'), enterIcon);
  assert(await video.evaluate(el => el.paused && Math.abs(el.currentTime - 3.5) < .05));
  // Fullscreen keeps the normal slider geometry with colors suited to the dark background.
  assert.equal(await slider.count(), 1);
  assert(await slider.evaluate(el => document.fullscreenElement.contains(el)));
  assert.deepEqual(await sliderAppearance(), { ...normalSliderAppearance, accent: '#8db69f', border: '#46514b' });
  assert.equal(await page.locator('.video-fullscreen-progress').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(23, 35, 31)');
  assert(await play.evaluate(el => document.fullscreenElement.contains(el)));
  assert.equal(await speed.inputValue(), '1');
  assert.equal(await page.locator('.video-fullscreen-progress .time-display').textContent(), '0:00:03.50 / 0:00:12.00');
  const layout = await page.evaluate(() => {
    const video = document.querySelector('video').getBoundingClientRect();
    const slider = document.querySelector('.video-progress').getBoundingClientRect();
    const play = document.querySelector('.video-fullscreen-playback').getBoundingClientRect();
    const speed = document.querySelector('.video-playback-speed').getBoundingClientRect();
    return { videoBottom: video.bottom, sliderTop: slider.top, sliderBottom: slider.bottom, height: innerHeight,
      playRight: play.right, sliderLeft: slider.left, sliderRight: slider.right, speedLeft: speed.left };
  });
  assert(layout.sliderTop >= layout.videoBottom);
  assert(layout.sliderBottom <= layout.height);
  assert(layout.playRight < layout.sliderLeft);
  assert(layout.sliderRight < layout.speedLeft);
  await openSpeedPicker('speed-picker-desktop.png');
  await page.keyboard.press('Escape'); await active();
  assert(await speed.evaluate(el => !el.matches(':open')));
  assert.equal(await speed.evaluate(el => getComputedStyle(el, '::picker-icon').rotate), '0deg');
  await speed.screenshot({ path: join(artifacts, 'speed-button-closed.png') });
  await openSpeedPicker('speed-picker-selection.png');
  await speed.getByRole('option', { name: '1.5×', exact: true }).click(); await pausedAt(3.5);
  assert(await speed.evaluate(el => !el.matches(':open')));
  assert.equal(await video.evaluate(el => el.playbackRate), 1.5);
  await page.waitForFunction(() => document.activeElement === document.querySelector('.video-stage'));
  await page.keyboard.press('Space'); await playingPast(3.7);
  await page.keyboard.press('Space'); assert(await video.evaluate(el => el.paused));
  // Selecting the current speed with the mouse also returns playback focus.
  await speed.click(); await speed.getByRole('option', { name: '1.5×', exact: true }).click();
  await page.waitForFunction(() => document.activeElement === document.querySelector('.video-stage'));
  await page.keyboard.press('Space'); await playingPast(3.8);
  await speed.selectOption('0.75');
  assert(await video.evaluate(el => !el.paused && el.playbackRate === .75));
  await play.click(); assert(await video.evaluate(el => el.paused));
  // External rate changes are reflected by the selector, without seeking or playing.
  await video.evaluate(el => { el.playbackRate = 2; });
  await page.waitForFunction(() => document.querySelector('.video-playback-speed').value === '2');
  const keyboardTime = await video.evaluate(el => el.currentTime);
  await speed.focus(); await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.video-playback-speed').matches(':open'));
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.video-playback-speed').value === '0.75'
    && document.querySelector('video').playbackRate === .75);
  assert.equal(await speed.inputValue(), '0.75');
  assert.equal(await video.evaluate(el => el.playbackRate), .75);
  await pausedAt(keyboardTime);
  assert(await speed.evaluate(el => document.activeElement === el));
  await speed.selectOption('1');
  await seek(3.5);
  await clickProgress(.25); await pausedAt(3);
  assert(await page.locator('.video-stage').evaluate(el => document.activeElement === el));
  await page.keyboard.press('ArrowRight'); await pausedAt(8);
  await page.keyboard.press('ArrowLeft'); await pausedAt(3);
  await page.keyboard.press('Shift+Space'); await pausedAt(3);
  await page.keyboard.down('Space'); await playingPast(3.1);
  await page.keyboard.down('Space'); await playingPast(3.2);
  await page.keyboard.up('Space');
  await page.keyboard.press('Space'); assert(await video.evaluate(el => el.paused));
  assert(await page.locator('.video-stage').evaluate(el => document.activeElement === el));
  assert.equal(await page.locator('.video-stage').evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  await dragProgress(.25, .7); await pausedAt(8.4);
  assert(await page.locator('.video-stage').evaluate(el => document.activeElement === el));
  await page.keyboard.press('Space'); await playingPast(8.5);
  await page.keyboard.press('Space'); assert(await video.evaluate(el => el.paused));
  // Keyboard navigation keeps the range focused and its native seeking behavior.
  await play.focus(); await page.keyboard.press('Tab');
  assert(await slider.evaluate(el => document.activeElement === el));
  assert.notEqual(await slider.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  await page.keyboard.press('Home'); await pausedAt(0);
  await page.keyboard.press('Space'); await pausedAt(0);
  await page.keyboard.press('ArrowRight');
  assert(await video.evaluate(el => el.paused && el.currentTime > 0 && el.currentTime < 1));
  await page.keyboard.press('End'); await pausedAt(12);
  await page.keyboard.press('Home'); await pausedAt(0);
  assert(await slider.evaluate(el => document.activeElement === el));
  // Releasing a native range drag beyond the track still returns focus to the player.
  const outsideDrag = await slider.boundingBox();
  await page.mouse.move(outsideDrag.x + outsideDrag.width * .2, outsideDrag.y + outsideDrag.height / 2);
  await page.mouse.down();
  await page.mouse.move(outsideDrag.x + outsideDrag.width + 20, outsideDrag.y - 20, { steps: 8 });
  await page.mouse.up(); await pausedAt(12);
  assert(await page.locator('.video-stage').evaluate(el => document.activeElement === el));
  await seek(3.5);
  await page.waitForFunction(() => Math.abs(Number(document.querySelector('.video-progress').value) - 3500) < 1);
  await page.screenshot({ path: join(artifacts, 'fullscreen-progress.png') });
  // Fullscreen arrows use the live media clock, preserve pause and clamp both ends.
  await fullscreen.focus();
  await page.keyboard.press('ArrowRight'); await pausedAt(8.5);
  await page.keyboard.press('ArrowLeft'); await pausedAt(3.5);
  await page.keyboard.press('Shift+ArrowRight'); await pausedAt(3.5);
  await page.keyboard.down('ArrowLeft'); await pausedAt(0);
  await page.keyboard.down('ArrowLeft'); await pausedAt(0);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.down('ArrowRight'); await pausedAt(5);
  await page.keyboard.down('ArrowRight'); await pausedAt(10);
  await page.keyboard.up('ArrowRight');
  const mediaDuration = await video.evaluate(el => el.duration);
  await page.keyboard.press('ArrowRight'); await pausedAt(mediaDuration);
  await page.keyboard.press('ArrowRight'); await pausedAt(mediaDuration);
  await video.click(); await playingPast(.1);
  await video.click(); assert(await video.evaluate(el => el.paused));
  await seek(3.5);
  // A focused fullscreen button must not be reactivated by Space.
  await fullscreen.focus(); await page.keyboard.press('Space');
  await playingPast(3.7); await active();
  await page.keyboard.press('Space');
  assert(await video.evaluate(el => el.paused && el.currentTime > 3.5));
  // Held Space toggles once; repeat keydown cannot immediately pause it again.
  await page.keyboard.down('Space'); await playingPast(3.8);
  await page.keyboard.down('Space'); await playingPast(3.9);
  await page.keyboard.up('Space'); await active();
  await clickProgress(.5); await playingPast(6);
  await dragProgress(.5, .4); await playingPast(4.8);
  await page.waitForFunction(() => {
    const video = document.querySelector('video'), slider = document.querySelector('.video-progress');
    return Number(slider.value) > 4800 && Math.abs(Number(slider.value) / 1000 - video.currentTime) < .3;
  });
  await fullscreen.screenshot({ path: join(artifacts, 'exit-fullscreen-icon.png') });
  await fullscreen.click(); await normal();
  assert.equal(await slider.count(), 1);
  assert(await slider.evaluate(el => !el.closest('.video-stage')));
  assert.deepEqual(await sliderAppearance(), normalSliderAppearance);
  assert.equal(await speed.count(), 0);
  assert(await play.evaluate(el => !el.closest('.video-stage')));
  assert(await video.evaluate(el => !el.paused && el.currentTime > 3.9));
  assert.equal(await fullscreen.getAttribute('aria-pressed'), 'false');
  assert.equal(await fullscreen.locator('path').getAttribute('d'), enterIcon);

  // Restore the normal selection shortcut, then enter while it is still active.
  await previewSelection();
  await fullscreen.click(); await active();
  assert(await video.evaluate(el => el.paused));
  await seek(3);
  await page.keyboard.press('Space'); await playingPast(3.2);
  // Browser-driven exits also deliver fullscreenchange; headless Chromium does
  // not turn a synthetic Escape into its native fullscreen browser command.
  await page.evaluate(() => document.exitFullscreen()); await normal();
  await playingPast(3.4);
  await video.evaluate(el => el.pause());
  await previewSelection();
  await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.auditionPhase === 'finished');
  assert(await video.evaluate(el => el.paused));
  await seek(2);

  // Fullscreen playback ignores incomplete timing drafts and an unbound Space preference.
  await start.fill('0:'); await end.fill('invalid');
  overrides = { selection: ['KeyS'] };
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/me/settings'),
    page.evaluate(() => window.dispatchEvent(new Event('focus'))),
  ]);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await fullscreen.click(); await active();
  await fullscreen.focus(); await page.keyboard.press('Space'); await playingPast(2.2);
  await page.keyboard.press('ArrowRight'); await playingPast(7.2);
  assert(await video.evaluate(el => el.currentTime < 8));
  await page.keyboard.press('ArrowLeft'); await playingPast(2.2);
  assert(await video.evaluate(el => el.currentTime < 3));
  await video.click(); assert(await video.evaluate(el => el.paused));
  await video.click(); await playingPast(2.3);
  await page.keyboard.press('Space'); assert(await video.evaluate(el => el.paused));
  await clickProgress(.5); await pausedAt(6);
  assert.equal(await page.locator('.video-fullscreen-progress .time-display').textContent(), '0:00:06.00 / 0:00:12.00');
  await speed.selectOption('1.25'); await pausedAt(6);
  await fullscreen.click(); await normal();
  assert.equal(await video.evaluate(el => el.playbackRate), 1.25);
  // A narrow fullscreen viewport keeps all controls visible and the slider on its own row.
  await page.setViewportSize({ width: 390, height: 844 });
  await fullscreen.click(); await active();
  assert.equal(await speed.inputValue(), '1.25');
  const narrow = await page.evaluate(() => {
    const selectors = ['.video-fullscreen-playback', '.video-progress', '.video-playback-speed'];
    return { width: innerWidth, height: innerHeight, boxes: selectors.map(selector => {
      const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect();
      return { left, right, top, bottom };
    }) };
  });
  for (const box of narrow.boxes) {
    assert(box.left >= 0 && box.right <= narrow.width);
    assert(box.top >= 0 && box.bottom <= narrow.height);
  }
  assert(narrow.boxes[1].top >= narrow.boxes[0].bottom);
  await openSpeedPicker('speed-picker-narrow.png');
  await page.locator('.video-fullscreen-playback .time-display').click();
  assert(await speed.evaluate(el => !el.matches(':open')));
  await pausedAt(6);
  await page.screenshot({ path: join(artifacts, 'fullscreen-controls-narrow.png') });
  await speed.selectOption('1');
  await fullscreen.click(); await normal();
  await page.setViewportSize({ width: 1440, height: 1000 });
  const pausedTime = await video.evaluate(el => el.currentTime);
  await video.click();
  await main.focus(); await page.keyboard.press('Space');
  assert(await video.evaluate((el, at) => el.paused && Math.abs(el.currentTime - at) < .02, pausedTime));
  assert.equal(await start.inputValue(), '0:'); assert.equal(await end.inputValue(), 'invalid');
  assert.equal(await page.locator('.cue-list tbody').innerText(), rows);
  assert(await videoIdentity.evaluate(el => el === document.querySelector('video')));
  assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
  const result = { checks: ['mouse speed selection and same-value selection return playback focus for Space; keyboard selection retains select focus', 'native CSS speed picker shows all six options above the button on desktop and narrow screens', 'native mouse/keyboard selection and Escape/outside dismissal', 'mouse scrubbing returns focus to player for Space and 5-second arrows; Tab retains native range keyboard input', 'fullscreen play button and live clock', 'playback speed changes paused/playing and survives fullscreen exit', 'external ratechange sync', 'narrow fullscreen controls remain visible', '28px icon button', 'enter/exit icons', 'normal range audition', 'paused entry preserves time', 'single fullscreen slider below video with normal styling', 'fullscreen slider click/drag preserves paused and playing states', 'slider native keyboard boundaries and playback sync', 'fullscreen Space play/pause on button focus', 'repeat suppression', 'fullscreen arrows seek 5 seconds paused and playing', 'held arrows repeat and clamp at media boundaries', 'modified arrows ignored', 'fullscreen video click play/pause and replay after end', 'normal video click preserves pause', 'active audition cancelled on entry', 'external fullscreen exit preserves continuous playback', 'normal shortcuts/preferences restored', 'invalid timing drafts preserved during slider seeking', 'same video and subtitle content'], errors, unexpected, artifacts };
  writeFileSync(join(artifacts, 'result.json'), JSON.stringify(result, null, 2));
  console.log('PASS', JSON.stringify(result));
} catch (error) {
  console.error(error);
  await page.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {});
  throw error;
} finally { await context.close(); await browser.close(); }
