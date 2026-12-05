// Layout gestures with real local media; isolated APIs, no business database writes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { uiDocument } from './ass-codec.mjs';
import { unavailableAssPreview } from './ass-preview-fixture.mjs';

const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-workbench-resize-'));
const file = join(artifacts, 'video.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
  'color=c=black:s=160x90:r=10:d=8', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true });
const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(10000);
const errors = [], unexpected = [], checks = [];
page.on('pageerror', error => errors.push(String(error)));
const documentFixture = uiDocument();
documentFixture.cues = Array.from({ length: 30 }, (_, index) => ({ id: `cue-${index}`, start_ms: index * 100,
  end_ms: index * 100 + 100, style_id: documentFixture.styles[0].id, text: `字幕 ${index + 1}` }));
const bytes = readFileSync(file);
const originalMedia = { sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length, duration_ms: 8000 };
let actorId = 1, projectMedia = originalMedia;
const project = { id: 1, organization_id: 1, name: 'Resize', description: '', status: 'active', revision: 1,
  updated_at: '2026-11-29T00:00:00Z', created_at: '2026-11-29T00:00:00Z', updated_by: { username: 'resize' },
  archived_at: null, archived_by: null, document: documentFixture };
await page.addInitScript(() => {
  if (sessionStorage.getItem('denyLayoutStorage')) {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });
  }
});
await page.route('**/api/**', async route => {
  if (await unavailableAssPreview(route)) return;
  const path = new URL(route.request().url()).pathname;
  const fixtures = {
    '/api/auth/session': { user: { id: actorId, username: 'resize', is_dev: false } },
    '/api/organizations': { organizations: [1, 2].map(id => ({ id, name: `Org ${id}`, role: 'organizer', can_manage: true })) },
    '/api/me/settings': { handbook_seen: true, shortcut_overrides: {}, audio_display_mode: 'spectrum', mouse_sets_cue_boundary: true },
    '/api/ass/empty': { document: documentFixture },
  };
  const match = path.match(/^\/api\/organizations\/(\d+)\/projects\/(\d+)$/);
  if (match) return route.fulfill({ json: { project: { ...project, media: projectMedia,
    organization_id: Number(match[1]), id: Number(match[2]) } } });
  if (/^\/api\/organizations\/\d+\/projects$/.test(path)) {
    return route.fulfill({ json: { projects: [], total: 0, page: 1, has_more: false } });
  }
  if (fixtures[path]) return route.fulfill({ json: fixtures[path] });
  unexpected.push(path); return route.abort();
});
const separator = page.getByRole('separator', { name: '调整视频区域大小', exact: true });
const text = page.getByLabel('字幕中文文本');
const snapshot = () => page.evaluate(() => {
  const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
  const video = document.querySelector('video');
  return { upper: box('.workbench'), list: box('.cue-list'), media: box('.media-panel'), editor: box('.editing-panel'),
    frame: box('.video-stage'), text: document.querySelector('[aria-label="字幕中文文本"]').value,
    selected: document.querySelector('.row-number[aria-pressed="true"]')?.textContent,
    rows: [...document.querySelectorAll('.cue-text')].map(el => el.textContent),
    sameVideo: video === window.resizeVideo, time: video.currentTime, paused: video.paused,
    resizing: document.querySelector('.workbench').hasAttribute('data-resizing'),
    pageFits: document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth };
});
const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const near = (actual, expected, description) => assert(Math.abs(actual - expected) < 1, `${description}: ${actual} vs ${expected}`);
function statePreserved(before, after) {
  assert.deepEqual([after.text, after.selected, after.rows, after.time, after.paused], [before.text, before.selected, before.rows, before.time, before.paused]);
  assert(after.sameVideo); assert(after.list.height >= 144); assert(after.editor.width >= 479);
  near(after.media.width, after.frame.width, 'media column fits the video without side whitespace');
  assert(Math.abs(after.frame.width / after.frame.height - 16 / 9) < .01, 'video keeps 16:9'); assert(after.pageFits);
}
async function startDrag() {
  const box = await separator.boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + 40 };
  await page.mouse.move(point.x, point.y); await page.mouse.down(); return point;
}
try {
  await page.goto(`${process.env.WORKBENCH_RESIZE_URL || 'http://127.0.0.1:5173'}/workspace/local`);
  await page.getByLabel('导入本地视频').setInputFiles(file);
  await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.state === 'ready');
  await page.getByRole('button', { name: '选择第 1 行', exact: true }).click();
  await text.fill('保留正文和未提交的时间草稿'); await page.getByRole('textbox', { name: '入点', exact: true }).fill('0:00:00.03');
  await page.locator('video').evaluate(video => { window.resizeVideo = video; }); await settle();
  const initial = await snapshot();
  const start = await startDrag();
  await page.mouse.move(start.x + 100, start.y, { steps: 8 }); await settle();
  const grown = await snapshot();
  assert(grown.upper.height > initial.upper.height); assert(grown.frame.width > initial.frame.width + 95);
  near(grown.upper.height - initial.upper.height, initial.list.height - grown.list.height, 'height transferred from subtitle list');
  statePreserved(initial, grown);
  await page.mouse.move(start.x, start.y, { steps: 8 }); await settle();
  const reversed = await snapshot(); near(reversed.upper.height, initial.upper.height, 'reverse restores baseline height');
  near(reversed.list.height, initial.list.height, 'reverse restores subtitle space');
  await page.mouse.move(3000, start.y, { steps: 10 }); await page.mouse.up(); await settle();
  const editorLimit = await snapshot(); near(editorLimit.editor.width, 480, 'editor width minimum'); statePreserved(initial, editorLimit);
  checks.push('continued rightward drag grows the actual 16:9 video and upper row; reverse returns height; editor stops at 480px without changing subtitles/media');

  await page.setViewportSize({ width: 1920, height: 900 }); await settle();
  const wideStart = await startDrag(); await page.mouse.move(3000, wideStart.y, { steps: 10 }); await page.mouse.up(); await settle();
  const subtitleLimit = await snapshot(); near(subtitleLimit.list.height, 144, 'subtitle minimum'); statePreserved(initial, subtitleLimit);
  await page.screenshot({ path: join(artifacts, 'expanded-minimum-subtitles.png') });
  await page.setViewportSize({ width: 1440, height: 600 }); await settle();
  const short = await snapshot(); statePreserved(initial, short); assert(short.upper.height < subtitleLimit.upper.height);
  near(short.list.height, 144, 'short window keeps subtitle minimum');
  checks.push('large preview reaches the subtitle 144px minimum; shrinking the viewport reclamps both dimensions and keeps the page within the viewport');

  await page.setViewportSize({ width: 1440, height: 900 }); await settle();
  await separator.dblclick({ position: { x: 8, y: 40 } }); await settle();
  const reset = await snapshot(); near(reset.upper.height, initial.upper.height, 'double click restores initial height');
  near(reset.media.width, initial.media.width, 'double click restores default width');
  await separator.focus(); await page.keyboard.press('End'); await settle();
  assert((await snapshot()).upper.height > reset.upper.height); await page.keyboard.press('Home'); await settle();
  near((await snapshot()).media.width, 300, 'keyboard Home');
  near((await snapshot()).upper.height, initial.upper.height, 'keyboard shrink restores height');
  checks.push('double click resets width/height together; keyboard End grows and Home shrinks using the same bounds');

  await startDrag(); await page.setViewportSize({ width: 390, height: 844 }); await settle();
  assert.equal(await separator.isVisible(), false); assert.equal((await snapshot()).resizing, false);
  await page.mouse.up(); await page.setViewportSize({ width: 1440, height: 900 }); await settle();
  assert.equal((await snapshot()).resizing, false); assert((await snapshot()).sameVideo);
  assert.equal(await page.getByRole('textbox', { name: '入点', exact: true }).inputValue(), '0:00:00.03');
  // Leaving with dirty input now requires explicit discard, which destroys the instance.
  // Restore the fixture before checking clean same-document hide/history retention.
  await text.fill(documentFixture.cues[0].text);
  await page.getByRole('textbox', { name: '入点', exact: true }).fill('0:00:00.00');
  await separator.focus(); await page.keyboard.press('End'); await settle();
  const beforeHide = await snapshot();
  await page.getByRole('link', { name: 'CueRelay', exact: true }).click();
  await page.locator('main.editor-workbench').waitFor({ state: 'hidden' });
  await page.goBack(); await page.locator('main.editor-workbench').waitFor({ state: 'visible' }); await settle();
  const restored = await snapshot();
  near(restored.upper.height, beforeHide.upper.height, 'history restores requested height');
  near(restored.media.width, beforeHide.media.width, 'history restores requested width');
  statePreserved(beforeHide, restored);
  await page.screenshot({ path: join(artifacts, 'restored-workspace.png') });
  checks.push('breakpoint change releases an active pointer gesture; desktop return keeps the same video and uncommitted timing draft');
  checks.push('same-document hide/history return restores expanded proportions without replacing the video or caption draft');

  const baseURL = process.env.WORKBENCH_RESIZE_URL || 'http://127.0.0.1:5173';
  const projectURL = (id = 1, org = 1) => `${baseURL}/organizations/${org}/projects/${id}/workspace`;
  const storageKey = `cuerelay:workbench-layout:v1:1:1:1:${originalMedia.sha256}:${originalMedia.size}`;
  const stored = () => page.evaluate(key => localStorage.getItem(key), storageKey);
  const loadVideo = async () => {
    await page.getByLabel('导入本地视频').setInputFiles(file);
    await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.state === 'ready');
    await settle();
  };
  await page.goto(projectURL()); await loadVideo();
  const projectDefault = await snapshot();
  const savedStart = await startDrag();
  await page.mouse.move(savedStart.x + 110, savedStart.y, { steps: 8 }); await settle();
  assert.equal(await stored(), null, 'pointer movement does not write storage');
  await page.mouse.up(); await settle();
  const saved = await snapshot(), savedValue = await stored();
  assert(Number(savedValue) > 0);
  await page.reload(); await loadVideo();
  near((await snapshot()).media.width, saved.media.width, 'refresh restores the requested width');
  near((await snapshot()).upper.height, saved.upper.height, 'refresh restores derived height');
  await page.setViewportSize({ width: 1440, height: 540 }); await settle();
  assert((await snapshot()).media.width < saved.media.width);
  assert.equal(await stored(), savedValue, 'viewport clamping does not overwrite the preference');
  await page.reload(); await loadVideo();
  assert.equal(await stored(), savedValue);
  await page.setViewportSize({ width: 390, height: 844 }); await settle();
  assert.equal(await separator.isVisible(), false); assert.equal(await stored(), savedValue);
  await page.setViewportSize({ width: 1440, height: 900 }); await settle();
  near((await snapshot()).media.width, saved.media.width, 'desktop return restores the preferred width');
  checks.push('project divider persists only on drag completion, survives refresh and retains its requested proportion through short and mobile viewports');

  // Each fresh scope starts at default. Returning to the original scope restores its preference.
  for (const scope of ['account', 'organization', 'project', 'video']) {
    actorId = scope === 'account' ? 2 : 1;
    projectMedia = scope === 'video' ? { ...originalMedia, sha256: 'b'.repeat(64) } : originalMedia;
    await page.goto(projectURL(scope === 'project' ? 2 : 1, scope === 'organization' ? 2 : 1));
    await separator.waitFor(); await settle();
    near((await snapshot()).media.width, projectDefault.media.width, `${scope} starts with default layout`);
    assert.equal(await stored(), savedValue);
  }
  actorId = 1; projectMedia = originalMedia;
  await page.goto(projectURL()); await loadVideo();
  near((await snapshot()).media.width, saved.media.width, 'returning to original scope restores layout');
  await separator.focus(); await page.keyboard.press('Home'); await page.keyboard.press('Shift+ArrowRight'); await settle();
  near((await snapshot()).media.width, 348, 'keyboard adjustments');
  await page.reload(); await loadVideo();
  near((await snapshot()).media.width, 348, 'keyboard preference survives refresh');
  await separator.dblclick({ position: { x: 8, y: 40 } }); await settle();
  assert.equal(await stored(), null);
  await page.reload(); await loadVideo();
  near((await snapshot()).media.width, projectDefault.media.width, 'double click resets the persisted layout');
  checks.push('account, organization, project and video scopes are isolated; keyboard adjustments persist and double click removes the preference');

  await page.evaluate(key => localStorage.setItem(key, '{broken'), storageKey);
  await page.reload(); await loadVideo();
  near((await snapshot()).media.width, projectDefault.media.width, 'invalid storage uses default layout');
  await page.evaluate(() => sessionStorage.setItem('denyLayoutStorage', '1'));
  await page.reload(); await loadVideo();
  await separator.focus(); await page.keyboard.press('End'); await settle();
  assert((await snapshot()).media.width > projectDefault.media.width);
  await separator.dblclick({ position: { x: 8, y: 40 } }); await settle();
  near((await snapshot()).media.width, projectDefault.media.width, 'reset works with storage denied');
  checks.push('corrupt or unavailable localStorage falls back to default while resizing and resetting remain usable');
  assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
  const report = { browser: browser.version(), checks, errors, unexpected };
  writeFileSync(join(artifacts, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ artifacts, ...report }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ artifacts, errors, unexpected }));
  await page.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true });
  throw error;
} finally { await browser.close(); }
