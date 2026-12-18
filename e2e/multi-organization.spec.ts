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

function revokeMembership(organizationId: string, userId: string) {
  const python = process.env.E2E_PYTHON;
  const command = python ?? 'uv';
  const script = [
    'from sys import argv',
    'from uuid import UUID',
    'from sqlalchemy import text',
    'from app.db import get_db_engine',
    'with get_db_engine().begin() as db:',
    ' result = db.execute(text("UPDATE memberships SET status = \'left\' WHERE organization_id = :org AND user_id = :user"), {"org": UUID(argv[1]), "user": UUID(argv[2])})',
    ' assert result.rowcount == 1',
  ].join('\n');
  execFileSync(command, [...(python ? [] : ['run', '--frozen', 'python']), '-c', script, organizationId, userId], {
    env: process.env,
    cwd: 'apps/api',
    stdio: 'pipe',
  });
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
  const postA = await call(`orgs/${orgA}/posts`, 'POST', { body: 'Only in organization A', tags: ['only-a'] });
  await call(`orgs/${orgB}/posts`, 'POST', { body: 'Only in organization B', tags: ['only-b'] });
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
  await expect(pageB.getByText('Only in organization A', { exact: true })).toHaveCount(0);

  let releaseA!: () => void;
  const delayedA = new Promise<void>(resolve => { releaseA = resolve; });
  await pageA.route(`**/api/v1/orgs/${orgA}/posts?*`, async route => {
    if (new URL(route.request().url()).searchParams.get('tag') === 'only-a') {
      await delayedA;
    }
    await route.continue();
  });
  const requestA = pageA.waitForRequest(request =>
    request.url().includes(`/orgs/${orgA}/posts`) && new URL(request.url()).searchParams.get('tag') === 'only-a');
  try {
    await pageA.getByLabel('タグ').fill('#only-a');
    await pageA.getByRole('button', { name: '検索', exact: true }).click();
    await requestA;
    await pageB.getByLabel('タグ').fill('only-b');
    await pageB.getByRole('button', { name: '検索', exact: true }).click();
    await expect(pageB.getByText('Only in organization B', { exact: true })).toBeVisible();
    await expect(pageB.getByText('Only in organization A', { exact: true })).toHaveCount(0);
  } finally {
    releaseA();
  }
  await expect(pageA.getByText('Only in organization A', { exact: true })).toBeVisible();
  await expect(pageA.getByText('Only in organization B', { exact: true })).toHaveCount(0);
  await pageA.getByRole('button', { name: /Only in organization A/ }).click();
  await expect(pageA.getByRole('dialog', { name: '投稿詳細' })).toBeVisible();
  await pageA.reload();
  await expect(pageA.getByLabel('タグ')).toHaveValue('#only-a');
  await expect(pageA.getByRole('dialog', { name: '投稿詳細' })).toBeVisible();
  await expect(pageA.getByText('Only in organization B', { exact: true })).toHaveCount(0);
  await expect(pageB.getByLabel('タグ')).toHaveValue('only-b');
  await pageA.getByRole('button', { name: '閉じる' }).click();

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
  revokeMembership(orgA, id);
  await pageA.goto(`/orgs/${orgA}/home`);
  await expect(pageA.getByRole('heading', { name: 'この団体は開けません' })).toBeVisible();
  await expect(pageA.getByRole('link', { name: '所属団体一覧' })).toBeVisible();
  await pageB.reload();
  await expect(pageB.getByText('Only in organization B', { exact: true })).toBeVisible();
  await expect(pageB.getByRole('button', { name: '＋ 投稿する', exact: true })).toBeVisible();
  const logoutDialogs: string[] = [];
  pageB.on('dialog', async dialog => {
    logoutDialogs.push(dialog.message());
    await dialog.accept();
  });
  await pageB.getByRole('button', { name: 'ログアウト', exact: true }).click();
  expect(logoutDialogs.some(message => message.includes('すべてのタブ'))).toBe(true);
  await expect(pageA.getByRole('heading', { name: 'LoGeek ログイン' })).toBeVisible();
  await expect(pageB.getByRole('heading', { name: 'LoGeek ログイン' })).toBeVisible();
  expect(await pageB.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('logeek.draft.')))).toEqual([]);
  expect(await pageA.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('logeek.tab.')))).toEqual([]);
  expect(await pageB.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('logeek.tab.')))).toEqual([]);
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
