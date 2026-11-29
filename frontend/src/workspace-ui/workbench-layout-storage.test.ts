import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readWorkbenchShare, rememberWorkbenchShare, workbenchLayoutKey } from './workbench-layout-storage';

const media = { sha256: 'a'.repeat(64), size: 1024, duration_ms: 8000 };
const key = workbenchLayoutKey(1, 2, 3, media);
let entries: Map<string, string>;

beforeEach(() => {
  entries = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => entries.get(name) ?? null,
    setItem: (name: string, value: string) => entries.set(name, value),
    removeItem: (name: string) => entries.delete(name),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('browser workbench layout preferences', () => {
  it('isolates account, organization, project and media without depending on subtitle revisions', () => {
    rememberWorkbenchShare(key, .42);
    const otherKeys = [workbenchLayoutKey(2, 2, 3, media), workbenchLayoutKey(1, 3, 3, media),
      workbenchLayoutKey(1, 2, 4, media), workbenchLayoutKey(1, 2, 3, { ...media, sha256: 'b'.repeat(64) }),
      workbenchLayoutKey(1, 2, 3, { ...media, size: 2048 })];
    for (const otherKey of otherKeys) expect(readWorkbenchShare(otherKey)).toBeNull();
    expect(readWorkbenchShare(key)).toBe(.42);
    rememberWorkbenchShare(key, null);
    expect(entries.has(key)).toBe(false);
  });

  it.each(['broken', 'null', '"0.4"', '{}', '[]', '-0.1', '1.1', '1e999', ''])('ignores invalid stored data %s', value => {
    entries.set(key, value);
    expect(readWorkbenchShare(key)).toBeNull();
  });

  it('keeps valid proportions including boundary values and rejects invalid writes', () => {
    for (const share of [0, .4, 1]) {
      rememberWorkbenchShare(key, share);
      expect(readWorkbenchShare(key)).toBe(share);
    }
    for (const share of [NaN, Infinity, -.1, 1.1]) rememberWorkbenchShare(key, share);
    expect(readWorkbenchShare(key)).toBe(1);
    rememberWorkbenchShare(undefined, .5);
    expect(readWorkbenchShare()).toBeNull();
    expect(entries.size).toBe(1);
  });

  it('falls back when access, writes or removal are denied by the browser', () => {
    const denied = () => { throw new Error('storage denied'); };
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied, removeItem: denied });
    expect(readWorkbenchShare(key)).toBeNull();
    expect(() => rememberWorkbenchShare(key, .4)).not.toThrow();
    expect(() => rememberWorkbenchShare(key, null)).not.toThrow();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: denied });
    expect(readWorkbenchShare(key)).toBeNull();
    expect(() => rememberWorkbenchShare(key, .4)).not.toThrow();
  });
});
