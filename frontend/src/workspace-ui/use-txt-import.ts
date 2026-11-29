import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { AssDocument } from '../contracts/subtitles';
import type { MessageValue } from '../contracts/messages';
import { captureDiagnosticOrigin, reportFailure } from '../diagnostics/errors';
import { exportAss } from '../project-data/ass-api';
import { readTranslationFile } from '../project-data/subtitle-api';
import { fillTxtTranslations, parseTxtTranslations, type TxtTranslations } from '../subtitle-model/txt-translations';
import type { EditState } from './edit-history';
import { selectedLineIds } from './line-selection';

interface Options {
  current: () => EditState;
  apply: (before: EditState, document: AssDocument) => void;
  active: boolean;
  editable: boolean;
  pending: RefObject<boolean>;
  onBusy: (busy: boolean) => void;
}
interface Session {
  before: EditState;
  parsed?: TxtTranslations;
  error?: MessageValue;
  working: boolean;
}

/** File and validation results are scoped to one frozen selection and availability lifetime. */
export function useTxtImport({ current, apply, active, editable, pending, onBusy }: Options) {
  const [session, setSession] = useState<Session | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const available = useRef(false);
  const controller = useRef<AbortController | null>(null);
  function publish(value: Session | null) { sessionRef.current = value; setSession(value); }
  function isCurrent(value: Session) { return sessionRef.current === value && available.current && current() === value.before; }
  function close() { controller.current?.abort(); publish(null); }
  useLayoutEffect(() => {
    available.current = active && editable;
    return () => { available.current = false; controller.current?.abort(); sessionRef.current = null; };
  }, [active, editable]);
  useEffect(() => { if (!active || !editable) close(); }, [active, editable]);

  async function open(file: File) {
    if (!available.current || pending.current || sessionRef.current || !current().document) return;
    const next: Session = { before: current(), working: true };
    publish(next);
    const origin = captureDiagnosticOrigin();
    try {
      const parsed = parseTxtTranslations(await readTranslationFile(file));
      if (isCurrent(next)) publish({ ...next, parsed, working: false });
    } catch (error) {
      if (isCurrent(next)) {
        reportFailure('editor', 'txt_import', error, origin);
        publish({ ...next, working: false, error: error as Error });
      }
    }
  }

  async function confirm() {
    const snapshot = sessionRef.current;
    if (!snapshot?.parsed || snapshot.working || pending.current || !available.current || current() !== snapshot.before) return;
    const before = snapshot.before;
    const origin = captureDiagnosticOrigin();
    const validation = new AbortController();
    controller.current = validation;
    const working = { ...snapshot, working: true, error: undefined };
    const stillCurrent = () => sessionRef.current === working && available.current && !validation.signal.aborted && current() === before;
    publish(working); pending.current = true; onBusy(true);
    try {
      const document = fillTxtTranslations(before.document!, selectedLineIds(before), snapshot.parsed.lines);
      await exportAss(document, validation.signal);
      if (stillCurrent()) { apply(before, document); close(); }
    } catch (error) {
      if (stillCurrent()) {
        reportFailure('editor', 'txt_import', error, origin);
        publish({ ...snapshot, error: error as Error });
      }
    } finally {
      controller.current = null; pending.current = false; onBusy(false);
    }
  }

  return { session, open, close, confirm };
}
