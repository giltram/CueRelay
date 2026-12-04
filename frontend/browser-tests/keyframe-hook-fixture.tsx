// Test-only host for File replacement/queued Worker replies, served by Vite.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { KeyframeMarkers } from '../src/media/KeyframeMarkers';
import { useVideoKeyframes } from '../src/media/use-video-keyframes';

export function mountKeyframeFixture() {
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  function Fixture() {
    const [file, setFile] = useState<File | null>(null);
    const [enabled, setEnabled] = useState(true);
    const times = useVideoKeyframes(file, enabled);
    return <div>
      <input aria-label="fixture file" type="file" onChange={e => setFile(e.currentTarget.files?.[0] ?? null)} />
      <input aria-label="fixture enabled" type="checkbox" checked={enabled} onChange={e => setEnabled(e.currentTarget.checked)} />
      <output id="keyframe-fixture-count">{times.length}</output>
    </div>;
  }
  root.render(<Fixture />);
  return () => { root.unmount(); host.remove(); };
}

export function mountDenseKeyframeFixture() {
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  const times = Float64Array.from({ length: 1_000_000 }, (_, index) => index / 100);
  root.render(<KeyframeMarkers className="fixture-dense-keyframes" times={times} start={0} end={10000} />);
  return () => { root.unmount(); host.remove(); };
}
