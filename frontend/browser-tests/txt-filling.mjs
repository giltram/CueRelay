// Actual App, real ASS codec, generated video and IndexedDB; isolated HTTP, no business database.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { expect } from 'playwright/test';
import { codec, uiDocument } from './ass-codec.mjs';
import { installI18nFixtures } from './i18n-fixtures.mjs';
import { checkLayout, screenshotLayout } from './layout-checks.mjs';

const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-txt-filling-'));
const videoFile = join(artifacts, 'video.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=160x90:r=10:d=8',
  '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', videoFile]);
const bytes = readFileSync(videoFile);
const origin = process.env.TXT_FILLING_URL || 'http://127.0.0.1:5297';
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const rows = page => page.locator('tr[data-cue-id]');
const rowButton = (page, id) => page.locator(`tr[data-cue-id="${id}"] .row-number`);
const picker = page => page.getByLabel('选择填轴 TXT', { exact: true });
const upload = (page, text, name = 'translations.txt') => picker(page).setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
const history = async (page, redo = false) => {
  await page.locator('main.editor-workbench').focus();
  await page.keyboard.press(redo ? 'Control+Shift+z' : 'Control+z');
};
const readDrafts = page => page.evaluate(() => new Promise((resolve, reject) => {
  const request = indexedDB.open('cuerelay-workspace-drafts', 1);
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result, get = db.transaction('drafts').objectStore('drafts').getAll();
    get.onsuccess = () => { resolve(get.result); db.close(); };
    get.onerror = () => { reject(get.error); db.close(); };
  };
}));

async function fixture() {
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 960 } });
  context.setDefaultTimeout(10000);
  await context.addInitScript(() => {
    window.__audio = { starts: 0, durations: [] };
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      createBufferSource() {
        const node = super.createBufferSource(), start = node.start.bind(node);
        node.start = (...args) => { window.__audio.starts++; window.__audio.durations.push(node.buffer.duration); return start(...args); };
        return node;
      }
    };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (window.__failDraftWrites && this.transaction.db.name === 'cuerelay-workspace-drafts') throw new DOMException('fixture quota', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  const { state, errors } = await installI18nFixtures(context, bytes);
  const document = uiDocument();
  document.cues = [
    { id: 'new-late', start_ms: 4000, end_ms: 5000, text: '', style_id: document.styles[0].id,
      ass_fields: { Layer: '2', Name: 'speaker', MarginL: '0010', MarginR: '0020', MarginV: '0030' } },
    { id: 'new-early', start_ms: 1000, end_ms: 2000, text: '', style_id: document.styles[0].id },
    { id: 'new-tied', start_ms: 1000, end_ms: 2000, text: '', style_id: document.styles[0].id },
    { id: 'new-existing', start_ms: 6000, end_ms: 7000, text: '已有译文', style_id: document.styles[0].id },
  ];
  state.project.document = document;
  const conversions = [], saves = [];
  let hold = null;
  await context.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/ass/empty') return route.fulfill({ json: { document } });
    if (path === '/api/ass/export') {
      const data = route.request().postDataJSON();
      conversions.push(data.document);
      const result = codec('export', data);
      const reply = () => result.status === 200
        ? route.fulfill({ contentType: 'text/plain', body: result.body.text })
        : route.fulfill({ status: result.status, json: result.body });
      if (hold) { const capture = hold; hold = null; capture(reply); return; }
      return reply();
    }
    if (path.endsWith('/document') && route.request().method() === 'PUT') {
      const { document: candidate, revision } = route.request().postDataJSON();
      assert.equal(revision, state.project.revision);
      assert.equal(codec('export', { document: candidate }).status, 200);
      saves.push(candidate);
      state.project = { ...state.project, document: candidate, revision: revision + 1 };
      return route.fulfill({ json: { project: state.project } });
    }
    return route.fallback();
  });
  const page = await context.newPage();
  page.on('dialog', native => native.accept());
  const holdNext = () => {
    assert.equal(hold, null);
    const gate = Promise.withResolvers();
    const timer = setTimeout(() => gate.reject(new Error('Expected fill validation request was not sent')), 10000); timer.unref();
    hold = reply => { clearTimeout(timer); gate.resolve(reply); }; return gate.promise;
  };
  return { context, page, document, state, errors, conversions, saves, holdNext };
}

const source = 's: 我刚才已经去过那边了，但是那里什么都没有，我们换个地方找吧。';
const area = page => page.getByLabel('TXT 工作稿', { exact: true });
async function selectText(page, text, drag = false) {
  const result = await area(page).evaluate((root, text) => {
    const nodes = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node; while ((node = walker.nextNode())) nodes.push(node);
    const all = nodes.map(n => n.textContent).join(''), start = all.indexOf(text);
    if (start < 0) throw new Error('Source text absent: ' + text);
    const locate = (offset, startBoundary = false) => { for (const n of nodes) { if (offset < n.length || (!startBoundary && offset === n.length)) return [n, offset]; offset -= n.length; } throw new Error('bad offset'); };
    const [a, ao] = locate(start, true), [b, bo] = locate(start + text.length);
    const range = document.createRange(); range.setStart(a, ao); range.setEnd(b, bo);
    const before = range.cloneRange(); before.setEnd(a, ao + 1);
    const after = range.cloneRange(); after.setStart(b, bo - 1);
    const first = before.getBoundingClientRect(), last = after.getBoundingClientRect();
    return { x1: first.left + 1, y1: first.top + first.height / 2, x2: last.right - 1, y2: last.top + last.height / 2 };
  }, text);
  await area(page).focus();
  if (drag) {
    await page.mouse.move(result.x1, result.y1); await page.mouse.down();
    await page.mouse.move(result.x2, result.y2, { steps: 16 }); await page.mouse.up();
  } else {
    await area(page).evaluate((root, text) => {
      const nodes = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node; while ((node = walker.nextNode())) nodes.push(node);
      let start = nodes.map(n => n.textContent).join('').indexOf(text), end = start + text.length;
      const locate = (offset, startBoundary = false) => { for (const n of nodes) { if (offset < n.length || (!startBoundary && offset === n.length)) return [n, offset]; offset -= n.length; } };
      const [a, ao] = locate(start, true), [b, bo] = locate(end);
      const range = document.createRange(); range.setStart(a, ao); range.setEnd(b, bo);
      getSelection().removeAllRanges(); getSelection().addRange(range);
    }, text);
  }
  assert.equal(await page.evaluate(() => getSelection().toString()), text);
}
async function enter(f, text = source) {
  const { page } = f;
  await page.goto(origin + '/workspace/local');
  await expect(rows(page)).toHaveCount(4);
  await rowButton(page, 'new-early').click();
  await button(page, '填轴模式').click(); await upload(page, text);
  await expect(area(page)).toHaveText(text);
}
try {
  const f = await fixture(), { page } = f;
  await enter(f);
  await expect(page.locator('.audio-stage')).toHaveCount(0);
  await expect(page.getByText('已填 0 条', { exact: true })).toBeVisible();
  await page.keyboard.press('g');
  await expect(page.getByRole('alert')).toContainText('请在 TXT 工作稿');
  const pieces = ['我刚才已经去过那边了', '但是那里什么都没有', '我们换个地方找吧'];
  const ids = ['new-early', 'new-tied', 'new-late'];
  for (let i = 0; i < pieces.length; i++) {
    await selectText(page, pieces[i], true);
    await page.keyboard.press('g');
    await expect(page.locator(`[data-cue-id="${ids[i]}"] .cue-text`)).toHaveText(pieces[i]);
    await expect(page.locator('.txt-filled')).toHaveCount(i + 1);
    assert.equal(await page.evaluate(() => getSelection().toString()), '');
  }
  await expect(rows(page)).toHaveCount(4);
  await expect(area(page)).toHaveText(source);
  assert.deepEqual(f.conversions.at(-1), { ...f.document, cues: f.document.cues.map(cue => ({ ...cue, text: ids.includes(cue.id) ? pieces[ids.indexOf(cue.id)] : cue.text })) });
  await page.keyboard.press('g');
  await expect(page.locator('.txt-filling')).toContainText('当前无目标');
  await history(page); await expect(page.locator('.txt-filled')).toHaveCount(2);
  await expect(page.locator('[data-cue-id="new-late"] .cue-text')).toHaveText('（empty）');
  await history(page, true); await expect(page.locator('.txt-filled')).toHaveCount(3);
  await expect.poll(async () => (await readDrafts(page)).some(d => d.txtFilling?.targetIndex === 3)).toBe(true);
  await rowButton(page, ids[1]).click();
  const withdraw = button(page, '撤回填入');
  const releaseMark = area(page).locator('[data-release-source]');
  await expect(releaseMark).toHaveText(pieces[1]);
  await selectText(page, pieces[0], true);
  const scroll = await area(page).evaluate(el => el.scrollTop);
  const audioStarts = await page.evaluate(() => window.__audio.starts);
  await withdraw.hover();
  await expect(releaseMark).toHaveCSS('outline-style', 'solid');
  assert.equal(await page.evaluate(() => getSelection().toString()), pieces[0]);
  assert.equal(await area(page).evaluate(el => el.scrollTop), scroll);
  await page.mouse.move(0, 0);
  await withdraw.focus();
  await expect(releaseMark).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(page.locator('.txt-filled')).toHaveCount(2);
  await expect(page.locator('.txt-filling-target')).toContainText('当前第 2 行');
  assert.deepEqual(f.conversions.at(-1).cues, f.document.cues.map(cue => ({
    ...cue, text: [ids[0], ids[2]].includes(cue.id) ? pieces[ids.indexOf(cue.id)] : cue.text })));
  assert.equal(await page.evaluate(() => window.__audio.starts), audioStarts);
  await expect(area(page)).toBeFocused();
  assert.equal(await page.evaluate(() => getSelection().toString()), pieces[1]);
  await history(page); await expect(page.locator('.txt-filled')).toHaveCount(3);
  // A rejected withdrawal cannot consume the existing redo branch.
  await page.route('**/api/ass/export', route => route.fulfill({ status: 422, json: { error: 'invalid_document' } }), { times: 1 });
  await withdraw.click(); await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.txt-filled')).toHaveCount(3);
  await expect(page.locator(`[data-cue-id="${ids[1]}"] .cue-text`)).toHaveText(pieces[1]);
  await history(page, true); await expect(page.locator('.txt-filled')).toHaveCount(2);
  await selectText(page, pieces[1]); await page.keyboard.press('Tab');
  const releasedInput = page.getByLabel('编辑未填译文', { exact: true });
  await expect(releasedInput).toBeFocused();
  await page.keyboard.insertText('补写😀');
  await releasedInput.press('Tab'); await selectText(page, '补写😀'); await page.keyboard.press('g');
  await expect(page.locator(`[data-cue-id="${ids[1]}"] .cue-text`)).toHaveText('补写😀');
  await expect(area(page)).toHaveText(source.replace(pieces[1], '补写😀'));
  await history(page); await expect(page.locator('.txt-filled')).toHaveCount(2);
  await history(page); await expect(area(page)).toHaveText(source);
  await selectText(page, pieces[1]); await page.keyboard.press('g');
  await expect(page.locator('.txt-filled')).toHaveCount(3);
  await expect(area(page)).toHaveText(source);
  await button(page, '退出填轴模式').click();
  await expect(page.locator('.audio-stage')).toBeVisible();
  await page.getByLabel('字幕中文文本', { exact: true }).fill('正常工作区改写');
  await button(page, '填轴模式').click();
  await expect(page.locator('.txt-filling-warning')).toContainText('对应字幕已修改');
  await expect(area(page)).toHaveText(source);
  for (const width of [1440, 800]) {
    await page.setViewportSize({ width, height: 760 });
    await checkLayout(page, { name: `TXT filling ${width}`, surfaces: ['.txt-filling'], controls: [button(page, '退出填轴模式'), button(page, '解除关联')] });
    await screenshotLayout(page, join(artifacts, `filling-${width}.png`));
  }
  await expect.poll(async () => (await readDrafts(page)).some(d => d.txtFilling?.targetIndex === 3 && d.document.cues.find(c => c.id === 'new-early').text === '正常工作区改写')).toBe(true);
  await page.reload();
  await button(page, '恢复草稿').click();
  await button(page, '填轴模式').click();
  await expect(area(page)).toHaveText(source);
  await expect(page.locator('.txt-filled')).toHaveCount(3);
  await rowButton(page, 'new-early').click();
  const beforeUnlink = f.conversions.length;
  await button(page, '解除关联').click();
  await expect(page.locator('.txt-filled')).toHaveCount(2);
  await expect(page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('正常工作区改写');
  await page.keyboard.press('g'); await expect(page.getByRole('alert')).toContainText('已有文字');
  assert.equal(f.conversions.length, beforeUnlink);
  await history(page); await expect(page.locator('.txt-filled')).toHaveCount(3);
  await history(page, true); await expect(page.locator('.txt-filled')).toHaveCount(2);
  await expect.poll(async () => (await readDrafts(page))[0]?.txtFilling?.targetIndex).toBe(2);
  await page.reload(); await button(page, '恢复草稿').click();
  await rowButton(page, 'new-late').click(); await button(page, '填轴模式').click();
  await button(page, '撤回填入').click(); await expect(page.locator('.txt-filled')).toHaveCount(1);
  await history(page); await expect(page.locator('.txt-filled')).toHaveCount(2);
  // Switching identity cannot reveal the prior account's personal TXT or recovery actions.
  f.state.user = { ...f.state.user, id: 2, username: 'second-account' }; f.state.preferences[2] = 'zh-CN';
  await page.reload(); await expect(rows(page)).toHaveCount(4);
  await expect(button(page, '恢复草稿')).toHaveCount(0);
  await rowButton(page, 'new-early').click(); await button(page, '填轴模式').click();
  await expect(picker(page)).toBeVisible(); await expect(area(page)).toHaveCount(0);
  assert.deepEqual(f.errors, []);
  await f.context.close();

  const orphan = await fixture(), op = orphan.page;
  await enter(orphan, '原稿😀，第二句');
  await selectText(op, '原稿😀'); await op.keyboard.press('Tab');
  await op.getByLabel('编辑未填译文', { exact: true }).fill('改写😀，第二句');
  await op.keyboard.press('Tab'); await selectText(op, '改写😀'); await op.keyboard.press('g');
  await expect(op.locator('.txt-filled')).toHaveCount(1);
  await selectText(op, '第二句'); await op.keyboard.press('g');
  await expect(op.locator('.txt-filled')).toHaveCount(2);
  await button(op, '退出填轴模式').click();
  await rowButton(op, 'new-tied').click(); await op.getByLabel('字幕中文文本', { exact: true }).fill('');
  await button(op, '填轴模式').click(); await button(op, '解除关联').click();
  await expect(op.locator('.txt-filled')).toHaveCount(1);
  await op.keyboard.press('g'); await expect(op.locator('.txt-filled')).toHaveCount(2);
  await button(op, '退出填轴模式').click(); await rowButton(op, 'new-early').click();
  await op.locator('main.editor-workbench').focus(); await op.keyboard.press('Control+Delete');
  await expect(rowButton(op, 'new-early')).toHaveCount(0);
  await button(op, '填轴模式').click();
  await op.getByRole('combobox', { name: '选择已删除字幕的来源' }).selectOption('new-early');
  await expect(op.locator('.txt-filling-target')).toContainText('对应字幕已删除');
  await expect(area(op).locator('[data-release-source]')).toHaveText('改写😀');
  await button(op, '解除关联').click();
  await expect(op.locator('.txt-filling-target')).toContainText('当前无目标');
  await expect(area(op)).toHaveText('改写😀，第二句');
  assert.equal(await op.evaluate(() => getSelection().toString()), '改写😀');
  await expect(rows(op)).toHaveCount(3);
  await history(op); await expect(op.locator('.txt-deleted')).toHaveText('改写😀');
  await history(op, true); await expect(op.locator('.txt-deleted')).toHaveCount(0);
  await expect.poll(async () => (await readDrafts(op)).some(d => d.txtFilling?.targetIndex === 1
    && d.txtFilling.currentTarget === null && !d.document.cues.some(c => c.id === 'new-early'))).toBe(true);
  await button(op, '退出填轴模式').click();
  for (const cueId of ['new-existing', 'new-late', 'new-tied']) {
    await rowButton(op, cueId).click(); await op.locator('main.editor-workbench').focus();
    await op.keyboard.press('Control+Delete');
    await expect(rowButton(op, cueId)).toHaveCount(0);
  }
  await button(op, '填轴模式').click();
  await op.getByRole('combobox', { name: '选择已删除字幕的来源' }).selectOption('new-tied');
  await button(op, '解除关联').click();
  await expect(rows(op)).toHaveCount(0);
  await expect.poll(async () => (await readDrafts(op)).some(d => d.document.cues.length === 0
    && d.txtFilling?.targets.length === 0 && d.txtFilling.targetIndex === 0)).toBe(true);
  await op.reload(); await button(op, '恢复草稿').click(); await button(op, '填轴模式').click();
  await expect(rows(op)).toHaveCount(0); await expect(area(op)).toHaveText('改写😀，第二句');
  assert.deepEqual(orphan.errors, []); await orphan.context.close();

  const tab = await fixture(); await enter(tab, '前段，中段，后段');
  const tabPage = tab.page, tabInput = tabPage.getByLabel('编辑未填译文', { exact: true });
  const main = tabPage.locator('main.editor-workbench');
  await main.focus(); await tabPage.keyboard.press('Tab');
  await expect(tabInput).toBeFocused(); await expect(tabInput).toHaveValue('前段，中段，后段');
  await tabInput.press('Escape');
  await area(tabPage).evaluate(el => el.blur());
  assert.equal(await tabPage.evaluate(() => document.activeElement === document.body), true);
  await tabPage.keyboard.press('Tab'); await expect(tabInput).toBeFocused(); await tabInput.press('Escape');
  await selectText(tabPage, '中段'); await tabPage.keyboard.press('g');
  await expect(tabPage.locator('.txt-filled')).toHaveText('中段');
  assert.equal(await tabPage.evaluate(() => getSelection().rangeCount), 0);
  await tabPage.keyboard.press('Tab');
  await expect(tabInput).toBeFocused(); await expect(tabInput).toHaveValue('，后段');
  await tabInput.press('Tab');
  await area(tabPage).locator('.txt-unfilled').first().click();
  await main.focus(); await tabPage.evaluate(() => getSelection().removeAllRanges());
  await tabPage.keyboard.press('Tab');
  await expect(tabInput).toBeFocused(); await expect(tabInput).toHaveValue('前段，');
  await tabInput.press('Escape');
  await rowButton(tabPage, 'new-tied').click(); await expect(area(tabPage)).toBeFocused();
  await tabPage.keyboard.press('Tab'); await expect(tabInput).toHaveValue('前段，');
  await tabInput.press('Escape');
  // Filled text does not replace the last clicked free block.
  await tabPage.locator('.txt-filled').click(); await tabPage.keyboard.press('Tab');
  await expect(tabInput).toHaveValue('前段，'); await tabInput.press('Escape');
  await button(tabPage, '退出填轴模式').focus(); await tabPage.keyboard.press('Tab');
  await expect(tabInput).toBeFocused(); await tabInput.press('Escape');
  await tabPage.getByLabel('导出', { exact: true }).focus(); await tabPage.keyboard.press('Tab');
  await expect(tabInput).toHaveCount(0); // Native select navigation is retained.
  await main.focus(); await tabPage.keyboard.press('Shift+Tab'); await expect(tabInput).toHaveCount(0);
  // Test-owned controls verify that input, contenteditable and dialog focus are not hijacked.
  await main.evaluate(root => {
    const host = document.createElement('div'); host.dataset.tabGuardFixture = '';
    host.innerHTML = '<input aria-label="Tab guard input"><div contenteditable="true" aria-label="Tab guard content"></div><div role="dialog"><button>Tab guard dialog</button></div>';
    root.append(host);
  });
  for (const label of ['Tab guard input', 'Tab guard content']) {
    await tabPage.getByLabel(label).focus(); await tabPage.keyboard.press('Tab'); await expect(tabInput).toHaveCount(0);
  }
  await button(tabPage, 'Tab guard dialog').focus(); await tabPage.keyboard.press('Tab'); await expect(tabInput).toHaveCount(0);
  await tabPage.locator('[data-tab-guard-fixture]').evaluate(el => el.remove());
  await main.focus();
  await main.evaluate(el => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }));
  });
  await expect(tabInput).toHaveCount(0);
  await main.evaluate(el => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await tabPage.keyboard.press('Tab'); await expect(tabInput).toBeFocused(); await tabInput.press('Escape');
  // Switching has no history step, and undo/redo cannot leave a stale editable target.
  await history(tabPage); await expect(tabPage.locator('.txt-filled')).toHaveCount(0);
  await tabPage.keyboard.press('Tab'); await expect(tabInput).toHaveValue('前段，中段，后段'); await tabInput.press('Escape');
  await history(tabPage, true); await expect(tabPage.locator('.txt-filled')).toHaveCount(1);
  await tabPage.keyboard.press('Tab'); await expect(tabInput).toHaveValue('，后段'); await tabInput.press('Escape');
  await selectText(tabPage, '前段，'); await tabPage.keyboard.press('g'); await expect(tabPage.locator('.txt-filled')).toHaveCount(2);
  await selectText(tabPage, '，后段'); await tabPage.keyboard.press('g'); await expect(tabPage.locator('.txt-unfilled')).toHaveCount(0);
  await tabPage.keyboard.press('Tab'); await expect(tabInput).toHaveCount(0);
  await expect(tabPage.getByText('没有可编辑的未填文字。', { exact: true })).toBeVisible();
  assert.deepEqual(tab.errors, []); await tab.context.close();

  const e = await fixture(); await enter(e, '甲😀，乙，丙\n另一段');
  await area(e.page).locator('.txt-unfilled').dblclick();
  const input = e.page.getByLabel('编辑未填译文', { exact: true });
  await expect(input).toHaveCount(0);
  assert(await e.page.evaluate(() => getSelection().toString().length > 0)); // Native double-click selection survives.
  await selectText(e.page, '甲😀');
  await e.page.evaluate(() => { const s = getSelection(); s.setBaseAndExtent(s.focusNode, s.focusOffset, s.anchorNode, s.anchorOffset); });
  await e.page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  assert.deepEqual(await input.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection]), [0, 3, 'backward']);
  await input.press('Tab');
  await expect(input).toHaveCount(0); await expect(area(e.page)).toBeFocused();
  assert.equal(await e.page.evaluate(() => getSelection().toString()), '甲😀');
  assert.equal(await e.page.evaluate(() => getSelection().anchorOffset > getSelection().focusOffset), true);
  // Long presses are claimed without toggling; composition never switches modes.
  await area(e.page).evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', repeat: true, bubbles: true, cancelable: true })));
  await expect(input).toHaveCount(0); await expect(area(e.page)).toBeFocused();
  await area(e.page).evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', isComposing: true, bubbles: true })));
  await expect(input).toHaveCount(0);
  await e.page.keyboard.press('Tab'); await expect(input).toBeFocused();
  await input.evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', repeat: true, bubbles: true, cancelable: true })));
  await expect(input).toBeFocused();
  await input.fill('新甲😀，新乙，新丙\n另一段');
  await input.press('g'); await input.press('Space'); await input.press('Enter');
  await expect(input).toHaveValue('新甲😀，新乙，新丙\n另一段g \n');
  await expect(e.page.locator('.txt-filled')).toHaveCount(0);
  await input.evaluate(el => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, isComposing: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, isComposing: true }));
  });
  await expect(input).toBeVisible();
  await input.evaluate(el => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await input.press('Escape'); await expect(input).toHaveCount(0);
  await selectText(e.page, '新甲😀'); await e.page.keyboard.press('g');
  await expect(e.page.locator('.txt-filled')).toHaveCount(1);
  await selectText(e.page, '新甲😀'); await e.page.keyboard.press('Tab');
  await expect(input).toBeFocused(); await expect(input).toHaveValue('，新乙，新丙\n另一段g \n');
  await expect(e.page.locator('.txt-filled')).toHaveText('新甲😀'); // Tab edits a free block, never the filled source.
  await input.press('Escape');
  await selectText(e.page, '新甲😀，新乙'); await e.page.keyboard.press('Tab');
  await expect(input).toBeFocused(); await expect(input).toHaveValue('，新乙，新丙\n另一段g \n');
  await input.press('Escape'); // Cross-block selection no longer blocks editing the remembered free text.
  await selectText(e.page, '新乙'); await e.page.keyboard.press('Tab');
  const freeInput = e.page.getByLabel('编辑未填译文', { exact: true });
  await expect(freeInput).toBeFocused();
  await freeInput.press('End'); await freeInput.press('x'); await freeInput.press(modifier + '+z');
  await expect(e.page.locator('.txt-filled')).toHaveCount(1);
  await freeInput.press('Tab'); await expect(area(e.page)).toBeFocused();
  // A collapsed caret survives both directions, and native Shift+Tab/blur do not steal focus back.
  await selectText(e.page, '新乙');
  await e.page.evaluate(() => getSelection().collapseToEnd());
  await e.page.keyboard.press('Tab');
  assert.equal(await freeInput.evaluate(el => el.selectionStart === el.selectionEnd), true);
  await freeInput.press('Shift+Tab'); await expect(freeInput).toHaveCount(0);
  await expect(area(e.page)).toBeFocused();
  await selectText(e.page, '新乙'); await e.page.keyboard.press('Tab');
  await button(e.page, '退出填轴模式').focus(); await expect(freeInput).toHaveCount(0);
  await expect(button(e.page, '退出填轴模式')).toBeFocused();
  await e.page.keyboard.press('Tab'); await expect(freeInput).toBeFocused();
  await freeInput.press('Escape'); // Toolbar focus also supports the filling-mode toggle.
  await selectText(e.page, '新甲😀'); await e.page.keyboard.press('g');
  await expect(e.page.getByRole('alert')).toContainText('已填内容');
  await selectText(e.page, '新甲😀，新乙'); await e.page.keyboard.press('g');
  await expect(e.page.getByRole('alert')).toContainText('已填内容');
  await selectText(e.page, '新乙，新丙\n另一段'); await e.page.keyboard.press('g');
  await expect(e.page.locator('.txt-filled')).toHaveCount(2);
  await expect(e.page.locator('[data-cue-id="new-tied"] .cue-text')).toHaveText('新乙，新丙\\N另一段');
  await history(e.page); await expect(e.page.locator('.txt-filled')).toHaveCount(1);
  await area(e.page).focus();
  await area(e.page).evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', key: 'g', repeat: true, bubbles: true })));
  await expect(e.page.locator('.txt-filled')).toHaveCount(1);
  await history(e.page); await expect(e.page.locator('.txt-filled')).toHaveCount(0);
  await expect(area(e.page)).toContainText('新甲😀');
  await history(e.page, true); await expect(e.page.locator('.txt-filled')).toHaveCount(1);
  await button(e.page, '退出填轴模式').click(); await rowButton(e.page, 'new-tied').click();
  await button(e.page, '新 TXT 工作稿').click();
  await upload(e.page, '新的工作稿'); await expect(area(e.page)).toHaveText('新的工作稿');
  await expect(e.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('新甲😀');
  await history(e.page); await expect(e.page.locator('.txt-filled')).toHaveCount(1);
  await expect(area(e.page)).toContainText('新甲😀');
  assert.deepEqual(e.errors, []); await e.context.close();

  const windows = await fixture(); await enter(windows, '首段\r\n第二段😀\r\n末段');
  await selectText(windows.page, '第二段😀'); await windows.page.keyboard.press('Tab');
  const windowsInput = windows.page.getByLabel('编辑未填译文', { exact: true });
  await expect(windowsInput).toBeFocused();
  assert.equal(await windowsInput.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), '第二段😀');
  await windowsInput.press('Tab'); await expect(area(windows.page)).toBeFocused();
  assert.equal(await windows.page.evaluate(() => getSelection().toString()), '第二段😀');
  assert.equal(await area(windows.page).textContent(), '首段\r\n第二段😀\r\n末段');
  await windows.page.keyboard.press('g');
  await expect(windows.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('第二段😀');
  await rowButton(windows.page, 'new-early').click();
  await selectText(windows.page, '首段\r\n第二段😀\r\n末段'); await windows.page.keyboard.press('g');
  await expect(windows.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('首段\\N第二段😀\\N末段');
  await expect(windows.page.locator('.txt-filled')).toHaveCount(1);
  assert.equal(await area(windows.page).textContent(), '首段\r\n第二段😀\r\n末段');
  await expect.poll(async () => (await readDrafts(windows.page))[0]?.txtFilling?.fragments[0]?.assignment?.text)
    .toBe('首段\\N第二段😀\\N末段');
  await windows.page.reload(); await button(windows.page, '恢复草稿').click();
  await rowButton(windows.page, 'new-early').click(); await button(windows.page, '填轴模式').click();
  await expect(windows.page.locator('.txt-filled')).toHaveCount(1);
  assert.equal(await area(windows.page).textContent(), '首段\r\n第二段😀\r\n末段');
  await selectText(windows.page, '第二段😀\r\n末段'); await windows.page.keyboard.press('g');
  await expect(windows.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('第二段😀\\N末段');
  assert.deepEqual(windows.errors, []); await windows.context.close();

  console.log('TXT filling: safe replacement');
  const r = await fixture(); let rp = r.page;
  await enter(r, '甲乙丙丁，戊己，{invalid}');
  await selectText(rp, '甲乙', true); await rp.keyboard.press('g');
  let previous = '甲乙';
  for (const text of ['乙', '甲乙丙', '戊己', '甲乙']) {
    await rowButton(rp, 'new-early').click();
    await expect(rp.locator('.txt-filling-hint')).toContainText('替换第 1 条');
    await selectText(rp, text, true); await rp.keyboard.press('g');
    await expect(rp.locator('[data-cue-id="new-early"] .cue-text')).toHaveText(text);
    await expect(rp.locator('.txt-filled')).toHaveText(text);
    await expect(rp.getByText('已填 1 条', { exact: true })).toBeVisible();
    assert.equal(await rp.evaluate(() => getSelection().toString()), '');
    const candidate = r.conversions.at(-1);
    assert.deepEqual(candidate, { ...r.document, cues: r.document.cues.map(cue => cue.id === 'new-early' ? { ...cue, text } : cue) });
    await history(rp); await expect(rp.locator('.txt-filled')).toHaveText(previous);
    await expect(rp.locator('[data-cue-id="new-early"] .cue-text')).toHaveText(previous);
    await history(rp, true); await expect(rp.locator('.txt-filled')).toHaveText(text);
    previous = text;
  }
  // Exact allocation has no allocation/history operation and retains the redo branch.
  await rowButton(rp, 'new-early').click(); await selectText(rp, '甲乙'); await rp.keyboard.press('g');
  await expect(rp.locator('.txt-filling-hint')).toContainText('当前第 2 行');
  await history(rp); await expect(rp.locator('.txt-filled')).toHaveText('戊己');
  await history(rp, true); await expect(rp.locator('.txt-filled')).toHaveText('甲乙');
  await expect.poll(async () => (await readDrafts(rp)).some(d => d.txtFilling?.fragments.find(p => p.assignment)?.text === '甲乙')).toBe(true);
  await rp.reload(); await button(rp, '恢复草稿').click(); await rowButton(rp, 'new-early').click(); await button(rp, '填轴模式').click();
  await expect(rp.locator('.txt-filling-hint')).toContainText('替换第 1 条');
  await selectText(rp, '乙丙'); await rp.keyboard.press('g');
  await expect(rp.locator('.txt-filled')).toHaveText('乙丙');
  await selectText(rp, '戊己'); await rp.keyboard.press('g');
  await expect(rp.locator('.txt-filled')).toHaveCount(2);
  await rowButton(rp, 'new-early').click(); await selectText(rp, '丙丁，戊己'); await rp.keyboard.press('g');
  await expect(rp.getByRole('alert')).toContainText('已填');
  assert.equal(await rp.evaluate(() => getSelection().toString()), '丙丁，戊己');
  assert.deepEqual(await rp.locator('.txt-filled').allTextContents(), ['乙丙', '戊己']);
  await selectText(rp, '{invalid}'); await rp.keyboard.press('g');
  await expect(rp.getByRole('alert')).toBeVisible();
  await expect(rp.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('乙丙');
  assert.equal(await rp.evaluate(() => getSelection().toString()), '{invalid}');
  assert.deepEqual(await rp.locator('.txt-filled').allTextContents(), ['乙丙', '戊己']);
  for (const width of [1440, 800]) {
    await rp.setViewportSize({ width, height: 760 });
    await checkLayout(rp, { name: `TXT replacement ${width}`, surfaces: ['.txt-filling'], controls: [button(rp, '退出填轴模式')] });
    await screenshotLayout(rp, join(artifacts, `replacement-${width}.png`));
  }
  await rp.setViewportSize({ width: 1440, height: 960 });
  await selectText(rp, '甲'); const staleReplacement = r.holdNext(); await rp.keyboard.press('g'); const releaseReplacement = await staleReplacement;
  await rowButton(rp, 'new-late').click(); // Busy target navigation must not change the operation's cue.
  await expect(rp.locator('.txt-filling-hint')).toContainText('替换第 1 条');
  await button(rp, '退出填轴模式').click();
  const ordinary = rp.getByLabel('字幕中文文本', { exact: true });
  await ordinary.fill('普通修改');
  await releaseReplacement();
  await expect(ordinary).toHaveValue('普通修改');
  await button(rp, '填轴模式').click();
  await selectText(rp, '甲'); await rp.keyboard.press('g');
  await expect(rp.getByRole('alert')).toContainText('填入后已被修改');
  assert.equal(await rp.evaluate(() => getSelection().toString()), '甲');
  assert.deepEqual(await rp.locator('.txt-filled').allTextContents(), ['乙丙', '戊己']);
  await button(rp, '退出填轴模式').click(); await ordinary.fill('乙丙');
  await button(rp, '填轴模式').click(); await selectText(rp, '甲'); await rp.keyboard.press('g');
  await expect(rp.getByRole('alert')).toContainText('填入后已被修改');
  await history(rp); // Undo the ordinary return-to-original value.
  await expect(rp.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('普通修改');
  await history(rp); // Undo the ordinary change, restoring trusted allocation.
  await expect(rp.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('乙丙');
  await expect(rp.locator('.txt-filling-hint')).toContainText('替换第 1 条');
  await history(rp, true); await history(rp, true);
  await expect.poll(async () => (await readDrafts(rp)).some(d => d.txtFilling?.fragments.some(p => p.assignment?.proof?.invalidated))).toBe(true);
  await rp.reload(); await button(rp, '恢复草稿').click(); await rowButton(rp, 'new-early').click(); await button(rp, '填轴模式').click();
  await selectText(rp, '甲'); await rp.keyboard.press('g');
  await expect(rp.getByRole('alert')).toContainText('填入后已被修改');
  // Recovery never guesses ownership from matching text or a filename.
  for (const mode of ['foreign', 'missing']) {
    await expect(rp.getByText('本地草稿已保存。', { exact: true })).toBeVisible();
    await rp.close();
    rp = await r.context.newPage(); rp.on('dialog', native => native.accept()); await rp.goto(origin + '/');
    await rp.evaluate(mode => new Promise((resolve, reject) => {
      const request = indexedDB.open('cuerelay-workspace-drafts', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('drafts', 'readwrite'), store = tx.objectStore('drafts'), get = store.getAll();
        get.onsuccess = () => {
          for (const record of get.result) {
            if (!record.txtFilling) continue;
            record.txtFilling.fragments = record.txtFilling.fragments.map(part => {
              if (!part.assignment) return part;
              const assignment = { ...part.assignment };
              if (mode === 'missing') delete assignment.proof;
              else assignment.proof = { ...assignment.proof, draftId: 'different-work-draft' };
              return { ...part, assignment };
            });
            store.put({ ...record, version: crypto.randomUUID() });
          }
        };
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
    }), mode);
    await rp.goto(origin + '/workspace/local'); await button(rp, '恢复草稿').click(); await rowButton(rp, 'new-early').click(); await button(rp, '填轴模式').click();
    await selectText(rp, '甲'); await rp.keyboard.press('g');
    await expect(rp.getByRole('alert')).toContainText('无法确认这是当前 TXT 工作稿');
    await expect(rp.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('乙丙');
    assert.deepEqual(await rp.locator('.txt-filled').allTextContents(), ['乙丙', '戊己']);
    assert.equal(await rp.evaluate(() => getSelection().toString()), '甲');
  }
  // A new draft cannot inherit the old draft's permission, even with the same filename/text.
  await button(rp, '退出填轴模式').click(); await rowButton(rp, 'new-late').click();
  await button(rp, '新 TXT 工作稿').click(); await upload(rp, '甲乙丙丁，戊己，{invalid}');
  await expect(area(rp)).toHaveText('甲乙丙丁，戊己，{invalid}');
  await rowButton(rp, 'new-early').click(); await selectText(rp, '甲'); await rp.keyboard.press('g');
  await expect(rp.getByRole('alert')).toContainText('已有文字');
  await expect(rp.locator('.txt-filled')).toHaveCount(0);
  assert.deepEqual(r.errors, []); await r.context.close();

  console.log('TXT filling: navigation');
  const navigation = await fixture(), np = navigation.page;
  navigation.document.cues.unshift({ id: 'new-prefix', start_ms: 0, end_ms: 500, text: '已完成开头', style_id: navigation.document.styles[0].id });
  await np.goto(origin + '/workspace/local'); await expect(rows(np)).toHaveCount(5);
  await rowButton(np, 'new-late').click(); await button(np, '填轴模式').click(); await upload(np, '末尾，开头，随后');
  await expect(np.locator('.txt-filling-hint')).toContainText('当前第 4 行');
  await expect.poll(async () => (await readDrafts(np)).some(d => d.txtFilling?.originalText === '末尾，开头，随后')).toBe(true);
  await np.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('cuerelay-workspace-drafts', 1);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction('drafts', 'readwrite'), store = tx.objectStore('drafts'), get = store.getAll();
      get.onsuccess = () => {
        for (const record of get.result) {
          if (record.txtFilling?.originalText !== '末尾，开头，随后') continue;
          const { currentTarget, lastTargetId, ...legacy } = record.txtFilling;
          store.put({ ...record, version: crypto.randomUUID(), txtFilling: { ...legacy,
            targets: legacy.targets.filter(target => target.cueId === 'new-late') } });
        }
      };
      tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  }));
  console.log('TXT filling: legacy restore');
  await np.reload(); await button(np, '恢复草稿').click(); await rowButton(np, 'new-early').click();
  await button(np, '填轴模式').click();
  await expect(picker(np)).toHaveCount(0); await expect(area(np)).toHaveText('末尾，开头，随后');
  await expect(np.locator('.txt-filling-hint')).toContainText('当前第 2 行');
  await rowButton(np, 'new-late').click(); await selectText(np, '末尾'); await np.keyboard.press('g');
  await expect(np.locator('[data-cue-id="new-late"] .cue-text')).toHaveText('末尾');
  await expect(np.locator('.txt-filling-hint')).toContainText('当前无目标');
  await rowButton(np, 'new-existing').click(); await selectText(np, '开头'); await np.keyboard.press('g');
  await expect(np.getByRole('alert')).toContainText('已有文字');
  await expect(np.locator('[data-cue-id="new-existing"] .cue-text')).toHaveText('已有译文');
  await rowButton(np, 'new-early').click(); await selectText(np, '开头'); await np.keyboard.press('g');
  await expect(np.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('开头');
  await expect(np.locator('.txt-filling-hint')).toContainText('当前第 3 行');
  await history(np); await expect(np.locator('.txt-filled')).toHaveCount(1);
  await expect(np.locator('.txt-filling-hint')).toContainText('当前第 2 行');
  await history(np, true); await expect(np.locator('.txt-filled')).toHaveCount(2);
  for (const width of [1440, 800]) {
    await np.setViewportSize({ width, height: 760 });
    await checkLayout(np, { name: `TXT target selection ${width}`, surfaces: ['.txt-filling'], controls: [button(np, '退出填轴模式'), rowButton(np, 'new-tied')] });
    await screenshotLayout(np, join(artifacts, `navigation-${width}.png`));
  }
  await selectText(np, '随后'); await np.keyboard.press('g');
  await expect(np.locator('[data-cue-id="new-tied"] .cue-text')).toHaveText('随后');
  await expect(np.locator('.txt-filled')).toHaveCount(3);
  await expect(rows(np)).toHaveCount(5);
  await expect.poll(async () => (await readDrafts(np)).some(d => d.txtFilling?.targetIndex === 3)).toBe(true);
  await np.reload(); await button(np, '恢复草稿').click(); await button(np, '填轴模式').click();
  await expect(np.locator('.txt-filled')).toHaveCount(3); await expect(area(np)).toHaveText('末尾，开头，随后');
  assert.deepEqual(navigation.errors, []); await navigation.context.close();

  // Audition uses applied target timing despite invalid raw time inputs; no auto-play on advance.
  console.log('TXT filling: audio');
  const a = await fixture();
  await a.page.goto(origin + '/workspace/local'); await expect(rows(a.page)).toHaveCount(4);
  await a.page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await expect(a.page.locator('video')).toHaveJSProperty('readyState', 4);
  await rowButton(a.page, 'new-early').click();
  await a.page.getByRole('textbox', { name: '入点', exact: true }).fill('0:');
  await button(a.page, '填轴模式').click(); await upload(a.page, '甲，乙');
  await area(a.page).focus(); await a.page.keyboard.press('Space');
  await expect(a.page.locator('[data-txt-filling]')).toHaveAttribute('data-audition-phase', 'playing');
  await expect(a.page.locator('[data-txt-filling]')).toHaveAttribute('data-audition-phase', 'finished');
  const audio = await a.page.evaluate(() => window.__audio);
  assert(audio.starts > 0); assert(Math.abs(audio.durations.reduce((x, y) => x + y, 0) - 1) < .01);
  await selectText(a.page, '甲'); await a.page.keyboard.press('Enter');
  await expect(a.page.locator('.txt-filled')).toHaveCount(0); // Enter never commits timing in this mode.
  await a.page.keyboard.press('g'); await expect(a.page.locator('.txt-filled')).toHaveCount(1);
  assert.equal(await a.page.evaluate(() => window.__audio.starts), audio.starts);
  // Existing text and this draft's own filled cues remain available for read-only audition.
  for (const cueId of ['new-existing', 'new-early']) {
    await rowButton(a.page, cueId).click(); await a.page.keyboard.press('Space');
    await expect(a.page.locator('[data-txt-filling]')).toHaveAttribute('data-audition-phase', 'playing');
    await expect(a.page.locator('[data-txt-filling]')).toHaveAttribute('data-audition-phase', 'finished');
    await selectText(a.page, cueId === 'new-existing' ? '乙' : '甲'); await a.page.keyboard.press('g');
    if (cueId === 'new-existing') await expect(a.page.getByRole('alert')).toContainText('已有文字');
    else await expect(a.page.getByRole('alert')).toHaveCount(0); // Same allocation only navigates.
    await expect(a.page.locator('.txt-filled')).toHaveCount(1);
  }
  await expect(a.page.locator('[data-cue-id="new-existing"] .cue-text')).toHaveText('已有译文');
  await expect(a.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('甲');
  assert(await a.page.evaluate(() => window.__audio.starts) > audio.starts);
  const beforeTyping = await a.page.evaluate(() => window.__audio.starts);
  await selectText(a.page, '乙'); await a.page.keyboard.press('Tab');
  const audioInput = a.page.getByLabel('编辑未填译文', { exact: true });
  await audioInput.press('End'); await audioInput.press('Space'); await audioInput.press('g');
  assert.equal(await a.page.evaluate(() => window.__audio.starts), beforeTyping);
  await expect(a.page.locator('.txt-filled')).toHaveCount(1);
  await audioInput.press('Tab');

  await button(a.page, '退出填轴模式').click();
  await expect(a.page.getByRole('textbox', { name: '入点', exact: true })).toHaveValue('0:');
  await expect.poll(async () => (await readDrafts(a.page)).some(d => d.txtFilling?.targetIndex === 1)).toBe(true);
  const otherTab = await a.context.newPage(); await otherTab.goto(origin + '/workspace/local');
  await expect(rows(otherTab)).toHaveCount(4);
  await expect(button(otherTab, '恢复草稿')).toHaveCount(0); // Live tab retains exclusive ownership.
  await rowButton(otherTab, 'new-early').click(); await button(otherTab, '填轴模式').click();
  await upload(otherTab, 'another tab source');
  await expect.poll(async () => (await readDrafts(otherTab)).length).toBe(2);
  assert.equal(new Set((await readDrafts(otherTab)).map(d => d.tabId)).size, 2);
  await otherTab.close();
  const reopened = await a.context.newPage(); await reopened.goto(origin + '/workspace/local');
  await expect(button(reopened, '恢复草稿')).toHaveCount(1); await button(reopened, '恢复草稿').click();
  await button(reopened, '填轴模式').click(); await expect(area(reopened)).toHaveText('another tab source');
  await reopened.close(); assert.deepEqual(a.errors, []); await a.context.close();

  // A local persistence error stays visible and never pretends the TXT was saved remotely.
  console.log('TXT filling: storage');
  const failure = await fixture(); await enter(failure, '未写入本机的工作稿');
  await failure.page.evaluate(() => { window.__failDraftWrites = true; });
  await expect(failure.page.getByText('本地草稿未能保存或读取。可以继续编辑或导出 ASS。', { exact: true })).toBeVisible();
  await expect(area(failure.page)).toHaveText('未写入本机的工作稿');
  assert.equal(failure.saves.length, 0);
  await failure.page.evaluate(() => { window.__failDraftWrites = false; });
  await button(failure.page, '重试本机保存').click();
  await expect.poll(async () => (await readDrafts(failure.page)).some(d => d.txtFilling?.originalText === '未写入本机的工作稿')).toBe(true);
  await expect(button(failure.page, '重试本机保存')).toHaveCount(0);
  assert.deepEqual(failure.errors, []); await failure.context.close();

  // Project revision saves retain TXT locally; permission observation cancels a held fill.
  console.log('TXT filling: project');
  const p = await fixture(); await p.page.goto(origin + '/organizations/1/projects/7/workspace');
  await expect(rows(p.page)).toHaveCount(4); await rowButton(p.page, 'new-early').click();
  await rowButton(p.page, 'new-tied').click({ modifiers: [modifier] });
  await expect(button(p.page, '填轴模式')).toBeDisabled();
  await p.page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await expect(button(p.page, '填轴模式')).toBeEnabled();
  await button(p.page, '填轴模式').click(); await upload(p.page, '项目甲，项目乙');
  await selectText(p.page, '项目甲'); await p.page.keyboard.press('g'); await expect(p.page.locator('.txt-filled')).toHaveCount(1);
  assert.equal(p.saves.length, 0);
  await button(p.page, '保存项目').click(); await expect.poll(() => p.saves.length).toBe(1);
  assert.equal(Object.hasOwn(p.saves[0], 'txtFilling'), false);
  await expect.poll(async () => (await readDrafts(p.page)).some(d => d.baseRevision === 2 && d.txtFilling?.targetIndex === 1)).toBe(true);
  await rowButton(p.page, 'new-tied').click();
  await expect(p.page.locator('.txt-filling-hint')).toContainText('替换第 2 条');
  await selectText(p.page, '项目乙'); const held = p.holdNext(); await p.page.keyboard.press('g'); const release = await held;
  p.state.project.effective_permissions = { edit_subtitles: false };
  await p.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(p.page.getByText('当前成员无字幕编辑权限。本地稿件已保留，仍可浏览与导出。', { exact: true })).toBeVisible();
  await release(); await expect(p.page.locator('.txt-filled')).toHaveText('项目甲');
  await expect(p.page.locator('[data-cue-id="new-tied"] .cue-text')).toHaveText('项目甲');
  await expect(p.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('（empty）');
  assert.equal(await p.page.evaluate(() => getSelection().toString()), '项目乙');
  assert.equal(p.saves.length, 1);
  p.state.project.effective_permissions = { edit_subtitles: true };
  await p.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(button(p.page, '保存项目')).toBeVisible();
  await selectText(p.page, '项目乙'); const hidden = p.holdNext(); await p.page.keyboard.press('g'); const releaseHidden = await hidden;
  await p.page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await releaseHidden(); await expect(p.page.locator('.txt-filled')).toHaveText('项目甲');
  await expect(p.page.locator('[data-cue-id="new-tied"] .cue-text')).toHaveText('项目甲');
  await expect(p.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('（empty）');
  assert.equal(await p.page.evaluate(() => getSelection().toString()), '项目乙');
  await p.page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  for (const interruption of ['hidden', 'revoked', 'exit']) {
    const pending = p.holdNext();
    await button(p.page, '撤回填入').click();
    const reply = await pending;
    await expect(button(p.page, '撤回填入')).toBeDisabled();
    await rowButton(p.page, 'new-early').click();
    await expect(p.page.locator('.txt-filling-target')).toContainText('替换第 2 条');
    if (interruption === 'hidden') {
      await p.page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    } else if (interruption === 'revoked') {
      p.state.project.effective_permissions = { edit_subtitles: false };
      await p.page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(p.page.getByText('当前成员无字幕编辑权限。本地稿件已保留，仍可浏览与导出。', { exact: true })).toBeVisible();
    } else await button(p.page, '退出填轴模式').click();
    await reply();
    await expect(p.page.locator('[data-cue-id="new-tied"] .cue-text')).toHaveText('项目甲');
    if (interruption === 'hidden') {
      await p.page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    } else if (interruption === 'revoked') {
      p.state.project.effective_permissions = { edit_subtitles: true };
      await p.page.evaluate(() => window.dispatchEvent(new Event('focus')));
    } else await button(p.page, '填轴模式').click();
    await expect(button(p.page, '撤回填入')).toBeEnabled();
    await expect(p.page.locator('.txt-filled')).toHaveText('项目甲');
  }
  assert.equal(p.saves.length, 1);
  assert.deepEqual(p.errors, []); await p.context.close();

  // A cancelled fill leaves both source and cue empty; codec rejection is also atomic.
  console.log('TXT filling: cancel');
  const c = await fixture(); await enter(c, '{invalid}，正确译文');
  await selectText(c.page, '{invalid}'); await c.page.keyboard.press('g');
  await expect(c.page.getByRole('alert')).toBeVisible(); await expect(c.page.locator('.txt-filled')).toHaveCount(0);
  await selectText(c.page, '正确译文'); const cancelled = c.holdNext(); await c.page.keyboard.press('g'); const releaseCancelled = await cancelled;
  await button(c.page, '退出填轴模式').click(); await releaseCancelled();
  await button(c.page, '填轴模式').click(); await expect(c.page.locator('.txt-filled')).toHaveCount(0);
  await selectText(c.page, '正确译文'); await c.page.keyboard.press('g');
  await expect(c.page.locator('.txt-filled')).toHaveCount(1);
  await rowButton(c.page, 'new-early').click();
  await expect.poll(async () => (await readDrafts(c.page))[0]?.txtFilling?.targetIndex).toBe(1);
  const unmount = c.holdNext(); await button(c.page, '撤回填入').click(); const replyToOldPage = await unmount;
  await c.page.reload(); await replyToOldPage(); await button(c.page, '恢复草稿').click();
  await rowButton(c.page, 'new-early').click(); await button(c.page, '填轴模式').click();
  await expect(c.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('正确译文');
  await expect(c.page.locator('.txt-filled')).toHaveText('正确译文');
  assert.deepEqual(c.errors, []); await c.context.close();

  // Reading/scroll state is retained separately from missed body and assignment progress.
  console.log('TXT filling: reading');
  const long = await fixture(), longText = Array.from({ length: 100 }, (_, i) => `第${i}段正文，继续`).join('\n');
  await enter(long, longText); await selectText(long.page, '第70段正文');
  await long.page.evaluate(() => { const s = getSelection(); s.setBaseAndExtent(s.focusNode, s.focusOffset, s.anchorNode, s.anchorOffset); });
  await long.page.keyboard.press('g');
  await expect(long.page.locator('.txt-filled')).toHaveCount(1);
  await expect.poll(() => area(long.page).evaluate(el => el.scrollTop)).toBeGreaterThan(100);
  const filledTop = await area(long.page).evaluate(el => el.scrollTop);
  await history(long.page); await expect(long.page.locator('.txt-filled')).toHaveCount(0);
  await history(long.page, true); await expect(long.page.locator('.txt-filled')).toHaveCount(1);
  await expect.poll(() => area(long.page).evaluate(el => el.scrollTop)).toBe(filledTop);
  const top = await area(long.page).evaluate(el => { el.scrollTop = 500; return el.scrollTop; });
  await selectText(long.page, '第30段正文');
  await long.page.keyboard.press('Tab');
  const longInput = long.page.getByLabel('编辑未填译文', { exact: true });
  await expect(longInput).toBeFocused();
  assert(Math.abs(await area(long.page).evaluate(el => el.scrollTop) - top) < 2);
  await longInput.press('Tab'); await expect(area(long.page)).toBeFocused();
  assert.equal(await long.page.evaluate(() => getSelection().toString()), '第30段正文');
  assert(Math.abs(await area(long.page).evaluate(el => el.scrollTop) - top) < 2);
  // Editing the fragment containing the reading marker must not resume automatic scrolling on exit.
  await selectText(long.page, '第71段正文'); await long.page.keyboard.press('Tab');
  await longInput.press('End'); await longInput.press('x');
  const editedTop = await area(long.page).evaluate(el => { el.scrollTop = 100; return el.scrollTop; });
  await longInput.press('Tab'); await expect(area(long.page)).toBeFocused();
  assert(Math.abs(await area(long.page).evaluate(el => el.scrollTop) - editedTop) < 2);
  await area(long.page).evaluate((el, top) => { el.scrollTop = top; }, top);
  await expect.poll(async () => (await readDrafts(long.page)).some(d => Math.abs(d.txtFilling?.viewportTop - top) < 2)).toBe(true);
  await button(long.page, '退出填轴模式').click(); await button(long.page, '填轴模式').click();
  assert(Math.abs(await area(long.page).evaluate(el => el.scrollTop) - top) < 2);
  await expect(long.page.locator('.txt-filling')).toContainText('仍有未填正文');
  await rowButton(long.page, 'new-early').click();
  const oldTop = await area(long.page).evaluate(el => el.scrollTop);
  await button(long.page, '撤回填入').hover();
  assert.equal(await area(long.page).evaluate(el => el.scrollTop), oldTop);
  await button(long.page, '撤回填入').click();
  await expect(area(long.page)).toBeFocused();
  assert.equal(await long.page.evaluate(() => getSelection().toString()), '第70段正文');
  const releaseTop = await area(long.page).evaluate(el => el.scrollTop);
  assert(releaseTop > oldTop + 100);
  await history(long.page);
  await expect.poll(() => area(long.page).evaluate(el => el.scrollTop)).toBe(oldTop);
  await history(long.page, true);
  await expect.poll(() => area(long.page).evaluate(el => el.scrollTop)).toBe(releaseTop);
  assert.deepEqual(long.errors, []); await long.context.close();

  console.log(JSON.stringify({ artifacts, checks: ['workspace Tab without source focus or native selection', 'last clicked unfilled text persists across table focus', 'G and undo/redo resolve a valid unfilled edit target', 'native input/select/contenteditable/dialog/IME and Shift+Tab guards', 'all-filled Tab feedback', 'withdraw middle allocation and reassign', 'source-only unlink for modified, empty and deleted cues', 'fresh withdrawal after reload', 'failed withdrawal preserves redo', 'late withdrawal after hiding, revocation and exit', 'release scroll restored by history', 'three real mouse selections', 'punctuation and complete source retained', 'cue count/timing/metadata invariant', 'atomic undo/redo', 'normal edits flag source links', 'IndexedDB refresh recovery', 'protected segment rewrites and emoji', 'IME, input and repeat isolation', 'cross-line fill and replacement with recovery; reused selection rejection', 'wide/narrow layout', 'real audio after hiding timeline and raw timing retained', 'Space auditions nonempty and assigned cues; trusted replacement is atomic', 'no auto-play on advance', 'account and live-tab isolation', 'visible local storage failure', 'explicit project save retains local TXT', 'revoked/hidden/cancelled late responses', 'codec rejection is atomic', 'reading viewport separate from missed body', 'legacy 0/1 draft starts at newly selected row', 'manual forward/backward table targets retain TXT', 'unproven/modified targets are never overwritten', 'own overlap/shrink/expand/disjoint replacement', 'no-op navigation keeps history', 'replacement restore/undo/redo/invalidation', 'replacement validation/permission/lifecycle rejection', 'target navigation survives undo/redo and refresh'] }));
} finally { await browser.close(); console.log('TXT filling: browser closed'); }
