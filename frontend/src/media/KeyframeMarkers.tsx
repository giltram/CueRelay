import { useEffect, useRef } from 'react';
import { keyframesBetween } from './keyframe-index';

/** Read-only canvas overlay. Dense/all-intra indexes draw at most one line per
 * physical pixel, without adding a DOM node for each keyframe. */
export function KeyframeMarkers({ times, start, end, className }: {
  times: Float64Array; start: number; end: number; className: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const draw = () => {
      const { width, height } = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      const context = canvas.getContext('2d');
      if (!context || end <= start || width <= 0) return;
      context.fillStyle = getComputedStyle(canvas).color;
      let previous = -1;
      for (const time of keyframesBetween(times, start, end)) {
        const x = Math.min(canvas.width - 1, Math.round((time - start) / (end - start) * canvas.width));
        if (x !== previous) context.fillRect(x, 0, 1, canvas.height);
        previous = x;
      }
    };
    draw();
    const observer = new ResizeObserver(draw); observer.observe(canvas);
    window.addEventListener('resize', draw);
    return () => { observer.disconnect(); window.removeEventListener('resize', draw); };
  }, [times, start, end]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
