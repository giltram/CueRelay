import { test, expect, fixtures, button, rows, text, openWorkspace, verifyVideo, readProject, saveDocument, request } from './helpers.mjs';
import { drafts } from './failure-helpers.mjs';

test('smart split stays local until one manual save and conflicts retain the complete draft', async ({ page, context }) => {
  await openWorkspace(page);
  const initial = await readProject(page), writes = [], transforms = [];
  page.on('request', r => {
    if (r.method() !== 'GET' && new URL(r.url()).pathname.startsWith(fixtures.projectPath)) writes.push(r);
    if (new URL(r.url()).pathname === '/api/ass/split') transforms.push(r.postDataJSON());
  });
  // Other unsaved edits must never ride along with a split write.
  await button(page, '选择第 2 行').click(); await text(page).fill('其他未保存编辑');
  await button(page, '选择第 1 行').click({ modifiers: ['ControlOrMeta'] });
  expect(await rows(page).and(page.locator('[aria-selected="true"]')).count()).toBe(2);
  await page.getByRole('textbox', { name: '入点', exact: true }).fill('0:00:00.80');
  const split = async (position, seconds) => {
    await page.locator('video').evaluate((v, t) => { v.pause(); v.currentTime = t; }, seconds);
    await text(page).focus(); await text(page).evaluate((el, p) => el.setSelectionRange(p, p), position);
    const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/ass/split');
    await page.keyboard.press('Control+Enter'); const result = await response;
    expect(result.status()).toBe(200); return (await result.json()).document;
  };
  await split(2, 2.2); await expect(rows(page)).toHaveCount(3);
  await expect(text(page)).toHaveValue('丙丁戊己');
  expect(await text(page).evaluate(el => el === document.activeElement && el.selectionStart === 0)).toBe(true);
  expect(await readProject(page)).toEqual(initial); expect(writes).toHaveLength(0);
  const final = await split(2, 3.4); await expect(rows(page)).toHaveCount(4);
  await expect(text(page)).toHaveValue('戊己');
  expect(transforms[0]).toMatchObject({ mode: 'smart', position: 2, split_at: 2200 });
  expect(final.cues.map(c => [c.start_ms,c.end_ms,c.text])).toEqual([[800,2200,'甲乙'],[2200,3400,'丙丁'],[3400,7000,'戊己'],[7000,8000,'其他未保存编辑']]);
  expect(await readProject(page)).toEqual(initial); expect(writes).toHaveLength(0);
  await expect.poll(() => drafts(page)).toMatchObject([{ baseRevision: 1, document: final }]);
  const finalIds = final.cues.map(c => c.id);
  await page.getByRole('main').focus(); await page.keyboard.press('Control+z'); await expect(rows(page)).toHaveCount(3);
  await expect(text(page)).toHaveValue('丙丁戊己');
  await page.keyboard.press('Control+Shift+z'); await expect(rows(page)).toHaveCount(4);
  expect(await rows(page).evaluateAll(rows => rows.map(r => r.dataset.cueId))).toEqual(finalIds);
  expect(await readProject(page)).toEqual(initial); expect(writes).toHaveLength(0);
  // Reload first reads the unchanged server snapshot; explicit draft recovery
  // restores the local split identities without any project write.
  await page.reload(); await expect(button(page, '恢复草稿')).toBeEnabled();
  await expect(rows(page)).toHaveCount(2);
  await button(page, '恢复草稿').click(); await expect(rows(page)).toHaveCount(4);
  expect(await rows(page).evaluateAll(rows => rows.map(r => r.dataset.cueId))).toEqual(finalIds);
  expect(await readProject(page)).toEqual(initial); expect(writes).toHaveLength(0);
  await verifyVideo(page);
  const saved = await saveDocument(page, 1); expect(writes).toHaveLength(1);
  expect(saved.document).toEqual(final); expect(saved.document.styles).toEqual(initial.document.styles);
  const exported = await request(context, '/api/ass/export', 'POST', { document: saved.document }); expect(exported.status()).toBe(200);
  const source = await exported.text();
  expect(source.match(/Emphasis,译者,0010,0020,0030,,/g)).toHaveLength(3);
  const imported = await request(context, '/api/ass/import', 'POST', { source }); expect(imported.status()).toBe(200);
  expect((await imported.json()).document.cues.map(c => c.text)).toEqual(final.cues.map(c => c.text));
  await page.reload(); await verifyVideo(page); await expect(rows(page)).toHaveCount(4);
  expect(await readProject(page)).toEqual(saved);
  // After reload, a remote save changes cues. Local smart splitting still works;
  // only Save project checks CAS, without accepting the conflicting revision.
  const remoteDoc = { ...saved.document, cues: saved.document.cues.map((c,i) => i === 3 ? { ...c, text: '远端正文' } : c) };
  const remote = await request(context, `${fixtures.projectPath}/document`, 'PUT', { revision: 2, document: remoteDoc });
  expect(remote.status()).toBe(200);
  await split(1, 1.4); await expect(rows(page)).toHaveCount(5);
  const before = await rows(page).evaluateAll(rows => rows.map(r => r.dataset.cueId));
  await expect.poll(() => drafts(page)).toMatchObject([{ baseRevision: 2 }]);
  const draft = await drafts(page);
  const conflict = page.waitForResponse(r => r.url().endsWith('/document') && r.status() === 409);
  await button(page, '保存项目').click(); await conflict;
  await expect(page.getByRole('alert')).toContainText('当前输入已保留');
  expect(await rows(page).evaluateAll(rows => rows.map(r => r.dataset.cueId))).toEqual(before);
  expect(await drafts(page)).toEqual(draft);
  expect((await readProject(page)).document).toEqual(remoteDoc);
});
