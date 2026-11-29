import { t } from "../i18n";
import { useLocale } from "../i18n/react";
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { clampMediaWidth, defaultMediaWidth, maximumMediaWidth, mediaWidthBounds, requiredWorkbenchHeight } from './workbench-sizing';
import { readWorkbenchShare, rememberWorkbenchShare } from './workbench-layout-storage';

interface Props {
  media: ReactNode;
  mediaFooter?: ReactNode;
  editor: ReactNode;
  subtitles: ReactNode;
  persistenceKey?: string;
}

interface Geometry {
  left: number;
  width: number;
  defaultShare: number;
  maximumVideoWidth: number;
  currentVideoWidth: number;
  verticalFrame: number;
  controlsHeight: number;
  videoChromeHeight: number;
  height: number;
}

/** Layout state stays here; resizing never changes media or subtitle state. */
export function ResizableWorkbench({ media, mediaFooter, editor, subtitles, persistenceKey }: Props) {
  useLocale();
  const container = useRef<HTMLDivElement>(null);
  const subtitlePane = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const divider = useRef<HTMLDivElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const hasMediaFooter = Boolean(mediaFooter);
  const drag = useRef<{ pointerId: number; offset: number; share?: number } | null>(null);
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const [requestedShare, setRequestedShare] = useState<number | null>(null);
  const [resizing, setResizing] = useState(false);
  const mediaId = useId();
  const editorId = useId();
  const subtitleId = useId();

  useLayoutEffect(() => {
    // Identity changes reset only layout state, without remounting the media or editor.
    const pointerId = drag.current?.pointerId;
    drag.current = null;
    if (pointerId !== undefined && divider.current?.hasPointerCapture(pointerId)) divider.current.releasePointerCapture(pointerId);
    setResizing(false);
    setRequestedShare(readWorkbenchShare(persistenceKey));
  }, [persistenceKey]);

  useLayoutEffect(() => {
    const element = root.current!;
    const measure = () => {
      const style = getComputedStyle(element);
      const horizontalPadding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const verticalPadding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const dividerWidth = parseFloat(style.getPropertyValue('--divider-width'));
      // CSS owns the footer minimum, including its gap; remaining height stays in the footer.
      const footerSpace = parseFloat(getComputedStyle(element.querySelector('.media-panel')!).getPropertyValue('--media-footer-space'));
      const frame = element.querySelector('.video-stage')?.getBoundingClientRect();
      const transport = element.querySelector('.transport')?.getBoundingClientRect();
      // Measure layout chrome, never media state. The fallback also covers hidden/fullscreen frames.
      const measuredControls = frame?.height && transport ? transport.bottom - frame.bottom : 0;
      const controlsHeight = measuredControls > 0 ? measuredControls : parseFloat(style.getPropertyValue('--video-controls-space'));
      const videoChromeHeight = controlsHeight + footerSpace;
      const box = element.getBoundingClientRect();
      const verticalFrame = verticalPadding + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
      const layoutStyle = getComputedStyle(container.current!);
      const subtitleMinimum = parseFloat(getComputedStyle(subtitlePane.current!).minHeight);
      setGeometry({
        left: box.left + element.clientLeft + parseFloat(style.paddingLeft),
        width: Math.max(0, element.clientWidth - horizontalPadding - dividerWidth),
        defaultShare: parseFloat(style.getPropertyValue('--default-media-share')),
        maximumVideoWidth: maximumMediaWidth(container.current!.clientHeight, subtitleMinimum,
          parseFloat(layoutStyle.rowGap), verticalFrame + videoChromeHeight),
        currentVideoWidth: Math.max(0, box.height - verticalFrame - videoChromeHeight) * 16 / 9,
        verticalFrame, controlsHeight, videoChromeHeight, height: box.height,
      });
      // A breakpoint change during a drag must release capture as well.
      if (drag.current && getComputedStyle(divider.current!).display === 'none') {
        if (divider.current!.hasPointerCapture(drag.current.pointerId)) divider.current!.releasePointerCapture(drag.current.pointerId);
        drag.current = null;
        setResizing(false);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(container.current!);
    observer.observe(subtitlePane.current!);
    if (footer.current) observer.observe(footer.current);
    for (const selector of ['.video-stage', '.transport']) {
      const child = element.querySelector(selector);
      if (child) observer.observe(child);
    }
    return () => observer.disconnect();
  }, [hasMediaFooter]);

  const defaultWidth = geometry
    ? defaultMediaWidth(geometry.width, geometry.defaultShare, geometry.currentVideoWidth) : 0;
  const bounds = geometry ? mediaWidthBounds(geometry.width, geometry.maximumVideoWidth) : null;
  const mediaWidth = geometry && bounds
    ? requestedShare === null ? defaultWidth : clampMediaWidth(geometry.width * requestedShare, bounds) : 0;
  const percent = (width: number) => geometry?.width ? Math.round(width / geometry.width * 100) : 0;
  const style = geometry?.width
    ? { '--media-share': mediaWidth / geometry.width,
      '--video-controls-space': geometry.controlsHeight + 'px',
      '--requested-workbench-height': requestedShare === null ? undefined : requiredWorkbenchHeight(mediaWidth, geometry.videoChromeHeight + geometry.verticalFrame) + 'px',
    } as CSSProperties : undefined;

  function updateWidth(width: number) {
    if (!geometry?.width || !bounds) return;
    const share = clampMediaWidth(width, bounds) / geometry.width;
    setRequestedShare(share);
    return share;
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || !geometry?.width) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    // Preserve the exact point grabbed within the 16px hit target.
    drag.current = { pointerId: event.pointerId, offset: event.clientX - geometry.left - mediaWidth };
    setResizing(true);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId || !geometry) return;
    drag.current.share = updateWidth(event.clientX - geometry.left - drag.current.offset);
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    if (drag.current.share !== undefined) rememberWorkbenchShare(persistenceKey, drag.current.share);
    drag.current = null;
    setResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function adjustWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || !bounds) return;
    const step = event.shiftKey ? 48 : 16;
    const widths: Record<string, number> = {
      ArrowLeft: mediaWidth - step, ArrowRight: mediaWidth + step,
      Home: bounds.minimum, End: bounds.maximum,
    };
    if (event.key in widths) {
      event.preventDefault();
      const share = updateWidth(widths[event.key]);
      if (share !== undefined) rememberWorkbenchShare(persistenceKey, share);
    }
  }

  return <div className="workbench-layout" ref={container}>
    <div ref={root} className="workbench" style={style} data-resizing={resizing || undefined}>
      <div className="media-panel" id={mediaId}>{media}
        {mediaFooter && <div className="media-footer" ref={footer}>{mediaFooter}</div>}
      </div>
      <div ref={divider} className="workbench-divider" role="separator" tabIndex={0}
        aria-label={t("workspaceUi.resizeVideoArea")} aria-orientation="vertical" aria-controls={`${mediaId} ${editorId} ${subtitleId}`}
        aria-valuemin={bounds ? percent(bounds.minimum) : 0} aria-valuemax={bounds ? percent(bounds.maximum) : 100}
        aria-valuenow={percent(mediaWidth)} aria-valuetext={t("workspaceUi.videoAreaWidthValuePixelsUpperAreaHeight", { v0: Math.round(mediaWidth), v1: Math.round(geometry?.height ?? 0) })}
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag}
        onPointerCancel={endDrag} onLostPointerCapture={endDrag} onKeyDown={adjustWithKeyboard}
        onDoubleClick={() => { setRequestedShare(null); rememberWorkbenchShare(persistenceKey, null); }} />
      <div className="editing-panel" id={editorId}>{editor}</div>
    </div>
    <div className="workbench-subtitles" ref={subtitlePane} id={subtitleId}>{subtitles}</div>
  </div>;
}
