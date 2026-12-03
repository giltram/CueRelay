import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DraftAutosave, type DraftStatus } from '../workspace-drafts/autosave';
import type { DraftContent, WorkspaceDraft } from '../workspace-drafts/model';
import { openDraftStore, type DraftStore } from '../workspace-drafts/store';
import { activeDraftTabs, draftTab, withInactiveDraftTab } from '../workspace-drafts/tab';
import type { AssDocument } from '../contracts/subtitles';
import { isSavedTxtDraft } from './workspace-changes';

interface Session { store: DraftStore; tabId: string; autosave: DraftAutosave; mounted: boolean }

export interface SavedTxtRecovery {
  document: AssDocument;
  revision: number;
  checkRevision: () => Promise<number | null>;
  revisionChecked: (revision: number) => void;
  restore: (draft: WorkspaceDraft) => boolean;
}

/** Observe immutable editor snapshots. The editor continues to own all edit state. */
export function useWorkspaceDraft(scope: string | undefined, content: DraftContent | null, savedTxtRecovery?: SavedTxtRecovery) {
  const [retryGeneration, setRetryGeneration] = useState(0);
  const [status, setStatus] = useState<DraftStatus>('idle');
  const [candidates, setCandidates] = useState<WorkspaceDraft[]>([]);
  const session = useRef<Session | null>(null);
  const latest = useRef(content);
  const recoveryOptions = useRef(savedTxtRecovery);
  recoveryOptions.current = savedTxtRecovery;
  useLayoutEffect(() => {
    latest.current = content;
    session.current?.autosave.update(content);
  }, [content]);

  useEffect(() => {
    if (!scope) return;
    let mounted = true;
    void Promise.all([openDraftStore(), draftTab()]).then(async ([store, tabId]) => {
      let records = await store.list(scope);
      const activeTabs = await activeDraftTabs();
      if (!mounted) return;
      records = records.filter(record => record.tabId === tabId || !activeTabs.has(record.tabId));
      const autosave = new DraftAutosave(store, scope, tabId, value => { if (mounted) setStatus(value); });
      session.current = { store, tabId, autosave, mounted: true };
      // Keep autosave live while the server check is pending, including edits followed by pagehide.
      autosave.update(latest.current);
      const recovery = recoveryOptions.current;
      const candidate = records.length === 1 ? records[0] : undefined;
      const canRecover = () => mounted && recoveryOptions.current === recovery && window.document.visibilityState !== 'hidden';
      if (recovery && candidate && canRecover() && isSavedTxtDraft(candidate, recovery.document, recovery.revision)) {
        // Query and claim through the same revision, tab-lock and transaction gates as manual recovery.
        // A failed check leaves the existing record available for explicit recovery.
        try {
          const revision = await recovery.checkRevision();
          if (canRecover() && revision !== null) {
            recovery.revisionChecked(revision);
            if (revision === recovery.revision) {
              const claim = () => store.accessCandidate(candidate, { kind: 'restore', tabId });
              const matched = candidate.tabId === tabId ? await claim() : await withInactiveDraftTab(candidate.tabId, claim);
              if (matched) {
                records = [matched];
                if (canRecover() && recovery.restore(matched)) {
                  autosave.adopt(matched);
                  records = [];
                }
              } else records = [];
            }
          }
        } catch { /* Keep the candidate; automatic recovery must never discard it on failure. */ }
      }
      if (!mounted) return;
      setCandidates(records);
      // After adoption the editor publishes TXT in its next layout effect. Do not update with
      // the pre-recovery null snapshot here: that would delete the just-adopted record.
    }).catch(() => { if (mounted) setStatus('failed'); });

    const flush = () => session.current?.autosave.flush();
    const onVisibility = () => { if (window.document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    window.document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mounted = false;
      flush();
      if (session.current) session.current.mounted = false;
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      window.document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [scope, retryGeneration]);

  async function accessCandidate(record: WorkspaceDraft, action: 'read' | 'restore' | 'discard') {
    const current = session.current;
    if (!current?.mounted) return null;
    const access = () => current.store.accessCandidate(record, action === 'restore' && record.tabId !== current.tabId
      ? { kind: 'restore', tabId: current.tabId }
      : { kind: action === 'discard' ? 'discard' : 'read' });
    const matched = record.tabId === current.tabId ? await access() : await withInactiveDraftTab(record.tabId, access);
    if (!current.mounted) return null;
    if (matched && action === 'restore') current.autosave.adopt(matched);
    if (!matched || action !== 'read') {
      setCandidates(values => values.filter(value => value.id !== record.id));
    }
    return matched;
  }

  return {
    status, candidates, accessCandidate,
    retry: () => {
      if (session.current?.mounted) session.current.autosave.flush();
      else setRetryGeneration(value => value + 1);
    },
    flush: () => session.current?.autosave.flush(),
    discard: () => session.current?.autosave.discard(),
  };
}
