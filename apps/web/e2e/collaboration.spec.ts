import { test, expect } from '@playwright/test';

test('viewer can open a board but cannot access editing tools', async ({ page }) => {
  await page.goto('/e2e.html?role=viewer');

  await expect(page.getByText('You have view-only access. Editing is disabled.', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'E2E Collaboration Board' }),
  ).toBeVisible();

  await expect(page.getByRole('button', { name: 'Select' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Zoom' })).toBeVisible();
});

test('viewer role is displayed in the collaboration inspector', async ({ page }) => {
  await page.goto('/e2e.html?role=viewer');

  await page.getByRole('button', { name: 'People (1)' }).click();

  const dialog = page.getByRole('dialog', { name: 'Collaboration' });

  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Guest \(you\)/)).toBeVisible();
  await expect(dialog.getByText('Viewer')).toBeVisible();
  await expect(dialog.getByText('Your session')).toBeVisible();
});

test('editor role is displayed in the collaboration inspector', async ({ page }) => {
  await page.goto('/e2e.html?role=editor');

  await page.getByRole('button', { name: 'People (1)' }).click();

  const dialog = page.getByRole('dialog', { name: 'Collaboration' });

  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Editor')).toBeVisible();
});

test('viewer can open the share menu and copy the board link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/e2e.html?role=viewer');

  await page.getByRole('button', { name: 'Share' }).click();

  const dialog = page.getByRole('dialog', { name: 'Share board' });

  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Board link')).toHaveValue(
    'http://127.0.0.1:5173/board/e2e-board',
  );

  await dialog.getByRole('button', { name: 'Copy link' }).click();

  await expect(dialog.getByRole('status')).toHaveText('Link copied.');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe('http://127.0.0.1:5173/board/e2e-board');
});

test('viewer can export the board as SVG', async ({ page }) => {
  await page.goto('/e2e.html?role=viewer');

  await page.getByRole('button', { name: 'Export' }).click();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Export as SVG' }).click();

  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.svg$/);
});
