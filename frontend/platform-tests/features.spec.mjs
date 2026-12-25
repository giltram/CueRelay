// Independent fixture-based browser checks; these are not database E2E scenes.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { test, expect, fixtures } from '../regression/helpers.mjs';

const execute = promisify(execFile);
const specialists = JSON.parse(await readFile(new URL('../../scripts/browser-regression/feature-specialists.json', import.meta.url)));
for (const { script, path, cwd, variable, urlPath } of specialists.filter(item => !process.env.CUERELAY_FEATURE_SPECIALIST || item.script === process.env.CUERELAY_FEATURE_SPECIALIST)) {
  test(`feature specialist: ${script}`, async ({ baseURL }, info) => {
    test.setTimeout(300000);
    let result;
    const started = performance.now();
    try {
      const env = { ...process.env, BROWSER_TEST_CHANNEL: 'bundled',
        BROWSER_TEST_USERNAME: fixtures.username, BROWSER_TEST_PASSWORD: fixtures.password };
      if (variable) env[variable] = urlPath ? new URL(urlPath, baseURL).href : baseURL;
      result = await execute('node', [path], {
        cwd: new URL(`../../${cwd}/`, import.meta.url), timeout: 270000, maxBuffer: 8 * 1024 * 1024,
        env,
      });
      result.code = 0;
    } catch (error) { result = error; }
    await writeFile(info.outputPath(`${script}.log`), `${result.stdout ?? ''}\n${result.stderr ?? ''}`);
    await writeFile(info.outputPath('result.json'), JSON.stringify({ script, exit: result.code ?? 1,
      seconds: (performance.now() - started) / 1000, error: result.code ? String(result) : null }, null, 2));
    expect(result.code, `${script}: see ${info.outputPath(`${script}.log`)}`).toBe(0);
  });
}
