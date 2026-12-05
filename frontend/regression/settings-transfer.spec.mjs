import { readFile } from 'node:fs/promises';
import { test, expect, fixtures, button, login, request, readProject, organizationPath, settingsPath } from './helpers.mjs';

const dialog = page => page.getByRole('dialog', { name: '导入设置', exact: true });
async function exported(page) {
  const pending = page.waitForEvent('download');
  await button(page, '导出设置').click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8'));
}
async function upload(page, bundle) {
  await page.locator('input[type=file][accept=".json,application/json"]').setInputFiles({
    name: 'regression-settings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bundle)),
  });
  await expect(dialog(page)).toBeVisible();
}
async function apply(page, status = 200) {
  const pending = page.waitForResponse(r => r.url().endsWith('/settings-transfer/apply') && r.request().method() === 'POST');
  await button(dialog(page), '确认导入').click();
  expect((await pending).status()).toBe(status);
  if (status === 200) await expect(dialog(page)).toHaveCount(0);
}

test('settings transfer personal file selective import survives refresh and rejects stale preview', async ({ page, context }) => {
  await login(page);
  await expect(page.getByLabel('音频显示模式', { exact: true })).toHaveValue('spectrum');
  await page.getByLabel('音频显示模式', { exact: true }).selectOption('waveform');
  await page.getByLabel('旧密码', { exact: true }).fill('unselected-form-draft');
  const bundle = await exported(page);
  expect(bundle.scope).toBe('personal');
  expect(bundle.sections.display.audio_display_mode).toBe('spectrum');
  expect(JSON.stringify(bundle)).not.toMatch(/password|username|handbook_seen/);
  bundle.sections = { display: { ...bundle.sections.display, audio_display_mode: 'waveform', show_keyframes: false } };
  await upload(page, bundle);
  expect((await request(context, '/api/me/settings', 'PATCH', { show_video_keyframes: false })).status()).toBe(200);
  await apply(page, 409);
  await expect(dialog(page).getByRole('checkbox', { name: '显示偏好', exact: true })).toBeChecked();
  expect((await (await page.request.get('/api/me/settings')).json()).audio_display_mode).toBe('spectrum');
  await button(dialog(page), '取消').click();
  await upload(page, bundle); await apply(page);
  await expect(page.getByLabel('旧密码', { exact: true })).toHaveValue('unselected-form-draft');
  await page.reload();
  await expect(page.getByLabel('音频显示模式', { exact: true })).toHaveValue('waveform');
  const saved = await (await page.request.get('/api/me/settings')).json();
  expect(saved).toMatchObject({ audio_display_mode: 'waveform', show_keyframes: false, show_video_keyframes: true,
    shortcut_overrides: { 'split-text': ['Ctrl+KeyT'] }, language_preference: 'system' });
});

test('settings transfer organization file keeps permissions opt in and rejects atomic stale groups', async ({ page, context }) => {
  await login(page, `${organizationPath.slice(4)}/settings/organization`, fixtures.organizer);
  const bundle = await exported(page);
  bundle.sections = { qc: bundle.sections.qc, speakers: [{ aliases: ['hero'], style_name: 'Emphasis' }], permissions: bundle.sections.permissions };
  bundle.sections.qc.enabled['short-gap'] = true;
  bundle.sections.permissions.edit_subtitles = false;
  await upload(page, bundle);
  await expect(dialog(page).getByRole('checkbox', { name: '成员业务权限', exact: true })).not.toBeChecked();
  const before = await (await page.request.get(`${organizationPath}/qc-rules`)).json();
  const remote = structuredClone(before.qc_rules.rules); remote.enabled['repeated-space'] = true;
  expect((await request(context, `${organizationPath}/qc-rules`, 'PUT', { version: before.qc_rules.version, rules: remote })).status()).toBe(200);
  await apply(page, 409);
  expect((await (await page.request.get(`${organizationPath}/speaker-rules`)).json()).speaker_rules.rules).toEqual([]);
  await button(dialog(page), '取消').click();
  await upload(page, bundle); await apply(page);
  await page.reload();
  const result = await exported(page);
  expect(result.sections.qc.enabled['short-gap']).toBe(true);
  expect(result.sections.speakers).toEqual(bundle.sections.speakers);
  expect(result.sections.permissions.edit_subtitles).toBe(true);
  const project = await readProject(page);
  expect(project.revision).toBe(1);
  expect(project.speaker_rules.rules).toEqual([]);
  expect(project.qc_rules.rules.enabled['short-gap']).toBe(false);
});

test('settings transfer project file merges styles and forks glossary without changing subtitle identity', async ({ page }) => {
  await login(page, settingsPath, fixtures.organizer);
  const before = await readProject(page), bundle = await exported(page);
  bundle.sections = { styles: bundle.sections.styles, glossary: [{ original: 'Sakura', translation: '小樱', note: '回归', non_recommended: ['樱'] }] };
  bundle.sections.styles[0].fields.Fontsize = '42';
  bundle.sections.styles.push({ name: 'Imported', fields: structuredClone(bundle.sections.styles[0].fields) });
  await page.getByLabel('项目名称', { exact: true }).fill('unselected-name-draft');
  await upload(page, bundle);
  await expect(dialog(page)).toContainText('项目独立术语表');
  await apply(page);
  await expect(page.getByLabel('项目名称', { exact: true })).toHaveValue('unselected-name-draft');
  await page.reload();
  const after = await readProject(page);
  expect(after.name).toBe(before.name);
  expect(after.revision).toBe(2);
  expect(after.document.cues).toEqual(before.document.cues);
  expect(after.document.source).toEqual(before.document.source);
  expect(after.document.styles[0]).toEqual({ ...before.document.styles[0], fields: { ...before.document.styles[0].fields, Fontsize: '42' } });
  expect(after.document.styles.at(-1).name).toBe('Imported');
  const glossary = await (await page.request.get(`${fixtures.projectPath}/glossary`)).json();
  expect(glossary.uses_organization_default).toBe(false);
  expect(glossary.entries).toEqual(expect.arrayContaining([expect.objectContaining(bundle.sections.glossary[0])]));
  expect((await (await page.request.get(`${organizationPath}/glossary`)).json()).entries).toEqual([]);
});
