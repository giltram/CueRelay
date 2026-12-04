import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectPositionKey, readProjectPosition, rememberProjectPosition } from './project-position-storage';

const media = { sha256: 'a'.repeat(64), size: 1024, duration_ms: 8000 };
const key = projectPositionKey(1, 2, 3, media);
let entries: Map<string, string>;
beforeEach(() => {
  entries = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => entries.get(name) ?? null,
    setItem: (name: string, value: string) => entries.set(name, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('personal project positions', () => {
  it('isolates accounts, organizations, projects and media, independently of subtitle revisions', () => {
    const position = { selectedCueId: 'cue-2', playbackMs: 1234.567 };
    rememberProjectPosition(key, position);
    expect(readProjectPosition(key)).toEqual(position);
    for (const other of [projectPositionKey(2, 2, 3, media), projectPositionKey(1, 3, 3, media),
      projectPositionKey(1, 2, 4, media), projectPositionKey(1, 2, 3, { ...media, sha256: 'b'.repeat(64) }),
      projectPositionKey(1, 2, 3, { ...media, size: 2048 })]) expect(readProjectPosition(other)).toBeNull();
    rememberProjectPosition(key, { selectedCueId: null, playbackMs: 0 });
    expect(readProjectPosition(key)).toEqual({ selectedCueId: null, playbackMs: 0 });
  });

  it.each(['broken', 'null', '[]', '{}', '42',
    '{"selectedCueId":"cue","playbackMs":-1}', '{"selectedCueId":"cue","playbackMs":36000000}',
    '{"selectedCueId":"cue","playbackMs":1e999}', '{"selectedCueId":42,"playbackMs":0}',
    '{"selectedCueId":"","playbackMs":0}', '{"selectedCueId":null,"playbackMs":"1"}'])('ignores malformed records: %s', value => {
    entries.set(key, value);
    expect(readProjectPosition(key)).toBeNull();
  });

  it('ignores invalid writes and unscoped workspaces', () => {
    for (const playbackMs of [NaN, Infinity, -1, 36_000_000]) rememberProjectPosition(key, { selectedCueId: null, playbackMs });
    rememberProjectPosition(undefined, { selectedCueId: null, playbackMs: 0 });
    expect(entries.size).toBe(0);
    expect(readProjectPosition()).toBeNull();
  });

  it('keeps the workspace usable when browser storage is unavailable', () => {
    const denied = () => { throw new Error('denied'); };
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied });
    expect(readProjectPosition(key)).toBeNull();
    expect(() => rememberProjectPosition(key, { selectedCueId: null, playbackMs: 10 })).not.toThrow();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: denied });
    expect(readProjectPosition(key)).toBeNull();
    expect(() => rememberProjectPosition(key, { selectedCueId: null, playbackMs: 10 })).not.toThrow();
  });
});
