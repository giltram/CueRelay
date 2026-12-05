// Real workspace controls, ASS serializer HTTP, downloaded JSON and IndexedDB.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { performanceDocument } from './performance-fixtures.mjs';
import { referenceMedia } from './reference-scroll-fixtures.mjs';
import { serveLegacyDiagnostics } from './batch-diagnostics-legacy.mjs';
const origin = process.env.DIAGNOSTICS_URL || 'http://127.0.0.1:58304';
const jwtPrefix = `OLD ${'🙂'.repeat(240)}xxxxx `;
const jwt = 'eyJFAKE_HEADER.SYNTHETIC_PAYLOAD.signature';
const scenarios = [
  ...[jwt, jwt.replace('SYNTHETIC_', 'SYN{\\i1}THETIC_')].map((token, index) => ({
    name: index ? 'ASS-jwt-at-sample-boundary' : 'jwt-at-sample-boundary', source: jwtPrefix + token,
    query: 'OLD', replacement: 'NEW', expected: jwtPrefix.replace('OLD', 'NEW') + token, sampleOnly: true,
    sample: jwtPrefix + (index ? '[redacted]' : '[credential]'),
  })),
  { name: 'remove-label', source: 'token=REVIEW_MARKER', query: 'token=', replacement: '', expected: 'REVIEW_MARKER' },
  { name: 'create-label', source: 'label=REVIEW_MARKER', query: 'label', replacement: 'token', expected: 'token=REVIEW_MARKER' },
  { name: 'create-boundary', source: 'preXtoken=REVIEW_BOUNDARY', query: 'X', replacement: '-', expected: 'pre-token=REVIEW_BOUNDARY' },
  { name: 'remove-boundary', source: 'pre.token=REVIEW_BOUNDARY', query: '.', replacement: 'X', expected: 'preXtoken=REVIEW_BOUNDARY' },
  { name: 'ASS-create-boundary', source: 'preX{\\i1}to{\\i0}ken=REVIEW_BOUNDARY', query: 'X', replacement: '-', expected: 'pre-{\\i1}to{\\i0}ken=REVIEW_BOUNDARY' },
  { name: 'ASS-expose-start-boundary', source: 'X{\\i1}to{\\i0}ken=REVIEW_BOUNDARY', query: 'X', replacement: '', expected: '{\\i1}to{\\i0}ken=REVIEW_BOUNDARY' },
  { name: 'ASS-separator', source: 'Bearer\\hREVIEW_OLD', query: 'REVIEW_OLD', replacement: 'REVIEW_NEW', expected: 'Bearer\\hREVIEW_NEW' },
  { name: 'ASS-label', source: 'to{\\i1}ken=REVIEW_OLD', query: 'REVIEW_OLD', replacement: 'REVIEW_NEW', expected: 'to{\\i1}ken=REVIEW_NEW' },
  { name: 'ASS-create-label', source: 'la{\\i1}bel=REVIEW_MARKER', query: 'label', replacement: 'token', expected: 'token{\\i1}=REVIEW_MARKER' },
  { name: 'unsampled-separator', source: 'Bearer\\hREVIEW_OLD', query: 'REVIEW_OLD', replacement: 'REVIEW_NEW', expected: 'Bearer\\hREVIEW_NEW', unsampled: true },
  { name: 'unsampled-label', source: 'to{\\i1}ken=REVIEW_OLD', query: 'REVIEW_OLD', replacement: 'REVIEW_NEW', expected: 'to{\\i1}ken=REVIEW_NEW', unsampled: true },
  { name: 'ASS-sample-only', source: 'to{\\i1}ken=REVIEW_MARKER ordinary', query: 'ordinary', replacement: 'normal',
    expected: 'to{\\i1}ken=REVIEW_MARKER normal', sampleOnly: true },
  { name: 'copy-raw-value', source: 'token=REVIEW_VALUE note OLD', query: 'OLD', replacement: 'REVIEW_VALUE',
    expected: 'token=REVIEW_VALUE note REVIEW_VALUE' },
  { name: 'copy-visible-quoted-value', source: 'to{\\i1}ken="REVIEW_{\\i0}VALUE" note OLD', query: 'OLD', replacement: 'copied REVIEW_VALUE',
    expected: 'to{\\i1}ken="REVIEW_{\\i0}VALUE" note copied REVIEW_VALUE' },
  { name: 'copy-unsampled-value', source: 'token=REVIEW_VALUE note OLD', query: 'OLD', replacement: 'REVIEW_VALUE',
    expected: 'token=REVIEW_VALUE note REVIEW_VALUE', unsampled: true, ordinary: 'note OLD', changedOrdinary: 'note REVIEW_VALUE' },
  { name: 'case-noop', source: 'to{\\i1}ken=review_case', query: 'REVIEW_CASE', replacement: 'review_case',
    expected: 'to{\\i1}ken=review_case', unsampled: true, ordinary: 'note REVIEW_CASE', changedOrdinary: 'note review_case' },
  { name: 'conservative-punctuation', source: 'note,token=REVIEW_VALUE', query: ',', replacement: ';', expected: 'note;token=REVIEW_VALUE' },
  { name: 'bare-copy-same-row', source: 'token=REVIEW_VALUE note OLD REVIEW_VALUE', query: 'OLD', replacement: 'NEW',
    expected: 'token=REVIEW_VALUE note NEW REVIEW_VALUE' },
  { name: 'bare-copy-unsampled-row', source: 'to{\\i1}ken="REVIEW_{\\i0}VALUE" OLD', query: 'OLD', replacement: 'NEW',
    expected: 'to{\\i1}ken="REVIEW_{\\i0}VALUE" NEW', unsampled: true, ordinary: 'note OLD review_{\\i1}value', changedOrdinary: 'note NEW review_{\\i1}value' },
  { name: 'copy-crosses-retained-label', source: 'token=REVIEW-token note REVIEW-token=blue OLD', query: 'OLD', replacement: 'NEW',
    expected: 'token=REVIEW-token note REVIEW-token=blue NEW' },
  { name: 'copy-crosses-retained-label-from-unsampled-row', source: 'token=REVIEW-token OLD', query: 'OLD', replacement: 'NEW',
    expected: 'token=REVIEW-token NEW', unsampled: true, ordinary: 'note REVIEW-token=blue OLD', changedOrdinary: 'note REVIEW-token=blue NEW' },
  { name: 'ordinary-label-like-text', source: 'note REVIEW-token OLD', query: 'OLD', replacement: 'NEW',
    expected: 'note REVIEW-token NEW', ordinaryControl: true },
  { name: 'same-owner-legacy-reopen', source: 'ordinary OLD', query: 'OLD', replacement: 'NEW', expected: 'ordinary NEW', reopenLegacy: true },
];
const sensitive = /REVIEW(?:_(?:MARKER|OLD|NEW|BOUNDARY|VALUE|CASE)|-token)|eyJFAKE_HEADER/i;
const directions = ['apply', 'undo', 'redo'];
const mediaDir = mkdtempSync(join(tmpdir(), 'cuerelay-sensitive-batch-'));
const media = referenceMedia(mediaDir);
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true });
const errors = [], results = [], evidence = [];
async function exportNow(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.evaluate(async () => (await import('/src/diagnostics/export.ts')).downloadDiagnostics()),
  ]);
  return JSON.parse(readFileSync(await download.path(), 'utf8'));
}
const readRows = page => page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('cuerelay-diagnostics-v1');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('events').objectStore('events').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
});
try {
  for (const scenario of scenarios) {
    const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    const doc = performanceDocument(scenario.unsampled ? 20 : 2);
    const secretIndex = scenario.unsampled ? 1 : 0;
    const before = doc.cues.map((_, index) => index === secretIndex ? scenario.source : scenario.unsampled ? scenario.ordinary ?? 'ordinary REVIEW_OLD' : 'unchanged');
    const after = before.map((text, index) => index === secretIndex ? scenario.expected : scenario.unsampled ? scenario.changedOrdinary ?? 'ordinary REVIEW_NEW' : text);
    const count = after.filter((text, index) => text !== before[index]).length;
    doc.cues.forEach((cue, index) => { cue.text = before[index]; });
    const glossary = { association_version: 1, table: null, uses_organization_default: true, archived: false, entries: [], total: 0, page: 1, has_more: false, empty: true };
    await context.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/ass/export') return route.continue();
      const fixtures = {
        '/api/auth/session': { user: { id: 1, username: 'batch-fixture', is_dev: false } },
        '/api/organizations': { organizations: [{ id: 1, name: 'fixture', role: 'organizer', can_manage: true }] },
        '/api/me/settings': { handbook_seen: true, shortcut_overrides: {} },
        '/api/organizations/1/projects/7': { project: { id: 7, organization_id: 1, name: 'fixture', description: '', status: 'active', revision: 1, media: media.media, document: doc } },
        '/api/organizations/1/glossary': glossary, '/api/organizations/1/projects/7/glossary': glossary,
      };
      if (fixtures[path]) return route.fulfill({ json: fixtures[path] });
      errors.push(`unexpected ${route.request().method()} ${path}`);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${origin}/organizations/1/projects/7/workspace`);
    await page.locator('.video-stage input[type=file]').setInputFiles(media.file);
    await page.waitForFunction(() => document.querySelector('.ass-preview-status')?.dataset.phase === 'ready');
    await page.getByRole('button', { name: '选择第 1 行', exact: true }).click();
    const search = page.getByRole('button', { name: '查找字幕', exact: true });
    await search.click();
    await page.getByLabel('查找字幕文本', { exact: true }).fill(scenario.query);
    await page.locator('.cue-search-actions button[aria-expanded]').click();
    await page.getByLabel('替换文本', { exact: true }).fill(scenario.replacement);
    if (scenario.reopenLegacy) {
      await serveLegacyDiagnostics(context);
      await context.route('**/legacy-start', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Frozen diagnostics</title>' }));
      const legacy = await context.newPage();
      await legacy.goto(`${origin}/legacy-start`);
      await page.evaluate(async () => {
        const { diagnostics } = await import('/src/diagnostics/index.ts');
        await diagnostics.collect();
        window.legacyMemoryObserved = false;
        const channel = new BroadcastChannel('cuerelay-diagnostics-identity-v1');
        channel.onmessage = ({ data }) => {
          if (data.owner !== '1' || data.epoch !== 'memory') return;
          channel.close(); window.legacyMemoryObserved = true;
        };
      });
      await legacy.evaluate(async () => {
        const { diagnostics, startDiagnostics } = await import('/legacy-v4/diagnostics/index.ts');
        startDiagnostics(); await diagnostics.identify(1);
      });
      await page.waitForFunction(() => window.legacyMemoryObserved, null, { timeout: 10_000 });
      assert.equal(await page.evaluate(async () => (await import('/src/diagnostics/index.ts')).diagnostics.isOwner(1)), true);
    }
    const preflight = page.waitForResponse(response => new URL(response.url()).pathname === '/api/ass/export');
    await page.getByRole('button', { name: '全部替换', exact: true }).click();
    assert.equal((await preflight).status(), 200);
    await page.locator('.cue-replace-feedback').getByText(new RegExp(`^已替换 ${count} 处。$`)).waitFor();
    let operationId;
    const steps = [];
    for (const [i, direction] of directions.entries()) {
      if (direction === 'undo') await search.click();
      if (direction !== 'apply') {
        await page.locator('main.editor-workbench').focus();
        await page.keyboard.press(direction === 'undo' ? 'Control+z' : 'Control+Shift+z');
      }
      const bodies = await page.locator('tr[data-cue-id] .cue-text').allTextContents();
      assert.deepEqual(bodies, direction === 'undo' ? before : after);
      const report = await exportNow(page);
      if (!scenario.ordinaryControl) assert.doesNotMatch(JSON.stringify(report), sensitive);
      const events = report.events.filter(e => e.data.batch);
      assert.deepEqual(events.map(e => e.data.batch.direction), directions.slice(0, i + 1));
      assert.equal(report.metadata.coverage.accountIsolated, true);
      const event = events.at(-1);
      operationId ??= event.data.operationId;
      assert.ok(operationId);
      assert.equal(event.data.operationId, operationId);
      const preserveText = scenario.reopenLegacy || scenario.ordinaryControl;
      assert.equal(event.truncated, preserveText ? undefined : true);
      const batch = event.data.batch;
      assert.equal(batch.safetyTruncated, preserveText ? undefined : true);
      const preserveParameters = scenario.sampleOnly || preserveText;
      assert.equal(batch.query, preserveParameters ? scenario.query : '[redacted]');
      assert.equal(batch.replacement, preserveParameters ? scenario.replacement : '[redacted]');
      assert.equal(batch.replacementCount, count);
      assert.equal(batch.affectedCueCount, batch.replacementCount);
      assert.equal(batch.samples.length, scenario.unsampled ? 8 : 1);
      assert.equal(batch.samples.some(s => s.cueId === doc.cues[secretIndex].id), !scenario.unsampled);
      for (const sample of batch.samples) {
        assert.equal(sample.beforeText, scenario.sample ?? (preserveText ? scenario.source : scenario.sampleOnly ? '[redacted] ordinary' : '[redacted]'));
        assert.equal(sample.afterText, scenario.sample?.replace(scenario.query, scenario.replacement) ??
          (preserveText ? scenario.expected : scenario.sampleOnly ? '[redacted] normal' : '[redacted]'));
      }
      const rows = await readRows(page);
      if (!scenario.ordinaryControl) assert.doesNotMatch(JSON.stringify(rows), sensitive);
      assert.deepEqual(rows.filter(row => row.event.data.batch).map(row => row.event), events);
      const stored = rows.find(row => row.id === event.id);
      assert.deepEqual(stored?.event, event);
      assert.equal(stored.batchProjectionVersion, 7);
      assert.equal(stored.bytes, Buffer.byteLength(JSON.stringify(event)));
      assert(stored.bytes <= 8192);
      if (process.env.AUDIT_OUTPUT) steps.push({ direction, bodies, report, rows });
    }
    await context.close();
    evidence.push({ scenario: scenario.name, steps });
    results.push({ name: scenario.name, count, bodyVerified: true, downloads: 3, persistedSteps: 3, stableOperationId: true });
  }
  assert.deepEqual(errors, []);
  const result = { browser: browser.version(), results, errors };
  if (process.env.AUDIT_OUTPUT) writeFileSync(process.env.AUDIT_OUTPUT, JSON.stringify({ ...result, evidence }, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); rmSync(mediaDir, { recursive: true, force: true }); }
