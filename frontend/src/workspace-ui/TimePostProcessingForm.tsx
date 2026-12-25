import { useId, useMemo, useRef, useState } from 'react';
import type { AssDocument } from '../contracts/subtitles';
import { t } from '../i18n';
import { useLocale } from '../i18n/react';
import { formatTime } from '../media/playback';
import { defaultPostProcessing, postProcessingFields as fields, postProcessTimes, type PostProcessingContext, type PostProcessingOptions, type PostProcessingPreview, type Rule } from '../subtitle-model/timeline-post-processing';

interface Props {
  document: AssDocument;
  snapshotToken: object;
  selectedIds: string[];
  pendingTiming: boolean;
  context: PostProcessingContext;
  onClose: () => void;
  onApply: (preview: PostProcessingPreview, original: AssDocument, selectedIds: string[], snapshotToken: object) => void;
}
const rules: Rule[] = ['overlap', 'extend', 'gaps', 'snap'];
type Field = typeof fields[Rule][number];

export function TimePostProcessingForm(props: Props) {
  useLocale();
  const id = useId(), composing = useRef(false);
  const [original] = useState(props.document);
  const [snapshotToken] = useState(props.snapshotToken);
  const [selection] = useState(props.selectedIds);
  const [expanded, setExpanded] = useState(false);
  const [scope, setScope] = useState('selected');
  const [options, setOptions] = useState({ ...defaultPostProcessing });
  const [values, setValues] = useState(() => Object.fromEntries(Object.entries(defaultPostProcessing).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, String(v)])) as Record<Field, string>);
  const count = scope === 'all' ? original.cues.length : selection.length;
  const stale = snapshotToken !== props.snapshotToken || original !== props.document || selection.join('\0') !== props.selectedIds.join('\0');
  const framesReady = Boolean(props.context.keyframes?.length);
  const enabled = (rule: Rule) => options[rule] && (rule !== 'snap' || framesReady);
  const invalidFields = new Set(rules.filter(enabled).flatMap(rule => fields[rule].filter(key => !/^\d+$/.test(values[key]) || !Number.isSafeInteger(Number(values[key])) || Number(values[key]) % 10 !== 0)));
  const invalid = invalidFields.size > 0;
  const preview = useMemo(() => {
    if (invalid) return null;
    const parameters = { ...options, ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number(value)])), snap: options.snap && framesReady } as PostProcessingOptions;
    try { return postProcessTimes(original, scope === 'all' ? 'all' : new Set(selection), parameters, props.context); }
    catch { return null; }
  }, [original, selection, scope, options, values, props.context.minimumDurationMs, props.context.durationMs, props.context.keyframes, framesReady, invalid]);
  const canApply = count > 0 && !props.pendingTiming && !stale && Boolean(preview?.changes.length);
  return (
    <form className="time-post-form" onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
      onKeyDown={event => { if (event.key === 'Enter' && (composing.current || event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }}
      onSubmit={event => { event.preventDefault(); if (canApply && preview && !composing.current) props.onApply(preview, original, selection, snapshotToken); }}>
      <div className="time-post-body">
      <label className="time-post-scope">{t('workspaceUi.postScope')}<select value={scope} onChange={event => setScope(event.target.value)}>
        <option value="selected">{t('workspaceUi.postSelectedCount', { count: selection.length })}</option>
        <option value="all">{t('workspaceUi.postAllCount', { count: original.cues.length })}</option>
      </select></label>
      {rules.map(rule => <fieldset key={rule}>
        <legend><label className="time-post-rule"><input type="checkbox" checked={options[rule]} disabled={rule === 'snap' && !framesReady}
          onChange={event => setOptions({ ...options, [rule]: event.target.checked })} />{t(`workspaceUi.post_${rule}`)}</label></legend>
        <div className="time-post-fields">{fields[rule].map(key => <div key={key}><label htmlFor={`${id}-${key}`}>{t(`workspaceUi.post_${key}`)}
          <input id={`${id}-${key}`} type="number" min="0" step="10" value={values[key]} disabled={!enabled(rule)}
            aria-invalid={invalidFields.has(key) || undefined} aria-describedby={invalidFields.has(key) ? `${id}-${key}-error` : undefined}
            onChange={event => setValues({ ...values, [key]: event.target.value })} /></label>
          {invalidFields.has(key) && <span id={`${id}-${key}-error`} className="header-error" role="alert">{t('workspaceUi.postFieldInvalid')}</span>}
        </div>)}</div>
        {rule === 'snap' && <p className="hint">{t(framesReady ? 'workspaceUi.postKeyframesHint' : 'workspaceUi.postKeyframesUnavailable')}</p>}
        {preview && enabled(rule) && <p className="hint">{t('workspaceUi.postStats', { count: preview.stats[rule].rows })}
          {preview.stats[rule].skipped > 0 && <> · {t('workspaceUi.postSkipped', { count: preview.stats[rule].skipped })}<span className="time-post-skip-hint">{t('workspaceUi.postSkippedHint')}</span></>}
        </p>}
      </fieldset>)}
      <details onToggle={event => setExpanded(event.currentTarget.open)}><summary>{t('workspaceUi.postDetails')}</summary><ul className="time-post-details">{expanded && preview?.changes.map(change => <li key={change.before.id}>
        <strong>#{change.row}</strong><span className="hint">{change.reasons.map(rule => t(`workspaceUi.post_${rule}`)).join(', ')}</span>
        {(['start', 'end'] as const).map(endpoint => {
          const key = endpoint === 'start' ? 'start_ms' : 'end_ms';
          return change.before[key] !== change.after[key] && <div className="time-post-change" key={endpoint}>
            <span>{t(endpoint === 'start' ? 'workspaceUi.postStart' : 'workspaceUi.postEnd')}</span>
            <del>{formatTime(change.before[key])}</del><span aria-hidden="true">→</span><strong>{formatTime(change.after[key])}</strong>
          </div>;
        })}
      </li>)}</ul></details>
      </div>
      <div className="time-post-footer">
        {(props.pendingTiming || stale || (!preview && !invalid)) && <p role="alert" className="header-error">{t(props.pendingTiming ? 'workspaceUi.applyOrRestoreTimeDraft' : stale ? 'workspaceUi.postStale' : 'workspaceUi.postInvalid')}</p>}
        <p role="status"><strong>{t('workspaceUi.postChanged', { count: preview?.changes.length ?? 0 })}</strong></p>
        <div className="controls"><button className="primary" type="submit" disabled={!canApply}>{t('workspaceUi.postApply')}</button><button type="button" onClick={props.onClose}>{t('workspaceUi.cancel')}</button></div>
      </div>
    </form>
  );
}
