import { type MessageValue, describe } from '../contracts/messages';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { JsonRequest } from '../contracts/http';
import { defaultQcRules, type QcRules } from '../contracts/qc-rules';
import { useQcGlossary } from '../glossary-data/use-qc-glossary';
import type { AssDocument } from '../contracts/subtitles';
import { inspectAss } from '../project-data/ass-api';
import { checkSubtitles, type QcIssue, type QcPhase } from '../subtitle-qc/check-subtitles';

interface Report {
  document: AssDocument;
  videoDurationMs: number | null;
  phase: QcPhase;
  rules: QcRules;
  glossaryStamp: string;
  issues: QcIssue[];
  formatError: MessageValue;
}

/** Owns only an explicit inspection session; the edit history remains authoritative. */
export function useSubtitleQc(document: AssDocument | null, videoDurationMs: number | null, enabled: boolean,
  rules: QcRules = defaultQcRules, requestApi?: JsonRequest, organizationId?: number, projectId?: number) {
  const glossary = useQcGlossary(requestApi, organizationId, projectId, enabled && rules.enabled.terminology);
  const needsGlossary = projectId !== undefined && rules.enabled.terminology;
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [checking, setChecking] = useState(false);
  const request = useRef<AbortController | null>(null);
  const current = useRef({ document, videoDurationMs, enabled, rules, glossaryStamp: glossary.stamp, refresh: glossary.refresh, getStamp: glossary.getStamp, needsGlossary });
  current.current = { document, videoDurationMs, enabled, rules, glossaryStamp: glossary.stamp, refresh: glossary.refresh, getStamp: glossary.getStamp, needsGlossary };
  const stale = Boolean(report && (report.document !== document || report.videoDurationMs !== videoDurationMs || report.rules !== rules || (needsGlossary && report.glossaryStamp !== glossary.stamp)));

  useEffect(() => {
    request.current?.abort(); request.current = null; setChecking(false);
  }, [document, videoDurationMs, enabled, rules, glossary.refresh]);
  useEffect(() => () => request.current?.abort(), []);

  async function run(phase: QcPhase = report?.phase ?? 'editing'): Promise<Report | null> {
    const snapshot = current.current;
    if (!snapshot.document || !snapshot.enabled) return null;
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setChecking(true);
    const options = { phase, videoDurationMs: snapshot.videoDurationMs, rules: snapshot.rules };
    let terms: import('../contracts/qc-rules').QcTerm[] = [];
    let glossaryStamp = snapshot.glossaryStamp;
    let glossaryError = false;
    let formatIssues: Awaited<ReturnType<typeof inspectAss>> = [];
    let formatError: MessageValue = '';
    if (snapshot.needsGlossary) {
      try {
        const value = await snapshot.refresh();
        if (!value) { if (request.current === controller) setChecking(false); return null; }
        terms = value.entries; glossaryStamp = JSON.stringify(value);
      } catch { glossaryError = true; glossaryStamp = snapshot.getStamp(); }
    }
    try {
      formatIssues = await inspectAss(snapshot.document, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return null;
      formatError = describe("workspaceUi.assFormatCheckingDidNotFinishValueYou", "ASS 格式检查未完成：{{v0}}。可重新检查；导出仍由原导出器校验。", { v0: error as Error });
    }
    if (controller.signal.aborted || current.current.document !== snapshot.document
      || current.current.videoDurationMs !== snapshot.videoDurationMs || !current.current.enabled || current.current.rules !== snapshot.rules || current.current.refresh !== snapshot.refresh
      || (snapshot.needsGlossary && snapshot.getStamp() !== glossaryStamp)) { if (request.current === controller) setChecking(false); return null; }
    const issues = checkSubtitles(snapshot.document, { ...options, formatIssues, terms });
    if (glossaryError) issues.push({ id: 'qc-input-unavailable', type: 'qc-input-unavailable', cueIds: [], severity: 'error', measurements: {}, message: describe('qcRules.glossaryUnavailable', '术语表读取未完成，请重查后导出。') });
    const result = { rules: snapshot.rules, glossaryStamp, document: snapshot.document, videoDurationMs: snapshot.videoDurationMs, phase, issues, formatError };
    setReport(result); setChecking(false);
    return result;
  }
  const invalidateGlossary = useCallback(() => {
    request.current?.abort(); request.current = null; setChecking(false); glossary.invalidate();
  }, [glossary.invalidate]);
  function close() { setOpen(false); }
  function toggle() {
    if (!enabled) return;
    if (open) close();
    else { setOpen(true); if (!checking && (!report || stale || report.phase === 'export')) void run('editing'); }
  }
  return { invalidateGlossary, open, show: () => setOpen(true), close, toggle, run, report, checking, stale };
}
