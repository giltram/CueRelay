import assert from 'node:assert/strict';

/** Uses the real App/video/IndexedDB fixture from video-restore, without business DB writes. */
export async function checkProjectPosition({ page, project, open, checks }) {
  const originalDocument = project.document;
  const originalRevision = project.revision;
  const dialogs = [];
  const onDialog = dialog => dialogs.push(dialog.type());
  page.on('dialog', onDialog);
  const inspect = route => route.fulfill({ json: { issues: [] } });
  await page.route('**/api/ass/inspect', inspect);
  const key = `cuerelay:project-position:v1:1:1:1:${project.media.sha256}:${project.media.size}`;
  const leave = async () => {
    await page.goto(`${new URL(page.url()).origin}/organizations/1/projects`);
    await page.waitForFunction(() => !document.querySelector('video'));
  };
  const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const seed = value => page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), { key, value });
  const loaded = () => page.waitForFunction(() => document.querySelector('video')?.readyState >= 1
    && !document.querySelector('.video-stage .file-picker'));
  const position = () => page.locator('video').evaluate(video => ({ time: video.currentTime, paused: video.paused }));
  const restored = async (time, cue = 'new-position-240') => {
    await loaded();
    await page.waitForFunction(({ time, cue }) => {
      const video = document.querySelector('video');
      return video.paused && Math.abs(video.currentTime - time) < .03
        && document.querySelector(`tr[data-cue-id="${cue}"] .row-number`)?.getAttribute('aria-pressed') === 'true';
    }, { time, cue });
  };
  try {
    await leave();
    project.document = { ...originalDocument, cues: Array.from({ length: 300 }, (_, index) => ({
      id: `new-position-${index}`, start_ms: index * 5, end_ms: index * 5 + 100,
      style_id: originalDocument.styles[0].id, text: `位置 ${index + 1}`,
    })) };
    project.revision++;
    await seed({ selectedCueId: 'new-position-240', playbackMs: 2300 });
    await page.evaluate(() => sessionStorage.setItem('permission', 'prompt'));
    await open();
    const row = page.getByRole('button', { name: '选择第 241 行', exact: true });
    await row.waitFor();
    assert.equal(await row.getAttribute('aria-pressed'), 'true');
    const box = await row.boundingBox(), list = await page.locator('.table-scroll').boundingBox();
    assert(box && list && box.y >= list.y && box.y + box.height <= list.y + list.height + 1,
      'restored virtual row is visible without scrolling the page');
    await page.getByRole('button', { name: '重新授权视频', exact: true }).waitFor();
    assert.equal((await stored()).playbackMs, 2300, 'unloaded video does not overwrite saved clock');
    await page.getByRole('button', { name: '重新授权视频', exact: true }).click();
    await restored(2.3);
    assert.equal(await page.getByRole('textbox', { name: '入点', exact: true }).inputValue(), '0:00:01.20');
    checks.push('position: stable selection and virtual-table reveal restore before delayed authorization; verified video restores its independent clock paused');

    await page.locator('.table-scroll').evaluate(element => { element.scrollTop = 0; });
    await page.waitForFunction(() => document.querySelector('.table-scroll').scrollTop === 0);
    const qc = page.getByRole('button', { name: '字幕质量检查', exact: true });
    await qc.click(); await page.getByRole('button', { name: '重新检查', exact: true }).waitFor();
    await qc.click();
    await page.waitForFunction(() => document.querySelector('.table-scroll').scrollTop < 1);
    assert.equal(await row.count(), 0, 'QC toggles do not replay initial restoration into a manually scrolled table');

    await page.locator('video').evaluate(video => { video.currentTime = 2.1; });
    await page.waitForFunction(() => Math.abs(JSON.parse(localStorage.getItem(
      Object.keys(localStorage).find(key => key.startsWith('cuerelay:project-position:v1:1:1:1:')))).playbackMs - 2100) < 30);
    await page.locator('video').evaluate(video => video.play());
    await page.waitForFunction(() => document.querySelector('video').currentTime > 2.25);
    await page.reload(); await loaded();
    const afterPlay = await position();
    assert(afterPlay.paused && afterPlay.time >= 2.25 && afterPlay.time < 3);
    assert.equal(await row.getAttribute('aria-pressed'), 'true');
    checks.push('position: refreshing during playback captures the latest clock and reopens paused without seeking to the selected row start');

    await leave();
    project.document = { ...project.document, cues: [...project.document.cues].reverse() };
    project.revision++;
    await open(); await restored(afterPlay.time);
    assert.equal(await page.getByRole('button', { name: '选择第 241 行', exact: true }).getAttribute('aria-pressed'), 'true');
    await open(2);
    await page.waitForFunction(() => Boolean(document.querySelector('video')));
    assert.equal(await page.locator('.row-number[aria-pressed="true"]').count(), 0);
    await open(); await restored(afterPlay.time);
    checks.push('position: server revision/order changes preserve cue identity; opening another project does not reuse the position; returning restores it');

    await leave();
    project.document = { ...project.document, cues: project.document.cues.filter(cue => cue.id !== 'new-position-240') };
    project.revision++;
    await seed({ selectedCueId: 'new-position-240', playbackMs: 5000 });
    await open(); await loaded();
    await page.waitForFunction(() => document.querySelector('video').currentTime >= 2.99);
    assert.equal(await page.locator('.row-number[aria-pressed="true"]').count(), 0);
    assert((await position()).paused);
    checks.push('position: deleted cue clears selection and out-of-range clock clamps to actual video duration');

    await leave(); await seed({ selectedCueId: null, playbackMs: 0 });
    await open(); await loaded();
    assert.equal(await page.locator('.row-number[aria-pressed="true"]').count(), 0);
    assert.deepEqual(await position(), { time: 0, paused: true });
    await leave();
    await page.evaluate(key => localStorage.setItem(key, 'broken'), key);
    await open(); await loaded();
    assert.deepEqual(await position(), { time: 0, paused: true });
    checks.push('position: explicit no-selection/zero and malformed records safely reopen at a paused default');
    assert.deepEqual(dialogs, [], 'restoring position creates no unsaved-content confirmation');
  } finally {
    page.off('dialog', onDialog);
    await leave();
    project.document = originalDocument;
    project.revision = originalRevision;
    await page.evaluate(key => localStorage.removeItem(key), key);
    await open(); await loaded();
    await page.unroute('**/api/ass/inspect', inspect);
  }
}
