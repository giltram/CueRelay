// Real Chrome, Python ASS codec, synthetic video and isolated HTTP; no business data.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { expect } from 'playwright/test';
import { codec, uiDocument } from './ass-codec.mjs';
import { sameTab } from './link-navigation.mjs';
import { installI18nFixtures } from './i18n-fixtures.mjs';
const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-cue-filters-'));
const videoFile = join(artifacts, 'video.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=160x90:r=10:d=8', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', videoFile]);
const bytes = readFileSync(videoFile), origin = process.env.CUE_FILTERS_URL || 'http://127.0.0.1:5308';
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true });
let activePage;
const checks = [], fixture = uiDocument(['Default', 'Other', 'ThisStyleNameIsIntentionallyVeryLongToCheckWrappingWithoutHorizontalScrolling']);
fixture.cues = Array.from({ length: 480 }, (_, i) => ({ id: `new-${i}`, start_ms: i * 10, end_ms: i * 10 + 10, style_id: fixture.styles[i % 2].id, text: `${i % 2 ? 'OTHER' : 'KEEP'} ${i}` })).reverse();
const button = (p, name) => p.getByRole('button', { name, exact: true });
const rows = p => p.locator('tr[data-cue-id]');
const select = (p, n, options) => button(p, `选择第 ${n} 行`).click(options);
const textFilter = p => p.locator('.cue-text-heading .cue-filter-trigger');
const styleFilter = p => p.locator('.cue-heading-cell:has(.cue-column-resize[aria-label="调整样式列宽度"]) .cue-filter-trigger');
const popup = p => p.locator('.cue-filter-panel:popover-open');
const count = p => p.locator('.cue-filter-count');
async function contains(p, value) { await textFilter(p).click(); await popup(p).getByLabel('包含文字', { exact: true }).fill(value); await p.keyboard.press('Escape'); }
async function create(locale = 'zh-CN', width = 1440) {
  const context = await browser.newContext({ locale, viewport: { width, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const { state, errors } = await installI18nFixtures(context, bytes);
  state.preferences[1] = locale === 'en-US' ? 'en' : 'zh-CN'; state.project.document = structuredClone(fixture);
  const saves = [], exports = [];
  await context.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path.endsWith('/document') && request.method() === 'PUT') {
      const { document, revision } = request.postDataJSON(); assert.equal(revision, state.project.revision); assert.equal(codec('export', { document }).status, 200);
      saves.push(document); state.project = { ...state.project, document, revision: revision + 1 }; return route.fulfill({ json: { project: state.project } });
    }
    if (path === '/api/ass/export') exports.push(request.postDataJSON().document);
    return route.fallback();
  });
  const page = await context.newPage(); activePage = page; page.setDefaultTimeout(15000); page.on('dialog', d => d.accept());
  await page.goto(origin + '/organizations/1/projects/7/workspace'); await expect(rows(page).first()).toBeVisible();
  return { context, page, state, errors, saves, exports };
}
try {
  const f = await create(), { page: p } = f, main = p.locator('main.editor-workbench');
  const text = p.getByLabel('字幕中文文本', { exact: true }), start = p.getByRole('textbox', { name: '入点', exact: true });
  await p.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile); await expect(button(p, '时间调整')).toBeEnabled();
  const timeBefore = await p.locator('video').evaluate(el => el.currentTime);
  await contains(p, 'keep'); await expect(count(p)).toHaveText('240 / 480 行');
  assert.equal(await p.locator('video').evaluate(el => el.currentTime), timeBefore); assert(await rows(p).count() < 240);
  await expect(rows(p).first().locator('.row-number')).toHaveText('1');
  await styleFilter(p).click();
  const optionList = popup(p).locator('.cue-filter-options');
  const optionLayout = await optionList.evaluate(el => {
    const checkboxStyle = input => {
      const style = getComputedStyle(input), rect = input.getBoundingClientRect();
      return { width: rect.width, height: rect.height, flexBasis: style.flexBasis, margin: style.margin, padding: style.padding, accentColor: style.accentColor };
    };
    const label = document.createElement('label'), settingsCheckbox = document.createElement('input');
    label.className = 'personal-checkbox'; label.style.cssText = 'position:fixed;left:-1000px;top:0';
    settingsCheckbox.type = 'checkbox'; label.append(settingsCheckbox); document.body.append(label);
    const result = {
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      labelDirection: getComputedStyle(el.querySelector('label')).flexDirection,
      checkboxStyle: checkboxStyle(el.querySelector('input[type="checkbox"]')),
      settingsCheckboxStyle: checkboxStyle(settingsCheckbox),
    };
    label.remove(); return result;
  });
  assert(optionLayout.scrollWidth <= optionLayout.clientWidth + 1, 'style options should not scroll horizontally');
  assert.equal(optionLayout.labelDirection, 'row');
  assert.deepEqual(optionLayout.checkboxStyle, optionLayout.settingsCheckboxStyle, 'filter checkboxes should match settings checkboxes');
  await button(popup(p), '取消全选').click(); await expect(count(p)).toHaveText('0 / 480 行');
  await expect(p.locator('.table-scroll .empty')).toBeVisible();
  await popup(p).getByLabel('Default', { exact: true }).check(); await expect(count(p)).toHaveText('240 / 480 行');
  await popup(p).getByLabel('搜索样式名').fill('other'); await expect(popup(p).getByRole('checkbox')).toHaveCount(1); await expect(count(p)).toHaveText('240 / 480 行');
  await button(popup(p), '全选样式').click(); await popup(p).getByLabel('搜索样式名').fill('');
  await expect(popup(p).getByLabel('Default', { exact: true })).toBeChecked(); await expect(popup(p).getByLabel('Other', { exact: true })).toBeChecked();
  await button(popup(p), '清除此列筛选').click(); await p.keyboard.press('Escape'); await expect(popup(p)).toHaveCount(0);
  await expect(textFilter(p)).toHaveAttribute('aria-label', '字幕文本筛选（已生效）');
  checks.push('style OR/column AND, zero selection, option search isolation, active accessibility and no seek');
  await button(p, '选择这 240 行').click(); await button(p, '时间调整').click();
  await expect(p.locator('.cue-style label')).toHaveText('样式（240 行）');
  const shift = p.getByRole('dialog', { name: '时间调整', exact: true }); await expect(shift.getByRole('status')).toHaveText('将平移 240 行');
  await shift.getByLabel('时间偏移（毫秒）').fill('+10'); await button(shift, '应用平移').click(); await button(p, '保存项目').click();
  await expect.poll(() => f.saves.length).toBe(1); const saved = f.saves[0]; assert.equal(saved.cues.length, 480); assert.deepEqual(saved.cues.map(c => c.id), fixture.cues.map(c => c.id));
  for (let i = 0; i < saved.cues.length; i++) assert.equal(saved.cues[i].start_ms, fixture.cues[i].start_ms + (fixture.cues[i].text.startsWith('KEEP') ? 10 : 0));
  checks.push('selects 240 virtual results; bulk time shift and save preserve all 480 events and source order');
  await main.focus(); await p.keyboard.press('Control+z');
  await select(p, 1); await select(p, 9, { modifiers: ['Shift'] }); await expect(p.locator('tr[aria-selected="true"]')).toHaveCount(5);
  await contains(p, 'KEEP 0'); await expect(count(p)).toHaveText('1 / 480 行'); await expect(p.locator('tr[aria-selected="true"]')).toHaveCount(2);
  await button(p, '选择这 1 行').click(); await expect(p.locator('tr[aria-selected="true"]')).toHaveCount(1);
  await contains(p, 'KEEP'); await start.fill('0:'); await text.fill('editing no longer matches');
  await expect(text).toBeFocused(); await expect(start).toHaveValue('0:'); await expect(count(p)).toHaveText('239 / 480 行'); await expect(p.locator('tr[data-filter-retained]')).toHaveCount(1);
  await select(p, 3); await expect(p.locator('tr[data-cue-id="new-0"]')).toHaveCount(0); await expect(text).toHaveValue('KEEP 2');
  checks.push('hidden selection pruned, visible Shift range, editing row retained with focus/draft until leaving');
  await button(p, '查找字幕').click(); const find = p.getByLabel('查找字幕文本', { exact: true });
  await find.fill('OTHER'); await expect(p.locator('.cue-search-status')).toHaveText('无匹配');
  await find.fill('KEEP'); await expect(p.locator('.cue-search-status')).toContainText('239 处'); await button(p, '展开替换').click();
  await p.getByLabel('替换文本', { exact: true }).fill('DONE'); await button(p, '替换筛选结果中的全部匹配').click();
  await expect(p.locator('.cue-replace-feedback')).toContainText('239'); await expect(count(p)).toHaveText('0 / 480 行'); await expect(p.locator('tr[data-filter-retained]')).toHaveCount(1);
  await button(p, '保存项目').click(); await expect.poll(() => f.saves.length).toBe(2);
  assert.equal(f.saves[1].cues.length, 480); assert.equal(f.saves[1].cues.filter(c => c.text.startsWith('OTHER')).length, 240); assert.equal(f.saves[1].cues.filter(c => c.text.startsWith('DONE')).length, 239);
  await p.getByLabel('导出', { exact: true }).selectOption('ass');
  // Export QC warns about the intentionally dense fixture; the explicit continue uses the full snapshot.
  const continueExport = button(p, '继续导出 ASS'); await expect(continueExport).toBeVisible();
  const downloaded = p.waitForEvent('download'); await continueExport.click(); const download = await downloaded;
  const exported = readFileSync(await download.path(), 'utf8'); assert.equal((exported.match(/^Dialogue:/gm) ?? []).length, 480);
  checks.push('scoped find/replace excludes hidden rows and freezes targets; full 480-row save and downloaded ASS');
  await button(p, '清除筛选').first().click(); await expect(count(p)).toHaveCount(0); await expect(text).toHaveValue('DONE 2');
  await textFilter(p).focus(); await p.keyboard.press('Enter'); const input = popup(p).getByLabel('包含文字', { exact: true }); await expect(input).toBeFocused();
  await input.dispatchEvent('compositionstart'); await input.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true, keyCode: 229 }); await expect(popup(p)).toHaveCount(1); await input.dispatchEvent('compositionend');
  await p.keyboard.press('Escape'); await expect(textFilter(p)).toBeFocused(); await textFilter(p).click(); await main.click({ position: { x: 8, y: 8 } }); await expect(popup(p)).toHaveCount(0);
  const handle = p.getByRole('separator', { name: '调整样式列宽度', exact: true }); const width = Number(await handle.getAttribute('aria-valuenow')), box = await handle.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await p.mouse.move(box.x + 48, box.y + box.height / 2); await p.mouse.up(); assert(Number(await handle.getAttribute('aria-valuenow')) > width); await expect(popup(p)).toHaveCount(0);
  checks.push('keyboard/Escape/light dismiss/IME and independent pointer column resizing');
  await select(p, 1); await styleFilter(p).click(); await button(popup(p), '取消全选').click(); await popup(p).getByLabel('Default', { exact: true }).check(); await p.keyboard.press('Escape');
  await main.focus(); await p.keyboard.press('g'); await expect(count(p)).toHaveCount(0); await expect(text).toHaveValue('OTHER 1');
  await expect(p.getByText('已清除筛选，以显示定位目标或继续完整列表填轴。', { exact: true })).toBeVisible();
  await main.focus(); await p.keyboard.press('Control+z'); await expect(text).toHaveValue('editing no longer matches');
  checks.push('G advances through full document, reveals hidden target by clearing filters, undo restores timing/selection');
  await contains(p, 'OTHER'); if (await button(p, '字幕质量检查').getAttribute('aria-expanded') !== 'true') await button(p, '字幕质量检查').click(); await expect(p.locator('.subtitle-qc-panel')).toBeVisible(); await textFilter(p).click(); await expect(popup(p)).toHaveCount(1); await p.screenshot({ path: join(artifacts, 'desktop-qc.png') }); await p.keyboard.press('Escape');
  await button(p, '术语表').click(); await expect(p.locator('.glossary-panel')).toBeVisible(); await textFilter(p).click(); await expect(popup(p)).toHaveCount(1); await p.screenshot({ path: join(artifacts, 'desktop-glossary.png') }); await p.keyboard.press('Escape');
  await sameTab(p.getByRole('link', { name: '项目列表', exact: true })); await expect(main).toBeHidden(); await p.goBack(); await expect(main).toBeVisible(); await expect(count(p)).toHaveText('240 / 480 行');
  await p.reload(); await expect(count(p)).toHaveCount(0); assert.deepEqual(f.errors, []); await f.context.close();
  // Visible-text emptiness and full-list TXT entry use a separate small fixture.
  const small = await create(), sp = small.page;
  small.state.project.document.cues = [...fixture.cues].reverse().slice(0, 5).map((cue, index) => ({ ...cue,
    text: index === 0 || index === 4 ? '' : index === 1 ? '{\\b1}\\N\\h' : cue.text }));
  await sp.reload(); await expect(rows(sp)).toHaveCount(5);
  await sp.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await select(sp, 1); await textFilter(sp).click();
  await popup(sp).getByLabel('正文内容', { exact: true }).selectOption('empty'); await expect(count(sp)).toHaveText('3 / 5 行');
  await popup(sp).getByLabel('包含文字', { exact: true }).fill('KEEP'); await expect(count(sp)).toHaveText('0 / 5 行');
  await popup(sp).getByLabel('包含文字', { exact: true }).fill(''); await sp.keyboard.press('Escape');
  // Clear keeps the active cue, selection and raw draft, without adding undo steps.
  const smallStart = sp.getByRole('textbox', { name: '入点', exact: true }); await smallStart.fill('0:');
  await button(sp, '清除筛选').first().click(); await expect(smallStart).toHaveValue('0:');
  await smallStart.fill('0:00:00.00'); await textFilter(sp).click();
  await popup(sp).getByLabel('正文内容', { exact: true }).selectOption('empty'); await sp.keyboard.press('Escape');
  // A hidden target selected from QC must lift restrictions and remain visible.
  for (const width of [1280, 1152]) {
    await sp.setViewportSize({ width, height: 720 });
    const qc = button(sp, '字幕质量检查'), glossary = button(sp, '术语表');
    await qc.click();
    for (const toggle of [qc, glossary]) await expect(toggle).toBeInViewport({ ratio: 1 });
    await sp.screenshot({ path: join(artifacts, `filtered-qc-${width}.png`) });
    await sp.keyboard.press('Escape');
    await expect(qc).toHaveAttribute('aria-expanded', 'false');
    await glossary.click();
    await expect(glossary).toBeInViewport({ ratio: 1 });
    await glossary.click();
    await expect(count(sp)).toHaveText('3 / 5 行');
  }
  await sp.setViewportSize({ width: 1440, height: 1000 });
  await button(sp, '字幕质量检查').click();
  const hiddenIssue = sp.locator('.qc-issue').filter({ hasText: '第 3 行' }).first();
  await expect(hiddenIssue).toBeVisible(); await hiddenIssue.click();
  await expect(count(sp)).toHaveCount(0); await expect(sp.locator('[data-cue-id="new-2"]')).toBeVisible();
  await contains(sp, 'KEEP'); await button(sp, '选择这 1 行').click();
  await sp.getByLabel('字幕样式', { exact: true }).selectOption(small.state.project.document.styles[1].id);
  await expect(sp.locator('[data-cue-id="new-2"] .style-cell')).toHaveText('Other');
  const rowBox = await sp.locator('[data-cue-id="new-2"] .cue-text').boundingBox(); await sp.mouse.click(rowBox.x + 8, rowBox.y + 8, { button: 'right' });
  await sp.getByRole('menuitem', { name: /^复制字幕行/ }).click();
  const copied = await sp.evaluate(() => navigator.clipboard.readText());
  assert(copied.includes('KEEP 2') && !copied.includes('OTHER 3'));
  await sp.mouse.click(rowBox.x + 8, rowBox.y + 8, { button: 'right' });
  await sp.getByRole('menuitem', { name: /^删除当前字幕行/ }).click();
  await expect(sp.getByLabel('字幕中文文本', { exact: true })).toHaveValue('OTHER 3');
  await expect(count(sp)).toHaveCount(0);
  await sp.locator('main.editor-workbench').focus(); await sp.keyboard.press('Control+z');
  await expect(rows(sp)).toHaveCount(5);
  await select(sp, 1); await textFilter(sp).click(); await popup(sp).getByLabel('正文内容', { exact: true }).selectOption('empty'); await sp.keyboard.press('Escape');
  await sp.locator('main.editor-workbench').focus(); await sp.keyboard.press('Control+z');
  await expect(count(sp)).toHaveCount(0); await expect(sp.getByLabel('字幕中文文本', { exact: true })).toHaveValue('KEEP 2');
  await expect(sp.locator('[data-cue-id="new-2"] .style-cell')).toHaveText('Default');
  await contains(sp, 'KEEP');
  const insertBox = await sp.locator('[data-cue-id="new-2"] .cue-text').boundingBox(); await sp.mouse.click(insertBox.x + 8, insertBox.y + 8, { button: 'right' });
  await sp.getByRole('menuitem', { name: /^在当前行后插入字幕/ }).click();
  await expect(count(sp)).toHaveCount(0); await expect(sp.getByLabel('字幕中文文本', { exact: true })).toHaveValue('');
  await expect(rows(sp)).toHaveCount(6); await sp.locator('main.editor-workbench').focus(); await sp.keyboard.press('Control+z'); await expect(rows(sp)).toHaveCount(5);
  await select(sp, 1); await contains(sp, 'no result');
  await button(sp, '填轴模式').click(); await expect(count(sp)).toHaveCount(0); await expect(rows(sp)).toHaveCount(5);
  await expect(textFilter(sp)).toBeDisabled();
  await sp.getByLabel('选择填轴 TXT', { exact: true }).setInputFiles({ name: 'filter-fixture.txt', mimeType: 'text/plain', buffer: Buffer.from('完整 TXT 目标') });
  await expect(sp.getByLabel('TXT 工作稿', { exact: true })).toHaveText('完整 TXT 目标');
  assert.deepEqual(small.errors, []); await small.context.close();
  checks.push('visible-tag/escape emptiness AND contains, clear preserves draft, hidden QC/undo targets revealed, bulk style/clipboard/delete/insert remain scoped, TXT full target list');
  const english = await create('en-US', 390), ep = english.page; const trigger = textFilter(ep);
  await trigger.scrollIntoViewIfNeeded(); await trigger.click(); await popup(ep).getByLabel('Contains text', { exact: true }).fill('KEEP'); await expect(count(ep)).toHaveText('240 / 480 rows');
  const geometry = await popup(ep).evaluate(el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, width: innerWidth, bottom: r.bottom, height: innerHeight }; }); assert(geometry.left >= 0 && geometry.right <= geometry.width && geometry.bottom <= geometry.height);
  await ep.screenshot({ path: join(artifacts, 'english-narrow.png') }); await ep.keyboard.press('Escape'); await button(ep, 'Clear filters').scrollIntoViewIfNeeded(); await button(ep, 'Clear filters').click();
  assert.equal(await ep.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.deepEqual(english.errors, []); await english.context.close();
  checks.push('QC/glossary coexist, new instance reset, English narrow viewport and reachable horizontally scrolling actions');
  writeFileSync(join(artifacts, 'results.json'), JSON.stringify({ checks }, null, 2)); console.log(JSON.stringify({ artifacts, checks }, null, 2));
} catch (error) {
  if (activePage && !activePage.isClosed()) { await activePage.screenshot({ path: join(artifacts, 'failure.png') }); console.error((await activePage.locator('body').innerText()).slice(-5000)); }
  console.error(artifacts); console.error(error); throw error;
} finally { await browser.close(); }
