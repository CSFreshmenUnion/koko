// Issue #32: two members keep a conversation on screen; a member of another organization sees nothing.
// Runs only when TWO_USER_E2E=1, against a real API and PostgreSQL. Supabase Auth is replaced by a local
// stand-in that answers /auth/v1/user the way apps/api/app/auth.py expects, so real Google sign-in is not covered.
// Setup: docs/mvp-verification-two-user.md
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { expect, test, type Page } from '@playwright/test';

const enabled = process.env.TWO_USER_E2E === '1';
const authPort = Number(process.env.TWO_USER_AUTH_PORT ?? 47521);
const apiUrl = process.env.TWO_USER_API_URL ?? 'http://127.0.0.1:47522';
const users = new Map<string, string>();
let server: Server;

test.describe.configure({ mode: 'serial' });
test.skip(!enabled, 'TWO_USER_E2E=1 のときだけ実行する');

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const token = req.headers.authorization?.replace(/^Bearer /, '') ?? '';
    const id = users.get(token);
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-headers', '*');
    if (req.method === 'OPTIONS') return res.end();
    if (req.url !== '/auth/v1/user' || !id) { res.statusCode = 401; return res.end('{}'); }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id, aud: 'authenticated', role: 'authenticated', is_anonymous: false }));
  });
  await new Promise<void>(done => server.listen(authPort, '127.0.0.1', done));
});
test.afterAll(() => new Promise<void>(done => server.close(() => done())));

function invite(name: string) {
  const out = execFileSync('uv', ['run', '--frozen', 'python', '-m', 'app.invitations', '--create', name],
    { cwd: 'apps/api', encoding: 'utf8' });
  return /Invite code:\s*(\S+)/.exec(out)![1];
}

async function member(code: string, name: string) {
  const token = randomUUID();
  users.set(token, randomUUID());
  const call = async (path: string, method: string, body: unknown) => {
    const res = await fetch(apiUrl + path, { method, body: JSON.stringify(body),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    expect(res.ok, `${method} ${path}`).toBe(true);
  };
  await call('/api/v1/organizations/join', 'POST', { inviteCode: code });
  await call('/api/v1/me', 'PATCH', { displayName: name });
  return token;
}

async function signIn(page: Page, token: string) {
  const session = { access_token: token, refresh_token: 'stand-in', token_type: 'bearer', expires_in: 3600,
    expires_at: 4102444800, user: { id: users.get(token), aud: 'authenticated', role: 'authenticated' } };
  await page.addInitScript(value => localStorage.setItem('sb-localhost-auth-token', value), JSON.stringify(session));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'ホーム' })).toBeVisible();
}

let a = '', b = '', c = '', empty = '';
const body = `写真を日付で分けたい ${Date.now()}`;

test('A posts and B reads and likes it, and it survives a reload', async ({ browser }) => {
  const code = invite('画面検証団体');
  a = await member(code, '検証A');
  b = await member(code, '検証B');
  c = await member(invite('画面検証団体C'), '検証C');
  empty = await member(invite('画面検証空団体'), '検証D');

  const pageA = await (await browser.newContext()).newPage();
  await signIn(pageA, a);
  await pageA.getByRole('button', { name: '＋ 投稿する' }).click();
  await pageA.getByLabel('タグ（任意・カンマ区切りで3件まで）').fill('写真');
  await pageA.getByLabel('本文').fill(body);
  await pageA.getByRole('button', { name: '投稿する', exact: true }).click();
  await expect(pageA.getByRole('button', { name: new RegExp(body) })).toBeVisible();

  const pageB = await (await browser.newContext()).newPage();
  await signIn(pageB, b);
  await pageB.getByRole('button', { name: new RegExp(body) }).press('Enter');
  const dialog = pageB.getByRole('dialog', { name: '投稿詳細' });
  await expect(dialog.getByRole('button', { name: '検証A', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: /いいね 0/ }).click();
  await expect(dialog.getByRole('button', { name: /いいね 1/ })).toHaveAttribute('aria-pressed', 'true');

  await pageB.reload();
  await pageB.getByRole('button', { name: new RegExp(body) }).press('Enter');
  await expect(pageB.getByRole('dialog').getByRole('button', { name: /いいね 1/ }))
    .toHaveAttribute('aria-pressed', 'true');
  await pageA.reload();
  await pageA.getByRole('button', { name: new RegExp(body) }).press('Enter');
  await expect(pageA.getByRole('dialog').getByRole('button', { name: /いいね 1/ }))
    .toHaveAttribute('aria-pressed', 'false');
});

test('C in another organization sees neither the post nor the conversation', async ({ page }) => {
  await signIn(page, c);
  await expect(page.getByText('まだ投稿がありません')).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(body) })).toHaveCount(0);
});

test('an empty organization and a failed request keep the screen usable', async ({ page }) => {
  await signIn(page, empty);
  await expect(page.getByText('まだ投稿がありません')).toBeVisible();
  let fail = true;
  await page.route('**/api/v1/posts?*', route => fail ? route.abort() : route.continue());
  await page.route('**/api/v1/posts', route => fail ? route.abort() : route.continue());
  await page.reload();
  await expect(page.getByText('投稿を読み込めませんでした。')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: '再試行' }).click();
  await expect(page.getByText('まだ投稿がありません')).toBeVisible();
});

test('375px wide, the feed fits and works from the keyboard', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 740 } })).newPage();
  await signIn(page, b);
  const bubble = page.getByRole('button', { name: new RegExp(body) });
  await expect(bubble).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await bubble.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: '投稿詳細' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: '閉じる' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
