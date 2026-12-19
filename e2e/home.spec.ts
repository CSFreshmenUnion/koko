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

test('touch scrolls over a bubble, drags by its handle and taps for details', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 800 } });
  await page.goto('/preview/home');
  await page.getByText('動きを止める').tap();
  const bubble = page.locator('.bubbles button').nth(2);
  await bubble.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const client = await page.context().newCDPSession(page);
  async function swipe(target: typeof bubble, dy: number) {
    const box = (await target.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy * i / 8 }] });
    }
    // Release at rest so momentum does not affect the next gesture.
    await page.waitForTimeout(150);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  const scroll = () => page.evaluate(() => window.scrollY);
  const start = await scroll();
  await swipe(bubble, -120);
  await expect.poll(scroll).toBeGreaterThan(start + 50);
  const down = await scroll();
  await swipe(bubble, 120);
  await expect.poll(scroll).toBeLessThan(down - 50);
  await expect(bubble).toHaveCSS('translate', '0px');
  const before = await scroll();
  const top = (await bubble.boundingBox())!.y;
  await swipe(bubble.locator('.bubble-handle'), 90);
  expect(await scroll()).toBe(before);
  expect((await bubble.boundingBox())!.y - top).toBeGreaterThan(70);
  await bubble.tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.close();
});

test('bubble pause and resume survive navigation and reload in this tab only', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/preview/home');
  const bubble = page.locator('.bubbles button').first();
  await page.getByText('動きを止める').click();
  await page.getByRole('link', { name: /マイページ/ }).click();
  await page.getByText('ホームに戻る').click();
  await expect(page.getByText('動きを再開')).toBeVisible();
  await expect(bubble).toHaveCSS('animation-play-state', 'paused');
  await page.reload();
  await expect(bubble).toHaveCSS('animation-play-state', 'paused');
  const other = await context.newPage();
  await other.emulateMedia({ reducedMotion: 'no-preference' });
  await other.goto('/preview/home');
  await expect(other.getByText('動きを止める')).toBeVisible();
  await other.close();
  await page.getByText('動きを再開').click();
  await page.getByText('＋ 投稿する').click();
  await page.goBack();
  await expect(page.getByText('動きを止める')).toBeVisible();
  await expect(bubble).toHaveCSS('animation-play-state', 'running');
  await page.reload();
  await expect(bubble).toHaveCSS('animation-play-state', 'running');
});

test('bubble motion follows OS changes without losing a manual pause', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/preview/home');
  const bubble = page.locator('.bubbles button').first();
  await expect(bubble).toHaveCSS('animation-name', 'none');
  await expect(page.getByText('OS設定で停止中')).toBeDisabled();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(bubble).toHaveCSS('animation-play-state', 'running');
  await page.getByText('動きを止める').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByText('OS設定で停止中')).toBeDisabled();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.getByText('動きを再開')).toBeEnabled();
  await expect(bubble).toHaveCSS('animation-play-state', 'paused');
});

test('reset moved community bubbles with keyboard, touch or a width change', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 375, height: 800 } });
  await page.goto('/preview/home');
  await page.getByText('動きを止める').tap();
  const tag = page.getByRole('searchbox', { name: 'タグ' });
  const bubbles = page.locator('.bubbles button');
  await expect(bubbles).toHaveCount(9);
  const posts = await bubbles.allTextContents();
  const reset = page.getByRole('button', { name: '配置を戻す' });
  async function overlap() {
    await bubbles.first().scrollIntoViewIfNeeded();
    const a = (await bubbles.first().boundingBox())!;
    const x = a.x + a.width / 2;
    await page.mouse.move(x, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(x + 30, a.y + a.height / 2 + 60, { steps: 8 });
    await page.mouse.up();
    await expect(bubbles.first()).not.toHaveCSS('translate', '0px');
  }
  async function aligned() {
    await expect(bubbles).toHaveText(posts);
    await expect(tag).toHaveValue('');
    await expect(page.getByText('動きを再開')).toBeVisible();
    for (const bubble of await bubbles.all()) await expect(bubble).toHaveCSS('translate', '0px');
  }
  await overlap();
  await reset.press('Enter');
  await aligned();
  await overlap();
  await reset.tap();
  await aligned();
  await overlap();
  await page.setViewportSize({ width: 1200, height: 800 });
  await aligned();
  await page.close();
});

test('home protects member posts', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'LoGeek ログイン' })).toBeVisible();
  await expect(page.getByText('トップに戻る', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('typed Python tags and the post tag button find the same two posts', async ({ page }) => {
  await page.goto('/preview/home');
  const input = page.getByRole('searchbox', { name: 'タグ' });
  const bubbles = page.locator('.bubbles button');
  const rows = page.getByRole('list', { name: '投稿一覧' }).getByRole('button');
  const checkResults = async () => {
    await expect(input).toHaveValue('Python');
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: 'Pythonで写真整理' })).toHaveCount(1);
    await expect(rows.filter({ hasText: 'もくもく会' })).toHaveCount(1);
  };
  for (const value of ['Python', '#Python', '  ＃Python  ']) {
    await input.fill(value);
    await page.getByRole('button', { name: '検索', exact: true }).click();
    await checkResults();
    await page.getByText('検索を解除').click();
    await expect(bubbles).toHaveCount(9);
  }
  await bubbles.filter({ hasText: 'Pythonで写真整理' }).press('Enter');
  await page.getByRole('button', { name: '#Python', exact: true }).click();
  await checkResults();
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
  await expect(page.getByRole('list', { name: '投稿一覧' }).getByRole('button')).toHaveCount(2);
  await expect(page.getByRole('group', { name: '表示形式' })).toHaveCount(0);
  await page.getByText('検索を解除').click();
  await expect(page.locator('.bubbles button')).toHaveCount(9);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.getByRole('button', { name: /夜の地図/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('preview profile editor fits a 375px mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/preview/home');
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('dialog', { name: 'メニュー' }).getByRole('link', { name: 'マイページ' }).click();
  await page.getByRole('button', { name: 'プロフィールを編集' }).click();
  await expect(page.getByRole('heading', { name: 'プロフィール編集' })).toBeVisible();
  await page.getByRole('button', { name: '＋ タグを追加' }).click();
  await expect(page.getByLabel('タグ名 2')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('preview navigation, sidebar and local posting stay in preview', async ({ page }) => {
  await page.goto('/preview/home');
  await page.getByRole('button', { name: 'サイドバーを折りたたむ' }).click();
  await expect(page.getByRole('button', { name: 'サイドバーを展開' })).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'サイドバーを展開' }).click();
  await page.getByText('投稿作成', { exact: false }).click();
  await page.getByText('ホームに戻る').click();
  await expect(page).toHaveURL(/preview\/home$/);
  await page.getByText('＋ 投稿する').click();
  await page.getByLabel('本文').fill('プレビュー投稿の確認');
  await page.getByRole('button', { name: '投稿する', exact: true }).click();
  await expect(page.getByText('プレビュー投稿の確認')).toBeVisible();
  await expect(page).toHaveURL(/preview\/home$/);
});
