import { formatMessage, t } from '../../i18n';
import { useLocale } from "../../i18n/react";
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { AuditionState } from '../../media/audio/audition-controller';
import { useAudioAnalysis } from '../../media/audio/use-audio-analysis';
import { drawAudio } from './draw-audio';
import { AUDIO_RULER_HEIGHT } from './draw-ruler';
import { clampViewport, revealInterval, timeAtX, xAtTime, wheelViewport, type AudioViewport } from './viewport';
import { snapBoundaryTime, cueBoundaryMarkers } from './boundary-snap';
import './audio-timeline.css';
import type { AudioDisplayMode } from '../../media/audio/analysis-types';
import type { SpectrumImageCache } from './draw-spectrum';
import { AudioBoundary, type BoundaryGesture } from './AudioBoundary';
import { AudioCueIntervals } from './AudioCueIntervals';
import { KeyframeMarkers } from '../../media/KeyframeMarkers';
import { EMPTY_KEYFRAMES, keyframesBetween } from '../../media/keyframe-index';
import { AudioScrollbar } from './AudioScrollbar';
import type { Cue } from '../../contracts/subtitles';
import type { CueBoundaryTarget } from '../../contracts/timing-draft';

interface Props {
  visible?: boolean;
  keyframes?: Float64Array;
  historyEpoch?: number;
  onBoundaryGesture?: (point: 'start' | 'end', linked: boolean) => BoundaryGesture;
  file: File | null;
  video: HTMLVideoElement | null;
  duration: number;
  currentTime: number;
  audition?: AuditionState;
  getAuditionPosition?: () => number | null;
  mode: AudioDisplayMode;
  mouseSetsCueBoundary?: boolean;
  selectionId: string | null;
  /** Smart split keeps the visible cut in context when selecting its second half. */
  preserveSelectionView?: boolean;
  selectedIds?: readonly string[];
  selection: { start: number; end: number } | null;
  cues: readonly Cue[];
  onSeek: (milliseconds: number) => void;
  onBoundaryChange?: (point: 'start' | 'end', milliseconds: number) => void;
}

type TimelineDrag = { pointerId: number; view: AudioViewport } & (
  | { kind: 'pan'; x: number; moved: boolean; click: 'seek' | 'start' }
  | { kind: 'seek'; grabOffset: number }
);

export function AudioTimeline({ keyframes = EMPTY_KEYFRAMES, visible = true, file, video, duration, currentTime, audition, getAuditionPosition, mode, mouseSetsCueBoundary = true, selectionId, preserveSelectionView = false, selectedIds, selection, cues, onSeek, onBoundaryChange, onBoundaryGesture, historyEpoch }: Props) {
  useLocale();
  const auditionTime = audition?.position ?? null;
  const seconds = duration / 1000;
  const stageId = useId();
  const [viewport, setViewport] = useState<AudioViewport>({ start: 0, span: 10 });
  const [verticalZoom, setVerticalZoom] = useState(1);
  const [spectrumImages] = useState<SpectrumImageCache>(() => new WeakMap());
  const view = clampViewport(viewport, seconds);
  const analysis = useAudioAnalysis(file, view.start, view.start + view.span, mode);
  const panel = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const drag = useRef<TimelineDrag | null>(null);
  const [size, setSize] = useState(0);
  const liveView = useRef(view); liveView.current = view;
  const audioPosition = useRef(getAuditionPosition); audioPosition.current = getAuditionPosition;
  const boundaryMarkers = useMemo(() => cueBoundaryMarkers(cues, selectionId), [cues, selectionId]);

  function pointerBoundaryTime(point: 'start' | 'end', time: number, width: number, pointerView: AudioViewport, shiftKey: boolean, targets?: readonly CueBoundaryTarget[]) {
    const opposite = selection?.[point === 'start' ? 'end' : 'start'];
    const position = audioPosition.current?.() ?? (video ? video.currentTime * 1000 : currentTime);
    return snapBoundaryTime(time, duration, pointerView, width,
      [...(targets?.length ? cueBoundaryMarkers(cues, selectionId, targets) : boundaryMarkers), ...keyframesBetween(keyframes, pointerView.start * 1000, Math.min(duration, (pointerView.start + pointerView.span) * 1000)), ...(opposite === undefined ? [] : [opposite]), position], shiftKey);
  }

  useEffect(() => { setViewport({ start: 0, span: 10 }); follow.current = true; drag.current = null; }, [file]);
  useEffect(() => {
    const observer = new ResizeObserver(() => setSize(value => value + 1));
    if (canvas.current) observer.observe(canvas.current);
    // Moving between monitors can change DPR without changing the CSS size.
    let resolution: MediaQueryList;
    const watchResolution = () => {
      resolution?.removeEventListener('change', watchResolution);
      resolution = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      resolution.addEventListener('change', watchResolution);
      setSize(value => value + 1);
    };
    watchResolution();
    return () => { observer.disconnect(); resolution.removeEventListener('change', watchResolution); };
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (canvas.current) drawAudio(canvas.current, analysis.tiles, view, mode, spectrumImages, cues, selectionId, selection, verticalZoom, selectedIds);
    });
    return () => cancelAnimationFrame(frame);
  }, [analysis.tiles, view.start, view.span, size, mode, cues, selectionId, selectedIds, selection?.start, selection?.end, verticalZoom]);
  const previousHistoryEpoch = useRef(historyEpoch);
  useEffect(() => {
    if (previousHistoryEpoch.current !== historyEpoch) { previousHistoryEpoch.current = historyEpoch; return; }
    if (preserveSelectionView) return;
    if (!selectionId || !selection) return;
    setViewport(value => revealInterval(value, selection.start / 1000, selection.end / 1000, seconds));
    follow.current = false;
    // Only offscreen selections move the view; typing times never changes zoom/pan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionId, historyEpoch]);
  const refreshPlayhead = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!video || !seconds) {
      if (playhead.current) playhead.current.hidden = true;
      return;
    }
    let frame = 0;
    const show = (force = false) => {
      if (!visible || document.hidden) return;
      const audioTime = audioPosition.current?.() ?? null;
      const current = audioTime === null ? video.currentTime : audioTime / 1000;
      if (panel.current) {
        if (audioTime === null) {
          if (panel.current.dataset.auditionTime !== undefined) delete panel.current.dataset.auditionTime;
        } else if (panel.current.dataset.auditionTime !== String(audioTime)) panel.current.dataset.auditionTime = String(audioTime);
      }
      const currentView = liveView.current;
      // Media seeks can round to microseconds; an edge seek must not trigger a pan.
      const outside = current < currentView.start - 1e-6 || current > currentView.start + currentView.span + 1e-6;
      if (drag.current?.kind !== 'seek' && (force || follow.current) && outside) {
        setViewport(value => clampViewport({ ...value, start: current - value.span * 0.15 }, seconds));
      }
      if (playhead.current) {
        const position = xAtTime(current, 100, currentView);
        const left = `${Math.max(0, Math.min(100, position))}%`;
        const hidden = !Number.isFinite(position) || outside;
        if (playhead.current.style.left !== left) playhead.current.style.left = left;
        if (playhead.current.hidden !== hidden) playhead.current.hidden = hidden;
      }
    };
    const running = () => visible && !document.hidden &&
      ((!video.paused && !video.ended) || audition?.phase === 'playing');
    const tick = () => { show(); frame = running() ? requestAnimationFrame(tick) : 0; };
    const refresh = () => {
      cancelAnimationFrame(frame); frame = 0;
      show();
      if (running()) frame = requestAnimationFrame(tick);
    };
    const seeked = () => { follow.current = true; show(true); refresh(); };
    const events = ['play', 'pause', 'ended', 'seeking', 'timeupdate'] as const;
    events.forEach(event => video.addEventListener(event, refresh));
    video.addEventListener('seeked', seeked);
    document.addEventListener('visibilitychange', refresh);
    refreshPlayhead.current = refresh;
    refresh();
    return () => {
      cancelAnimationFrame(frame); refreshPlayhead.current = null;
      events.forEach(event => video.removeEventListener(event, refresh));
      video.removeEventListener('seeked', seeked);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [video, seconds, visible, audition?.phase]);
  // Paused seeks, audition completion, resize and panning still refresh once.
  useEffect(() => { refreshPlayhead.current?.(); }, [currentTime, auditionTime, view.start, view.span, size]);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (!seconds) return;
      if (drag.current?.kind === 'seek') { event.preventDefault(); return; }
      event.preventDefault(); follow.current = false;
      const rect = element.getBoundingClientRect();
      setViewport(current => wheelViewport(current, event, rect.width, (event.clientX - rect.left) / rect.width, seconds));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [seconds]);

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return <section ref={panel} className="audio-panel audio-timeline" aria-label={t("workspaceUi.audioTimeline")} data-state={analysis.status}
    data-audition-phase={audition?.phase ?? 'idle'} data-audition-time={auditionTime ?? undefined} data-start={view.start} data-end={view.start + view.span} data-mode={mode} data-cache-bytes={analysis.cacheBytes} data-decoded-segments={analysis.decodedSegments}>
    <div className="audio-visualization">
    <div className="audio-stage" id={stageId} ref={stage} role="group" aria-label={t("workspaceUi.visibleAudioRange")} tabIndex={seconds ? 0 : -1}
      onKeyDown={event => {
        if (drag.current?.kind === 'seek') return;
        if (!seconds || event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault(); follow.current = false;
        setViewport(current => {
          const visible = clampViewport(current, seconds);
          return clampViewport({ ...visible, start: visible.start + (event.key === 'ArrowLeft' ? -1 : 1) * visible.span * 0.2 }, seconds);
        });
      }}
      onPointerDown={event => {
        if (!seconds || drag.current) return;
        const stageRect = event.currentTarget.getBoundingClientRect();
        const inSpectrum = mode === 'spectrum' && event.clientY >= stageRect.top + AUDIO_RULER_HEIGHT;
        if (event.button === 2 && inSpectrum && mouseSetsCueBoundary) {
          // Use fractional PointerEvent coordinates; contextmenu may round them to pixels.
          event.preventDefault(); follow.current = false;
          event.currentTarget.focus({ preventScroll: true });
          onBoundaryChange?.('end', pointerBoundaryTime('end', timeAtX(event.clientX - stageRect.left, stageRect.width, view), stageRect.width, view, event.shiftKey));
          return;
        }
        if (event.button !== 0) return;
        event.currentTarget.focus({ preventScroll: true });
        const marker = playhead.current;
        if (marker?.contains(event.target as Node)) {
          const rect = marker.getBoundingClientRect();
          // Keep the grabbed point within the 12px hit target, avoiding a jump on press.
          drag.current = { kind: 'seek', pointerId: event.pointerId, view,
            grabOffset: event.clientX - (rect.left + rect.width / 2) };
        } else {
          const click = inSpectrum && mouseSetsCueBoundary ? 'start' : 'seek';
          drag.current = { kind: 'pan', pointerId: event.pointerId, view, x: event.clientX, moved: false, click };
        }
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const gesture = drag.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (gesture.kind === 'seek') {
          onSeek(Math.min(duration, timeAtX(event.clientX - gesture.grabOffset - rect.left, rect.width, gesture.view) * 1000));
          return;
        }
        const delta = event.clientX - gesture.x;
        if (Math.abs(delta) > 3) gesture.moved = true;
        if (gesture.moved) {
          follow.current = false;
          setViewport({ start: gesture.view.start - delta / rect.width * gesture.view.span, span: gesture.view.span });
        }
      }}
      onPointerUp={event => {
        if (drag.current?.pointerId !== event.pointerId) return;
        if (drag.current.kind === 'pan' && !drag.current.moved) {
          const rect = event.currentTarget.getBoundingClientRect();
          const time = timeAtX(event.clientX - rect.left, rect.width, drag.current.view);
          if (drag.current.click === 'start') {
            follow.current = false;
            onBoundaryChange?.('start', pointerBoundaryTime('start', time, rect.width, drag.current.view, event.shiftKey));
          } else onSeek(time * 1000);
        }
        endDrag(event);
      }} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
      onContextMenu={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        if (mode !== 'spectrum' || event.clientY < rect.top + AUDIO_RULER_HEIGHT) return;
        event.preventDefault();
      }}>
      <canvas ref={canvas} aria-label={mode === 'waveform' ? t("workspaceUi.audioWaveform") : t("workspaceUi.audioSpectrumFrequencyOnTheVerticalAxisBrighter")} />
      {visible && audition?.phase === 'playing' && audition.rate !== undefined && <span className="audio-audition-rate">{audition.rate}×</span>}
      <AudioCueIntervals cues={cues} selectedId={selectionId} view={view} />
      {selection && <>
        <AudioBoundary point="start" value={selection.start} duration={duration} view={view} pointerTime={pointerBoundaryTime} onChange={onBoundaryChange} onGesture={onBoundaryGesture} historyEpoch={historyEpoch} />
        <AudioBoundary point="end" value={selection.end} duration={duration} view={view} pointerTime={pointerBoundaryTime} onChange={onBoundaryChange} onGesture={onBoundaryGesture} historyEpoch={historyEpoch} />
      </>}
      <div className="audio-playhead" ref={playhead} aria-label={t("workspaceUi.audioPlayhead")} hidden />
      {analysis.status === 'empty' && <p className="audio-message">{t("workspaceUi.importALocalVideoToDisplayAudio")}</p>}
      {analysis.status === 'opening' && <p className="audio-message" role="status">{t("workspaceUi.readingLocalAudioTrack")}</p>}
      {analysis.status === 'error' && <p className="audio-message audio-error" role="status">{formatMessage(analysis.message)}</p>}
      {audition?.message && <p className={`audio-message${audition.phase === 'error' ? ' audio-error' : ''}`} role="status">{formatMessage(audition.message)}</p>}
      <KeyframeMarkers className="audio-keyframes" times={keyframes} start={view.start * 1000} end={(view.start + view.span) * 1000} />
    </div>
    <label className="audio-vertical-zoom" title={t("workspaceUi.verticalZoomValueMoveUpToAmplifyDouble", { v0: verticalZoom.toFixed(2) })}>
      <input type="range" aria-label={t("workspaceUi.verticalZoom")} aria-orientation="vertical" min="0.5" max="4" step="0.01"
        value={verticalZoom} aria-valuetext={t("workspaceUi.valueTimesValue", { v0: verticalZoom.toFixed(2), v1: mode === 'spectrum' ? t('workspaceUi.spectrumIntensity') : t('workspaceUi.waveformHeight') })}
        onChange={event => setVerticalZoom(Number(event.currentTarget.value))}
        onDoubleClick={() => setVerticalZoom(1)} />
    </label>
    </div>
    <AudioScrollbar view={view} duration={seconds} controls={stageId} onScroll={start => {
      if (drag.current?.kind === 'seek') return;
      follow.current = false;
      setViewport(clampViewport({ ...view, start }, seconds));
    }} />
  </section>;
}
