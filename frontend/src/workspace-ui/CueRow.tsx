import { t } from "../i18n";
import { useLocale } from "../i18n/react";
import { memo, useMemo, useCallback, type MouseEvent } from 'react';
import type { Cue } from '../contracts/subtitles';
import { formatTime } from '../media/playback';
import { cueCps } from './cue-cps';
import type { TextRange } from './cue-search';
import { CueSearchText } from './CueSearchText';
import type { SelectionModifiers } from './line-selection';

interface Props {
  cue: Cue;
  number: number;
  selected: boolean;
  primary: boolean;
  retained?: boolean;
  playing: boolean;
  currentMatch?: TextRange;
  styleName: string | undefined;
  ranges: TextRange[] | undefined;
  menuEnabled: boolean;
  registerRow: (id: string, element: HTMLTableRowElement | null) => void;
  onSelect: (cue: Cue, modifiers: SelectionModifiers) => void;
  onMenu: (cue: Cue, x: number, y: number, keyboard: boolean) => void;
}

/** Immutable cue references and per-row flags keep unrelated edits/playback cheap. */
export const CueRow = memo(function CueRow({ cue, number, selected, primary, retained, playing, currentMatch, styleName,
  ranges, menuEnabled, registerRow, onSelect, onMenu }: Props) {
  useLocale();
  const cps = useMemo(() => cueCps(cue), [cue.text, cue.start_ms, cue.end_ms]);
  const ref = useCallback((element: HTMLTableRowElement | null) => registerRow(cue.id, element), [cue.id, registerRow]);
  function select(event: MouseEvent) {
    onSelect(cue, { ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey });
  }
  return <tr ref={ref} data-cue-id={cue.id} data-filter-retained={retained || undefined} aria-rowindex={number + 1} aria-selected={selected} onClick={select}
    onContextMenu={event => {
      if (!menuEnabled) return;
      event.preventDefault(); onMenu(cue, event.clientX, event.clientY, false);
    }}
    onKeyDown={event => {
      if (!menuEnabled || !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
      event.preventDefault(); event.stopPropagation();
      const rect = event.currentTarget.getBoundingClientRect();
      onMenu(cue, rect.left + 32, rect.bottom, true);
    }}
    className={`${selected ? 'selected' : ''} ${playing ? 'playing' : ''} ${currentMatch ? 'search-current' : ''}`}>
    <td><button className="row-number" aria-label={t("workspaceUi.selectLineValue", { v0: number })} aria-pressed={primary}>{number}</button></td>
    <td className="time-cell">{formatTime(cue.start_ms)}</td>
    <td className="time-cell">{formatTime(cue.end_ms)}</td>
    <td className="cps-cell">{cps ?? '—'}</td>
    <td className="style-cell" title={styleName}>{styleName ?? t("workspaceUi.unknownStyle")}</td>
    <td><button className="cue-text"><CueSearchText text={cue.text} ranges={ranges} current={currentMatch} />{retained && <em className="cue-retained-label"> · {t('workspaceUi.filterRetainedLabel')}</em>}</button></td>
  </tr>;
});
