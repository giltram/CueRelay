import { unavailableAssPreview } from './ass-preview-fixture.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export async function checkProjectSplits(browser, file, emptyDocument, splitOnBackend) {
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });
  const bytes = readFileSync(file);
  let project = {
    id: 1, organization_id: 1, name: '拆分快照夹具', description: '', status: 'active', revision: 1,
    created_at: '2026-10-24T00:00:00Z', updated_at: '2026-10-24T00:00:00Z', updated_by: { username: 'member' }, archived_by: null, archived_at: null,
    media: { sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length, duration_ms: 20000 },
    document: { ...emptyDocument, cues: [
      { id: 'new-empty', start_ms: 10000, end_ms: 16000, style_id: emptyDocument.styles[0].id, text: '' },
      { id: 'new-next', start_ms: 16000, end_ms: 18000, style_id: emptyDocument.styles[0].id, text: '后续保留' },
    ] },
  };
  const commands = [], errors = [], unexpected = [];
  let hold = false, release;
  await context.route('**/api/**', async route => {
    if (await unavailableAssPreview(route)) return;
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() === 'POST' && path === '/api/ass/split') {
      const split = request.postDataJSON(); commands.push(split);
      const result = splitOnBackend(split);
      if (hold) { hold = false; await new Promise(resolve => { release = resolve; }); }
      return route.fulfill({ status: result.status, json: result.body });
    }
    if (request.method() === 'PUT' && path.endsWith('/document')) {
      const data = request.postDataJSON();
      if (data.revision !== project.revision) return route.fulfill({ status: 409, json: { error: { code: 'project_conflict', message: '项目已被其他操作更新，请刷新后重试；当前输入已保留。' } } });
      project = { ...project, revision: project.revision + 1, document: data.document };
      return route.fulfill({ json: { project } });
    }
    const fixtures = {
      '/api/auth/session': { user: { id: 1, username: 'member', is_dev: false } },
      '/api/organizations': { organizations: [{ id: 1, name: '组', role: 'member', can_manage: false }] },
      '/api/me/settings': { audio_display_mode: 'spectrum', mouse_sets_cue_boundary: true,
        shortcut_overrides: { 'split-playhead': ['Ctrl+KeyB'], 'split-text': ['Ctrl+KeyT'] } },
      '/api/organizations/1/projects/1': { project },
    };
    if (request.method() === 'GET' && fixtures[path]) return route.fulfill({ json: fixtures[path] });
    unexpected.push(`${request.method()} ${path}`); await route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  try {
    await page.goto(new URL('/organizations/1/projects/1/workspace', process.env.EDITING_URL || 'http://127.0.0.1:5189').href);
    await page.getByLabel('导入本地视频').setInputFiles(file);
    await page.waitForFunction(() => !document.querySelector('.cue-editor fieldset')?.disabled);
    await page.getByRole('button', { name: '选择第 1 行', exact: true }).click();
    await page.locator('video').evaluate(video => { video.currentTime = 13; });
    await page.locator('.audio-stage').focus(); await page.keyboard.press('Control+b');
    await page.waitForFunction(() => document.querySelectorAll('.cue-list tbody tr').length === 3);
    assert.equal(project.revision, 1);
    assert.equal(commands.length, 1); assert.equal('revision' in commands[0], false);
    const save = page.getByRole('button', { name: '保存项目', exact: true });
    assert.equal(await save.isEnabled(), true);
    assert.equal(project.document.cues.length, 2);
    const remote = await context.newPage();
    await remote.goto(page.url());
    await remote.waitForFunction(() => document.querySelectorAll('.cue-list tbody tr').length === 2);
    assert((await remote.locator('.cue-list').innerText()).includes('后续保留'));
    await remote.close();
    const text = page.getByLabel('字幕中文文本');
    await text.fill('甲乙'); await text.evaluate(el => el.setSelectionRange(1, 1)); await text.press('Control+t');
    await page.waitForFunction(() => document.querySelectorAll('.cue-list tbody tr').length === 4);
    assert.equal(project.revision, 1); assert.equal(project.document.cues.length, 2);
    assert.equal(await text.inputValue(), '甲'); // Old split retains first-row selection.
    await save.click();
    await page.waitForFunction(() => document.querySelector('.file-actions button.primary')?.disabled);
    assert.equal(project.revision, 2);
    assert.deepEqual(project.document.cues.slice(0, 2).map(cue => cue.text), ['甲', '乙']);
    assert.equal(project.document.cues[3].text, '后续保留');
    // A remote write does not prevent local splits; the manual save protects CAS.
    project = { ...project, revision: 3, document: { ...project.document, cues: project.document.cues.map((cue, i) => i === 3 ? { ...cue, text: '别人编辑' } : cue) } };
    await text.fill('');
    await page.locator('video').evaluate(video => { video.currentTime = 10.5; });
    await page.locator('.audio-stage').focus(); await page.keyboard.press('Control+b');
    await page.waitForFunction(() => document.querySelectorAll('.cue-list tbody tr').length === 5);
    assert.equal(project.revision, 3); assert.equal(project.document.cues.length, 4);
    const localBefore = await page.locator('.cue-list').innerText();
    await save.click();
    await page.getByRole('alert').filter({ hasText: '项目已被其他操作更新' }).waitFor();
    assert.equal(await page.locator('.cue-list').innerText(), localBefore);
    assert.equal(await text.inputValue(), '');
    assert.equal(project.revision, 3); assert.equal(project.document.cues[3].text, '别人编辑');
    // Revocation during a held conversion invalidates its response, even if the
    // original document and row would otherwise still match.
    hold = true;
    await page.locator('video').evaluate(video => { video.currentTime = 10.2; });
    await page.locator('.audio-stage').focus(); await page.keyboard.press('Control+b');
    await page.waitForFunction(() => document.querySelector('textarea').matches(':disabled'));
    project = { ...project, effective_permissions: { edit_subtitles: false } };
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => !document.querySelector('.file-actions button.primary'));
    release();
    project = { ...project, effective_permissions: { edit_subtitles: true } };
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => !document.querySelector('.cue-editor fieldset')?.disabled);
    assert.equal(await page.locator('.cue-list').innerText(), localBefore);
    assert.equal(project.revision, 3);
    await page.locator('main.editor-workbench').focus(); await page.keyboard.press('Control+z');
    await page.waitForFunction(() => document.querySelectorAll('.cue-list tbody tr').length === 4);
    assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
    console.log('PASS project snapshot split: local transformations, unchanged remote snapshots, manual save and conflict preserves local draft');
  } finally { await context.close(); }
}
