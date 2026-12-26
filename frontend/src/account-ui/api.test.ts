import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccountApi, createDefaultSettings, ApiError, type AccountApi } from './api';
import { diagnostics } from '../diagnostics';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

describe('session API boundary', () => {
  let client: AccountApi;
  const expired = vi.fn();
  beforeEach(() => {
    expired.mockReset(); client = createAccountApi(expired);
    vi.stubGlobal('document', { cookie: 'csrftoken=rotated-token' });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it('sends the current CSRF cookie and expected account without storing a session id', async () => {
    client.expectUser(7);
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ user: { id: 7 } }) });
    vi.stubGlobal('fetch', fetch);
    await client.request('/me/settings', 'PATCH', { shortcut_overrides: {} });
    expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: 'same-origin', cache: 'no-store',
      headers: { 'x-csrftoken': 'rotated-token', 'x-cuerelay-user': '7' } });
  });
  it.each(['permission_denied', 'csrf_failed'])('does not expire a session for %s', async code => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: { code, message: code } }) }));
    await expect(client.request('/organizations/1')).rejects.toBeInstanceOf(ApiError);
    expect(expired).not.toHaveBeenCalled();
  });
  it.each(['authentication_required', 'account_changed'])('requests reauthentication for %s', async code => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: { code, message: code } }) }));
    await expect(client.request('/organizations')).rejects.toThrow(code);
    expect(expired).toHaveBeenCalledOnce();
  });
  it('discards asynchronous responses from a previous account context', async () => {
    client.expectUser(1);
    let resolve!: (value: unknown) => void;
    vi.stubGlobal('fetch', () => new Promise(done => { resolve = done; }));
    const pending = client.request('/me/settings');
    client.expectUser(2);
    resolve({ ok: true, json: async () => ({ shortcut_overrides: { commit: [] } }) });
    await expect(pending).rejects.toMatchObject({ code: 'request_superseded' });
  });
  it('keeps a headerless login in flight through confirmation and excludes background observations', async () => {
    const identify = vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    const snapshot = { fence: { owner: 'anonymous', epoch: 'previous' } };
    vi.spyOn(diagnostics, 'readIdentity').mockResolvedValue(snapshot);
    vi.spyOn(diagnostics, 'scope').mockReturnValue(0);
    const change = deferred<unknown>(), session = deferred<unknown>(), started = deferred<void>();
    const fetch = vi.fn((path: string) => {
      if (path.endsWith('/auth/login')) return change.promise;
      started.resolve();
      return session.promise;
    });
    vi.stubGlobal('fetch', fetch);
    const login = client.signIn('admin', 'test-password');
    await expect(client.session()).rejects.toMatchObject({ code: 'request_superseded' });
    change.resolve({ ok: true, json: async () => ({ user: { id: 1 } }) });
    await started.promise;
    await expect(client.session()).rejects.toMatchObject({ code: 'request_superseded' });
    expect(identify).not.toHaveBeenCalled();
    session.resolve({ ok: true, json: async () => ({ user: { id: 1 } }) });
    await expect(login).resolves.toEqual({ user: { id: 1 } });
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(['/api/auth/login', '/api/auth/session']);
    expect(identify).toHaveBeenCalledExactlyOnceWith(1, expect.objectContaining({ binding: { observation: snapshot } }));
  });
  it('accepts a tagged login without a follow-up and rejects an earlier session observation', async () => {
    const generation = 'a'.repeat(32);
    vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    vi.spyOn(diagnostics, 'scope').mockReturnValue(0);
    let resolveSession!: (value: unknown) => void;
    const started = deferred<void>();
    const fetch = vi.fn((path: string) => path.endsWith('/auth/session')
      ? new Promise(done => { resolveSession = done; started.resolve(); })
      : Promise.resolve({ ok: true, headers: new Headers({ 'X-CueRelay-Diagnostic-Generation': generation }), json: async () => ({ user: { id: 1 } }) }));
    vi.stubGlobal('fetch', fetch);
    const observation = client.session().catch(reason => reason);
    await started.promise;
    vi.stubGlobal('document', { cookie: `csrftoken=rotated-token; cuerelay_diagnostic_generation=${generation}` });
    await client.signIn('admin', 'test-password');
    resolveSession({ ok: true, json: async () => ({ user: null }) });
    expect(await observation).toMatchObject({ code: 'request_superseded' });
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(['/api/auth/session', '/api/auth/login']);
    expect(diagnostics.identify).toHaveBeenCalledExactlyOnceWith(1,
      expect.objectContaining({ browserEpoch: `session-${generation}`, binding: { transition: true } }));
  });
  it('rejects an explicit login response whose generation was replaced before JSON was read', async () => {
    const oldGeneration = 'a'.repeat(32), currentGeneration = 'b'.repeat(32);
    const body = deferred<unknown>(), reading = deferred<void>();
    const cookie = { cookie: `cuerelay_diagnostic_generation=${oldGeneration}` };
    vi.stubGlobal('document', cookie);
    vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true,
      headers: new Headers({ 'X-CueRelay-Diagnostic-Generation': oldGeneration }),
      json: () => { reading.resolve(); return body.promise; },
    }));
    const login = client.signIn('admin', 'test-password');
    await reading.promise;
    cookie.cookie = `cuerelay_diagnostic_generation=${currentGeneration}`;
    body.resolve({ user: { id: 1 } });
    await expect(login).rejects.toMatchObject({ code: 'request_superseded' });
    expect(diagnostics.identify).not.toHaveBeenCalled();
  });
  it.each(['login', 'logout'])('rejects a late headerless %s before it can write any identity', async endpoint => {
    const changeBody = deferred<unknown>(), reading = deferred<void>();
    const snapshot = { fence: { owner: '2', epoch: 'winner' } };
    const readIdentity = vi.spyOn(diagnostics, 'readIdentity').mockResolvedValue(snapshot);
    const identify = vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    const fetch = vi.fn((path: string) => Promise.resolve({ ok: true,
      json: path.endsWith('/auth/session') ? async () => ({ user: { id: 2 } }) : () => { reading.resolve(); return changeBody.promise; },
    }));
    vi.stubGlobal('fetch', fetch);
    const pending = client.request(`/auth/${endpoint}`, 'POST', {});
    await reading.promise;
    changeBody.resolve({ user: endpoint === 'login' ? { id: 1 } : null });
    await expect(pending).rejects.toMatchObject({ code: 'request_superseded' });
    expect(readIdentity).toHaveBeenCalledOnce();
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([`/api/auth/${endpoint}`, '/api/auth/session']);
    expect(identify).not.toHaveBeenCalled();
  });
  it('accepts a headerless logout after a fresh anonymous session with no shared snapshot', async () => {
    client.expectUser(1);
    vi.spyOn(diagnostics, 'readIdentity').mockResolvedValue(undefined);
    const identify = vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ user: null }) });
    vi.stubGlobal('fetch', fetch);
    await expect(client.request('/auth/logout', 'POST', {})).resolves.toEqual({ user: null });
    expect(fetch.mock.calls[0][1].headers).toMatchObject({ 'x-cuerelay-user': '1' });
    expect(fetch.mock.calls[1][1].headers).not.toHaveProperty('x-cuerelay-user');
    expect(identify).toHaveBeenCalledExactlyOnceWith(null, expect.objectContaining({ memoryOnly: true, binding: undefined }));
  });
  it('rejects headerless confirmation if the cookie changes while reading the new session body', async () => {
    const body = deferred<unknown>(), reading = deferred<void>();
    const identify = vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ user: { id: 1 } }) })
      .mockResolvedValueOnce({ ok: true, json: () => { reading.resolve(); return body.promise; } }));
    const pending = client.signIn('admin', 'test-password');
    await reading.promise;
    vi.stubGlobal('document', { cookie: `cuerelay_diagnostic_generation=${'b'.repeat(32)}` });
    body.resolve({ user: { id: 1 } });
    await expect(pending).rejects.toMatchObject({ code: 'request_superseded' });
    expect(identify).not.toHaveBeenCalled();
  });
  it.each([
    ['authentication_required', 'session'], ['account_changed', 'session'],
    ['authentication_required', 'login'], ['account_changed', 'login'],
  ])('ignores stale %s after a successful same-account %s', async (code, confirmation) => {
    client.expectUser(1);
    vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    vi.spyOn(diagnostics, 'scope').mockReturnValue(0);
    const pending = deferred<unknown>();
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => pending.promise)
      .mockResolvedValue({ ok: true, json: async () => ({ user: { id: 1 } }) }));
    const request = client.request('/organizations').catch(reason => reason);
    if (confirmation === 'session') await client.session();
    else await client.signIn('admin', 'test-password');
    pending.resolve({ ok: false, json: async () => ({ error: { code, message: code } }) });
    expect(await request).toMatchObject({ code: 'request_superseded' });
    expect(expired).not.toHaveBeenCalled();
  });
  it.each(['authentication_required', 'account_changed'])('ignores stale session %s after a newer confirmed session', async code => {
    vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    vi.spyOn(diagnostics, 'scope').mockReturnValue(0);
    const pending = deferred<unknown>();
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => pending.promise)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ user: null }) }));
    const first = client.session().catch(reason => reason);
    await client.session();
    pending.resolve({ ok: false, json: async () => ({ error: { code, message: code } }) });
    expect(await first).toMatchObject({ code: 'request_superseded' });
    expect(expired).not.toHaveBeenCalled();
  });
  it('still expires when a newer identity check is only pending', async () => {
    vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    vi.spyOn(diagnostics, 'scope').mockReturnValue(0);
    const old = deferred<unknown>(), checking = deferred<unknown>();
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => old.promise).mockImplementationOnce(() => checking.promise));
    const request = client.request('/organizations').catch(reason => reason);
    const observation = client.session();
    old.resolve({ ok: false, json: async () => ({ error: { code: 'authentication_required', message: 'expired' } }) });
    expect(await request).toMatchObject({ code: 'authentication_required' });
    expect(expired).toHaveBeenCalledOnce();
    checking.resolve({ ok: true, json: async () => ({ user: null }) });
    await observation;
  });
  it('ignores expiration of a protected read started during a subsequently successful session check', async () => {
    vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    vi.spyOn(diagnostics, 'scope').mockReturnValue(0);
    const checking = deferred<unknown>(), reading = deferred<unknown>();
    vi.stubGlobal('fetch', vi.fn((path: string) => path.endsWith('/auth/session') ? checking.promise : reading.promise));
    const observation = client.session();
    const request = client.request('/organizations').catch(reason => reason);
    checking.resolve({ ok: true, json: async () => ({ user: null }) });
    await observation;
    reading.resolve({ ok: false, json: async () => ({ error: { code: 'authentication_required', message: 'expired' } }) });
    expect(await request).toMatchObject({ code: 'request_superseded' });
    expect(expired).not.toHaveBeenCalled();
  });
  it('still expires a request made after successful identity confirmation', async () => {
    vi.spyOn(diagnostics, 'identify').mockResolvedValue(true);
    vi.spyOn(diagnostics, 'scope').mockReturnValue(0);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ user: null }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: { code: 'authentication_required', message: 'expired' } }) }));
    await client.session();
    await expect(client.request('/organizations')).rejects.toMatchObject({ code: 'authentication_required' });
    expect(expired).toHaveBeenCalledOnce();
  });
  it.each(['response', 'network'])('resumes session checks after a failed login (%s)', async failure => {
    const fetch = vi.fn();
    if (failure === 'network') fetch.mockRejectedValueOnce(new Error('offline'));
    else fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ error: { code: 'invalid_credentials', message: '登录失败' } }) });
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ user: null }) });
    vi.stubGlobal('fetch', fetch);
    await expect(client.signIn('admin', 'test-password')).rejects.toBeInstanceOf(Error);
    await expect(client.session()).resolves.toEqual({ user: null });
  });
});

it('hides experimental auto timing in account defaults and resets', () => {
  const enabled = createDefaultSettings(); enabled.show_auto_timing = true;
  expect(createDefaultSettings().show_auto_timing).toBe(false);
});


it('resets slow audition preferences to the account default', () => {
  const custom = createDefaultSettings(); custom.slow_audition_rate = .5;
  expect(createDefaultSettings().slow_audition_rate).toBe(.75);
});
