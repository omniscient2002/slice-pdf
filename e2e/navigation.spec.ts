import { test, expect } from '@playwright/test';

test('has title', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Slice/);
});

test('can navigate to split tool', async ({ page }) => {
  await page.goto('/');
  await page.click('[data-tool-id="split"]');
  await expect(page.getByRole('heading', { name: 'Split PDF', exact: true })).toBeVisible();
  await page.click('text=Back to Tools');
  await expect(page.locator('[data-tool-id="split"]')).toBeVisible();
});

test('can navigate to merge tool', async ({ page }) => {
  await page.goto('/');
  await page.click('[data-tool-id="merge"]');
  await expect(page.getByRole('heading', { name: 'Merge PDF', exact: true })).toBeVisible();
});
