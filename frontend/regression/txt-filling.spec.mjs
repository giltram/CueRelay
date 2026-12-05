import { test, expect, fixtures, button, login, request, readProject, settingsPath, verifyVideo, saveDocument } from './helpers.mjs';

const source = 'hero: 已经填入，继续填入';
const area = page => page.getByLabel('TXT 工作稿', { exact: true });
const row = (page, index) => button(page, `选择第 ${index} 行`);
async function selectSource(page, text) {
  // Deterministic native DOM selection; OS mouse/IME behavior remains in specialists.
  await area(page).evaluate((root, selected) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
    let node; while ((node = walker.nextNode())) nodes.push(node);
    const start = nodes.map(n => n.textContent).join('').indexOf(selected);
    if (start < 0) throw Error('TXT source absent: ' + selected);
    const locate = (offset, beginning) => {
      for (const n of nodes) {
        if (offset < n.length || !beginning && offset === n.length) return [n, offset];
        offset -= n.length;
      }
      throw Error('TXT selection out of range');
    };
    const [a, x] = locate(start, true), [b, y] = locate(start + selected.length, false);
    const range = document.createRange(); range.setStart(a, x); range.setEnd(b, y);
    root.focus(); getSelection().removeAllRanges(); getSelection().addRange(range);
  }, text);
  expect(await page.evaluate(() => getSelection().toString())).toBe(text);
}
async function drafts(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const opening = indexedDB.open('cuerelay-workspace-drafts', 1);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result, read = db.transaction('drafts').objectStore('drafts').getAll();
      read.onsuccess = () => { resolve(read.result); db.close(); };
      read.onerror = () => { reject(read.error); db.close(); };
    };
  }));
}
async function prepare(page) {
  await login(page, settingsPath);
  const mappings = page.getByRole('region', { name: 'TXT 角色样式映射', exact: true });
  await button(mappings, '添加映射规则').click();
  await page.getByLabel('角色 1 的别名', { exact: true }).fill('hero');
  await page.getByLabel('角色 1 的样式', { exact: true }).selectOption({ label: 'Emphasis' });
  await button(mappings, '保存映射规则').click();
  await expect(mappings.getByRole('status')).toBeVisible();
  await page.goto(fixtures.workspacePath); await verifyVideo(page);
  await button(page, '填轴模式').click();
  await page.getByLabel('选择填轴 TXT', { exact: true }).setInputFiles({ name: 'personal.txt', mimeType: 'text/plain', buffer: Buffer.from(source) });
  await selectSource(page, 'hero: 已经填入'); await page.keyboard.press('g');
  await expect(page.locator('.txt-filled')).toHaveCount(1);
  await expect(page.locator('tr[data-cue-id]').first()).toContainText('已经填入');
}

test('txt mapped fill saves to real project and resumes personal source after JSONB reload', async ({ page }) => {
  await prepare(page);
  await button(page, '退出填轴模式').click();
  const saved = await saveDocument(page, 1);
  expect(saved.document.cues[0].text).toBe('已经填入');
  expect(saved.document.styles.find(s => s.id === saved.document.cues[0].style_id).name).toBe('Emphasis');
  expect(JSON.stringify(saved.document)).not.toContain('继续填入');
  expect(JSON.stringify(saved.document)).not.toContain('personal.txt');
  await expect.poll(async () => (await drafts(page))[0]?.baseRevision).toBe(2);
  for (let index = 0; index < 2; index++) {
    await page.reload();
    await expect(button(page, '新 TXT 工作稿')).toBeVisible();
    await expect(button(page, '恢复草稿')).toHaveCount(0);
    await expect.poll(async () => (await drafts(page)).length).toBe(1);
    expect((await readProject(page)).document).toEqual(saved.document);
  }
  await verifyVideo(page); await button(page, '填轴模式').click();
  await expect(area(page)).toHaveText(source);
  await row(page, 1).click();
  await expect(button(page, '撤回填入')).toBeEnabled();
  await button(page, '撤回填入').click();
  await expect(page.locator('.txt-filled')).toHaveCount(0);
  await page.locator('main.editor-workbench').focus(); await page.keyboard.press('Control+z');
  await expect(page.locator('.txt-filled')).toHaveCount(1);
  await row(page, 2).click(); await selectSource(page, '继续填入'); await page.keyboard.press('g');
  await expect(page.locator('.txt-filled')).toHaveCount(2);
  expect((await readProject(page)).revision).toBe(2);
  await button(page, '退出填轴模式').click();
  const final = await saveDocument(page, 2);
  expect(final.document.cues.map(c => c.text)).toEqual(['已经填入', '继续填入', '已有译文']);
  expect(final.document.cues.slice(0, 2).map(c => c.style_id)).toEqual([saved.document.cues[0].style_id, saved.document.cues[0].style_id]);
});

test('txt real save conflict preserves source progress and remote subtitle snapshot', async ({ page, context }) => {
  await prepare(page);
  const original = await readProject(page), remote = structuredClone(original.document);
  remote.cues[2].text = '远端保留';
  expect((await request(context, `${fixtures.projectPath}/document`, 'PUT', { revision: 1, document: remote })).status()).toBe(200);
  await button(page, '退出填轴模式').click();
  const writing = page.waitForResponse(r => r.url().endsWith('/document') && r.request().method() === 'PUT');
  await button(page, '保存项目').click(); expect((await writing).status()).toBe(409);
  expect((await readProject(page)).document).toEqual(remote);
  await expect.poll(async () => (await drafts(page)).some(d => d.txtFilling?.targetIndex === 1 && d.document.cues[0].text === '已经填入')).toBe(true);
  await button(page, '填轴模式').click();
  await expect(area(page)).toHaveText(source);
  await expect(page.locator('.txt-filled')).toHaveCount(1);
});
