import { test, expect, fixtures, button, rows, text, login, request, readProject, verifyVideo } from './helpers.mjs';
const file = (source, name = 'reference.srt') => ({ name, mimeType: 'text/plain', buffer: Buffer.from(source) });
const source = '9\n00:00:03,001 --> 00:00:04,234\n后文\n\n2\n00:00:00,001 --> 00:00:00,600\n<b>参考甲</b> &lt;script&gt;\n\n3\n00:00:00,600 --> 00:00:01,200\n参考乙\n\n4\n00:00:01,200 --> 00:00:02,000\n参考丙';
const panel = page => page.locator('[data-reference-subtitles]');
const upload = async (settings, value) => {
  await settings.getByLabel('选择参考 SRT', { exact: true }).setInputFiles(file(value));
  const written = settings.waitForResponse(r => r.url().endsWith('/reference') && r.request().method() === 'PUT');
  await button(settings, '上传参考字幕').click();
  return written;
};

test('project reference settings refresh preserves subtitle draft media selection history and follows real playback clocks', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await login(page, fixtures.workspacePath, fixtures.organizer);
  await verifyVideo(page);
  await expect(panel(page)).toHaveCount(0);
  await text(page).fill('未保存的正式正文');
  const selectedId = await rows(page).first().getAttribute('data-cue-id');
  const before = await readProject(page);
  const video = await page.locator('video').elementHandle();
  await expect(page.locator('.ass-preview-status')).toHaveAttribute('data-phase', 'ready');
  const preview = await page.locator('.ass-preview-canvas').elementHandle();
  const videoSize = await page.locator('.video-stage').boundingBox();
  const upperSize = await page.locator('.workbench').boundingBox();
  const listSize = await page.locator('.cue-list').boundingBox();
  const settings = await context.newPage();
  await settings.goto(fixtures.workspacePath.replace('/workspace', '/settings'));
  await expect(settings.getByText('尚无参考字幕。', { exact: true })).toBeVisible();
  await upload(settings, source);
  await expect(settings.getByRole('status')).toContainText('参考字幕已保存');
  const stored = await readProject(page);
  expect(stored.revision).toBe(before.revision); expect(stored.document).toEqual(before.document);
  expect(stored.reference.cues[0].start_ms).toBe(3001);
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(panel(page).locator('[data-reference-current]')).toHaveText(['参考甲 <script>', '参考乙', '参考丙']);
  await expect(text(page)).toHaveValue('未保存的正式正文');
  expect(await video.evaluate(node => node === document.querySelector('video'))).toBe(true);
  expect(await preview.evaluate(node => node === document.querySelector('.ass-preview-canvas'))).toBe(true);
  // Reference uses the media column; a tight height budget may shrink the video.
  const referenceVideoSize = await page.locator('.video-stage').boundingBox();
  expect(referenceVideoSize.width).toBeLessThanOrEqual(videoSize.width);
  expect(referenceVideoSize.width / referenceVideoSize.height).toBeCloseTo(16 / 9, 2);
  expect(await page.locator('.workbench').boundingBox()).toEqual(upperSize);
  expect(await page.locator('.cue-list').boundingBox()).toEqual(listSize);
  await expect(page.locator('.media-panel [data-reference-subtitles]')).toHaveCount(1);
  await expect(page.locator('.cue-editor [data-reference-subtitles]')).toHaveCount(0);
  expect(await rows(page).first().getAttribute('data-cue-id')).toBe(selectedId);
  await expect(panel(page).locator('script')).toHaveCount(0);
  // A real DOM selection can be copied with normal browser shortcuts.
  await panel(page).locator('.reference-content').focus();
  await panel(page).locator('[data-reference-current]').first().evaluate(node => {
    const range = document.createRange(); range.selectNodeContents(node);
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
  });
  await page.keyboard.press('Meta+c');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('参考甲 <script>');
  await text(page).focus();
  await button(page, '收起参考字幕').click();
  await expect(text(page)).toBeFocused();
  await expect(panel(page).locator('.reference-content')).toHaveCount(0);
  await button(page, '展开参考字幕').click();
  // Set playback at a known point through the actual video clock.
  await page.locator('video').evaluate(video => { video.currentTime = 3.15; return video.play(); });
  await expect(panel(page).locator('[data-reference-current]')).toHaveText(['后文']);
  await page.locator('video').evaluate(video => video.pause());
  await expect(panel(page).locator('[data-reference-current]')).toHaveText(['参考甲 <script>', '参考乙', '参考丙']);
  // Independent audition leaves video at 3.15+ but runs through the selected 0–2s range.
  const videoTime = await video.evaluate(node => node.currentTime);
  await page.locator('main.editor-workbench').focus();
  await page.keyboard.press('Space');
  await expect.poll(() => panel(page).locator('[data-reference-current]').allTextContents()).toEqual(['参考乙']);
  expect(Math.abs(await video.evaluate(node => node.currentTime) - videoTime)).toBeLessThan(.1);
  await expect(panel(page).locator('[data-reference-current]')).toHaveText(['参考甲 <script>', '参考乙', '参考丙']);
  // Failed replacement and stale reference CAS retain both old reference and settings inputs.
  await settings.bringToFront();
  await settings.getByLabel('项目名称', { exact: true }).fill('保留设置草稿');
  await upload(settings, 'bad');
  await expect(settings.getByRole('alert')).toContainText('字幕块');
  await expect(settings.getByLabel('项目名称', { exact: true })).toHaveValue('保留设置草稿');
  expect((await readProject(page)).reference).toEqual(stored.reference);
  await upload(settings, source.replace('参考甲', '新版参考'));
  await expect(settings.getByRole('status')).toContainText('参考字幕已保存');
  await page.bringToFront(); await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(panel(page).locator('[data-reference-current]').first()).toHaveText('新版参考 <script>');
  await expect(text(page)).toHaveValue('未保存的正式正文');
  await page.locator('main.editor-workbench').focus(); await page.keyboard.press('Control+z');
  await expect(text(page)).toHaveValue('甲乙');
  await page.keyboard.press('Control+Shift+z'); await expect(text(page)).toHaveValue('未保存的正式正文');
  // Long preceding context scrolls internally to reveal the current match.
  await settings.bringToFront();
  expect((await upload(settings, source.replace('参考丙', '很长的上下文'.repeat(1000)))).status()).toBe(200);
  await page.bringToFront(); await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(panel(page).locator('[data-reference-current]').last()).toContainText('很长的上下文');
  await page.locator('video').evaluate(video => { video.currentTime = 3.15; return video.play(); });
  await expect(panel(page).locator('[data-reference-current]')).toHaveText(['后文']);
  await expect.poll(() => panel(page).locator('.reference-content').evaluate(node => node.scrollTop)).toBeGreaterThan(100);
  expect(await panel(page).evaluate(node => {
    const current = node.querySelector('[data-reference-current]').getBoundingClientRect();
    const scroll = node.querySelector('.reference-content').getBoundingClientRect();
    return current.top >= scroll.top && current.bottom <= scroll.bottom;
  })).toBe(true);
  await page.locator('video').evaluate(video => video.pause());
  await panel(page).locator('.reference-content').evaluate(node => { node.scrollTop = 80; });
  const observed = page.waitForResponse(r => new URL(r.url()).pathname === fixtures.projectPath && r.request().method() === 'GET');
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); expect((await observed).status()).toBe(200);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await panel(page).locator('.reference-content').evaluate(node => node.scrollTop)).toBe(80);
  // Reference adapts to its column; existing divider keeps the same video node.
  await page.getByRole('separator', { name: '调整视频区域大小', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  expect(await video.evaluate(node => node === document.querySelector('video'))).toBe(true);
  await page.setViewportSize({ width: 1100, height: 620 });
  await expect(panel(page)).toBeVisible();
  expect(await panel(page).evaluate(node => {
    const reference = node.getBoundingClientRect(), media = node.closest('.media-panel').getBoundingClientRect();
    const transport = document.querySelector('.transport').getBoundingClientRect();
    const editor = document.querySelector('.cue-editor').getBoundingClientRect();
    const input = document.querySelector('.subtitle-input textarea').getBoundingClientRect();
    return reference.top >= transport.bottom && reference.bottom <= media.bottom + 1
      && input.top >= editor.top && input.bottom <= editor.bottom + 1;
  })).toBe(true);
  await page.setViewportSize({ width: 700, height: 700 });
  await text(page).scrollIntoViewIfNeeded(); await expect(text(page)).toBeEditable();
  await page.screenshot({ path: test.info().outputPath('reference-narrow.png') });
  await settings.bringToFront();
  const cleared = settings.waitForResponse(r => r.url().endsWith('/reference') && r.request().method() === 'PUT');
  await button(settings, '清除参考字幕').click();
  expect((await cleared).status()).toBe(200);
  await expect(settings.getByText('尚无参考字幕。', { exact: true })).toBeVisible();
  await page.bringToFront(); await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(panel(page)).toHaveCount(0);
  await expect(text(page)).toHaveValue('未保存的正式正文');
  await button(page, '保存项目').scrollIntoViewIfNeeded(); await button(page, '保存项目').click();
  await expect(button(page, '保存项目')).toBeDisabled();
  const saved = await readProject(page);
  expect(saved.document.cues[0].text).toBe('未保存的正式正文'); expect(saved.revision).toBe(before.revision + 1);
  expect(saved.reference.cues).toBeNull();
 });

test('project reference optional creation validates atomically and English short layout has a read only reference', async ({ page }) => {
  await login(page, '/projects', fixtures.organizer);
  await button(page, '新建项目').click();
  const dialog = page.getByRole('dialog', { name: '新建项目', exact: true });
  await dialog.getByLabel('项目名称', { exact: true }).fill('参考创建');
  await dialog.getByLabel('基准视频', { exact: true }).setInputFiles(fixtures.video);
  await expect(dialog.getByText(/完整校验通过/)).toBeVisible();
  await dialog.getByLabel('选择参考 SRT', { exact: true }).setInputFiles(file('bad'));
  await button(dialog, '创建并打开').click();
  await expect(dialog.getByRole('alert')).toContainText('字幕块');
  await expect(dialog.getByLabel('项目名称', { exact: true })).toHaveValue('参考创建');
  await dialog.getByLabel('选择参考 SRT', { exact: true }).setInputFiles(file(source));
  await button(dialog, '创建并打开').click();
  await expect(dialog).toHaveCount(0);
  await expect(panel(page).locator('[data-reference-current]')).toHaveText(['参考甲 <script>', '参考乙', '参考丙']);
  const path = '/api' + new URL(page.url()).pathname.replace('/workspace', '');
  const created = await readProject(page, path);
  expect(created.document.cues).toEqual([{ id: expect.any(String), start_ms: 0, end_ms: 2000,
    text: '', style_id: created.document.styles[0].id }]);
  expect(created.reference.cues).toHaveLength(4);
  await request(page.context(), '/api/me/settings', 'PATCH', { language_preference: 'en' });
  await page.reload();
  await page.setViewportSize({ width: 1100, height: 620 });
  // Project position now restores the selected default cue, including its applied interval.
  await expect(page.locator('.row-number[aria-pressed="true"]')).toHaveText('1');
  await expect(panel(page).locator('[data-reference-current]')).toHaveText(['参考甲 <script>', '参考乙', '参考丙']);
  await expect(panel(page).getByText('No reference matches the current interval', { exact: true })).toHaveCount(0);
  await expect(panel(page).getByText('参考甲 <script>', { exact: true })).toBeVisible();
  await expect(panel(page).locator('textarea,input,[contenteditable]')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('reference-short-en.png') });
 });

test('project reference stale reads cannot override revocation and local navigation hides project reference', async ({ page, browser }) => {
  const adminContext = await browser.newContext({ locale: 'zh-CN', baseURL: 'http://127.0.0.1:5199' });
  const admin = await adminContext.newPage();
  await login(admin, fixtures.workspacePath.replace('/workspace', '/settings'), fixtures.organizer);
  expect((await request(adminContext, fixtures.projectPath + '/reference', 'PUT', { version: 1, source })).status()).toBe(200);
  await login(page, fixtures.workspacePath);
  await verifyVideo(page);
  await expect(panel(page).locator('[data-reference-current]')).toHaveCount(3);
  const video = await page.locator('video').elementHandle();
  await text(page).fill('撤权保留正文');
  let releaseOld, captured;
  const oldCaptured = new Promise(resolve => { captured = resolve; });
  const hold = new Promise(resolve => { releaseOld = resolve; });
  let intercept = true;
  await page.route(`**${fixtures.projectPath}`, async route => {
    if (route.request().method() !== 'GET' || !intercept) return route.continue();
    intercept = false;
    const response = await route.fetch(); captured(); await hold;
    await route.fulfill({ response });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await oldCaptured;
  const orgPath = fixtures.projectPath.split('/projects/')[0];
  const members = await (await request(adminContext, orgPath + '/members')).json();
  const membership = members.members.find(value => value.username === fixtures.username);
  expect(membership).toBeTruthy();
  expect((await request(adminContext, orgPath + '/members/' + membership.id, 'DELETE', {})).status()).toBe(200);
  const denied = page.waitForResponse(r => new URL(r.url()).pathname === fixtures.projectPath && r.status() === 403);
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await denied;
  await expect(panel(page)).toHaveCount(0);
  await expect(text(page)).toHaveValue('撤权保留正文');
  const returned = page.waitForResponse(r => new URL(r.url()).pathname === fixtures.projectPath && r.status() === 200);
  releaseOld(); await returned;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(panel(page)).toHaveCount(0);
  expect(await video.evaluate(node => node.isConnected)).toBe(true);
  expect((await request(adminContext, orgPath + '/members', 'POST', { username: fixtures.username })).status()).toBe(200);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(panel(page).locator('[data-reference-current]')).toHaveCount(3);
  await expect(text(page)).toHaveValue('撤权保留正文');
  await page.locator('main.editor-workbench').focus(); await page.keyboard.press('Control+z');
  await expect(text(page)).toHaveValue('甲乙');
  // Same-document departure to local editor has no project reference.
  await page.getByRole('link', { name: 'CueRelay', exact: true }).click();
  const local = page.getByRole('link', { name: '本地工作区', exact: true });
  const localHref = await local.getAttribute('href');
  await page.evaluate(path => { history.pushState(null, '', path); window.dispatchEvent(new PopStateEvent('popstate')); }, localHref);
  await expect(page.locator('main.editor-workbench:visible')).toHaveCount(1);
  await expect(page.locator('main.editor-workbench:visible [data-reference-subtitles]')).toHaveCount(0);
  await adminContext.close();
});
