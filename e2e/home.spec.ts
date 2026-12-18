import { expect, test } from '@playwright/test';

test('dragging a bubble moves it without opening it, then clicking opens it', async ({ page }) => {
  await page.goto('/preview/home');
  await page.getByText('動きを止める').click();
  const bubble = page.locator('.bubbles button').first();
  await expect(bubble).toBeVisible();
  const before = (await bubble.boundingBox())!;
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 100, before.y + before.height / 2 + 70, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const after = (await bubble.boundingBox())!;
  expect(after.x - before.x).toBeGreaterThan(80);
  expect(after.y - before.y).toBeGreaterThan(50);
  await bubble.click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a touch swipe moves a bubble within the field and a tap still opens it', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 375, height: 800 } });
  await page.goto('/preview/home');
  await page.getByText('動きを止める').tap();
  const bubble = page.locator('.bubbles button').first();
  await expect(bubble).toBeVisible();
  await bubble.tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '閉じる' }).tap();
  await expect(page.getByRole('dialog', { name: '投稿詳細' })).toHaveCount(0);
  await bubble.scrollIntoViewIfNeeded();
  const before = (await bubble.boundingBox())!;
  const x = before.x + before.width / 2;
  const y = before.y + before.height / 2;
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 360, y: y + 90 }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const after = (await bubble.boundingBox())!;
  expect(after.x).toBeGreaterThan(before.x + 10);
  expect(after.x + after.width).toBeLessThanOrEqual(375);
  expect(after.y - before.y).toBeGreaterThan(70);
  await bubble.tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.close();
});

test('home protects member posts', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'LoGeek ログイン' })).toBeVisible();
  await expect(page.getByText('トップに戻る', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('preview keeps bubbles during search and reset', async ({ page }) => {
  await page.goto('/preview/home');
  await page.getByText('動きを止める').click();
  await expect(page.getByText('動きを再開')).toBeVisible();
  await page.getByRole('button', { name: /夜の地図/ }).press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '投稿詳細' })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'タグ' }).fill('写真');
  await page.getByRole('button', { name: '検索', exact: true }).click();
  await expect(page.locator('.bubbles button')).toHaveCount(2);
  await expect(page.getByText('一覧表示')).toHaveCount(0);
  await page.getByText('検索を解除').click();
  await expect(page.locator('.bubbles button')).toHaveCount(6);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.getByRole('button', { name: /夜の地図/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('preview navigation, sidebar and local posting stay in preview', async ({ page }) => {
  await page.goto('/preview/home');
  await page.getByRole('button', { name: 'サイドバーを折りたたむ' }).click();
  await expect(page.locator('aside')).toBeVisible();
  await expect(page.getByRole('link', { name: '投稿作成' })).toBeVisible();
  await expect(page.locator('aside')).toHaveCSS('width', '76px');
  await page.reload();
  await expect(page.locator('aside')).toHaveCSS('width', '76px');
  await page.getByRole('button', { name: 'サイドバーを展開' }).click();
  await expect(page.locator('aside')).toHaveCSS('width', '240px');
  await page.getByText('投稿作成', { exact: false }).click();
  await page.getByText('ホームに戻る').click();
  await expect(page).toHaveURL(/preview\/home$/);
  await page.getByText('＋ 投稿する').click();
  await page.getByLabel('本文').fill('プレビュー投稿の確認');
  await page.getByRole('button', { name: '投稿する', exact: true }).click();
  await expect(page.getByText('プレビュー投稿の確認')).toBeVisible();
  await expect(page).toHaveURL(/preview\/home$/);
});

test('mobile drawer closes on backdrop, swipe, Escape and navigation', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 375, height: 740 } });
  await page.goto('/preview/home');
  const menu = page.getByRole('button', { name: 'メニューを開く' });
  const drawer = page.getByRole('dialog', { name: 'メニュー' });
  await expect(page.locator('aside')).toBeHidden();
  const open = async () => {
    await menu.tap();
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('aside')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  };
  await open();
  await page.touchscreen.tap(365, 320);
  await expect(drawer).toBeHidden();
  await open();
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 230, y: 330 }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 40, y: 340 }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(drawer).toBeHidden();
  await open();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await open();
  await drawer.getByRole('link', { name: 'マイページ' }).tap();
  await expect(drawer).toBeHidden();
  await expect(page.getByText('プロフィールを編集')).toBeVisible();
  await open();
  await page.setViewportSize({ width: 1100, height: 740 });
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('aside')).toHaveCSS('width', '240px');
  await page.setViewportSize({ width: 375, height: 740 });
  await expect(page.locator('aside')).toBeHidden();
  await page.close();
});
