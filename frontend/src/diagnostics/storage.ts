import { diagnosticId } from './identifier';
import { fitBatchEvent } from './batch';
import { browserDiagnosticEpoch, fenceBrowserEpoch, sameFence } from './browser-identity';
import { BATCH_PROJECTION_VERSION, LIMITS, type Fence, type StoredEvent } from './schema';
export class FenceChanged extends Error {}
export interface IdentitySnapshot { fence?: Fence; confirmation?: string }
export type IdentityBinding = { observation: IdentitySnapshot } | { transition: true };
interface ActiveFence extends Fence {
  confirmation?: string;
  predecessor?: { epoch: string | null; confirmation?: string };
}
export interface DiagnosticStorage {
  readIdentity?(): Promise<IdentitySnapshot>;
  identify(owner: string, current?: () => boolean, binding?: IdentityBinding): Promise<Fence>;
  check?(fence: Fence): Promise<boolean>;
  syncBrowserFence?(): Promise<void>;
  batch(fence: Fence, events: StoredEvent[], current?: () => boolean): Promise<{ events: StoredEvent[]; evicted: number }>;
}

/** Earlier projections already lost the full operation's credential context.
 * Re-scanning cannot recover it, so migrate all replacement directions. */
function projectStoredBatch(row: StoredEvent) {
  const batch = row.event.data.batch;
  if (!batch) return;
  if (row.batchProjectionVersion !== BATCH_PROJECTION_VERSION && batch.kind === 'replace_all') {
    batch.query = batch.replacement = '[redacted]';
    batch.samples = batch.samples.map(sample => ({ cueId: sample.cueId, beforeText: '[redacted]', afterText: '[redacted]' }));
    batch.safetyTruncated = true;
  }
  row.bytes = fitBatchEvent(row.event);
  row.batchProjectionVersion = BATCH_PROJECTION_VERSION;
}

/** Scrub old rows atomically before the upgraded database becomes readable. */
function migrateBatchProjections(events: IDBObjectStore) {
  const cursor = events.openCursor();
  cursor.onsuccess = () => {
    const item = cursor.result;
    if (!item) return;
    const row = item.value as StoredEvent;
    if (row.event.data.batch && row.batchProjectionVersion !== BATCH_PROJECTION_VERSION) {
      projectStoredBatch(row);
      item.update(row);
    }
    item.continue();
  };
}

/** Single database/control row serializes account switches with writes/exports across tabs. */
export class IndexedDiagnosticStorage implements DiagnosticStorage {
  private connection?: Promise<IDBDatabase>;
  private open() {
    return this.connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      // Older builds close on versionchange and cannot reopen at an older physical version.
      const request = indexedDB.open('cuerelay-diagnostics-v1', 5);
      request.onupgradeneeded = event => {
        if (event.oldVersion === 0) {
          request.result.createObjectStore('control');
          request.result.createObjectStore('events', { keyPath: 'id' });
        } else {
          migrateBatchProjections(request.transaction!.objectStore('events'));
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => { this.connection = undefined; };
        db.onversionchange = () => { this.connection = undefined; db.close(); };
        resolve(db);
      };
      request.onerror = () => { this.connection = undefined; reject(new Error('storage_unavailable')); };
      // The recorder bounds the wait. Keep this request pending if blocked so a
      // later caller can reuse the connection once the blocking page closes.
    });
  }
  private async transaction<T>(run: (control: IDBObjectStore, events: IDBObjectStore, done: (result: T) => void, fail: (reason: Error) => void) => void): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['control', 'events'], 'readwrite');
      let result: T;
      let failure: Error | undefined;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? new Error('storage_failed'));
      run(tx.objectStore('control'), tx.objectStore('events'), value => { result = value; }, error => { failure = error; tx.abort(); });
    });
  }
  async readIdentity(): Promise<IdentitySnapshot> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('control', 'readonly');
      const request = transaction.objectStore('control').get('active');
      transaction.oncomplete = () => {
        const active = request.result as ActiveFence | undefined;
        resolve({ fence: active, confirmation: active?.confirmation });
      };
      transaction.onabort = () => reject(new Error('storage_unavailable'));
    });
  }
  identify(owner: string, current?: () => boolean, binding?: IdentityBinding): Promise<Fence> {
    return this.transaction<Fence>((control, events, done, fail) => {
      const request = control.get('active');
      request.onsuccess = () => {
        if (current && !current()) { fail(new FenceChanged()); return; }
        const browserEpoch = browserDiagnosticEpoch();
        const stored = request.result as ActiveFence | undefined;
        const active = fenceBrowserEpoch(stored) === browserEpoch ? stored : undefined;
        const latest = browserEpoch === undefined ? stored : active;
        if (binding && 'observation' in binding) {
          const observed = binding.observation;
          const baseline = browserEpoch === undefined || fenceBrowserEpoch(observed.fence) === browserEpoch ? observed.fence : undefined;
          const baselineConfirmation = baseline ? observed.confirmation : undefined;
          // Reconfirming one owner preserves its write fence, but supersedes
          // pending observations that would change the owner.
          const matches = sameFence(latest, baseline) && (active?.owner === owner || latest?.confirmation === baselineConfirmation);
          // Concurrent confirmations can share the direct successor when
          // they agree on the new owner. An intervening transition breaks the chain.
          const alreadyConfirmed = active?.owner === owner && baseline?.owner !== owner
            && active.predecessor?.epoch === (baseline?.epoch ?? null)
            && active.predecessor?.confirmation === baselineConfirmation;
          if (!matches && !alreadyConfirmed) { fail(new FenceChanged()); return; }
        } else if (binding && active && active.owner !== owner) {
          // This explicit response owns a new browser generation. If a
          // different owner is already confirmed within it, that state wins.
          fail(new FenceChanged()); return;
        }
        let fence = active;
        if (!fence || fence.owner !== owner) {
          events.clear();
          // An observed expiry can change owner without changing the cookie.
          fence = { owner, epoch: diagnosticId(), ...(browserEpoch ? { browserEpoch } : {}),
            predecessor: { epoch: latest?.epoch ?? null, confirmation: latest?.confirmation } };
        }
        if (fence !== active || binding) {
          control.put({ ...fence, ...(binding ? { confirmation: diagnosticId() } : {}) } satisfies ActiveFence, 'active');
        }
        const result: Fence = { owner, epoch: fence.epoch, ...(fence.browserEpoch ? { browserEpoch: fence.browserEpoch } : {}) };
        // Recheck after all mutations, while a stale transaction can still abort.
        const verify = control.get('active');
        verify.onsuccess = () => {
          if (browserEpoch !== browserDiagnosticEpoch() || (current && !current())) fail(new FenceChanged());
          else done(result);
        };
      };
    });
  }
  async check(fence: Fence): Promise<boolean> {
    const snapshot = await this.readIdentity();
    return sameFence(snapshot.fence, fence) && fenceBrowserEpoch(fence) === browserDiagnosticEpoch();
  }
  syncBrowserFence() {
    return this.transaction<void>((control, events, done, fail) => {
      const request = control.get('active');
      request.onsuccess = () => {
        // Without a readable modern marker, only a confirmed account
        // observation can replace the shared fence.
        const browserEpoch = browserDiagnosticEpoch(false);
        if (!request.result || browserEpoch === undefined || fenceBrowserEpoch(request.result) === browserEpoch) {
          done(undefined);
          return;
        }
        events.clear();
        const remove = control.delete('active');
        remove.onsuccess = () => {
          if (browserEpoch !== browserDiagnosticEpoch(false)) fail(new FenceChanged());
          else done(undefined);
        };
      };
    });
  }
  async batch(fence: Fence, incoming: StoredEvent[], current?: () => boolean) {
    const result = await this.transaction<{ events: StoredEvent[]; evicted: number } | undefined>((control, events, done, fail) => {
      const request = control.get('active');
      request.onsuccess = () => {
        if (!sameFence(request.result, fence) || fenceBrowserEpoch(fence) !== browserDiagnosticEpoch()) { done(undefined); return; }
        if (current && !current()) { fail(new FenceChanged()); return; }
        // Cursor reads one bounded row at a time. No unbounded getAll or document snapshots.
        const rows: StoredEvent[] = [];
        let bytes = 0, evicted = 0;
        const cutoff = Date.now() - LIMITS.ageMs;
        for (const row of incoming) {
          projectStoredBatch(row);
          if (row.bytes <= (row.event.data.batch ? LIMITS.batchEventBytes : LIMITS.eventBytes)) events.put(row);
        }
        const cursor = events.openCursor();
        cursor.onsuccess = () => {
          const item = cursor.result;
          if (!item) {
            if (fenceBrowserEpoch(fence) !== browserDiagnosticEpoch() || (current && !current())) fail(new FenceChanged());
            else done({ events: rows, evicted });
            return;
          }
          const row = item.value as StoredEvent;
          const previous = row.event.data.batch ? JSON.stringify(row) : undefined;
          projectStoredBatch(row);
          if (!sameFence(row.fence, fence) || Date.parse(row.event.timestamp) < cutoff || row.bytes > (row.event.data.batch ? LIMITS.batchEventBytes : LIMITS.eventBytes)) {
            item.delete(); evicted++;
          } else {
            // Valid current rows are read-only. Corrected/migrated rows write once.
            if (previous !== undefined && previous !== JSON.stringify(row)) item.update(row);
            rows.push(row); bytes += row.bytes;
            // IDs start with timestamp, so eviction is chronological across page sessions.
            while (rows.length > LIMITS.events || bytes > LIMITS.bytes) {
              const removed = rows.shift()!; bytes -= removed.bytes; events.delete(removed.id); evicted++;
            }
          }
          item.continue();
        };
      };
    });
    if (!result) throw new FenceChanged();
    return result;
  }
}
