import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { readVideoKeyframes } from './video-keyframes';
import { keyframesBetween } from './keyframe-index';
import { snapBoundaryTime } from '../workspace-ui/audio-timeline/boundary-snap';

it('rejects a real large WebM cluster without a cluster-sized allocation or read', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cuerelay-keyframe-cluster-'));
  try {
    const path = join(dir, 'single-cluster.webm');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
      'testsrc2=s=1280x720:r=30:d=4', '-an', '-c:v', 'libvpx-vp9', '-lossless', '1',
      '-deadline', 'realtime', '-cpu-used', '8', '-g', '120', '-cluster_time_limit', '30000',
      '-cluster_size_limit', '100000000', path]);
    const file = new Blob([readFileSync(path)]);
    expect(file.size).toBeGreaterThan(7_000_000);
    const slice = vi.spyOn(file, 'slice');
    // Observe allocations as well as Blob I/O: CustomSource.read alone is too late.
    const Native = Uint8Array;
    let largestAllocation = 0;
    vi.stubGlobal('Uint8Array', new Proxy(Native, {
      construct(target, args) {
        if (typeof args[0] === 'number') largestAllocation = Math.max(largestAllocation, args[0]);
        return Reflect.construct(target, args);
      },
    }));
    vi.stubGlobal('ArrayBuffer', new Proxy(ArrayBuffer, {
      construct(target, args) {
        largestAllocation = Math.max(largestAllocation, Number(args[0]));
        return Reflect.construct(target, args);
      },
    }));
    try {
      await expect(readVideoKeyframes(file)).rejects.toThrow('exceeds budget');
      expect(largestAllocation).toBeLessThanOrEqual(1024 * 1024);
      expect(Math.max(...slice.mock.calls.map(([start, end]) => end! - start!))).toBeLessThanOrEqual(1024 * 1024);
    } finally { vi.unstubAllGlobals(); slice.mockRestore(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 30000);

it('reads container keyframe PTS for video-only B-frame/VFR and offset media, matching ffprobe', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cuerelay-keyframes-'));
  try {
    for (const extension of ['mp4', 'webm']) {
      const path = join(dir, `vfr.${extension}`);
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=64x64:r=24:d=3',
        '-vf', "select='not(mod(n,3))+not(mod(n,7))'", '-fps_mode', 'vfr',
        '-c:v', extension === 'mp4' ? 'libx264' : 'libvpx-vp9', '-g', '12',
        ...(extension === 'mp4' ? ['-bf', '3'] : []), '-output_ts_offset', '0.5', path]);
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_packets',
        '-show_entries', 'packet=pts_time,flags', '-of', 'json', path], { encoding: 'utf8' }));
      const expected = probe.packets.filter((p: { flags: string }) => p.flags.includes('K'))
        .map((p: { pts_time: string }) => Number(p.pts_time) * 1000).filter((x: number) => x >= 0).sort((a: number, b: number) => a - b);
      const actual = await readVideoKeyframes(new Blob([readFileSync(path)]));
      expect(actual.length).toBeGreaterThan(1); expect(actual.length).toBe(expected.length);
      Array.from(actual).forEach((time, index) => expect(time).toBeCloseTo(expected[index], 2));
      expect(actual[0]).toBeCloseTo(500, 2); // Preserve container offset; don't normalize to first frame.
    }
    await expect(readVideoKeyframes(new Blob(['not a video']))).rejects.toThrow();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('ranges a dense index without copying and shares nearest-marker/Shift/grid rules', () => {
  const times = Float64Array.from([0, 2000.4, 2050.4, 3000, 10000]);
  const visible = keyframesBetween(times, 2000, 3000);
  expect(visible.buffer).toBe(times.buffer);
  expect(Array.from(visible)).toEqual([2000.4, 2050.4, 3000]);
  expect(keyframesBetween(times, 4000, 9000).length).toBe(0);
  const view = { start: 0, span: 10 };
  expect(snapBoundaryTime(2.04, 20000, view, 1000, [...visible, 2030], false)).toBe(2030);
  expect(snapBoundaryTime(2.04, 20000, view, 1000, [...visible], false)).toBe(2050);
  expect(snapBoundaryTime(2.04, 20000, view, 1000, [...visible], true)).toBe(2040);
});
