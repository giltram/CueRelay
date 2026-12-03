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
 const p=await fixture();
 await p.page.goto(origin+'/organizations/1/projects/7/workspace');
 await expect(rows(p.page)).toHaveCount(4);
 await rowButton(p.page,'new-early').click();
 await p.page.getByLabel('导入本地视频',{exact:true}).setInputFiles(videoFile);
 await expect(button(p.page,'填轴模式')).toBeEnabled();
 await button(p.page,'填轴模式').click(); await upload(p.page,'审查甲，审查乙');
 await selectText(p.page,'审查甲'); await p.page.keyboard.press('g');
 await expect(p.page.locator('.txt-filled')).toHaveCount(1);
 await button(p.page,'保存项目').click(); await expect.poll(()=>p.saves.length).toBe(1);
 await expect.poll(async()=> (await readDrafts(p.page)).some(d=>d.baseRevision===2&&d.txtFilling?.targetIndex===1)).toBe(true);
 await rowButton(p.page,'new-early').click();
 await expect(button(p.page,'撤回填入')).toBeVisible();
 const before=structuredClone(p.state.project.document);
 p.state.project.document=JSON.parse(JSON.stringify(before,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v));
 assert.deepEqual(p.state.project.document,before);
 await p.page.reload(); await button(p.page,'恢复草稿').click();
 await p.page.getByLabel('导入本地视频',{exact:true}).setInputFiles(videoFile);
 await rowButton(p.page,'new-early').click(); await button(p.page,'填轴模式').click();
 await expect(button(p.page,'解除关联')).toBeVisible(); await expect(button(p.page,'撤回填入')).toHaveCount(0);
 await expect(p.page.locator('.txt-changed')).toHaveCount(1);
 await expect(p.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('审查甲');
 console.log('REPRODUCED: semantically equal server JSON invalidates the saved TXT proof on recovery; only unlink remains.');
 console.log('ARTIFACTS',artifacts);
 await p.page.screenshot({path:join(artifacts,'key-order-recovery.png')});
 assert.deepEqual(p.errors,[]); await p.context.close();
} finally { await browser.close(); }
