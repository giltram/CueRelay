import { formatMessage, t } from '../i18n';
import { useLocale } from "../i18n/react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject, type ReactNode } from 'react';
import type { Cue } from '../contracts/subtitles';
import type { ProjectStyle } from '../contracts/styles';
import { CueColumnFilter } from './CueColumnFilter';
import type { CueFilterState } from './use-cue-filters';
import { CueContextMenu, type CueMenuAction } from './CueContextMenu';
import type { SelectionModifiers } from './line-selection';
import type { ShortcutOverrides } from './timing-shortcuts';
import { useCueSearch } from './use-cue-search';
import type { ReplaceCueRequest, ReplaceFeedback } from './cue-replacement';
import { CueSearchBar } from './CueSearchBar';
import { CueRow } from './CueRow';
import { useCueWindow } from './use-cue-window';
import { CueTableHeading } from './CueTableHeading';
import { clampCueColumnWidth, cueColumns, cueRowNumberWidth, cueTableMinimumWidth, defaultCueColumnWidths } from './cue-column-widths';

interface Props {
  cues: Cue[];
  filtering: CueFilterState;
  onSelectMatching: () => void;
  styles: ProjectStyle[];
  selectedId: string | null;
  currentTime: number;
  selectedIds: readonly string[];
  onSelect: (cue: Cue, modifiers?: SelectionModifiers) => void;
  onContextSelect: (cue: Cue) => void;
  onAction: (action: CueMenuAction, cue: Cue) => void;
  editable: boolean;
  hasVideo: boolean;
  shortcutOverrides: ShortcutOverrides;
  searchEnabled: boolean;
  searchEpoch: number;
  onReplace: (request: ReplaceCueRequest, signal: AbortSignal) => Promise<ReplaceFeedback>;
  timeAdjustmentEnabled: boolean;
  onTimeAdjustment: () => void;
  workspace: RefObject<HTMLElement | null>;
  qc?: { open: boolean; label: string; panel: ReactNode; onToggle: () => void; onClose: () => void };
  glossary?: { open: boolean; panel: ReactNode; onToggle: () => void; onClose: () => void };
  revealRequest?: { id: string } | null;
  initialRevealCueId?: string;
}

export function CueTable({ cues, styles, selectedId, currentTime, selectedIds, onSelect, onContextSelect, onAction,
  editable, hasVideo, shortcutOverrides, searchEnabled, searchEpoch, onReplace, timeAdjustmentEnabled, onTimeAdjustment, workspace,
  qc, glossary, revealRequest, initialRevealCueId, filtering, onSelectMatching }: Props) {
  useLocale();
  const [menu, setMenu] = useState<{ x: number; y: number; cueId: string; keyboard: boolean } | null>(null);
  const menuCue = menu ? cues.find(cue => cue.id === menu.cueId) : undefined;
  useEffect(() => { if (!searchEnabled || (menu && !menuCue)) setMenu(null); }, [searchEnabled, menuCue, menu]);
  const closeMenu = () => { setMenu(null); workspace.current?.focus({ preventScroll: true }); };
  const rows = filtering.visible;
  const [widths, setWidths] = useState(defaultCueColumnWidths);
  const [headingMinimumWidth, setHeadingMinimumWidth] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const rowWindow = useCueWindow(rows, scroll, JSON.stringify(widths));
  const reveal = rowWindow.reveal;
  // Initial project restoration must not replay when the QC panel toggles later.
  useEffect(() => { if (initialRevealCueId) reveal(initialRevealCueId); }, []);
  // A narrow side panel can hide the table. Consume each explicit request only once.
  const revealed = useRef<typeof revealRequest>(null);
  useLayoutEffect(() => {
    if (!revealRequest || revealed.current === revealRequest || !pane.current?.clientWidth) return;
    revealed.current = revealRequest;
    if (selectedId === revealRequest.id) reveal(revealRequest.id);
  }, [revealRequest, selectedId, qc?.open, glossary?.open]);
  useEffect(() => {
    if (selectedId && (filtering.active || filtering.clearedForNavigation)) reveal(selectedId);
  }, [selectedId, filtering.active, filtering.clearedForNavigation]);
  const search = useCueSearch({ cues: filtering.matching, filtered: filtering.active, selectedId, epoch: searchEpoch, enabled: searchEnabled, editable, workspace, onSelect, onReveal: reveal, onReplace,
    onShow() { if (pane.current && !pane.current.getClientRects().length) { qc?.onClose(); glossary?.onClose(); } } });
  const highlights = useMemo(() => new Map(search.matches.map(match => [match.cueId, match.ranges])), [search.matches]);
  const handlers = useRef({ onSelect, onContextSelect });
  handlers.current = { onSelect, onContextSelect };
  const selectRow = useCallback((cue: Cue, modifiers: SelectionModifiers) => handlers.current.onSelect(cue, modifiers), []);
  const openMenu = useCallback((cue: Cue, x: number, y: number, keyboard: boolean) => {
    handlers.current.onContextSelect(cue);
    setMenu({ x, y, cueId: cue.id, keyboard });
  }, []);
  const selectedSet = new Set(selectedIds);
  const names = new Map(styles.map(style => [style.id, style.name]));
  const actions = <div className="cue-list-actions">
    <div className="cue-table-tools">
      {filtering.active && <>
        <span className="cue-filter-count" role="status">{t('workspaceUi.filterRowCount', { count: filtering.matching.length, total: cues.length })}</span>
        <button type="button" disabled={!searchEnabled || !filtering.matching.length} onClick={onSelectMatching}>{t('workspaceUi.selectMatchingRows', { count: filtering.matching.length })}</button>
        <button type="button" onClick={filtering.clear}>{t('workspaceUi.clearFilters')}</button>
      </>}
      <button type="button" data-time-adjustment aria-haspopup="dialog" disabled={!timeAdjustmentEnabled} onClick={event => {
        event.currentTarget.focus({ preventScroll: true }); onTimeAdjustment();
      }}>{t('workspaceUi.timeAdjustment')}</button>
      <button data-cue-search aria-label={t('workspaceUi.findSubtitles')} aria-expanded={search.open} aria-pressed={search.open}
        disabled={!searchEnabled} onClick={search.toggle}>{t('workspaceUi.find')}</button>
    </div>
    {qc && <button data-cue-qc aria-label={t('workspaceUi.subtitleQualityCheck')} aria-expanded={qc.open} aria-pressed={qc.open}
      onKeyDown={event => { if (qc.open && event.key === 'Escape') qc.onClose(); }}
      disabled={!searchEnabled} onClick={qc.onToggle}>{qc.label}</button>}
    {glossary && <button data-glossary aria-label={t('workspaceUi.glossary')} aria-expanded={glossary.open} aria-pressed={glossary.open}
      onKeyDown={event => { if (glossary.open && event.key === 'Escape') glossary.onClose(); }}
      disabled={!searchEnabled} onClick={glossary.onToggle}>{t('workspaceUi.glossary')}</button>}
  </div>;
  const table = <table style={{ minWidth: Math.max(cueTableMinimumWidth(widths), headingMinimumWidth) }} aria-rowcount={cues.length + 1}
    onFocusCapture={event => rowWindow.onFocus((event.target as HTMLElement).closest<HTMLTableRowElement>('tr[data-cue-id]')?.dataset.cueId ?? null)}
    onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) rowWindow.onFocus(null); }}
    onKeyDownCapture={event => {
      if (!rowWindow.enabled || event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement, id = target.closest<HTMLTableRowElement>('tr[data-cue-id]')?.dataset.cueId;
      if (id && target.matches(event.shiftKey ? '.row-number' : '.cue-text') && rowWindow.focusAdjacent(id, event.shiftKey)) event.preventDefault();
    }}>
      <colgroup><col style={{ width: cueRowNumberWidth }} />
        {cueColumns.map(column => <col key={column.id} style={{ width: widths[column.id] }} />)}<col />
      </colgroup>
      <thead className="sr-only"><tr><th scope="col">{t("workspaceUi.line")}</th>{cueColumns.map(column => <th key={column.id} scope="col"
        className={column.id === 'cps' ? 'cps-cell' : undefined} aria-label={column.id === 'cps' ? t("workspaceUi.cpsCharactersPerSecond") : undefined}>
        {formatMessage(column.label)}
      </th>)}<th scope="col">{t("workspaceUi.subtitleText")}</th></tr></thead>
      <tbody>{rowWindow.indices.map((index, position) => {
        const cue = rows[index];
        const previousEnd = position ? rowWindow.offsets[rowWindow.indices[position - 1] + 1] : 0;
        const gap = rowWindow.offsets[index] - previousEnd;
        return <Fragment key={cue.id}>
          {gap > 0 && <tr aria-hidden="true" className="cue-spacer"><td colSpan={6} style={{ height: gap }} /></tr>}
          <CueRow cue={cue} number={filtering.numbers.get(cue.id)!} retained={cue.id === filtering.retainedId}
            registerRow={rowWindow.registerRow} onSelect={selectRow} onMenu={openMenu} menuEnabled={searchEnabled}
            selected={selectedSet.has(cue.id)} primary={cue.id === selectedId}
            playing={currentTime >= cue.start_ms && currentTime < cue.end_ms}
            currentMatch={cue.id === search.currentId ? search.currentRange : undefined}
            ranges={highlights.get(cue.id)} styleName={names.get(cue.style_id)} />
        </Fragment>;
      })}{rowWindow.indices.length > 0 && rowWindow.indices.at(-1)! < rows.length - 1 &&
        <tr aria-hidden="true" className="cue-spacer"><td colSpan={6} style={{ height: rowWindow.offsets[rows.length] - rowWindow.offsets[rowWindow.indices.at(-1)! + 1] }} /></tr>}
      </tbody>
    </table>;
  return <section className="cue-list" data-qc-open={qc?.open || glossary?.open || undefined}>
    <CueTableHeading widths={widths} scroll={scroll} actions={actions}
      styleFilter={<CueColumnFilter column="style" styles={styles} filters={filtering.filters} onChange={filtering.change} disabled={!searchEnabled} />}
      textFilter={<CueColumnFilter column="text" styles={styles} filters={filtering.filters} onChange={filtering.change} disabled={!searchEnabled} />} onMinimumWidth={setHeadingMinimumWidth}
      onResize={(column, width) => setWidths(previous => ({ ...previous, [column.id]: clampCueColumnWidth(column, width) }))} />
    <div className="cue-list-body"><div className="cue-table-pane" ref={pane}>
    {search.open && <CueSearchBar search={search} enabled={searchEnabled} editable={editable} />}
    {filtering.retainedId && <p className="cue-filter-note" role="status">{t('workspaceUi.filterRetainedRow')}</p>}
    {filtering.clearedForNavigation && <p className="cue-filter-note" role="status">{t('workspaceUi.filtersClearedForNavigation')}</p>}
    <div className="table-scroll" ref={scroll} data-windowed={rowWindow.enabled || undefined}>{table}{filtering.active && !filtering.matching.length && <p className="empty">{t('workspaceUi.filterNoRows')} <button type="button" onClick={filtering.clear}>{t('workspaceUi.clearFilters')}</button></p>}{!cues.length && <p className="empty">{t("workspaceUi.noSubtitlesYetChooseStartAndEndTimes")}</p>}</div>
    </div>{qc?.open && qc.panel}{glossary?.open && glossary.panel}</div>
    {menu && menuCue && searchEnabled && <CueContextMenu x={menu.x} y={menu.y} keyboard={menu.keyboard} editable={editable}
      targetCount={selectedSet.has(menuCue.id) ? selectedSet.size : 1} hasVideo={hasVideo} overrides={shortcutOverrides}
      onClose={closeMenu} onAction={action => onAction(action, menuCue)} />}
  </section>;
}
