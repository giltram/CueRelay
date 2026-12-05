import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ProjectStyle } from '../contracts/styles';
import { t } from '../i18n';
import { useLocale } from '../i18n/react';
import { foldEnglish } from './cue-search';
import type { CueFilters } from './cue-filters';

/** Native top-layer popover: outside click/Escape close without clearing conditions. */
function ColumnPopover({ label, active, disabled, children }: {
  label: string; active: boolean; disabled: boolean; children: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  function position() {
    const button = trigger.current, popup = panel.current;
    if (!button || !popup) return;
    const bounds = button.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 16);
    popup.style.width = `${width}px`;
    popup.style.left = `${Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8))}px`;
    popup.style.maxHeight = `${Math.max(100, window.innerHeight - 16)}px`;
    popup.style.top = `${Math.max(8, Math.min(bounds.bottom + 4, window.innerHeight - popup.getBoundingClientRect().height - 8))}px`;
  }
  useEffect(() => { if (disabled) panel.current?.hidePopover(); }, [disabled]);
  useEffect(() => {
    if (!open) return;
    const reposition = () => position();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => { window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true); };
  }, [open]);
  return <span className="cue-column-filter" data-cue-filter>
    <button type="button" ref={trigger} className="cue-filter-trigger" popoverTarget={id} disabled={disabled}
      aria-label={active ? t('workspaceUi.filterActive', { column: label }) : t('workspaceUi.filterColumn', { column: label })}
      title={active ? t('workspaceUi.filterActive', { column: label }) : t('workspaceUi.filterColumn', { column: label })}
      aria-haspopup="dialog" aria-expanded={open} data-active={active || undefined}>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M2 3h12L9 8v5l-2-1V8L2 3Z" stroke="currentColor" strokeWidth={active ? 2 : 1.3} fill={active ? 'currentColor' : 'none'} />
      </svg>{active && <span aria-hidden="true" className="cue-filter-active-mark">✓</span>}
    </button>
    <div ref={panel} id={id} popover="auto" role="dialog" aria-label={t('workspaceUi.filterColumn', { column: label })}
      className="cue-filter-panel" onToggle={event => {
        const showing = event.newState === 'open'; setOpen(showing);
        if (showing) { position(); panel.current?.querySelector<HTMLInputElement | HTMLButtonElement>('input, button, select')?.focus({ preventScroll: true }); }
      }} onKeyDown={event => { event.stopPropagation(); }}>
      {children}
    </div>
  </span>;
}

export function CueColumnFilter({ column, styles, filters, onChange, disabled }: {
  column: 'style' | 'text'; styles: ProjectStyle[]; filters: CueFilters;
  onChange: (filters: CueFilters) => void; disabled: boolean;
}) {
  useLocale();
  const [styleQuery, setStyleQuery] = useState('');
  const selected = new Set(filters.styleIds ?? styles.map(style => style.id));
  const options = styles.filter(style => foldEnglish(style.name).includes(foldEnglish(styleQuery)));
  return <ColumnPopover label={t(column === 'style' ? 'workspaceUi.columnStyle' : 'workspaceUi.subtitleText')}
    active={column === 'style' ? filters.styleIds !== null : filters.contains !== '' || filters.textState !== 'all'} disabled={disabled}>
    {column === 'style' ? <>
      <label>{t('workspaceUi.searchStyles')}<input value={styleQuery} onChange={event => setStyleQuery(event.target.value)} /></label>
      <div className="cue-filter-option-actions">
        <button type="button" onClick={() => onChange({ ...filters, styleIds: styles.map(style => style.id) })}>{t('workspaceUi.filterSelectAllStyles')}</button>
        <button type="button" onClick={() => onChange({ ...filters, styleIds: [] })}>{t('workspaceUi.filterDeselectAllStyles')}</button>
      </div>
      <div className="cue-filter-options">{options.map(style => <label key={style.id}>
        <input type="checkbox" checked={selected.has(style.id)} onChange={event => {
          const ids = new Set(selected);
          if (event.target.checked) ids.add(style.id); else ids.delete(style.id);
          onChange({ ...filters, styleIds: [...ids] });
        }} />{style.name}
      </label>)}{!options.length && <p>{t('workspaceUi.filterNoStyles')}</p>}</div>
      <button type="button" onClick={() => onChange({ ...filters, styleIds: null })}>{t('workspaceUi.clearColumnFilter')}</button>
    </> : <>
      <label>{t('workspaceUi.filterContains')}<input value={filters.contains} onChange={event => onChange({ ...filters, contains: event.target.value })} /></label>
      <label>{t('workspaceUi.filterTextState')}<select aria-label={t('workspaceUi.filterTextState')} value={filters.textState}
        onChange={event => onChange({ ...filters, textState: event.target.value as CueFilters['textState'] })}>
        <option value="all">{t('workspaceUi.filterAllText')}</option>
        <option value="empty">{t('workspaceUi.filterEmptyText')}</option>
        <option value="nonempty">{t('workspaceUi.filterNonemptyText')}</option>
      </select></label>
      <button type="button" onClick={() => onChange({ ...filters, contains: '', textState: 'all' })}>{t('workspaceUi.clearColumnFilter')}</button>
    </>}
  </ColumnPopover>;
}
