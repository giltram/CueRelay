// UI integration with isolated HTTP fixtures; backend transactions have separate PostgreSQL tests.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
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
    if (method === 'PATCH') return failure(503, 'unavailable', '语言保存失败。');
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
  if (path === '/organizations/72/projects/5') return reply({ project });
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
