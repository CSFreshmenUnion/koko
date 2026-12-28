import { expect, test, type Locator, type Page } from '@playwright/test';

async function waitForBoard(bubble: Locator) {
  await bubble.waitFor();
  await bubble.page().evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function expectMotion(bubble: Locator, moving: boolean) {
  await waitForBoard(bubble);
  const position = () => bubble.evaluate(el => [el.style.left, el.style.top]);
  const start = await position();
  if (moving) await expect.poll(position).not.toEqual(start);
  else {
    await bubble.page().waitForTimeout(200);
    expect(await position()).toEqual(start);
  }
}

async function useMobileTools(page: Page, action: (drawer: Locator) => Promise<void>, escapeToClose = false) {
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  const drawer = page.getByRole('dialog', { name: 'メニュー' });
  await action(drawer);
  if (escapeToClose) await page.keyboard.press('Escape');
  else await drawer.getByRole('button', { name: 'メニューを閉じる' }).click();
}

test('home tools live in the sidebar and remain reachable when collapsed or on mobile', async ({ page }) => {
  await page.goto('/preview/home');
  const sidebar = page.locator('#sidebar');
  await expect(sidebar.getByRole('heading', { name: 'ホーム' })).toBeVisible();
  await expect(sidebar.locator('[data-sidebar-tools] input[type=search]')).toHaveCount(2);
  await expect(sidebar.getByLabel('絞り込み')).toBeVisible();
  await expect(page.locator('main > header h1, main > form[role=search]')).toHaveCount(0);

  await page.getByRole('button', { name: 'サイドバーを折りたたむ' }).click();
  const revealTools = page.getByRole('button', { name: '検索・画面操作を表示' });
  await expect(revealTools).toBeVisible();
  await revealTools.click();
  await expect(sidebar.getByRole('searchbox', { name: 'キーワード' })).toBeFocused();

  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  const drawer = page.getByRole('dialog', { name: 'メニュー' });
  await expect(drawer.getByRole('searchbox', { name: 'キーワード' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: '全画面表示' })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByRole('dialog', { name: 'メニュー' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'サイドバーを折りたたむ' })).toBeEnabled();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole('button', { name: 'メニューを開く' })).toHaveAttribute('aria-expanded', 'false');
});

test('dragging a bubble moves it without opening it, then clicking opens it', async ({ page }) => {
  await page.goto('/preview/home');
  await page.getByLabel('絞り込み').selectOption('solo');
  await expect(page.locator('.topic-orb')).toHaveCount(1);
  await page.getByText('動きを止める').click();
  const bubble = page.locator('.topic-orb').first();
  await waitForBoard(bubble);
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

test('swiping a topic card advances without opening a different post', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/preview/home');
  await page.locator('.topic-orb').filter({ hasText: '#Python' }).click();
  const room = page.locator('dialog.topic-room');
  await expect(room).toBeVisible();
  const roomBox = (await room.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(roomBox.x).toBe(0);
  expect(roomBox.y).toBe(0);
  expect(roomBox.width).toBe(viewport.width);
  expect(roomBox.height).toBe(viewport.height);
  await expect(room.locator('.room-position')).toHaveText('1 / 2');
  const currentCard = room.locator('.room-card[data-place="current"] .room-card-open');
  const originalPost = await currentCard.innerText();
  const box = (await currentCard.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 100, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(room.locator('.room-position')).toHaveText('2 / 2');
  await expect(room.locator('.room-card[data-place="current"] .room-card-open')).not.toHaveText(originalPost);
  await expect(page.locator('dialog[aria-label="投稿詳細"]')).toHaveCount(0);
});

test('touch stops at a blocked topic without scrolling or opening details', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 800 } });
  await page.goto('/preview/home');
  await useMobileTools(page, async drawer => drawer.getByText('動きを止める').tap());
  const bubble = page.locator('.topic-orb').nth(2);
  await waitForBoard(bubble);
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
  const top = (await bubble.boundingBox())!.y;
  const target = (await page.locator('.topic-orb').first().boundingBox())!;
  await swipe(bubble, target.y - top);
  const moved = (await bubble.boundingBox())!;
  const neighbor = (await page.locator('.topic-orb').first().boundingBox())!;
  expect(moved.y).toBeLessThan(top);
  expect(moved.y - neighbor.y - neighbor.height).toBeGreaterThanOrEqual(16);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await bubble.tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.close();
});

test('stage margins hold during diagonal drags, floating, resizing and view changes', async ({ page }) => {
  await page.goto('/preview/home');
  const stage = page.locator('.topic-stage');
  const bubble = stage.locator('.topic-orb').first();
  await expect(bubble).toBeVisible();
  async function check() {
    const menu = page.getByRole('button', { name: 'メニューを開く' });
    if (await menu.isVisible()) {
      const box = (await menu.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual((await stage.boundingBox())!.y);
    }
    const ok = await stage.evaluate(el => {
      const box = el.getBoundingClientRect();
      const orbs = Array.from(el.querySelectorAll('button'), b => b.getBoundingClientRect());
      const controls = document.querySelectorAll('.sidebar-rail, .topic-header, .bubble-tools, main > form, .topic-board nav');
      return orbs.length > 0 && orbs.every((a, i) => {
        const margin = Math.min(a.left - box.left, a.top - box.top, box.right - a.right, box.bottom - a.bottom);
        return margin >= 20 && orbs.slice(0, i).every(b =>
          Math.hypot(a.x + a.width/2 - b.x - b.width/2, a.y + a.height/2 - b.y - b.height/2) >= (a.width + b.width)/2 + 16);
      }) && [...controls].every(node => {
        const rect = node.getBoundingClientRect();
        return rect.bottom <= box.top || rect.top >= box.bottom || rect.right <= box.left || rect.left >= box.right;
      });
    });
    expect(ok).toBe(true);
  }
  for (const width of [1240, 375, 820]) {
    await page.setViewportSize({ width, height: 740 });
    await expect.poll(() => stage.evaluate(el => el.clientWidth)).toBeLessThan(width);
    await page.waitForTimeout(300);
    await check();
    const rect = (await bubble.boundingBox())!;
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await page.mouse.down();
    for (const [x, y] of [[1, 1], [width - 1, 1], [width - 1, 739], [1, 739]]) {
      await page.mouse.move(x, y, { steps: 5 });
      await check();
    }
    await page.mouse.up();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await check();
  }
  await page.getByRole('button', { name: '一覧表示' }).click();
  await expect(stage).toHaveCount(0);
  await expect(page.getByRole('list', { name: '投稿一覧' })).toBeVisible();
});

test('all topics fit, paginate and filter on a small screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 500 });
  await page.goto('/preview/home');
  await useMobileTools(page, async drawer => drawer.getByText('動きを止める').click());
  const topics = page.locator('.topic-orb');
  await expect(topics).toHaveCount(4);
  await expect(page.getByText('夜の地図')).toHaveCount(0);
  const boxes = await topics.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
  for (const [i, a] of boxes.entries()) {
    expect(a.left >= 0 && a.right <= 375 && a.top >= 0 && a.bottom <= 500).toBeTruthy();
    for (const b of boxes.slice(i + 1)) {
      expect(Math.hypot(a.x + a.width/2 - b.x - b.width/2, a.y + a.height/2 - b.y - b.height/2))
        .toBeGreaterThanOrEqual((a.width + b.width)/2);
    }
  }
  await page.getByText('次へ').click();
  await expect(topics).toHaveText([/#読書/]);
  await page.getByText('前へ').click();
  await useMobileTools(page, async drawer => drawer.getByLabel('絞り込み').selectOption('solo'));
  await expect(topics).toHaveText([/#読書/]);
  await expect(page.locator('.bubble-tools .topic-count')).toHaveText('1件の話題');
  await useMobileTools(page, async drawer => drawer.getByRole('button', { name: '全画面表示' }).click(), true);
  await page.keyboard.press('Escape');
  await useMobileTools(page, async drawer => expect(drawer.getByRole('button', { name: '全画面表示' })).toBeVisible());
});

test('bubble pause and resume survive navigation and reload in this tab only', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/preview/home');
  const bubble = page.locator('.topic-orb').first();
  await page.getByText('動きを止める').click();
  await page.getByRole('link', { name: /マイページ/ }).click();
  await page.getByText('ホームに戻る').click();
  await expect(page.getByText('動きを再開')).toBeVisible();
  await expectMotion(bubble, false);
  await page.reload();
  await expectMotion(bubble, false);
  const other = await context.newPage();
  await other.emulateMedia({ reducedMotion: 'no-preference' });
  await other.goto('/preview/home');
  await expect(other.getByText('動きを止める')).toBeVisible();
  await other.close();
  await page.getByText('動きを再開').click();
  await page.getByText('＋ 投稿する').click();
  await page.goBack();
  await expect(page.getByText('動きを止める')).toBeVisible();
  await expectMotion(bubble, true);
  await page.reload();
  await expectMotion(bubble, true);
});

test('bubble motion follows OS changes without losing a manual pause', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/preview/home');
  const bubble = page.locator('.topic-orb').first();
  await expectMotion(bubble, false);
  await expect(page.getByText('OS設定で停止中')).toBeDisabled();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectMotion(bubble, true);
  const rect = (await bubble.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await expect.poll(() => bubble.evaluate(el => el.matches(':hover'))).toBe(true);
  await expectMotion(bubble, false);
  await page.getByText('動きを止める').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByText('OS設定で停止中')).toBeDisabled();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.getByText('動きを再開')).toBeEnabled();
  await expectMotion(bubble, false);
});

test('reset moved community bubbles with keyboard, touch or a width change', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 375, height: 800 } });
  await page.goto('/preview/home');
  await useMobileTools(page, async drawer => drawer.getByText('動きを止める').tap());
  const bubbles = page.locator('.topic-orb');
  await expect(bubbles).toHaveCount(5);
  await waitForBoard(bubbles.first());
  const posts = await bubbles.allTextContents();
  // The orbs may have drifted between first paint and the pause gesture.
  await useMobileTools(page, async drawer => drawer.getByRole('button', { name: '配置を戻す' }).press('Enter'));
  await waitForBoard(bubbles.first());
  const original = (await bubbles.first().boundingBox())!;
  const originalY = original.y;
  async function moveDown() {
    await bubbles.first().scrollIntoViewIfNeeded();
    const a = (await bubbles.first().boundingBox())!;
    const x = a.x + a.width / 2;
    await page.mouse.move(x, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, a.y + a.height / 2 + 80, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await bubbles.first().boundingBox())!.y).toBeGreaterThan(a.y + 2);
  }
  async function aligned() {
    await expect(bubbles).toHaveText(posts);
    if (page.viewportSize()!.width === 375) {
      await useMobileTools(page, async drawer => {
        await expect(drawer.getByRole('searchbox', { name: 'タグ' })).toHaveValue('');
        await expect(drawer.getByText('動きを再開')).toBeVisible();
      });
      await expect.poll(async () => (await bubbles.first().boundingBox())!.y).toBeCloseTo(originalY, -0.3);
    } else {
      await expect(page.getByRole('searchbox', { name: 'タグ' })).toHaveValue('');
      await expect(page.getByText('動きを再開')).toBeVisible();
      await expect.poll(async () => (await bubbles.first().boundingBox())!.x).toBeGreaterThan(original.x + 100);
    }
  }
  await moveDown();
  await useMobileTools(page, async drawer => drawer.getByRole('button', { name: '配置を戻す' }).press('Enter'));
  await aligned();
  await moveDown();
  await useMobileTools(page, async drawer => drawer.getByRole('button', { name: '配置を戻す' }).tap());
  await aligned();
  await moveDown();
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
  const bubbles = page.locator('.topic-orb');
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
    await expect(bubbles).toHaveCount(5);
  }
  await bubbles.filter({ hasText: '#Python' }).press('Enter');
  await page.getByText('Pythonで写真整理').click();
  await page.getByRole('button', { name: '#Python', exact: true }).click();
  await checkResults();
});

test('preview keeps bubbles during search and reset', async ({ page }) => {
  await page.goto('/preview/home');
  await page.getByText('動きを止める').click();
  await expect(page.getByText('動きを再開')).toBeVisible();
  await page.getByRole('button', { name: /#デザイン/ }).press('Enter');
  const card = page.getByRole('dialog', { name: '#デザイン' }).getByRole('button', { name: /夜の地図/ });
  if (await card.getAttribute('aria-haspopup') !== 'dialog') await card.click();
  await card.press('Enter');
  await expect(page.getByRole('dialog', { name: '投稿詳細' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '投稿詳細' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '#デザイン' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'タグ' }).fill('写真');
  await page.getByRole('button', { name: '検索', exact: true }).click();
  await expect(page.getByRole('list', { name: '投稿一覧' }).getByRole('button')).toHaveCount(2);
  await expect(page.getByRole('group', { name: '表示形式' })).toHaveCount(0);
  await page.getByText('検索を解除').click();
  await expect(page.locator('.topic-orb')).toHaveCount(5);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.getByRole('button', { name: /#デザイン/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('preview profile editor fits a 375px mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/preview/home');
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('dialog', { name: 'メニュー' }).getByRole('link', { name: 'マイページ' }).click();
  await page.getByRole('button', { name: 'プロフィールを編集' }).click();
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  const drawer = page.getByRole('dialog', { name: 'メニュー' });
  await expect(drawer.getByRole('heading', { name: 'プロフィール編集' })).toBeVisible();
  await drawer.getByRole('button', { name: 'メニューを閉じる' }).click();
  await page.getByRole('button', { name: '＋ タグを追加' }).click();
  await expect(page.getByLabel('タグ名 2')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('preview navigation, sidebar and local posting stay in preview', async ({ page }) => {
  await page.goto('/preview/home');
  await page.getByRole('button', { name: 'サイドバーを折りたたむ' }).click();
  await expect(page.getByRole('button', { name: 'サイドバーを展開' })).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'サイドバーを展開' }).click();
  await expect(page.getByRole('link', { name: '投稿作成' })).toHaveCount(0);
  await expect(page.locator('#sidebar a[aria-current="page"] + .sidebar-page-tools').getByLabel('絞り込み')).toBeVisible();
  await page.getByRole('link', { name: '＋ 投稿する' }).click();
  await page.getByRole('link', { name: 'ホーム' }).click();
  await expect(page).toHaveURL(/preview\/home$/);
  await page.getByText('＋ 投稿する').click();
  await page.getByLabel('本文').fill('プレビュー投稿の確認');
  await page.getByRole('button', { name: '投稿する', exact: true }).click();
  await page.getByRole('button', { name: /タグなし/ }).press('Enter');
  await expect(page.getByText('プレビュー投稿の確認')).toBeVisible();
  await expect(page).toHaveURL(/preview\/home$/);
});
