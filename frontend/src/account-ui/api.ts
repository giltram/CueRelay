import { type MessageValue, describe, MessageError, messageFromWire } from '../contracts/messages';
import { diagnostics } from '../diagnostics';
import { browserDiagnosticEpoch, diagnosticEpoch } from '../diagnostics/browser-identity';
import { diagnosticFetch, responseRequestId } from '../diagnostics/http';
export interface User { id: number; username: string; is_dev: boolean }
export interface Organization { effective_permissions?: import('../contracts/permissions').EffectivePermissions; id: number; name: string; role: 'organizer' | 'member' | null; can_manage: boolean }
export interface Member { id: number; user_id: number; username: string; role: 'organizer' | 'member'; is_active: boolean }
export type Overrides = Partial<Record<import('../workspace-ui/timing-shortcuts').TimingShortcut, string[]>>;
export interface Settings { language_preference?: import('../i18n/registry').LanguagePreference; handbook_seen: boolean; show_keyframes: boolean; show_video_keyframes: boolean; mouse_sets_cue_boundary: boolean; shortcut_overrides: Overrides; audio_display_mode: import('../media/audio/analysis-types').AudioDisplayMode }
export const createDefaultSettings = (): Settings => ({ language_preference: 'system', handbook_seen: true, show_keyframes: true, show_video_keyframes: true, shortcut_overrides: {}, audio_display_mode: 'spectrum', mouse_sets_cue_boundary: true });
export class ApiError extends MessageError {
  constructor(public code: string, message: MessageValue, public requestId?: string) { super(message); }
}
export type AccountRequest = import('../contracts/http').JsonRequest;
export type AccountApi = ReturnType<typeof createAccountApi>;

const superseded = () => new ApiError('request_superseded', describe("accountUi.theAccountContextChangedPleaseTryAgain", "账号上下文已变更，请重试。"));

async function sessionObservation(identityCurrent: () => boolean, context = diagnostics.identityContext()) {
  const current = () => identityCurrent() && context.browserEpoch === browserDiagnosticEpoch();
  // The fence must describe the shared state before the observation goes out.
  const snapshot = await diagnostics.readIdentity();
  return { context, current, snapshot };
}

/** One explicit client per App; identity never lives in shared module state. */
export function createAccountApi(onExpired: () => void) {
  let expectedUser: number | null = null;
  let identitySequence = 0;
  let confirmedIdentitySequence = 0;
  let pendingIdentityChanges = 0;
  const request: AccountRequest = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    const observing = path === '/auth/session';
    const identityChange = path === '/auth/login' || path === '/auth/logout';
    // Passive observations must not invalidate an explicit login or logout.
    if (observing && pendingIdentityChanges > 0) throw superseded();
    // Read the CSRF token for protected writes. Session ID remains HttpOnly.
    const token = method === 'GET' ? '' : document.cookie.split('; ').find(value => value.startsWith('csrftoken='))?.slice(10) || '';
    const actor = expectedUser;
    const identityRequest = observing || identityChange;
    const identityVersion = identityRequest ? ++identitySequence : identitySequence;
    const confirmationAtStart = confirmedIdentitySequence;
    const context = identityRequest ? diagnostics.identityContext() : undefined;
    const protectedRequest = !observing && path !== '/auth/login';
    const identityCurrent = () => identityVersion === identitySequence &&
      (!(observing || protectedRequest) || actor === expectedUser);
    const headers: Record<string, string> = method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-CSRFToken': token };
    if (protectedRequest && actor !== null) headers['X-CueRelay-User'] = String(actor);
    if (identityChange) pendingIdentityChanges++;
    try {
      let observation = observing ? await sessionObservation(identityCurrent, context) : undefined;
      const response = await diagnosticFetch(`/api${path}`, {
        method, credentials: 'same-origin', cache: 'no-store', headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const value = await response.json();
      if (response.ok && context) {
        const userId = value.user?.id ?? null;
        const generation = identityChange ? response.headers?.get('X-CueRelay-Diagnostic-Generation') : null;
        const responseEpoch = generation == null ? undefined : diagnosticEpoch(generation);
        if (identityChange && generation == null) {
          // A legacy response can outlive a transition in another tab. Only a
          // fresh observation of this account may confirm it and touch the fence.
          if (!identityCurrent()) throw superseded();
          observation = await sessionObservation(identityCurrent);
          if (!observation.current()) throw superseded();
          const session = await diagnosticFetch('/api/auth/session', {
            method: 'GET', credentials: 'same-origin', cache: 'no-store',
          });
          if (!session.ok) throw superseded();
          const observedUser = (await session.json())?.user;
          const observedId = observedUser === null ? null : observedUser?.id;
          if (observedId !== userId || (userId === null && value.user !== null)) throw superseded();
        }
        const current = observation?.current ?? (() => identityCurrent() &&
          responseEpoch !== undefined && responseEpoch === browserDiagnosticEpoch(false));
        if (!current()) throw superseded();
        const snapshot = observation?.snapshot;
        const confirmed = await diagnostics.identify(userId, {
          context: observation?.context ?? context,
          browserEpoch: observation ? observation.context.browserEpoch : responseEpoch,
          current,
          binding: snapshot ? { observation: snapshot } : observation ? undefined : { transition: true },
          memoryOnly: !!observation && !snapshot,
        });
        if (!confirmed || !current()) throw superseded();
        confirmedIdentitySequence = identityVersion;
        diagnostics.record('account', path === '/auth/login' ? 'login' : path === '/auth/logout' ? 'logout' : 'session_observed', 'success');
      }
      if (protectedRequest && actor !== expectedUser) throw superseded();
      if (!response.ok) {
        const error = new ApiError(value.error?.code || 'request_failed', value.error ? messageFromWire(value.error) : describe("accountUi.requestFailed", "请求失败"), responseRequestId(response));
        if (['authentication_required', 'account_changed'].includes(error.code)) {
          // A later successful identity check supersedes an older expiration.
          // Merely starting a check does not hide a genuine authentication loss.
          if (confirmationAtStart < confirmedIdentitySequence) throw superseded();
          onExpired();
        }
        throw error;
      }
      return value as T;
    } finally {
      if (identityChange) pendingIdentityChanges--;
    }
  };
  return {
    request,
    expectUser: (id: number | null) => { expectedUser = id; },
    session: () => request<{ user: User | null }>('/auth/session'),
    signIn: (username: string, password: string) => request<{ user: User }>('/auth/login', 'POST', { username, password }),
  };
}
