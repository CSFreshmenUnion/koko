import { expect, test, type Page } from '@playwright/test';

// Runs against a dev server started with VITE_SUPABASE_URL=http://127.0.0.1:47519 (nothing listens there).
// Supabase and the API are replaced by fictional responses, so a real login is still a manual check.
const SUPABASE = process.env.E2E_SUPABASE_URL ?? 'http://127.0.0.1:47519';
const STORAGE_KEY = 'sb-127-auth-token';

type Member = { id: string; name: string; organization?: boolean };

function session(member: Member) {
  return {
    access_token: 'token-' + member.id, refresh_token: 'refresh-' + member.id, token_type: 'bearer',
    expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: member.id, aud: 'authenticated', role: 'authenticated', email: member.id + '@example.com',
      app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' },
  };
}

async function serve(page: Page, members: Member[], options: { expired?: boolean } = {}) {
  await page.route(SUPABASE + '/**', route => {
    const url = route.request().url();
    if (url.includes('/logout')) return route.fulfill({ status: 204 });
    return route.fulfill({ status: 400, json: { error: 'invalid_grant' } });
  });
  await page.route('**/api/v1/**', route => {
    const token = route.request().headers().authorization?.replace('Bearer token-', '');
    const member = members.find(m => m.id === token);
    if (!member || options.expired) {
      return route.fulfill({ status: 401, json: { error: { code: 'UNAUTHENTICATED', message: 'ログインしてください。' } } });
    }
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/account') return route.fulfill({ json: { id: member.id, displayName: member.name, avatarUrl: null, bio: '' } });
    if (url.pathname === '/api/v1/account/organizations') return route.fulfill({ json: { items: member.organization === false ? [] : [{ id: 'org-1', name: '架空サークル' }] } });
    const scoped = url.pathname.includes('/orgs/org-1/');
    if (scoped && member.organization === false) return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: '団体が見つかりません。' } } });
    url.pathname = url.pathname.replace('/api/v1/orgs/org-1/', '/api/v1/');
    if (url.pathname === '/api/v1/posts/field') return route.fulfill({ json: { clusters: [], isolated: [], bridgeEdges: [] } });
    if (url.pathname === '/api/v1/recommendations/members') return route.fulfill({ json: [] });
    if (url.pathname === '/api/v1/members') {
      return route.fulfill({ json: [{ id: member.id, displayName: member.name, tags: [] }] });
    }
    if (url.pathname === '/api/v1/me') {
      return route.fulfill({ json: {
        id: member.id, displayName: member.name, avatarUrl: null, bio: '', tags: [], visibility: 'org',
        organization: member.organization === false ? null : { id: 'org-1', name: '架空サークル' },
        profileCompleted: member.organization !== false,
      } });
    }
    if (url.pathname === '/api/v1/posts') {
      return route.fulfill({ json: { items: [{
        id: 'post-' + member.id, title: member.name + 'の投稿', body: '本文', tags: [], author: { displayName: member.name },
        createdAt: new Date().toISOString(), replyCount: 0, likeCount: 0, likedByMe: false,
      }], nextCursor: null } });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: '対象が見つかりません。' } } });
  });
}

async function signIn(page: Page, member: Member) {
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(session(member))]);
}

test.beforeEach(async ({ page }) => {
  page.on('dialog', dialog => dialog.accept());
  await page.goto('/login');
  const configured = await page.getByText('Supabaseの接続設定が必要です。').isHidden();
  test.skip(!configured, 'needs VITE_SUPABASE_URL=' + SUPABASE);
});

const alice = { id: 'member-a', name: 'あおい' };
const ben = { id: 'member-b', name: 'ひかり' };

test('signed-out visitors see no top link and cannot open home directly or via a link', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/v1/')) requests.push(path);
  });
  async function expectLogin() {
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
    await expect(page.getByText('トップに戻る', { exact: true })).toHaveCount(0);
    await expect(page.locator('.timeline')).toHaveCount(0);
  }
  await expectLogin();
  await page.goto('/');
  await expectLogin();
  // Existing links to home must still go through the same guard.
  await page.route('**/test-home-link', route => route.fulfill({
    contentType: 'text/html; charset=utf-8', body: '<a href="/">ホーム</a>',
  }));
  await page.goto('/test-home-link');
  await page.getByRole('link', { name: 'ホーム' }).click();
  await expectLogin();
  expect(requests).toEqual([]);
});

test('a member can retry a disconnected search and loses access when membership ends', async ({ page }) => {
  const current = { ...alice, organization: true };
  await serve(page, [current]);
  await signIn(page, current);
  await page.goto('/orgs/org-1/members');
  await expect(page.getByRole('heading', { name: 'メンバーを探す' })).toBeVisible();
  await expect(page.locator('.discovery-card')).toHaveCount(1);
  await page.route('**/api/v1/orgs/org-1/members?*', route => route.abort(), { times: 1 });
  await page.getByLabel('名前・キーワード').fill('あおい');
  await page.getByRole('button', { name: '検索', exact: true }).click();
  await page.getByRole('button', { name: '再試行' }).click();
  await expect(page.getByLabel('名前・キーワード')).toHaveValue('あおい');
  await expect(page.locator('.discovery-card')).toHaveCount(1);
  current.organization = false;
  await page.route('**/api/v1/orgs/org-1/members?*', route => route.fulfill({
    status: 404, json: { error: { code: 'NOT_FOUND' } },
  }));
  await page.getByRole('button', { name: '検索', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'この団体は開けません' })).toBeVisible();
  await expect(page.locator('.discovery-card')).toHaveCount(0);
});

test('direct member discovery links require login and completed membership', async ({ page }) => {
  const newcomer = { ...alice, organization: false };
  await serve(page, [newcomer]);
  const requests: string[] = [];
  page.on('request', req => requests.push(new URL(req.url()).pathname));
  await page.goto('/orgs/org-1/members');
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, newcomer);
  await page.goto('/orgs/org-1/members');
  await expect(page.getByRole('heading', { name: 'この団体は開けません' })).toBeVisible();
  await expect(page.getByRole('link', { name: '所属団体一覧' })).toBeVisible();
  expect(requests).not.toContain('/api/v1/members');
  expect(requests).not.toContain('/api/v1/recommendations/members');
  expect(requests).not.toContain('/api/v1/posts');
});



test('a signed-in member returns to home after reloading, and logout leaves nothing behind', async ({ page }) => {
  await serve(page, [alice]);
  await signIn(page, alice);
  await page.goto('/login');
  await expect(page).toHaveURL(/\/organizations$/);
  await page.getByRole('link', { name: '架空サークル' }).click();
  await page.getByRole('button', { name: '一覧表示' }).click();
  await expect(page.getByText('あおいの投稿')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '一覧表示' }).click();
  await expect(page.getByText('あおいの投稿')).toBeVisible();
  await expect(page.getByRole('complementary')).toContainText('あおい');

  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Googleでログイン' })).toBeEnabled();
  await expect(page.getByText('あおい')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), STORAGE_KEY)).toBeNull();
  await page.reload();
  await expect(page.getByText('あおい')).toHaveCount(0);
});

test('switching accounts shows only the new member', async ({ page }) => {
  await serve(page, [alice, ben]);
  await signIn(page, alice);
  await page.goto('/orgs/org-1/home');
  await page.getByRole('button', { name: '一覧表示' }).click();
  await expect(page.getByText('あおいの投稿')).toBeVisible();
  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, ben);
  await page.goto('/orgs/org-1/home');
  await page.getByRole('button', { name: '一覧表示' }).click();
  await expect(page.getByText('ひかりの投稿')).toBeVisible();
  await expect(page.getByText('あおい')).toHaveCount(0);
});

test('a new member reaches the organization list rather than forced onboarding', async ({ page }) => {
  await serve(page, [{ id: 'member-c', name: 'メンバー', organization: false }]);
  await signIn(page, { id: 'member-c', name: 'メンバー' });
  await page.goto('/posts/new');
  await expect(page).toHaveURL(/\/organizations$/);
  await expect(page.getByRole('link', { name: '招待コードで団体に参加' })).toBeVisible();
  await expect(page.getByLabel('招待コード')).toHaveCount(0);
});

test('an expired session returns to login with an explanation', async ({ page }) => {
  await serve(page, [alice], { expired: true });
  await signIn(page, alice);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('もう一度ログインしてください');
});

test('a cancelled Google sign-in explains what happened', async ({ page }) => {
  await serve(page, []);
  await page.goto('/login?error=access_denied&error_description=cancelled');
  await expect(page.getByRole('alert')).toContainText('ログインできませんでした');
  await expect(page.getByRole('button', { name: 'Googleでログイン' })).toBeEnabled();
});

// Intercept the authorization request before contacting a provider. Run with all four
// VITE_AUTH_PROVIDERS enabled for #127. No real credentials or callback tokens are used.
for (const [id, label] of [['google', 'Google'], ['discord', 'Discord'], ['github', 'GitHub'], ['slack_oidc', 'Slack']] as const) {
  test('simulated cancellation, denial and error for ' + label, async ({ page }) => {
    await serve(page, []);
    const button = page.getByRole('button', { name: label + 'でログイン' });
    test.skip(await button.isHidden(), 'Provider disabled on this test server');
    for (const error of ['access_denied&error_description=cancelled', 'access_denied', 'server_error']) {
      let provider: string | null = null;
      const callback = new URL('/login?error=' + error, page.url());
      await page.route(SUPABASE + '/auth/v1/authorize**', route => {
        provider = new URL(route.request().url()).searchParams.get('provider');
        return route.fulfill({ status: 302, headers: { location: callback.href } });
      }, { times: 1 });
      await Promise.all([page.waitForEvent('load'), button.click()]);
      expect(provider).toBe(id);
      await expect(page.getByRole('alert')).toContainText('ログインできませんでした');
      await expect(button).toBeEnabled();
    }
  });
}

test('loading another page preserves a manually placed paused topic', async ({page}) => {
  await serve(page, [alice]);
  await signIn(page, alice);
  await page.route('**/org-1/posts*', route => {
    const more = new URL(route.request().url()).searchParams.has('cursor');
    const post = (id: string, tag: string) => ({id, author:{id:alice.id,displayName:alice.name},
      title: null, body:id, tags:[tag], createdAt:new Date().toISOString(), replyCount:0, likeCount:0, likedByMe:false});
    return route.fulfill({json:{items:more?[post('2','B'),post('3','A')]:[post('1','A')],nextCursor:more?null:'next'}});
  });
  await page.goto('/orgs/org-1/home');
  await page.getByRole('button',{name:'動きを止める'}).click();
  const orb = page.getByRole('button',{name:/#A/});
  await expect(orb).toBeVisible();
  await page.waitForTimeout(300);
  const box = (await orb.boundingBox())!;
  const x = box.x+box.width/2, y = box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+100,y+50,{steps:3});
  await page.mouse.up();
  await page.mouse.move(0,0);
  const saved = await orb.boundingBox();
  expect(saved!.x).toBeGreaterThan(box.x+40);
  await page.getByRole('button',{name:'もっと見る'}).click();
  await expect(orb).toContainText('投稿 2件');
  await expect.poll(() => orb.boundingBox()).toEqual(saved);
  await page.getByRole('button',{name:'次へ'}).click();
  await expect(page.getByRole('button',{name:/#B/})).toBeVisible();
});
