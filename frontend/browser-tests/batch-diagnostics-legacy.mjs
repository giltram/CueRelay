import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transformWithOxc } from 'vite';

const historicalSources = [
  '../../docs/experiments/batch-diagnostics-review2-2026-11-25/before-fix-src/',
  './fixtures/batch-diagnostics-v2/',
  './fixtures/batch-diagnostics-v4/',
];

export function serveLegacyDiagnostics(context) {
  return context.route('**/legacy-*/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const match = /^\/legacy-v(1|2|4)\/((?:diagnostics|contracts)\/[\w-]+)(?:\.ts)?$/.exec(path);
    assert(match, path);
    const [, version, module] = match;
    const candidates = historicalSources.slice(0, { 1: 1, 2: 2, 4: 3 }[version]).reverse();
    const source = candidates.map(root => fileURLToPath(new URL(`${root}${module}.ts`, import.meta.url))).find(existsSync);
    assert(source, path);
    return route.fulfill({ contentType: 'text/javascript', body: (await transformWithOxc(readFileSync(source, 'utf8'), source)).code });
  });
}
