import { expect, test } from '@playwright/test';

test('home shell renders brand', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'GharManager' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get started' })).toBeVisible();
});
