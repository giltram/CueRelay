import { t } from "../i18n";
import { useLocale } from "../i18n/react";
import { useEffect, useRef, type ReactNode } from 'react';

export function Modal({ title, children, onClose, showCloseButton = true, initialFocusSelector }: { title: string; children: ReactNode; onClose?: () => void; showCloseButton?: boolean; initialFocusSelector?: string }) {
  useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    if (initialFocusSelector) dialog.querySelector<HTMLElement>(initialFocusSelector)?.focus();
    return () => { dialog.close(); previous?.focus(); };
  }, []);
  return <dialog className="account-dialog" ref={ref} aria-label={title} onCancel={event => {
    // File inputs also emit a bubbling cancel event when their picker closes.
    if (event.target !== event.currentTarget) return;
    event.preventDefault(); onClose?.();
  }}>
    <div className="dialog-heading"><h2>{title}</h2>{onClose && showCloseButton && <button onClick={onClose}>{t("pageUi.close")}</button>}</div>
    {children}
  </dialog>;
}
