// Node/Vite module loading only; timings measure the pure transformation, with no CPU throttle.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { performanceDocument } from './performance-fixtures.mjs';
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false }, appType: 'custom' });
try {
  const before = await server.ssrLoadModule(process.env.DENSE_BEFORE + '/src/workspace-ui/cue-replacement.ts');
  const after = await server.ssrLoadModule('/src/workspace-ui/cue-replacement.ts');
  const report = { node: process.version, throttle: 'none', warmups: 10, rounds: 15, runs: [] };
  for (const repetitions of [256, 512, 1024]) {
    const doc = performanceDocument(10); doc.cues = doc.cues.map(cue => ({ ...cue, text: 'token=v zzzz '.repeat(repetitions) }));
    const request = { query: 'z', replacement: 'y', target: 'all' };
    for (let i = 0; i < report.warmups; i++) { before.replaceCueText(doc, request); after.replaceCueText(doc, request); }
    for (let round = 0; round < report.rounds; round++) for (const [variant, module] of [['before', before], ['after', after]]) {
      const start = performance.now(), result = module.replaceCueText(doc, request), ms = performance.now() - start;
      assert.equal(result.count, repetitions * 4 * 10);
      assert(result.document.cues.every(c => c.text === 'token=v yyyy '.repeat(repetitions)));
      // The original production baseline predates batch descriptions.
      if (variant === 'after' || result.change) {
        assert.equal(result.change.query, 'z'); assert.equal(result.change.replacement, 'y'); assert.equal(result.change.samples.length, 8);
        assert.equal(result.change.samples[0].afterText, result.document.cues[0].text);
      }
      report.runs.push({ repetitions, round, variant, ms, count: result.count });
    }
  }
  writeFileSync(process.env.AUDIT_OUTPUT, JSON.stringify(report, null, 2));
  for (const n of [256, 512, 1024]) for (const v of ['before', 'after']) { const xs = report.runs.filter(r => r.repetitions === n && r.variant === v).map(r => r.ms).sort((a,b) => a-b); console.log(n, v, xs[7]); }
} finally { await server.close(); }
