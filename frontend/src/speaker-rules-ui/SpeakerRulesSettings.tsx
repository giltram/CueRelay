import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { JsonRequest } from '../contracts/http';
import type { SpeakerRules } from '../contracts/speaker-rules';
import type { ProjectStyle } from '../contracts/styles';
import { speakerRulesApi } from '../project-data/speaker-rules-api';
import { t, msg } from '../i18n';
import { useLocale, useMessageState } from '../i18n/react';
import { useOrganizationStyleNames } from './use-organization-style-names';
import './speaker-rules.css';

interface Row { key: number; aliases: string; style_name: string; styleChecked?: boolean }
/** Owns only this resource's draft/CAS; never submits a subtitle document. */
export function SpeakerRulesSettings({ request, organizationId, projectId, styles, enabled, editable }: {
  request: JsonRequest; organizationId: number; projectId?: number; styles?: readonly ProjectStyle[]; enabled: boolean; editable: boolean;
}) {
  useLocale();
  const api = useMemo(() => speakerRulesApi(request, organizationId, projectId), [request, organizationId, projectId]);
  const organizationStyles = useOrganizationStyleNames(request, organizationId, enabled && editable && projectId === undefined);
  const warningId = useId();
  const [saved, setSaved] = useState<SpeakerRules>();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useMessageState('');
  const [message, setMessage] = useMessageState('');
  const lifetime = useRef(0), nextKey = useRef(0), loaded = useRef<{ api: typeof api; retry: number } | null>(null);
  useEffect(() => {
    const epoch = ++lifetime.current;
    setBusy(false);
    if (enabled && (loaded.current?.api !== api || loaded.current.retry !== retry)) {
      if (loaded.current?.api !== api) { setSaved(undefined); setRows([]); }
      setBusy(true); setError('');
      void api.read().then(value => {
        if (epoch !== lifetime.current) return;
        loaded.current = { api, retry };
        setSaved(value);
        setRows(value.rules.map(rule => ({ key: nextKey.current++, aliases: rule.aliases.join(', '), style_name: rule.style_name })));
      }).catch(reason => { if (epoch === lifetime.current) setError(reason); })
        .finally(() => { if (epoch === lifetime.current) setBusy(false); });
    }
    return () => { lifetime.current++; };
  }, [api, enabled, editable, retry]);
  async function save() {
    if (!enabled || !editable || busy || !saved) return;
    const epoch = lifetime.current;
    setBusy(true); setError(''); setMessage('');
    try {
      const nonemptyRows = rows.filter(row => row.aliases.trim() || row.style_name.trim());
      const value = await api.save(saved.version, nonemptyRows.map(row => ({
        aliases: row.aliases.split(/[,，]/).map(alias => alias.trim()).filter(Boolean), style_name: row.style_name.trim(),
      })));
      if (epoch !== lifetime.current) return;
      setSaved(value);
      setRows(nonemptyRows);
      setMessage(msg('speakerRules.saved'));
    } catch (reason) { if (epoch === lifetime.current) setError(reason as Error); }
    finally { if (epoch === lifetime.current) setBusy(false); }
  }
  function change(key: number, patch: Partial<Row>) {
    setRows(rows => rows.map(row => row.key === key ? { ...row, ...patch } : row)); setMessage('');
  }
  function checkStyle(key: number, name: string) {
    if (!name) return;
    setRows(rows => rows.map(row => row.key === key ? { ...row, styleChecked: true } : row));
    void organizationStyles.refresh();
  }
  return <section className="account-form speaker-rules-settings" aria-label={t('speakerRules.title')}>
    <h2>{t('speakerRules.title')}</h2>
    <p className="hint">{t(projectId === undefined ? 'speakerRules.organizationHelp' : 'speakerRules.projectHelp')} {t('speakerRules.formatHelp')}</p>
    <fieldset className="account-form" disabled={!enabled || !editable || busy || !saved}>
      {rows.length > 0 && <table className="speaker-rules-table">
        <colgroup><col /><col />{editable && <col className="speaker-rules-actions" />}</colgroup>
        <thead><tr>
          <th scope="col">{t('speakerRules.aliasesHeading')}</th>
          <th scope="col">{t('speakerRules.styleHeading')}</th>
          {editable && <th scope="col"><span className="sr-only">{t('speakerRules.removeButton')}</span></th>}
        </tr></thead>
        <tbody>{rows.map((row, index) => {
          const styleName = row.style_name.trim();
          const missing = row.styleChecked && styleName && organizationStyles.names && !organizationStyles.names.has(styleName);
          const descriptionId = `${warningId}-${row.key}`;
          return <tr className="speaker-rule-row" key={row.key}>
            <td><input aria-label={t('speakerRules.aliases', { number: index + 1 })} value={row.aliases} maxLength={10098}
              placeholder="b, bbh, badboyhalo" onChange={event => change(row.key, { aliases: event.target.value })} /></td>
            <td>{styles ? <select aria-label={t('speakerRules.style', { number: index + 1 })} value={row.style_name}
              onChange={event => change(row.key, { style_name: event.target.value })}>
              <option value="">{t('speakerRules.chooseStyle')}</option>
              {row.style_name && !styles.some(style => style.name === row.style_name) && <option value={row.style_name}>{row.style_name} — {t('speakerRules.unavailable')}</option>}
              {styles.map(style => <option key={style.id} value={style.name}>{style.name}</option>)}
            </select> : <input aria-label={t('speakerRules.style', { number: index + 1 })} value={row.style_name} maxLength={100} placeholder="BBH"
              aria-describedby={missing ? descriptionId : undefined} onBlur={() => checkStyle(row.key, styleName)}
              onChange={event => change(row.key, { style_name: event.target.value, styleChecked: false })} />}
              {missing && <p id={descriptionId} className="speaker-style-warning" aria-live="polite">{t('speakerRules.organizationStyleMissing', { style: styleName })}</p>}
            </td>
            {editable && <td><button type="button" aria-label={t('speakerRules.remove', { number: index + 1 })}
              onClick={() => { setRows(rows => rows.filter(value => value.key !== row.key)); setMessage(''); }}>{t('speakerRules.removeButton')}</button></td>}
          </tr>;
        })}</tbody>
      </table>}
      {editable && <div className="controls">
        <button disabled={rows.length >= 100} onClick={() => { setRows(rows => [...rows, { key: nextKey.current++, aliases: '', style_name: '' }]); setMessage(''); }}>{t('speakerRules.add')}</button>
        <button className="primary" onClick={() => void save()}>{t('speakerRules.save')}</button>
      </div>}
    </fieldset>
    {saved && !rows.length && <p className="hint">{t('speakerRules.empty')}</p>}
    {styles && !styles.some(style => style.name === 'Default') && <p className="hint">{t('speakerRules.defaultMissing')}</p>}
    {message && <p role="status">{message}</p>}
    {error && <><p role="alert" className="error">{error}</p><button disabled={!enabled || busy} onClick={() => { setMessage(''); setRetry(value => value + 1); }}>{t('speakerRules.reload')}</button></>}
  </section>;
}
