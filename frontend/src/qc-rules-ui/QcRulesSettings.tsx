import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { JsonRequest } from '../contracts/http';
import { defaultQcRules, qcThresholdBounds, type QcAdvisory, type QcRules, type QcThresholds, type VersionedQcRules } from '../contracts/qc-rules';
import { qcRulesApi } from '../project-data/qc-rules-api';
import { msg, t } from '../i18n';
import { useLocale, useMessageState } from '../i18n/react';
import { routePath } from '../navigation/routes';

const thresholdsByRule: Partial<Record<QcAdvisory, readonly (keyof QcThresholds)[]>> = {
  'duration-short': ['minimumDurationMs'],
  'duration-long': ['maximumDurationMs'],
  overlap: ['minimumOverlapMs', 'minimumOverlapRatio'],
  'high-cps': ['maximumCps'],
  'text-long': ['maximumCharacters', 'fullWidthCharacterWeight', 'halfWidthCharacterWeight'],
  'repeated-text': ['maximumRepeatGapMs'],
  'short-gap': ['minimumGapMs'],
};

export function QcRulesSettings({ request, organizationId, projectId, enabled, editable }: {
  request: JsonRequest; organizationId: number; projectId?: number; enabled: boolean; editable: boolean;
}) {
  useLocale();
  const id = useId(), lifetime = useRef(0);
  const api = useMemo(() => qcRulesApi(request, organizationId, projectId), [request, organizationId, projectId]);
  const context = useRef({ api, enabled, editable });
  if (context.current.api !== api || context.current.enabled !== enabled || context.current.editable !== editable) lifetime.current++;
  context.current = { api, enabled, editable };
  const [saved, setSaved] = useState<VersionedQcRules | null>(null);
  const [rules, setRules] = useState<QcRules>(defaultQcRules);
  const [keywords, setKeywords] = useState('');
  const [punctuationPairs, setPunctuationPairs] = useState('');
  const [busy, setBusy] = useState(false), [retry, setRetry] = useState(0);
  const [showReload, setShowReload] = useState(false);
  const [error, setError] = useMessageState(''), [message, setMessage] = useMessageState('');
  useEffect(() => {
    const epoch = ++lifetime.current;
    setSaved(null); setBusy(false); setError(''); setMessage(''); setShowReload(false);
    if (enabled) {
      setBusy(true);
      void api.read().then(value => {
        if (epoch !== lifetime.current) return;
        setSaved(value); setRules(value.rules); setKeywords(value.rules.leftoverKeywords.join('\n'));
        setPunctuationPairs(value.rules.punctuationPairs.join(', '));
      }).catch(reason => { if (epoch === lifetime.current) { setError(reason); setShowReload(true); } })
        .finally(() => { if (epoch === lifetime.current) setBusy(false); });
    }
    return () => { lifetime.current++; };
  }, [api, enabled, editable, retry]);
  async function save() {
    if (!saved || busy || !enabled || !editable) return;
    const epoch = lifetime.current;
    setBusy(true); setError(''); setMessage('');
    try {
      const value = await api.save(saved.version, { ...rules,
        leftoverKeywords: [...new Set(keywords.split(/\r?\n/).map(value => value.trim()).filter(Boolean))],
        punctuationPairs: [...new Set(punctuationPairs.split(/[,，]/u).map(value => value.trim()).filter(Boolean))],
      });
      if (epoch !== lifetime.current) return;
      setSaved(value); setRules(value.rules); setKeywords(value.rules.leftoverKeywords.join('\n')); setMessage(msg('qcRules.saved'));
      setPunctuationPairs(value.rules.punctuationPairs.join(', '));
      setShowReload(false);
    } catch (reason) {
      if (epoch === lifetime.current) {
        setError(reason as Error);
        if ((reason as { code?: string } | null)?.code === 'qc_rules_conflict') setShowReload(true);
      }
    }
    finally { if (epoch === lifetime.current) setBusy(false); }
  }
  return <section className="account-form" aria-label={t('qcRules.title')}>
    <h2>{t('qcRules.title')}</h2>
    <p className="hint">{t(projectId === undefined ? 'qcRules.organizationHelp' : 'qcRules.projectHelp')}</p>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset className="account-form" disabled={!enabled || !editable || busy || !saved}>
        {(Object.keys(defaultQcRules.enabled) as QcAdvisory[]).map(rule => <div className="qc-rule-row" key={rule}>
          <label className="permission-option">
            <input type="checkbox" checked={rules.enabled[rule]} onChange={event => { setRules({ ...rules, enabled: { ...rules.enabled, [rule]: event.target.checked } }); setMessage(''); }} />{t(`qcRules.${rule}`)}
          </label>
          {thresholdsByRule[rule] && <div className="qc-rule-parameters">
            {thresholdsByRule[rule].map(key => <div key={key}>
              <label htmlFor={`${id}-${key}`}>{t(`qcRules.${key}`)}</label>
              <input id={`${id}-${key}`} type="number" required min={qcThresholdBounds[key][0]} max={qcThresholdBounds[key][1]} step={qcThresholdBounds[key][2]} value={Number.isFinite(rules.thresholds[key]) ? rules.thresholds[key] : ''}
                onChange={event => { setRules({ ...rules, thresholds: { ...rules.thresholds, [key]: event.target.valueAsNumber } }); setMessage(''); }} />
            </div>)}
            {rule === 'short-gap' && <p className="hint">{t('qcRules.gapHelp')}</p>}
            {rule === 'text-long' && <p className="hint">{t('qcRules.lengthHelp')}</p>}
          </div>}
          {rule === 'unpaired-punctuation' && <div className="qc-rule-pairs">
            <label htmlFor={`${id}-pairs`}>{t('qcRules.pairs')}</label>
            <input id={`${id}-pairs`} value={punctuationPairs} aria-describedby={`${id}-pairs-help`} onChange={event => { setPunctuationPairs(event.target.value); setMessage(''); }} />
            <p id={`${id}-pairs-help`} className="hint">{t('qcRules.pairsHelp')}</p>
          </div>}
          {rule === 'leftover' && <div className="qc-rule-keywords">
            <label htmlFor={`${id}-keywords`}>{t('qcRules.keywords')}</label>
            <textarea id={`${id}-keywords`} rows={4} value={keywords} onChange={event => { setKeywords(event.target.value); setMessage(''); }} />
            <p className="hint">{t('qcRules.literalHelp')}</p>
          </div>}
        </div>)}
        {editable && <div className="controls"><button type="submit" className="primary">{t('qcRules.save')}</button>
          <button type="button" onClick={() => { setRules(structuredClone(defaultQcRules)); setKeywords(defaultQcRules.leftoverKeywords.join('\n')); setPunctuationPairs(defaultQcRules.punctuationPairs.join(', ')); setMessage(''); }}>{t('qcRules.defaults')}</button></div>}
      </fieldset>
    </form>
    <p className="hint">{t('qcRules.detailsHelp')} <a href={`${routePath({ kind: 'handbook', organizationId })}#qc-rules`} target="_blank" rel="noopener noreferrer">{t('qcRules.detailsLink')}</a></p>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {showReload && <div className="account-form">
      <p id={`${id}-reload-warning`} className="hint">{t('qcRules.reloadWarning')}</p>
      <button type="button" disabled={!enabled || busy} aria-describedby={`${id}-reload-warning`}
        onClick={() => setRetry(value => value + 1)}>{t('qcRules.reload')}</button>
    </div>}
  </section>;
}
