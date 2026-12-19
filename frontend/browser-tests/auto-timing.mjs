// VAD_HUMAN_WAV: official Silero v6.2 tests/data/test.wav, not redistributed.
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { uiDocument, codec } from './ass-codec.mjs';
import { unavailableAssPreview } from './ass-preview-fixture.mjs';
import { openLocalWorkspace } from './local-workspace.mjs';
const dir = mkdtempSync(join(tmpdir(), 'cuerelay-vad-'));
const speech = join(dir, 'speech.mp4'),
  silence = join(dir, 'silence.mp4');
assert(process.env.VAD_HUMAN_WAV, 'Set VAD_HUMAN_WAV to official Silero test.wav');
const encode = (audio, file) =>
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=s=160x90:r=10:d=25',
    ...audio,
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-c:a',
    'aac',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-t',
    '25',
    '-movflags',
    '+faststart',
    file,
  ]);
encode(['-i', process.env.VAD_HUMAN_WAV], speech);
encode(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'], silence);
const browser = await chromium.launch({
  channel: process.env.BROWSER_TEST_CHANNEL === 'bundled' ? undefined : 'chrome',
  headless: true,
});
const report = { browser: browser.version(), errors: [], external: [], uploads: [] };
try {
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });
  const empty = uiDocument(['Default']);
  await context.route('**/api/**', async (route) => {
    if (await unavailableAssPreview(route)) return;
    const path = new URL(route.request().url()).pathname;
    const fixtures = {
      '/api/auth/session': { user: { id: 1, username: 'vad-fixture', is_dev: false } },
      '/api/organizations': { organizations: [] },
      '/api/me/settings': { shortcut_overrides: {}, audio_display_mode: 'spectrum', show_auto_timing: true },
      '/api/ass/empty': { document: empty },
    };
    if (route.request().method() === 'GET' && fixtures[path]) await route.fulfill({ json: fixtures[path] });
    else await route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => report.errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('browser:', m.text());
  });
  page.on('request', (r) => {
    if (
      !r.url().startsWith('http://127.0.0.1:') &&
      !r.url().startsWith('blob:') &&
      !r.url().startsWith('data:')
    )
      report.external.push(r.url());
    if (['POST', 'PUT', 'PATCH'].includes(r.method()) && !new URL(r.url()).pathname.startsWith('/api/ass/'))
      report.uploads.push(r.url());
  });
  await openLocalWorkspace(page, process.env.VAD_URL || 'http://127.0.0.1:5187/');
  await page.getByLabel('导入本地视频').setInputFiles(speech);
  const count = () => page.locator('tr[data-cue-id]').count();
  const before = await count();
  report.initialRows = before;
  await page.evaluate(() => {
    window.__vadGaps = [];
    let last = performance.now();
    window.__vadTimer = setInterval(() => {
      const now = performance.now();
      window.__vadGaps.push(now - last);
      last = now;
    }, 16);
  });
  const t = performance.now();
  await page.getByRole('button', { name: '自动打空轴', exact: true }).click();
  const input = page.locator('textarea').first();
  const editStart = performance.now();
  await input.fill('保留已有文字');
  report.editLatencyMs = Math.round(performance.now() - editStart);
  await page.getByRole('button', { name: '应用空轴', exact: true }).waitFor();
  report.elapsedMs = Math.round(performance.now() - t);
  report.maxMainTimerGapMs = await page.evaluate(() => {
    clearInterval(window.__vadTimer);
    return Math.round(Math.max(...window.__vadGaps));
  });
  report.ready = await page.getByRole('status').allTextContents();
  await page.screenshot({ path: join(dir, 'ready.png') });
  const startTime = page.getByRole('textbox', { name: '入点', exact: true });
  const originalStart = await startTime.inputValue();
  await startTime.fill('0:00:00.10');
  assert(await page.getByRole('button', { name: '应用空轴', exact: true }).isDisabled());
  await startTime.fill(originalStart);
  await page.getByRole('button', { name: '应用空轴', exact: true }).click();
  report.afterRows = await count();
  assert(await page.locator('tr[data-cue-id]').evaluateAll(rows => rows.every(row => row.dataset.cueId.startsWith('new-'))));
  assert(report.afterRows > before);
  assert.equal(await input.inputValue(), '保留已有文字');
  await page.locator('main').focus();
  await page.keyboard.press('ControlOrMeta+z');
  assert.equal(await count(), before);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  assert.equal(await count(), report.afterRows);
  // TXT validates subtitle content through the real pure codec, without a server write.
  await page.route('**/api/ass/export', async route => {
    const result = codec('export', route.request().postDataJSON());
    await route.fulfill(result.status === 200 ? {status:200,body:result.body.text} : {status:result.status,json:result.body});
  });
  // Generated cues feed the existing TXT workflow and retain its assignment.
  await page.getByRole('button', { name: '选择第 2 行', exact: true }).click();
  await page.getByRole('button', { name: '填轴模式', exact: true }).click();
  await page
    .getByLabel('选择填轴 TXT', { exact: true })
    .setInputFiles({ name: 'text.txt', mimeType: 'text/plain', buffer: Buffer.from('自动空轴填入文字') });
  const txt = page.getByLabel('TXT 工作稿', { exact: true });
  await txt.waitFor();
  await txt.focus();
  await txt.evaluate((root) => {
    const range = document.createRange();
    range.selectNodeContents(root);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await page.keyboard.press('g');
  await page.getByText('已填 1 条', { exact: true }).waitFor();
  await page.getByRole('button', { name: '退出填轴模式', exact: true }).click();
  await page.getByRole('button', { name: '自动打空轴', exact: true }).click();
  await page.getByRole('button', { name: '应用空轴', exact: true }).waitFor();
  assert(await page.getByRole('button', { name: '应用空轴', exact: true }).isDisabled());
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '填轴模式', exact: true }).click();
  await page.getByText('已填 1 条', { exact: true }).waitFor();
  await page.getByRole('button', { name: '退出填轴模式', exact: true }).click();
  report.txt = 'generated cues accept TXT filling; repeat detection preserves its assignment';
  await page.getByRole('button', { name: '自动打空轴', exact: true }).click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.waitForTimeout(500);
  assert.equal(await count(), report.afterRows);
  await page.getByRole('button', { name: '自动打空轴', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(300);
  assert.equal(await page.getByRole('button', { name: '应用空轴', exact: true }).count(), 0);
  await page.close();
  const quiet = await context.newPage();
  await openLocalWorkspace(quiet, process.env.VAD_URL || 'http://127.0.0.1:5187/');
  await quiet.getByLabel('导入本地视频').setInputFiles(silence);
  await quiet.getByRole('button', { name: '自动打空轴', exact: true }).click();
  await quiet.getByRole('button', { name: '应用空轴', exact: true }).waitFor();
  assert(await quiet.getByRole('button', { name: '应用空轴', exact: true }).isDisabled());
  report.silence = await quiet.getByRole('status').allTextContents();
  await quiet.getByRole('button', { name: '取消', exact: true }).click();
  await quiet.route('**/vad/*.onnx', (route) => route.abort());
  await quiet.getByRole('button', { name: '自动打空轴', exact: true }).click();
  await quiet.getByText(/语音检测失败/).waitFor();
  assert.equal(await quiet.locator('tr[data-cue-id]').count(), 1);
  await quiet.getByRole('button', { name: '取消', exact: true }).click();
  report.failure = 'model fetch failure preserves cues and allows retry';

  // Real project media hashing and OPFS handle, isolated HTTP project fixture.
  const projectContext = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 1440, height: 1000 },
  });
  const bytes = readFileSync(speech);
  const project = {
    id: 1,
    organization_id: 1,
    name: 'VAD project',
    description: '',
    status: 'active',
    revision: 1,
    updated_at: '2026-12-19T00:00:00Z',
    created_at: '2026-12-19T00:00:00Z',
    updated_by: { username: 'vad' },
    archived_at: null,
    archived_by: null,
    media: {
      sha256: createHash('sha256').update(bytes).digest('hex'),
      size: bytes.length,
      duration_ms: 25000,
    },
    document: {
      ...empty,
      cues: [{ id: 'new-default', start_ms: 0, end_ms: 2000, text: '', style_id: empty.styles[0].id }],
    },
  };
  await projectContext.addInitScript(() => {
    FileSystemFileHandle.prototype.queryPermission = async () => 'granted';
    FileSystemFileHandle.prototype.requestPermission = async () => 'granted';
    window.showOpenFilePicker = async () => [
      await (await navigator.storage.getDirectory()).getFileHandle('video.mp4'),
    ];
  });
  await projectContext.route('**/api/**', async (route) => {
    if (await unavailableAssPreview(route)) return;
    const path = new URL(route.request().url()).pathname;
    const fixtures = {
      '/api/auth/session': { user: { id: 1, username: 'vad-project', is_dev: false } },
      '/api/organizations': {
        organizations: [{ id: 1, name: 'VAD org', role: 'organizer', can_manage: true }],
      },
      '/api/me/settings': { handbook_seen: true, shortcut_overrides: {}, audio_display_mode: 'spectrum', show_auto_timing: true },
      '/api/organizations/1/projects/1': { project },
      '/api/organizations/1/projects': { projects: [project], total: 1, page: 1, has_more: false },
      '/api/ass/empty': { document: empty },
    };
    if (route.request().method() === 'GET' && fixtures[path]) await route.fulfill({ json: fixtures[path] });
    else await route.abort();
  });
  const projectPage = await projectContext.newPage();
  projectPage.setDefaultTimeout(30000);
  const base = process.env.VAD_URL || 'http://127.0.0.1:5187/';
  await projectPage.goto(base + 'organizations/1/projects/1/workspace');
  assert(await projectPage.getByRole('button', { name: '自动打空轴', exact: true }).isDisabled());
  await projectPage.evaluate(async (base64) => {
    const handle = await (
      await navigator.storage.getDirectory()
    ).getFileHandle('video.mp4', { create: true });
    const writer = await handle.createWritable();
    await writer.write(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
    await writer.close();
  }, bytes.toString('base64'));
  await projectPage.getByRole('button', { name: '导入视频', exact: true }).click();
  await projectPage.getByRole('button', { name: '自动打空轴', exact: true }).click();
  await projectPage.getByRole('button', { name: '应用空轴', exact: true }).click();
  assert((await projectPage.locator('tr[data-cue-id]').count()) > 1);
  assert(await projectPage.getByRole('button', { name: '保存项目', exact: true }).isEnabled());
  report.project = 'verified media allows apply; save remains explicit';
  await projectPage.getByRole('button', { name: '自动打空轴', exact: true }).click();
  await projectPage.goto(base + 'organizations/1/projects');
  await projectPage.waitForTimeout(300);
  project.effective_permissions = { edit_subtitles: false };
  await projectPage.goto(base + 'organizations/1/projects/1/workspace');
  assert(await projectPage.getByRole('button', { name: '自动打空轴', exact: true }).isDisabled());
  assert.equal(await projectPage.getByRole('button', { name: '应用空轴', exact: true }).count(), 0);
  report.readOnlyAndSwitch = 'read-only disabled; project switch discards pending run';
  await projectContext.close();
  assert.equal(report.errors.length, 0);
  assert.equal(report.external.length, 0);
  assert.equal(report.uploads.length, 0);
  report.assetBytes = {
    model: readFileSync('public/vad/silero-v6.2.onnx').byteLength,
    wasm: readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm').byteLength,
  };
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ dir, ...report }, null, 2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  // Chrome can exit before its driver resolves close on this host.
  await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 5000))]);
}
process.exit(process.exitCode ?? 0);
