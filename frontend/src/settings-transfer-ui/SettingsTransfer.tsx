import { useEffect, useMemo, useRef, useState } from 'react';
import type { JsonRequest } from '../contracts/http';
import type { SettingsImportResult, SettingsPreview, SettingsScope, SettingsSection } from '../contracts/settings-transfer';
import { readSettingsFile, settingsTransferApi } from '../project-data/settings-transfer-api';
import { downloadFile } from '../project-data/ass-api';
import { Modal } from '../page-ui/Modal';
import { msg, t } from '../i18n';
import { useLocale, useMessageState } from '../i18n/react';

/** File handling and selection only. All merging, permissions and writes are server-owned. */
export function SettingsTransfer({ request, scope, organizationId, projectId, enabled, editable = true, onImported }: {
  request: JsonRequest; scope: SettingsScope; organizationId?: number; projectId?: number;
  enabled: boolean; editable?: boolean; onImported: (result: SettingsImportResult) => void;
}) {
  useLocale();
  const api = useMemo(() => settingsTransferApi(request, scope, organizationId, projectId), [request, scope, organizationId, projectId]);
  const lifetime = useRef(0), fileInput = useRef<HTMLInputElement>(null);
  const current = useRef({ api, enabled, editable });
  if (current.current.api !== api || current.current.enabled !== enabled || current.current.editable !== editable) lifetime.current++;
  current.current = { api, enabled, editable };
  useEffect(() => {
    setCandidate(null); setBusy(false); setError(''); setMessage('');
    return () => { lifetime.current++; };
  }, [api, enabled, editable]);
  const [candidate, setCandidate] = useState<{ bundle: unknown; preview: SettingsPreview; filename: string } | null>(null);
  const [selected, setSelected] = useState<SettingsSection[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useMessageState(''), [message, setMessage] = useMessageState('');

  async function exportFile() {
    if (!enabled || busy) return;
    const epoch = lifetime.current;
    setBusy(true); setError(''); setMessage('');
    try {
      const { bundle } = await api.export();
      if (epoch !== lifetime.current) return;
      downloadFile(new Blob([JSON.stringify(bundle)], { type: 'application/json;charset=utf-8' }),
        `cuerelay-${scope}-settings-${new Date().toISOString().slice(0, 10)}.json`);
    } catch (reason) { if (epoch === lifetime.current) setError(reason as Error); }
    finally { if (epoch === lifetime.current) setBusy(false); }
  }

  async function chooseFile(file: File) {
    if (!enabled || !editable || busy) return;
    const epoch = lifetime.current;
    setBusy(true); setError(''); setMessage(''); setCandidate(null);
    try {
      const bundle = await readSettingsFile(file);
      if (epoch !== lifetime.current) return;
      const preview = await api.preview(bundle);
      if (epoch !== lifetime.current) return;
      setCandidate({ bundle, preview, filename: file.name });
      setSelected(preview.sections.filter(section => section.allowed && section.key !== 'permissions').map(section => section.key));
    } catch (reason) { if (epoch === lifetime.current) setError(reason as Error); }
    finally { if (epoch === lifetime.current) setBusy(false); }
  }

  async function apply() {
    if (!candidate || !selected.length || !enabled || !editable || busy) return;
    const epoch = lifetime.current;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api.apply(candidate.bundle, selected, candidate.preview.token);
      if (epoch !== lifetime.current) return;
      setCandidate(null); setMessage(msg('settingsTransfer.saved'));
      onImported(result);
    } catch (reason) { if (epoch === lifetime.current) setError(reason as Error); }
    finally { if (epoch === lifetime.current) setBusy(false); }
  }

  return <section className="account-form" aria-label={t('settingsTransfer.title')}>
    <h2>{t('settingsTransfer.title')}</h2>
    <p className="hint">{t('settingsTransfer.savedOnly')}</p>
    <div className="controls">
      <button type="button" disabled={!enabled || !editable || busy} onClick={() => { setError(''); fileInput.current?.click(); }}>{t('settingsTransfer.import')}</button>
      <button type="button" disabled={!enabled || busy} onClick={() => void exportFile()}>{t('settingsTransfer.export')}</button>
    </div>
    <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label={t('settingsTransfer.file')}
      onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void chooseFile(file); }} />
    {candidate && <Modal title={t('settingsTransfer.import')} onClose={busy ? undefined : () => { setCandidate(null); setError(''); }} showCloseButton={false}>
      <p className="settings-transfer-filename">{candidate.filename}</p>
      <p className="hint">{t('settingsTransfer.selectionHelp')}</p>
      <fieldset className="account-form" disabled={busy || !enabled || !editable}>
        {candidate.preview.sections.map(section => <div className="account-form" key={section.key}>
          <label className="permission-option"><input type="checkbox" disabled={!section.allowed} checked={selected.includes(section.key)}
            onChange={event => setSelected(previous => event.target.checked ? [...previous, section.key] : previous.filter(key => key !== section.key))} />
            {t(`settingsTransfer.${section.key}`)}</label>
          <p className="hint">{section.conflicting_originals?.length ? t('settingsTransfer.glossaryConflict', { originals: section.conflicting_originals.join(', ') })
            : !section.allowed ? t('settingsTransfer.noPermission')
            : section.added !== undefined ? t('settingsTransfer.mergeSummary', { added: section.added, updated: section.updated, unchanged: section.unchanged })
              : t(section.changed ? 'settingsTransfer.replace' : 'settingsTransfer.unchanged')}</p>
          {section.creates_project_copy && section.allowed && <p className="hint">{t('settingsTransfer.projectCopy')}</p>}
          {section.key === 'glossary' && section.allowed && <p className="hint">{t('settingsTransfer.glossaryOverwrite')}</p>}
          {section.key === 'permissions' && section.allowed && <p className="hint">{t('settingsTransfer.permissionsWarning')}</p>}
        </div>)}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="controls">
        <button type="button" disabled={busy} onClick={() => { setCandidate(null); setError(''); }}>{t('settingsTransfer.cancel')}</button>
        <button type="button" className="primary" disabled={busy || !enabled || !editable || !selected.length} onClick={() => void apply()}>{t(busy ? 'settingsTransfer.processing' : 'settingsTransfer.apply')}</button>
      </div>
    </Modal>}
    {!candidate && error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
