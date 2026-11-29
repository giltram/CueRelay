import { useId } from 'react';
import type { AssDocument } from '../contracts/subtitles';
import type { MessageValue } from '../contracts/messages';
import { formatMessage, t } from '../i18n';
import { useLocale } from '../i18n/react';
import { Modal } from '../page-ui/Modal';
import { fillTxtTranslations, type TxtTranslations } from '../subtitle-model/txt-translations';

interface Props {
  document: AssDocument;
  ids: readonly string[];
  parsed?: TxtTranslations;
  working: boolean;
  error?: MessageValue;
  onClose: () => void;
  onApply: () => void;
}

export function TxtImportDialog({ document, ids, parsed, working, error, onClose, onApply }: Props) {
  useLocale();
  const id = useId();
  let problem: MessageValue | undefined;
  if (parsed) {
    try { fillTxtTranslations(document, ids, parsed.lines); }
    catch (reason) { problem = reason as Error; }
  }
  return <Modal title={t('workspaceUi.txtImport')} onClose={onClose} showCloseButton={false}>
    <div className="txt-import-content">
      <p>{t('workspaceUi.txtMappingHint')}</p>
      {parsed && <>
        <p role="status">{t('workspaceUi.txtCounts', { lines: parsed.lines.length, targets: ids.length, skipped: parsed.skippedBlankLines })}</p>
        <label htmlFor={id}>{t('workspaceUi.txtPreview')}</label>
        <textarea id={id} readOnly rows={8} value={parsed.lines.map(line => `${line.sourceLine}: ${line.text}`).join('\n')} />
      </>}
      {working && <p role="status">{t('workspaceUi.txtWorking')}</p>}
      {(problem || error) && <p className="header-error" role="alert">{formatMessage(problem || error)}</p>}
      <div className="controls">
        <button className="primary" disabled={working || !parsed || Boolean(problem)} onClick={onApply}>{t('workspaceUi.txtApply')}</button>
        <button onClick={onClose}>{t('workspaceUi.cancel')}</button>
      </div>
    </div>
  </Modal>;
}
