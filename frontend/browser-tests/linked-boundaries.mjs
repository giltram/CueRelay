// Real pointer capture and editor history; platform mapping is emulated per context.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { codec, uiDocument } from './ass-codec.mjs';
import { unavailableAssPreview } from './ass-preview-fixture.mjs';

const dir = mkdtempSync(join(tmpdir(), 'cuerelay-linked-boundaries-'));
const file = join(dir, 'tone.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=160x90:r=10:d=10',
  '-f', 'lavfi', '-i', 'sine=frequency=1000:sample_rate=48000:duration=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);
const empty = uiDocument(); empty.cues = [];
const document = { ...empty, cues: [[1000, 3000], [3000, 5000], [4000, 6000], [7500, 8500]].map(([start_ms, end_ms], i) =>
  ({ id: `new-line-${i}`, start_ms, end_ms, style_id: empty.styles[0].id, text: `line ${i}` })) };
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : process.env.BROWSER_TEST_CHANNEL, headless: true });
const errors = [], unexpected = [];
const results = [];
let currentPage;
try {
  for (const [platform, modifier, wrong] of [['Win32', 'Control', 'Meta'], ['MacIntel', 'Meta', 'Control']]) {
    const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => 'Dialogue: 0,0:00:01.50,0:00:02.60,Default,,0,0,0,,replacement' } }));
    await context.addInitScript(platform => Object.defineProperty(navigator, 'platform', { get: () => platform }), platform);
    let legacyClipboard=false;
    await context.route('**/api/**', async route => {
      if (await unavailableAssPreview(route)) return;
      const path = new URL(route.request().url()).pathname;
      const fixtures = {
        '/api/auth/session': { user: { id: 1, username: 'linked', is_dev: false } },
        '/api/organizations': { organizations: [] },
        '/api/me/settings': { handbook_seen: true, audio_display_mode: 'spectrum', show_keyframes: false, show_video_keyframes: false, shortcut_overrides: {}, mouse_sets_cue_boundary: true },
        '/api/ass/empty': { document: empty }, '/api/ass/import': { document },
      };
      if (path === '/api/ass/clipboard') {
        const result = codec('clipboard', route.request().postDataJSON());
        if(legacyClipboard)delete result.body.overwritten_ids;
        return route.fulfill({ status: result.status, json: result.body });
      }
      if (fixtures[path]) return route.fulfill({ json: fixtures[path] });
      unexpected.push(`${route.request().method()} ${path}`); await route.abort();
    });
    const page = await context.newPage();
    currentPage = page;
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(String(error)));
    const stage = page.locator('.audio-stage'), main = page.locator('main.editor-workbench');
    const start = page.getByRole('textbox', { name: '入点', exact: true });
    const end = page.getByRole('textbox', { name: '出点', exact: true });
    const times = () => page.locator('.cue-list tbody tr .time-cell').allTextContents();
    const view = () => page.locator('.audio-timeline').evaluate(el => [Number(el.dataset.start), Number(el.dataset.end)]);
    async function selectPair(active = 2) {
      await page.getByRole('button', { name: `选择第 ${active === 2 ? 1 : 2} 行`, exact: true }).click();
      await page.getByRole('button', { name: `选择第 ${active} 行`, exact: true }).click({ modifiers: ['Shift'] });
    }
    async function drag(point, time, key, { finish = true, button = 'left' } = {}) {
      const slider = page.locator(`.audio-boundary.${point}`);
      const handle = await slider.boundingBox(), box = await stage.boundingBox(), [a, b] = await view();
      if (key) await page.keyboard.down(key);
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await page.mouse.down({ button });
      await page.mouse.move(box.x + (time - a) / (b - a) * box.width, handle.y + handle.height / 2, { steps: 8 });
      if (finish) await page.mouse.up({ button });
      if (key) await page.keyboard.up(key);
      return slider;
    }
    async function undo() { await main.focus(); await page.keyboard.press('Control+z'); }
    async function redo() { await main.focus(); await page.keyboard.press('Control+Shift+z'); }
    async function expectPreview(leftEnd) {
      const interval = page.locator('[data-cue-id="new-line-0"].audio-cue-interval');
      const [a, b] = await view();
      const endPercent = await interval.evaluate(el => parseFloat(el.style.left) + parseFloat(el.style.width));
      assert(Math.abs(endPercent - (leftEnd - a) / (b - a) * 100) < .01);
    }
    await page.goto(process.env.LINKED_BOUNDARIES_URL || 'http://127.0.0.1:5327/workspace/local');
    await page.getByLabel('导入本地视频').setInputFiles(file);
    await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.state === 'ready');
    await page.getByLabel('导入 ASS / SRT 字幕').setInputFiles({ name: 'linked.ass', mimeType: 'text/plain', buffer: Buffer.from('fixture') });
    // All selected intervals receive the active palette, including separated ranges.
    async function colors() {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      return stage.locator('canvas').first().evaluate(canvas => {
        const timeline = canvas.closest('.audio-timeline');
        const start = Number(timeline.dataset.start), span = Number(timeline.dataset.end) - start;
        const context = canvas.getContext('2d');
        return [2, 3.5, 5.5, 6.7, 8].map(time => [...context.getImageData(
          Math.round((time - start) / span * canvas.width), Math.round(canvas.height * .4), 1, 1).data]);
      });
    }
    await page.getByRole('button', { name: '选择第 1 行', exact: true }).click();
    await page.getByRole('button', { name: '选择第 4 行', exact: true }).click({ modifiers: ['Shift'] });
    const selectedColors = await colors();
    for (const index of [0, 1, 2]) assert.deepEqual(selectedColors[index], selectedColors[4]);
    assert.notDeepEqual(selectedColors[3], selectedColors[4]); // The gap is not selected.
    await stage.screenshot({ path: join(dir, `selected-${platform}.png`) });
    await page.getByRole('button', { name: '选择第 4 行', exact: true }).click();
    const singleColors = await colors();
    assert.notDeepEqual(singleColors[0], singleColors[4]);
    assert.deepEqual(singleColors[4], selectedColors[4]);
    await selectPair();
    const original = await times(), originalView = await view();
    await drag('start', 3.5, wrong);
    assert.equal(await start.inputValue(), '0:00:03.50'); await expectPreview(3);
    await undo();
    await drag('start', 3.5, modifier);
    assert.equal(await start.inputValue(), '0:00:03.50'); await expectPreview(3.5);
    assert.deepEqual(await times(), original); assert.deepEqual(await view(), originalView);
    await undo(); assert.equal(await start.inputValue(), '0:00:03.00'); await expectPreview(3);
    await redo(); await expectPreview(3.5);
    // Post-processing must preserve the complete linked timing draft on cancel.
    await page.getByRole('button', { name: '时间调整', exact: true }).click();
    await page.getByRole('tab', { name: '按规则整理', exact: true }).click();
    const post = page.getByRole('dialog', { name: '时间调整', exact: true });
    assert.equal(await post.getByRole('button', { name: '应用后处理', exact: true }).isDisabled(), true);
    assert.match(await post.getByRole('alert').textContent(), /时间草稿/);
    await post.getByRole('button', { name: '取消', exact: true }).click();
    assert.equal(await start.inputValue(), '0:00:03.50'); await expectPreview(3.5);

    await main.focus(); await page.keyboard.press('KeyG');
    assert.deepEqual((await times()).slice(0, 4), ['0:00:01.00', '0:00:03.50', '0:00:03.50', '0:00:05.00']);
    await undo(); assert.deepEqual(await times(), original); await expectPreview(3.5);
    await undo(); await expectPreview(3);

    // One clipboard row overwrites only the first of two selected rows. Pending
    // counterpart end and active start must survive; G and history preserve both edits.
    await drag('start', 3.5, modifier);
    await main.focus(); await page.keyboard.press('Control+Shift+v');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: '正文', exact: true }).uncheck();
    await dialog.getByRole('checkbox', { name: '入点', exact: true }).check();
    legacyClipboard=true;
    await dialog.getByRole('button', { name: '粘贴覆盖', exact: true }).click();
    await dialog.getByRole('alert').waitFor();
    assert.deepEqual(await times(), original);
    assert.equal(await start.inputValue(), '0:00:03.50'); await expectPreview(3.5);
    legacyClipboard=false;
    await dialog.getByRole('button', { name: '粘贴覆盖', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await start.inputValue(), '0:00:03.50');
    assert.deepEqual((await times()).slice(0, 4), ['0:00:01.50', '0:00:03.00', '0:00:03.00', '0:00:05.00']);
    await main.focus(); await page.keyboard.press('KeyG');
    assert.deepEqual((await times()).slice(0, 4), ['0:00:01.50', '0:00:03.50', '0:00:03.50', '0:00:05.00']);
    await undo(); await redo();
    assert.deepEqual((await times()).slice(0, 4), ['0:00:01.50', '0:00:03.50', '0:00:03.50', '0:00:05.00']);
    await undo(); await undo(); await undo();
    assert.deepEqual(await times(), original);

    // A legacy 200 without actual targets must leave document, draft and dialog intact.
    await selectPair(1);
    legacyClipboard=true;
    await main.focus(); await page.keyboard.press('Control+Shift+v');
    await dialog.getByRole('checkbox', { name: '正文', exact: true }).uncheck();
    await dialog.getByRole('checkbox', { name: '入点', exact: true }).check();
    await dialog.getByRole('button', { name: '粘贴覆盖', exact: true }).click();
    await dialog.getByRole('alert').waitFor();
    assert.deepEqual(await times(), original);
    assert.equal(await start.inputValue(), '0:00:01.00');
    legacyClipboard=false;
    await dialog.getByRole('button', { name: '粘贴覆盖', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await main.focus(); await page.keyboard.press('KeyG');
    assert.equal((await times())[0], '0:00:01.50');
    await undo(); await undo();
    await selectPair();

    // A valid active interval cannot partially commit an inverted counterpart.
    await drag('start', .5, modifier);
    await main.focus(); await page.keyboard.press('KeyG');
    assert.deepEqual(await times(), original);
    assert.equal(await start.inputValue(), '0:00:00.50');
    await undo(); assert.equal(await start.inputValue(), '0:00:03.00');

    // A modifier does not recruit an unselected line, even at the same timestamp.
    await page.getByRole('button', { name: '选择第 2 行', exact: true }).click();
    await drag('start', 3.5, modifier); await expectPreview(3); await undo();
    await selectPair();
    // Cancellation and undo during capture cannot receive late pointer updates.
    const slider = await drag('start', 3.6, modifier, { finish: false });
    await slider.dispatchEvent('pointercancel', { pointerId: 1 });
    await page.mouse.move(1000, 400); await page.mouse.up();
    assert.equal(await start.inputValue(), '0:00:03.60'); await expectPreview(3.6); await undo();
    await drag('start', 3.7, modifier, { finish: false });
    await page.keyboard.press('Control+z'); await page.mouse.move(1100, 400); await page.mouse.up();
    assert.equal(await start.inputValue(), '0:00:03.00'); await expectPreview(3);

    // The active left cue can use command + left drag on its end boundary.
    await selectPair(1); await drag('end', 3.5, modifier);
    assert.equal(await end.inputValue(), '0:00:03.50');
    assert.deepEqual(await times(), original);
    await main.focus(); await page.keyboard.press('Enter');
    assert.equal(await start.inputValue(), '0:00:03.50');
    assert.deepEqual((await times()).slice(0, 4), ['0:00:01.00', '0:00:03.50', '0:00:03.50', '0:00:05.00']);
    await undo(); await undo();
    // Ordinary right-button end drag still affects only the active draft.
    await drag('end', 3.4, undefined, { button: 'right' });
    assert.equal(await end.inputValue(), '0:00:03.40');
    const otherStart = await page.locator('[data-cue-id="new-line-1"].audio-cue-interval').evaluate(el => parseFloat(el.style.left));
    assert(Math.abs(otherStart - 30) < .01); await undo();

    // Persist pending counterparts without applying the document; restore without multi-selection.
    await selectPair(); await drag('start', 3.5, modifier);
    await page.waitForFunction(() => new Promise(resolve => {
      const open = indexedDB.open('cuerelay-workspace-drafts');
      open.onsuccess = () => {
        const db = open.result, request = db.transaction('drafts').objectStore('drafts').getAll();
        request.onsuccess = () => { db.close(); resolve(request.result.some(record => record.timing?.cueId === 'new-line-1'
          && record.timing.startText === '0:00:03.50' && record.timing?.linkedTiming?.[0]?.endMs === 3500)); };
      };
    }));
    await page.reload();
    await page.locator('[data-workspace-drafts] button').filter({ hasText: /^恢复/ }).click();
    await page.waitForFunction(() => document.querySelector('input[aria-label="入点"]')?.value === '0:00:03.50');
    assert.equal(await start.inputValue(), '0:00:03.50');
    assert.deepEqual(await times(), original);
    await main.focus(); await page.keyboard.press('KeyG');
    assert.deepEqual((await times()).slice(0, 4), ['0:00:01.00', '0:00:03.50', '0:00:03.50', '0:00:05.00']);
    results.push({ platform, modifier, multiSelectionHighlight: true, gaps: true, preview: true, commit: true, undoRedo: true, pasteOverHistory: true, cancellation: true, recovery: true });
    await context.close();
  }
  assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
  console.log(JSON.stringify({ browser: browser.version(), results, artifacts: dir, errors, unexpected }));
} catch (error) {
  console.error(JSON.stringify({ errors, unexpected, body: await currentPage?.locator('body').innerText() }));
  throw error;
} finally { await browser.close(); }
