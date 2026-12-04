import { expect, it, vi } from 'vitest';

const observed = vi.hoisted(() => ({ packets: 0, disposed: false, cacheBytes: 0 }));
vi.mock('mediabunny', () => ({
  ALL_FORMATS: [],
  BlobSource: class { constructor(_file: Blob, options: { maxCacheSize: number }) { observed.cacheBytes = options.maxCacheSize; } },
  Input: class {
    async getPrimaryVideoTrack() { return {}; }
    dispose() { observed.disposed = true; }
  },
  EncodedPacketSink: class {
    async getFirstKeyPacket(options: { metadataOnly: boolean }) { return this.getNextKeyPacket(null, options); }
    async getNextKeyPacket(_previous: unknown, options: { metadataOnly: boolean }) {
      // An unbounded/all-intra index; deliberately do not provide encoded payloads.
      if (!options.metadataOnly) throw new Error('Payload read attempted');
      return { timestamp: observed.packets++ / 120 };
    }
  },
}));
import { readVideoKeyframes } from './video-keyframes';

it('rejects oversized indexes as a whole and disposes the input without reading payloads', async () => {
  await expect(readVideoKeyframes(new Blob())).rejects.toThrow('exceeds budget');
  expect(observed.packets).toBe(1_000_001);
  expect(observed.disposed).toBe(true);
  expect(observed.cacheBytes).toBe(1024 * 1024);
});
