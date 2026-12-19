import type { WorkspaceDraft } from './model';
import { isTxtFillingDraft } from './txt-filling-validation';

const databaseName = 'cuerelay-workspace-drafts';
const storeName = 'drafts';
let connection: Promise<DraftStore> | undefined;

export type CandidateAccess = { kind: 'read' } | { kind: 'discard' } | { kind: 'restore'; tabId: string };

export interface DraftStore {
  list(scope: string): Promise<WorkspaceDraft[]>;
  write(record: WorkspaceDraft): Promise<void>;
  remove(id: string): Promise<void>;
  accessCandidate(record: WorkspaceDraft, access: CandidateAccess): Promise<WorkspaceDraft | null>;
}

export function openDraftStore(): Promise<DraftStore> {
  return connection ??= openDatabase().catch(error => { connection = undefined; throw error; });
}

function openDatabase(): Promise<DraftStore> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName, { keyPath: 'id' }).createIndex('scope', 'scope');
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => { blocked = true; reject(new Error('Draft database is blocked')); };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => { db.close(); connection = undefined; };
      db.onclose = () => { connection = undefined; };
      resolve(createStore(db));
    };
  });
}

function complete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Draft transaction was aborted'));
  });
}

function isDraft(record: WorkspaceDraft): boolean {
  return record?.schemaVersion === 1
    && (record.txtFilling === undefined || isTxtFillingDraft(record.txtFilling)) && record.document?.schema_version === 2
    && typeof record.id === 'string' && typeof record.tabId === 'string' && typeof record.version === 'string'
    && Number.isFinite(new Date(record.updatedAt).getTime())
    && (record.baseRevision === null || Number.isSafeInteger(record.baseRevision))
    && (record.localTimingOnly === undefined
      || (record.localTimingOnly === true && record.baseRevision === null && Boolean(record.timing || record.txtFilling)))
    && typeof record.document.source === 'string' && Boolean(record.document.script)
    && Array.isArray(record.document.styles) && Array.isArray(record.document.cues)
    && (record.timing === null || (typeof record.timing?.startText === 'string'
      && typeof record.timing.endText === 'string'
      && (record.timing.linkedTiming === undefined || (Array.isArray(record.timing.linkedTiming)
        && record.document.cues.some(cue => cue.id === record.timing!.cueId)
        && new Set(record.timing.linkedTiming.map(draft => draft?.cueId)).size === record.timing.linkedTiming.length
        && record.timing.linkedTiming.every(draft => draft && typeof draft.cueId === 'string'
          && draft.cueId !== record.timing!.cueId && record.document.cues.some(cue => cue.id === draft.cueId)
          && [draft.startMs, draft.endMs].every(time => Number.isSafeInteger(time) && time >= 0 && time <= 35_999_990 && time % 10 === 0))))
      && (record.timing.unselectedEndMs === undefined
        || (Number.isSafeInteger(record.timing.unselectedEndMs) && record.timing.unselectedEndMs >= 0))));
}

function createStore(db: IDBDatabase): DraftStore {
  return {
    async list(scope) {
      const transaction = db.transaction(storeName);
      const request = transaction.objectStore(storeName).index('scope').getAll(scope);
      await complete(transaction);
      return (request.result as WorkspaceDraft[]).filter(isDraft).sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async write(record) {
      const transaction = db.transaction(storeName, 'readwrite');
      transaction.objectStore(storeName).put(record);
      await complete(transaction);
    },
    async remove(id) {
      const transaction = db.transaction(storeName, 'readwrite');
      transaction.objectStore(storeName).delete(id);
      await complete(transaction);
    },
    async accessCandidate(record, access) {
      const transaction = db.transaction(storeName, access.kind === 'read' ? 'readonly' : 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.get(record.id);
      let matched: WorkspaceDraft | null = null;
      request.onsuccess = () => {
        const current: WorkspaceDraft | undefined = request.result;
        if (!current || !isDraft(current) || current.scope !== record.scope || current.tabId !== record.tabId
          || current.version !== record.version) return;
        matched = current;
        if (access.kind === 'discard') store.delete(record.id);
        if (access.kind === 'restore') {
          matched = { ...current, tabId: access.tabId };
          store.put(matched);
        }
      };
      await complete(transaction);
      return matched;
    },
  };
}
