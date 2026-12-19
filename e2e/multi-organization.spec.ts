import { test, expect } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const enabled = process.env.MULTI_ORG_E2E === '1';
const api = process.env.MULTI_ORG_API_URL ?? 'http://127.0.0.1:47522';
const authPort = Number(process.env.MULTI_ORG_AUTH_PORT ?? 47521);
test.skip(!enabled, 'requires isolated API and local PostgreSQL');
let server: Server;
const people = new Map<string, string>();
test.beforeAll(async () => {
  if (!/^postgresql(?:\+psycopg)?:\/\/[^@]+@127\.0\.0\.1:47324\/koko_latest_test$/.test(process.env.DATABASE_URL ?? '')) {
    throw new Error('Use the dedicated local test database only');
  }
  server = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS' || req.url?.startsWith('/auth/v1/logout')) { res.statusCode = 204; res.end(); return; }
    const id = people.get(req.headers.authorization?.replace('Bearer ', '') ?? '');
    if (!id) { res.statusCode = 401; res.end('{}'); return; }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ id, role: 'authenticated', is_anonymous: false, user_metadata: { name: 'Auto Template', role: 'admin' } }));
  });
  await new Promise<void>(resolve => server.listen(authPort, '127.0.0.1', resolve));
});
test.afterAll(async () => { if (server) await new Promise<void>(resolve => server.close(() => resolve())); });

function invite(name: string) {
  const python = process.env.E2E_PYTHON;
  const command = python ?? 'uv';
  const args = [...(python ? [] : ['run', '--frozen', 'python']), '-m', 'app.invitations', '--create', name];
  const out = execFileSync(command, args, { cwd: 'apps/api', encoding: 'utf8' });
  return /Invite code:\s*(\S+)/.exec(out)![1];
}

test('one account uses two organizations, independent profiles and drafts, and signs out every tab', async ({ context }) => {
  const id = randomUUID(), token = randomUUID(); people.set(token, id);
  async function call(path: string, method = 'GET', body?: unknown) {
    const response = await fetch(api + '/api/v1/' + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    expect(response.ok, method + ' ' + path + ' ' + response.status).toBe(true);
    return response.status === 204 ? null : response.json();
  }
  expect((await call('account')).displayName).toBe('Auto Template');
  expect((await call('account/organizations')).items).toEqual([]);
  const a = await call('account/organizations/join', 'POST', { inviteCode: invite('E2E Organization A') });
  await call('account', 'PATCH', { displayName: 'Template B', bio: 'New template' });
  const b = await call('account/organizations/join', 'POST', { inviteCode: invite('E2E Organization B') });
  const orgA = a.organization.id, orgB = b.organization.id;
  await call(`orgs/${orgA}/me`, 'PATCH', { displayName: 'Member in A' });
  await call(`orgs/${orgB}/me`, 'PATCH', { displayName: 'Member in B' });
  expect((await call('account')).displayName).toBe('Template B');
  const postA = await call(`orgs/${orgA}/posts`, 'POST', { body: 'Only in organization A', tags: ['test'] });
  await call(`orgs/${orgB}/posts`, 'POST', { body: 'Only in organization B', tags: ['test'] });
  const blocked = await fetch(api + `/api/v1/orgs/${orgB}/posts/${postA.id}`, { headers: { Authorization: 'Bearer ' + token } });
  expect(blocked.status).toBe(404);
  const session = { access_token: token, refresh_token: 'local-test', token_type: 'bearer', expires_in: 3600,
    expires_at: 4102444800, user: { id, aud: 'authenticated', role: 'authenticated' } };
  const pageA = await context.newPage();
  await pageA.goto('/login');
  await pageA.evaluate(value => localStorage.setItem('sb-127-auth-token', value), JSON.stringify(session));
  await pageA.goto(`/orgs/${orgA}/home`);
  await expect(pageA.getByText('E2E Organization A', { exact: true })).toBeVisible();
  await expect(pageA.getByText('Only in organization A', { exact: true })).toBeVisible();
  await expect(pageA.getByText('Only in organization B', { exact: true })).toHaveCount(0);
  const pageB = await context.newPage();
  await pageB.goto(`/orgs/${orgB}/home`);
  await expect(pageB.getByText('Only in organization B', { exact: true })).toBeVisible();
  const [accountB] = await Promise.all([
    context.waitForEvent('page'), pageB.getByRole('link', { name: 'マイページ' }).click({ button: 'middle' }),
  ]);
  await expect(accountB.getByRole('link', { name: 'プロフィールを編集' })).toHaveAttribute('href', `/orgs/${orgB}/settings`);
  await expect(accountB.getByRole('link', { name: '全体プロフィール' })).toHaveAttribute('href', '/account');
  await accountB.close();
  await pageA.getByRole('link', { name: 'マイページ' }).press('Enter');
  await expect(pageA).toHaveURL(`/orgs/${orgA}/me`);
  await pageA.goBack();
  await expect(pageA.getByText('Only in organization A', { exact: true })).toBeVisible();
  await expect(pageB).toHaveURL(`/orgs/${orgB}/home`);
  await pageA.getByRole('button', { name: '＋ 投稿する', exact: true }).click();
  await pageA.locator('textarea').fill('A draft stays in A');
  await pageB.getByRole('button', { name: '＋ 投稿する', exact: true }).click();
  await expect(pageB.locator('textarea')).toHaveValue('');
  await pageB.locator('textarea').fill('B draft stays in B');
  await expect.poll(() => pageA.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('logeek.draft.')).length)).toBe(2);
  await pageA.reload();
  await expect(pageA.locator('textarea')).toHaveValue('A draft stays in A');
  expect(new URL(pageB.url()).pathname).toContain(orgB);
  await expect(pageB.locator('textarea')).toHaveValue('B draft stays in B');
  pageA.on('dialog', dialog => dialog.accept());
  await pageA.getByRole('button', { name: 'ログアウト', exact: true }).click();
  await expect(pageA.getByRole('heading', { name: 'LoGeek ログイン' })).toBeVisible();
  await expect(pageB.getByRole('heading', { name: 'LoGeek ログイン' })).toBeVisible();
  expect(await pageB.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('logeek.draft.')))).toEqual([]);
});

test('a member joins a second organization, reloads setup and keeps the template', async ({ page }) => {
  const id = randomUUID(), token = randomUUID();
  people.set(token, id);
  const first = invite('検証団体A'), second = invite('検証団体B');
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/login');
  await page.evaluate(value => localStorage.setItem('sb-127-auth-token', value), JSON.stringify({
    access_token: token, refresh_token: 'local-test', token_type: 'bearer', expires_in: 3600,
    expires_at: 4102444800, user: { id, aud: 'authenticated', role: 'authenticated' },
  }));
  await page.goto('/organizations');
  const join = page.getByRole('link', { name: '招待コードで団体に参加' });
  async function submit(code: string, status: number) {
    await page.getByLabel('招待コード').fill(code);
    const response = page.waitForResponse(r => r.url().endsWith('/account/organizations/join'));
    await page.getByRole('button', { name: '団体に参加', exact: true }).press('Enter');
    expect((await response).status()).toBe(status);
  }
  await join.click();
  await submit(first, 201);
  await page.getByRole('link', { name: '所属団体一覧' }).click();
  await expect(page.getByRole('link', { name: '検証団体A' })).toBeVisible();
  await join.press('Enter');
  await submit(first, 409);
  await expect(page.getByRole('alert')).toContainText('参加記録');
  await submit(second, 201);
  await expect(page).toHaveURL(/\/profile\/setup$/);
  await page.reload();
  await expect(page.getByLabel('表示名')).toHaveValue('Auto Template');
  await expect(page.getByText(/検証団体Bのプロフィール/)).toBeVisible();
  expect(await page.evaluate(codes => codes.some(code =>
    [location.href, JSON.stringify(history.state), JSON.stringify(localStorage), JSON.stringify(sessionStorage)]
      .some(value => value.includes(code))), [first, second])).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('button', { name: '変更せずホームへ' }).click();
  await expect(page.getByRole('heading', { name: 'ホーム', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: '団体プロフィールの確認' })).toBeVisible();
  await page.getByRole('link', { name: '所属団体一覧' }).click();
  for (const name of ['検証団体A', '検証団体B']) {
    await expect(page.getByRole('link', { name })).toHaveAttribute('href', /^\/orgs\/.+\/home$/);
  }
});

test('an unaffiliated member edits the template by keyboard at 375px and sees it on sign-in again', async ({ page }) => {
  const id = randomUUID(), token = randomUUID();
  people.set(token, id);
  async function login() {
    await page.goto('/login');
    await page.evaluate(value => localStorage.setItem('sb-127-auth-token', value), JSON.stringify({
      access_token: token, refresh_token: 'local-test', token_type: 'bearer', expires_in: 3600,
      expires_at: 4102444800, user: { id, aud: 'authenticated', role: 'authenticated' },
    }));
    await page.goto('/organizations');
    await expect(page.getByText(/まだ所属している団体はありません/)).toBeVisible();
    await page.getByRole('link', { name: '全体プロフィール', exact: true }).press('Enter');
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await login();
  await expect(page.getByRole('heading', { name: 'Auto Template' })).toBeVisible();
  await expect(page.locator('.profile-avatar')).toHaveText('A');
  await expect(page.getByText('自己紹介はまだありません。')).toBeVisible();
  await page.getByRole('link', { name: '全体プロフィールを編集' }).press('Enter');
  await page.getByLabel('表示名').fill('検証用の名前');
  page.once('dialog', prompt => prompt.dismiss());
  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(page.getByLabel('表示名')).toHaveValue('検証用の名前');
  await page.getByLabel('表示名').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('自己紹介')).toBeFocused();
  const bio = 'x'.repeat(500);
  await page.keyboard.insertText(bio);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '保存して進む' })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '検証用の名前' })).toBeVisible();
  await expect(page.getByText(bio)).toBeVisible();
  page.once('dialog', prompt => prompt.accept());
  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(page.getByRole('heading', { name: 'LoGeek ログイン' })).toBeVisible();
  await login();
  await expect(page.getByRole('heading', { name: '検証用の名前' })).toBeVisible();
  await expect(page.getByText(bio)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('joins through the screen and edits the copied profile without changing the template', async ({ page }) => {
  const id = randomUUID(), token = randomUUID(); people.set(token, id);
  const session = { access_token: token, refresh_token: 'local-test', token_type: 'bearer', expires_in: 3600,
    expires_at: 4102444800, user: { id, aud: 'authenticated', role: 'authenticated' } };
  await page.goto('/login');
  await page.evaluate(value => localStorage.setItem('sb-127-auth-token', value), JSON.stringify(session));
  await page.goto('/organizations');
  await expect(page.getByText(/まだ所属している団体はありません/)).toBeVisible();
  await page.getByRole('link', { name: '招待コードで団体に参加' }).click();
  await page.getByLabel('招待コード').fill('invalid');
  await page.getByRole('button', { name: '団体に参加', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('招待コードが無効');
  await expect(page.getByLabel('招待コード')).toHaveValue('invalid');
  await page.getByLabel('招待コード').fill(invite('E2E UI Join'));
  await page.getByRole('button', { name: '団体に参加', exact: true }).click();
  await expect(page.getByRole('heading', { name: '団体プロフィールの確認' })).toBeVisible();
  await expect(page.getByLabel('表示名')).toHaveValue('Auto Template');
  await page.getByLabel('表示名').fill('Group-specific name');
  await page.getByRole('button', { name: '保存して進む' }).click();
  await expect(page.getByRole('heading', { name: 'ホーム', exact: true })).toBeVisible();
  await expect(page.getByRole('complementary')).toContainText('Group-specific name');
  await page.getByRole('link', { name: '全体プロフィール', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Auto Template', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
