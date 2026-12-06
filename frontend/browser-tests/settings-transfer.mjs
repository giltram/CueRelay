// UI integration with isolated HTTP fixtures; backend transactions have separate PostgreSQL tests.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect } from 'playwright/test';
import { uiDocument } from './ass-codec.mjs';

const baseURL = process.env.SETTINGS_TRANSFER_URL || 'http://127.0.0.1:5173';
const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-settings-transfer-ui-'));
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true });
const context = await browser.newContext({ baseURL, locale: 'zh-CN', viewport: { width: 1440, height: 950 }, acceptDownloads: true });
context.setDefaultTimeout(10000);
const qc = JSON.parse(readFileSync(new URL('../../shared/qc-rules.json', import.meta.url))).enabled;
const schema = JSON.parse(readFileSync(new URL('../../shared/qc-rules.json', import.meta.url)));
const rules = { enabled: qc, thresholds: schema.thresholds, leftoverKeywords: schema.leftoverKeywords, punctuationPairs: schema.punctuationPairs };
const permissions = JSON.parse(readFileSync(new URL('../../shared/member-permissions.json', import.meta.url)));
const user = { id: 1, username: 'transfer-fixture', is_dev: false };
const organization = { id: 72, name: '测试组织', role: 'organizer', can_manage: true };
let settings = { language_preference: 'system', handbook_seen: true, audio_display_mode: 'spectrum', show_keyframes: true, show_video_keyframes: true, mouse_sets_cue_boundary: true, shortcut_overrides: {} };
let project = { id: 5, organization_id: 72, name: '项目', description: '保持说明', status: 'active', revision: 1,
  document: uiDocument(['Default']), media: { sha256: 'a'.repeat(64), size: 100, duration_ms: 5000 },
  reference: { version: 1, cues: null }, speaker_rules: { version: 1, rules: [] }, qc_rules: { version: 1, rules },
  updated_at: '2026-12-05T00:00:00Z', created_at: '2026-12-05T00:00:00Z', updated_by: user };
let failApply = false, ambiguousGlossary = false;
let projectReadGate = null, failProjectRead = false;
const metadataWrites = [];
const writes = [], unexpected = [], errors = [], reads = [];
const scopeFor = path => path.startsWith('/me/') ? 'personal' : path.includes('/projects/') ? 'project' : 'organization';
function bundle(scope) {
  const sections = scope === 'personal' ? {
    display: { audio_display_mode: settings.audio_display_mode, show_keyframes: true, show_video_keyframes: true },
    shortcuts: { shortcut_overrides: {}, mouse_sets_cue_boundary: true }, language: { language_preference: 'system' },
  } : scope === 'organization' ? { qc: rules, templates: [], permissions } : { qc: rules, styles: [{ name: 'Default', fields: project.document.styles[0].fields }] };
  return { format: 'cuerelay-settings', version: 1, scope, exported_at: '2026-12-05T00:00:00Z', sections: structuredClone(sections) };
}
context.on('page', tab => tab.on('pageerror', error => errors.push(String(error))));
await context.route('**/api/**', async route => {
  const req = route.request(), path = new URL(req.url()).pathname.slice(4), method = req.method();
  const reply = json => route.fulfill({ json });
  const failure = (status, code, message) => route.fulfill({ status, json: { error: { code, message } } });
  if (method === 'GET') reads.push(path);
  if (path === '/auth/session') return reply({ user });
  if (path === '/organizations') return reply({ organizations: [organization] });
  if (path === '/me/settings') {
    if (method === 'PATCH') {
      const changes = req.postDataJSON();
      if ('language_preference' in changes) return failure(503, 'unavailable', '语言保存失败。');
      settings = { ...settings, ...changes };
    }
    return reply(settings);
  }
  if (path === '/ass/empty') return reply({ document: uiDocument(['Default']) });
  if (path.endsWith('/settings-transfer/export')) return reply({ bundle: bundle(scopeFor(path)) });
  if (path.endsWith('/settings-transfer/preview')) {
    const body = req.postDataJSON();
    if (body.bundle.scope !== scopeFor(path)) return failure(400, 'invalid_request', '请选择与当前设置页类型相同的设置文件。');
    return reply({ token: 'preview-proof', sections: Object.keys(body.bundle.sections).map(key => ({ key, allowed: !(key === 'glossary' && ambiguousGlossary),
      ...(key === 'glossary' ? { added: 0, updated: 1, unchanged: 0, creates_project_copy: scopeFor(path) === 'project',
        ...(ambiguousGlossary ? { conflicting_originals: ['Sakura'] } : {}) }
        : key === 'styles' || key === 'templates' ? { added: 1, updated: 1, unchanged: 0 } : { changed: true }) })) });
  }
  if (path.endsWith('/settings-transfer/apply')) {
    const body = req.postDataJSON(); writes.push({ path, body });
    if (failApply) return failure(409, 'settings_transfer_conflict', '设置已变化或预览已过期，请重新选择文件并核对后导入。');
    const personal = scopeFor(path) === 'personal' ? Object.assign({}, ...body.sections.map(key => body.bundle.sections[key])) : null;
    if (personal) settings = { ...settings, ...personal };
    if (body.sections.includes('styles')) project = { ...project, revision: project.revision + 1 };
    return reply({ sections: body.sections, personal });
  }
  if (path.endsWith('/members')) return reply({ members: [] });
  if (path.endsWith('/member-permissions')) return reply({ permissions, revision: 1 });
  if (path.endsWith('/style-templates')) return reply({ templates: [] });
  if (path.endsWith('/qc-rules')) return reply({ qc_rules: { version: 1, rules } });
  if (path.endsWith('/speaker-rules')) return reply({ speaker_rules: { version: 1, rules: [] } });
  if (path.endsWith('/glossary')) return reply({ association_version: 1, table: null, uses_organization_default: true,
    archived: false, entries: [], total: 0, page: 1, has_more: false, empty: true });
  if (path === '/organizations/72/projects/5') {
    if (method === 'PATCH') {
      const body = req.postDataJSON(); metadataWrites.push(body);
      if (body.revision !== project.revision) return failure(409, 'revision_conflict', '项目已更新。');
      project = { ...project, ...body, revision: project.revision + 1 };
    } else {
      const gate = projectReadGate; projectReadGate = null;
      const snapshot = gate?.snapshotAtStart ? structuredClone(project) : null;
      if (gate) { gate.started(); await gate.pending; }
      if (failProjectRead) { failProjectRead = false; return failure(503, 'unavailable', '项目刷新失败。'); }
      if (snapshot) return reply({ project: snapshot });
    }
    return reply({ project });
  }
  unexpected.push(`${method} ${path}`); return route.abort();
});
const page = await context.newPage();
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const upload = async value => {
  await page.locator('input[type=file][accept=".json,application/json"]').setInputFiles({
    name: '设置.json', mimeType: 'application/json', buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)),
  });
};
const dialog = () => page.getByRole('dialog', { name: '导入设置', exact: true });
function delayProjectRead({ snapshotAtStart = false } = {}) {
  let started, release;
  const waiting = new Promise(resolve => { started = resolve; });
  const pending = new Promise(resolve => { release = resolve; });
  projectReadGate = { started, pending, snapshotAtStart };
  return { waiting, release };
}
async function releaseProjectRead(gate) {
  const received = page.waitForResponse(response => response.url().endsWith('/api/organizations/72/projects/5')
    && response.request().method() === 'GET');
  gate.release();
  await (await received).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function importQc() {
  const incoming = bundle('project'); incoming.sections = { qc: rules };
  await upload(incoming); await button(dialog(), '确认导入').click();
  await dialog().waitFor({ state: 'hidden' });
}
try {
  await page.goto('/settings');
  await button(page, '导出设置').waitFor();
  await page.getByLabel('音频显示模式', { exact: true }).selectOption('waveform');
  await page.getByLabel('提交并下一条绑定', { exact: true }).fill('Shift+KeyT');
  await page.getByLabel('旧密码', { exact: true }).fill('keep-password-draft');
  const download = page.waitForEvent('download');
  await button(page, '导出设置').click();
  const file = await download;
  assert.match(file.suggestedFilename(), /^cuerelay-personal-settings-.*\.json$/);
  const exported = JSON.parse(readFileSync(await file.path()));
  assert.equal(exported.sections.display.audio_display_mode, 'spectrum');
  assert(!JSON.stringify(exported).includes('password'));
  assert.equal(writes.length, 0);
  await upload('{');
  await page.getByRole('alert').filter({ hasText: '设置文件格式无效' }).waitFor();
  const personal = bundle('personal'); personal.sections.display.audio_display_mode = 'waveform';
  await upload(personal); await dialog().waitFor();
  await dialog().getByRole('checkbox', { name: '快捷键与鼠标操作', exact: true }).uncheck();
  await dialog().getByRole('checkbox', { name: '语言', exact: true }).uncheck();
  assert.equal(writes.length, 0);
  failApply = true;
  await button(dialog(), '确认导入').click();
  await dialog().getByRole('alert').waitFor();
  assert(await dialog().getByRole('checkbox', { name: '显示偏好', exact: true }).isChecked());
  assert.equal(writes.length, 1);
  await button(dialog(), '取消').click(); failApply = false;
  await upload(personal); await dialog().waitFor();
  await dialog().getByRole('checkbox', { name: '快捷键与鼠标操作', exact: true }).uncheck();
  await dialog().getByRole('checkbox', { name: '语言', exact: true }).uncheck();
  await button(dialog(), '确认导入').click();
  await page.getByRole('status').filter({ hasText: '设置已导入。' }).waitFor();
  assert.deepEqual(writes.at(-1).body.sections, ['display']);
  assert.equal(writes.at(-1).body.token, 'preview-proof');
  assert.equal(await page.getByLabel('音频显示模式', { exact: true }).inputValue(), 'waveform');
  assert.equal(await page.getByLabel('提交并下一条绑定', { exact: true }).inputValue(), 'Shift+KeyT');
  assert.equal(await page.getByLabel('旧密码', { exact: true }).inputValue(), 'keep-password-draft');
  console.log('PASS personal: saved export, invalid file, selective import, conflict retention, unrelated drafts preserved');
  await page.getByLabel('界面语言', { exact: true }).selectOption('en');
  await page.getByRole('alert').filter({ hasText: '语言保存失败' }).waitFor();
  const languageFile = bundle('personal'); languageFile.sections.language.language_preference = 'zh-CN';
  await upload(languageFile);
  const englishDialog = page.getByRole('dialog', { name: 'Import settings', exact: true });
  await englishDialog.waitFor();
  await englishDialog.getByRole('checkbox', { name: 'Display preferences', exact: true }).uncheck();
  await englishDialog.getByRole('checkbox', { name: 'Keyboard and mouse controls', exact: true }).uncheck();
  await button(englishDialog, 'Confirm import').click();
  await page.getByRole('status').filter({ hasText: '设置已导入。' }).waitFor();
  assert.equal(await page.getByLabel('界面语言', { exact: true }).inputValue(), 'zh-CN');
  console.log('PASS personal language import replaces a failed optimistic language choice');

  await page.goto('/organizations/72/settings/personal');
  const importedPersonal = bundle('personal');
  importedPersonal.sections = {
    display: { audio_display_mode: 'waveform', show_keyframes: false, show_video_keyframes: false },
    shortcuts: { shortcut_overrides: { commit: ['Shift+KeyT'] }, mouse_sets_cue_boundary: false },
  };
  await upload(importedPersonal); await button(dialog(), '确认导入').click();
  const audioMode = page.getByLabel('音频显示模式', { exact: true });
  const audioKeyframes = page.getByRole('checkbox', { name: '显示音频关键帧并吸附', exact: true });
  const videoKeyframes = page.getByRole('checkbox', { name: '显示视频进度条关键帧', exact: true });
  const mouseBoundary = page.getByRole('checkbox', { name: '鼠标点击设置字幕边界', exact: true });
  const commitBinding = page.getByLabel('提交并下一条绑定', { exact: true });
  await expect(audioMode).toHaveValue('waveform');
  await expect(audioKeyframes).not.toBeChecked(); await expect(videoKeyframes).not.toBeChecked();
  await expect(mouseBoundary).not.toBeChecked(); await expect(commitBinding).toHaveValue('Shift+KeyT');
  await audioMode.selectOption('spectrum'); await audioKeyframes.check(); await videoKeyframes.check();
  await button(page, '保存显示设置').click(); await expect(button(page, '保存显示设置')).toBeEnabled();
  await mouseBoundary.check(); await commitBinding.fill('Shift+KeyR');
  await button(page, '保存快捷键').click(); await expect(button(page, '保存快捷键')).toBeEnabled();
  assert.equal(settings.audio_display_mode, 'spectrum');
  assert.equal(settings.show_keyframes, true); assert.equal(settings.show_video_keyframes, true);
  assert.equal(settings.mouse_sets_cue_boundary, true); assert.deepEqual(settings.shortcut_overrides, { commit: ['Shift+KeyR'] });
  await page.locator('.settings-nav').getByRole('link', { name: '组织设置', exact: true }).click();
  await page.locator('.settings-nav').getByRole('link', { name: '个人设置', exact: true }).click();
  await expect(audioMode).toHaveValue('spectrum');
  await expect(audioKeyframes).toBeChecked(); await expect(videoKeyframes).toBeChecked();
  await expect(mouseBoundary).toBeChecked(); await expect(commitBinding).toHaveValue('Shift+KeyR');
  // A fresh import still updates this form after the previous event was consumed.
  await upload(importedPersonal); await button(dialog(), '确认导入').click();
  await expect(audioMode).toHaveValue('waveform'); await expect(commitBinding).toHaveValue('Shift+KeyT');
  console.log('PASS personal imported fields are consumed once; later saves survive section remount and a fresh import still applies');


  await page.goto('/organizations/72/settings/organization');
  await button(page, '导入设置').waitFor();
  await upload(bundle('personal'));
  await page.getByRole('alert').filter({ hasText: '类型相同' }).waitFor();
  await upload(bundle('organization')); await dialog().waitFor();
  assert.equal(await dialog().getByRole('checkbox', { name: '成员业务权限', exact: true }).isChecked(), false);
  await dialog().getByRole('checkbox', { name: '样式模板', exact: true }).uncheck();
  const templateReads = reads.filter(path => path.endsWith('/style-templates')).length;
  await button(dialog(), '确认导入').click();
  await page.getByRole('status').filter({ hasText: '设置已导入。' }).waitFor();
  assert.deepEqual(writes.at(-1).body.sections, ['qc']);
  assert.equal(reads.filter(path => path.endsWith('/style-templates')).length, templateReads);
  console.log('PASS organization: type check, permissions opt-in, only selected panel refreshes');
  const glossaryFile = bundle('organization');
  glossaryFile.sections.glossary = [{ original: 'Sakura', translation: '小樱', note: '导入备注', non_recommended: [] }];
  await upload(glossaryFile); await dialog().waitFor();
  await dialog().getByText('按原词匹配，覆盖译名、备注和非推荐写法；未提到的词条保留。', { exact: true }).waitFor();
  await dialog().getByRole('checkbox', { name: 'QC 规则', exact: true }).uncheck();
  await dialog().getByRole('checkbox', { name: '样式模板', exact: true }).uncheck();
  await button(dialog(), '确认导入').click();
  await page.getByRole('status').filter({ hasText: '设置已导入。' }).waitFor();
  assert.deepEqual(writes.at(-1).body.sections, ['glossary']);
  assert.equal(writes.at(-1).body.bundle.sections.glossary[0].translation, '小樱');
  ambiguousGlossary = true;
  await upload(glossaryFile); await dialog().waitFor();
  assert(await dialog().getByRole('checkbox', { name: '术语表', exact: true }).isDisabled());
  await dialog().getByText(/以下原词存在多个译名.*Sakura/).waitFor();
  assert(await dialog().getByRole('checkbox', { name: 'QC 规则', exact: true }).isEnabled());
  await button(dialog(), '取消').click(); ambiguousGlossary = false;
  console.log('PASS glossary: explicit overwrite help, selected request, ambiguous originals disabled without blocking other groups');


  await page.goto('/organizations/72/projects/5/settings');
  await page.getByLabel('项目名称', { exact: true }).fill('保留名称草稿');
  const projectFile = bundle('project'); projectFile.sections.glossary = glossaryFile.sections.glossary;
  await upload(projectFile); await dialog().waitFor();
  await dialog().getByText('导入后使用项目独立术语表，保留现有词条，不再跟随组织术语表更新。', { exact: true }).waitFor();
  assert(await dialog().getByText('新增 1 项，更新 1 项，0 项相同。', { exact: true }).isVisible());
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 950 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: join(artifacts, `import-${width}.png`), fullPage: true });
  }
  await button(dialog(), '确认导入').click();
  await page.getByRole('status').filter({ hasText: '设置已导入。' }).waitFor();
  assert.equal(await page.getByLabel('项目名称', { exact: true }).inputValue(), '保留名称草稿');

  // Capture the GET snapshot before the PATCH commits, then deliver it after
  // the successful save. Re-reading `project` on release would hide this race.
  for (const field of ['name', 'description']) {
    for (const editAfterSave of [false, true]) {
      await page.reload();
      const edited = page.getByLabel(field === 'name' ? '项目名称' : '项目说明', { exact: true });
      await expect(edited).toHaveValue(project[field]);
      const gate = delayProjectRead({ snapshotAtStart: true });
      await importQc(); await gate.waiting;
      const saved = `已保存-${field}-${editAfterSave}`, nextDraft = `继续编辑-${field}`;
      await edited.fill(saved);
      await button(page, '保存修改').click();
      await page.getByText('项目设置已保存。', { exact: true }).waitFor();
      await expect(edited).toHaveValue(saved); assert.equal(project[field], saved);
      const savedRevision = project.revision, writesBefore = metadataWrites.length;
      if (editAfterSave) await edited.fill(nextDraft);
      await releaseProjectRead(gate);
      await expect(edited).toHaveValue(editAfterSave ? nextDraft : saved);
      assert.equal(project[field], saved, 'Late GET must not change the saved server fixture');
      // A second save verifies the CAS baseline also stayed current, and a late
      // snapshot did not create a false metadata-review requirement.
      await button(page, '保存修改').click();
      await expect.poll(() => metadataWrites.length).toBe(writesBefore + 1);
      await page.getByText('项目设置已保存。', { exact: true }).waitFor();
      assert.equal(metadataWrites.at(-1).revision, savedRevision);
      assert.equal(project[field], editAfterSave ? nextDraft : saved);
    }
  }
  console.log('PASS late pre-save GET preserves saved name/description, newer drafts and the next save revision without false conflicts');

  // Both metadata fields must use the draft at GET completion, including edits
  // made after import starts. The pristine field proves the GET was adopted.
  for (const field of ['name', 'description']) {
    for (const timing of ['before', 'during']) {
      await page.reload();
      const edited = page.getByLabel(field === 'name' ? '项目名称' : '项目说明', { exact: true });
      const other = page.getByLabel(field === 'name' ? '项目说明' : '项目名称', { exact: true });
      await edited.waitFor();
      const local = `本地-${field}-${timing}`, remote = `远端-${field}-${timing}`;
      if (timing === 'before') await edited.fill(local);
      const gate = delayProjectRead();
      await importQc(); await gate.waiting;
      if (timing === 'during') await edited.fill(local);
      project = { ...project, [field]: remote, [field === 'name' ? 'description' : 'name']: `刷新标记-${field}-${timing}`, revision: project.revision + 1 };
      gate.release();
      await expect(other).toHaveValue(`刷新标记-${field}-${timing}`);
      await expect(edited).toHaveValue(local);
      const writesBefore = metadataWrites.length;
      await button(page, '保存修改').click();
      await page.getByRole('alert').filter({ hasText: '项目名称或说明已被其他操作更新' }).waitFor();
      assert.equal(metadataWrites.length, writesBefore); assert.equal(project[field], remote);
      await button(page, '刷新项目版本').click();
      await page.getByText(/当前服务器版本：/).waitFor();
      await expect(edited).toHaveValue(local);
      await button(page, '保存修改').click();
      await page.getByText('项目设置已保存。', { exact: true }).waitFor();
      assert.equal(metadataWrites.length, writesBefore + 1); assert.equal(project[field], local);
    }
  }
  console.log('PASS project imports preserve name/description drafts and block remote overwrites until explicit review');

  await page.reload(); await page.getByLabel('项目名称', { exact: true }).waitFor();
  const failedRead = delayProjectRead();
  await importQc(); await failedRead.waiting;
  await page.getByLabel('项目名称', { exact: true }).fill('刷新失败后的草稿');
  failProjectRead = true; failedRead.release();
  await page.getByRole('alert').filter({ hasText: '项目刷新失败。' }).waitFor();
  await button(page, '保存修改').click();
  await page.getByText('项目设置已保存。', { exact: true }).waitFor();
  assert.equal(project.name, '刷新失败后的草稿');

  // A revision-only change (styles) must not incorrectly block a metadata save.
  const cleanRead = delayProjectRead();
  await importQc(); await cleanRead.waiting;
  await page.getByLabel('项目说明', { exact: true }).fill('无远端冲突的说明草稿');
  project = { ...project, revision: project.revision + 1,
    document: { ...project.document, styles: [...project.document.styles, { ...project.document.styles[0], id: 'added-style', name: 'Imported' }] } };
  cleanRead.release();
  await page.getByText(/^共 2 个样式。/).waitFor();
  await button(page, '保存修改').click();
  await page.getByText('项目设置已保存。', { exact: true }).waitFor();
  assert.equal(project.description, '无远端冲突的说明草稿');
  console.log('PASS project refresh failure retains drafts and revision-only changes still allow conflict-free saves');
  project.status = 'archived'; await page.reload();
  await button(page, '导出设置').waitFor();
  assert(await button(page, '导入设置').isDisabled());
  assert(await button(page, '导出设置').isEnabled());
  console.log('PASS project: merge summary, desktop/mobile layout, metadata draft preserved, archived export only');
  assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
  console.log(JSON.stringify({ artifacts, writes: writes.length, errors, unexpected }));
} catch (error) {
  console.error(await page.locator('body').innerText());
  await page.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {});
  console.error('ARTIFACTS', artifacts);
  throw error;
} finally { await context.close(); await browser.close(); }
