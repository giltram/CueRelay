import { expect, it, vi } from 'vitest';
import { KeyframeBlobSource, KEYFRAME_MAX_READ_BYTES, KEYFRAME_MAX_TOTAL_READ_BYTES } from './keyframe-blob-source';

it('rejects a large request before touching the Blob, even when cache entries could cover part of it', async () => {
  const file = new Blob([new Uint8Array(KEYFRAME_MAX_READ_BYTES + 1)]);
  const read = vi.spyOn(file, 'slice');
  const source = new KeyframeBlobSource(file), ref = source.ref();
  try {
    expect(() => source._read(0, file.size)).toThrow('read exceeds budget');
    expect(read).not.toHaveBeenCalled();
    expect((await source._read(0, KEYFRAME_MAX_READ_BYTES))?.bytes.length).toBe(KEYFRAME_MAX_READ_BYTES);
  } finally { ref.free(); }
});

it('counts repeated actual reads, reuses one cache range, and rejects before crossing the total budget', async () => {
  const file = new Blob([new Uint8Array(KEYFRAME_MAX_READ_BYTES * 2)]);
  const read = vi.spyOn(file, 'slice');
  const source = new KeyframeBlobSource(file), ref = source.ref();
  try {
    const count = KEYFRAME_MAX_TOTAL_READ_BYTES / KEYFRAME_MAX_READ_BYTES;
    for (let i = 0; i < count; i++) {
      const start = i % 2 * KEYFRAME_MAX_READ_BYTES;
      const result = await source._read(start, start + KEYFRAME_MAX_READ_BYTES);
      expect(await source._read(start, start + 12)).toBe(result);
    }
    expect(read).toHaveBeenCalledTimes(count);
    expect(() => source._read(0, KEYFRAME_MAX_READ_BYTES)).toThrow('total read exceeds budget');
    expect(read).toHaveBeenCalledTimes(count);
  } finally { ref.free(); }
  expect(() => source._read(KEYFRAME_MAX_READ_BYTES, KEYFRAME_MAX_READ_BYTES + 12)).toThrow();
});

it('prefetches only a small bounded range and does not publish a pending read after disposal', async () => {
  const file = new Blob([new Uint8Array(KEYFRAME_MAX_READ_BYTES)]);
  const read = vi.spyOn(file, 'slice');
  const source = new KeyframeBlobSource(file), ref = source.ref();
  const pending = source._read(10, 22, 10, 100);
  expect(read).toHaveBeenCalledExactlyOnceWith(10, 100);
  ref.free();
  await expect(pending).rejects.toThrow();
});
