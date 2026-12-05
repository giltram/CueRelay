// Saved TXT resumes through the real App, IndexedDB and Web Locks; project HTTP is isolated.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { createTxtFillingHarness } from './txt-filling-fixture.mjs';

const { artifacts, browser, fixture, origin, videoFile, button, rows, rowButton, upload, selectText, area, readDrafts } = await createTxtFillingHarness();
const path = '/organizations/1/projects/7/workspace';
const projectRoute = '**/api/organizations/1/projects/7';
const input = page => page.getByRole('textbox', { name: '字幕中文文本', exact: true });
const restored = page => button(page, '新 TXT 工作稿');
const notice = page => page.locator('[data-workspace-drafts]');
const unsaved = page => page.evaluate(async () => (await import('/src/diagnostics/index.ts')).workspaceStatus().unsaved);
const checks = [];

async function savedProject(filling = true) {
  const f = await fixture(), { page } = f;
  await page.goto(origin + path);
  await expect(rows(page)).toHaveCount(4);
  await page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await rowButton(page, 'new-early').click();
  if (filling) {
    await button(page, '填轴模式').click(); await upload(page, '已经填入，继续填入');
    await selectText(page, '已经填入'); await page.keyboard.press('g');
    await expect(page.locator('.txt-filled')).toHaveCount(1);
    await button(page, '退出填轴模式').click();
  } else await input(page).fill('普通编辑');
  await button(page, '保存项目').click();
  await expect(button(page, '保存项目')).toBeDisabled();
  await expect.poll(() => f.saves.length).toBe(1);
  await expect.poll(async () => (await readDrafts(page)).length).toBe(filling ? 1 : 0);
  if (filling) {
    await expect.poll(async () => (await readDrafts(page))[0]?.baseRevision).toBe(2);
    const [draft] = await readDrafts(page);
    assert.deepEqual(draft.document, f.state.project.document);
    assert.equal(draft.timing, null);
    f.draftId = draft.id;
  }
  return f;
}

async function close(f, check) {
  assert.deepEqual(f.errors, []);
  await f.context.close(); checks.push(check); console.log(check);
}

// Hold the explicit revision check after the page's initial project load.
async function holdCheck(f) {
  const gate = Promise.withResolvers(); let requests = 0;
  await f.context.route(projectRoute, async route => {
    if (++requests === 2) gate.resolve(route);
    else await route.fallback();
  });
  await f.page.reload();
  return Promise.race([gate.promise, new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error('No automatic revision check')), 10000); timer.unref();
  })]);
}

try {
  const p = await savedProject();
  for (let i = 0; i < 2; i++) {
    await p.page.reload();
    await expect(restored(p.page)).toBeVisible();
    await expect(notice(p.page)).toHaveCount(0);
    await expect(p.page.locator('[data-txt-filling]')).toHaveCount(0);
    await expect(p.page.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('已经填入');
    // Project position restoration retains the selected cue independently of TXT recovery.
    await expect(rowButton(p.page, 'new-early')).toHaveAttribute('aria-pressed', 'true');
    await expect(input(p.page)).toHaveValue('已经填入');
    assert.equal(await unsaved(p.page), false);
    assert.equal((await readDrafts(p.page))[0].id, p.draftId);
    assert.equal((await readDrafts(p.page)).length, 1);
  }
  await p.page.screenshot({ path: join(artifacts, 'saved-reload.png'), fullPage: true });
  await p.page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await button(p.page, '填轴模式').click();
  await expect(area(p.page)).toHaveText('已经填入，继续填入');
  await expect(p.page.locator('.txt-filled')).toHaveText('已经填入');
  // Entering TXT follows the restored table selection; choose the next empty cue to continue.
  await rowButton(p.page, 'new-tied').click();
  await selectText(p.page, '继续填入'); await p.page.keyboard.press('g');
  await expect(p.page.locator('.txt-filled')).toHaveCount(2);
  await expect(p.page.locator('[data-cue-id="new-tied"] .cue-text')).toHaveText('继续填入');
  assert.equal(p.saves.length, 1); // Resuming never saves automatically.
  await close(p, 'saved TXT resumes without a prompt, duplicate records or selection changes');

  const reordered = await savedProject(), rp = reordered.page;
  const saved = reordered.state.project.document;
  reordered.state.project.document = JSON.parse(JSON.stringify(saved, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value));
  assert.deepEqual(reordered.state.project.document, saved);
  assert.notEqual(JSON.stringify(reordered.state.project.document), JSON.stringify(saved));
  await rp.reload(); await expect(restored(rp)).toBeVisible();
  await rp.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await rowButton(rp, 'new-early').click(); await button(rp, '填轴模式').click();
  await expect(button(rp, '撤回填入')).toBeVisible();
  await selectText(rp, '继续填入'); await rp.keyboard.press('g');
  await expect(rp.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('继续填入');
  await expect(rp.locator('.txt-filled')).toHaveCount(1);
  await rowButton(rp, 'new-early').click(); await button(rp, '撤回填入').click();
  await expect(rp.locator('[data-cue-id="new-early"] .cue-text')).toHaveText('（empty）');
  await expect(rp.locator('.txt-filled')).toHaveCount(0);
  assert.equal(reordered.saves.length, 1);
  await close(reordered, 'JSONB key reordering preserves saved TXT replacement and withdrawal after reload');

  const normal = await savedProject(false); await normal.page.reload();
  await expect(rows(normal.page)).toHaveCount(4);
  await expect(notice(normal.page)).toHaveCount(0);
  assert.equal((await readDrafts(normal.page)).length, 0);
  await close(normal, 'ordinary saved edits stay clean');

  for (const kind of ['text', 'timing', 'revision', 'document', 'multiple', 'readonly']) {
    const f = await savedProject();
    if (kind === 'text') {
      await input(f.page).fill('尚未保存的新修改');
      await expect.poll(async () => (await readDrafts(f.page))[0]?.document.cues.find(c => c.id === 'new-early').text).toBe('尚未保存的新修改');
    } else if (kind === 'timing') {
      await f.page.getByRole('textbox', { name: '入点', exact: true }).fill('0:');
      await expect.poll(async () => (await readDrafts(f.page))[0]?.timing?.startText).toBe('0:');
    } else if (kind === 'revision') f.state.project.revision++;
    else if (kind === 'document') {
      f.state.project.document = structuredClone(f.state.project.document);
      f.state.project.document.cues[0].text = '不同的服务器快照';
    } else if (kind === 'readonly') f.state.project.effective_permissions = { edit_subtitles: false };
    else {
      await f.page.evaluate(async () => {
        const { openDraftStore } = await import('/src/workspace-drafts/store.ts');
        const store = await openDraftStore(), [record] = await store.list('[1,1,7]');
        await store.write({ ...record, id: crypto.randomUUID(), tabId: crypto.randomUUID(), version: crypto.randomUUID() });
      });
    }
    await f.page.reload();
    await expect(notice(f.page)).toBeVisible();
    await expect(restored(f.page)).toHaveCount(0);
    if (kind === 'text' || kind === 'timing') await expect(notice(f.page)).toContainText('检测到未保存的本地修改');
    if (kind === 'multiple' || kind === 'readonly') await expect(notice(f.page)).toContainText('检测到本机填轴进度');
    if (kind === 'revision') await expect(notice(f.page)).toContainText('草稿与服务器版本不一致');
    assert.equal((await readDrafts(f.page)).length, kind === 'multiple' ? 2 : 1);
    await close(f, `${kind} keeps explicit draft recovery`);
  }

  const tabs = await savedProject();
  const other = await tabs.context.newPage(); await other.goto(origin + path);
  await expect(rows(other)).toHaveCount(4);
  await expect(restored(other)).toHaveCount(0); await expect(notice(other)).toHaveCount(0);
  await tabs.page.close(); await other.reload();
  await expect(restored(other)).toBeVisible();
  await expect(notice(other)).toHaveCount(0);
  assert.equal((await readDrafts(other))[0].id, tabs.draftId);
  await close(tabs, 'live tabs are isolated; a closed tab can transfer its saved TXT');

  for (const kind of ['failed', 'new-revision', 'edit', 'hidden']) {
    const f = await savedProject(), route = await holdCheck(f);
    if (kind === 'failed') await route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'fixture check failed' } } });
    else {
      if (kind === 'new-revision') f.state.project.revision++;
      if (kind === 'edit') {
        await f.page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
        await rowButton(f.page, 'new-early').click(); await input(f.page).fill('检查期间的新修改');
        // Autosave must remain live even while the network check is held indefinitely.
        await expect.poll(async () => (await readDrafts(f.page)).some(d => d.document.cues.some(c => c.text === '检查期间的新修改'))).toBe(true);
      }
      if (kind === 'hidden') {
        await f.page.evaluate(() => {
          Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      await route.fulfill({ json: { project: f.state.project } });
    }
    await expect(notice(f.page)).toBeVisible();
    await expect(restored(f.page)).toHaveCount(0);
    if (kind === 'new-revision') await expect(notice(f.page)).toContainText('草稿与服务器版本不一致');
    if (kind === 'edit') await expect(input(f.page)).toHaveValue('检查期间的新修改');
    assert((await readDrafts(f.page)).some(d => d.id === f.draftId && d.txtFilling));
    await close(f, `${kind} revision check preserves the candidate and current edits`);
  }
  console.log(JSON.stringify({ artifacts, checks }, null, 2));
} finally { await browser.close(); }
