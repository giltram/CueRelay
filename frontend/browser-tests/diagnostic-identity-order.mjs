import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { chromium, request } from 'playwright';
import { serveLegacyDiagnostics } from './batch-diagnostics-legacy.mjs';

const origin = new URL(process.env.DIAGNOSTICS_URL || 'http://127.0.0.1:58344').origin;
const accountA = process.env.DIAGNOSTICS_TEST_ACCOUNT_A;
const accountB = process.env.DIAGNOSTICS_TEST_ACCOUNT_B;
const password = process.env.DIAGNOSTICS_TEST_PASSWORD;
const testDatabase = process.env.DIAGNOSTICS_TEST_SQLITE;
assert(accountA && accountB && accountA !== accountB && password, 'Supply two disposable Django accounts.');
assert.equal(new URL(origin).hostname, '127.0.0.1');
assert(testDatabase, 'Set DIAGNOSTICS_TEST_SQLITE to the disposable Django database.');
const databasePath = realpathSync(testDatabase);
assert(/^\/(?:private\/)?tmp\//.test(databasePath), 'Supply a disposable local SQLite database.');
const generation = 'cuerelay_diagnostic_generation';
const legacyIdentity = 'cuerelay_diagnostic_identity';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let failures = 0;

async function scenario(name, run, { notices = false } = {}) {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    await context.route('**/identity-order', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Identity order</title>' }));
    await context.addInitScript(notices => {
      Object.defineProperty(window, 'cookieStore', { value: undefined });
      if (!notices) Object.defineProperty(window, 'BroadcastChannel', { value: undefined });
    }, notices);
    await run(context);
    console.log(`PASS ${name}`);
  } catch (error) {
    failures++;
    console.error(`FAIL ${name}`, error);
  } finally { await context.close(); }
}

async function open(context, { frozen = false, storage = true, notices = true } = {}) {
  const page = await context.newPage();
  await page.goto(`${origin}/identity-order`);
  await page.evaluate(async ({ frozen, storage, notices }) => {
    if (!storage) Object.defineProperty(window, 'indexedDB', { value: undefined });
    if (!notices) Object.defineProperty(window, 'BroadcastChannel', { value: undefined });
    const { diagnostics, startDiagnostics, provideAccountStatus } = await import(
      frozen ? '/legacy-v4/diagnostics/index.ts' : '/src/diagnostics/index.ts');
    startDiagnostics();
    window.recorder = diagnostics;
    window.acceptIdentity = user => {
      accountApi.expectUser(user?.id ?? null);
      if (user) provideAccountStatus(user.id, () => ({ ...user, organization: null }));
    };
    if (!frozen) {
      const { createAccountApi } = await import('/src/account-ui/api.ts');
      window.accountApi = createAccountApi(() => {});
      window.downloadReport = (await import('/src/diagnostics/export.ts')).downloadDiagnostics;
    }
  }, { frozen, storage, notices });
  return page;
}
const observe = page => page.evaluate(async () => {
  try { const { user } = await accountApi.session(); acceptIdentity(user); return user; }
  catch (error) { if (error.code) return error.code; throw error; }
});
const transition = (page, username) => page.evaluate(async ({ username, password }) => {
  try {
    const { user } = await (username === null ? accountApi.request('/auth/logout', 'POST', {}) : accountApi.signIn(username, password));
    acceptIdentity(user);
    return user;
  } catch (error) { if (error.code) return error.code; throw error; }
}, { username, password });
const djangoUser = page => page.evaluate(async () => {
  const response = await fetch('/api/auth/me');
  return response.ok ? (await response.json()).user.username : response.status;
});
const cookie = async (context, name) => (await context.cookies(origin)).find(item => item.name === name);
const edit = (page, action) => page.evaluate(action => recorder.record('editor', action, 'changed', { count: 1 }), action);
const editor = events => events.filter(event => event.module === 'editor').map(event => event.action);

async function disk(page) {
  return page.evaluate(async () => {
    const result = request => new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const db = await result(indexedDB.open('cuerelay-diagnostics-v1'));
    try {
      const transaction = db.transaction(['control', 'events']);
      const [fence, rows] = await Promise.all([
        result(transaction.objectStore('control').get('active')), result(transaction.objectStore('events').getAll()),
      ]);
      return { fence, rows };
    } finally { db.close(); }
  });
}
async function download(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => downloadReport())]);
  return JSON.parse(readFileSync(await file.path(), 'utf8'));
}
async function signIn(page) {
  assert.equal(await observe(page), null);
  const user = await transition(page, accountA);
  assert.equal(user.username, accountA);
  await edit(page, 'a_before_expiry');
  assert.deepEqual(editor((await download(page)).events), ['a_before_expiry']);
  return user;
}
async function gateJson(page, endpoint) {
  await page.evaluate(endpoint => {
    const read = Response.prototype.json;
    Response.prototype.json = async function () {
      const value = await read.call(this);
      if (this.url.endsWith(`/auth/${endpoint}`)) {
        Response.prototype.json = read;
        await new Promise(resolve => { window.releaseBody = resolve; });
      }
      return value;
    };
  }, endpoint);
}
async function gateStorage(page) {
  await page.evaluate(async () => {
    const { IndexedDiagnosticStorage } = await import('/src/diagnostics/storage.ts');
    const identify = IndexedDiagnosticStorage.prototype.identify;
    IndexedDiagnosticStorage.prototype.identify = async function (...args) {
      IndexedDiagnosticStorage.prototype.identify = identify;
      await new Promise(resolve => { window.releaseStorage = resolve; });
      return identify.apply(this, args);
    };
  });
}

async function beginLegacyTransition(page, username) {
  await page.evaluate(() => {
    const get = Headers.prototype.get;
    Headers.prototype.get = function (name) {
      if (name.toLowerCase() !== 'x-cuerelay-diagnostic-generation') return get.call(this, name);
      Headers.prototype.get = get;
      return null;
    };
    delete window.releaseBody;
  });
  await gateJson(page, username === null ? 'logout' : 'login');
  const pending = transition(page, username);
  await page.waitForFunction(() => window.releaseBody);
  // Keep Django's real HttpOnly session and CSRF behavior while modeling a
  // deployment that does not send the diagnostic generation cookie or header.
  await page.context().clearCookies({ name: generation });
  return { pending, release: () => page.evaluate(() => window.releaseBody()) };
}

try {
  for (const variant of ['same-page', 'notified', 'fresh-without-notices', 'queued-storage', 'queued-notified', 'queued-new-generation']) {
    await scenario(`passive observation: ${variant}`, async context => {
      const current = await open(context);
      const userA = await signIn(current);
      const original = (await disk(current)).fence;
      const old = variant === 'same-page' ? current : await open(context);
      const notified = variant.endsWith('notified');
      if (notified) assert.equal((await observe(old)).id, userA.id);
      const queued = variant.startsWith('queued-');
      if (queued) await gateStorage(old);
      else await gateJson(old, 'session');
      const pending = observe(old);
      await old.waitForFunction(queued => queued ? window.releaseStorage : window.releaseBody, queued);
      const oldScope = await old.evaluate(() => recorder.scope());
      const rotated = variant === 'queued-new-generation';
      await context.clearCookies({ name: 'sessionid' });
      const accepted = rotated ? await transition(current, accountB) : await observe(current);
      assert.equal(accepted?.username ?? null, rotated ? accountB : null);
      await edit(current, 'winning_identity');
      assert.deepEqual(editor((await download(current)).events), ['winning_identity']);
      const before = await disk(current);
      assert.equal(before.fence.owner, rotated ? String(accepted.id) : 'anonymous');
      assert.notEqual(before.fence.epoch, original.epoch);
      assert.equal(before.fence.browserEpoch === original.browserEpoch, !rotated);
      if (notified) await old.waitForFunction(scope => recorder.scope() !== scope, oldScope);
      await old.evaluate(queued => { (queued ? window.releaseStorage : window.releaseBody)(); }, queued);
      assert.equal(await pending, 'request_superseded');
      await old.evaluate(scope => recorder.record('editor', 'stale_observation', 'changed', { count: 1 }, scope), oldScope);
      if (old !== current) await edit(old, 'attempt_after_invalidation');
      const report = await download(old);
      assert.deepEqual(editor(report.events), variant === 'same-page' ? ['winning_identity'] : []);
      assert.equal(report.metadata.coverage.accountIsolated, variant === 'same-page');
      assert.equal(await djangoUser(old), rotated ? accountB : 401);
      assert.deepEqual((await disk(current)).fence, before.fence);
      assert.deepEqual(editor((await disk(current)).rows.map(row => row.event)), ['winning_identity']);
    }, { notices: variant.endsWith('notified') });
  }

  await scenario('pending control mutations roll back when generation changes inside the transaction', async context => {
    const old = await open(context), winner = await open(context);
    await signIn(old);
    const before = await disk(old);
    await context.clearCookies({ name: 'sessionid' });
    await old.evaluate(generation => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        const request = put.call(this, value, key);
        if (this.name === 'control' && key === 'active' && value.owner === 'anonymous') {
          IDBObjectStore.prototype.put = put;
          // Hold the browser's next generation at the boundary between the
          // queued clear/put and the transaction's final validation.
          Object.defineProperty(document, 'cookie', { configurable: true, value: `${generation}=${'8'.repeat(32)}` });
          window.generationChangedDuringWrite = true;
        }
        return request;
      };
    }, generation);
    assert.equal(await observe(old), 'request_superseded');
    assert.equal(await old.evaluate(() => window.generationChangedDuringWrite), true);
    await old.evaluate(() => Reflect.deleteProperty(document, 'cookie'));
    assert.deepEqual(await disk(old), before);
    assert.equal(await djangoUser(winner), 401);
    assert.equal(await observe(winner), null);
    assert.equal((await disk(winner)).fence.owner, 'anonymous');
    assert.deepEqual(editor((await download(old)).events), []);
  });

  await scenario('pending edit writes and export roll back when expiry is signaled inside the batch', async context => {
    const old = await open(context), observer = await open(context, { storage: false });
    await signIn(old);
    const before = await disk(old);
    await context.clearCookies({ name: 'sessionid' });
    assert.equal(await observe(observer), null);
    assert.equal(await djangoUser(old), 401);
    await edit(old, 'a_pending_at_expiry');
    await old.evaluate(() => {
      const next = IDBCursor.prototype.continue;
      IDBCursor.prototype.continue = function (...args) {
        if (this.source.name === 'events') {
          IDBCursor.prototype.continue = next;
          recorder.invalidate({ owner: 'anonymous', epoch: 'memory' });
          window.expiryArrivedDuringBatch = true;
        }
        return next.apply(this, args);
      };
    });
    const report = await download(old);
    assert.equal(await old.evaluate(() => window.expiryArrivedDuringBatch), true);
    assert.equal(report.metadata.coverage.accountIsolated, false);
    assert.deepEqual(editor(report.events), []);
    assert.deepEqual(await disk(old), before);
  });

  for (const notices of [false, true]) {
    await scenario(`reconfirmed anonymous identity rejects an old account body, broadcast: ${notices}`, async context => {
      const current = await open(context), old = await open(context, { storage: !notices });
      assert.equal(await observe(current), null);
      const before = await disk(current);
      // Model a pre-upgrade login that did not hand this page a diagnostic generation.
      const status = await current.evaluate(async ({ username, password }) => {
        const csrf = document.cookie.split('; ').find(value => value.startsWith('csrftoken=')).slice(10);
        const response = await fetch('/api/auth/login', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
          body: JSON.stringify({ username, password }),
        });
        return response.status;
      }, { username: accountA, password });
      assert.equal(status, 200);
      await context.clearCookies({ name: generation });
      assert.equal(await djangoUser(old), accountA);
      await gateJson(old, 'session');
      const pending = observe(old);
      await old.waitForFunction(() => window.releaseBody);
      await old.evaluate(() => {
        if (!window.BroadcastChannel) return;
        window.identityProbe = new BroadcastChannel('cuerelay-diagnostics-identity-v1');
        identityProbe.onmessage = ({ data }) => { if (data.owner === 'anonymous') window.anonymousReconfirmed = true; };
      });
      await context.clearCookies({ name: 'sessionid' });
      assert.equal(await observe(current), null);
      assert.equal((await disk(current)).fence.epoch, before.fence.epoch);
      if (notices) await old.waitForFunction(() => window.anonymousReconfirmed);
      await old.evaluate(() => window.releaseBody());
      assert.equal(await pending, 'request_superseded');
      assert.equal(await djangoUser(old), 401);
      assert.equal((await disk(current)).fence.owner, 'anonymous');
      assert.deepEqual(editor((await download(old)).events), []);
    }, { notices });
  }

  for (const variant of ['frozen-broadcast', 'current-broadcast', 'sender-without-broadcast']) {
    await scenario(`passive expiry with one failed store: ${variant}`, async context => {
      const current = await open(context);
      const userA = await signIn(current);
      const before = (await disk(current)).fence;
      const frozen = variant === 'frozen-broadcast', reachesPeer = variant !== 'sender-without-broadcast';
      if (frozen) await serveLegacyDiagnostics(context);
      const other = await open(context, { frozen, storage: frozen, notices: reachesPeer });
      const frozenObserve = () => other.evaluate(async () => {
        const { user } = await (await fetch('/api/auth/session')).json();
        await recorder.identify(user?.id ?? null);
        return user;
      });
      assert.equal((await (frozen ? frozenObserve() : observe(other))).id, userA.id);
      assert.deepEqual(editor((await download(current)).events), ['a_before_expiry']);
      assert.deepEqual((await disk(current)).fence, before);
      await current.evaluate(() => {
        window.identityProbe = new BroadcastChannel('cuerelay-diagnostics-identity-v1');
        identityProbe.onmessage = ({ data }) => { if (data.owner === 'anonymous') window.expiryNotice = data; };
      });
      await context.clearCookies({ name: 'sessionid' });
      assert.equal(await (frozen ? frozenObserve() : observe(other)), null);
      assert.equal(await djangoUser(current), 401);
      if (reachesPeer) {
        await current.waitForFunction(() => window.expiryNotice);
        const notice = await current.evaluate(() => expiryNotice);
        assert.equal(notice.epoch, 'memory');
        assert.equal('browserEpoch' in notice, !frozen);
      } else {
        const local = await download(other);
        assert.equal(local.metadata.coverage.accountIsolated, false);
        assert.deepEqual(editor(local.events), []);
      }
      const report = await download(current);
      assert.equal(report.metadata.coverage.accountIsolated, !reachesPeer);
      assert.deepEqual(editor(report.events), reachesPeer ? [] : ['a_before_expiry']);
      assert.equal(report.environment.account?.id ?? null, reachesPeer ? null : userA.id);
      assert.deepEqual((await disk(current)).fence, before);
      assert.equal(await observe(current), null);
      assert.equal((await disk(current)).fence.owner, 'anonymous');
      assert.deepEqual(editor((await download(current)).events), []);
    }, { notices: true });
  }

  for (const notices of [true, false]) {
    await scenario(`delayed observations with both stores unavailable, broadcast: ${notices}`, async context => {
      const old = await open(context, { storage: false });
      const current = await open(context, { storage: false });
      assert.equal(await observe(current), null);
      const userA = await transition(current, accountA);
      assert.equal(userA.username, accountA);
      assert.equal((await observe(old)).id, userA.id);
      await edit(old, 'a_memory_before_expiry');
      assert.deepEqual(editor((await download(old)).events), notices ? ['a_memory_before_expiry'] : []);
      await gateJson(old, 'session');
      const pending = observe(old);
      await old.waitForFunction(() => window.releaseBody);
      const scope = await old.evaluate(() => recorder.scope());
      await context.clearCookies({ name: 'sessionid' });
      assert.equal(await observe(current), null);
      if (notices) await old.waitForFunction(scope => recorder.scope() !== scope, scope);
      await old.evaluate(() => window.releaseBody());
      const result = await pending;
      assert.equal(notices ? result : result.id, notices ? 'request_superseded' : userA.id);
      assert.equal(await djangoUser(old), 401);
      const report = await download(old);
      assert.equal(report.metadata.coverage.accountIsolated, false);
      assert.equal(report.environment.account, null);
      assert.deepEqual(editor(report.events), []);
    }, { notices });
  }

  for (const endpoint of ['login', 'logout']) for (const marker of ['present', 'missing', 'unavailable', 'legacy-only']) {
    await scenario(`explicit ${endpoint} body after account B: ${marker}`, async context => {
      const old = await open(context), current = await open(context);
      if (endpoint === 'logout') await signIn(old);
      else assert.equal(await observe(old), null);
      await gateJson(old, endpoint);
      const pending = transition(old, endpoint === 'login' ? accountA : null);
      await old.waitForFunction(() => window.releaseBody);
      const markerA = await cookie(context, generation);
      assert.match(markerA.value, /^[0-9a-f]{32}$/);
      const userB = await transition(current, accountB);
      assert.equal(userB.username, accountB);
      await edit(current, 'b_after_login');
      assert.deepEqual(editor((await download(current)).events), ['b_after_login']);
      const before = await disk(current);
      const markerB = await cookie(context, generation);
      assert.notEqual(markerB.value, markerA.value);
      if (marker === 'missing' || marker === 'legacy-only') await context.clearCookies({ name: generation });
      if (marker === 'legacy-only') await context.addCookies([{ name: legacyIdentity, value: `999.${markerA.value}`, url: origin }]);
      if (marker === 'unavailable') await old.evaluate(() => {
        Object.defineProperty(document, 'cookie', { configurable: true, get() { throw new DOMException('Unavailable', 'SecurityError'); } });
      });
      await old.evaluate(() => window.releaseBody());
      assert.equal(await pending, 'request_superseded');
      const stale = await download(old);
      assert.deepEqual(editor(stale.events), []);
      assert.equal(stale.environment.account, null);
      assert.deepEqual(await disk(current), before);
      if (marker === 'missing' || marker === 'legacy-only') await context.addCookies([markerB]);
      assert.equal(await djangoUser(current), accountB);
      assert.deepEqual(editor((await download(current)).events), ['b_after_login']);
    });
  }

  for (const variant of ['login', 'logout', 'queued-confirmation']) {
    await scenario(`headerless transition after account B: ${variant}`, async context => {
      const old = await open(context), current = await open(context);
      assert.equal(await observe(old), null);
      if (variant === 'logout') {
        const initial = await beginLegacyTransition(old, accountA);
        await initial.release();
        assert.equal((await initial.pending).username, accountA);
      }

      const stale = await beginLegacyTransition(old, variant === 'logout' ? null : accountA);
      if (variant === 'queued-confirmation') {
        await gateStorage(old);
        await stale.release();
        await old.waitForFunction(() => window.releaseStorage);
      }
      const winner = await beginLegacyTransition(current, accountB);
      await winner.release();
      const userB = await winner.pending;
      assert.equal(userB.username, accountB);
      assert.equal(await cookie(context, generation), undefined);
      await edit(current, 'b_after_headerless_login');
      assert.deepEqual(editor((await download(current)).events), ['b_after_headerless_login']);
      const before = await disk(current);

      if (variant === 'queued-confirmation') await old.evaluate(() => window.releaseStorage());
      else await stale.release();
      assert.equal(await stale.pending, 'request_superseded');
      assert.deepEqual(await disk(current), before);
      assert.equal(await djangoUser(old), accountB);

      const logout = await beginLegacyTransition(current, null);
      await logout.release();
      assert.equal(await logout.pending, null);
      assert.equal(await djangoUser(current), 401);
      assert.equal((await disk(current)).fence.owner, 'anonymous');
    });
  }

  await scenario('a delayed login cannot reclaim a generation with confirmed passive expiry', async context => {
    const old = await open(context), current = await open(context);
    assert.equal(await observe(old), null);
    await gateJson(old, 'login');
    const pending = transition(old, accountA);
    await old.waitForFunction(() => window.releaseBody);
    assert.equal(await djangoUser(current), accountA);
    const marker = await cookie(context, generation);
    await context.clearCookies({ name: 'sessionid' });
    assert.equal(await observe(current), null);
    await edit(current, 'current_anonymous');
    assert.deepEqual(editor((await download(current)).events), ['current_anonymous']);
    const before = await disk(current);
    await old.evaluate(() => window.releaseBody());
    assert.equal(await pending, 'request_superseded');
    assert.equal(await djangoUser(current), 401);
    assert.equal((await cookie(context, generation)).value, marker.value);
    assert.deepEqual(await disk(current), before);
    assert.deepEqual(editor((await download(old)).events), []);
  });

  for (const mode of ['legacy', 'missing', 'both']) {
    await scenario(`already authenticated during upgrade: ${mode}`, async context => {
      const first = await open(context), userA = await signIn(first);
      const current = await cookie(context, generation);
      if (mode !== 'both') await context.clearCookies({ name: generation });
      if (mode !== 'missing') {
        await context.addCookies([{ name: legacyIdentity, value: `999.${mode === 'both' ? 'b'.repeat(32) : current.value}`, url: origin }]);
      }
      const reopened = await open(context);
      assert.equal((await observe(reopened)).id, userA.id);
      if (mode !== 'missing') assert.deepEqual(editor((await download(reopened)).events), ['a_before_expiry']);
      await edit(reopened, 'a_after_upgrade');
      assert(editor((await download(reopened)).events).includes('a_after_upgrade'));
      const peer = await open(context);
      assert.equal((await observe(peer)).id, userA.id);
      assert(editor((await download(peer)).events).includes('a_after_upgrade'));
      assert.equal(await transition(peer, null), null);
      assert.equal(await djangoUser(peer), 401);
      assert.equal(await cookie(context, legacyIdentity), undefined);
      assert.notEqual((await cookie(context, generation)).value, current.value);
    });
  }

  for (const cause of ['removed', 'expired-in-django']) for (const consumed of [false, true]) {
    await scenario(`late Django session headers: ${cause}, body consumed: ${consumed}`, async context => {
      const old = await open(context), current = await open(context);
      await signIn(old);
      const sessionA = await cookie(context, 'sessionid');
      if (cause === 'removed') await context.clearCookies({ name: 'sessionid' });
      else {
        const db = new DatabaseSync(databasePath);
        try {
          assert.equal(db.prepare('UPDATE django_session SET expire_date = ? WHERE session_key = ?').run('2000-01-01', sessionA.value).changes, 1);
        } finally { db.close(); }
        assert.equal((await cookie(context, 'sessionid')).value, sessionA.value);
      }

      const upstream = await request.newContext({ storageState: await context.storageState() });
      const received = Promise.withResolvers(), delivery = Promise.withResolvers();
      try {
        await old.route('**/api/auth/session', async route => {
          try {
            const response = await upstream.get(route.request().url());
            received.resolve({ user: (await response.json()).user, headers: response.headersArray() });
            await delivery.promise;
            await route.fulfill({ response });
          } catch (error) { received.reject(error); await route.abort(); }
        }, { times: 1 });
        const pending = consumed ? observe(old) : old.evaluate(async () => { await (await fetch('/api/auth/session')).text(); return 'ignored'; });
        const result = await received.promise;
        const setCookies = result.headers.filter(({ name }) => name.toLowerCase() === 'set-cookie').map(({ value }) => value.split('=')[0]);
        assert.equal(result.user, null);
        const userB = await transition(current, accountB);
        assert.equal(userB.username, accountB);
        await edit(current, 'b_after_late_headers');
        assert.deepEqual(editor((await download(current)).events), ['b_after_late_headers']);
        const before = await disk(current);
        const sessionB = await cookie(context, 'sessionid');
        const markerB = await cookie(context, generation);
        assert.equal(await djangoUser(current), accountB);
        delivery.resolve();
        assert.equal(await pending, consumed ? 'request_superseded' : 'ignored');
        assert(!setCookies.some(name => [generation, legacyIdentity, 'sessionid'].includes(name)), setCookies.join(', '));
        assert.equal((await cookie(context, 'sessionid')).value, sessionB.value);
        assert.equal((await cookie(context, generation)).value, markerB.value);
        assert.equal(await djangoUser(current), accountB);
        assert.deepEqual(await disk(current), before);
        const denied = await current.evaluate(async () => {
          const response = await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
          return { status: response.status, code: (await response.json()).error?.code };
        });
        assert.deepEqual(denied, { status: 403, code: 'csrf_failed' });
        assert.equal((await observe(current)).id, userB.id);
        const reconfirmed = (await disk(current)).fence;
        assert.equal(reconfirmed.owner, before.fence.owner);
        assert.equal(reconfirmed.epoch, before.fence.epoch);
        assert.notEqual(reconfirmed.confirmation, before.fence.confirmation);
        assert.deepEqual(editor((await download(current)).events), ['b_after_late_headers']);
        assert.equal(await transition(current, null), null);
        assert.equal(await cookie(context, 'sessionid'), undefined);
      } finally { delivery.resolve(); await upstream.dispose(); }
    });
  }
} finally {
  console.log(`Chrome ${browser.version()}`);
  await browser.close();
  if (failures) process.exitCode = 1;
}
