// Isolated instrumented DEV copy only. Exercises the real PreviewSession with a
// controlled renderer, including identical/stale/wrong-content negative cases.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.goto(process.env.BATCH_PROBE_URL || 'http://127.0.0.1:58208');
  const result = await page.evaluate(async () => {
    const { PreviewSession } = await import('/src/ass-preview/preview-session.ts');
    const pause = () => new Promise(resolve => setTimeout(resolve, 30));
    const doc = text => ({ schema_version: 2, source: text, script: {}, styles: [], cues: [] });
    let calls = 0, release;
    const session = new PreviewSession({ serialize: async d => d.source, onStatus() {}, createRenderer: () => ({
      ready: Promise.resolve(), setTrack: async () => { calls++; if (release) await new Promise(resolve => { release = resolve; }); }, setVisible() {}, destroy() {},
    }) }, 0);
    const arm = content => {
      const current = window.__batchPreviewCurrent;
      window.__batchPreview = undefined;
      window.__batchExpected = { ...current, version: current.version + 1, content, actionId: crypto.randomUUID() };
    };
    session.update(doc('first')); await pause();
    arm('first'); const firstCalls = calls; session.update(doc('first')); await pause();
    const identical = { extraSetTrackCalls: calls - firstCalls, completed: !!window.__batchPreview };
    arm('different'); session.update(doc('different')); await pause();
    const positive = { completed: !!window.__batchPreview, matched: window.__batchPreview?.contentMatched };
    arm('expected'); session.update(doc('wrong')); await pause();
    const wrongContent = !!window.__batchPreview;
    arm('slow'); release = true; session.update(doc('slow')); await pause();
    session.update(doc('newest')); const finish = release; release = undefined; finish(); await pause();
    const stale = !!window.__batchPreview;
    session.dispose();
    return { identical, positive, wrongContent, stale, calls };
  });
  assert.deepEqual(result.identical, { extraSetTrackCalls: 0, completed: false });
  assert.deepEqual(result.positive, { completed: true, matched: true });
  assert.equal(result.wrongContent, false); assert.equal(result.stale, false);
  if (process.env.AUDIT_OUTPUT) writeFileSync(process.env.AUDIT_OUTPUT, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
