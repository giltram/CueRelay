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
import { checkLayout, screenshotLayout, screenshotStyles } from './layout-checks.mjs';

const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-txt-translations-'));
const videoFile = join(artifacts, 'video.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=160x90:r=10:d=8',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', videoFile]);
const bytes = readFileSync(videoFile);
const origin = process.env.TXT_TRANSLATIONS_URL || 'http://127.0.0.1:5297';
const browser = await chromium.launch({ headless: true });
const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const rows = page => page.locator('tr[data-cue-id]');
const rowButton = (page, id) => page.locator(`tr[data-cue-id="${id}"] .row-number`);
const picker = page => page.getByLabel('导入 TXT 译文', { exact: true });
const upload = (page, text, name = 'translations.txt') => picker(page).setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
const dialog = page => page.getByRole('dialog', { name: '导入 TXT 译文', exact: true });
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
    const gate = Promise.withResolvers(); hold = gate.resolve; return gate.promise;
  };
  return { context, page, document, state, errors, conversions, saves, holdNext };
}

try {
  const f = await fixture(), { page } = f;
  await page.goto(origin + '/workspace/local');
  await expect(rows(page)).toHaveCount(4);
  await rowButton(page, 'new-early').click();
  await rowButton(page, 'new-late').click({ modifiers: [modifier] });
  const start = page.getByRole('textbox', { name: '入点', exact: true });
  await start.fill('0:');
  await upload(page, '\ufeff  甲 😀  \r\n  \r\n乙\n');
  await expect(dialog(page).getByRole('status')).toHaveText('译文 2 行 · 选中 2 行 · 跳过空白 1 行');
  await expect(dialog(page).locator('textarea')).toHaveValue('1:   甲 😀  \n3: 乙');
  await button(page, '填入译文').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('甲 😀');
  await expect(page.getByLabel('字幕中文文本', { exact: true })).toHaveValue('乙');
  await expect(start).toHaveValue('0:');
  const selectedIds = () => page.locator('tr[data-cue-id][aria-selected="true"]').evaluateAll(elements => elements.map(element => element.dataset.cueId));
  assert.deepEqual(await selectedIds(), ['new-early', 'new-late']);
  const expected = { ...f.document, cues: f.document.cues.map(cue => ({ ...cue, text: cue.id === 'new-late' ? '乙' : cue.id === 'new-early' ? '  甲 😀  ' : cue.text })) };
  assert.deepEqual(f.conversions.at(-1), expected);
  await expect.poll(async () => (await readDrafts(page)).some(draft => JSON.stringify(draft.document) === JSON.stringify(expected) && draft.timing?.startText === '0:')).toBe(true);
  await history(page);
  await expect(page.getByLabel('字幕中文文本', { exact: true })).toHaveValue('');
  await expect(start).toHaveValue('0:');
  assert.deepEqual(await selectedIds(), ['new-early', 'new-late']);
  await history(page, true);
  await expect(page.getByLabel('字幕中文文本', { exact: true })).toHaveValue('乙');
  assert.deepEqual(await selectedIds(), ['new-early', 'new-late']);
  await history(page);

  // Mismatch and blank files never submit, change history or discard preview lines.
  for (const source of ['one', 'one\ntwo\nthree', '\n  \n']) {
    const before = f.conversions.length;
    await upload(page, source);
    await expect(dialog(page).getByRole('alert')).toBeVisible();
    await expect(button(page, '填入译文')).toBeDisabled();
    assert.equal(f.conversions.length, before);
    await button(page, '取消').click();
  }
  await history(page, true); // Rejected imports retain the redo branch.
  await expect(page.getByLabel('字幕中文文本', { exact: true })).toHaveValue('乙');
  await history(page);
  await rowButton(page, 'new-existing').click();
  await upload(page, 'replacement');
  await expect(dialog(page).getByRole('alert')).toContainText('已有文字');
  await expect(button(page, '填入译文')).toBeDisabled();
  await button(page, '取消').click();
  await expect(page.getByLabel('字幕中文文本', { exact: true })).toHaveValue('已有译文');

  // Real codec rejection is atomic and retains full source for inspection/retry.
  await rowButton(page, 'new-early').click();
  await upload(page, '{invalid}');
  await button(page, '填入译文').click();
  await expect(dialog(page).getByRole('alert')).toBeVisible();
  await expect(dialog(page).locator('textarea')).toHaveValue('1: {invalid}');
  await expect(button(page, '填入译文')).toBeEnabled();
  await button(page, '取消').click();
  await expect(page.getByLabel('字幕中文文本', { exact: true })).toHaveValue('');

  await picker(page).setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from([0xff, 0xfe]) });
  await expect(dialog(page).getByRole('alert')).toContainText('UTF-8');
  await button(page, '取消').click();
  await picker(page).setInputFiles({ name: 'large.txt', mimeType: 'text/plain', buffer: Buffer.alloc(1024 * 1024 + 1) });
  await expect(dialog(page).getByRole('alert')).toContainText('1MiB');
  await button(page, '取消').click();
  await upload(page, Array(5001).fill('too many').join('\n'));
  await expect(dialog(page).getByRole('alert')).toContainText('1–5000');
  await expect(button(page, '填入译文')).toBeDisabled();
  await button(page, '取消').click();

  // Cancel a held validation; a late response cannot modify the original empty row.
  await upload(page, 'cancelled');
  const held = f.holdNext();
  await button(page, '填入译文').click();
  const release = await held;
  await button(page, '取消').click();
  await release();
  await expect(picker(page)).toBeEnabled();
  await expect(page.getByLabel('字幕中文文本', { exact: true })).toHaveValue('');
  assert.deepEqual(f.errors, []);
  await f.context.close();

  const p = await fixture();
  await p.page.goto(origin + '/organizations/1/projects/7/workspace');
  await expect(rows(p.page)).toHaveCount(4);
  await rowButton(p.page, 'new-early').click();
  await expect(picker(p.page)).toBeDisabled();
  await p.page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await expect(picker(p.page)).toBeEnabled();
  await upload(p.page, '项目译文');
  await button(p.page, '填入译文').click();
  await expect(dialog(p.page)).toHaveCount(0);
  assert.equal(p.saves.length, 0);
  await button(p.page, '保存项目').click();
  await expect.poll(() => p.saves.length).toBe(1);
  assert.equal(p.saves[0].cues.find(cue => cue.id === 'new-early').text, '项目译文');
  await history(p.page);
  await expect(p.page.getByLabel('字幕中文文本', { exact: true })).toHaveValue('');
  // Permission observation aborts an in-flight import without adopting its result.
  await upload(p.page, '撤权后不能填入');
  const pending = p.holdNext();
  await button(p.page, '填入译文').click();
  const releaseRevoked = await pending;
  p.state.project.effective_permissions = { edit_subtitles: false };
  await p.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(dialog(p.page)).toHaveCount(0);
  await releaseRevoked();
  await expect(picker(p.page)).toBeDisabled();
  await expect(p.page.getByLabel('字幕中文文本', { exact: true })).toHaveValue('');
  assert.equal(p.saves.length, 1);
  assert.deepEqual(p.errors, []);
  await p.context.close();

  // Review new dialog controls in both product languages and expanded pseudo text.
  for (const language of ['zh-CN', 'en', 'en-XA']) {
    const l = await fixture();
    l.state.preferences[1] = language === 'en-XA' ? 'en' : language;
    await l.page.goto(origin + '/workspace/local');
    if (language === 'en-XA') {
      // Pseudo preference is transient; same-tab navigation preserves the App instance.
      const settings = l.page.getByRole('link', { name: 'Settings', exact: true });
      await settings.evaluate(el => { el.target = '_self'; });
      await settings.click();
      await l.page.locator('.settings-content .language-control select').selectOption('en-XA');
      await l.page.goBack();
    }
    await expect(l.page.locator('html')).toHaveAttribute('lang', language);
    await expect(rows(l.page)).toHaveCount(4);
    await rowButton(l.page, 'new-early').click();
    await l.page.locator('input[accept=".txt"]').setInputFiles({ name: 'translations.txt', mimeType: 'text/plain', buffer: Buffer.from('译文 Preview') });
    await expect(l.page.locator('dialog textarea')).toHaveValue('1: 译文 Preview');
    await l.page.addStyleTag({ content: screenshotStyles });
    for (const width of [1440, 800]) {
      await l.page.setViewportSize({ width, height: 680 });
      await checkLayout(l.page, { name: `TXT ${language} ${width}`, surfaces: ['dialog'], controls: [l.page.locator('dialog .controls button').first(), l.page.locator('dialog .controls button').last()] });
      await screenshotLayout(l.page, join(artifacts, `${language}-${width}.png`));
    }
    assert.deepEqual(l.errors, []);
    await l.context.close();
  }
  console.log(JSON.stringify({ artifacts, checks: ['chronological exact mapping and metadata', 'raw timing and selection retained', 'one-step undo/redo and IndexedDB draft', 'mismatch/blank/nonempty rejection', 'UTF-8 and size limits', 'real ASS validation rejection', 'cancelled and revoked late results', 'media gate and explicit project save', 'Chinese/English/pseudo dialog layout'] }));
} finally { await browser.close(); }
