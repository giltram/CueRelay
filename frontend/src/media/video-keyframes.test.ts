import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readVideoKeyframes } from './video-keyframes';
import { keyframesBetween } from './keyframe-index';
import { snapBoundaryTime } from '../workspace-ui/audio-timeline/boundary-snap';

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
