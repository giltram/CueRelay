import { fitBatchEvent } from './batch';
import { fenceBrowserEpoch, sameFence } from './browser-identity';
import { diagnosticId } from './identifier';
import { BATCH_PROJECTION_VERSION, byteSize, LIMITS, type Context, type DiagnosticEvent, type EventData, type Fence, type Outcome, type StoredEvent } from './schema';
import { safeContext, safeData } from './safety';
import { FenceChanged, type DiagnosticStorage, type IdentityBinding, type IdentitySnapshot } from './storage';

const timeout = <T>(promise: Promise<T>) => new Promise<T>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('storage_timeout')), 2000);
  promise.then(resolve, reject).finally(() => clearTimeout(timer));
});
interface IdentityContext { browserEpoch: string | undefined; noticeRevision: number }
interface IdentityConfirmation {
  context: IdentityContext;
  browserEpoch: string | undefined;
  current: () => boolean;
  binding?: IdentityBinding;
  memoryOnly?: boolean;
}

export class DiagnosticRecorder {
  readonly tabId = diagnosticId();
  readonly sessionId = diagnosticId();
  private sequence = 0;
  private started = performance.now();
  private owner = 'pending';
  private version = 0;
  private fence?: Fence;
  private browserEpoch?: string;
  private ready = Promise.resolve(true);
  private identityAttempt = 0;
  private noticeRevision = 0;
  private noticeEpoch?: string;
  private noticeEpochStart = 0;
  private previousOwnerNotice = 0;
  private peerOwner?: string;
  private memory: StoredEvent[] = [];
  private bytes = 0;
  private dirty = new Set<string>();
  private timer?: ReturnType<typeof setTimeout>;
  private flushing?: Promise<void>;
  private coordinationAvailable = false;
  private isolationUnverified = true;
  private context: Context = { page: 'unknown' };
  private flushers = new Set<() => void>();
  private blocked = false;
  private storageFailed = false;
  private storageFailure: string | null = null;
  private evicted = 0;
  private truncated = 0;
  constructor(private storage: DiagnosticStorage, private notify: (fence: Fence) => void = () => {},
    private readBrowserEpoch: () => string | undefined = () => undefined) {
    this.browserEpoch = readBrowserEpoch();
  }
  setCoordinationAvailable(available: boolean) { this.coordinationAvailable = available; }
  scope() { return this.version; }
  identityContext(): IdentityContext {
    return { browserEpoch: this.readBrowserEpoch(), noticeRevision: this.noticeRevision };
  }
  async readIdentity(): Promise<IdentitySnapshot | undefined> {
    try { if (this.storage.readIdentity) return await timeout(this.storage.readIdentity()); }
    catch { /* Without a snapshot, an observation may only use memory. */ }
  }
  isOwner(id: number | null) {
    return !this.blocked && !this.isolationUnverified && this.owner === String(id ?? 'anonymous')
      && this.browserEpoch === this.readBrowserEpoch();
  }
  contextSnapshot() { return this.context; }
  setContext(context: Context) { this.context = safeContext(context); }
  addFlusher(flush: () => void) { this.flushers.add(flush); return () => { this.flushers.delete(flush); }; }
  private block() {
    if (this.blocked) return;
    this.version++; this.blocked = true; this.memory = []; this.bytes = 0; this.dirty.clear();
  }
  async observeBrowserIdentity() {
    if (this.browserEpoch === this.readBrowserEpoch()) return;
    this.block();
    // A different browser generation can revoke data, but only identify() can
    // enable recording for a confirmed session in this page.
    try { if (this.storage.syncBrowserFence) await timeout(this.storage.syncBrowserFence()); }
    catch { /* Keep the old page blocked even when disk cannot be reached. */ }
  }
  invalidate(fence: Fence) {
    const browserEpoch = this.readBrowserEpoch();
    if (this.browserEpoch !== browserEpoch) void this.observeBrowserIdentity();
    const noticeEpoch = fenceBrowserEpoch(fence);
    const legacyMemory = fence.epoch === 'memory' && noticeEpoch === undefined;
    if (!legacyMemory && browserEpoch !== noticeEpoch) return;
    if (browserEpoch !== this.noticeEpoch) {
      this.noticeEpoch = browserEpoch;
      this.noticeEpochStart = this.noticeRevision;
      this.peerOwner = undefined;
    }
    if (fence.owner !== this.peerOwner) {
      this.previousOwnerNotice = this.noticeRevision;
      this.peerOwner = fence.owner;
    }
    this.noticeRevision++;
    // A frozen writer can still signal identity loss. The memory sentinel
    // cannot claim a fence or revoke another page's same-owner fence.
    if (fence.owner !== this.owner || (this.fence && fence.epoch !== 'memory' && fence.epoch !== this.fence.epoch)) {
      this.block();
    }
  }
  private peerConflicts(context: IdentityContext, owner: string, browserEpoch: string | undefined) {
    if (this.noticeEpoch !== browserEpoch) return false;
    const since = Math.max(context.noticeRevision, this.noticeEpochStart);
    return this.noticeRevision > since && (this.peerOwner !== owner || this.previousOwnerNotice > since);
  }
  identify(id: number | null, confirmation?: IdentityConfirmation) {
    const owner = String(id ?? 'anonymous');
    const browserEpoch = confirmation ? confirmation.browserEpoch : this.readBrowserEpoch();
    if (!confirmation && this.owner === owner && !this.blocked && this.browserEpoch === browserEpoch) return this.ready;
    const attempt = ++this.identityAttempt;
    const current = () => attempt === this.identityAttempt && browserEpoch === this.readBrowserEpoch()
      && (!confirmation || (confirmation.current() && !this.peerConflicts(confirmation.context, owner, browserEpoch)));
    let expired = false;
    const confirm = async () => {
      if (!current()) return false;
      try {
        const fence = confirmation?.memoryOnly ? undefined :
          await timeout(this.storage.identify(owner, () => !expired && current(), confirmation?.binding));
        if (!current()) return false;
        return this.adoptIdentity(owner, browserEpoch, fence);
      } catch (reason) {
        // A timed-out open or queued transaction may still resume.
        expired = true;
        if (!current()) return false;
        if (reason instanceof FenceChanged) { this.block(); return false; }
        return this.adoptIdentity(owner, browserEpoch);
      }
    };
    this.ready = confirm();
    return this.ready;
  }
  private adoptIdentity(owner: string, browserEpoch: string | undefined, fence?: Fence) {
    this.storageFailed = !fence;
    this.isolationUnverified = !fence && !this.coordinationAvailable;
    if (this.owner !== owner || this.blocked || this.browserEpoch !== browserEpoch || !sameFence(this.fence, fence)) {
      this.version++;
      this.owner = owner; this.browserEpoch = browserEpoch; this.fence = fence;
      this.blocked = false; this.memory = []; this.bytes = 0; this.dirty.clear();
      this.evicted = 0; this.truncated = 0; this.storageFailure = null;
      clearTimeout(this.timer); this.timer = undefined;
    }
    this.notify(fence ?? { owner, epoch: 'memory', ...(browserEpoch ? { browserEpoch } : {}) });
    return true;
  }
  record(module: string, action: string, outcome: Outcome, data: EventData = {}, scope = this.version, context = this.context) {
    try {
      if (scope !== this.version || this.blocked) return;
      const safe = safeData(data);
      const event: DiagnosticEvent = { id: '', tabId: this.tabId, sessionId: this.sessionId,
        sequence: ++this.sequence, timestamp: new Date().toISOString(), elapsedMs: Math.round(performance.now() - this.started),
        context: safeContext(context), module, action, outcome, data: safe };
      event.id = `${event.timestamp}:${this.sessionId}:${String(event.sequence).padStart(10, '0')}`;
      // Batch projection in fitBatchEvent avoids encoding unbounded input.
      if (!data.batch && JSON.stringify(safe) !== JSON.stringify(data)) event.truncated = true;
      let bytes = safe.batch ? fitBatchEvent(event) : byteSize(event);
      if (bytes > (safe.batch ? LIMITS.batchEventBytes : LIMITS.eventBytes)) {
        event.data = { reason: 'event_size_limit' }; event.truncated = true; bytes = byteSize(event);
      }
      if (event.truncated) this.truncated++;
      const row = { id: event.id, fence: this.fence ?? { owner: this.owner, epoch: 'memory' }, bytes, event,
        ...(safe.batch ? { batchProjectionVersion: BATCH_PROJECTION_VERSION } : {}) };
      this.memory.push(row); this.dirty.add(row.id); this.bytes += row.bytes;
      this.prune();
      if (!this.timer) this.timer = setTimeout(() => { this.timer = undefined; void this.flush(); }, LIMITS.batchMs);
    } catch { this.storageFailed = true; }
  }
  private prune(expireAll = false) {
    const cutoff = Date.now() - LIMITS.ageMs;
    if (expireAll) this.memory = this.memory.filter(row => {
      if (Date.parse(row.event.timestamp) >= cutoff) return true;
      this.bytes -= row.bytes; this.dirty.delete(row.id); this.evicted++; return false;
    });
    while (this.memory.length && (this.memory.length > LIMITS.events || this.bytes > LIMITS.bytes || Date.parse(this.memory[0].event.timestamp) < cutoff)) {
      const removed = this.memory.shift()!; this.bytes -= removed.bytes; this.dirty.delete(removed.id); this.evicted++;
    }
  }
  flush() {
    if (this.flushing) return this.flushing;
    const version = this.version;
    const task = async () => {
      await this.ready;
      if (this.browserEpoch !== this.readBrowserEpoch()) { await this.observeBrowserIdentity(); return; }
      if (version !== this.version || this.blocked) return;
      this.prune(true);
      const fence = this.fence;
      if (!fence) return;
      const incoming = this.memory.filter(row => this.dirty.has(row.id));
      let expired = false;
      try {
        const result = await timeout(this.storage.batch(fence, incoming, () => !expired && version === this.version));
        if (version !== this.version) return;
        this.evicted += result.evicted;
        for (const row of incoming) this.dirty.delete(row.id);
        // Merge persisted events with records produced during the asynchronous transaction.
        const rows = new Map(result.events.map(row => [row.id, row]));
        for (const row of this.memory) if (this.dirty.has(row.id)) rows.set(row.id, row);
        this.memory = [...rows.values()].sort((a, b) => a.id.localeCompare(b.id));
        this.bytes = this.memory.reduce((total, row) => total + row.bytes, 0); this.prune(true);
      } catch (reason) {
        expired = true;
        if (version !== this.version) return;
        this.storageFailure = reason instanceof Error && ['QuotaExceededError', 'DataCloneError', 'DataError', 'InvalidStateError', 'TransactionInactiveError', 'AbortError', 'UnknownError', 'Error'].includes(reason.name) ? reason.name : 'unknown';
        if (reason instanceof Error && reason.message === 'storage_timeout') this.storageFailure = 'timeout';
        if (reason instanceof FenceChanged) { this.block(); }
        else {
          this.storageFailed = true;
          try {
            const verified = this.storage.check && await timeout(this.storage.check(fence));
            if (version !== this.version) return;
            if (verified === false) this.block();
            else this.isolationUnverified = !verified && !this.coordinationAvailable;
          } catch { if (version === this.version) this.isolationUnverified = !this.coordinationAvailable; }
        }
      }
    };
    this.flushing = task().finally(() => { this.flushing = undefined; });
    return this.flushing;
  }
  async collect() {
    for (const flush of this.flushers) { try { flush(); } catch { this.storageFailed = true; } }
    await this.flush();
    // A pre-existing batch may have started before the export's input flush.
    // Drain its newly queued rows once; never loop indefinitely while users edit.
    if (this.dirty.size && this.fence && !this.storageFailed && !this.blocked) await this.flush();
    if (this.browserEpoch !== this.readBrowserEpoch()) await this.observeBrowserIdentity();
    this.prune(true);
    const organizationId = this.context.organizationId;
    if (!this.fence) this.storageFailed = true;
    return { events: this.memory.filter(row => (row.event.context.organizationId === undefined || row.event.context.organizationId === organizationId) && (!this.isolationUnverified || row.event.module === 'http' || row.event.module === 'app')).map(row => this.isolationUnverified ? { ...row.event, context: { page: row.event.context.page } } : row.event),
      coverage: { storage: this.storageFailed ? 'memory_fallback' : 'indexeddb', storageFailure: this.storageFailure, accountIsolated: !this.blocked && !this.isolationUnverified,
        evicted: this.evicted, truncated: this.truncated, limits: LIMITS } };
  }
}
