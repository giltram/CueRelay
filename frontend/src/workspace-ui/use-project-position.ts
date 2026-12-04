import { useEffect, useRef } from 'react';
import { seekVideo } from '../media/playback';
import { rememberProjectPosition, type ProjectPosition } from './project-position-storage';

/** Restores once per mounted project; the editor and video remain the state owners. */
export function useProjectPosition({ storageKey, initialPosition, selectedCueId, video, verified, visible, onTime }: {
  storageKey?: string;
  initialPosition: ProjectPosition | null;
  selectedCueId: string | null;
  video: HTMLVideoElement | null;
  verified: boolean;
  visible: boolean;
  onTime: (milliseconds: number) => void;
}) {
  const initialKey = useRef(storageKey);
  const position = useRef<ProjectPosition>({ selectedCueId, playbackMs: initialPosition?.playbackMs ?? 0 });
  const restored = useRef(false);
  const activeKey = storageKey === initialKey.current ? storageKey : undefined;

  useEffect(() => {
    if (!activeKey || !visible) return;
    position.current = { ...position.current, selectedCueId };
    rememberProjectPosition(activeKey, position.current);
  }, [activeKey, visible, selectedCueId]);

  useEffect(() => {
    if (!activeKey || !visible || !video || !verified || video.readyState < 1) return;
    if (!restored.current) {
      restored.current = true;
      if (initialPosition) {
        video.pause();
        seekVideo(video, Math.min(initialPosition.playbackMs, video.duration * 1000));
        onTime(video.currentTime * 1000);
      }
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      clearTimeout(timer); timer = undefined;
      rememberProjectPosition(activeKey, position.current);
    };
    const capture = () => {
      // Source teardown calls load(), which must not replace the last position with zero.
      if (video.readyState < 1 || !Number.isFinite(video.currentTime)) return;
      position.current = { ...position.current, playbackMs: video.currentTime * 1000 };
    };
    const update = () => {
      capture();
      if (timer === undefined) timer = setTimeout(flush, 1000);
    };
    const settled = () => { capture(); flush(); };
    const hidden = () => { if (document.visibilityState === 'hidden') settled(); };
    capture();
    video.addEventListener('timeupdate', update);
    video.addEventListener('seeked', settled);
    video.addEventListener('pause', settled);
    window.addEventListener('pagehide', settled);
    window.addEventListener('beforeunload', settled);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      // capture ignores a node already reset by the child's source cleanup.
      capture();
      flush();
      video.removeEventListener('timeupdate', update);
      video.removeEventListener('seeked', settled);
      video.removeEventListener('pause', settled);
      window.removeEventListener('pagehide', settled);
      window.removeEventListener('beforeunload', settled);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [activeKey, visible, video, verified, initialPosition, onTime]);
}
