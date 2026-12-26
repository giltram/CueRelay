import { test, expect, fixtures, button, rows, text, login, readProject, verifyVideo, saveDocument } from './helpers.mjs';
const file = (source, name = 'reference.srt') => ({ name, mimeType: 'text/plain', buffer: Buffer.from(source) });
const openReference = async page => {
  await button(page, '时间调整').click();
  await page.getByRole('tab', { name: '参考字幕转空轴', exact: true }).click();
  return page.getByRole('dialog', { name: '时间调整', exact: true });
};
const history = async (page, redo = false) => {
  await page.locator('main.editor-workbench').focus();
  await page.keyboard.press(redo ? 'Control+Shift+z' : 'Control+z');
};

test('reference timing creation validates checkbox lifecycle and initializes only blank reference intervals', async ({ page }) => {
  await login(page, '/projects', fixtures.organizer);
  await button(page, '新建项目').click();
  const dialog = page.getByRole('dialog', { name: '新建项目', exact: true });
  const option = dialog.getByRole('checkbox', { name: '使用参考字幕的时间轴生成空字幕', exact: true });
  await expect(option).toHaveCount(0);
  await dialog.getByLabel('项目名称', { exact: true }).fill('参考空轴创建');
  await dialog.getByLabel('基准视频', { exact: true }).setInputFiles(fixtures.video);
  await expect(dialog.getByText(/完整校验通过/)).toBeVisible();
  const reference = dialog.getByLabel('选择参考 SRT', { exact: true });
  await reference.setInputFiles(file('1\n00:00:01,001 --> 00:00:01,004\nshort'));
  await expect(option).not.toBeChecked(); await option.check();
  await button(dialog, '创建并打开').click();
  await expect(dialog.getByRole('alert')).toHaveText('没有可生成的有效参考时间区间。');
  await expect(dialog.getByLabel('项目名称', { exact: true })).toHaveValue('参考空轴创建');
  await button(dialog, '清除参考字幕').click(); await expect(option).toHaveCount(0);
  const source = '1\n00:00:03,235 --> 00:00:04,234\nlate\n\n2\n00:00:01,231 --> 00:00:02,235\n\n3\n00:00:01,231 --> 00:00:01,234\ncollapsed';
  await reference.setInputFiles(file(source)); await expect(option).not.toBeChecked(); await option.check();
  await dialog.getByLabel('选择 ASS / SRT 文件', { exact: true }).setInputFiles(file('1\n00:00:05,000 --> 00:00:06,000\ninitial', 'initial.srt'));
  await expect(option).toHaveCount(0);
  await expect(dialog.getByText('已选择初始字幕，将使用初始字幕的时间轴。', { exact: true })).toBeVisible();
  await button(dialog, '移除字幕文件').click(); await expect(option).not.toBeChecked();
  await option.check();
  const createdResponse = page.waitForResponse(r => /\/projects$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST');
  await button(dialog, '创建并打开').click();
  const response = await createdResponse;
  expect(response.request().postDataJSON().use_reference_timing).toBe(true); expect(response.status()).toBe(200);
  await expect(dialog).toHaveCount(0); await expect(rows(page)).toHaveCount(2);
  const path = '/api' + new URL(page.url()).pathname.replace('/workspace', '');
  const created = await readProject(page, path);
  expect(created.document.cues.map(c => [c.start_ms, c.end_ms, c.text, c.style_id])).toEqual([
    [1230, 2240, '', created.document.styles[0].id], [3240, 4230, '', created.document.styles[0].id],
  ]);
  expect(created.reference.cues[0]).toEqual({ start_ms: 3235, end_ms: 4234, text: 'late' });
  await expect(rows(page).first()).toHaveAttribute('aria-selected', 'true');
  await expect(text(page)).toBeEditable();
  await button(page, '填轴模式').click();
  await expect(page.getByLabel('选择填轴 TXT', { exact: true })).toBeVisible();
});

test('reference timing uses complete unsaved document and one history step before manual project persistence', async ({ page }) => {
  await login(page, fixtures.workspacePath);
  await verifyVideo(page);
  const stored = await readProject(page);
  const originalIds = stored.document.cues.map(c => c.id);
  await text(page).fill('未保存的译文');
  // A filter hides protected blank and nonempty rows of another style.
  await button(page, '筛选字幕文本').click();
  await page.getByLabel('包含文字', { exact: true }).fill('未保存');
  await page.keyboard.press('Escape');
  await expect(rows(page)).toHaveCount(1);
  await button(page, '收起参考字幕').click();
  const start = page.getByRole('textbox', { name: '入点', exact: true });
  await start.fill('0:00:00.01');
  let dialog = await openReference(page);
  await expect(button(dialog, '生成空轴')).toBeDisabled();
  await expect(dialog.getByRole('alert')).toContainText('请先应用时间草稿');
  await button(dialog, '取消').click(); await start.fill('0:00:00.00');
  dialog = await openReference(page);
  await expect(dialog.getByRole('status')).toHaveText('参考共 7 段，可生成 3 条；已有字幕覆盖跳过 2 段，无效时间跳过 2 段。');
  await button(dialog, '生成空轴').click();
  await expect(dialog).toHaveCount(0); await expect(rows(page)).toHaveCount(6);
  await expect(rows(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(start).toHaveValue('0:00:02.00'); await expect(text(page)).toHaveValue('');
  await expect.poll(() => page.locator('video').evaluate(v => v.currentTime)).toBeCloseTo(2, 1);
  await expect(page.locator('[data-reference-toggle]')).toHaveAttribute('aria-expanded', 'false');
  expect((await readProject(page)).document).toEqual(stored.document);
  const generatedIds = await rows(page).evaluateAll(nodes => nodes.map(node => node.dataset.cueId));
  // Repeat has zero candidates and must not add history.
  dialog = await openReference(page); await expect(button(dialog, '生成空轴')).toBeDisabled();
  await expect(dialog.getByText('没有可生成的有效参考时间区间。', { exact: true })).toBeVisible();
  await button(dialog, '取消').click();
  await history(page); await expect(rows(page)).toHaveCount(3); await expect(text(page)).toHaveValue('未保存的译文');
  await history(page, true); await expect(rows(page)).toHaveCount(6); await expect(start).toHaveValue('0:00:02.00');
  expect(await rows(page).evaluateAll(nodes => nodes.map(node => node.dataset.cueId))).toEqual(generatedIds);
  const saved = await saveDocument(page, stored.revision);
  expect(saved.document.cues.slice(0, 3)).toEqual(stored.document.cues.map((cue, i) => i === 0 ? { ...cue, text: '未保存的译文' } : cue));
  expect(saved.document.cues.map(c => c.id).slice(0, 3)).toEqual(originalIds);
  expect(saved.document.cues.slice(3).map(c => [c.start_ms, c.end_ms, c.text, c.style_id])).toEqual([
    [2000, 4000, '', saved.document.styles[0].id], [3000, 4500, '', saved.document.styles[0].id], [7000, 7500, '', saved.document.styles[0].id],
  ]);
  expect(new Set(saved.document.cues.map(c => c.id)).size).toBe(6);
  expect(saved.reference).toEqual(stored.reference);
  await page.reload(); await expect(rows(page)).toHaveCount(6);
  expect((await readProject(page)).document).toEqual(saved.document);
});
