import { test, expect, fixtures, button, login, request, settingsPath, organizationPath, verifyVideo, text, readProject } from './helpers.mjs';

test('qc rules settings isolate organization snapshots and invalidate editing and export reports with complete glossary', async ({ page, context }) => {
  let failNextLoad = true, failNextSave = false;
  await page.route(`**${fixtures.projectPath}/qc-rules`, route => {
    if (route.request().method() === 'GET' && failNextLoad) {
      failNextLoad = false;
      return route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'QC 规则暂时无法读取。' } } });
    }
    if (route.request().method() === 'PUT' && failNextSave) {
      failNextSave = false;
      return route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'QC 规则暂时无法保存。' } } });
    }
    return route.continue();
  });
  await login(page, settingsPath, fixtures.organizer);
  const form = page.getByRole('region', { name: 'QC 规则', exact: true });
  const reload = button(form, '重新加载 QC 规则');
  await expect(reload).toBeEnabled();
  await expect(form.getByRole('alert')).toContainText('QC 规则暂时无法读取');
  await expect(reload).toHaveAccessibleDescription('重新加载会丢弃当前未保存的规则修改。');
  await reload.click();
  await expect(form.getByRole('button', { name: '保存 QC 规则', exact: true })).toBeEnabled();
  await expect(reload).toHaveCount(0);
  await expect(form.getByLabel('多余换行', { exact: true })).not.toBeChecked();
  const pairs = form.getByLabel('配对符号（逗号分隔）', { exact: true });
  const fullWeight = form.getByLabel('中文 / 全角权重', { exact: true });
  const halfWeight = form.getByLabel('英文 / 半角权重', { exact: true });
  const maximumLength = form.getByLabel('每行近似长度上限', { exact: true });
  await expect(fullWeight).toHaveValue('1');
  await expect(halfWeight).toHaveValue('0.5');
  await expect(maximumLength).toHaveValue('16');
  await expect(pairs).toHaveValue('(), [], （）, 【】, 「」, 『』, “”, ""');
  await fullWeight.fill('1.25'); await halfWeight.fill('0.75'); await maximumLength.fill('3');
  const handbookLink = form.getByRole('link', { name: '使用手册：QC 规则', exact: true });
  await expect(handbookLink).toHaveAttribute('target', '_blank');
  const handbookOpened = context.waitForEvent('page');
  await handbookLink.click();
  const handbook = await handbookOpened;
  const qcChapter = handbook.locator('#qc-rules');
  await expect(qcChapter).toContainText('U+0020');
  await expect(qcChapter).toContainText('http://');
  await expect(qcChapter.getByRole('heading', { name: 'QC 规则与检查范围', exact: true })).toBeInViewport();
  expect(await handbook.evaluate(() => window.opener)).toBeNull();
  await expect(form).not.toContainText('U+0020');
  await expect(maximumLength).toHaveValue('3');
  await handbook.close();
  await pairs.fill('(, []');
  failNextSave = true;
  await button(form, '保存 QC 规则').click();
  await expect(form.getByRole('alert')).toContainText('QC 规则暂时无法保存');
  await expect(pairs).toHaveValue('(, []');
  await expect(reload).toHaveCount(0);
  await button(form, '保存 QC 规则').click();
  await expect(form.getByRole('alert')).toContainText('每对两个字符');
  await expect(pairs).toHaveValue('(, []');
  await expect(reload).toHaveCount(0);
  await button(form, '恢复系统默认（保存后生效）').click();
  await expect(fullWeight).toHaveValue('1'); await expect(halfWeight).toHaveValue('0.5');
  await expect(maximumLength).toHaveValue('16');
  await fullWeight.fill('1.25'); await halfWeight.fill('0.75'); await maximumLength.fill('3');
  await expect(pairs).toHaveValue('(), [], （）, 【】, 「」, 『』, “”, ""');
  await pairs.fill('(), （），〈〉, ""');
  await form.getByLabel('括号和引号配对', { exact: true }).check();
  await form.getByLabel('遗留关键词', { exact: true }).check();
  await form.getByLabel('术语非推荐写法', { exact: true }).check();
  await form.getByLabel('首尾空格', { exact: true }).check();
  await form.getByLabel('多余换行', { exact: true }).check();
  await form.getByLabel('遗留关键词（每行一个）', { exact: true }).fill('TODO\n待确认\nTODO\n');
  await button(form, '保存 QC 规则').click();
  await expect(form.getByRole('status')).toHaveText('QC 规则已保存。');
  await expect(reload).toHaveCount(0);
  const saved = await readProject(page);
  expect(saved.revision).toBe(1);
  expect(saved.qc_rules.rules.enabled['redundant-break']).toBe(true);
  expect(saved.qc_rules.rules.leftoverKeywords).toEqual(['TODO', '待确认']);
  expect(saved.qc_rules.rules.punctuationPairs).toEqual(['()', '（）', '〈〉', '""']);
  expect(saved.qc_rules.rules.thresholds).toMatchObject({ fullWidthCharacterWeight: 1.25, halfWidthCharacterWeight: .75, maximumCharacters: 3 });
  // A competing settings save causes CAS feedback and preserves the local draft.
  await form.getByLabel('遗留关键词（每行一个）', { exact: true }).fill('UNSAVED');
  const changed = structuredClone(saved.qc_rules.rules); changed.enabled['short-gap'] = true;
  expect((await request(context, `${fixtures.projectPath}/qc-rules`, 'PUT', { version: saved.qc_rules.version, rules: changed })).status()).toBe(200);
  await button(form, '保存 QC 规则').click();
  await expect(form.getByRole('alert')).toContainText('QC 规则已变化');
  await expect(form.getByLabel('遗留关键词（每行一个）', { exact: true })).toHaveValue('UNSAVED');
  await expect(reload).toHaveAccessibleDescription('重新加载会丢弃当前未保存的规则修改。');
  failNextLoad = true;
  await reload.click();
  await expect(form.getByRole('alert')).toContainText('QC 规则暂时无法读取');
  await expect(form.getByLabel('遗留关键词（每行一个）', { exact: true })).toHaveValue('UNSAVED');
  await expect(reload).toBeEnabled();
  await expect(reload).toHaveAccessibleDescription('重新加载会丢弃当前未保存的规则修改。');
  await reload.click();
  await expect(form.getByLabel('遗留关键词（每行一个）', { exact: true })).toHaveValue('TODO\n待确认');
  await expect(reload).toHaveCount(0);
  await expect(pairs).toHaveValue('(), （）, 〈〉, ""');
  await expect(fullWeight).toHaveValue('1.25'); await expect(halfWeight).toHaveValue('0.75');

  const organization = await context.newPage();
  await organization.goto(`${organizationPath.slice(4)}/settings/organization`);
  const organizationForm = organization.getByRole('region', { name: 'QC 规则', exact: true });
  await expect(organizationForm.getByLabel('多余换行', { exact: true })).not.toBeChecked();
  await expect(organizationForm.getByLabel('遗留关键词', { exact: true })).not.toBeChecked();
  await expect(organizationForm.getByLabel('配对符号（逗号分隔）', { exact: true })).toHaveValue('(), [], （）, 【】, 「」, 『』, “”, ""');
  await organizationForm.getByLabel('连续空格', { exact: true }).check();
  await organizationForm.getByLabel('英文 / 半角权重', { exact: true }).fill('0.25');
  await button(organizationForm, '保存 QC 规则').click();
  await expect(organizationForm.getByRole('status')).toHaveText('QC 规则已保存。');
  expect((await readProject(page)).qc_rules.rules.enabled['repeated-space']).toBe(false);
  expect((await readProject(page)).qc_rules.rules.thresholds.halfWidthCharacterWeight).toBe(.75);
  // Maintain variants using the real organization form.
  await button(organization, '添加术语').click();
  await organization.getByLabel('原词', { exact: true }).fill('Alan');
  await organization.getByLabel('统一译名', { exact: true }).fill('艾伦');
  await organization.getByLabel('非推荐写法（每行一个）', { exact: true }).fill('艾倫\n埃伦');
  await button(organization, '保存术语').click();
  await expect(organization.getByText('术语已保存。', { exact: true })).toBeVisible();
  // Additional entries beyond the normal first page must participate in QC.
  for (let index = 0; index < 27; index++) {
    expect((await request(context, `${organizationPath}/glossary`, 'POST', {
      association_version: 1, glossary_id: null, original: `A${index}`, translation: `推荐${index}`, note: '', non_recommended: [`错误${index}`],
    })).status()).toBe(200);
  }

  const workspace = await context.newPage();
  await workspace.goto(fixtures.workspacePath); await verifyVideo(workspace);
  await text(workspace).fill(' 艾倫 TODO 错误26 [〈');
  await button(workspace, '字幕质量检查').click();
  const qc = workspace.getByRole('complementary', { name: '字幕质量检查' });
  await expect(qc.locator('[data-qc-type="terminology"]')).toContainText('艾伦');
  await expect(qc.locator('[data-qc-type="terminology"]')).toContainText('推荐26');
  await expect(qc.locator('[data-qc-type="leftover"]')).toBeVisible();
  await expect(qc.locator('[data-qc-type="edge-space"]')).toBeVisible();
  await expect(qc.locator('[data-qc-type="unpaired-punctuation"]')).toContainText('〈');
  await expect(qc.locator('[data-qc-type="unpaired-punctuation"]')).not.toContainText('[');
  expect((await readProject(page)).revision).toBe(1);
  // Changing settings must leave the retained subtitle draft intact and stale QC.
  await page.bringToFront(); await form.getByLabel('首尾空格', { exact: true }).uncheck();
  await button(form, '保存 QC 规则').click();
  await expect(form.getByRole('status')).toHaveText('QC 规则已保存。');
  await workspace.bringToFront(); await workspace.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(qc.locator('.qc-status')).toContainText('待重新检查');
  await expect(text(workspace)).toHaveValue(' 艾倫 TODO 错误26 [〈');
  await button(qc, '重新检查').click();
  await expect(qc.locator('[data-qc-type="terminology"]')).toBeVisible();
  await expect(qc.locator('[data-qc-type="edge-space"]')).toHaveCount(0);
  // Independent entry update invalidates the previous complete snapshot.
  const table = (await (await page.request.get(`${organizationPath}/glossary`)).json()).table;
  const entries = (await (await page.request.get(`${organizationPath}/glossary?search=Alan&page=1`)).json()).entries;
  expect((await request(context, `${organizationPath}/glossary/${table.id}/entries/${entries[0].id}`, 'PUT', {
    association_version: 1, glossary_id: table.id, original: 'Alan', translation: '艾伦', note: '', non_recommended: [], revision: entries[0].revision,
  })).status()).toBe(200);
  await workspace.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(qc.locator('.qc-status')).toContainText('待重新检查');
  await button(qc, '重新检查').click();
  await expect(qc.locator('[data-qc-type="terminology"]')).not.toContainText('艾伦');
  await workspace.getByLabel('导出', { exact: true }).selectOption('ass');
  await expect(qc).toContainText('导出前检查');
  await expect(qc.locator('[data-qc-type="leftover"]')).toBeVisible();
  await expect(button(qc, '继续导出 ASS')).toBeEnabled();
  await workspace.route('**/glossary/qc-snapshot', route => route.fulfill({ status: 503, json: { detail: 'unavailable' } }));
  await button(qc, '重新检查').click();
  await expect(qc.locator('[data-qc-type="qc-input-unavailable"]')).toContainText('术语表读取未完成');
  await expect(button(qc, '继续导出 ASS')).toBeDisabled();
  await workspace.unroute('**/glossary/qc-snapshot');
  await button(qc, '重新检查').click();
  await expect(button(qc, '继续导出 ASS')).toBeEnabled();
  expect((await readProject(page)).document.cues[0].text).toBe('甲乙');
  await text(workspace).fill('中AA\\NABCD\\n中文AA！');
  await button(qc, '重新检查').click();
  const lengthIssue = qc.locator('[data-qc-type="text-long"]');
  await expect(lengthIssue).toContainText('第 3 行 5.25');
  await expect(lengthIssue).not.toContainText('正文第 1 行');
  await expect(lengthIssue).not.toContainText('正文第 2 行');
  await workspace.getByLabel('导出', { exact: true }).selectOption('ass');
  await expect(lengthIssue).toContainText('第 3 行 5.25');
  await page.screenshot({ path: `${test.info().outputDir}/qc-settings.png`, fullPage: true });
  await workspace.screenshot({ path: `${test.info().outputDir}/qc-report.png` });
  // Both settings forms stay usable in English with no personal QC entry.
  await page.goto('/settings');
  await expect(page.getByRole('region', { name: 'QC 规则', exact: true })).toHaveCount(0);
  await page.getByLabel('界面语言', { exact: true }).selectOption('en');
  await page.goto(settingsPath);
  const english = page.getByRole('region', { name: 'QC rules', exact: true });
  await expect(english).not.toContainText('U+0020');
  const englishHandbookOpened = context.waitForEvent('page');
  await english.getByRole('link', { name: 'Handbook: QC rules', exact: true }).click();
  const englishHandbook = await englishHandbookOpened;
  await expect(englishHandbook.locator('#qc-rules')).toContainText('U+0020');
  await expect(englishHandbook.getByRole('heading', { name: 'QC rules and check scope', exact: true })).toBeInViewport();
  await englishHandbook.close();
  await expect(english.getByLabel('Non-recommended term variants', { exact: true })).toBeChecked();
  await expect(english.getByRole('button', { name: 'Save QC rules', exact: true })).toBeEnabled();
  await expect(english.getByLabel('English / halfwidth weight', { exact: true })).toHaveValue('0.75');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(english).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${test.info().outputDir}/qc-settings-mobile-en.png`, fullPage: true });
  await organization.close(); await workspace.close();
});

test('qc late inspection and glossary reads cannot override newer rules or revoked project access', async ({ page, context, browser }) => {
  await login(page, settingsPath, fixtures.organizer);
  const initial = await readProject(page);
  const rules = structuredClone(initial.qc_rules.rules);
  rules.enabled.terminology = true; rules.enabled.leftover = true;
  expect((await request(context, `${fixtures.projectPath}/qc-rules`, 'PUT', { version: 1, rules })).status()).toBe(200);
  expect((await request(context, `${organizationPath}/glossary`, 'POST', { association_version: 1, glossary_id: null,
    original: 'Alan', translation: '艾伦', non_recommended: ['艾倫'], note: '' })).status()).toBe(200);
  const member = await browser.newContext({ baseURL: 'http://127.0.0.1:5199', locale: 'zh-CN' });
  let releaseInspection = () => {}, releaseSnapshot = () => {};
  try {
    const workspace = await member.newPage();
    await login(workspace, fixtures.workspacePath); await verifyVideo(workspace);
    await text(workspace).fill('艾倫 TODO');
    await button(workspace, '字幕质量检查').click();
    const qc = workspace.getByRole('complementary', { name: '字幕质量检查' });
    await expect(qc.locator('[data-qc-type="leftover"]')).toBeVisible();
    let inspectionStarted;
    const started = new Promise(resolve => { inspectionStarted = resolve; });
    const held = new Promise(resolve => { releaseInspection = resolve; });
    await workspace.route('**/api/ass/inspect', async route => {
      const response = await route.fetch(); inspectionStarted(); await held;
      await route.fulfill({ response }).catch(() => {});
    });
    await button(qc, '重新检查').click(); await started;
    const changed = structuredClone(rules); changed.enabled.leftover = false;
    expect((await request(context, `${fixtures.projectPath}/qc-rules`, 'PUT', { version: 2, rules: changed })).status()).toBe(200);
    const observed = workspace.waitForResponse(response => new URL(response.url()).pathname === fixtures.projectPath);
    await workspace.evaluate(() => window.dispatchEvent(new Event('focus'))); await observed;
    await expect(qc.locator('.qc-status')).toContainText('待重新检查');
    releaseInspection(); await workspace.unroute('**/api/ass/inspect');
    await expect(qc.locator('.qc-issue')).toHaveCount(0);
    await button(qc, '重新检查').click();
    await expect(qc.locator('[data-qc-type="terminology"]')).toBeVisible();
    await expect(qc.locator('[data-qc-type="leftover"]')).toHaveCount(0);

    let snapshotStarted;
    const reading = new Promise(resolve => { snapshotStarted = resolve; });
    const pending = new Promise(resolve => { releaseSnapshot = resolve; });
    await workspace.route('**/glossary/qc-snapshot', async route => {
      const response = await route.fetch(); snapshotStarted(); await pending;
      await route.fulfill({ response }).catch(() => {});
    });
    await button(qc, '重新检查').click(); await reading;
    const members = (await (await page.request.get(`${organizationPath}/members`)).json()).members;
    const membership = members.find(value => value.username === fixtures.username);
    expect((await request(context, `${organizationPath}/members/${membership.id}`, 'DELETE', {})).status()).toBe(200);
    const denied = workspace.waitForResponse(response => new URL(response.url()).pathname === fixtures.projectPath && response.status() === 403);
    await workspace.evaluate(() => window.dispatchEvent(new Event('focus'))); await denied;
    await expect(text(workspace)).not.toBeEditable();
    releaseSnapshot(); await workspace.unroute('**/glossary/qc-snapshot');
    await expect(qc.locator('.qc-status')).toContainText('待重新检查');
    await expect(qc.locator('[data-qc-type="terminology"]')).toHaveCount(0);
    await button(qc, '重新检查').click();
    await expect(qc.locator('[data-qc-type="qc-input-unavailable"]')).toBeVisible();
    await expect(text(workspace)).toHaveValue('艾倫 TODO');
  } finally { releaseInspection(); releaseSnapshot(); await member.close(); }
});
