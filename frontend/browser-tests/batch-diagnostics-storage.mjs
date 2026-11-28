// Real Chrome upgrade with the frozen v2 writer still loaded in a separate tab.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { serveLegacyDiagnostics } from './batch-diagnostics-legacy.mjs';

const origin = process.env.DIAGNOSTICS_URL || 'http://127.0.0.1:58304';
const sensitive = /REVIEW_(?:OLD|NEW|BOUNDARY|VALUE|CASE)/i;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ acceptDownloads: true });
const errors = [];
const storagePage = route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Storage regression</title>' });
await context.route('**/storage-test', storagePage);
await serveLegacyDiagnostics(context);
const countWrites = () => {
  window.writes = {};
  for (const [type, methods] of [[IDBCursor, ['update', 'delete']], [IDBObjectStore, ['put', 'add', 'delete', 'clear']]]) {
    for (const method of methods) {
      const original = type.prototype[method];
      type.prototype[method] = function (...args) {
        const request = original.apply(this, args);
        const key = `${type.name}.${method}`;
        window.writes[key] = (window.writes[key] ?? 0) + 1;
        return request;
      };
    }
  }
};
await context.addInitScript(countWrites);
async function openTab(target = context) {
  const page = await target.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(`${origin}/storage-test`);
  return page;
}
const exported = async page => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(async () => (await import('/src/diagnostics/export.ts')).downloadDiagnostics())]);
  return JSON.parse(readFileSync(await download.path(), 'utf8'));
};
const identify = (page, owner = 1) => page.evaluate(async owner => {
  const { diagnostics } = await import('/src/diagnostics/index.ts');
  await diagnostics.identify(owner);
  diagnostics.setContext({ page: 'workspace', organizationId: 1, projectId: 7 });
}, owner);
const resetWrites = page => page.evaluate(() => { window.writes = {}; });
const getWrites = page => page.evaluate(() => window.writes);
const readDatabase = (page, version) => page.evaluate(async version => {
  const resultOf = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const db = await resultOf(indexedDB.open('cuerelay-diagnostics-v1', version));
  try {
    const tx = db.transaction(['events', 'control']);
    const [rows, fence] = await Promise.all([resultOf(tx.objectStore('events').getAll()), resultOf(tx.objectStore('control').get('active'))]);
    return { version: db.version, stores: [...db.objectStoreNames], rows, fence };
  } finally { db.close(); }
}, version);
const validBatch = {
  kind: 'replace_all', direction: 'apply', query: 'ordinary', replacement: 'normal', affectedCueCount: 1, replacementCount: 1,
  sampledCueCount: 1, omittedCueCount: 0, samples: [{ cueId: 'row', beforeText: 'ordinary text', afterText: 'normal text' }],
};

async function checkBlockedUpgrade() {
  const isolated = await browser.newContext();
  try {
    await isolated.route('**/storage-test', storagePage);
    const blocker = await openTab(isolated);
    const waiting = await openTab(isolated);
    const fence = { owner: '1', epoch: 'before-blocked-upgrade' };
    await blocker.evaluate(fence => new Promise((resolve, reject) => {
      const request = indexedDB.open('cuerelay-diagnostics-v1', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('control').put(fence, 'active');
        request.result.createObjectStore('events', { keyPath: 'id' });
      };
      request.onsuccess = () => {
        window.blockingConnection = request.result;
        request.result.onversionchange = event => { window.requestedVersion = event.newVersion; };
        resolve();
      };
      request.onerror = () => reject(request.error);
    }), fence);
    const duringBlock = waiting.evaluate(async () => {
      const abort = IDBTransaction.prototype.abort;
      IDBTransaction.prototype.abort = function () {
        abort.call(this);
        window.revokedIdentify = true;
      };
      const { diagnostics } = await import('/src/diagnostics/index.ts');
      await diagnostics.identify(2);
      return (await diagnostics.collect()).coverage;
    });
    await blocker.waitForFunction(() => window.requestedVersion === 5);
    const coverage = await duringBlock;
    assert.equal(coverage.storage, 'memory_fallback');
    assert.equal(coverage.accountIsolated, false);
    await blocker.evaluate(() => window.blockingConnection.close());
    await waiting.waitForFunction(() => window.revokedIdentify === true);
    const current = await readDatabase(waiting, 5);
    assert.deepEqual(current.fence, fence);
    return { coverage: coverage.storage, lateIdentifyAborted: true, fencePreserved: true };
  } finally { await isolated.close(); }
}

async function checkV4Upgrade() {
  const isolated = await browser.newContext({ acceptDownloads: true });
  try {
    await isolated.route('**/storage-test', storagePage);
    await serveLegacyDiagnostics(isolated);
    await isolated.addInitScript(countWrites);
    const old = await openTab(isolated);
    await old.evaluate(async batch => {
      const { diagnostics, startDiagnostics } = await import('/legacy-v4/diagnostics/index.ts');
      startDiagnostics(); await diagnostics.identify(1);
      diagnostics.setContext({ page: 'workspace', organizationId: 1, projectId: 7 });
      for (const direction of ['apply', 'undo', 'redo']) {
        diagnostics.record('editor', direction, 'changed', { operationId: 'v4-bare-copy', batch: {
          ...batch, direction, samples: [{ cueId: 'row', beforeText: 'REVIEW_VALUE ordinary text', afterText: 'REVIEW_VALUE normal text' }],
        } });
      }
      await diagnostics.collect();
    }, validBatch);
    const before = await readDatabase(old, 2);
    assert.equal(before.rows.length, 3);
    assert(before.rows.every(row => row.batchProjectionVersion === 4 && sensitive.test(row.event.data.batch.samples[0].beforeText)));
    const page = await openTab(isolated);
    await identify(page);
    const writes = await getWrites(page);
    const after = await readDatabase(page, 5);
    assert.deepEqual(writes, { 'IDBCursor.update': 3 });
    assert.deepEqual(after.fence, before.fence);
    assert.deepEqual(after.rows.map(row => row.id), before.rows.map(row => row.id));
    for (const row of after.rows) {
      assert.equal(row.batchProjectionVersion, 7);
      assert.equal(row.event.data.operationId, 'v4-bare-copy');
      assert.equal(row.event.truncated, true);
      assert.equal(row.event.data.batch.safetyTruncated, true);
      assert.equal(row.event.data.batch.query, '[redacted]');
      assert.equal(row.event.data.batch.replacement, '[redacted]');
      assert.equal(row.event.data.batch.replacementCount, 1);
      assert.deepEqual(row.event.data.batch.samples, [{ cueId: 'row', beforeText: '[redacted]', afterText: '[redacted]' }]);
    }
    await resetWrites(page);
    const report = await exported(page);
    assert.doesNotMatch(JSON.stringify(report), sensitive);
    assert.deepEqual(report.events.map(event => event.data.batch.direction), ['apply', 'undo', 'redo']);
    assert.deepEqual(await getWrites(page), {});
    return { before, after, writes, report };
  } finally { await isolated.close(); }
}

async function checkSeededUpgrade(version, projection, leakedSample, operationId) {
  const isolated = await browser.newContext({ acceptDownloads: true });
  try {
    await isolated.route('**/storage-test', storagePage);
    await isolated.addInitScript(countWrites);
    const generation = 'a'.repeat(32);
    await isolated.addCookies([{ name: 'cuerelay_diagnostic_identity', value: `1.${generation}`, url: origin }]);
    const old = await openTab(isolated);
    const fence = { owner: '1', epoch: `session-${generation}` };
    await old.evaluate(async ({ batch, fence, version, projection, leakedSample, operationId }) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('cuerelay-diagnostics-v1', version);
        request.onupgradeneeded = () => {
          request.result.createObjectStore('control');
          request.result.createObjectStore('events', { keyPath: 'id' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.onversionchange = event => { window.requestedVersion = event.newVersion; db.close(); };
      const tx = db.transaction(['control', 'events'], 'readwrite');
      tx.objectStore('control').put(fence, 'active');
      const timestamp = new Date().toISOString();
      for (const [sequence, direction] of ['apply', 'undo', 'redo', 'ordinary'].entries()) {
        const data = direction === 'ordinary' ? { reason: 'ordinary note' } : { operationId, batch: {
          ...batch, direction, query: 'OLD', replacement: 'NEW', samples: [{ cueId: 'old-row',
            beforeText: leakedSample.replace('EDIT', 'OLD'), afterText: leakedSample.replace('EDIT', 'NEW') }],
        } };
        const event = { id: `${timestamp}:old:${sequence}`, timestamp, sequence, tabId: 'old', sessionId: 'old', elapsedMs: 0,
          context: { page: 'workspace', organizationId: 1 }, module: 'editor', action: direction, outcome: 'changed', data };
        tx.objectStore('events').add({ id: event.id, fence, event, bytes: new TextEncoder().encode(JSON.stringify(event)).byteLength,
          ...(data.batch ? { batchProjectionVersion: projection } : {}) });
      }
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = () => reject(tx.error); });
    }, { batch: validBatch, fence, version, projection, leakedSample, operationId });
    const before = await readDatabase(old, version);
    const leakedText = leakedSample.replace('EDIT', 'OLD');
    assert(JSON.stringify(before.rows).includes(leakedText));
    const page = await openTab(isolated);
    await identify(page);
    const after = await readDatabase(page, 5), writes = await getWrites(page);
    assert.deepEqual(after.fence, fence);
    assert.deepEqual(writes, { 'IDBCursor.update': 3 });
    assert.equal(await old.evaluate(() => window.requestedVersion), 5);
    await assert.rejects(readDatabase(old, version), /less than the existing version/);
    assert(!JSON.stringify(after).includes(leakedText));
    assert.deepEqual(after.rows.at(-1), before.rows.at(-1));
    for (const [index, row] of after.rows.slice(0, 3).entries()) {
      const original = before.rows[index];
      assert.equal(row.batchProjectionVersion, 7);
      assert.deepEqual(row.event, { ...original.event, truncated: true, data: { ...original.event.data, batch: {
        ...original.event.data.batch, safetyTruncated: true, query: '[redacted]', replacement: '[redacted]',
        samples: [{ cueId: 'old-row', beforeText: '[redacted]', afterText: '[redacted]' }],
      } } });
    }
    await resetWrites(page);
    const downloads = [await exported(page), await exported(page)];
    for (const report of downloads) assert.deepEqual(report.events, after.rows.map(row => row.event));
    assert.deepEqual(await getWrites(page), {});
    return { before, after, writes, downloads };
  } finally { await isolated.close(); }
}

async function checkBudgets() {
  const isolated = await browser.newContext();
  try {
    await isolated.route('**/storage-test', storagePage);
    const page = await openTab(isolated);
    const limits = await page.evaluate(async () => {
      const { diagnostics } = await import('/src/diagnostics/index.ts');
      const { LIMITS, byteSize } = await import('/src/diagnostics/schema.ts');
      const bounds = async () => {
        const snapshot = await diagnostics.collect();
        const sizes = snapshot.events.map(byteSize);
        return { count: sizes.length, bytes: sizes.reduce((total, size) => total + size, 0), max: Math.max(0, ...sizes),
          last: snapshot.events.at(-1)?.data.operationId };
      };
      await diagnostics.identify(1);
      for (let i = 0; i < 1520; i++) diagnostics.record('app', 'count_budget', 'success', { operationId: `small-${i}` });
      const count = await bounds();
      await diagnostics.identify(2);
      const samples = Array.from({ length: 8 }, (_, i) => ({ cueId: `row-${i}`, beforeText: '中'.repeat(512), afterText: '後'.repeat(512) }));
      const batch = { kind: 'replace_all', direction: 'apply', query: 'ordinary', replacement: 'normal', affectedCueCount: 8,
        sampledCueCount: 8, omittedCueCount: 0, replacementCount: 8, samples };
      for (let i = 0; i < 520; i++) diagnostics.record('editor', 'batch_edit', 'changed', { operationId: `large-${i}`, batch });
      return { count, bytes: await bounds(), age: LIMITS.ageMs };
    });
    assert.equal(limits.count.count, 1500);
    assert.equal(limits.count.last, 'small-1519');
    assert(limits.bytes.count > 0 && limits.bytes.count < 520);
    assert(limits.bytes.max <= 8192 && limits.bytes.bytes <= 2097152);
    assert.equal(limits.bytes.last, 'large-519');
    const physical = await readDatabase(page, 5);
    assert.equal(physical.rows.length, limits.bytes.count);
    assert.equal(physical.rows.reduce((sum, row) => sum + row.bytes, 0), limits.bytes.bytes);
    assert(physical.rows.every(row => row.bytes === Buffer.byteLength(JSON.stringify(row.event))));
    assert.equal(limits.age, 24 * 60 * 60 * 1000);
    const retained = await page.evaluate(async newest => {
      Date.now = () => Date.parse(newest) + 24 * 60 * 60 * 1000 + 1;
      const { diagnostics } = await import('/src/diagnostics/index.ts');
      return (await diagnostics.collect()).events.length;
    }, physical.rows.at(-1).event.timestamp);
    assert.equal(retained, 0);
    assert.equal((await readDatabase(page, 5)).rows.length, 0);
    return { ...limits, expiredRows: physical.rows.length };
  } finally { await isolated.close(); }
}

try {
  const unversioned = await openTab();
  const template = await unversioned.evaluate(async () => {
    const { DiagnosticRecorder } = await import('/legacy-v1/diagnostics/recorder.ts');
    const { IndexedDiagnosticStorage } = await import('/legacy-v1/diagnostics/storage.ts');
    const old = new DiagnosticRecorder(new IndexedDiagnosticStorage());
    await old.identify(1);
    old.setContext({ page: 'workspace', organizationId: 1, projectId: 7 });
    const batch = { kind: 'replace_all', query: 'REVIEW_OLD', replacement: 'REVIEW_NEW', replacementCount: 4, affectedCueCount: 2,
      samples: [{ cueId: 'legacy-row', beforeText: 'token=REVIEW_OLD', afterText: 'token=REVIEW_NEW' }], sampledCueCount: 1, omittedCueCount: 1 };
    for (const direction of ['apply', 'undo', 'redo']) old.record('editor', direction, 'changed', { operationId: 'legacy-unversioned', batch: { ...batch, direction } });
    old.record('app', 'ordinary_v1', 'success', { count: 7 });
    old.setContext({ page: 'workspace', organizationId: 2, projectId: 8 });
    old.record('editor', 'batch_edit', 'changed', { operationId: 'other-organization', batch: { ...batch, direction: 'apply' } });
    await old.collect();
    old.setContext({ page: 'workspace', organizationId: 1, projectId: 7 });
    return (await old.collect()).events.find(event => event.data.operationId === 'legacy-unversioned');
  });
  const initial = await readDatabase(unversioned, 1);
  assert.equal(initial.rows.filter(row => row.event.data.batch && row.batchProjectionVersion === undefined).length, 4);
  assert.match(JSON.stringify(template), /REVIEW_OLD/);
  await unversioned.close();

  const old = await openTab();
  assert.deepEqual(await old.evaluate(async () => {
    const { DiagnosticRecorder } = await import('/legacy-v2/diagnostics/recorder.ts');
    const { IndexedDiagnosticStorage } = await import('/legacy-v2/diagnostics/storage.ts');
    window.oldStorage = new IndexedDiagnosticStorage();
    window.oldRecorder = new DiagnosticRecorder(window.oldStorage);
    await oldRecorder.identify(1);
    oldRecorder.setContext({ page: 'workspace', organizationId: 1, projectId: 7 });
    return oldStorage.identify('1');
  }), initial.fence);

  const { truncated: _truncated, ...envelope } = template;
  const historical = [];
  const add = (version, operationId, batch) => {
    const sequence = 100 + historical.length;
    const id = `${envelope.timestamp}:${envelope.sessionId}:${String(sequence).padStart(10, '0')}`;
    const event = { ...envelope, id, sequence, action: batch.direction === 'apply' ? 'batch_edit' : batch.direction,
      data: { operationId, batch } };
    historical.push({ id, fence: initial.fence, event, bytes: Buffer.byteLength(JSON.stringify(event)), batchProjectionVersion: version });
  };
  for (const direction of ['apply', 'undo', 'redo']) {
    add(2, 'legacy-v2', { ...validBatch, direction, query: 'X', replacement: '-',
      samples: [{ cueId: 'v2-row', beforeText: 'preXtoken=REVIEW_BOUNDARY', afterText: 'pre-token=[redacted]' }] });
    add(3, 'legacy-v3-copy', { ...validBatch, direction, query: 'OLD', replacement: 'REVIEW_VALUE',
      samples: [{ cueId: 'v3-row', beforeText: 'token=[redacted] note OLD', afterText: 'token=[redacted] note REVIEW_VALUE' }] });
    add(3, 'legacy-v3-case-noop', { ...validBatch, direction, query: 'REVIEW_CASE', replacement: 'review_case',
      affectedCueCount: 19, replacementCount: 19, omittedCueCount: 18,
      samples: [{ cueId: 'ordinary-row', beforeText: 'note REVIEW_CASE', afterText: 'note review_case' }] });
  }
  add(3, 'legacy-time-shift', { kind: 'time_shift', direction: 'apply', scope: 'all', offsetMs: 10,
    affectedCueCount: 1, sampledCueCount: 1, omittedCueCount: 0,
    samples: [{ cueId: 'time-row', before: { start_ms: 100, end_ms: 200 }, after: { start_ms: 110, end_ms: 210 } }] });
  await old.evaluate(async rows => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('cuerelay-diagnostics-v1', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('events', 'readwrite');
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
        for (const row of rows) transaction.objectStore('events').add(row);
      });
    } finally { db.close(); }
  }, historical);
  const before = await readDatabase(old, 1);
  assert.equal(before.rows.length, 15);
  assert.match(JSON.stringify(before.rows), sensitive);

  let page = await openTab();
  await identify(page);
  const upgradeWrites = await getWrites(page);
  assert.deepEqual(upgradeWrites, { 'IDBCursor.update': 14 });
  const upgraded = await readDatabase(page, 5);
  assert.deepEqual(upgraded.stores, before.stores);
  assert.deepEqual(upgraded.fence, before.fence);
  assert.doesNotMatch(JSON.stringify(upgraded), sensitive);
  assert.equal(upgraded.rows.length, before.rows.length);
  for (const original of before.rows) {
    const stored = upgraded.rows.find(row => row.id === original.id);
    const batch = original.event.data.batch;
    if (batch?.kind === 'replace_all') {
      assert.deepEqual(stored.event, { ...original.event, truncated: true, data: { ...original.event.data, batch: { ...batch,
        query: '[redacted]', replacement: '[redacted]', safetyTruncated: true,
        samples: batch.samples.map(({ cueId }) => ({ cueId, beforeText: '[redacted]', afterText: '[redacted]' })),
      } } });
    } else {
      assert.deepEqual(stored.event, original.event);
    }
    assert.deepEqual(stored.fence, original.fence);
    assert.equal(stored.batchProjectionVersion, batch ? 7 : undefined);
    assert.equal(stored.bytes, Buffer.byteLength(JSON.stringify(stored.event)));
  }
  await resetWrites(page);
  const first = await exported(page);
  assert.doesNotMatch(JSON.stringify(first), sensitive);
  assert.deepEqual(first.events, upgraded.rows.map(row => row.event).filter(event => event.context.organizationId === 1));
  assert.deepEqual(await getWrites(page), {});

  await page.evaluate(async batch => {
    const { diagnostics } = await import('/src/diagnostics/index.ts');
    for (let i = 0; i < 50; i++) diagnostics.record('editor', 'batch_edit', 'changed', { operationId: `valid-${i}`, batch });
    await diagnostics.collect();
  }, validBatch);
  const current = await readDatabase(page, 5);
  assert.equal(current.rows.length, 65);
  const validEvents = current.rows.map(row => row.event).filter(event => event.data.operationId?.startsWith('valid-'));
  assert.equal(validEvents.length, 50);
  for (const event of validEvents) assert.deepEqual(event.data.batch, validBatch);

  const mixed = [];
  for (const [actor, tab] of [['v7', page], ['v2', old], ['v7', page], ['v2', old], ['v7', page]]) {
    await resetWrites(tab);
    const result = actor === 'v7' ? await exported(tab) : await tab.evaluate(() => oldRecorder.collect());
    const writes = await getWrites(tab);
    const rows = await readDatabase(page, 5);
    assert.deepEqual(writes, {});
    assert.deepEqual(rows, current);
    const exportedBatches = result.events.filter(event => event.data.operationId?.startsWith('valid-'));
    assert.deepEqual(exportedBatches, actor === 'v7' ? validEvents : []);
    mixed.push({ actor, writes, rows: rows.rows.length, legalBatches: exportedBatches.length,
      coverage: actor === 'v7' ? result.metadata.coverage.storage : result.coverage.storage });
  }
  assert.equal(await old.evaluate(() => oldStorage.check({ owner: '1', epoch: 'old' }).then(() => 'opened', error => error.name)), 'InvalidStateError');
  await old.reload();
  const reopenedLegacy = await old.evaluate(async () => {
    const result = await new Promise(resolve => {
      const request = indexedDB.open('cuerelay-diagnostics-v1', 1);
      request.onerror = () => resolve(request.error.name);
      request.onsuccess = () => { request.result.close(); resolve('opened'); };
    });
    const { IndexedDiagnosticStorage } = await import('/legacy-v2/diagnostics/storage.ts');
    return { native: result, writer: await new IndexedDiagnosticStorage().identify('1').then(() => 'opened', error => error.message) };
  });
  assert.deepEqual(reopenedLegacy, { native: 'VersionError', writer: 'storage_unavailable' });
  assert.deepEqual(await getWrites(old), {});

  await page.close();
  page = await openTab();
  await identify(page);
  const reopened = await exported(page);
  assert.deepEqual(reopened.events, [...first.events, ...validEvents]);
  assert.deepEqual(await getWrites(page), {});
  await page.evaluate(async () => {
    const { diagnostics } = await import('/src/diagnostics/index.ts');
    diagnostics.setContext({ page: 'workspace', organizationId: 2 });
  });
  const otherOrganization = await exported(page);
  assert.deepEqual(otherOrganization.events.map(event => event.data.operationId), ['other-organization']);
  assert.doesNotMatch(JSON.stringify(otherOrganization), sensitive);

  const other = await openTab();
  await identify(other, 2);
  const switched = await readDatabase(other, 5);
  assert.equal(switched.fence.owner, '2');
  assert.notEqual(switched.fence.epoch, initial.fence.epoch);
  assert.equal(switched.rows.length, 0);
  const staleFence = await page.evaluate(async ({ fence, row }) => {
    const { FenceChanged, IndexedDiagnosticStorage } = await import('/src/diagnostics/storage.ts');
    const storage = new IndexedDiagnosticStorage();
    return { rejected: await storage.batch(fence, [row]).then(() => false, error => error instanceof FenceChanged), current: await storage.check(fence) };
  }, { fence: initial.fence, row: current.rows.at(-1) });
  assert.deepEqual(staleFence, { rejected: true, current: false });
  const fenced = await exported(page);
  assert.equal(fenced.events.length, 0);
  assert.equal(fenced.metadata.coverage.accountIsolated, false);
  assert.deepEqual(await readDatabase(other, 5), switched);
  const blockedUpgrade = await checkBlockedUpgrade();
  const v4Upgrade = await checkV4Upgrade();
  const v5Upgrade = await checkSeededUpgrade(3, 5, 'token=[redacted] note REVIEW-token=[redacted] EDIT', 'v5-label-copy');
  const jwtPrefix = `EDIT ${'x'.repeat(485)} eyJFAKE_HEADER.SYNTHETIC_PAYLOAD.signature`.slice(0, 512);
  const v6Upgrade = await checkSeededUpgrade(4, 6, jwtPrefix, 'v6-jwt-prefix');
  const budgets = await checkBudgets();
  assert.deepEqual(errors, []);

  const result = { browser: browser.version(), upgradeWrites, migratedUnversionedRows: 4, migratedV2Rows: 3, migratedV3Rows: 7,
    migratedV4Rows: v4Upgrade.after.rows.length, migratedV5Rows: v5Upgrade.writes['IDBCursor.update'],
    migratedV6Rows: v6Upgrade.writes['IDBCursor.update'], legalBatches: validEvents.length,
    mixed, reopenedLegacy, reopenWrites: {}, organizationFilter: true, accountFence: true, blockedUpgrade, budgets, errors };
  if (process.env.AUDIT_OUTPUT) writeFileSync(process.env.AUDIT_OUTPUT, JSON.stringify({ ...result, upgraded, first, current, reopened, switched, fenced, v4Upgrade, v5Upgrade, v6Upgrade }, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
