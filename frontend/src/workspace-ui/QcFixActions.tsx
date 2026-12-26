import { useEffect, useMemo, useRef, useState } from 'react';
import type { MessageValue } from '../contracts/messages';
import { defaultQcRules, type QcRules } from '../contracts/qc-rules';
import type { AssDocument } from '../contracts/subtitles';
import { msg, t } from '../i18n';
import { useMessageState } from '../i18n/react';
import { Modal } from '../page-ui/Modal';
import type { QcIssue } from '../subtitle-qc/check-subtitles';
import { cleanupKinds, defaultCleanupKinds, planQcFixes, qcFixCatalog, type CleanupKind, type FixPlan, type QcFix } from '../subtitle-qc/plan-fixes';

export interface QcFixActionsProps {
  document?: AssDocument;
  rules?: QcRules;
  issues: readonly QcIssue[];
  active: boolean;
  editable: boolean;
  onApply?: (plan: FixPlan, signal: AbortSignal) => Promise<MessageValue | void>;
}
const show = (value: string) => JSON.stringify(value);

/** Owns only ephemeral choices and cancellation; no workspace state or business matching. */
export function useQcFixActions({ document, rules = defaultQcRules, issues, active, editable, onApply }: QcFixActionsProps) {
  const catalog = useMemo(() => document ? qcFixCatalog(document, issues, rules) : { fixes: [], skipped: 0 }, [document, issues, rules]);
  const [opened, setOpened] = useState(false);
  const [selected, setSelected] = useState<CleanupKind[]>([]);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useMessageState('');
  const request = useRef<AbortController | null>(null);
  const cleanupCount = new Set(catalog.fixes.filter(fix => fix.kind !== 'terminology').map(fix => JSON.stringify([fix.cueId, fix.start, fix.end]))).size;
  const available = cleanupKinds.filter(kind => catalog.fixes.some(fix => fix.kind === kind));
  const preview = useMemo(() => document ? planQcFixes(document, catalog, { kinds: selected }, rules) : null, [document, catalog, selected, rules]);
  const blocked = !active || !editable || pending || !onApply;
  const byCue = useMemo(() => {
    const rows = new Map<string, QcFix[]>();
    for (const fix of catalog.fixes) {
      if (!rows.has(fix.cueId)) rows.set(fix.cueId, []);
      rows.get(fix.cueId)!.push(fix);
    }
    return rows;
  }, [catalog]);
  useEffect(() => {
    request.current?.abort(); request.current = null; setPending(false);
    setOpened(false); setFeedback('');
    return () => { request.current?.abort(); };
  }, [document, issues, rules, active, editable]);
  async function apply(plan: FixPlan) {
    if (blocked || !plan.changes.length || request.current) return;
    const controller = new AbortController(); request.current = controller;
    setPending(true); setFeedback('');
    try {
      const error = await onApply!(plan, controller.signal);
      if (controller.signal.aborted) return;
      if (error) setFeedback(error);
      else setOpened(false); // The panel's actual checking state owns recheck feedback.
    } catch { if (!controller.signal.aborted) setFeedback(msg('workspaceUi.replacementValidationFailed')); }
    finally { if (request.current === controller) { request.current = null; setPending(false); } }
  }
  const runIds = (ids: string[]) => { if (document) void apply(planQcFixes(document, catalog, { ids }, rules)); };
  const issueActions = (issue: QcIssue) => {
    if (!active || !document) return null;
    const fixes = (byCue.get(issue.cueIds[0]) ?? []).filter(fix => fix.issueId === issue.id);
    return fixes.length ? <div className="qc-fix-actions">{fixes.map(fix => {
      const sameTerm = fix.kind === 'terminology' ? catalog.fixes.filter(other => other.kind === 'terminology' && other.before === fix.before && other.after === fix.after) : [];
      return <div key={fix.id} className="qc-fix-action">
        <span className="qc-fix-preview">{t(`qcRules.${fix.kind}`)}: <code>{show(fix.before)} → {show(fix.after)}</code></span>
        <button disabled={blocked} onClick={() => runIds([fix.id])}>{t(fix.kind === 'terminology' ? 'qcRules.replaceHere' : 'qcRules.fixHere')}</button>
        {sameTerm.length > 1 && <button disabled={blocked} title={t('qcRules.fullScope')} onClick={() => runIds(sameTerm.map(item => item.id))}>{t('qcRules.replaceSame', { count: sameTerm.length })}</button>}
      </div>;
    })}</div> : null;
  };
  return {
    issueActions,
    toolbar: <>{active && available.length > 0 && <button disabled={blocked} onClick={() => {
      setSelected(available.filter(kind => defaultCleanupKinds.includes(kind))); setFeedback(''); setOpened(true);
    }}>{t('qcRules.batchFix', { count: cleanupCount })}</button>}</>,
    feedback: <>{feedback && <p className="qc-note" role="status">{feedback}</p>}{active && catalog.skipped > 0 && <p className="qc-note">{t('qcRules.skipped', { count: catalog.skipped })}</p>}</>,
    dialog: opened && preview && <Modal title={t('qcRules.batchTitle')} onClose={pending ? undefined : () => setOpened(false)} showCloseButton={false}>
      <form className="qc-fix-dialog" onSubmit={event => { event.preventDefault(); void apply(preview); }}>
        <p className="hint">{t('qcRules.fullScope')}</p>
        <fieldset disabled={blocked}>{available.map(kind => <label key={kind} className="permission-option">
          <input type="checkbox" checked={selected.includes(kind)} onChange={event => setSelected(value => event.target.checked ? [...value, kind] : value.filter(item => item !== kind))} />
          {t(`qcRules.${kind}`)} · {t('qcRules.occurrences', { count: catalog.fixes.filter(fix => fix.kind === kind).length })}
        </label>)}</fieldset>
        <p className="hint">{t('qcRules.spacePolicy')}</p>
        <div className="qc-fix-footer">
          <p role="status">{t('qcRules.previewCount', { count: preview.changes.length })}</p>
          {preview.skipped > 0 && <p className="hint">{t('qcRules.skipped', { count: preview.skipped })}</p>}
          {feedback && <p role="alert">{feedback}</p>}
          <div className="controls"><button type="submit" className="primary" disabled={blocked || !preview.changes.length}>{t('qcRules.applyFix')}</button>
            <button type="button" disabled={pending} onClick={() => setOpened(false)}>{t('qcRules.cancelFix')}</button></div>
        </div>
      </form>
    </Modal>,
  };
}
