import { expect, test } from '@playwright/test';

test('home protects member posts', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'LoGeek ログイン' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('preview keeps bubbles during search and reset', async ({ page }) => {
  await page.goto('/preview/home');
  await page.getByText('動きを止める').click();
  await expect(page.getByText('動きを再開')).toBeVisible();
  await page.getByRole('button', { name: /夜の地図/ }).press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByLabel('タグ').fill('写真');
  await page.getByRole('button', { name: '検索', exact: true }).click();
  await expect(page.locator('.bubbles button')).toHaveCount(2);
  await expect(page.getByText('一覧表示')).toHaveCount(0);
  await page.getByText('検索を解除').click();
  await expect(page.locator('.bubbles button')).toHaveCount(6);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.getByRole('button', { name: /夜の地図/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
