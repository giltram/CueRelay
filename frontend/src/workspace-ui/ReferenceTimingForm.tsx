import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectReference } from '../contracts/projects';
import type { AssDocument } from '../contracts/subtitles';
import type { MessageValue } from '../contracts/messages';
import { t } from '../i18n';
import { useLocale, useMessageState } from '../i18n/react';
import { previewReferenceTiming } from '../subtitle-model/reference-timing';

export function ReferenceTimingForm(props: {
  document: AssDocument;
  reference: ProjectReference;
  snapshotToken: object;
  pendingTiming: boolean;
  onClose: () => void;
  onApply: (original: AssDocument, reference: ProjectReference, token: object, signal: AbortSignal) => Promise<MessageValue | void>;
}) {
  useLocale();
  const [original] = useState(props.document), [reference] = useState(props.reference), [token] = useState(props.snapshotToken);
  const preview = useMemo(() => previewReferenceTiming(original, reference.cues ?? []), [original, reference]);
  const [busy, setBusy] = useState(false), [error, setError] = useMessageState('');
  const task = useRef<AbortController | null>(null), composing = useRef(false);
  useEffect(() => () => task.current?.abort(), []);
  const stale = props.document !== original || props.reference !== reference || props.snapshotToken !== token;
  const canApply = !busy && !stale && !props.pendingTiming && !preview.exceedsLimit && preview.ranges.length > 0;
  return <form className="time-post-form" onCompositionStart={() => { composing.current = true; }}
    onCompositionEnd={() => { composing.current = false; }}
    onSubmit={event => {
      event.preventDefault();
      if (!canApply || composing.current || task.current) return;
      const controller = new AbortController(); task.current = controller;
      setBusy(true); setError('');
      void props.onApply(original, reference, token, controller.signal)
        .then(message => { if (!controller.signal.aborted && message) setError(message); })
        .catch(reason => { if (!controller.signal.aborted) setError(reason); })
        .finally(() => { if (!controller.signal.aborted) { task.current = null; setBusy(false); } });
    }}>
    <div className="time-post-body">
      <p>{t('reference.timingHelp')}</p>
      <p role="status">{t('reference.timingCounts', { total: preview.total, count: preview.ranges.length, covered: preview.covered, invalid: preview.invalid })}</p>
      {preview.exceedsLimit && <p role="alert" className="error">{t('reference.timingLimit')}</p>}
      {!preview.ranges.length && <p role="status">{t('reference.noCandidates')}</p>}
      {stale && <p role="alert" className="error">{t('reference.timingStale')}</p>}
      {props.pendingTiming && <p role="alert" className="error">{t('workspaceUi.applyOrRestoreTimeDraft')}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
    <div className="time-post-footer"><div className="controls">
      <button type="button" onClick={() => { task.current?.abort(); props.onClose(); }}>{t('projectUi.cancel')}</button>
      <button className="primary" data-reference-timing-apply disabled={!canApply}>{busy ? t('projectUi.processing') : t('reference.generateTiming')}</button>
    </div></div>
  </form>;
}
