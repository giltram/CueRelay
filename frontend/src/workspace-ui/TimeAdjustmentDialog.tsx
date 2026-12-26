import { useId, useRef, type ReactNode } from 'react';
import { t } from '../i18n';
import { useLocale } from '../i18n/react';
import { Modal } from '../page-ui/Modal';

export type TimeAdjustmentMode = 'shift' | 'rules' | 'reference';

/** One modal owns focus and cancellation; each mode mounts an independent form. */
export function TimeAdjustmentDialog({ mode, onModeChange, onClose, children, hasReference = false }: {
  mode: TimeAdjustmentMode;
  onModeChange: (mode: TimeAdjustmentMode) => void;
  onClose: () => void;
  children: ReactNode;
  hasReference?: boolean;
}) {
  useLocale();
  const modes: TimeAdjustmentMode[] = hasReference ? ['shift', 'rules', 'reference'] : ['shift', 'rules'];
  const id = useId(), composing = useRef(false);
  return <Modal title={t('workspaceUi.timeAdjustment')} showCloseButton={false} initialFocusSelector="input"
    onClose={() => { if (!composing.current) onClose(); }}>
    <div className="time-adjustment-content" onCompositionStartCapture={() => { composing.current = true; }}
      onCompositionEndCapture={() => { composing.current = false; }}>
      <div className="time-adjustment-tabs" role="tablist" aria-label={t('workspaceUi.timeAdjustment')}>
        {modes.map(item => <button key={item} type="button" role="tab" id={`${id}-${item}`} aria-selected={mode === item}
          aria-controls={`${id}-panel`} tabIndex={mode === item ? 0 : -1}
          onClick={() => { if (!composing.current) onModeChange(item); }}
          onKeyDown={event => {
            if (composing.current || event.nativeEvent.isComposing) return;
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const index = modes.indexOf(mode);
            const next = modes[event.key === 'Home' ? 0 : event.key === 'End' ? modes.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : modes.length - 1)) % modes.length];
            onModeChange(next);
            document.getElementById(`${id}-${next}`)?.focus();
          }}>{t(item === 'shift' ? 'workspaceUi.timeAdjustmentShift' : item === 'rules' ? 'workspaceUi.timeAdjustmentRules' : 'reference.timingTab')}</button>)}
      </div>
      <div className="time-adjustment-panel" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${mode}`}>
        {children}
      </div>
    </div>
  </Modal>;
}
