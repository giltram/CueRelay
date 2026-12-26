import { useVad } from '../media/vad/use-vad';
import { availableSpeechRanges, appendSpeechRanges } from './auto-timing';
import { ReferencePanel, ReferenceToggle } from '../reference-subtitles/ReferencePanel';
import { type MessageValue, describe, MessageError } from '../contracts/messages';
import { formatMessage, msg, t } from '../i18n';
import { useMessageState, useLocale } from '../i18n/react';
import { PageLayout, HeaderNotice } from '../page-ui/PageLayout';
import { diagnosticId } from '../diagnostics/identifier';
import { captureDiagnosticOrigin, reportFailure } from '../diagnostics/errors';
import { diagnostics, noteIgnored, provideWorkspaceStatus, safeError } from '../diagnostics';
import { useCallback, useEffect, useId, useMemo, useRef, useState, useImperativeHandle, type Ref, type ReactNode } from 'react';
import type { ProjectReference, ProjectDetail, ProjectSaveRequest, ProjectSaveResult } from '../contracts/projects';
import type { AssDocument, Cue, SplitResult, StyleResult } from '../contracts/subtitles';
import type { StyleOperation } from '../contracts/styles';
import type { JsonRequest } from '../contracts/http';
import { localStyleOperation } from '../project-data/styles-api';
import { ProjectStyleManager } from '../style-ui/ProjectStyleManager';
import '../style-ui/style-management.css';
import { videoStorageKey, type InitialVideo } from '../media/video-file-access';
import { EMPTY_KEYFRAMES } from '../media/keyframe-index';
import { useVideoKeyframes } from '../media/use-video-keyframes';
import { LocalVideoPlayer } from '../media/LocalVideoPlayer';
import { auditionRange, formatTime, isFullscreenPlaybackShortcut, parseTime, seekVideo, type AuditionMode } from '../media/playback';
import { AssImportError, downloadFile, exportAss, loadEmptyDocument } from '../project-data/ass-api';
import { AssCompatibilityReport } from '../subtitle-import-ui/AssCompatibilityReport';
import type { AssCompatibilityReport as CompatibilityReport } from '../contracts/ass-compatibility';
import { exportSrt, importSubtitleFile } from '../project-data/subtitle-api';
import { useCueFilters } from './use-cue-filters';
import { CueTable } from './CueTable';
import { TimePointControl } from './TimePointControl';
import { ResizableWorkbench } from './ResizableWorkbench';
import { workbenchLayoutKey } from './workbench-layout-storage';
import { projectPositionKey, readProjectPosition } from './project-position-storage';
import { useProjectPosition } from './use-project-position';
import { bindingFor, timingActions, effectiveBindings, isEditingShortcut, timingShortcut, type ShortcutOverrides } from './timing-shortcuts';
import { handleSubtitleFocusShortcut } from './subtitle-focus';
import { commitTiming } from './commit-timing';
import { changeBoundaryDraft, linkedBoundaryTargets, overwriteTimingDrafts } from './linked-boundaries';
import { playheadBoundary } from './playhead-boundary';
import { deleteLines, type LineEditResult } from './line-edits';
import { lineSelection, selectedLineIds, type SelectionModifiers } from './line-selection';
import { assignLineStyle, selectedLineStyle } from './line-styles';
import { isLineAction } from './line-actions';
import { useLineCommands } from './use-line-commands';
import type { PasteField } from '../project-data/ass-api';
import { PasteOverDialog } from './PasteOverDialog';
import { TimeShiftForm, type TimeShiftScope } from './TimeShiftForm';
import { useTxtFilling } from './use-txt-filling';
import { TxtFillingPanel, type TxtFillingPanelHandle } from './TxtFillingPanel';
import { txtCurrentTarget } from '../subtitle-model/txt-filling';
import { DEFAULT_CUE_DURATION_MS, initializeDocument } from './cue-defaults';
import { AudioTimeline } from './audio-timeline/AudioTimeline';
import type { AudioDisplayMode } from '../media/audio/analysis-types';
import { useAudioAudition } from '../media/audio/use-audio-audition';
import { useAssPreview } from '../ass-preview/use-ass-preview';
import { previewDocument } from './preview-document';
import { useEditHistory } from './use-edit-history';
import { useCueSplit } from './use-cue-split';
import { sameEdit, type EditState } from './edit-history';
import { orderCues } from '../subtitle-model/cue-order';
import { subtitleExportFilename } from './export-filename';
import { defaultQcRules } from '../contracts/qc-rules';
import { useSubtitleQc } from './use-subtitle-qc';
import { GlossaryPanel } from '../glossary-ui/GlossaryPanel';
import { useTermInsertion } from './use-term-insertion';
import { SubtitleQcPanel } from './SubtitleQcPanel';
import { WorkspaceDraftNotice } from './WorkspaceDraftNotice';
import type { DraftContent, WorkspaceDraft } from '../workspace-drafts/model';
import { useWorkspaceDraft, type SavedTxtRecovery } from './use-workspace-draft';
import { unappliedTiming, workspaceChanges } from './workspace-changes';
import { sameSnapshotValue } from '../subtitle-model/snapshot-equality';
import { TimeAdjustmentDialog, type TimeAdjustmentMode } from './TimeAdjustmentDialog';
import { ReferenceTimingForm } from './ReferenceTimingForm';
import { appendReferenceTiming, previewReferenceTiming } from '../subtitle-model/reference-timing';
import { TimePostProcessingForm } from './TimePostProcessingForm';
import { batchSamples } from '../subtitle-model/batch-samples';
import type { PostProcessingPreview } from '../subtitle-model/timeline-post-processing';
import { shiftCueTimes } from '../subtitle-model/time-shift';
import type { FixPlan } from '../subtitle-qc/plan-fixes';
import { replaceCueText, type ReplaceCueRequest, type ReplaceFailure, type ReplaceFeedback } from './cue-replacement';

const timeShiftErrors = {
  'invalid-offset': 'workspaceUi.timeShiftInvalidOffset',
  'out-of-range': 'workspaceUi.timeShiftOutOfRange',
  'invalid-interval': 'workspaceUi.timeShiftInvalidInterval',
} as const;

const replaceErrors = {
  'invalid-input': 'workspaceUi.replacementInvalidInput',
  'stale-match': 'workspaceUi.replacementStale',
  'changed-syntax': 'workspaceUi.replacementChangesSyntax',
  'text-too-long': 'server.subtitleTextMustBeAStringOfAtMost',
  'document-too-large': 'server.assTextMustNotExceed1Mib',
} as const satisfies Record<ReplaceFailure, string>;

export interface WorkbenchLeaveState {
  unsaved: boolean;
  pendingTiming: boolean;
  canSave: boolean;
  busy: boolean;
}
export interface WorkbenchHandle {
  leaveState: () => WorkbenchLeaveState;
  saveProject: () => Promise<boolean>;
  exportDraft: () => Promise<void>;
  discardDraft: () => Promise<void>;
}
interface Props {
  ref?: Ref<WorkbenchHandle>;
  header?: ReactNode;
  diagnosticOwner?: number;
  title?: ReactNode;
  shortcutsPaused?: boolean;
  shortcutOverrides?: ShortcutOverrides;
  audioMode?: AudioDisplayMode;
  slowAuditionRate?: number;
  mouseSetsCueBoundary?: boolean;
  showKeyframes?: boolean;
  showVideoKeyframes?: boolean;
  showAutoTiming?: boolean;
  project?: ProjectDetail;
  initialSelectedCueId?: string;
  initialMedia?: InitialVideo;
  mediaOwnerId?: number;
  readOnly?: boolean;
  glossaryEditable?: boolean;
  visible?: boolean;
  onSave?: (input: ProjectSaveRequest) => Promise<ProjectSaveResult>;
  styleRequest?: JsonRequest;
  styleOrganizationId?: number;
  canCreateTemplate?: boolean;
  draftScope?: string;
  onCheckDraftRevision?: () => Promise<number | null>;
  onLeaveStateChange?: (state: WorkbenchLeaveState | null) => void;
}

export function EditorWorkbench({ ref, header, title, diagnosticOwner, shortcutsPaused = false, shortcutOverrides = {}, audioMode = 'spectrum', slowAuditionRate = 0.75, showKeyframes = true, showVideoKeyframes = true, showAutoTiming = false, mouseSetsCueBoundary = true, project, initialSelectedCueId, initialMedia, mediaOwnerId, readOnly = false, glossaryEditable, visible = true, onSave, styleRequest, styleOrganizationId, canCreateTemplate, draftScope, onCheckDraftRevision, onLeaveStateChange }: Props) {
  useLocale();
  const positionKey = project && mediaOwnerId !== undefined
    ? projectPositionKey(mediaOwnerId, project.organization_id, project.id, project.media) : undefined;
  const [initialPosition] = useState(() => readProjectPosition(positionKey));
  const initialCue = project?.document.cues.find(cue => cue.id === (initialPosition ? initialPosition.selectedCueId : initialSelectedCueId));
  const edits = useEditHistory({
    document: project?.document ?? null, selectedId: initialCue?.id ?? null,
    selectedIds: initialCue ? [initialCue.id] : [], selectionAnchorId: initialCue?.id ?? null,
    startText: formatTime(initialCue?.start_ms ?? 0),
    endText: formatTime(initialCue?.end_ms ?? DEFAULT_CUE_DURATION_MS), unselectedEndMs: DEFAULT_CUE_DURATION_MS,
  }, diagnosticOwner);
  const { document, selectedId, startText, endText } = edits.state;
  const selected = document?.cues.find(cue => cue.id === selectedId);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const referencePanelId = useId();
  const referenceCues = mediaOwnerId !== undefined ? project?.reference?.cues : null;
  const [referenceCollapsed, setReferenceCollapsed] = useState(false);
  const [referenceLocateRequest, setReferenceLocateRequest] = useState(0);
  useEffect(() => { if (!referenceCues) setReferenceCollapsed(false); }, [referenceCues]);
  const [duration, setDuration] = useState(0);
  const [timeAdjustmentMode, setTimeAdjustmentMode] = useState<TimeAdjustmentMode | null>(null);
  const postProcessingOpen = timeAdjustmentMode === 'rules';
  const timeShiftOpen = timeAdjustmentMode === 'shift';
  const keyframes = useVideoKeyframes(mediaFile, (showKeyframes || showVideoKeyframes || postProcessingOpen) && visible);
  const audioAudition = useAudioAudition(mediaFile, video, visible);
  const cancelAudition = audioAudition.stop;
  const [error, setErrorState] = useMessageState('');
  const [importReport, setImportReport] = useState<{ filename: string; report: CompatibilityReport } | null>(null);
  const setError = useCallback((message: MessageValue) => {
    if (message) diagnostics.record('workspace', 'user_error', 'error', { error: safeError(message instanceof Error ? message : new Error()) });
    setErrorState(message);
  }, []);
  const [busy, setBusy] = useState(false);
  const [stylesOpen, setStylesOpen] = useState(false);
  const [hasImportedDocument, setHasImportedDocument] = useState(false);
  const [savedRevision, setSavedRevision] = useState(project?.revision ?? 0);
  const [savedDocument, setSavedDocument] = useState(project?.document);
  const localBaseline = useRef<AssDocument>(null);
  const [checkedRevision, setCheckedRevision] = useState<number | null>(null);
  const isProject = Boolean(project);
  const { documentChanged, timingDraft, unsaved } = useMemo(
    () => workspaceChanges(edits.state, isProject ? savedDocument : localBaseline.current),
    [edits.state, isProject, savedDocument]);
  const pendingTiming = timingDraft !== null;
  const draftContent = useMemo<DraftContent | null>(() => {
    if (!draftScope || !document || (!unsaved && !edits.state.txtFilling)) return null;
    return { document, txtFilling: edits.state.txtFilling, timing: timingDraft, baseRevision: isProject ? savedRevision : null,
      localTimingOnly: !isProject && !documentChanged ? true : undefined };
  }, [draftScope, document, isProject, documentChanged, unsaved, savedRevision, timingDraft, edits.state.txtFilling]);
  const [mediaVerified, setMediaVerified] = useState(false);
  const [saveMessage, setSaveMessage] = useMessageState('');
  useEffect(() => { setSaveMessage(''); }, [document]);
  const canEdit = !readOnly && (!project || mediaVerified);
  const onVerifiedChange = useCallback((value: boolean) => setMediaVerified(value), []);
  const [hasEdits, setHasEdits] = useState(false);
  const [pendingImport, setPendingImport] = useState<File | null>(null);
  const [srtImported, setSrtImported] = useState(false);
  const [exportFormat, setExportFormat] = useState<'ass' | 'srt'>('ass');
  const composing = useRef(false);
  const workbench = useRef<HTMLElement>(null);
  const textEditor = useRef<HTMLTextAreaElement>(null);
  const txtFillingPanel = useRef<TxtFillingPanelHandle>(null);
  const textEditorId = useId();
  const styleSelectId = useId();
  const transforming = useRef(false);
  const lineCommands = useLineCommands({ current: edits.current, apply: applyLineEdit, overwrite: overwriteLineFields,
    active: visible && !shortcutsPaused && !pendingImport && !stylesOpen && !timeAdjustmentMode, editable: canEdit,
    pending: transforming, composing, onBusy: setBusy, file: mediaFile, video, duration });
  const pasteOver = lineCommands.over;
  const controlsAvailable = visible && !shortcutsPaused && !busy && !pendingImport && !stylesOpen && !pasteOver;
  const controlsEnabled = controlsAvailable && !timeAdjustmentMode;
  const savedTxtRecovery = useMemo<SavedTxtRecovery | undefined>(() => {
    if (!isProject || !savedDocument || !onCheckDraftRevision || unsaved || edits.state.txtFilling
      || readOnly || !controlsEnabled) return undefined;
    const state = edits.state;
    return { document: savedDocument, revision: savedRevision, checkRevision: onCheckDraftRevision,
      revisionChecked: setCheckedRevision,
      restore: candidate => {
        if (edits.current() !== state) return false;
        // Keep the loaded server document, selection and raw timing untouched; only add personal TXT.
        edits.baseline({ ...state, txtFilling: candidate.txtFilling });
        return true;
      } };
  }, [isProject, savedDocument, savedRevision, onCheckDraftRevision, unsaved, edits.state, readOnly, controlsEnabled]);
  const draft = useWorkspaceDraft(draftScope, draftContent, savedTxtRecovery);
  const filling = useTxtFilling({ selected, speakerRules: project?.speaker_rules, current: edits.current, edit: edits.edit, navigate: edits.navigate, blocked: !controlsEnabled,
    finish: edits.finish, travel: edits.travel, pending: transforming, onBusy: setBusy,
    active: visible && !shortcutsPaused && !pendingImport && !stylesOpen && !pasteOver && !timeAdjustmentMode && canEdit,
    stop: cancelAudition, play: cue => audioAudition.start(auditionRange('selection', cue.start_ms, cue.end_ms, duration)) });
  const filtering = useCueFilters(edits, filling.enabled);
  const fillingTargetId = filling.choosing || !edits.state.txtFilling ? filling.startCueId
    : txtCurrentTarget(edits.state.txtFilling)?.cueId ?? null;
  useProjectPosition({ storageKey: positionKey, initialPosition,
    selectedCueId: filling.enabled ? fillingTargetId ?? null : selectedId,
    video, verified: mediaVerified, visible, onTime: setCurrentTime });
  const referenceCue = filling.enabled ? document?.cues.find(cue => cue.id === fillingTargetId) : selected;

  const vad = useVad(mediaFile, duration, visible && canEdit && showAutoTiming, edits.epoch);
  const vadCount = useMemo(() => document && vad.phase === 'ready' ? availableSpeechRanges(document, vad.ranges).length : 0, [document, vad.phase, vad.ranges]);
  const vadBlocked = !showAutoTiming || !controlsEnabled || !canEdit || filling.enabled || pendingTiming || !document || !mediaFile || duration <= 0;
  function applyAutoTiming() {
    if (vadBlocked || vad.phase !== 'ready') return;
    const state = edits.current();
    if (!state.document || unappliedTiming(state, state.document.cues.find(cue => cue.id === state.selectedId))) return;
    try {
      const next = appendSpeechRanges(state.document, vad.ranges, () => `new-${crypto.randomUUID()}`);
      if (next !== state.document) {
        edits.edit({ ...state, document: next }); setHasEdits(true); cancelAudition();
      }
      vad.cancel();
    } catch { setError(msg('workspaceUi.vadLimit')); }
  }

  const canAdjustTime = !filling.enabled && controlsAvailable && canEdit && Boolean(document && (document.cues.length || referenceCues));
  // Async format validation must recheck the live permission/reference context.
  const referenceApplication = useRef({ canAdjustTime, reference: project?.reference });
  referenceApplication.current = { canAdjustTime, reference: mediaOwnerId !== undefined ? project?.reference : undefined };
  useEffect(() => { if (!referenceCues && timeAdjustmentMode === 'reference') setTimeAdjustmentMode('shift'); }, [referenceCues, timeAdjustmentMode]);
  const cueSplit = useCueSplit({ state: edits.state, epoch: edits.epoch, current: edits.current, editor: textEditor,
    pending: transforming, composing, active: visible && !shortcutsPaused && !pendingImport && !stylesOpen && !pasteOver && !timeAdjustmentMode && !filling.enabled,
    editable: canEdit, video, duration, getAuditionPosition: audioAudition.getPosition, stopAudition: cancelAudition,
    onTime: setCurrentTime, onBusy: setBusy, apply: applyCueSplit });
  useEffect(() => { if (!visible) { video?.pause(); cancelAudition(); setStylesOpen(false); lineCommands.close(); } }, [visible, video]);
  useEffect(() => { if (!canAdjustTime) { setTimeAdjustmentMode(null); } }, [canAdjustTime]);
  useEffect(() => {
    if (!controlsEnabled) edits.finish();
  }, [controlsEnabled]);
  const selectedIds = useMemo(() => selectedLineIds(edits.state), [edits.state]);
  const selectedStyleId = document ? selectedLineStyle(document, selectedIds) : '';
  // Inspection/export operates on the retained document, even after session expiry.
  const qcEnabled = visible && !pendingImport && !stylesOpen && !pasteOver && !timeAdjustmentMode;
  const glossaryEnabled = qcEnabled && !shortcutsPaused && !filling.enabled;
  const qcContext = useMemo(() => ({}), [diagnosticOwner, mediaOwnerId, readOnly, mediaVerified, project?.organization_id, project?.id]);
  const qc = useSubtitleQc(document, project?.media.duration_ms ?? (duration > 0 ? duration : null), qcEnabled, project?.qc_rules?.rules ?? defaultQcRules, mediaOwnerId !== undefined ? styleRequest : undefined, project?.organization_id, project?.id, qcContext);
  const qcFixApplying = useRef(false);
  const qcFixAllowed = canEdit && qcEnabled && !shortcutsPaused && !filling.enabled && !filling.choosing;
  const qcFixGuard = useRef({ allowed: qcFixAllowed, context: qcContext });
  qcFixGuard.current = { allowed: qcFixAllowed, context: qcContext };
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const termInsertion = useTermInsertion({ cueId: selectedId, text: selected?.text ?? '', epoch: edits.epoch,
    editor: textEditor, enabled: canEdit && glossaryEnabled && !busy && Boolean(selected), isComposing: () => composing.current,
    onEdit: text => updateCue({ text }) });
  const [revealRequest, setRevealRequest] = useState<{ id: string } | null>(null);
  function closeQc() { qc.close(); workbench.current?.focus({ preventScroll: true }); }
  function selectQcCue(cue: Cue) {
    selectCueFromTable(cue);
    setRevealRequest({ id: cue.id });
    workbench.current?.focus({ preventScroll: true });
  }
  const textFocusBinding = effectiveBindings('toggle-text-focus', shortcutOverrides)[0];
  const cueRows = useMemo(() => orderCues(document?.cues ?? []), [document?.cues]);
  const preview = useMemo(() => previewDocument(document, filling.enabled ? null : selectedId, startText, endText, edits.state.linkedTiming), [document, selectedId, startText, endText, filling.enabled, edits.state.linkedTiming]);
  const subtitles = useAssPreview(video, mediaFile, preview.document, exportAss, visible);
  const statusReader = useRef<() => import('../diagnostics/schema').WorkspaceStatus>(() => { throw new Error('not_ready'); });
  statusReader.current = () => ({
    projectId: project?.id ?? null, visible,
    unsaved,
    revision: project ? savedRevision : null, editable: canEdit,
    video: { loaded: Boolean(mediaFile), verified: mediaVerified, readyState: video?.readyState ?? null, networkState: video?.networkState ?? null,
      duration: video && Number.isFinite(video.duration) ? video.duration : null, width: video?.videoWidth || null, height: video?.videoHeight || null, errorCode: video?.error?.code ?? null },
    audition: audioAudition.state.phase, preview: subtitles.active ? subtitles.status.phase : 'inactive',
  });
  useEffect(() => diagnosticOwner === undefined ? undefined : provideWorkspaceStatus(diagnosticOwner, () => statusReader.current(), project?.organization_id ?? styleOrganizationId), [diagnosticOwner, project?.organization_id, styleOrganizationId]);
  useEffect(() => {
    const changed = () => {
      if (video && window.document.fullscreenElement?.contains(video)) cancelAudition();
    };
    changed();
    window.document.addEventListener('fullscreenchange', changed);
    return () => window.document.removeEventListener('fullscreenchange', changed);
  }, [video, cancelAudition]);

  useEffect(() => {
    if (project) return;
    let active = true;
    loadEmptyDocument().then(value => {
      if (!active || edits.current().document) return;
      const initial = initializeDocument(value, () => `new-${crypto.randomUUID()}`);
      localBaseline.current = initial;
      edits.baseline(withSelection({ ...edits.current(), document: initial }, initial.cues[0]));
    })
      .catch(reason => { if (active && !edits.current().document) setError(reason instanceof MessageError ? reason : msg("workspaceUi.cannotConnectToTheAssServiceStartDjango")); });
    return () => { active = false; };
  }, []);

  const txtRecoveryFailed = Boolean(edits.state.txtFilling && draft.status === 'failed');
  const leaveState = useMemo<WorkbenchLeaveState>(() => ({
    unsaved: unsaved || txtRecoveryFailed, pendingTiming,
    canSave: Boolean(!txtRecoveryFailed && project && onSave && canEdit && documentChanged && !pendingTiming && !busy && !pendingImport),
    busy: Boolean(busy || pendingImport),
  }), [unsaved, txtRecoveryFailed, pendingTiming, project, onSave, canEdit, documentChanged, busy, pendingImport]);
  useEffect(() => { onLeaveStateChange?.(leaveState); }, [onLeaveStateChange, leaveState]);
  useEffect(() => () => onLeaveStateChange?.(null), [onLeaveStateChange]);
  const hasProtectedContent = leaveState.unsaved || leaveState.busy;

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (hasProtectedContent) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [hasProtectedContent]);

  function run(action: () => void | Promise<void>) {
    setError('');
    const origin = captureDiagnosticOrigin(), operationId = diagnosticId();
    const failed = (reason: unknown) => { reportFailure('workspace', action.name || 'action', reason, origin, operationId); setErrorState(reason as Error); };
    try { void Promise.resolve(action()).catch(failed); }
    catch (reason) { failed(reason); }
  }

  function draftAction(action: () => Promise<void>) {
    if (transforming.current || busy) return;
    transforming.current = true; setBusy(true);
    run(async () => {
      try { await action(); }
      finally { transforming.current = false; setBusy(false); }
    });
  }

  function restoreDraft(record: WorkspaceDraft) {
    if (draftContent || readOnly) return;
    draftAction(async () => {
      if (project) {
        await accessDraft(record, 'read');
        const latest = await onCheckDraftRevision?.();
        if (typeof latest !== 'number') return;
        setCheckedRevision(latest);
        if (latest !== savedRevision || latest !== record.baseRevision) return;
      }
      const candidate = await accessDraft(record, 'restore');
      const { document, timing } = candidate;
      const restored = savedDocument && sameSnapshotValue(savedDocument, document) ? savedDocument : document;
      const cue = timing?.cueId === null ? undefined
        : restored.cues.find(cue => cue.id === timing?.cueId) ?? restored.cues[0];
      const state = withSelection({ ...edits.current(), document: restored, txtFilling: candidate.txtFilling }, cue);
      if (timing) {
        if (timing.cueId === null) {
          // Older drafts omit the baseline. Infer it from the snapshot and
          // preserve a recorded edit if its values happen to match that guess.
          let legacyEndMs = restored === savedDocument ? DEFAULT_CUE_DURATION_MS : 0;
          if (timing.startText === state.startText && timing.endText === formatTime(legacyEndMs)) {
            legacyEndMs = legacyEndMs === 0 ? DEFAULT_CUE_DURATION_MS : 0;
          }
          state.unselectedEndMs = timing.unselectedEndMs ?? legacyEndMs;
        }
        state.startText = timing.startText;
        state.endText = timing.endText;
        state.linkedTiming = timing.linkedTiming;
      }
      if (!project) {
        if (candidate.localTimingOnly) localBaseline.current = restored;
        setHasImportedDocument(true);
      }
      edits.baseline(state);
      cancelAudition();
    });
  }

  async function accessDraft(record: WorkspaceDraft, action: 'read' | 'restore' | 'discard') {
    const candidate = await draft.accessCandidate(record, action).catch(() => {
      throw new MessageError(msg('workspaceUi.draftActionFailed'));
    });
    if (!candidate) throw new MessageError(msg('workspaceUi.draftUnavailable'));
    return candidate;
  }

  function withSelection(state: EditState, cue?: Cue): EditState {
    return { ...state, linkedTiming: undefined, selectedId: cue?.id ?? null, selectedIds: cue ? [cue.id] : [], selectionAnchorId: cue?.id ?? null,
      startText: formatTime(cue?.start_ms ?? 0), endText: formatTime(cue?.end_ms ?? 0), unselectedEndMs: 0 };
  }

  function selectCue(cue: Cue) {
    const current = edits.current();
    // Only changing the active row discards its uncommitted timing draft.
    edits.navigate(current.selectedId === cue.id ? current : withSelection(current, cue)); cancelAudition();
  }

  function selectCueFromTable(cue: Cue, modifiers: SelectionModifiers = {}) {
    if (transforming.current || !controlsEnabled || composing.current) return;
    if (filling.enabled) {
      filling.selectTarget(cue.id);
      setReferenceLocateRequest(value => value + 1);
      filling.root.current?.focus({ preventScroll: true });
      return;
    }
    run(() => {
      const state = edits.current();
      const selection = lineSelection(state, cue.id, filtering.visible.map(item => item.id), modifiers);
      const active = state.document?.cues.find(item => item.id === selection.selectedId);
      const next = state.selectedId === selection.selectedId ? state : withSelection(state, active);
      edits.navigate({ ...next, ...selection }); cancelAudition();
      setReferenceLocateRequest(value => value + 1);
      if (active && video && duration) {
        video.pause(); seekVideo(video, active.start_ms); setCurrentTime(video.currentTime * 1000);
      }
    });
  }

  function selectMatchingCues() {
    if (!controlsEnabled || filling.enabled || transforming.current || composing.current || !filtering.matching.length) return;
    const state = edits.current();
    const active = filtering.matching.find(cue => cue.id === state.selectedId) ?? filtering.matching[0];
    const next = active.id === state.selectedId ? state : withSelection(state, active);
    edits.navigate({ ...next, selectedIds: filtering.matching.map(cue => cue.id), selectionAnchorId: active.id });
    cancelAudition();
  }

  function selectCueForContext(cue: Cue) {
    if (transforming.current) return;
    const state = edits.current();
    // Right click must preserve the playhead for video-time commands.
    if (!selectedLineIds(state).includes(cue.id)) selectCue(cue);
    else if (state.selectedId !== cue.id) edits.navigate({ ...withSelection(state, cue), selectedIds: selectedLineIds(state), selectionAnchorId: state.selectionAnchorId });
  }

  function changeTimeDraft(which: 'start' | 'end', value: string, inputKey?: string, nativeHistory = false) {
    edits.edit({ ...edits.current(), [which === 'start' ? 'startText' : 'endText']: value }, inputKey, nativeHistory);
    cancelAudition(); setHasEdits(true);
  }

  function changeAudioBoundary(point: 'start' | 'end', time: number) {
    if (point !== 'end' || !audioAudition.updateEnd(Math.min(time, duration))) cancelAudition();
    setHasEdits(true);
  }

  function updateCue(patch: Partial<Cue>, inputKey?: string, nativeHistory = false) {
    if (!canEdit) throw new MessageError(describe("workspaceUi.theProjectIsReadOnlyOrTheLocal", "项目只读或尚未验证本地片源。"));
    const state = edits.current();
    const cue = state.document?.cues.find(item => item.id === state.selectedId);
    if (!state.document || !cue) throw new MessageError(describe("workspaceUi.selectASubtitleLineFirst", "请先选择一条字幕行"));
    if (Object.entries(patch).every(([key, value]) => cue[key as keyof Cue] === value)) return;
    edits.edit({ ...state, document: { ...state.document, cues: state.document.cues.map(item => item.id === cue.id ? { ...item, ...patch } : item) } }, inputKey, nativeHistory);
    setHasEdits(true);
  }

  function updateSelectedStyle(styleId: string) {
    if (!canEdit) throw new MessageError(describe("workspaceUi.theProjectIsReadOnlyOrTheLocal", "项目只读或尚未验证本地片源。"));
    const state = edits.current();
    const ids = selectedLineIds(state);
    if (!state.document || !ids.length) throw new MessageError(describe("workspaceUi.selectASubtitleLineFirst", "请先选择一条字幕行"));
    const document = assignLineStyle(state.document, ids, styleId);
    if (document === state.document) return;
    edits.edit({ ...state, document });
    setHasEdits(true);
  }

  async function applyCueReplacement(request: ReplaceCueRequest, signal: AbortSignal): Promise<ReplaceFeedback> {
    const snapshot = edits.current().document;
    if (!snapshot || !canEdit || !controlsEnabled || transforming.current || composing.current) {
      return { message: msg('workspaceUi.replacementStale') };
    }
    const result = replaceCueText(snapshot, request);
    if ('reason' in result) return { message: msg(replaceErrors[result.reason]) };
    if (result.document === snapshot) return { count: 0 };
    try {
      await exportAss(result.document, signal);
    } catch (error) {
      return { message: error instanceof MessageError ? msg('workspaceUi.replacementRejected', { reason: error })
        : msg('workspaceUi.replacementValidationFailed') };
    }
    const current = edits.current();
    if (signal.aborted || transforming.current || composing.current || current.document !== snapshot) {
      return { message: msg('workspaceUi.replacementStale') };
    }
    const next = { ...current, document: result.document };
    if (result.change) edits.batch(next, result.change);
    else edits.edit(next);
    setHasEdits(true);
    return { count: result.count };
  }

  async function applyQcFix(plan: FixPlan, signal: AbortSignal): Promise<MessageValue | void> {
    const report = qc.report, context = qcContext;
    const valid = () => !signal.aborted && report && qc.isCurrent(report)
      && qcFixGuard.current.allowed && qcFixGuard.current.context === context
      && edits.current().document === report.document && !composing.current;
    if (busy || transforming.current || !valid()) return msg('workspaceUi.replacementStale');
    if (!plan.changes.length) return;
    transforming.current = true; qcFixApplying.current = true; setBusy(true);
    try {
      await exportAss(plan.document, signal);
      if (!valid()) return msg('workspaceUi.replacementStale');
      // Read the latest navigation/time drafts. The report owns only applied text.
      qc.recheckAfterChange(report!.phase);
      edits.batch({ ...edits.current(), document: plan.document }, { kind: 'qc_fix', affectedCueCount: plan.changes.length, samples: [] });
      setHasEdits(true);
    } catch (error) {
      return error instanceof MessageError ? msg('workspaceUi.replacementRejected', { reason: error })
        : msg('workspaceUi.replacementValidationFailed');
    } finally { transforming.current = false; qcFixApplying.current = false; setBusy(false); }
  }

  async function applyReferenceTiming(original: AssDocument, reference: ProjectReference, token: object, signal: AbortSignal): Promise<MessageValue | void> {
    const valid = () => !signal.aborted && referenceApplication.current.canAdjustTime
      && referenceApplication.current.reference === reference && edits.current() === token
      && edits.current().document === original;
    if (timeAdjustmentMode !== 'reference' || transforming.current || !valid() || !reference.cues) return msg('reference.timingStale');
    const state = edits.current();
    if (unappliedTiming(state, original.cues.find(cue => cue.id === state.selectedId))) return msg('workspaceUi.applyOrRestoreTimeDraft');
    const preview = previewReferenceTiming(original, reference.cues);
    if (preview.exceedsLimit) return msg('reference.timingLimit');
    if (!preview.ranges.length) return msg('reference.noCandidates');
    const candidate = appendReferenceTiming(original, preview, () => `new-${crypto.randomUUID()}`);
    transforming.current = true;
    try {
      await exportAss(candidate, signal);
      if (!valid()) return msg('reference.timingStale');
      const first = candidate.cues[original.cues.length];
      edits.edit(withSelection({ ...state, document: candidate }, first));
      setHasEdits(true); cancelAudition();
      setRevealRequest({ id: first.id }); setReferenceLocateRequest(value => value + 1);
      setTimeAdjustmentMode(null);
      // A valid reference can extend past the video. Keep the generated times
      // and report the ordinary seek error without misreporting the edit as failed.
      if (video && duration) run(() => { video.pause(); seekVideo(video, first.start_ms); setCurrentTime(video.currentTime * 1000); });
    } finally { transforming.current = false; }
  }

  function applyPostProcessing(preview: PostProcessingPreview, original: AssDocument, ids: string[], snapshotToken: object) {
    if (!postProcessingOpen || !canAdjustTime || transforming.current) return;
    const state = edits.current();
    if (state !== snapshotToken || state.document !== original || selectedLineIds(state).join('\0') !== ids.join('\0') || !preview.changes.length) return;
    const active = original.cues.find(cue => cue.id === state.selectedId);
    if (unappliedTiming(state, active)) return;
    const updated = preview.document.cues.find(cue => cue.id === state.selectedId);
    const samples = batchSamples(original.cues, preview.document.cues, preview.changes.length, (before, after) => ({
      cueId: after.id, before: { start_ms: before.start_ms, end_ms: before.end_ms },
      after: { start_ms: after.start_ms, end_ms: after.end_ms },
    }));
    const next = { ...state, document: preview.document,
      ...(updated ? { startText: formatTime(updated.start_ms), endText: formatTime(updated.end_ms) } : {}) };
    edits.batch(next, { kind: 'timing_post_processing', affectedCueCount: preview.changes.length, samples });
    setHasEdits(true); cancelAudition(); setTimeAdjustmentMode(null);
  }

  function applyTimeShift(scope: TimeShiftScope, offsetMs: number) {
    if (!timeShiftOpen || !canAdjustTime || transforming.current) return;
    const state = edits.current();
    if (!state.document) return;
    const active = state.document.cues.find(cue => cue.id === state.selectedId);
    if (unappliedTiming(state, active)) return msg('workspaceUi.applyOrRestoreTimeDraft');
    const targets = scope === 'all' ? 'all' : new Set(selectedLineIds(state));
    const result = shiftCueTimes(state.document, targets, offsetMs);
    if ('reason' in result) return msg(timeShiftErrors[result.reason]);
    if (result.document !== state.document) {
      const shifted = result.document.cues.find(cue => cue.id === state.selectedId);
      const next = { ...state, document: result.document, ...(shifted && shifted !== active
        ? { startText: formatTime(shifted.start_ms), endText: formatTime(shifted.end_ms) } : {}) };
      if (result.change) edits.batch(next, result.change);
      else edits.edit(next);
      setHasEdits(true);
      cancelAudition();
    }
    setTimeAdjustmentMode(null);
  }

  function commitAndAdvance() {
    if (!canEdit) throw new MessageError(describe("workspaceUi.theProjectIsReadOnlyOrTheLocal", "项目只读或尚未验证本地片源。"));
    if (!document) throw new MessageError(describe("workspaceUi.theAssServiceIsNotReady", "ASS 服务尚未就绪"));
    diagnostics.record('editor', 'commit_timing', 'start');
    const result = commitTiming(document, selectedId, parseTime(startText), parseTime(endText), () => `new-${crypto.randomUUID()}`, edits.current().linkedTiming);
    edits.edit(withSelection({ ...edits.current(), document: result.document }, result.selected));
    setRevealRequest({ id: result.selected.id });
    setHasEdits(true); cancelAudition();
    diagnostics.record('editor', 'commit_timing', 'success');
  }

  function setPlayheadBoundary(point: 'start' | 'end') {
    if (!selected) throw new MessageError(describe("workspaceUi.selectASubtitleLineFirst", "请先选择一条字幕行"));
    if (!video || !duration) throw new MessageError(describe("workspaceUi.loadAPlayableVideoFirst", "请先加载可播放的视频"));
    const updated = playheadBoundary(selected, point, video.currentTime);
    if (selected.start_ms === updated.start_ms && selected.end_ms === updated.end_ms
      && (point === 'start' ? startText : endText) === formatTime(point === 'start' ? updated.start_ms : updated.end_ms)) return;
    edits.edit({ ...edits.current(), document: { ...document!, cues: document!.cues.map(cue => cue.id === selected.id ? { ...cue, ...updated } : cue) },
      [point === 'start' ? 'startText' : 'endText']: formatTime(point === 'start' ? updated.start_ms : updated.end_ms) });
    cancelAudition(); setHasEdits(true);
  }

  function applyCueSplit(before: EditState, result: SplitResult, second: boolean) {
    const selected = result.document.cues.find(cue => cue.id === (second ? result.second_id : result.first_id))!;
    edits.edit(withSelection({ ...before, document: result.document }, selected));
    setHasEdits(true);
    diagnostics.record('editor', 'split', 'success');
  }

  function applyLineEdit(before: EditState, result: LineEditResult) {
    const first = result.selected[0];
    edits.edit({ ...withSelection({ ...before, document: result.document }, first), selectedIds: result.selected.map(cue => cue.id) });
    setHasEdits(true); cancelAudition();
  }

  function deleteSelectedCue() {
    if (!canEdit) throw new MessageError(describe("workspaceUi.theProjectIsReadOnlyOrTheLocal", "项目只读或尚未验证本地片源。"));
    const state = edits.current();
    if (!state.document || !selectedLineIds(state).length) return;
    applyLineEdit(state, deleteLines(state.document, selectedLineIds(state), orderCues(state.document.cues)));
  }

  function overwriteLineFields(before: EditState, document: AssDocument, fields: PasteField[], overwrittenIds: string[]) {
    const next = overwriteTimingDrafts(before, document, fields, overwrittenIds);
    if (sameEdit(before, next)) return;
    edits.edit(next); setHasEdits(true); cancelAudition();
  }

  async function togglePlayback() {
    if (!video || !duration) throw new MessageError(describe("workspaceUi.loadAPlayableVideoFirst", "请先加载可播放的视频"));
    cancelAudition();
    if (video.paused) await video.play(); else video.pause();
  }

  function seekPlayback(time: number) {
    run(() => {
      if (!video || !duration) return;
      cancelAudition();
      seekVideo(video, time);
      setCurrentTime(video.currentTime * 1000);
    });
  }

  async function playTiming(mode: AuditionMode, loop = false, rate = 1) {
    if (!video || !duration) throw new MessageError(describe("workspaceUi.loadAPlayableVideoFirst", "请先加载可播放的视频"));
    const range = auditionRange(mode, parseTime(startText), parseTime(endText), duration);
    await audioAudition.start(range, mode === 'selection', { loop, rate });
  }

  useEffect(() => {
    const begin = () => { composing.current = true; };
    const end = () => { composing.current = false; };
    const blur = () => edits.finish();
    const keydown = (event: KeyboardEvent) => {
      if (filling.enabled && controlsEnabled && canEdit && !transforming.current && !window.document.fullscreenElement
        && (event.target === window.document.body || event.target instanceof Node && workbench.current?.contains(event.target))
        && txtFillingPanel.current?.keydown(event, composing.current)) return;
      if (filling.keydown(event, composing.current, shortcutOverrides)) return;
      if (event.target instanceof Element && event.target.closest('[data-cue-qc], [data-glossary], [data-reference-subtitles], [data-reference-toggle], [data-workspace-drafts]')) return;
      const candidate = !event.repeat && timingActions.find(action => effectiveBindings(action, shortcutOverrides).includes(bindingFor(event)));
      const blocked = !controlsEnabled || transforming.current;
      if (candidate && blocked) noteIgnored('editor', stylesOpen || timeAdjustmentMode || shortcutsPaused ? 'modal_or_paused' : !visible ? 'hidden' : 'busy');
      if (blocked) return;
      if (canEdit && selected && !window.document.fullscreenElement
        && handleSubtitleFocusShortcut(event, composing.current, workbench.current, textEditor.current, textFocusBinding)) return;
      if (video && window.document.fullscreenElement?.contains(video) && isFullscreenPlaybackShortcut(event, composing.current)) {
        event.preventDefault();
        if (event.code === 'Space') {
          if (!event.repeat) run(togglePlayback);
        } else if (duration) {
          const offset = event.code === 'ArrowLeft' ? -5 : 5;
          seekPlayback(Math.max(0, Math.min(video.duration, video.currentTime + offset)) * 1000);
        }
        return;
      }
      const shortcut = timingShortcut(event, composing.current, shortcutOverrides, textEditor.current);
      if (candidate && !shortcut) noteIgnored('editor', composing.current || event.isComposing ? 'ime' : 'focus_or_native_behavior');
      if (candidate && shortcut && !canEdit && (isEditingShortcut(shortcut) || (isLineAction(shortcut) && shortcut !== 'copy-lines') || ['commit', 'delete-row', 'undo', 'redo'].includes(shortcut))) noteIgnored('editor', 'not_editable');
      if (!shortcut || ((shortcut === 'commit' || shortcut === 'delete-row' || shortcut === 'undo' || shortcut === 'redo' || isEditingShortcut(shortcut) || (isLineAction(shortcut) && shortcut !== 'copy-lines')) && !canEdit)) return;
      event.preventDefault();
      run(() => {
        if (isLineAction(shortcut)) return lineCommands.run(shortcut);
        switch (shortcut) {
          case 'undo': case 'redo': cancelAudition(); edits.travel(shortcut); return;
          case 'commit': return commitAndAdvance();
          case 'delete-row': return deleteSelectedCue();
          case 'set-start-playhead': return setPlayheadBoundary('start');
          case 'set-end-playhead': return setPlayheadBoundary('end');
          case 'split-playhead': return cueSplit.split('playhead');
          case 'split-text': return cueSplit.split('text');
          case 'smart-split': return cueSplit.split('smart');
          case 'slow-selection': return playTiming('selection', false, slowAuditionRate);
          case 'loop-selection':
            if (audioAudition.isLooping()) { cancelAudition(); return; }
            return playTiming('selection', true);
          default: return playTiming(shortcut);
        }
      });
    };
    window.addEventListener('blur', blur);
    window.addEventListener('compositionstart', begin);
    window.addEventListener('compositionend', end);
    window.addEventListener('keydown', keydown);
    return () => {
      window.removeEventListener('blur', blur);
      window.removeEventListener('compositionstart', begin);
      window.removeEventListener('compositionend', end);
      window.removeEventListener('keydown', keydown);
    };
  });

  const onVideo = useCallback((element: HTMLVideoElement | null) => setVideo(element), []);
  const outsideDuration = duration > 0 && document?.cues.some(cue => cue.end_ms > duration);
  let audioSelection: { start: number; end: number } | null = null;
  if (document && (selected || document.cues.length === 0)) {
    try { audioSelection = { start: parseTime(startText), end: parseTime(endText) }; }
    catch { /* A partially typed time has no drawable boundary; the editor retains its draft. */ }
  }

  async function doImport(file: File) {
    const origin = captureDiagnosticOrigin();
    diagnostics.record('editor', 'import', 'start');
    setBusy(true); setPendingImport(null); setError(''); setImportReport(null);
    try {
      const imported = await importSubtitleFile(file);
      const initialized = initializeDocument(imported, () => `new-${crypto.randomUUID()}`);
      diagnostics.record('editor', 'import', 'success', { count: imported.cues.length }, origin.scope, origin.context);
      setHasImportedDocument(true);
      setSrtImported(/\.srt$/i.test(file.name));
      setHasEdits(false);
      edits.baseline(withSelection({ ...edits.current(), document: initialized, txtFilling: undefined }, !imported.cues.length ? initialized.cues[0] : undefined));
      cancelAudition();
    } catch (reason) {
      reportFailure('editor', 'import', reason, origin);
      if (reason instanceof AssImportError) setImportReport({ filename: file.name, report: reason.report });
      else setErrorState(msg("workspaceUi.editableImportRejectedCurrentSubtitlesWereKeptValue", { v0: reason as Error }));
    }
    finally { setBusy(false); }
  }

  async function saveProject() {
    if (!document || !savedDocument || !onSave || !canEdit || busy) return false;
    diagnostics.record('editor', 'save', 'start', { revision: savedRevision });
    setBusy(true); setSaveMessage('');
    edits.finish();
    draft.flush();
    try {
      const result = await onSave({ document, revision: savedRevision, baseDocument: savedDocument, requiredStyleIds: edits.styleIds() });
      let saved = result.document;
      if (saved !== document) {
        const stillSubmittedDocument = edits.current().document === document;
        const adopted = edits.adoptStyles(saved);
        if (stillSubmittedDocument) saved = adopted.document!;
      }
      setSavedRevision(result.project.revision); setSavedDocument(saved);
      setCheckedRevision(null);
      diagnostics.record('editor', 'save', 'success', { revision: result.project.revision });
      setSaveMessage(msg("workspaceUi.projectSaved"));
      const current = edits.current();
      return !workspaceChanges(current, saved).unsaved;
    } finally { setBusy(false); }
  }

  async function changeStyles(operation: StyleOperation): Promise<StyleResult> {
    if (project || !document || !canEdit || busy) throw new MessageError(describe("workspaceUi.localStylesCannotBeEditedRightNow", "当前无法编辑本地样式。"));
    if (operation.type === 'import' || operation.type === 'import_many') throw new MessageError(describe("workspaceUi.importOrganizationTemplatesInProjectSettings", "组织模板请在项目设置中导入。"));
    setBusy(true);
    try {
      const result = await localStyleOperation(document, operation);
      // Pure server transformations may return a fresh but unchanged snapshot.
      if (JSON.stringify(result.document) !== JSON.stringify(document)) {
        edits.edit({ ...edits.current(), document: result.document }); setHasEdits(true);
      }
      return result;
    } finally { setBusy(false); }
  }

  async function exportDraft() {
    if (!document) throw new MessageError(describe("workspaceUi.theAssServiceIsNotReady", "ASS 服务尚未就绪"));
    await exportSnapshot(document);
  }
  async function exportSnapshot(snapshot: AssDocument) {
    const source = await exportAss(snapshot);
    downloadFile(new Blob([source], { type: 'text/plain;charset=utf-8' }), subtitleExportFilename(project?.name));
  }
  async function downloadDraft(format: 'ass' | 'srt' = 'ass') {
    setBusy(true);
    try {
      if (format === 'srt' && document) {
        const source = await exportSrt(document);
        downloadFile(new Blob([source], { type: 'text/plain;charset=utf-8' }), subtitleExportFilename(project?.name, new Date(), 'srt'));
      } else await exportDraft();
    }
    finally { setBusy(false); }
  }
  async function exportWithQc(format: 'ass' | 'srt' = 'ass') {
    setExportFormat(format);
    const report = await qc.run('export');
    if (!report) return;
    // Time fields can change during inspection without changing the document under review.
    const state = edits.current();
    const draft = unappliedTiming(state, state.document?.cues.find(cue => cue.id === state.selectedId));
    if (format === 'srt' || draft || report.issues.length || report.formatError) { setGlossaryOpen(false); qc.show(); }
    else await downloadDraft();
  }
  useImperativeHandle(ref, () => ({
    leaveState: () => leaveState, saveProject, exportDraft,
    async discardDraft() {
      try { await draft.discard(); }
      catch { throw new MessageError(msg('workspaceUi.draftActionFailed')); }
    },
  }));

  return (
    <PageLayout title={title ?? 'CueRelay'} navigation={header} className="editor-workbench" ref={workbench} tabIndex={-1} onBlurCapture={() => edits.finish()} onCompositionStartCapture={() => edits.beginComposition()} onCompositionEndCapture={() => edits.endComposition()} onClick={event => {
      // Blank space and ordinary mouse buttons return to timing shortcuts.
      // Form controls, labels and focusable timing surfaces keep their own focus.
      const target = event.target as Element;
      if (event.detail <= 0 || target.closest('[data-txt-filling], dialog, [data-cue-search], [data-cue-qc], [data-glossary], [data-reference-subtitles], [data-reference-toggle], [data-workspace-drafts], [data-time-adjustment]')) return;
      const button = target.closest('button');
      const control = target.closest('input, textarea, select, label, a, summary, video, [tabindex], [contenteditable]');
      if (button ? button.getAttribute('role') !== 'slider' : !control || control === event.currentTarget) {
        (filling.enabled ? filling.root.current : event.currentTarget)?.focus({ preventScroll: true });
      }
    }} actions={
        <div className="file-actions" aria-label={t("workspaceUi.subtitleFileActions")}>
          {project && <>
            <span className="workspace-project-name">{project.name}{readOnly ? project.status === 'archived' ? t("workspaceUi.archivedState") : project.effective_permissions?.edit_subtitles === false ? t('workspaceUi.subtitleReadOnlyState') : t("workspaceUi.unavailableState") : ''}</span>
            {!readOnly && <button className="primary" disabled={busy || !canEdit || !documentChanged} onClick={() => run(async () => { await saveProject(); })}>{t("workspaceUi.saveProject")}</button>}
          </>}
          {!project && <button disabled={filling.enabled || busy || !document || Boolean(pendingImport)} onClick={() => { video?.pause(); cancelAudition(); setStylesOpen(true); }}>{t("workspaceUi.manageStyles")}</button>}
          {!project && <label className="file-picker">
            {t("workspaceUi.importAss")}<input aria-label={t("workspaceUi.importBasicAss")} title={t("workspaceUi.importBasicAss")} type="file" accept=".ass,.srt" disabled={filling.enabled || busy || !document} onChange={event => {
              const file = event.target.files?.[0];
              if (file) {
                if (document?.cues.length && (hasEdits || hasImportedDocument)) setPendingImport(file);
                else void doImport(file);
              }
              event.target.value = '';
            }} />
          </label>}
          {showAutoTiming && <button disabled={vadBlocked || vad.phase === 'running' || vad.phase === 'ready'} onClick={vad.start}>{t('workspaceUi.vadStart')}</button>}
          <button disabled={filling.enabled || !controlsEnabled || !canEdit || !document || (!selected && !edits.state.txtFilling)}
            onClick={() => filling.enter()}>{t('workspaceUi.fillingMode')}</button>
          {edits.state.txtFilling && !filling.enabled && <button disabled={!controlsEnabled || !canEdit || !selected}
            onClick={() => filling.enter(true)}>{t('workspaceUi.fillingNew')}</button>}
          <select className="subtitle-export primary" aria-label={t('workspaceUi.export')} value=""
            disabled={busy || !document || qc.checking} onKeyDown={event => event.stopPropagation()}
            onChange={event => {
              const format = event.currentTarget.value;
              event.currentTarget.value = '';
              if (format === 'ass' || format === 'srt') run(() => exportWithQc(format));
            }}>
            <option value="" disabled hidden>{t('workspaceUi.export')}</option>
            <option value="ass">.ass</option>
            <option value="srt">.srt</option>
          </select>
        </div>
      }>
      {showAutoTiming && vad.phase !== 'idle' && <div className="auto-timing-notice" role="status">
        {vad.phase === 'running' && <>{t('workspaceUi.vadProgress', { percent: Math.floor(vad.progress * 100) })} <progress aria-label={t('workspaceUi.vadStart')} max={1} value={vad.progress} /></>}
        {vad.phase === 'ready' && <>{t('workspaceUi.vadReady', { count: vadCount })}
          <button disabled={vadBlocked || vadCount === 0 || (document?.cues.length ?? 0) + vadCount > 5000} onClick={applyAutoTiming}>{t('workspaceUi.vadApply')}</button>
          {(document?.cues.length ?? 0) + vadCount > 5000 && t('workspaceUi.vadLimit')}
        </>}
        {vad.phase === 'error' && t(vad.reason === 'limit' ? 'workspaceUi.vadLimit' : 'workspaceUi.vadError')}
        <button onClick={vad.cancel}>{t('workspaceUi.vadCancel')}</button>
      </div>}
      <WorkspaceDraftNotice status={draft.status} candidates={draft.candidates} revision={project ? savedRevision : null}
        savedDocument={savedDocument}
        revisionChanged={checkedRevision !== null && checkedRevision !== savedRevision}
        canRestore={!draftContent && !readOnly} disabled={!controlsEnabled}
        onRestore={restoreDraft} onExport={record => draftAction(async () => {
          const candidate = await accessDraft(record, 'read');
          await exportSnapshot(candidate.document);
        })}
        onDiscard={record => draftAction(async () => { await accessDraft(record, 'discard'); })} />
      {txtRecoveryFailed && <HeaderNotice role="alert">{t('workspaceUi.fillingLocalFailure')}
        <button onClick={draft.retry}>{t('workspaceUi.fillingRetry')}</button>
      </HeaderNotice>}
      {!filling.enabled && filling.error && <HeaderNotice role="alert">{filling.error}</HeaderNotice>}
      {busy && <HeaderNotice>{t("workspaceUi.converting")}</HeaderNotice>}
      {srtImported && <HeaderNotice role="status">{t('srt.importNotice')}</HeaderNotice>}
      {project && (readOnly || mediaVerified) && <HeaderNotice>{readOnly
        ? project.status === 'archived' ? t("workspaceUi.archivedProjectsCanOnlyBeViewedAndExported") : project.effective_permissions?.edit_subtitles === false ? t('workspaceUi.subtitlePermissionRevoked') : t("workspaceUi.projectAccessCouldNotBeVerifiedYouCan")
        : pendingTiming ? t(documentChanged ? 'workspaceUi.unsavedWithTimingDraft' : 'workspaceUi.savedWithTimingDraft')
        : saveMessage || (!documentChanged ? t("workspaceUi.subtitlesSaved") : t("workspaceUi.thereAreUnsavedSubtitleChangesClickSaveProject"))}</HeaderNotice>}
      {saveMessage && (!project || !mediaVerified || readOnly) && <HeaderNotice>{saveMessage}</HeaderNotice>}
      {pendingImport && (
        <div role="alert" className="confirm">
          <p>{t("workspaceUi.replaceConfirmation", { name: pendingImport.name })}</p>
          <div className="controls">
            <button onClick={() => void doImport(pendingImport)}>{t("workspaceUi.replaceCurrentSubtitles")}</button>
            <button onClick={() => setPendingImport(null)}>{t("workspaceUi.cancel")}</button>
          </div>
        </div>
      )}
      {error && <HeaderNotice className="header-error" role="alert">{error}</HeaderNotice>}
      {importReport && <AssCompatibilityReport filename={importReport.filename} report={importReport.report} />}
      {outsideDuration && <HeaderNotice className="header-warning">{t("workspaceUi.someSubtitlesExtendBeyondTheVideoCheckThe")}</HeaderNotice>}

      {subtitles.active && <HeaderNotice className="ass-preview-status" data-phase={subtitles.status.phase}
        hidden={subtitles.status.phase === 'ready' && !preview.warning}>
        {subtitles.status.phase === 'loading' ? t("workspaceUi.loadingAssSubtitles") : subtitles.status.phase === 'error'
          ? subtitles.status.message : formatMessage(preview.warning)}
      </HeaderNotice>}
      <ResizableWorkbench persistenceKey={project && mediaOwnerId !== undefined
        ? workbenchLayoutKey(mediaOwnerId, project.organization_id, project.id, project.media) : undefined} subtitles={
        <CueTable filtering={filtering} onSelectMatching={selectMatchingCues} cues={document?.cues || []} styles={document?.styles || []} selectedId={filling.enabled ? fillingTargetId ?? null : selectedId} currentTime={currentTime}
          selectedIds={filling.enabled ? fillingTargetId ? [fillingTargetId] : [] : selectedIds} onContextSelect={cue => { if (!filling.enabled && !pendingTiming) selectCueForContext(cue); }}
          onAction={(action, cue) => {
            if (filling.enabled || !controlsEnabled || transforming.current || composing.current) return;
            if (action === 'merge-lines' && pendingTiming) { setError(msg('workspaceUi.applyOrRestoreTimeDraft')); return; }
            if (pendingTiming) selectCueForContext(cue);
            run(action === 'delete-row' ? deleteSelectedCue : () => lineCommands.run(action));
          }}
          editable={canEdit && !filling.enabled} hasVideo={Boolean(video && mediaFile && duration)} shortcutOverrides={shortcutOverrides}
          workspace={workbench} searchEnabled={controlsEnabled && !filling.enabled} searchEpoch={edits.epoch} onReplace={applyCueReplacement}
          timeAdjustmentEnabled={canAdjustTime} onTimeAdjustment={() => setTimeAdjustmentMode('shift')}
          initialRevealCueId={initialCue?.id} revealRequest={revealRequest}
          glossary={project && styleRequest && mediaOwnerId !== undefined ? { open: glossaryOpen,
            onToggle: () => { qc.close(); setGlossaryOpen(value => !value); }, onClose: () => setGlossaryOpen(false),
            panel: <GlossaryPanel key={`${mediaOwnerId}:${project.organization_id}:${project.id}`} request={styleRequest}
              organizationId={project.organization_id} projectId={project.id} enabled={glossaryEnabled && glossaryOpen}
              editable={(glossaryEditable ?? !readOnly) && project.effective_permissions?.edit_project_glossary !== false} canFork={(glossaryEditable ?? !readOnly) && project.effective_permissions?.fork_project_glossary !== false} canInsert={canEdit && glossaryEnabled && !busy && Boolean(selected)} onInsert={termInsertion.insert} onChanged={qc.invalidateGlossary} /> } : undefined}
          qc={{ open: qc.open, onToggle: () => { if (qc.open) closeQc(); else { setGlossaryOpen(false); qc.toggle(); } }, onClose: qc.close,
            label: qc.checking ? t("workspaceUi.qcChecking") : qc.stale ? t("workspaceUi.qcCheckAgain") : qc.report ? qc.report.formatError ? t('workspaceUi.qcIncomplete', { summary: t('workspaceUi.qcLabel', { count: qc.report.issues.length }) }) : t('workspaceUi.qcLabel', { count: qc.report.issues.length }) : 'QC',
            panel: <SubtitleQcPanel cues={document?.cues ?? []} issues={qc.report?.issues ?? []}
              phase={qc.report?.phase ?? 'editing'} hasResult={Boolean(qc.report)} checking={qc.checking} stale={qc.stale}
              formatError={formatMessage(qc.report?.formatError)} pendingTiming={pendingTiming} disabled={!qcEnabled || busy}
              fixes={{ document: qc.report?.document, rules: qc.report?.rules, editable: qcFixAllowed && (!busy || qcFixApplying.current), onApply: applyQcFix }}
              exportFormat={exportFormat}
              onRun={() => { void qc.run(); }} onSelect={selectQcCue} onClose={closeQc}
              onExport={() => { if (qc.report && !qc.stale && qc.report.phase === 'export') run(() => downloadDraft(exportFormat)); }} /> }}
          onSelect={selectCueFromTable} />
      } media={
          <LocalVideoPlayer persistenceKey={project && mediaOwnerId !== undefined ? videoStorageKey(mediaOwnerId, project.organization_id, project.id, project.media) : undefined}
            enabled={visible && (!project || mediaOwnerId !== undefined)} expectedMedia={project?.media} initialMedia={initialMedia} onVerifiedChange={onVerifiedChange} onVideo={onVideo} onFile={setMediaFile} onTime={setCurrentTime} onDuration={setDuration} onError={setError}
            keyframes={showVideoKeyframes ? keyframes : EMPTY_KEYFRAMES} currentTime={currentTime} duration={duration} onSeek={seekPlayback}
            onTogglePlayback={() => {
              if (controlsEnabled && !transforming.current && duration) run(togglePlayback);
            }}
            additionalActions={referenceCues ? <ReferenceToggle collapsed={referenceCollapsed} panelId={referencePanelId}
              onToggle={() => setReferenceCollapsed(value => !value)} /> : undefined}
            playbackControls={<>
              <button className="playback-button" aria-label={t("workspaceUi.playPause")}
                disabled={!duration} onClick={() => run(togglePlayback)}>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M2 3v14l8-7zM12 3h2v14h-2zM16 3h2v14h-2z" />
                </svg>
              </button>
              <div className="time-display">{formatTime(currentTime)}<span> / {formatTime(duration)}</span></div>
            </>}
            subtitleToggle={<button type="button" aria-label={t("workspaceUi.showSubtitles")} aria-pressed={subtitles.enabled}
              onClick={() => subtitles.setEnabled(value => !value)}>{subtitles.enabled ? t("workspaceUi.hideSubtitles") : t("workspaceUi.showSubtitles")}</button>} />
      } mediaFooter={referenceCues ? <ReferencePanel id={referencePanelId} collapsed={referenceCollapsed} cues={referenceCues} selected={referenceCue}
          video={video} currentTime={currentTime} auditionPlaying={audioAudition.state.phase === 'playing'}
          getAuditionPosition={audioAudition.getPosition} visible={visible} locateRequest={referenceLocateRequest} /> : undefined} editor={<>
          {filling.enabled && document && <TxtFillingPanel ref={txtFillingPanel} session={filling} draft={edits.state.txtFilling} document={document} audition={audioAudition.state} disabled={!controlsEnabled || !canEdit} />}
          {!filling.enabled && <AudioTimeline keyframes={showKeyframes ? keyframes : EMPTY_KEYFRAMES} visible={visible} file={mediaFile} video={video} duration={duration} currentTime={currentTime} audition={audioAudition.state} getAuditionPosition={audioAudition.getPosition} mode={audioMode} mouseSetsCueBoundary={mouseSetsCueBoundary}
            historyEpoch={edits.epoch} preserveSelectionView={cueSplit.preserveSelectionView} selectionId={selectedId} selectedIds={selectedIds} selection={audioSelection} cues={preview.document?.cues || []}
            onBoundaryChange={canEdit && controlsEnabled && document ? (point, time) => {
              edits.edit({ ...edits.current(), [point === 'start' ? 'startText' : 'endText']: formatTime(time) });
              changeAudioBoundary(point, time);
            } : undefined}
            onBoundaryGesture={canEdit && controlsEnabled && document ? (point, linked) => {
              const targets = linked ? linkedBoundaryTargets(edits.current(), point) : [];
              const gesture = edits.beginGesture();
              return {
                targets,
                change: (point, time) => { gesture.change(state => changeBoundaryDraft(state, point, time, targets)); changeAudioBoundary(point, time); },
                end: gesture.end,
              };
            } : undefined}
            onSeek={seekPlayback} />}
          <section hidden={filling.enabled} className="cue-editor" aria-label={t("workspaceUi.subtitleEditing")}>
            <fieldset disabled={filling.enabled || busy || !document || !canEdit}>
              <legend className="sr-only">{t("workspaceUi.subtitleEditing")}</legend>
              <div className="cue-fields">
                <TimePointControl key={`start:${edits.epoch}:${selectedId}`} label={t("workspaceUi.start")} value={startText}
                  onChange={(value, native) => changeTimeDraft('start', value, 'start', native)} />
                <TimePointControl key={`end:${edits.epoch}:${selectedId}`} label={t("workspaceUi.end")} value={endText}
                  onChange={(value, native) => changeTimeDraft('end', value, 'end', native)} />
                <div className="cue-style">
                  <label id={styleSelectId + '-label'} htmlFor={styleSelectId}>{selectedIds.length > 1
                    ? t('workspaceUi.styleForLines', { count: selectedIds.length }) : t('workspaceUi.style')}</label>
                  <select id={styleSelectId} aria-label={t("workspaceUi.subtitleStyle")} aria-describedby={selectedIds.length > 1 ? styleSelectId + '-label' : undefined}
                    disabled={!selectedIds.length} value={selectedStyleId}
                    onChange={event => run(() => updateSelectedStyle(event.target.value))}>
                    {!selectedStyleId && <option value="" disabled>{selectedIds.length ? t("workspaceUi.mixedStyles") : t("workspaceUi.selectSubtitles")}</option>}
                    {document?.styles.map(style => <option key={style.id} value={style.id}>{style.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="subtitle-input">
                {/* Keep Apply reachable before the text editor's Tab shortcut. */}
                {pendingTiming && <div className="timing-draft-actions">
                  <span role="status">{t('workspaceUi.pendingTiming')}</span>
                  <button type="button" disabled={!controlsEnabled || (!selected && Boolean(document?.cues.length))}
                    onClick={() => {
                      if (composing.current || transforming.current) return;
                      run(() => {
                        commitAndAdvance();
                        workbench.current?.focus({ preventScroll: true });
                      });
                    }}>
                    {t('workspaceUi.applyAndAdvance')}
                  </button>
                </div>}
                <label htmlFor={textEditorId}>{t("workspaceUi.subtitleText")}</label>
                <textarea id={textEditorId} key={`text:${edits.epoch}:${selectedId}`} ref={textEditor} aria-label={t("workspaceUi.subtitleTextInput")} rows={2} disabled={!selected} value={selected?.text || ''}
                  onSelect={() => { termInsertion.remember(); cueSplit.remember(); }} onBlur={() => { termInsertion.remember(); cueSplit.remember(); }}
                  onChange={event => run(() => updateCue({ text: event.target.value.replace(/\r?\n/g, '\\N') }, `text:${selectedId}`, ['historyUndo', 'historyRedo'].includes((event.nativeEvent as InputEvent).inputType)))} />
              </div>
            </fieldset>
          </section>
      </>} />

      {pasteOver && <PasteOverDialog busy={busy} error={error} onClose={() => lineCommands.close()} onApply={fields => run(() => lineCommands.applyOver(fields))} />}
      {timeAdjustmentMode && canAdjustTime && document && <TimeAdjustmentDialog mode={timeAdjustmentMode} hasReference={Boolean(referenceCues)}
        onModeChange={setTimeAdjustmentMode} onClose={() => setTimeAdjustmentMode(null)}>
        {timeShiftOpen ? <TimeShiftForm selectedCount={selectedIds.length} totalCount={document.cues.length}
          pendingTiming={pendingTiming} onClose={() => setTimeAdjustmentMode(null)} onApply={applyTimeShift} />
          : timeAdjustmentMode === 'reference' && project?.reference ? <ReferenceTimingForm document={document} reference={project.reference}
            snapshotToken={edits.state} pendingTiming={pendingTiming} onClose={() => setTimeAdjustmentMode(null)} onApply={applyReferenceTiming} />
          : <TimePostProcessingForm document={document} snapshotToken={edits.state} selectedIds={selectedIds}
            pendingTiming={pendingTiming} context={{ minimumDurationMs: (project?.qc_rules?.rules ?? defaultQcRules).thresholds.minimumDurationMs,
              durationMs: project?.media.duration_ms ?? (duration > 0 ? duration : null), keyframes }}
            onClose={() => setTimeAdjustmentMode(null)} onApply={applyPostProcessing} />}
      </TimeAdjustmentDialog>}
      {!project && stylesOpen && document && <ProjectStyleManager document={document} cueRows={cueRows} selectedCueId={selectedId} editable={canEdit}
        persisted={false} request={styleRequest} organizationId={styleOrganizationId} canCreateTemplate={canCreateTemplate}
        onApply={changeStyles} onClose={() => setStylesOpen(false)} />}
    </PageLayout>
  );
}
