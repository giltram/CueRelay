// Real authentication routes and the same old diagnostics bundle after a physical upgrade.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium, request } from 'playwright';
import { serveLegacyDiagnostics } from './batch-diagnostics-legacy.mjs';

const origin = process.env.DIAGNOSTICS_URL || 'http://127.0.0.1:58304';
const password = process.env.DIAGNOSTICS_TEST_PASSWORD;
const usernames = [process.env.DIAGNOSTICS_TEST_ACCOUNT_A, process.env.DIAGNOSTICS_TEST_ACCOUNT_B];
assert(password && usernames.every(Boolean), 'Supply two disposable Django login accounts and their shared test password.');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const evidence = [];
const disk = page => page.evaluate(async () => {
  const read = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const db = await read(indexedDB.open('cuerelay-diagnostics-v1'));
  try {
    const transaction = db.transaction(['control', 'events']);
    const [fence, rows] = await Promise.all([
      read(transaction.objectStore('control').get('active')), read(transaction.objectStore('events').getAll()),
    ]);
    return { version: db.version, fence, rows };
  } finally { db.close(); }
});
const download = async page => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.exportReport())]);
  return JSON.parse(readFileSync(await file.path(), 'utf8'));
};
const switchTo = (page, username) => page.evaluate(async ({ username, password }) => {
  if (window.accountApi) {
    const response = username === null ? await accountApi.request('/auth/logout', 'POST', {}) : await accountApi.signIn(username, password);
    accountApi.expectUser(response.user?.id ?? null);
    await recorder.identify(response.user?.id ?? null);
    return response.user?.id ?? null;
  }
  // Frozen pages use the same HTTP session routes, then the original recorder.
  const token = document.cookie.split('; ').find(value => value.startsWith('csrftoken='))?.slice(10);
  const response = await fetch(`/api/auth/${username === null ? 'logout' : 'login'}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
    body: JSON.stringify(username === null ? {} : { username, password }),
  });
  if (!response.ok) throw Error(`authentication response ${response.status}`);
  const value = await response.json();
  await recorder.identify(value.user?.id ?? null);
  return value.user?.id ?? null;
}, { username, password });
const record = (page, action, organizationId = 1) => page.evaluate(({ action, organizationId }) => {
  recorder.setContext({ page: 'workspace', organizationId, projectId: 7 });
  recorder.record('editor', action, 'changed', { count: 5 });
}, { action, organizationId });

const generationCookie = 'cuerelay_diagnostic_generation';
const legacyCookie = 'cuerelay_diagnostic_identity';
async function generation(context) {
  return (await context.cookies(origin)).find(cookie => cookie.name === generationCookie)?.value;
}

async function checkDelayedSession(delayed, consumeResponse) {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    await context.route('**/identity-test', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Session observation</title>' }));
    await context.addInitScript(() => {
      Object.defineProperty(window, 'BroadcastChannel', { value: undefined });
      Object.defineProperty(window, 'cookieStore', { value: undefined });
    });
    async function open() {
      const page = await context.newPage();
      await page.goto(`${origin}/identity-test`);
      await page.evaluate(async () => {
        const { createAccountApi } = await import('/src/account-ui/api.ts');
        const { diagnostics } = await import('/src/diagnostics/index.ts');
        window.accountApi = createAccountApi(() => {});
        window.recorder = diagnostics;
        window.exportReport = (await import('/src/diagnostics/export.ts')).downloadDiagnostics;
        await accountApi.session();
      });
      return page;
    }
    const old = await open(), next = await open();
    await switchTo(old, usernames[0]);
    await record(old, 'a_edit_before_expiry');
    const beforeExpiry = await download(old);
    assert(beforeExpiry.events.some(event => event.action === 'a_edit_before_expiry'));
    await context.clearCookies({ name: 'sessionid' });
    const upstream = await request.newContext({ storageState: await context.storageState() });
    try {
      let received, release;
      const ready = new Promise(resolve => { received = resolve; });
      const gate = new Promise(resolve => { release = resolve; });
      await old.route('**/api/auth/session', async route => {
        // Fetch a real Django response with the expired page's cookie jar. The
        // browser only receives its headers once the delivery gate is released.
        const response = await upstream.get(route.request().url());
        received({ body: await response.json(), headers: response.headersArray() });
        await gate;
        await route.fulfill({ response });
      }, { times: 1 });
      const observation = old.evaluate(async consumeResponse => {
        if (consumeResponse) return accountApi.session().then(({ user }) => user, error => error.code);
        const response = await fetch('/api/auth/session');
        await response.text();
        return 'ignored';
      }, consumeResponse);
      const session = await ready;
      assert.equal(session.body.user, null);
      if (!delayed) {
        release();
        assert.equal(await observation, consumeResponse ? null : 'ignored');
        if (consumeResponse) {
          const expired = await download(old);
          assert(!expired.events.some(event => event.action === 'a_edit_before_expiry'));
          assert.equal((await disk(old)).fence.owner, 'anonymous');
        }
      }
      const accountB = await switchTo(next, usernames[1]);
      await record(next, 'b_edit_after_login');
      const before = await download(next);
      const beforeDisk = await disk(next);
      const marker = await generation(context);
      if (delayed) {
        release();
        assert.equal(await observation, consumeResponse ? 'request_superseded' : 'ignored');
      }
      const after = await download(next), afterDisk = await disk(next);
      assert.deepEqual(afterDisk, beforeDisk);
      assert.deepEqual(after.events, before.events);
      assert.equal(afterDisk.fence.owner, String(accountB));
      assert(after.events.some(event => event.action === 'b_edit_after_login'));
      assert.equal(await generation(context), marker);
      assert.match(marker, /^[0-9a-f]{32}$/);
      assert(!session.headers.some(({ name, value }) => name.toLowerCase() === 'set-cookie' &&
        [generationCookie, legacyCookie].some(cookie => value.startsWith(`${cookie}=`))));
      assert.equal(await next.evaluate(async () => (await accountApi.session()).user.id), accountB);
      assert((await download(next)).events.some(event => event.action === 'b_edit_after_login'));
      return { delayed, consumeResponse, generationUnchanged: true, djangoStillAuthenticatesB: true, before, after, beforeDisk, afterDisk };
    } finally { await upstream.dispose(); }
  } finally { await context.close(); }
}

try {
  for (const channel of [false, true]) for (const actor of ['legacy', 'candidate']) {
    const errors = [];
    const context = await browser.newContext({ acceptDownloads: true });
    try {
      await serveLegacyDiagnostics(context);
      await context.route('**/identity-test', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Identity regression</title>' }));
      if (!channel) await context.addInitScript(() => {
        Object.defineProperty(window, 'BroadcastChannel', { value: undefined });
        Object.defineProperty(window, 'cookieStore', { value: undefined });
      });
      async function open(legacy) {
        const page = await context.newPage();
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto(`${origin}/identity-test`);
        await page.evaluate(async legacy => {
          const { startDiagnostics, diagnostics, provideAccountStatus } = await import(legacy ? '/legacy-v2/diagnostics/index.ts' : '/src/diagnostics/index.ts');
          startDiagnostics();
          window.recorder = diagnostics;
          if (legacy) {
            const session = await fetch('/api/auth/session');
            if (!session.ok) throw Error(`session failed: ${session.status}`);
          } else {
            const { createAccountApi } = await import('/src/account-ui/api.ts');
            window.accountApi = createAccountApi(() => {});
            window.exportReport = (await import('/src/diagnostics/export.ts')).downloadDiagnostics;
            const session = await accountApi.session();
            accountApi.expectUser(session.user?.id ?? null);
            await recorder.identify(session.user?.id ?? null);
            if (session.user) provideAccountStatus(session.user.id, () => ({ ...session.user, organization: null }));
          }
        }, legacy);
        return page;
      }
      const legacy = await open(true);
      const accountA = await switchTo(legacy, usernames[0]);
      assert.equal((await disk(legacy)).version, 1);
      const initialGeneration = await generation(context);
      assert.match(initialGeneration, /^[0-9a-f]{32}$/);
      const stale = await open(false);
      await record(stale, 'a_before_switch', 1);
      await record(stale, 'other_organization', 2);
      await stale.evaluate(() => {
        recorder.setContext({ page: 'workspace', organizationId: 1, projectId: 7 });
        window.lateScope = recorder.scope();
      });
      const before = await download(stale);
      assert.equal(before.metadata.coverage.accountIsolated, true);
      assert.equal(before.environment.account?.id, accountA);
      assert.deepEqual(before.events.filter(event => event.module === 'editor').map(event => event.action), ['a_before_switch']);
      const initial = await disk(stale);
      assert.equal(initial.version, 5);
      assert.equal(initial.fence.owner, String(accountA));
      assert(initial.rows.some(row => row.event.action === 'other_organization'));

      const switching = actor === 'legacy' ? legacy : await open(false);
      const accountB = await switchTo(switching, usernames[1]);
      assert.notEqual(accountA, accountB);
      const fenceStillValid = await stale.evaluate(async fence => {
        const { IndexedDiagnosticStorage } = await import('/src/diagnostics/storage.ts');
        return new IndexedDiagnosticStorage().check(fence);
      }, initial.fence);
      assert.equal(fenceStillValid, false);
      const atB = await download(stale);
      assert.equal(atB.metadata.coverage.accountIsolated, false);
      assert.equal(atB.events.length, 0);
      assert.equal(atB.environment.account, null);
      const diskAtB = await disk(stale);
      assert.equal(diskAtB.fence?.owner, actor === 'legacy' ? undefined : String(accountB));
      assert.notEqual(diskAtB.fence?.epoch, initial.fence.epoch);
      assert(!diskAtB.rows.some(row => row.fence.owner === String(accountA)));

      assert.equal(await switchTo(switching, usernames[0]), accountA);
      await stale.evaluate(() => recorder.record('editor', 'late_completion', 'changed', { count: 7 }, window.lateScope));
      const stillStale = await download(stale);
      assert.equal(stillStale.metadata.coverage.accountIsolated, false);
      assert.equal(stillStale.events.length, 0);
      const fresh = await open(false);
      await record(fresh, 'returned_to_a');
      const returned = await download(fresh);
      const diskReturned = await disk(fresh);
      assert.equal(diskReturned.fence.owner, initial.fence.owner);
      assert.notEqual(diskReturned.fence.epoch, initial.fence.epoch);
      const rejectedOldWrite = await stale.evaluate(async ({ fence, row }) => {
        const { IndexedDiagnosticStorage, FenceChanged } = await import('/src/diagnostics/storage.ts');
        return new IndexedDiagnosticStorage().batch(fence, [row]).then(() => false, error => error instanceof FenceChanged);
      }, { fence: initial.fence, row: initial.rows.find(row => row.event.action === 'a_before_switch') });
      assert.equal(rejectedOldWrite, true);
      assert.deepEqual(returned.events.filter(event => event.module === 'editor').map(event => event.action), ['returned_to_a']);
      assert.equal(returned.metadata.coverage.accountIsolated, true);

      // The stale page need never observe or collect while B is current.
      await switchTo(switching, usernames[1]);
      await switchTo(switching, usernames[0]);
      const skippedB = await download(fresh);
      const diskAfterSkippedB = await disk(fresh);
      assert.equal(skippedB.metadata.coverage.accountIsolated, false);
      assert.equal(skippedB.events.length, 0);
      assert.equal(diskAfterSkippedB.fence?.owner, actor === 'legacy' ? undefined : String(accountA));
      assert.notEqual(diskAfterSkippedB.fence?.epoch, diskReturned.fence.epoch);

      assert.equal(await switchTo(switching, null), null);
      const afterLogout = await download(fresh);
      const diskAfterLogout = await disk(fresh);
      assert.equal(afterLogout.metadata.coverage.accountIsolated, false);
      assert.equal(afterLogout.events.length, 0);
      assert.equal(diskAfterLogout.fence?.owner, actor === 'legacy' ? undefined : 'anonymous');
      assert(!diskAfterLogout.rows.some(row => row.event.module === 'editor'));
      const next = await open(false);
      await switchTo(next, usernames[0]);
      await context.clearCookies({ name: 'sessionid' });
      const afterExpiry = await next.evaluate(async () => {
        const { user } = await accountApi.session();
        await recorder.identify(user?.id ?? null);
        return user;
      });
      assert.equal(afterExpiry, null);
      assert.equal((await disk(next)).fence.owner, 'anonymous');
      assert.deepEqual(errors, []);
      evidence.push({ channel, actor, initial, before, atB, diskAtB, stillStale, returned, diskReturned, skippedB, diskAfterSkippedB, afterLogout, diskAfterLogout, rejectedOldWrite });
      console.log(JSON.stringify({ channel, actor, oldFenceRejected: true, returnRotated: true, skippedBIsolated: true, logoutIsolated: true, organizationFiltered: true, sessionExpiryObserved: true }));
    } finally { await context.close(); }
  }
  const observations = [];
  for (const delayed of [false, true]) for (const consumeResponse of [false, true]) {
    const { before, after, beforeDisk, afterDisk, ...summary } = await checkDelayedSession(delayed, consumeResponse);
    observations.push({ ...summary, before, after, beforeDisk, afterDisk });
    console.log(JSON.stringify(summary));
  }
  if (process.env.AUDIT_OUTPUT) writeFileSync(process.env.AUDIT_OUTPUT, JSON.stringify({ browser: browser.version(), evidence, observations }, null, 2));
} finally { await browser.close(); }
