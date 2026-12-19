import { expect, test, type Page } from '@playwright/test';

async function choose(page: Page, name: string) {
  await page.getByRole('button', { name: '外観設定', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '外観設定' });
  await panel.getByText(name, { exact: true }).click();
  await expect(panel.getByRole('radio', { name })).toBeChecked();
  await panel.getByRole('button', { name: '外観設定を閉じる' }).click();
}

test('theme is local, keeps paused positions and search, and survives reload and login navigation', async ({ page }) => {
  await page.goto('/preview/home');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-theme', 'light');
  await page.getByText('動きを止める').click();
  await page.getByLabel('キーワード').fill('Python');
  const orb = page.locator('.topic-orb');
  await expect(orb).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const box = (await orb.boundingBox())!;
  await page.mouse.move(box.x + box.width/2, box.y + box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width/2 + 80, box.y + box.height/2 + 20, { steps: 6 });
  await page.mouse.up();
  const moved = await orb.boundingBox();
  expect(moved!.x).toBeGreaterThan(box.x + 50);
  const movedCenter = { x: moved!.x + moved!.width / 2, y: moved!.y + moved!.height / 2 };
  const calls: string[] = [];
  page.on('request', req => { if (req.url().includes('/api/')) calls.push(req.url()); });
  await choose(page, 'ダークモード');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByLabel('キーワード')).toHaveValue('Python');
  const themed = (await orb.boundingBox())!;
  expect(Math.hypot(themed.x + themed.width / 2 - movedCenter.x, themed.y + themed.height / 2 - movedCenter.y))
    .toBeLessThan(8);
  expect(calls).toEqual([]);
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.goto('/login');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => localStorage.setItem('koko-theme', 'invalid'));
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', 'light');
});

test('rainbow motion can stop independently, reduced motion and returning to light disable effects', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/preview/home');
  await choose(page, 'ドパガキモード');
  const orb = page.locator('.topic-orb').first();
  const ring = () => orb.evaluate(el => getComputedStyle(el, '::after').animationName);
  await expect.poll(ring).toBe('prism-spin');
  await orb.press('Enter');
  await expect(page.locator('dialog.topic-room')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '外観設定', exact: true }).click();
  const toggle = page.getByRole('checkbox', { name: 'テーマのアニメーション' });
  await toggle.uncheck();
  await expect.poll(ring).toBe('none');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dopagaki');
  await toggle.check();
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(ring).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await choose(page, 'ライトモード');
  await expect.poll(ring).toBe('none');
  expect(await page.evaluate(() => localStorage.getItem('koko-theme'))).toBe('light');
});

test('keeps post draft and supports the mobile drawer and profile settings', async ({ page }) => {
  await page.goto('/preview/home');
  await page.getByText('＋ 投稿する').click();
  await page.getByLabel(/^本文/).fill('入力を保持');
  await choose(page, 'ダークモード');
  await expect(page.getByLabel(/^本文/)).toHaveValue('入力を保持');
  await page.setViewportSize({ width: 375, height: 667 });
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await choose(page, 'ドパガキモード');
  await page.getByRole('link', { name: '設定', exact: true }).click();
  await page.getByRole('main').getByText('ライトモード', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('storage failure leaves the active page usable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Storage.prototype, 'setItem', { value() { throw new Error('disabled'); } });
  });
  await page.goto('/preview/home');
  await choose(page, 'ダークモード');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a theme change from another tab preserves an open conversation and its reply', async ({ page, context }) => {
  await page.goto('/preview/home');
  await page.locator('.topic-orb').first().press('Enter');
  await page.locator('dialog.topic-room .room-card-open').first().click();
  const reply = page.getByLabel(/^返信本文/);
  await reply.fill('書きかけの返信');
  const settings = await context.newPage();
  await settings.goto('/preview/home?account=/settings');
  await settings.getByRole('main').getByText('ドパガキモード', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dopagaki');
  await expect(reply).toHaveValue('書きかけの返信');
  await settings.close();
  await page.getByRole('button', { name: '返信を送信' }).click();
  await expect(page.getByText('書きかけの返信', { exact: true })).toBeVisible();
});
