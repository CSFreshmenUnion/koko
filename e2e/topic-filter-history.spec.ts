import { test, expect } from '@playwright/test';

test('Back restores the selected filter and excludes solo topics', async ({ page }) => {
  await page.goto('/preview/home');
  const filter = page.getByLabel('絞り込み');
  await expect(page.getByRole('button',{name:/#読書/})).toBeVisible();
  await filter.selectOption('active');
  await expect(page.getByRole('button',{name:/#読書/})).toHaveCount(0);
  await page.getByRole('link',{name:'マイページ',exact:true}).click();
  await page.goBack();
  await expect(filter).toHaveValue('active');
  await expect(page.getByRole('button',{name:/#Python/})).toBeVisible();
  await expect(page.getByRole('button',{name:/#読書/})).toHaveCount(0);
});
