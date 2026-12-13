import { expect, test } from '@playwright/test';

test('home page introduces the development environment', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /build the next thing/i })).toBeVisible();
  await expect(page.getByText('React + Vite')).toBeVisible();
});
