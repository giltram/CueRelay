import { InputDisposedError, Source } from 'mediabunny';

export const KEYFRAME_MAX_READ_BYTES = 1024 * 1024;
export const KEYFRAME_MAX_TOTAL_READ_BYTES = 64 * 1024 * 1024;
const PREFETCH_BYTES = 64 * 1024;

/** Isolated Source adapter for pinned mediabunny 1.62.0. Its Source implementation
 * methods are internal upstream: keep real demuxer/budget tests when upgrading.
 * CustomSource cannot enforce this boundary: it allocates the requested contiguous
 * buffer BEFORE calling its public read callback. This adapter owns that allocation. */
export class KeyframeBlobSource extends Source {
  private readBytes = 0;
  private disposed = false;
  private cache: { bytes: Uint8Array; view: DataView; offset: number } | null = null;

  constructor(private readonly file: Blob) { super(); }

  _getFileSize() { return this.file.size; }

  _read(start: number, end: number, _minReadPosition = 0, maxReadPosition = this.file.size) {
    if (this.disposed) throw new InputDisposedError();
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > this.file.size) {
      return null;
    }
    if (end - start > KEYFRAME_MAX_READ_BYTES) throw new Error('Video keyframe read exceeds budget');
    if (this.cache && start >= this.cache.offset && end <= this.cache.offset + this.cache.bytes.length) return this.cache;

    const readEnd = Math.min(this.file.size, maxReadPosition, Math.max(end, start + PREFETCH_BYTES));
    const length = readEnd - start;
    if (this.readBytes + length > KEYFRAME_MAX_TOTAL_READ_BYTES) throw new Error('Video keyframe total read exceeds budget');
    // Reserve before the asynchronous read so concurrent requests share the same budget.
    this.readBytes += length;
    return this.file.slice(start, readEnd).arrayBuffer().then(buffer => {
      if (this.disposed) throw new InputDisposedError();
      const result = { bytes: new Uint8Array(buffer), view: new DataView(buffer), offset: start };
      this.cache = result;
      return result;
    });
  }

  _dispose() { this.disposed = true; this.cache = null; }
}
