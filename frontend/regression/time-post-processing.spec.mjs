import { readFile } from 'node:fs/promises';
import { test, expect } from 'playwright/test';
const fixtures = JSON.parse(process.env.CUERELAY_REGRESSION_FIXTURES);
const button = (page, name) => page.getByRole('button', { name, exact: true });
const times = page => page.locator('tbody tr[data-cue-id] .time-cell');

test('workspace post processing project previews and saves explicitly', async ({ page }) => {
  await page.goto(fixtures.workspacePath);
  await page.getByLabel('用户名', { exact: true }).fill(fixtures.username);
  await page.getByLabel('密码', { exact: true }).fill(fixtures.password);
  await button(page, '登录').click();
  const launch = button(page, '时间调整');
  await expect(launch).toBeDisabled();
  await page.getByLabel('导入本地视频', { exact: true }).setInputFiles(fixtures.video);
  await expect(launch).toBeEnabled();
  const getSaved = async () => (await (await page.request.get(fixtures.projectPath)).json()).project;
  const baseline = await getSaved();
  await launch.click();
  await page.getByRole('tab', { name: '按规则整理', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '时间调整', exact: true });
  const apply = button(dialog, '应用后处理');
  await expect(dialog.getByRole('status')).toHaveText('将修改 0 行');
  await expect(apply).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath('post-zh-default.png') });
  await dialog.getByLabel('处理范围').selectOption('all');
  const overlap = dialog.getByLabel('修正轻微重叠', { exact: true });
  await overlap.check();
  const invalidOverlap = dialog.locator('input[id$="-overlapMs"]');
  await invalidOverlap.fill('51');
  await expect(invalidOverlap).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('alert')).toContainText('步长为 10 毫秒');
  await page.screenshot({ path: test.info().outputPath('post-zh-error.png') });
  await overlap.uncheck();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await dialog.getByLabel('延伸字幕时间', { exact: true }).check();
  await expect(dialog.getByRole('status')).toHaveText('将修改 1 行');
  const snap = dialog.getByLabel('吸附编码关键帧', { exact: true });
  await expect(snap).toBeEnabled();
  await snap.check();
  for (const [label, value] of [['入点提前（毫秒）', '80'], ['入点延后（毫秒）', '80'], ['出点提前（毫秒）', '120'], ['出点延后（毫秒）', '120']]) {
    const input = dialog.getByRole('group', { name: '吸附编码关键帧' }).getByLabel(label, { exact: true });
    await expect(input).toHaveValue(value);
    await input.fill('0');
  }

  for (const viewport of [{ width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    expect(await apply.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`post-zh-${viewport.width}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(times(page)).toHaveText(['0:00:00.00', '0:00:02.00']);
  await apply.click();
  await expect(times(page)).toHaveText(['0:00:00.00', '0:00:02.20']);
  expect(await getSaved()).toEqual(baseline);
  await launch.press('Control+z');
  await expect(times(page)).toHaveText(['0:00:00.00', '0:00:02.00']);
  await launch.press('Control+Shift+z');
  await expect(times(page)).toHaveText(['0:00:00.00', '0:00:02.20']);
  await button(page, '保存项目').click();
  await expect(button(page, '保存项目')).toBeDisabled();
  const saved = await getSaved();
  expect(saved.revision).toBe(baseline.revision + 1);
  expect(saved.document.cues).toEqual([{ ...baseline.document.cues[0], end_ms: 2200 }]);
});

test.describe('post-processing local narrow screen', () => {
  test.use({ locale: 'en-US', viewport: { width: 360, height: 740 } });
  test('workspace post processing local protects drafts and previews without accumulation', async ({ page }) => {
    await page.goto('/workspace/local');
    await page.getByLabel('Username', { exact: true }).fill(fixtures.username);
    await page.getByLabel('Password', { exact: true }).fill(fixtures.password);
    await button(page, 'Sign in').click();
    const template = await readFile(fixtures.subtitles, 'utf8');
    const source = template.slice(0, template.indexOf('Dialogue:')) + [
      'Dialogue: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,a',
      'Dialogue: 0,0:00:00.50,0:00:01.50,Emphasis,,0,0,0,,other',
      'Dialogue: 0,0:00:01.08,0:00:02.00,Default,,0,0,0,,b',
      'Dialogue: 0,0:00:02.10,0:00:03.00,Default,,0,0,0,,c',
    ].join('\n') + '\n';
    const twenty = template.slice(0, template.indexOf('Dialogue:')) + Array.from({ length: 20 }, (_, i) => {
      const time = ms => `0:00:${String(Math.floor(ms / 1000)).padStart(2, '0')}.${String(ms % 1000 / 10).padStart(2, '0')}`;
      return `Dialogue: 0,${time(i * 1080)},${time(i * 1080 + 1000)},Default,,0,0,0,,line ${i + 1}`;
    }).join('\n') + '\n';
    await page.getByLabel('Import ASS / SRT subtitles', { exact: true }).setInputFiles({ name: 'twenty.ass', mimeType: 'text/plain', buffer: Buffer.from(twenty) });
    await button(page, 'Select line 1').click();
    await button(page, 'Time adjustment').click();
    await page.getByRole('tab', { name: 'Apply timing rules', exact: true }).click();
    const twentyDialog = page.getByRole('dialog', { name: 'Time adjustment', exact: true });
    await expect(twentyDialog.getByText('1 item skipped', { exact: false })).toHaveCount(1);
    await expect(twentyDialog.getByRole('status')).toHaveText('0 lines will change');
    await twentyDialog.getByLabel('Scope').selectOption('all');
    await twentyDialog.locator('summary').click();
    await expect(twentyDialog.locator('.time-post-details li')).toHaveCount(19);
    await twentyDialog.locator('.time-post-body').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.screenshot({ path: test.info().outputPath('post-en-multiline-360.png') });
    await button(twentyDialog, 'Cancel').click();
    await page.getByLabel('Import ASS / SRT subtitles', { exact: true }).setInputFiles({ name: 'post.ass', mimeType: 'text/plain', buffer: Buffer.from(source) });
    await button(page, 'Replace current subtitles').click();
    await expect(times(page)).toHaveCount(8);
    await button(page, 'Select line 1').click();
    await button(page, 'Select line 3').click({ modifiers: ['ControlOrMeta'] });
    const initial = await times(page).allTextContents();
    const launch = button(page, 'Time adjustment');
    const dialog = page.getByRole('dialog', { name: 'Time adjustment', exact: true });
    const apply = button(dialog, 'Apply post-processing');
    const start = page.getByRole('textbox', { name: 'Start', exact: true });
    await start.fill('unfinished');
    await launch.click();
    await page.getByRole('tab', { name: 'Apply timing rules', exact: true }).click();
    await expect(apply).toBeDisabled();
    await expect(dialog.getByRole('alert')).toContainText('Apply your time draft');
    await button(dialog, 'Cancel').click();
    await expect(start).toHaveValue('unfinished');
    await launch.press('Control+z');
    await launch.click();
    await page.getByRole('tab', { name: 'Apply timing rules', exact: true }).click();
    const rulesTab = dialog.getByRole('tab', { name: 'Apply timing rules', exact: true });
    await rulesTab.focus();
    await rulesTab.press('ArrowLeft');
    await expect(dialog.getByRole('tab', { name: 'Shift times' })).toBeFocused();
    await dialog.getByLabel('Time offset (milliseconds)').fill('+500');
    await dialog.getByRole('tab', { name: 'Shift times' }).press('ArrowRight');
    await expect(rulesTab).toBeFocused();
    await expect(times(page)).toHaveText(initial);
    await expect(dialog.getByLabel('Scope')).toHaveValue('selected');
    await expect(dialog.getByRole('status')).toHaveText('1 line will change');
    await expect(dialog.getByLabel('Snap to encoding keyframes', { exact: true })).toBeDisabled();
    await dialog.locator('summary').click();
    await expect(dialog.locator('details')).toContainText('#1');
    await expect(dialog.locator('.time-post-change')).toHaveText('End0:00:01.00→0:00:01.08');
    await expect(dialog.locator('.time-post-details')).not.toContainText('0:00:00.00');
    const overlap = dialog.getByLabel('Fix slight overlaps', { exact: true });
    await overlap.check();
    await dialog.getByLabel('Maximum overlap (ms, inclusive)').fill('51');
    await expect(apply).toBeDisabled();
    await expect(dialog.getByRole('alert')).toContainText('steps of 10 ms');
    await page.screenshot({ path: test.info().outputPath('post-en-error-360.png') });
    await overlap.uncheck();
    await expect(apply).toBeEnabled();
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await overlap.check();
    await expect(apply).toBeDisabled();
    await overlap.uncheck();
    const threshold = dialog.getByLabel('Gap threshold (ms, exclusive)');
    await threshold.fill('80');
    await expect(apply).toBeDisabled();
    await threshold.fill('100');
    await expect(dialog.getByRole('status')).toHaveText('1 line will change');
    await threshold.fill('101');
    await expect(apply).toBeDisabled();
    await threshold.fill('100');
    await expect(times(page)).toHaveText(initial);
    expect(await dialog.evaluate(element => { const r = element.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && element.scrollWidth <= element.clientWidth; })).toBe(true);
    for (const viewport of [{ width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 360, height: 740 }]) {
      await page.setViewportSize(viewport);
      await dialog.locator('.time-post-body').evaluate(el => { el.scrollTop = el.scrollHeight; });
      for (const control of [apply, button(dialog, 'Cancel'), dialog.getByRole('status')]) {
        expect(await control.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })).toBe(true);
      }
      await page.screenshot({ path: test.info().outputPath(`post-en-${viewport.width}.png`) });
    }
    await button(dialog, 'Cancel').click();
    await expect(launch).toBeFocused();
    await expect(times(page)).toHaveText(initial);
    await launch.click();
    await page.getByRole('tab', { name: 'Apply timing rules', exact: true }).click();
    await expect(dialog.getByLabel('Close short gaps', { exact: true })).toBeChecked();
    await expect(dialog.getByLabel('Extend subtitle times', { exact: true })).not.toBeChecked();
    await apply.click();
    const changed = initial.slice(); changed[1] = '0:00:01.08';
    await expect(times(page)).toHaveText(changed);
    await expect(page.locator('tr[aria-selected="true"]')).toHaveCount(2);
    await expect(start).toHaveValue('0:00:01.08');
    await launch.press('Control+z');
    await expect(times(page)).toHaveText(initial);
    await launch.press('Control+Shift+z');
    await expect(times(page)).toHaveText(changed);
  });
});
