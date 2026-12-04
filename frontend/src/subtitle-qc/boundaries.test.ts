import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
it('keeps the QC core pure and dependent only on its documented lower modules', () => {
  const root = dirname(fileURLToPath(import.meta.url));
  for (const name of readdirSync(root).filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))) {
    const source = readFileSync(resolve(root, name), 'utf8');
    for (const match of source.matchAll(/from\s+['"]([^'"]+)/g)) {
      expect(/^\.\/|^\.\.\/(contracts|subtitle-model)\//.test(match[1]), `${name}: ${match[1]}`).toBe(true);
    }
    expect(/\b(fetch|window|localStorage|globalThis)\b/.test(source), name).toBe(false);
  }
});
