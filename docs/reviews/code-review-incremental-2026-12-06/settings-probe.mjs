import { createServer } from '/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot/frontend/node_modules/vite/dist/node/index.js';
import { expect } from '/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot/frontend/node_modules/playwright/test.mjs';
// UI integration with isolated HTTP fixtures; backend transactions have separate PostgreSQL tests.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot/frontend/node_modules/playwright/index.mjs';
import { uiDocument } from '/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot/frontend/browser-tests/ass-codec.mjs';

const server = await createServer({ root: '/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot/frontend', configFile: '/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot/frontend/vite.config.ts', envFile: false, cacheDir: '/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/probe-cache', server: {host:'127.0.0.1',port:53871,strictPort:true} }); await server.listen();
const baseURL = 'http://127.0.0.1:53871';
const artifacts = mkdtempSync(join(tmpdir(), 'cuerelay-settings-transfer-ui-'));
const browser = await chromium.launch({ channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome', headless: true });
const context = await browser.newContext({ baseURL, locale: 'zh-CN', viewport: { width: 1440, height: 950 }, acceptDownloads: true });
context.setDefaultTimeout(10000);
const qc = JSON.parse(readFileSync(new URL('../../shared/qc-rules.json', new URL('file:///var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot/frontend/browser-tests/settings-transfer.mjs')))).enabled;
const schema = JSON.parse(readFileSync(new URL('../../shared/qc-rules.json', new URL('file:///var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot/frontend/browser-tests/settings-transfer.mjs'))));
const rules = { enabled: qc, thresholds: schema.thresholds, leftoverKeywords: schema.leftoverKeywords, punctuationPairs: schema.punctuationPairs };
const permissions = JSON.parse(readFileSync(new URL('../../shared/member-permissions.json', new URL('file:///var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot/frontend/browser-tests/settings-transfer.mjs'))));
const user = { id: 1, username: 'transfer-fixture', is_dev: false };
const organization = { id: 72, name: '测试组织', role: 'organizer', can_manage: true };
let settings = { language_preference: 'system', handbook_seen: true, audio_display_mode: 'spectrum', show_keyframes: true, show_video_keyframes: true, mouse_sets_cue_boundary: true, shortcut_overrides: {} };
let project = { id: 5, organization_id: 72, name: '项目', description: '保持说明', status: 'active', revision: 1,
  document: uiDocument(['Default']), media: { sha256: 'a'.repeat(64), size: 100, duration_ms: 5000 },
  reference: { version: 1, cues: null }, speaker_rules: { version: 1, rules: [] }, qc_rules: { version: 1, rules },
  updated_at: '2026-12-05T00:00:00Z', created_at: '2026-12-05T00:00:00Z', updated_by: user };
let failApply = false, ambiguousGlossary = false; let delayProject=false, releaseProject, pendingProject; const metadataWrites=[];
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
    if (method === 'PATCH') { settings = {...settings,...req.postDataJSON()}; return reply(settings); }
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
    if (method === 'PATCH') { const body=req.postDataJSON(); metadataWrites.push(body); project={...project,...body,revision:project.revision+1}; return reply({project}); }
    if (delayProject) { delayProject=false; pendingProject=true; await new Promise(resolve=>releaseProject=resolve); }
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
try {
  await page.goto('/organizations/72/settings/personal');
  await button(page,'导入设置').waitFor();
  const personal=bundle('personal'); personal.sections={display:{audio_display_mode:'waveform',show_keyframes:false,show_video_keyframes:true}};
  await upload(personal); await button(dialog(),'确认导入').click();
  await expect(page.getByLabel('音频显示模式',{exact:true})).toHaveValue('waveform');
  await page.getByLabel('音频显示模式',{exact:true}).selectOption('spectrum');
  await button(page,'保存显示设置').click();
  await expect.poll(()=>settings.audio_display_mode).toBe('spectrum');
  await page.locator('.settings-nav').getByRole('link',{name:'组织设置',exact:true}).click();
  await page.locator('.settings-nav').getByRole('link',{name:'个人设置',exact:true}).click();
  await expect(page.getByLabel('音频显示模式',{exact:true})).toHaveValue('waveform');
  console.log('F1 reproduced',JSON.stringify({server:settings.audio_display_mode,ui:await page.getByLabel('音频显示模式',{exact:true}).inputValue()}));
  await page.screenshot({path:artifacts+'/stale-imported-display.png'});
  await page.goto('/organizations/72/projects/5/settings');
  await page.getByLabel('项目名称',{exact:true}).waitFor();
  const incoming=bundle('project'); incoming.sections={qc:rules};
  await upload(incoming); await dialog().waitFor();
  delayProject=true;
  await button(dialog(),'确认导入').click();
  await expect.poll(()=>pendingProject).toBe(true);
  await page.getByLabel('项目名称',{exact:true}).fill('本地新草稿');
  project={...project,name:'其他成员的新名称',revision:2};
  const refreshed=page.waitForResponse(r=>r.url().endsWith('/api/organizations/72/projects/5') && r.request().method()==='GET');
  releaseProject(); await (await refreshed).finished(); await page.evaluate(()=>new Promise(requestAnimationFrame));
  await expect.poll(()=>reads.filter(x=>x==='/organizations/72/projects/5').length).toBeGreaterThan(1);
  // Wait for the actual read to be adopted, without testing by a timing sleep.
  await page.getByLabel('项目名称',{exact:true}).blur();
  await expect(page.getByRole('button',{name:'保存修改',exact:true})).toBeEnabled();
  await page.waitForFunction(()=>document.querySelector('input[maxlength="100"]')?.value==='本地新草稿');
  await button(page,'保存修改').click();
  await expect.poll(()=>metadataWrites.length).toBe(1);
  console.log('F2 reproduced',JSON.stringify({write:metadataWrites[0],priorRemoteName:'其他成员的新名称',finalServerName:project.name}));
  console.log('errors',JSON.stringify(errors),'unexpected',JSON.stringify(unexpected),'artifacts',artifacts);
} finally { await context.close(); await browser.close(); await server.close(); }
