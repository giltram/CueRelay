// Exercise the production leave guard without a permanent project reload control.
export async function requestWorkspaceExit(page) {
  await page.getByRole('link', { name: 'CueRelay', exact: true }).click();
}

export async function discardAndReopenWorkspace(page) {
  const workspaceUrl = page.url();
  await requestWorkspaceExit(page);
  await page.getByRole('dialog').getByRole('button', { name: '明确放弃并继续', exact: true }).click();
  await page.waitForURL(url => url.href !== workspaceUrl);
  await page.goBack();
  await page.waitForURL(workspaceUrl);
}
