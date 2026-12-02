import { useLayoutEffect, useMemo, useRef } from 'react';
import type { AssDocument } from '../contracts/subtitles';
import type { TxtFillingDraft, TxtFragment } from '../contracts/txt-filling';
import { hasBody, txtAssociation, txtCurrentTarget, txtTargetDecision } from '../subtitle-model/txt-filling';
import { t } from '../i18n';
import { orderCues } from '../subtitle-model/cue-order';
import { formatTime } from '../media/playback';
import { fillingErrorKeys, type useTxtFilling } from './use-txt-filling';
import { restoreTxtFragmentSelection, txtFragmentSelection, txtSourceOffset, txtTextareaOffset, type TxtFragmentSelection } from './txt-filling-selection';
import './txt-filling.css';

interface Props {
  session: ReturnType<typeof useTxtFilling>;
  draft?: TxtFillingDraft;
  document: AssDocument;
  disabled: boolean;
  audition: { phase: string; message: string };
}
export function TxtFillingPanel({ session, draft, document, disabled, audition }: Props) {
  const cuesById = useMemo(() => new Map(document.cues.map(cue => [cue.id, cue])), [document.cues]);
  const association = (part: TxtFragment) => txtAssociation(part, cuesById.get(part.assignment?.cueId ?? ''));
  const composing = useRef(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const focusTransfer = useRef<{ selection: TxtFragmentSelection; scrollTop: number } | null>(null);
  const lastReading = useRef(draft?.reading);
  useLayoutEffect(() => { if (session.root.current) session.root.current.scrollTop = draft?.viewportTop ?? 0; }, [draft?.id, session.root]);
  const target = draft ? txtCurrentTarget(draft) : null;
  const cue = cuesById.get(target?.cueId ?? '');
  const targetLine = useMemo(() => orderCues(document.cues).findIndex(item => item.id === target?.cueId) + 1, [document.cues, target?.cueId]);
  useLayoutEffect(() => {
    const root = session.root.current, transfer = focusTransfer.current;
    if (!root || !transfer) return;
    focusTransfer.current = null;
    if (session.editing && editor.current) {
      editor.current.focus({ preventScroll: true });
      const text = draft?.fragments.find(part => part.id === session.editing)?.text ?? '';
      editor.current.setSelectionRange(txtTextareaOffset(text, transfer.selection.start), txtTextareaOffset(text, transfer.selection.end), transfer.selection.direction);
    } else {
      root.focus({ preventScroll: true });
      restoreTxtFragmentSelection(root, transfer.selection);
    }
    root.scrollTop = transfer.scrollTop;
  }, [session.editing, session.root, draft]);
  useLayoutEffect(() => {
    const reading = draft?.reading;
    if (!reading || reading === lastReading.current) return;
    lastReading.current = reading;
    if (session.editing) return;
    const root = session.root.current;
    const part = root?.querySelector<HTMLElement>(`[data-fragment-id="${CSS.escape(reading.fragmentId)}"]`);
    if (!root || !part?.firstChild || part.firstChild.nodeType !== Node.TEXT_NODE) return;
    const range = window.document.createRange();
    range.setStart(part.firstChild, Math.min(reading.offset, part.firstChild.textContent?.length ?? 0));
    range.setEnd(part.firstChild, Math.min(reading.offset + 1, part.firstChild.textContent?.length ?? 0));
    const rect = range.getBoundingClientRect(), viewport = root.getBoundingClientRect();
    // Scroll only the text viewport and keep two lines of context; never move the video/table.
    if (rect.top < viewport.top || rect.bottom > viewport.bottom) root.scrollTop += rect.top - viewport.top - 48;
  }, [draft?.reading, session.editing, session.root]);
  const decision = draft ? txtTargetDecision(draft, document) : null;
  const targetWarning = decision?.kind === 'blocked' ? t(fillingErrorKeys[decision.reason]) : '';
  const changes = draft?.fragments.filter(part => part.assignment && association(part) !== 'filled') ?? [];
  const remaining = draft?.fragments.filter(part => !part.assignment && hasBody(part.text)).length ?? 0;
  return <section className="txt-filling" aria-label={t('workspaceUi.fillingMode')} data-txt-filling data-audition-phase={audition.phase}>
    <div className="txt-filling-toolbar">
      <strong>{t('workspaceUi.fillingMode')}</strong>
      {draft && !session.choosing && <span>{t('workspaceUi.fillingProgressCount', { count: draft.targetIndex })}</span>}
      <button onClick={session.exit}>{t('workspaceUi.fillingExit')}</button>
    </div>
    {session.choosing || !draft ? <div className="txt-filling-start">
      <p>{t('workspaceUi.fillingChooseHint')}</p>
      <label className="file-picker">{t('workspaceUi.fillingChoose')}<input type="file" accept=".txt" aria-label={t('workspaceUi.fillingChoose')} disabled={disabled}
        onChange={event => {
          const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
          if (file && (!draft || window.confirm(t('workspaceUi.fillingReplaceConfirm')))) void session.open(file);
        }} /></label>
    </div> : <>
      <div className="txt-filling-hint" role="status">
        {session.editing ? t('workspaceUi.fillingEditHint') : t('workspaceUi.fillingKeys')}
        <br />{targetWarning || (target && cue ? `${t(decision?.kind === 'replace' ? 'workspaceUi.fillingReplaceCue' : 'workspaceUi.fillingCurrentCue', { line: targetLine })} · ${formatTime(cue.start_ms)} – ${formatTime(cue.end_ms)}` : t('workspaceUi.fillingFinished'))}
        {remaining > 0 && <span> · {t('workspaceUi.fillingRemaining', { count: remaining })}</span>}
      </div>
      {changes.length > 0 && <p className="txt-filling-warning" role="status">{t('workspaceUi.fillingChanges', { count: changes.length })}</p>}
      <div ref={session.root} className={`txt-filling-source${session.editing ? ' is-editing' : ''}`} tabIndex={0}
        aria-label={t('workspaceUi.fillingSourceLabel')} aria-disabled={disabled}
        onKeyDown={event => {
          const plainTab = event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
          const escape = event.key === 'Escape' && Boolean(session.editing);
          if ((!plainTab && !escape) || event.defaultPrevented || composing.current
            || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          if (event.target !== event.currentTarget && event.target !== editor.current) return;
          event.preventDefault(); event.stopPropagation();
          if (event.repeat || disabled) return;
          const input = editor.current;
          if (session.editing && input) {
            const text = draft.fragments.find(part => part.id === session.editing)?.text ?? '';
            focusTransfer.current = { scrollTop: event.currentTarget.scrollTop, selection: {
              fragmentId: session.editing, start: txtSourceOffset(text, input.selectionStart), end: txtSourceOffset(text, input.selectionEnd),
              direction: input.selectionDirection === 'backward' ? 'backward' : 'forward',
            } };
            session.endEditing();
          } else {
            const selection = txtFragmentSelection(event.currentTarget, window.getSelection());
            if (!selection || !draft.fragments.some(part => part.id === selection.fragmentId && !part.assignment)) return;
            focusTransfer.current = { selection, scrollTop: event.currentTarget.scrollTop };
            if (!session.beginEditing(selection.fragmentId)) focusTransfer.current = null;
          }
        }}
        onScroll={event => session.rememberViewport(event.currentTarget.scrollTop)}>
        {draft.fragments.map(part => session.editing === part.id ? <textarea key={part.id} ref={editor}
          aria-label={t('workspaceUi.fillingEditLabel')} value={part.text} disabled={disabled} spellCheck={false}
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
          onChange={event => session.update(part.id, event.target.value)}
          onBlur={session.endEditing} /> : <span key={part.id} data-fragment-id={part.id}
          data-recent={Boolean(part.assignment && part.assignment.cueId === (draft.lastTargetId ?? draft.targets[draft.targetIndex - 1]?.cueId)) || undefined}
          className={part.assignment ? `txt-filled txt-${association(part)}` : 'txt-unfilled'}
          title={part.assignment ? t(association(part) === 'filled' ? 'workspaceUi.fillingAssignedLabel' : 'workspaceUi.fillingChangedLabel') : undefined}>{part.text}</span>)}
      </div>
    </>}
    {(audition.phase === 'error' || audition.phase === 'preparing') && <p className="txt-filling-warning" role="status">{audition.message}</p>}
    {session.error && <p className="txt-filling-warning" role="alert">{session.error}</p>}
  </section>;
}
