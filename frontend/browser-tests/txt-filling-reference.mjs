// Real App, Web Audio, IndexedDB and codec with synthetic media and isolated HTTP; no database writes.
import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { createTxtFillingHarness } from './txt-filling-fixture.mjs';

const { browser, fixture, origin, videoFile, button, rows, rowButton, upload, selectText } = await createTxtFillingHarness();
try {
  const f = await fixture(), { page } = f;
  f.state.project.reference = { version: 1, cues: [
    { start_ms: 1000, end_ms: 2000, text: 'REFERENCE EARLY' },
    { start_ms: 4000, end_ms: 5000, text: 'REFERENCE LATE' },
    // Enough unrelated context to verify repeated target clicks resume following after browsing.
    ...Array.from({ length: 60 }, (_, index) => ({ start_ms: 8000 + index * 1000, end_ms: 9000 + index * 1000, text: `Context ${index}` })),
  ] };
  await page.goto(origin + '/organizations/1/projects/7/workspace');
  await expect(rows(page)).toHaveCount(4);
  await page.getByLabel('导入本地视频', { exact: true }).setInputFiles(videoFile);
  await rowButton(page, 'new-early').click();
  const time = page.getByRole('textbox', { name: '入点', exact: true });
  await time.fill('0:00:01.23');
  const current = page.locator('[data-reference-current]');
  await expect(current).toHaveText('REFERENCE EARLY');
  await button(page, '填轴模式').click(); await upload(page, '第一句，第二句');
  await rowButton(page, 'new-late').click();
  await expect(page.locator('.txt-filling-target')).toContainText('0:00:04.00');
  await expect(current).toHaveText('REFERENCE LATE');
  console.log('manual TXT target follows applied interval without applying ordinary timing');

  const content = page.locator('.reference-content');
  await content.evaluate(node => { node.scrollTop = node.scrollHeight; node.dispatchEvent(new Event('scroll')); });
  await expect(current).toHaveCount(0); // The current match is outside the mounted window.
  await rowButton(page, 'new-late').click();
  await expect(current).toHaveText('REFERENCE LATE');
  await expect(current).toBeInViewport();
  console.log('repeated TXT target click resumes reference following');

  // Keep video paused at the ordinary selection, then use the independent audio clock.
  const videoTime = await page.locator('video').evaluate(video => video.currentTime);
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.__audio.starts)).toBeGreaterThan(0);
  await expect(page.locator('[data-txt-filling]')).toHaveAttribute('data-audition-phase', 'playing');
  await expect(current).toHaveText('REFERENCE LATE');
  await expect(page.locator('[data-txt-filling]')).toHaveAttribute('data-audition-phase', 'finished');
  await expect(current).toHaveText('REFERENCE LATE');
  assert.equal(await page.locator('video').evaluate(video => video.currentTime), videoTime);
  console.log('audition completion returns to TXT target rather than ordinary selection');

  await rowButton(page, 'new-tied').click();
  await expect(current).toHaveText('REFERENCE EARLY');
  await selectText(page, '第一句'); await page.keyboard.press('g');
  await expect(page.locator('[data-cue-id="new-tied"] .cue-text')).toHaveText('第一句');
  await expect(page.locator('.txt-filling-target')).toContainText('0:00:04.00');
  await expect(current).toHaveText('REFERENCE LATE');
  await button(page, '退出填轴模式').click();
  await expect(current).toHaveText('REFERENCE EARLY');
  await expect(time).toHaveValue('0:00:01.23');
  await expect(page.locator('[data-cue-id="new-early"]')).toHaveAttribute('aria-selected', 'true');
  assert.deepEqual(f.errors, []);
  await f.context.close();
  console.log('G advances reference context; exit restores ordinary selection and raw timing');
} finally { await browser.close(); }
