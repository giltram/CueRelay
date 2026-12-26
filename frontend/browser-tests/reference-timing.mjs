// Real App, media, IndexedDB and ASS codec; controlled reference/permission races, no business DB.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { createTxtFillingHarness } from './txt-filling-fixture.mjs';
const h = await createTxtFillingHarness();
const { browser, fixture, origin, videoFile, button, rows } = h;
const reference = { version: 1, cues: [{ start_ms: 2001, end_ms: 3005, text: 'reference only' }] };
const open = async page => {
  await button(page, '时间调整').click();
  await page.getByRole('tab', { name: '参考字幕转空轴', exact: true }).click();
  return page.getByRole('dialog', { name: '时间调整', exact: true });
};
async function load(f) {
  await f.page.goto(origin + '/organizations/1/projects/7/workspace');
  await f.page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await expect(button(f.page, '时间调整')).toBeEnabled();
}
async function refresh(page) {
  const read = page.waitForResponse(r => new URL(r.url()).pathname === '/api/organizations/1/projects/7' && r.request().method() === 'GET');
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await read;
}
try {
  for (const mode of ['replace', 'clear', 'permission', 'cancel', 'navigate']) {
    const f = await fixture(), { page, state, context } = f;
    state.project.reference = structuredClone(reference);
    await load(f);
    const dialog = await open(page);
    await expect(dialog.getByRole('tab')).toHaveCount(3);
    let release;
    const captured = Promise.withResolvers();
    await context.route('**/api/ass/export', async route => {
      if (route.request().postDataJSON().document.cues.length !== 5) return route.fallback();
      release = () => route.fulfill({ contentType: 'text/plain', body: 'validated' });
      captured.resolve();
    });
    await button(dialog, '生成空轴').click(); await captured.promise;
    if (mode === 'cancel') await button(dialog, '取消').click();
    else if (mode === 'navigate') {
      await page.evaluate(() => { history.pushState(null, '', '/workspace/local'); window.dispatchEvent(new PopStateEvent('popstate')); });
      await expect(page.getByRole('tab', { name: '参考字幕转空轴', exact: true })).toHaveCount(0);
    } else {
      if (mode === 'replace') state.project.reference = { version: 2, cues: [{ start_ms: 7000, end_ms: 8000, text: 'replacement' }] };
      if (mode === 'clear') state.project.reference = { version: 2, cues: null };
      if (mode === 'permission') state.project.effective_permissions = { edit_subtitles: false };
      await refresh(page);
      if (mode === 'replace') await expect(dialog.getByRole('alert')).toContainText('已变化');
      if (mode === 'clear') await expect(page.getByRole('tab', { name: '参考字幕转空轴', exact: true })).toHaveCount(0);
      if (mode === 'permission') await expect(dialog).toHaveCount(0);
    }
    await release();
    if (mode === 'replace') { await expect(button(dialog, '生成空轴')).toBeDisabled(); await button(dialog, '取消').click(); }
    if (mode === 'clear') await button(dialog, '取消').click();
    await expect(rows(page)).toHaveCount(4);
    assert.equal(f.saves.length, 0); assert.deepEqual(f.errors, []);
    await context.close(); console.log(`PASS pending validation rejects ${mode}`);
  }
  {
    const f = await fixture(), { page, state, context } = f;
    state.project.reference = structuredClone(reference);
    // Empty project is a valid target; reference timing does not need an existing row.
    state.project.document.cues = [];
    await load(f);
    const dialog = await open(page);
    await button(dialog, '生成空轴').click(); await expect(dialog).toHaveCount(0);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole('textbox', { name: '入点', exact: true })).toHaveValue('0:00:02.00');
    assert.equal(f.saves.length, 0);
    await button(page, '填轴模式').click();
    await expect(button(page, '时间调整')).toBeDisabled();
    assert.deepEqual(f.errors, []); await context.close(); console.log('PASS empty project and TXT filling protection');
  }
  {
    const f = await fixture(), { page, state, context } = f;
    state.project.reference = structuredClone(reference);
    await load(f);
    const dialog = await open(page);
    await context.route('**/api/ass/export', route => route.request().postDataJSON().document.cues.length === 5
      ? route.fulfill({ status: 422, json: { detail: '候选文档超过大小限制。' } }) : route.fallback());
    await button(dialog, '生成空轴').click();
    await expect(dialog.getByRole('alert')).toHaveText('候选文档超过大小限制。');
    await button(dialog, '取消').click(); await expect(rows(page)).toHaveCount(4);
    assert.equal(f.saves.length, 0); assert.deepEqual(f.errors, []); await context.close();
    console.log('PASS full-document validation failure preserves editing state');
  }
  {
    const f = await fixture(), { page, state, context } = f;
    state.project.reference = { version: 1, cues: [{ start_ms: 9000, end_ms: 10000, text: '' }] };
    state.project.document.cues = [];
    await load(f); const dialog = await open(page);
    await button(dialog, '生成空轴').click(); await expect(dialog).toHaveCount(0);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole('textbox', { name: '入点', exact: true })).toHaveValue('0:00:09.00');
    await expect(page.getByRole('alert')).toContainText('定位点超过视频时长');
    assert.equal(f.saves.length, 0); assert.deepEqual(f.errors, []); await context.close();
    console.log('PASS beyond-video reference keeps timing and completes the edit with ordinary seek feedback');
  }
  {
    const f = await fixture(), { page, state, context } = f;
    state.project.reference = structuredClone(reference);
    const point = state.project.document.cues[0];
    state.project.document.cues = Array.from({ length: 5000 }, (_, i) => ({ ...point, id: `new-limit-${i}`, start_ms: 0, end_ms: 0 }));
    await load(f); const dialog = await open(page);
    await expect(button(dialog, '生成空轴')).toBeDisabled();
    await expect(dialog.getByRole('alert')).toHaveText('生成后将超过 5000 行上限，整批无法应用。');
    await button(dialog, '取消').click();
    assert.equal(f.saves.length, 0); assert.deepEqual(f.errors, []); await context.close();
    console.log('PASS row limit blocks the whole batch in the dialog');
  }
  {
    const f = await fixture(), { page, state, context } = f;
    state.project.reference = structuredClone(reference);
    await load(f);
    // Shared start boundary: active and selected partner both retain unapplied time.
    await h.rowButton(page, 'new-early').click();
    await h.rowButton(page, 'new-tied').click({ modifiers: ['Shift'] });
    await page.waitForFunction(() => document.querySelector('.audio-timeline')?.dataset.state === 'ready');
    const slider = page.locator('.audio-boundary.start'), stage = page.locator('.audio-stage');
    const handle = await slider.boundingBox(), box = await stage.boundingBox();
    const [a, b] = await page.locator('.audio-timeline').evaluate(node => [Number(node.dataset.start), Number(node.dataset.end)]);
    const modifier = await page.evaluate(() => /Mac/i.test(navigator.platform) ? 'Meta' : 'Control');
    await page.keyboard.down(modifier);
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + (1.5 - a) / (b - a) * box.width, handle.y + handle.height / 2, { steps: 8 });
    await page.mouse.up(); await page.keyboard.up(modifier);
    const start = page.getByRole('textbox', { name: '入点', exact: true });
    await expect(start).toHaveValue('0:00:01.50');
    const dialog = await open(page); await expect(button(dialog, '生成空轴')).toBeDisabled();
    await expect(dialog.getByRole('alert')).toContainText('请先应用时间草稿');
    await button(dialog, '取消').click(); await expect(start).toHaveValue('0:00:01.50');
    const partner = page.locator('[data-cue-id="new-early"].audio-cue-interval');
    const left = await partner.evaluate(node => parseFloat(node.style.left));
    assert(Math.abs(left - (1.5 - a) / (b - a) * 100) < .01);
    assert.equal(f.saves.length, 0); assert.deepEqual(f.errors, []); await context.close();
    console.log('PASS linked unapplied timing is preserved and blocks generation');
  }
  {
    const f = await fixture(), { page, state, context } = f;
    state.project.reference = structuredClone(reference);
    await load(f); let dialog = await open(page);
    await page.setViewportSize({ width: 650, height: 520 });
    await expect(button(dialog, '生成空轴')).toBeInViewport();
    await page.screenshot({ path: join(h.artifacts, 'reference-timing-zh.png') });
    state.preferences[1] = 'en'; await refresh(page);
    await expect(page.getByRole('tab', { name: 'Reference to empty subtitles', exact: true })).toBeVisible();
    dialog = page.getByRole('dialog', { name: 'Time adjustment', exact: true });
    await expect(button(dialog, 'Generate empty subtitles')).toBeInViewport();
    await page.screenshot({ path: join(h.artifacts, 'reference-timing-en.png') });
    await button(dialog, 'Cancel').click();
    assert.deepEqual(f.errors, []); await context.close(); console.log('PASS Chinese and English short dialog layouts');
  }
  {
    const f = await fixture(), { page, state, context } = f;
    state.project.reference = structuredClone(reference);
    await page.goto(origin + '/organizations/1/projects/7/workspace');
    await expect(button(page, '时间调整')).toBeDisabled();
    await page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
    await expect(button(page, '时间调整')).toBeEnabled();
    state.project.status = 'archived'; await refresh(page);
    await expect(button(page, '时间调整')).toBeDisabled();
    await expect(page.locator('[data-reference-subtitles]')).toBeVisible();
    assert.equal(f.saves.length, 0); assert.deepEqual(f.errors, []); await context.close();
    console.log('PASS unverified media and archived project remain read-only for timing generation');
  }
  {
    const f = await fixture(), { page, context } = f;
    await load(f); await button(page, '时间调整').click();
    await expect(page.getByRole('tab')).toHaveCount(2); await page.keyboard.press('Escape');
    await page.goto(origin + '/workspace/local');
    await button(page, '时间调整').click(); await expect(page.getByRole('tab')).toHaveCount(2);
    assert.deepEqual(f.errors, []); await context.close(); console.log('PASS local and absent-reference projects have only original tabs');
  }
} finally { await browser.close(); }
