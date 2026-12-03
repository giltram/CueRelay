// Real App/ASS codec/IndexedDB with isolated HTTP fixtures; no development DB writes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect } from 'playwright/test';
import { installI18nFixtures } from './i18n-fixtures.mjs';
import { uiDocument } from './ass-codec.mjs';
import { checkLayout } from './layout-checks.mjs';

const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-txt-speaker-rules-'));
const videoFile = join(artifacts, 'video.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=160x90:r=10:d=8',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', videoFile]);
const origin = process.env.TXT_FILLING_URL || 'http://127.0.0.1:5297';
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true });
const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 960 } });
context.setDefaultTimeout(10000);
const { state, errors } = await installI18nFixtures(context, readFileSync(videoFile));
state.template.name = 'BBH';
await context.route('**/api/organizations/1/member-permissions', route => route.fulfill({ json: { revision: 1, permissions: JSON.parse(readFileSync(new URL('../../shared/member-permissions.json', import.meta.url), 'utf8')) } }));
let heldExport = null;
await context.route('**/api/ass/export', async route => {
  if (heldExport) { const gate = heldExport; heldExport = null; gate.started.resolve(); await gate.release.promise; }
  await route.fallback();
});
const document = uiDocument(['Default', 'BBH', 'Skeppy']);
document.cues = Array.from({ length: 8 }, (_, index) => ({ id: `new-speaker-${index}`, start_ms: index * 800, end_ms: index * 800 + 500,
  text: '', style_id: document.styles[2].id }));
state.project.document = document;
const button = (page, name) => page.getByRole('button', { name, exact: true });
const mappings = page => page.getByRole('region', { name: 'TXT 角色样式映射', exact: true });
const sourceArea = page => page.getByLabel('TXT 工作稿', { exact: true });
const cue = (page, index) => page.locator(`tr[data-cue-id="new-speaker-${index}"]`);
const select = async (page, text) => {
  await sourceArea(page).evaluate((root, text) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
    let node; while ((node = walker.nextNode())) nodes.push(node);
    const from = nodes.map(node => node.textContent).join('').indexOf(text);
    if (from < 0) throw new Error('Selection text is missing');
    const locate = (offset, start) => { for (const node of nodes) { if (offset < node.length || !start && offset === node.length) return [node, offset]; offset -= node.length; } };
    const [a, ao] = locate(from, true), [b, bo] = locate(from + text.length, false);
    const range = document.createRange(); range.setStart(a, ao); range.setEnd(b, bo);
    getSelection().removeAllRanges(); getSelection().addRange(range); root.focus();
  }, text);
};
async function addRule(page, index, aliases, style, project = true) {
  await button(mappings(page), '添加映射规则').click();
  await page.getByLabel(`角色 ${index} 的别名`, { exact: true }).fill(aliases);
  const target = page.getByLabel(`角色 ${index} 的样式`, { exact: true });
  if (project) await target.selectOption({ label: style }); else await target.fill(style);
}
const settings = await context.newPage();
const page = await context.newPage();
try {
  console.log('speaker rules: organization settings');
  await settings.goto(origin + '/organizations/1/settings/organization');
  await expect(button(mappings(settings), '添加映射规则')).toBeEnabled();
  await button(mappings(settings), '添加映射规则').click();
  await button(mappings(settings), '保存映射规则').click();
  await expect(mappings(settings).getByRole('status')).toContainText('已保存');
  assert.deepEqual(state.organizationSpeakerRules.rules, []);
  await expect(mappings(settings).locator('.speaker-rule-row')).toHaveCount(0);
  await addRule(settings, 1, 'b, bbh, badboyhalo', 'BBH', false);
  const organizationStyle = settings.getByLabel('角色 1 的样式', { exact: true });
  const styleWarning = mappings(settings).locator('.speaker-style-warning');
  const blurStyle = async () => {
    await organizationStyle.focus();
    await Promise.all([settings.waitForResponse(response => response.url().endsWith('/style-templates')), organizationStyle.press('Tab')]);
  };
  // Check only completed input; target names remain case-sensitive.
  await organizationStyle.fill('bbh');
  await expect(styleWarning).toHaveCount(0);
  await blurStyle();
  await expect(styleWarning).toContainText('未找到「bbh」');
  await expect(organizationStyle).toHaveAccessibleDescription(/未找到「bbh」/);
  await expect(button(mappings(settings), '保存映射规则')).toBeEnabled();
  await organizationStyle.fill(' BBH ');
  await blurStyle();
  await expect(styleWarning).toHaveCount(0);
  // A newly added/renamed organization template is observed on the next blur.
  state.template.name = 'Renamed';
  await blurStyle();
  await expect(styleWarning).toContainText('未找到「BBH」');
  state.template.name = 'BBH';
  await blurStyle();
  await expect(styleWarning).toHaveCount(0);
  // A failed optional lookup must not claim the style is missing or block saving.
  const templatePath = '**/api/organizations/1/style-templates';
  const unavailableTemplates = route => route.fulfill({ status: 503, json: { error: { message: 'Temporarily unavailable' } } });
  await settings.route(templatePath, unavailableTemplates);
  await organizationStyle.fill('BBH');
  await blurStyle();
  await expect(styleWarning).toHaveCount(0);
  await expect(button(mappings(settings), '保存映射规则')).toBeEnabled();
  await settings.unroute(templatePath, unavailableTemplates);
  await addRule(settings, 2, 's，skeppy', 'Skeppy', false);
  await addRule(settings, 3, '   ', '   ', false);
  await button(mappings(settings), '保存映射规则').click();
  await expect(mappings(settings).getByRole('status')).toContainText('已保存');
  assert.equal(state.organizationSpeakerRules.rules.length, 2);
  assert.equal(state.organizationSpeakerRules.rules[1].style_name, 'Skeppy');
  await expect(styleWarning).toContainText('未找到「Skeppy」');
  await expect(mappings(settings).locator('.speaker-rule-row')).toHaveCount(2);
  assert.deepEqual(state.project.speaker_rules.rules, []);
  for (const width of [1440, 390]) {
    await settings.setViewportSize({ width, height: 960 });
    await checkLayout(settings, { name: `Organization speaker mappings ${width}`, surfaces: ['.speaker-rules-settings'],
      controls: [settings.getByLabel('角色 1 的别名', { exact: true }), settings.getByLabel('角色 1 的样式', { exact: true }), button(mappings(settings), '保存映射规则')] });
    await mappings(settings).screenshot({ path: join(artifacts, `organization-settings-${width}.png`) });
  }
  await settings.setViewportSize({ width: 1440, height: 960 });
  state.org = { ...state.org, role: 'member', can_manage: false, effective_permissions: { edit_project: false } };
  await settings.reload();
  await expect(settings.getByLabel('角色 1 的别名', { exact: true })).toBeDisabled();
  await expect(button(mappings(settings), '添加映射规则')).toHaveCount(0);

  console.log('speaker rules: project settings');
  await settings.goto(origin + '/organizations/1/projects/7/settings');
  await expect(button(mappings(settings), '添加映射规则')).toBeEnabled();
  await expect(mappings(settings).locator('.speaker-style-warning')).toHaveCount(0);
  await addRule(settings, 1, 'b, bbh, badboyhalo', 'BBH');
  await addRule(settings, 2, 's, skeppy', 'Skeppy');
  await button(mappings(settings), '添加映射规则').click();
  await button(mappings(settings), '保存映射规则').click();
  await expect(mappings(settings).getByRole('status')).toContainText('已保存');
  assert.equal(state.project.speaker_rules.rules.length, 2);
  await expect(mappings(settings).locator('.speaker-rule-row')).toHaveCount(2);
  assert.equal(state.project.revision, 1);
  // Incomplete rows must reach server validation and remain editable on failure.
  const rejectedWrites = [];
  const rulesPath = '**/api/organizations/1/projects/7/speaker-rules';
  const rejectIncomplete = async route => {
    rejectedWrites.push(route.request().postDataJSON());
    await route.fulfill({ status: 400, json: { error: { code: 'invalid_request', reason: 'speakerRules.invalid',
      message: '规则须包含不重复的角色别名和有效样式名称。', params: {} } } });
  };
  await settings.route(rulesPath, rejectIncomplete);
  for (const [aliases, style] of [['guest', ''], ['', 'BBH']]) {
    await button(mappings(settings), '添加映射规则').click();
    await settings.getByLabel('角色 3 的别名', { exact: true }).fill(aliases);
    if (style) await settings.getByLabel('角色 3 的样式', { exact: true }).selectOption({ label: style });
    await button(mappings(settings), '保存映射规则').click();
    await expect(mappings(settings).getByRole('alert')).toContainText('规则须包含');
    assert.deepEqual(rejectedWrites.at(-1).rules.at(-1), { aliases: aliases ? [aliases] : [], style_name: style });
    await expect(settings.getByLabel('角色 3 的别名', { exact: true })).toHaveValue(aliases);
    await expect(settings.getByLabel('角色 3 的样式', { exact: true })).toHaveValue(style);
    await settings.getByRole('button', { name: '删除角色 3', exact: true }).click();
  }
  await settings.unroute(rulesPath, rejectIncomplete);
  const rules = structuredClone(state.project.speaker_rules.rules);
  await settings.getByLabel('角色 1 的别名', { exact: true }).fill('b, edited');
  state.project.speaker_rules = { version: 3, rules };
  await button(mappings(settings), '保存映射规则').click();
  await expect(mappings(settings).getByRole('alert')).toContainText('映射规则已变化');
  await expect(settings.getByLabel('角色 1 的别名', { exact: true })).toHaveValue('b, edited');
  await button(mappings(settings), '重新加载规则（放弃当前规则输入）').click();
  await expect(settings.getByLabel('角色 1 的别名', { exact: true })).toHaveValue('b, bbh, badboyhalo');
  for (const width of [1440, 390]) {
    await settings.setViewportSize({ width, height: 960 });
    await checkLayout(settings, { name: `Speaker mappings ${width}`, surfaces: ['.speaker-rules-settings'],
      controls: [settings.getByLabel('角色 1 的别名', { exact: true }), settings.getByLabel('角色 1 的样式', { exact: true }), button(mappings(settings), '保存映射规则')] });
    await mappings(settings).screenshot({ path: join(artifacts, `settings-${width}.png`) });
  }
  await settings.setViewportSize({ width: 1440, height: 960 });

  console.log('speaker rules: filling');
  await page.goto(origin + '/organizations/1/projects/7/workspace');
  await expect(cue(page, 0)).toBeVisible();
  await page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await cue(page, 0).locator('.row-number').click();
  await expect(button(page, '填轴模式')).toBeEnabled();
  await button(page, '填轴模式').click();
  const source = ' B ：第一句。第二句。\r\nSkeppy: 第三句\n（译者注：可见）\na: 来宾\nb: 第四句\nBBH：第五句\ns: 第六句';
  await page.getByLabel('选择填轴 TXT', { exact: true }).setInputFiles({ name: 'speakers.txt', mimeType: 'text/plain', buffer: Buffer.from(source) });
  await expect(sourceArea(page)).toHaveText(source);
  const fill = async (text, index, body, style) => {
    await select(page, text); await page.keyboard.press('g');
    await expect(cue(page, index).locator('.cue-text')).toHaveText(body);
    await expect(cue(page, index).locator('.style-cell')).toHaveText(style);
  };
  await fill(' B ：第一句。', 0, '第一句。', 'BBH');
  await fill('第二句。', 1, '第二句。', 'BBH');
  await page.locator('main.editor-workbench').focus(); await page.keyboard.press('Control+z');
  await expect(cue(page, 1).locator('.cue-text')).toHaveText('（empty）');
  await expect(cue(page, 1).locator('.style-cell')).toHaveText('Skeppy');
  await page.keyboard.press('Control+Shift+z');
  await expect(cue(page, 1).locator('.style-cell')).toHaveText('BBH');
  await select(page, 'Skeppy: 第三句\n（译者注：可见）'); await page.keyboard.press('g');
  await expect(page.getByRole('alert')).toContainText('不同角色');
  await expect(cue(page, 2).locator('.cue-text')).toHaveText('（empty）');
  await fill('Skeppy: 第三句', 2, '第三句', 'Skeppy');
  await fill('（译者注：可见）', 3, '（译者注：可见）', 'Default');
  await select(page, 'a: 来宾'); await page.keyboard.press('g');
  await expect(page.getByRole('alert')).toContainText('未配置角色前缀「a」');
  await addRule(settings, 3, 'a', 'BBH');
  await button(mappings(settings), '保存映射规则').click();
  await expect(mappings(settings).getByRole('status')).toContainText('已保存');
  const observed = page.waitForResponse(response => response.url().endsWith('/projects/7') && response.status() === 200);
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await observed;
  await fill('a: 来宾', 4, '来宾', 'BBH');
  await fill('b: 第四句\nBBH：第五句', 5, '第四句\\N第五句', 'BBH');
  await expect(sourceArea(page)).toHaveText(source);
  // Updating rules while validation is pending must not accept the old candidate.
  const gate = { started: Promise.withResolvers(), release: Promise.withResolvers() };
  heldExport = gate;
  await select(page, 's: 第六句'); await page.keyboard.press('g'); await gate.started.promise;
  await settings.getByLabel('角色 2 的样式', { exact: true }).selectOption({ label: 'BBH' });
  await button(mappings(settings), '保存映射规则').click();
  await expect(mappings(settings).getByRole('status')).toContainText('已保存');
  const changed = page.waitForResponse(response => response.url().endsWith('/projects/7') && response.status() === 200);
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await changed;
  gate.release.resolve();
  await expect(page.getByRole('alert')).toContainText('本次填入未应用');
  await expect(cue(page, 6).locator('.cue-text')).toHaveText('（empty）');
  await fill('s: 第六句', 6, '第六句', 'BBH');
  await expect(cue(page, 2).locator('.style-cell')).toHaveText('Skeppy');
  // Persist the personal source proof, then reload and recover the transformed text.
  await expect.poll(() => page.evaluate(() => new Promise(resolve => {
    const open = indexedDB.open('cuerelay-workspace-drafts', 1);
    open.onsuccess = () => { const db = open.result, read = db.transaction('drafts').objectStore('drafts').getAll();
      read.onsuccess = () => { resolve(read.result.some(row => row.txtFilling?.targetIndex === 7)); db.close(); }; };
  }))).toBe(true);
  await page.reload();
  await button(page, '恢复草稿').click();
  await expect(cue(page, 5).locator('.cue-text')).toHaveText('第四句\\N第五句');
  await expect(cue(page, 0).locator('.style-cell')).toHaveText('BBH');
  await page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await cue(page, 0).locator('.row-number').click();
  await expect(button(page, '填轴模式')).toBeEnabled(); await button(page, '填轴模式').click();
  await expect(sourceArea(page)).toHaveText(source);
  await expect(page.locator('.txt-filled')).toHaveCount(7);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ artifacts, checks: ['organization and project scope', 'member organization read-only and project edit', 'independent version/conflict input preservation', 'desktop/mobile layout', 'prefix normalization and removal', 'split-line role retention', 'atomic style/text undo redo', 'cross-role rejection', 'visible notes use Default', 'unknown prefix configuration and live adoption', 'same speaker cross-line fill', 'config change rejects pending fill without changing existing assignments', 'source/assignment IndexedDB recovery'] }));
} catch (error) { console.error(error); await settings.screenshot({ path: join(artifacts, 'failure-settings.png'), fullPage: true }).catch(() => {}); await page.screenshot({ path: join(artifacts, 'failure-workspace.png'), fullPage: true }).catch(() => {}); throw error; }
finally { await context.close(); await browser.close(); }
