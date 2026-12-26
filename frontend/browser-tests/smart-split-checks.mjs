import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { unavailableAssPreview } from './ass-preview-fixture.mjs';

/** Actual browser caret/focus/clocks; only HTTP transport is isolated. */
export async function checkSmartSplits(browser, file, emptyDocument, splitOnBackend) {
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });
  const document = { ...emptyDocument, cues: [{ id: 'new-smart', start_ms: 10000, end_ms: 16000,
    text: '你知道吗，我昨天在学校碰到了一个老朋友', style_id: emptyDocument.styles[0].id }] };
  const requests = [], unexpected = [], errors = [];
  let fail = false, hold = false, release;
  await context.route('**/api/**', async route => {
    if (await unavailableAssPreview(route)) return;
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/ass/split') {
      requests.push(route.request().postDataJSON());
      if (hold) { hold = false; await new Promise(resolve => { release = resolve; }); }
      if (fail) { fail = false; return route.fulfill({ status: 503, json: { issues: [{ message: 'smart failure' }] } }); }
      const result = splitOnBackend(requests.at(-1));
      return route.fulfill({ status: result.status, json: result.body });
    }
    const fixtures = {
      '/api/auth/session': { user: { id: 1, username: 'smart', is_dev: false } }, '/api/organizations': { organizations: [] },
      '/api/me/settings': { audio_display_mode: 'spectrum', shortcut_overrides: {}, mouse_sets_cue_boundary: true },
      '/api/ass/empty': { document },
    };
    if (fixtures[path]) return route.fulfill({ json: fixtures[path] });
    unexpected.push(`${route.request().method()} ${path}`); await route.abort();
  });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', dialog => dialog.accept());
  const text = page.getByLabel('字幕中文文本'), rows = page.locator('.cue-list tbody tr'), stage = page.locator('.audio-stage');
  const main = page.locator('main.editor-workbench'), start = page.getByRole('textbox', { name: '入点', exact: true });
  const end = page.getByRole('textbox', { name: '出点', exact: true });
  const head = seconds => page.locator('video').evaluate((v, t) => { v.pause(); v.currentTime = t; }, seconds);
  const caret = async (a, b = a) => { await text.focus(); await text.evaluate((el, [a, b]) => el.setSelectionRange(a, b), [a, b]); };
  const undo = async () => { await main.focus(); await page.keyboard.press('Control+z'); };
  const redo = async () => { await main.focus(); await page.keyboard.press('Control+Shift+z'); };
  const split = () => page.keyboard.press('Control+Enter');
  async function ruler(seconds) {
    const box = await stage.boundingBox(), [a,b] = await page.locator('.audio-timeline').evaluate(el => [+el.dataset.start, +el.dataset.end]);
    await stage.click({ position: { x: (seconds - a) / (b - a) * box.width, y: 5 } });
  }
  try {
    await page.goto(new URL('/workspace/local', process.env.EDITING_URL || 'http://127.0.0.1:5189').href);
    await page.getByLabel('导入本地视频').setInputFiles(file);
    await expect(page.locator('.audio-timeline')).toHaveAttribute('data-state', 'ready');
    await expect(text).toHaveValue(document.cues[0].text);
    // Seek first, then place caret; use real DOM at keydown, without a select event.
    await head(11.2); await end.fill('0:00:15.00'); await caret(5); await split();
    await expect(rows).toHaveCount(2); await expect(text).toHaveValue('我昨天在学校碰到了一个老朋友');
    assert.deepEqual(await rows.locator('.time-cell').allTextContents(), ['0:00:10.00','0:00:11.20','0:00:11.20','0:00:15.00']);
    assert.equal(await text.evaluate(el => el === window.document.activeElement && el.selectionStart === 0), true);
    assert.equal(await page.locator('video').evaluate(v => v.currentTime), 11.2);
    const ids = await rows.evaluateAll(rows => rows.map(r => r.dataset.cueId));
    await undo(); await expect(rows).toHaveCount(1); await expect(text).toHaveValue(document.cues[0].text);
    await expect(end).toHaveValue('0:00:15.00');
    await redo(); await expect(rows).toHaveCount(2);
    assert.deepEqual(await rows.evaluateAll(rows => rows.map(r => r.dataset.cueId)), ids);
    await undo();
    // Caret first, then ruler steals focus. Preserve both caret and audio viewport.
    await caret(5); await ruler(11.3);
    const view = await page.locator('.audio-timeline').getAttribute('data-start');
    await split(); await expect(rows).toHaveCount(2); await expect(text).toHaveValue('我昨天在学校碰到了一个老朋友');
    assert.equal(requests.at(-1).position, 5); assert.equal(requests.at(-1).split_at, 11300);
    assert.equal(await page.locator('.audio-timeline').getAttribute('data-start'), view);
    // Continue on the automatically selected second row.
    await head(12.5); await caret(3); await split(); await expect(rows).toHaveCount(3);
    await expect(text).toHaveValue('在学校碰到了一个老朋友');
    await undo(); await undo(); await expect(rows).toHaveCount(1);
    // Drag the existing red line after placing the caret, without refocusing text.
    await head(11.2); await caret(5);
    const line = await page.locator('.audio-playhead').boundingBox(), box = await stage.boundingBox();
    const [a,b] = await page.locator('.audio-timeline').evaluate(el => [+el.dataset.start, +el.dataset.end]);
    await page.mouse.move(line.x + line.width / 2, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + (11.6-a)/(b-a)*box.width, box.y + box.height / 2, { steps: 5 }); await page.mouse.up();
    await split(); await expect(rows).toHaveCount(2); assert.equal(requests.at(-1).position, 5);
    assert.equal(requests.at(-1).split_at, 11600); await undo();
    // Undo invalidates remembered positions even when the original text returns.
    await head(11.4); await stage.focus(); const n = requests.length; await split();
    await expect(page.getByRole('alert')).toContainText('请将光标放在字幕文本内部'); assert.equal(requests.length, n);
    await caret(1, 3); await stage.focus(); await split(); assert.equal(requests.length, n);
    // Unicode and unsupported syntax stay untouched.
    for (const [value, position, message] of [['👩‍💻乙', 2, '不能在组合字符'], ['甲\\h乙', 1, '智能拆分仅支持'], ['甲\\N乙', 2, '换行转义内部']]) {
      await text.fill(value); await caret(position); await split();
      await expect(page.getByRole('alert')).toContainText(message);
      await expect(rows).toHaveCount(1); await expect(text).toHaveValue(value);
      assert.equal(await text.evaluate(el => el === window.document.activeElement && el.selectionStart === el.selectionEnd), true);
    }
    // Ordinary Enter remains native; physical LF normalizes to raw ASS \\N.
    await text.fill('甲乙'); await caret(1); await text.press('Enter'); await expect(text).toHaveValue('甲\\N乙');
    await caret(3); await split(); await expect(rows).toHaveCount(2);
    assert.deepEqual(await rows.locator('.cue-text').allTextContents(), ['甲', '乙']); await undo();
    // Suppressed events do not request a split or intercept other input controls.
    await text.fill('甲乙'); await caret(1);
    const guards = requests.length;
    for (const properties of [{ repeat: true }, { isComposing: true }, { keyCode: 229 }]) {
      await text.dispatchEvent('keydown', { code: 'Enter', key: 'Enter', ctrlKey: true, ...properties });
    }
    await text.evaluate(el => { const event = new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }); event.preventDefault(); el.dispatchEvent(event); });
    await text.dispatchEvent('compositionstart'); await split(); await text.dispatchEvent('compositionend');
    await start.focus(); await split(); assert.equal(requests.length, guards);
    await start.fill('0:'); await caret(1); await split();
    await expect(page.getByRole('alert')).toContainText('时间格式'); await expect(start).toHaveValue('0:');
    await start.fill('0:00:10.00'); await caret(1);
    // Network failure restores exact caret and all time drafts, with no history step.
    fail = true; await split(); await expect(page.getByRole('alert')).toContainText('smart failure');
    await expect(rows).toHaveCount(1); await expect(text).toHaveValue('甲乙');
    assert.equal(await text.evaluate(el => el === window.document.activeElement && el.selectionStart === 1), true);
    hold = true; await split(); await expect(text).toBeDisabled();
    const pendingCount = requests.length; await split(); assert.equal(requests.length, pendingCount);
    // A delayed response still uses the synchronously captured position.
    await head(14); release(); await expect(rows).toHaveCount(2);
    assert.equal(requests.at(-1).split_at, 11400); await undo();
    // Independent single and loop audition clocks differ from paused video.
    for (const key of ['Space', 'Shift+Space']) {
      await text.fill('甲乙丙丁');
      if (key === 'Shift+Space') await end.fill('0:00:10.60');
      await caret(2); await head(0.5); await stage.focus();
      await page.keyboard.press(key);
      await expect(page.locator('.audio-timeline')).toHaveAttribute('data-audition-phase', 'playing');
      await page.waitForFunction(() => +document.querySelector('.audio-timeline').dataset.auditionTime > 10200);
      if (key === 'Shift+Space') {
        await page.waitForFunction(() => +document.querySelector('.audio-timeline').dataset.auditionTime > 10400);
        await page.waitForFunction(() => { const t = +document.querySelector('.audio-timeline').dataset.auditionTime; return t > 10080 && t < 10200; });
      }
      await split(); await expect(rows).toHaveCount(2);
      assert(requests.at(-1).split_at >= (key === 'Shift+Space' ? 10080 : 10200) && requests.at(-1).split_at < (key === 'Shift+Space' ? 10600 : 15000));
      assert.equal(await page.locator('video').evaluate(v => v.currentTime), requests.at(-1).split_at / 1000);
      await undo();
    }
    await end.fill('0:00:15.00');
    // Playing video uses the live currentTime and pauses at the captured cut.
    await caret(2); await head(11); await page.locator('video').evaluate(v => v.play()); await stage.focus();
    await page.waitForFunction(() => document.querySelector('video').currentTime > 11.2);
    await split(); await expect(rows).toHaveCount(2);
    assert(requests.at(-1).split_at >= 11200 && requests.at(-1).split_at < 15000);
    assert.equal(await page.locator('video').evaluate(v => v.paused && v.currentTime), requests.at(-1).split_at / 1000);
    await undo();
    // Strictly empty axes need no cursor; repeated smart splits retain audio focus.
    await text.fill(''); await stage.focus(); await head(11); await split(); await expect(rows).toHaveCount(2);
    assert.equal(requests.at(-1).position, null);
    await head(12); await split(); await expect(rows).toHaveCount(3);
    await expect(start).toHaveValue('0:00:12.00');
    assert.equal(await text.evaluate(el => el === window.document.activeElement), false);
    assert.equal(await page.locator('video').evaluate(v => v.currentTime), 12);
    assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
    console.log('PASS smart split: both focus orders, live clocks, continuation, stable undo/redo, LF/ASS, Unicode, IME/native guards, drafts and failure recovery');
  } finally { await context.close(); }
}
