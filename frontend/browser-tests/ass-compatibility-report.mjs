// Real Chrome + raw ASS files + Python validators, with isolated account fixtures.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { expect } from 'playwright/test';
import { codec } from './ass-codec.mjs';
import { installI18nFixtures } from './i18n-fixtures.mjs';

const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-ass-report-'));
const source = readFileSync(new URL('../../backend/ass_format/fixtures/basic.ass', import.meta.url), 'utf8');
const broken = source.replace('你好，世界', '{\\move(1,2,3,4)\\k20}你好，世界').replace('保留注释', '{\\clip(1,2,3,4)}保留注释');
const file = (name, value) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(value) });
const report = page => page.getByRole('alert', { name: 'ASS 文件兼容性报告', exact: true });
const origin = process.env.ASS_REPORT_URL || 'http://127.0.0.1:5312';
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true });
const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });
const { state, errors } = await installI18nFixtures(context, Buffer.from('unused media fixture'));
const page = await context.newPage();
page.setDefaultTimeout(15000);
page.on('dialog', dialog => dialog.accept());
const checks = [];
const record = label => { checks.push(label); console.log('PASS', label); };
try {
  // Project creation: rejected file keeps its name, never enables creation, and
  // the source report clears on replacement/removal without losing form inputs.
  await page.goto(origin + '/organizations/1/projects');
  await page.getByRole('button', { name: '新建项目', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '新建项目', exact: true });
  await modal.getByLabel('项目名称', { exact: true }).fill('保留名称');
  await modal.getByLabel('选择 ASS / SRT 文件', { exact: true }).setInputFiles(file('real-file.ass', '\ufeff' + broken.replaceAll('\n', '\r\n')));
  await expect(report(page)).toBeVisible();
  await expect(report(page).locator('li')).toHaveCount(3);
  await expect(report(page).getByRole('link', { name: '查看支持的格式与标签', exact: true })).toHaveAttribute('href', '/handbook#styles');
  const content = await report(page).innerText();
  for (const value of ['real-file.ass', '第 19 行', '第 20 行', '事件 1（Dialogue）', '事件 2（Comment）', '0:00:01.20', '0:00:03.40', 'Default', '\\move(1,2,3,4)', '\\k20', '\\clip(1,2,3,4)']) assert(content.includes(value), value);
  await expect(modal.getByRole('button', { name: '创建并打开', exact: true })).toBeDisabled();
  await expect(modal.getByLabel('更换 ASS / SRT 文件', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    assert(await modal.evaluate(el => el.scrollWidth <= el.clientWidth));
    assert(await report(page).evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.screenshot({ path: join(artifacts, `report-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await modal.getByLabel('更换 ASS / SRT 文件', { exact: true }).setInputFiles(file('fixed.ass', source));
  await expect(modal.getByText('fixed.ass · 字幕预检通过', { exact: true })).toBeVisible();
  await expect(report(page)).toHaveCount(0);
  await expect(modal.getByLabel('项目名称', { exact: true })).toHaveValue('保留名称');
  await modal.getByLabel('更换 ASS / SRT 文件', { exact: true }).setInputFiles(file('bad-again.ass', broken));
  await expect(report(page)).toBeVisible();
  await modal.getByRole('button', { name: '移除字幕文件', exact: true }).click();
  await expect(report(page)).toHaveCount(0);
  await modal.getByRole('button', { name: '取消', exact: true }).click();
  record('project form: source lines, all tags, Comment context, narrow layout and replacement/removal');

  // Local import: existing draft and time inputs remain intact on rejection.
  await page.goto(origin + '/workspace/local');
  const editor = page.getByLabel('字幕中文文本', { exact: true });
  await expect(editor).toBeVisible();
  await editor.fill('当前未保存文字');
  const timingDraft = page.getByRole('textbox', { name: '入点', exact: true });
  await timingDraft.fill('0:');
  const before = await editor.inputValue();
  const input = page.getByLabel('导入 ASS / SRT 字幕', { exact: true });
  await input.setInputFiles(file('rejected.ass', broken));
  await page.getByRole('button', { name: '替换当前字幕', exact: true }).click();
  await expect(report(page)).toBeVisible();
  await expect(editor).toHaveValue(before);
  await expect(timingDraft).toHaveValue('0:');
  await expect(report(page).locator('li')).toHaveCount(3);
  // Change the saved preference and reload account settings while keeping the
  // same report object. No repeat conversion request is needed for translation.
  state.preferences[1] = 'en';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const englishReport = page.getByRole('alert', { name: 'ASS file compatibility report', exact: true });
  await expect(englishReport).toContainText('Line 19');
  await expect(englishReport).toContainText('Event 2 (Comment)');
  await expect(englishReport).toContainText('Unsupported ASS tag or invalid parameter');
  await page.screenshot({ path: join(artifacts, 'report-en.png'), fullPage: true });
  await page.getByLabel('Import ASS / SRT subtitles', { exact: true }).setInputFiles(file('fixed.ass', source));
  await page.getByRole('button', { name: 'Replace current subtitles', exact: true }).click();
  await expect(englishReport).toHaveCount(0);
  await expect(page.locator('tr[data-cue-id]')).toHaveCount(2);
  record('local workspace: rejected import retains draft; live language change; fixed source imports');

  const limited = codec('parse', { source: source.split('; Keep this anchor')[0] + 'Dialogue: 0,0:00:01.20,0:00:03.40,Default,,0,0,0,,{\\k20}bad\n'.repeat(201) });
  assert(limited.body.report_truncated);
  // Use a fresh local workspace so replacement confirmation does not mask report behavior.
  await page.goto(origin + '/organizations/1/projects');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.route('**/api/ass/import', route => route.fulfill({ status: 422, json: limited.body }));
  await page.getByLabel('Choose ASS / SRT file', { exact: true }).setInputFiles(file('many.ass', broken));
  await expect(englishReport.locator('li')).toHaveCount(200);
  await expect(englishReport).toContainText('Showing only the first 200 issues');
  await expect(englishReport.getByText('Showing only the first 200 issues. Fix them and import again to continue checking.', { exact: true })).toBeInViewport();
  assert.deepEqual(errors, []);
  record('bounded reports clearly identify truncation; no browser errors');
  console.log(JSON.stringify({ artifacts, checks, errors }, null, 2));
} catch (error) {
  await page.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {});
  console.error({ artifacts });
  throw error;
} finally { await context.close(); await browser.close(); }
