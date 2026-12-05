// Real history hook + IndexedDB + immediate JSON export; generated media and isolated HTTP identity.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { performanceDocument } from './performance-fixtures.mjs';
import { referenceMedia } from './reference-scroll-fixtures.mjs';
const media = referenceMedia(mkdtempSync(join(tmpdir(), 'cuerelay-batch-diagnostics-')));
const doc = performanceDocument(5000);
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true, args: ['--disable-audio-output'] });
const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
let validation = 'real', held, user = 1;
const errors = [];
await context.route('**/api/**', async route => {
  const path = new URL(route.request().url()).pathname;
  if (path === '/api/ass/export') {
    if (validation === 'reject') return route.fulfill({ status: 422, json: { error: { code: 'invalid_ass', message: 'fixture' } } });
    if (validation === 'hold') { held = route; return; }
    return route.continue();
  }
  if (path.endsWith('/document')) return route.fulfill({ status: 503, json: {} });
  const glossary = { association_version: 1, table: null, uses_organization_default: true, archived: false, entries: [], total: 0, page: 1, has_more: false, empty: true };
  const fixtures = {
    '/api/auth/session': { user: { id: user, username: 'batch-fixture', is_dev: false } },
    '/api/organizations': { organizations: [{ id: 1, name: 'fixture', role: 'organizer', can_manage: true }] },
    '/api/me/settings': { handbook_seen: true, shortcut_overrides: {}, audio_display_mode: 'spectrum' },
    '/api/organizations/1/projects/7': { project: { id: 7, organization_id: 1, name: 'fixture', description: '', status: 'active', revision: 1, media: media.media, document: doc } },
    '/api/organizations/1/projects/7/glossary': glossary, '/api/organizations/1/glossary': glossary,
  };
  if (fixtures[path]) return route.fulfill({ json: fixtures[path] });
  throw Error(`unexpected ${path}`);
});
const page = await context.newPage(); page.on('pageerror', e => errors.push(String(e))); page.setDefaultTimeout(20000);
const origin = process.env.DIAGNOSTICS_URL || 'http://127.0.0.1:5194';
const main = page.locator('main.editor-workbench'), text = page.getByLabel('字幕中文文本');
const collect = () => page.evaluate(async () => (await import('/src/diagnostics/export.ts')).diagnosticReport());
const batches = report => report.events.filter(e => e.module === 'editor' && e.data.batch);
async function travel(key) { await main.focus(); await page.keyboard.press(key); }
async function shift(scope = 'all', offset = '+10') {
  await page.getByRole('button', { name: '时间平移', exact: true }).click();
  await page.getByLabel('时间偏移（毫秒）', { exact: true }).fill(offset);
  await page.getByLabel('平移范围', { exact: true }).selectOption(scope === 'selection' ? 'selected' : scope);
  await page.locator('dialog button[type=submit]').click(); await page.locator('dialog').waitFor({ state: 'detached' });
}
async function exportNow() {
  const pending = page.waitForEvent('download');
  await page.evaluate(async () => (await import('/src/diagnostics/export.ts')).downloadDiagnostics());
  const download = await pending; return JSON.parse(readFileSync(await download.path(), 'utf8'));
}
try {
  console.log('opening workspace');
  await page.goto(`${origin}/organizations/1/projects/7/workspace`);
  await page.locator('.video-stage input[type=file]').setInputFiles(media.file);
  await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.state === 'ready');
  await page.getByRole('button', { name: '选择第 1 行', exact: true }).click();
  await text.fill('普通修改 性能测量 性能测量'); await main.focus();
  const saveResponse = page.waitForResponse(r => r.url().endsWith('/document'));
  await page.getByRole('button', { name: '保存项目', exact: true }).click(); await saveResponse;
  const before = await collect();
  assert(before.events.some(e => e.module === 'editor' && e.data.after?.text === '普通修改 性能测量 性能测量'));
  assert(before.events.some(e => e.outcome === 'error' && e.data.status === 503));
  console.log('checking shift + immediate export');
  await shift(); await travel('Control+z');
  let report = await exportNow();
  assert.deepEqual(batches(report).map(e => [e.action, e.data.batch.direction]), [['batch_edit', 'apply'], ['undo', 'undo']]);
  const original = batches(report)[0];
  assert.equal(batches(report)[1].data.operationId, original.data.operationId);
  assert.equal(original.data.batch.affectedCueCount, 5000); assert.equal(original.data.batch.samples.length, 8);
  for (const e of before.events) assert(report.events.some(after => after.id === e.id));
  assert(report.events.filter(e => e.module === 'editor').length < 10);
  await travel('Control+Shift+z');
  // Interleaved ordinary edit is its own step, then a second independent batch.
  await text.fill('第二次普通修改 性能测量 性能测量'); await main.focus();
  await shift('selection', '+20');
  await travel('Control+z'); await travel('Control+z'); await travel('Control+z');
  await travel('Control+Shift+z'); await travel('Control+Shift+z'); await travel('Control+Shift+z');
  report = await exportNow();
  const related = batches(report), other = related.find(e => e.data.operationId !== original.data.operationId);
  assert(other); assert.equal(other.data.batch.affectedCueCount, 1);
  assert.deepEqual(related.slice(-4).map(e => [e.data.operationId, e.data.batch.direction]), [
    [other.data.operationId, 'undo'], [original.data.operationId, 'undo'], [original.data.operationId, 'redo'], [other.data.operationId, 'redo'],
  ]);
  // A new ordinary edit invalidates the actual redo branch.
  await travel('Control+z'); await text.fill('新分支 性能测量 性能测量'); await main.focus();
  const countBeforeRedo = batches(await collect()).length; await travel('Control+Shift+z');
  assert.equal(batches(await collect()).length, countBeforeRedo);
  console.log('checking replacement');
  await page.getByRole('button', { name: '查找字幕', exact: true }).click();
  await page.getByLabel('查找字幕文本', { exact: true }).fill('性能测量');
  await page.locator('.cue-search-actions button[aria-expanded]').click(); await page.getByLabel('替换文本', { exact: true }).fill('性能测量');
  const replace = page.locator('.cue-search-row:nth-child(2) .cue-search-actions button:last-child');
  const countBeforeNoop = batches(await collect()).length;
  await replace.click(); await page.waitForFunction(() => document.querySelector('.cue-replace-feedback')?.textContent.includes('正文没有变化'));
  assert.equal(batches(await collect()).length, countBeforeNoop);
  await page.getByLabel('替换文本', { exact: true }).fill('替换后');
  await replace.click(); await page.waitForFunction(() => document.querySelector('.cue-replace-feedback')?.textContent.includes('已替换'));
  report = await exportNow(); const replacement = batches(report).at(-1);
  assert.equal(replacement.data.batch.kind, 'replace_all'); assert.equal(replacement.data.batch.affectedCueCount, 5000); assert.equal(replacement.data.batch.replacementCount, 5001);
  await page.getByRole('button', { name: '查找字幕', exact: true }).click(); await travel('Control+z');
  assert.equal(batches(await collect()).at(-1).data.operationId, replacement.data.operationId);
  await page.getByRole('button', { name: '查找字幕', exact: true }).click();
  await page.locator('.cue-search-actions button[aria-expanded]').click();
  console.log('checking contextual credential export and persisted batch whitelist');
  await page.getByRole('button', { name: '查找字幕', exact: true }).click();
  await text.fill('token=REVIEW_BROWSER_OLD'); await main.focus();
  await page.getByRole('button', { name: '查找字幕', exact: true }).click();
  await page.getByLabel('查找字幕文本', { exact: true }).fill('REVIEW_BROWSER_OLD');
  await page.locator('.cue-search-actions button[aria-expanded]').click();
  await page.getByLabel('替换文本', { exact: true }).fill('REVIEW_BROWSER_NEW');
  await replace.click(); await page.waitForFunction(() => document.querySelector('.cue-replace-feedback')?.textContent.includes('已替换'));
  const secretBatch = batches(await exportNow()).at(-1);
  assert.equal(secretBatch.data.batch.query, '[redacted]'); assert.equal(secretBatch.data.batch.replacement, '[redacted]');
  await page.getByRole('button', { name: '查找字幕', exact: true }).click();
  await travel('Control+z'); await travel('Control+Shift+z');
  report = await exportNow();
  assert(!JSON.stringify(report).match(/REVIEW_BROWSER_(?:OLD|NEW)/));
  assert.deepEqual(batches(report).filter(e => e.data.operationId === secretBatch.data.operationId).map(e => e.data.batch.direction), ['apply', 'undo', 'redo']);
  await page.evaluate(async () => {
    const { diagnostics } = await import('/src/diagnostics/index.ts');
    const body = { text: 'a'.repeat(4096), start_ms: 0, end_ms: 1, style_id: 's' };
    diagnostics.record('editor', 'batch_edit', 'changed', { operationId: 'public-whitelist', before: body, after: body, batch: {
      kind: 'replace_all', direction: 'apply', affectedCueCount: 5000, replacementCount: 5000, query: '\u0001'.repeat(256), replacement: '\u0002'.repeat(256),
      sampledCueCount: 8, omittedCueCount: 4992, samples: Array.from({ length: 8 }, (_, i) => ({ cueId: `${i}`, beforeText: '\u0001'.repeat(512), afterText: '\u0002'.repeat(512) })),
    } }); await diagnostics.flush();
  });
  const persisted = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('cuerelay-diagnostics-v1'); request.onsuccess = () => resolve(request.result); request.onerror = reject; });
    const rows = await new Promise((resolve, reject) => { const request = db.transaction('events').objectStore('events').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = reject; });
    db.close(); return rows.filter(r => r.event.data.operationId === 'public-whitelist');
  });
  assert.equal(persisted.length, 1);
  assert.equal(persisted[0].bytes, Buffer.byteLength(JSON.stringify(persisted[0].event)));
  assert(persisted[0].bytes <= 8192); assert.deepEqual(Object.keys(persisted[0].event.data).sort(), ['batch', 'operationId']);
  assert(Buffer.byteLength(JSON.stringify((await collect()).events.find(e => e.data.operationId === 'public-whitelist'))) <= 8192);
  // Old oversized rows must also be normalized on the persistence read boundary.
  await page.evaluate(async () => {
    const db = await new Promise(resolve => { const request = indexedDB.open('cuerelay-diagnostics-v1'); request.onsuccess = () => resolve(request.result); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('events', 'readwrite'), store = tx.objectStore('events'), request = store.getAll();
      request.onsuccess = () => {
        const row = request.result.find(r => r.event.data.operationId === 'public-whitelist');
        row.event.data.before = row.event.data.after = { text: 'b'.repeat(4096), start_ms: 0, end_ms: 1, style_id: 's' };
        row.bytes = new TextEncoder().encode(JSON.stringify(row.event)).byteLength; store.put(row);
      }; tx.oncomplete = resolve; tx.onerror = reject;
    }); db.close();
    const { DiagnosticRecorder } = await import('/src/diagnostics/recorder.ts');
    const { IndexedDiagnosticStorage } = await import('/src/diagnostics/storage.ts');
    const refreshed = new DiagnosticRecorder(new IndexedDiagnosticStorage()); await refreshed.identify(1);
    refreshed.setContext({ page: 'workspace', organizationId: 1, projectId: 7 });
    const event = (await refreshed.collect()).events.find(e => e.data.operationId === 'public-whitelist');
    if (!event || Object.keys(event.data).sort().join(',') !== 'batch,operationId' || new TextEncoder().encode(JSON.stringify(event)).byteLength > 8192) throw Error('legacy batch read boundary');
  });
  // Restore the original rejection/cancellation scenario against the remaining rows.
  await page.getByRole('button', { name: '查找字幕', exact: true }).click();
  await page.getByLabel('查找字幕文本', { exact: true }).fill('性能测量');
  await page.locator('.cue-search-actions button[aria-expanded]').click();
  await page.getByLabel('替换文本', { exact: true }).fill('替换后');
  const countBeforeFailure = batches(await collect()).length;
  console.log('checking rejection, cancellation and fences');
  validation = 'reject'; await replace.click(); await page.locator('.cue-replace-feedback').waitFor();
  assert.equal(batches(await collect()).length, countBeforeFailure);
  // Delayed validation is cancelled by closing search, and cannot produce a success event.
  validation = 'hold'; held = undefined; await replace.click();
  await page.waitForTimeout(100); assert(held);
  await page.getByRole('button', { name: '查找字幕', exact: true }).click();
  await held.fulfill({ status: 200, json: { content: '' } }).catch(() => {}); validation = 'real';
  assert.equal(batches(await collect()).length, countBeforeFailure);
  // Existing write-failure isolation also applies to batch records and immediate export.
  await page.evaluate(() => { window.originalTransaction = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function(names, mode, ...rest) { if (mode === 'readwrite') throw new DOMException('quota', 'QuotaExceededError'); return window.originalTransaction.call(this, names, mode, ...rest); }; });
  await shift('selection'); report = await exportNow(); assert.equal(report.metadata.coverage.storage, 'memory_fallback');
  assert.equal(batches(report).at(-1).data.batch.affectedCueCount, 1);
  await page.evaluate(() => { IDBDatabase.prototype.transaction = window.originalTransaction; });
  // A different account in another tab fences old batch payloads and status.
  user = 2; const second = await context.newPage(); await second.goto(`${origin}/organizations/1/projects/7/workspace`); await second.getByLabel('字幕中文文本').waitFor();
  report = await collect(); assert.equal(batches(report).length, 0); assert.equal(report.environment.workspace, null);
  assert.deepEqual(errors, []); console.log('batch diagnostics browser checks passed');
} catch (error) { console.error(error); process.exitCode = 1; } finally { await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 3000).unref())]); process.exit(process.exitCode || 0); }
