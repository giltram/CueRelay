// Real App/codec/IndexedDB/media; isolated HTTP fixtures, no business database writes.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { codec } from './ass-codec.mjs';
import { createTxtFillingHarness } from './txt-filling-fixture.mjs';
process.env.TXT_FILLING_URL = process.env.QC_FIXES_URL || 'http://127.0.0.1:5338';
const h = await createTxtFillingHarness();
const schema = JSON.parse(readFileSync(new URL('../../shared/qc-rules.json', import.meta.url)));
const allKinds = ['edge-space', 'repeated-space', 'tab', 'invisible-character', 'redundant-break', 'mixed-punctuation', 'terminology'];
const panel = page => page.getByRole('complementary', { name: '字幕质量检查', exact: true });
const batch = scope => scope.getByRole('button', { name: /批量修复文本/ });
const dialog = page => page.getByRole('dialog', { name: '批量修复 QC 文本', exact: true });
const text = page => page.getByLabel('字幕中文文本', { exact: true });
const checks = [];
const chosen = page => page.locator('tr[aria-selected="true"]').evaluateAll(rows => rows.map(row => row.dataset.cueId));
async function fixture(texts = [' 甲  乙\t '], enabled = allKinds, terms = []) {
  const f = await h.fixture();
  const template = f.document.cues[0];
  f.document.cues = texts.map((value, i) => ({ ...template, id: `new-qc-${i}`, start_ms: 1000 + i * 20, end_ms: 2000 + i * 20, text: value }));
  f.state.project.qc_rules = { version: 1, rules: { ...structuredClone(schema), enabled: Object.fromEntries(Object.keys(schema.enabled).map(key => [key, enabled.includes(key)])) } };
  delete f.state.project.qc_rules.rules.bounds;
  f.terms = { association_version: 1, table_id: null, entries: terms.map((term, i) => ({ id: `term-${i}`, revision: 1, ...term })) };
  await f.context.route('**/glossary/qc-snapshot', route => route.fulfill({ json: f.terms }));
  await f.context.route('**/api/srt/export', route => {
    const result = codec('srt_export', route.request().postDataJSON());
    return route.fulfill({ contentType: 'text/plain', body: result.body.text });
  });
  return f;
}
async function load(f, media = true) {
  await f.page.goto(h.origin + '/organizations/1/projects/7/workspace');
  await h.rows(f.page).first().waitFor();
  if (media) {
    await f.page.getByLabel(f.state.preferences[1] === 'en' ? 'Import local video' : '导入本地视频', { exact: true }).setInputFiles(h.videoFile);
    await h.rowButton(f.page, 'new-qc-0').click();
    if (f.state.project.status !== 'archived') await expect(f.page.locator('textarea[rows="2"]')).toBeEnabled();
  }
}
async function inspect(page) {
  await h.button(page, '字幕质量检查').click();
  await expect(panel(page).locator('.qc-status')).not.toContainText('正在检查');
  await expect(batch(panel(page))).toBeVisible();
}
async function applyBatch(page, selectAll = false) {
  await batch(panel(page)).click();
  if (selectAll) for (const checkbox of await dialog(page).getByRole('checkbox').all()) await checkbox.check();
  await h.button(dialog(page), '应用修复').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(panel(page).locator('.qc-status')).not.toContainText('正在检查');
}
async function refresh(page) {
  const done = page.waitForResponse(r => new URL(r.url()).pathname === '/api/organizations/1/projects/7' && r.request().method() === 'GET');
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await done;
}
async function finish(f, label) { assert.deepEqual(f.errors, []); await f.context.close(); checks.push(label); console.log('PASS ' + label); }
try {
  {
    const raw = [' {\\i1}甲  乙\t{\\i0} ', '\\N\\N你好,世界，再见！\\N', '\u3000甲\u00a0', '甲\u200b👩‍💻é فارسی‌', '艾倫 埃伦', ...Array.from({ length: 150 }, (_, i) => ` 行${i} `)];
    const f = await fixture(raw, allKinds, [{ translation: '艾伦', non_recommended: ['艾倫', '埃伦'] }]), { page } = f;
    await load(f); await h.rowButton(page, 'new-qc-0').click();
    await h.rowButton(page, 'new-qc-2').click({ modifiers: [h.modifier] });
    const start = page.getByRole('textbox', { name: '入点', exact: true });
    await start.fill('0:');
    await page.locator('.cue-text-heading .cue-filter-trigger').click();
    await page.locator('.cue-filter-panel:popover-open').getByLabel('包含文字', { exact: true }).fill('甲');
    await page.keyboard.press('Escape');
    await page.locator('video').evaluate(v => { v.currentTime = 1.25; v.pause(); });
    const selected = await chosen(page);
    assert.deepEqual(selected, ['new-qc-0', 'new-qc-2']);
    await inspect(page); await expect(panel(page).locator('.qc-issue-row')).toHaveCount(100);
    const conversionsBeforeCancel = f.conversions.length;
    await batch(panel(page)).click();
    const boxes = dialog(page).getByRole('checkbox'); await expect(boxes).toHaveCount(7);
    for (let i = 0; i < 7; i++) assert.equal(await boxes.nth(i).isChecked(), i < 3);
    await expect(dialog(page).getByRole('status')).toHaveText('预计修改 151 行（去重）');
    for (const box of await boxes.all()) await box.uncheck();
    await expect(dialog(page).getByRole('status')).toHaveText('预计修改 0 行（去重）');
    await expect(h.button(dialog(page), '应用修复')).toBeDisabled();
    await h.button(dialog(page), '取消').click(); await expect(start).toHaveValue('0:');
    assert.equal(f.saves.length, 0); assert.equal(f.conversions.length, conversionsBeforeCancel);
    await applyBatch(page, true);
    const result = f.conversions.find(value => value.cues[154]?.text === '行149');
    assert(result);
    assert.equal(result.cues.length, 155);
    assert.deepEqual(result.cues.slice(0, 5).map(cue => cue.text), ['{\\i1}甲 乙{\\i0}', '你好，世界，再见！', '甲', '甲👩‍💻é فارسی‌', '艾倫 埃伦']);
    assert(result.cues.slice(5).every((cue, i) => cue.text === `行${i}`));
    for (let i = 0; i < raw.length; i++) assert.deepEqual({ ...result.cues[i], text: raw[i] }, f.document.cues[i]);
    assert.equal(f.saves.length, 0);
    await expect(start).toHaveValue('0:');
    assert.deepEqual(await chosen(page), selected);
    assert(Math.abs(await page.locator('video').evaluate(v => v.currentTime) - 1.25) < .01);
    await expect(panel(page).locator('[data-qc-type="terminology"]')).toHaveCount(1);
    await expect.poll(async () => (await h.readDrafts(page)).some(draft => draft.document?.cues?.[154]?.text === '行149')).toBe(true);
    await h.history(page); await expect(text(page)).toHaveValue(raw[2]); await expect(start).toHaveValue('0:');
    assert.deepEqual(await chosen(page), selected);
    await h.history(page, true); await expect(text(page)).toHaveValue('甲'); await expect(start).toHaveValue('0:');
    assert.deepEqual(await chosen(page), selected);
    // Explicit save after restoring the unchanged time field; QC itself never saves.
    await start.fill('0:00:01.04'); await h.button(page, '保存项目').click();
    await expect.poll(() => f.saves.length).toBe(1); assert.deepEqual(f.saves[0], result);
    await finish(f, '155 full-document rows, hidden/unmounted scope, defaults, cancel, preview, one-step history, draft/selection/video and manual save');
  }
  {
    const f = await fixture([' 甲', '乙'], ['edge-space']), { page } = f;
    f.document.cues[1].start_ms = 1000;
    await load(f); await h.rowButton(page, 'new-qc-1').click({ modifiers: ['Shift'] });
    await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.state === 'ready');
    const slider = page.locator('.audio-boundary.start'), stage = page.locator('.audio-stage');
    const handle = await slider.boundingBox(), box = await stage.boundingBox();
    const [a, b] = await page.locator('.audio-timeline').evaluate(node => [Number(node.dataset.start), Number(node.dataset.end)]);
    const modifier = await page.evaluate(() => /Mac/i.test(navigator.platform) ? 'Meta' : 'Control');
    await page.keyboard.down(modifier);
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + (1.5 - a) / (b - a) * box.width, handle.y + handle.height / 2, { steps: 8 });
    await page.mouse.up(); await page.keyboard.up(modifier);
    const start = page.getByRole('textbox', { name: '入点', exact: true }); await expect(start).toHaveValue('0:00:01.50');
    const partner = page.locator('[data-cue-id="new-qc-0"].audio-cue-interval');
    const left = await partner.evaluate(node => node.style.left);
    await inspect(page); await applyBatch(page);
    await expect(start).toHaveValue('0:00:01.50'); assert.equal(await partner.evaluate(node => node.style.left), left);
    await expect.poll(async () => (await h.readDrafts(page)).some(draft => draft.timing?.linkedTiming?.some(t => t.cueId === 'new-qc-0' && t.startMs === 1500))).toBe(true);
    await h.history(page); await expect(start).toHaveValue('0:00:01.50'); assert.equal(await partner.evaluate(node => node.style.left), left);
    await finish(f, 'linked timing drafts survive text repair and its undo');
  }
  {
    const f = await fixture([' 甲'], ['edge-space']), { page, context } = f;
    await load(f); await inspect(page); await text(page).fill(' 改稿');
    await expect(panel(page).locator('.qc-status')).toContainText('待重新检查'); await expect(batch(panel(page))).toHaveCount(0);
    const gate = Promise.withResolvers(); let release;
    await context.route('**/api/ass/inspect', route => {
      const result = codec('inspect', route.request().postDataJSON());
      release = () => route.fulfill({ json: result.body }).catch(() => {}); gate.resolve();
    });
    await h.button(panel(page), '重新检查').click(); await gate.promise;
    await expect(batch(panel(page))).toHaveCount(0); await text(page).fill(' 最新稿'); await release();
    await expect(panel(page).locator('.qc-status')).toContainText('待重新检查'); await expect(batch(panel(page))).toHaveCount(0);
    assert.equal(f.saves.length, 0); await finish(f, 'stale document and late inspection withhold repair actions');
  }
  for (const [rule, source, expected, label] of [
    ['edge-space', ' 甲', '甲', '首尾空格'], ['repeated-space', '甲  乙', '甲 乙', '连续空格'],
    ['tab', '甲\t乙', '甲 乙', '字幕含 Tab'], ['edge-space', '\u3000甲', '甲', '特殊空格'],
    ['invisible-character', '甲\u200b乙', '甲乙', '零宽及不可见字符'],
    ['redundant-break', '\\N甲', '甲', '多余换行'], ['mixed-punctuation', '你好,世界，再见！', '你好，世界，再见！', '中英文标点混用'],
  ]) {
    const f = await fixture([source], [rule]), { page } = f;
    await load(f); await inspect(page);
    await panel(page).locator('.qc-fix-action').filter({ hasText: label }).getByRole('button', { name: '修复此处', exact: true }).click();
    await expect(text(page)).toHaveValue(expected); await expect(panel(page).locator('.qc-status')).not.toContainText('正在检查');
    assert(f.conversions.some(value => value.cues[0].text === expected)); assert.equal(f.saves.length, 0);
    await finish(f, `single ${rule} / ${label}`);
  }
  {
    const f = await fixture(['艾{\\i1}倫 艾倫 埃伦 Alan ALAN Alan_1', '艾倫', 'ambiguous'], ['terminology'], [
      { translation: '艾伦', non_recommended: ['艾倫', '埃伦', 'Alan'] },
      { translation: '甲', non_recommended: ['ambiguous'] }, { translation: '乙', non_recommended: ['ambiguous'] },
    ]), { page } = f;
    await load(f); await h.button(page, '字幕质量检查').click();
    await expect(panel(page).getByText(/同一写法有多个推荐译名/)).toBeVisible();
    await expect(batch(panel(page))).toHaveCount(0);
    const action = panel(page).locator('.qc-fix-action').filter({ hasText: '"艾倫" → "艾伦"' }).first();
    await action.getByRole('button', { name: '全部替换同写法（3 处）', exact: true }).click();
    await expect(text(page)).toHaveValue('艾伦{\\i1} 艾伦 埃伦 Alan ALAN Alan_1');
    assert.deepEqual(f.conversions.find(value => value.cues[1].text === '艾伦').cues.map(cue => cue.text), ['艾伦{\\i1} 艾伦 埃伦 Alan ALAN Alan_1', '艾伦', 'ambiguous']);
    await expect(panel(page).locator('.qc-fix-action').filter({ hasText: '"埃伦" → "艾伦"' })).toHaveCount(1);
    await finish(f, 'term exact-variant full scope, cross-tag replacement, case/boundary protection and ambiguous translations');
  }
  {
    const f = await fixture(['token=QC_SYNTHETIC_MARKER', 'token=EXAMPLE'], ['terminology'], [{ translation: '令牌', non_recommended: ['token'] }]), { page } = f;
    await load(f); await h.rowButton(page, 'new-qc-1').click({ modifiers: [h.modifier] });
    await page.locator('.cue-text-heading .cue-filter-trigger').click();
    await page.locator('.cue-filter-panel:popover-open').getByLabel('包含文字', { exact: true }).fill('token');
    await page.keyboard.press('Escape');
    assert.deepEqual(await chosen(page), ['new-qc-0', 'new-qc-1']);
    await h.button(page, '字幕质量检查').click();
    await panel(page).getByRole('button', { name: '全部替换同写法（2 处）', exact: true }).first().click();
    await expect(text(page)).toHaveValue('令牌=EXAMPLE');
    await expect(panel(page).locator('.qc-status')).not.toContainText('正在检查');
    await expect(panel(page)).not.toContainText('正在重新检查');
    assert.deepEqual(await chosen(page), ['new-qc-1']); // Hidden non-active targets leave selection.
    assert(f.conversions.some(doc => doc.cues[0].text === '令牌=QC_SYNTHETIC_MARKER'));
    const verifyDiagnostics = async directions => {
      const result = await page.evaluate(async () => {
        const report = await (await import('/src/diagnostics/export.ts')).diagnosticReport();
        const stored = await new Promise((resolve, reject) => {
          const open = indexedDB.open('cuerelay-diagnostics-v1'); open.onerror = () => reject(open.error);
          open.onsuccess = () => { const db = open.result, get = db.transaction('events').objectStore('events').getAll();
            get.onsuccess = () => { resolve(get.result); db.close(); }; get.onerror = () => { reject(get.error); db.close(); }; };
        });
        return { report, stored };
      });
      assert.equal(result.report.metadata.coverage.accountIsolated, true);
      assert(!JSON.stringify(result).includes('QC_SYNTHETIC_MARKER'));
      const events = result.report.events.filter(event => event.data.batch?.kind === 'qc_fix');
      assert.deepEqual(events.map(event => event.data.batch.direction), directions);
      const persisted = result.stored.map(row => row.event).filter(event => event.data.batch?.kind === 'qc_fix').sort((a, b) => a.sequence - b.sequence);
      assert.deepEqual(persisted.map(event => event.data.batch.direction), directions);
      assert.equal(new Set(events.map(event => event.data.operationId)).size, 1);
      for (const event of events) assert.deepEqual(event.data.batch, { kind: 'qc_fix', affectedCueCount: 2, samples: [], direction: event.data.batch.direction, sampledCueCount: 0, omittedCueCount: 2 });
    };
    await verifyDiagnostics(['apply']);
    await h.history(page); await expect(text(page)).toHaveValue('token=EXAMPLE');
    await expect(panel(page).locator('.qc-status')).toContainText('待重新检查');
    await expect(panel(page)).not.toContainText('正在重新检查');
    assert.deepEqual(await chosen(page), ['new-qc-0', 'new-qc-1']); await verifyDiagnostics(['apply', 'undo']);
    await h.history(page, true); await expect(text(page)).toHaveValue('令牌=EXAMPLE');
    assert.deepEqual(await chosen(page), ['new-qc-1']); await verifyDiagnostics(['apply', 'undo', 'redo']);
    const downloading = page.waitForEvent('download');
    await page.evaluate(async () => (await import('/src/diagnostics/export.ts')).downloadDiagnostics());
    assert(!readFileSync(await (await downloading).path(), 'utf8').includes('QC_SYNTHETIC_MARKER'));
    assert.equal(f.saves.length, 0);
    await finish(f, 'QC credential label replacement: real text, filtered multi-selection, apply/undo/redo diagnostic export and IndexedDB');
  }
  {
    const f = await fixture([' 甲'], ['edge-space', 'terminology']), { page, context } = f;
    await context.route('**/glossary/qc-snapshot', route => route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'synthetic' } } }));
    await load(f); await h.button(page, '字幕质量检查').click();
    await expect(panel(page)).toContainText('术语表读取未完成');
    await expect(panel(page).getByRole('button', { name: '修复此处', exact: true })).toHaveCount(0);
    await expect(batch(panel(page))).toHaveCount(0); await expect(text(page)).toHaveValue(' 甲');
    await context.route('**/glossary/qc-snapshot', route => route.fulfill({ json: f.terms }));
    await h.button(panel(page), '重新检查').click(); await expect(batch(panel(page))).toBeEnabled();
    const gate = Promise.withResolvers(); let release;
    await context.route('**/api/ass/inspect', route => {
      const result = codec('inspect', route.request().postDataJSON());
      release = () => route.fulfill({ json: result.body }); gate.resolve();
    });
    await panel(page).getByRole('button', { name: '修复此处', exact: true }).click(); await gate.promise;
    await expect(text(page)).toHaveValue('甲');
    await expect(panel(page).locator('.qc-status')).toContainText('正在检查');
    await release(); await expect(panel(page).locator('.qc-status')).not.toContainText('正在检查');
    await expect(panel(page)).toContainText('未发现当前规则可识别的问题');
    await expect(panel(page)).not.toContainText('正在重新检查');
    await h.history(page); await expect(panel(page).locator('.qc-status')).toContainText('待重新检查');
    await expect(panel(page)).not.toContainText('正在重新检查');
    await finish(f, 'unavailable glossary blocks fixes, retry restores actions, recheck and undo use actual report state');
  }
  for (const format of ['ass', 'srt']) {
    const f = await fixture(['\\NHi\\N\\NThere\\N'], ['redundant-break']), { page } = f;
    await load(f); let downloads = 0; page.on('download', () => downloads++);
    await page.getByRole('combobox', { name: '导出', exact: true }).selectOption(format);
    await expect(panel(page).getByText('导出前检查', { exact: true })).toBeVisible();
    await applyBatch(page, true);
    await expect(panel(page).getByText('导出前检查', { exact: true })).toBeVisible();
    const proceed = h.button(panel(page), format === 'srt' ? '继续导出 SRT' : '继续导出 ASS');
    await expect(proceed).toBeEnabled(); assert.equal(downloads, 0); assert.equal(f.saves.length, 0);
    const downloading = page.waitForEvent('download'); await proceed.click(); const download = await downloading;
    assert(download.suggestedFilename().endsWith('.' + format));
    const output = readFileSync(await download.path(), 'utf8'); assert(output.includes(format === 'ass' ? 'Hi\\NThere' : 'Hi\nThere'));
    await finish(f, `${format.toUpperCase()} repair keeps export phase and format, requires manual continue`);
  }
  for (const mode of ['permission', 'rules', 'terms', 'navigate', 'reenter', 'account']) {
    const f = await fixture([' 甲 ', 'bad'], allKinds, [{ translation: 'good', non_recommended: ['bad'] }]), { page, state, context } = f;
    await load(f); await inspect(page);
    const gate = Promise.withResolvers(); let release;
    await context.route('**/api/ass/export', async route => {
      const candidate = route.request().postDataJSON();
      if (candidate.document.cues[0].text !== '甲' || release) return route.fallback();
      const result = codec('export', candidate);
      release = () => route.fulfill({ contentType: 'text/plain', body: result.body.text }).catch(() => {});
      gate.resolve();
    });
    await batch(panel(page)).click(); await h.button(dialog(page), '应用修复').click();
    await gate.promise;
    if (mode === 'permission') state.project.effective_permissions = { edit_subtitles: false };
    if (mode === 'rules') { state.project.qc_rules = structuredClone(state.project.qc_rules); state.project.qc_rules.version++; state.project.qc_rules.rules.enabled['edge-space'] = false; }
    if (mode === 'terms') f.terms = { ...f.terms, association_version: 2, entries: [] };
    if (mode === 'terms') {
      await context.route('**/glossary/qc-snapshot', route => route.fulfill({ json: f.terms }));
    }
    if (mode === 'account') { state.anonymous = true; await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await expect(page.getByRole('status').filter({ hasText: /会话已失效/ }).first()).toBeVisible(); }
    else if (mode === 'navigate' || mode === 'reenter') {
      await page.evaluate(() => { history.pushState(null, '', '/workspace/local'); window.dispatchEvent(new PopStateEvent('popstate')); });
      if (mode === 'reenter') {
        await expect(page.locator('main.editor-workbench').filter({ visible: true })).toHaveCount(1);
        await page.evaluate(() => { history.pushState(null, '', '/organizations/1/projects/7/workspace'); window.dispatchEvent(new PopStateEvent('popstate')); });
        await expect(h.rows(page)).toHaveCount(2);
      }
    }
    else await refresh(page);
    if (mode === 'rules' || mode === 'terms') await expect(panel(page).locator('.qc-status')).toContainText('待重新检查');
    if (mode === 'permission') await expect(text(page)).toBeDisabled();
    await release();
    if (mode !== 'navigate') await expect(text(page)).toHaveValue(' 甲 ');
    assert.equal(f.saves.length, 0);
    await finish(f, `late validation rejects ${mode}`);
  }
  {
    const f = await fixture([' 甲 '], ['edge-space']), { page, context } = f;
    await load(f); await inspect(page);
    await context.route('**/api/ass/export', route => route.request().postDataJSON().document.cues[0].text === '甲'
      ? route.fulfill({ status: 422, json: { detail: '候选文档超过大小限制。' } }) : route.fallback());
    await batch(panel(page)).click(); await h.button(dialog(page), '应用修复').click();
    await expect(dialog(page).getByRole('alert')).toContainText('候选文档超过大小限制');
    await expect(text(page)).toHaveValue(' 甲 '); await h.button(dialog(page), '取消').click();
    await text(page).fill(' 新稿 ');
    await expect(panel(page).locator('.qc-status')).toContainText('待重新检查');
    await expect(panel(page)).not.toContainText('候选文档超过大小限制');
    await h.button(panel(page), '重新检查').click(); await expect(batch(panel(page))).toBeEnabled();
    await expect(panel(page)).not.toContainText('候选文档超过大小限制');
    assert.equal(f.saves.length, 0);
    await finish(f, 'format rejection preserves document and draft, no history edit');
  }
  for (const mode of ['unverified', 'readonly', 'txt', 'disabled']) {
    const f = await fixture([' 甲 ', ''], mode === 'disabled' ? [] : ['edge-space']), { page, state } = f;
    if (mode === 'readonly') state.project.status = 'archived';
    await load(f, mode !== 'unverified');
    if (mode === 'txt') { await h.rowButton(page, 'new-qc-1').click(); await h.button(page, '填轴模式').click(); await expect(page.getByLabel('选择填轴 TXT', { exact: true })).toBeVisible(); }
    if (mode === 'txt') { await expect(h.button(page, '字幕质量检查')).toBeDisabled(); await finish(f, 'TXT filling write gate'); continue; }
    await h.button(page, '字幕质量检查').click();
    await expect(panel(page).locator('.qc-status')).not.toContainText('正在检查');
    if (mode === 'disabled') await expect(batch(panel(page))).toHaveCount(0);
    else await expect(batch(panel(page))).toBeDisabled();
    assert.equal(f.saves.length, 0); await finish(f, `${mode} write gate`);
  }
  {
    const f = await fixture([' 甲  乙\t ', '\u3000甲', '\\N甲', '甲\u200b', '你好,世界，再见！']), { page, state } = f;
    state.preferences[1] = 'en'; await page.setViewportSize({ width: 390, height: 740 }); await load(f);
    await h.button(page, 'Subtitle quality check').click();
    const enPanel = page.getByRole('complementary', { name: 'Subtitle quality check', exact: true });
    await enPanel.getByRole('button', { name: /Fix text in bulk/ }).click();
    const enDialog = page.getByRole('dialog', { name: 'Fix QC text in bulk', exact: true });
    await expect(h.button(enDialog, 'Apply fixes')).toBeInViewport();
    await expect(enDialog.getByRole('status')).toBeInViewport();
    assert((await enDialog.locator('.permission-option').first().boundingBox()).height < 44);
    const box = await enDialog.boundingBox(); assert(box.x >= 0 && box.x + box.width <= 391);
    await page.screenshot({ path: join(h.artifacts, 'qc-fixes-en-narrow.png') });
    await h.button(enDialog, 'Cancel').focus(); await page.keyboard.press('Escape'); await expect(enDialog).toHaveCount(0); await expect(enPanel).toBeVisible();
    await finish(f, 'English 390px dialog and keyboard cancellation');
  }
} finally {
  writeFileSync(join(h.artifacts, 'qc-fixes-results.json'), JSON.stringify({ checks }, null, 2));
  await h.browser.close(); console.log('ARTIFACTS=' + h.artifacts);
}
