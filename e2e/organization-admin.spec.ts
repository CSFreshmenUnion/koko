import { test, expect } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';

const enabled = process.env.ORG_ADMIN_E2E === '1';
const authPort = Number(process.env.MULTI_ORG_AUTH_PORT ?? 47521);
test.skip(!enabled, 'requires isolated API and local PostgreSQL');

let server: Server;
const people = new Map<string, { id: string; name: string }>();

test.beforeAll(async () => {
  if (!/^postgresql(?:\+psycopg)?:\/\/[^@]+@127\.0\.0\.1:47324\/koko_latest_test$/.test(process.env.DATABASE_URL ?? '')) {
    throw new Error('Use the dedicated local test database only');
  }
  server = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS' || req.url?.startsWith('/auth/v1/logout')) {
      res.statusCode = 204;
      res.end();
      return;
    }
    const person = people.get(req.headers.authorization?.replace('Bearer ', '') ?? '');
    if (!person) {
      res.statusCode = 401;
      res.end('{}');
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        id: person.id,
        role: 'authenticated',
        is_anonymous: false,
        user_metadata: { name: person.name, role: 'admin' },
      })
    );
  });
  await new Promise<void>(resolve => server.listen(authPort, '127.0.0.1', resolve));
});

test.afterAll(async () => {
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
});

async function signInAs(page: import('@playwright/test').Page, name: string) {
  const id = randomUUID();
  const token = randomUUID();
  people.set(token, { id, name });
  const session = {
    access_token: token,
    refresh_token: 'local-test',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: 4102444800,
    user: { id, aud: 'authenticated', role: 'authenticated' },
  };
  await page.goto('/login');
  await page.evaluate(value => localStorage.setItem('sb-127-auth-token', value), JSON.stringify(session));
}

test('owner creates organization, delegates admin to rotate invite code, and revokes admin access', async ({ browser }) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const contextC = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const pageC = await contextC.newPage();

  try {
    await signInAs(pageA, 'Owner User');
    await pageA.goto('/organizations');
    await pageA.getByRole('link', { name: '団体を作成' }).click();
    await expect(pageA.getByRole('heading', { name: '団体を作成' })).toBeVisible();
    await pageA.getByLabel('団体名（必須）').fill('F14 E2E団体');
    await pageA.getByLabel('説明（任意）').fill('作成者テスト団体');
    await pageA.getByRole('button', { name: '団体を作成', exact: true }).click();

    const codeLocatorA = pageA.getByTestId('issued-invite-code');
    await expect(codeLocatorA).toBeVisible();
    const initialCode = (await codeLocatorA.textContent())!.trim();
    expect(initialCode.length).toBeGreaterThanOrEqual(16);
    expect(await pageA.evaluate(c => JSON.stringify(localStorage).includes(c) || JSON.stringify(sessionStorage).includes(c), initialCode)).toBe(false);

    await pageA.getByRole('button', { name: '団体のホームを開く' }).click();
    await expect(pageA.getByRole('link', { name: '団体管理' })).toBeVisible();
    const orgUrl = new URL(pageA.url()).pathname.replace(/\/home$/, '');

    // Member B joins using initial code and cannot access administration.
    await signInAs(pageB, 'Member User');
    await pageB.goto('/organizations/join');
    await pageB.getByLabel('招待コード').fill(initialCode);
    await pageB.getByRole('button', { name: '団体に参加', exact: true }).click();
    await expect(pageB.getByRole('heading', { name: '団体プロフィールの確認' })).toBeVisible();
    await pageB.getByRole('button', { name: '保存して進む' }).click();
    await expect(pageB.getByRole('heading', { name: 'ホーム', exact: true })).toBeVisible();
    await expect(pageB.getByRole('link', { name: '団体管理' })).toHaveCount(0);

    await pageB.goto(`${orgUrl}/admin`);
    await expect(pageB.getByRole('alert')).toContainText('管理者権限が必要です');

    // Owner promotes Member B to admin.
    await pageA.getByRole('link', { name: '団体管理' }).click();
    await expect(pageA.getByText('作成者（解除不可）')).toBeVisible();
    await pageA.getByRole('button', { name: '管理者に指定' }).click();
    await expect(pageA.getByRole('button', { name: '管理者を解除' })).toBeVisible();

    // Appointed admin B can rotate invite code, cannot manage roles.
    await pageB.goto(`${orgUrl}/admin`);
    await expect(pageB.getByRole('button', { name: '招待コードを再発行' })).toBeVisible();
    await expect(pageB.getByRole('button', { name: '管理者に指定' })).toHaveCount(0);
    await pageB.getByRole('button', { name: '招待コードを再発行' }).click();
    await pageB.getByRole('button', { name: '新しいコードを発行する' }).click();
    const rotatedLocator = pageB.getByTestId('rotated-invite-code');
    await expect(rotatedLocator).toBeVisible();
    const newCode = (await rotatedLocator.textContent())!.trim();
    expect(newCode).not.toBe(initialCode);

    // User C fails with old code and succeeds with rotated code.
    await signInAs(pageC, 'Third User');
    await pageC.goto('/organizations/join');
    await pageC.getByLabel('招待コード').fill(initialCode);
    await pageC.getByRole('button', { name: '団体に参加', exact: true }).click();
    await expect(pageC.getByRole('alert')).toContainText('招待コードが無効');
    await pageC.getByLabel('招待コード').fill(newCode);
    await pageC.getByRole('button', { name: '団体に参加', exact: true }).click();
    await expect(pageC.getByRole('heading', { name: '団体プロフィールの確認' })).toBeVisible();

    // Owner demotes Member B and verifies revocation + 375px layout.
    await pageA.getByRole('button', { name: '管理者を解除' }).first().click();
    await pageA.setViewportSize({ width: 375, height: 800 });
    expect(await pageA.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    await pageB.reload();
    await expect(pageB.getByRole('alert')).toContainText('管理者権限が必要です');
  } finally {
    await contextA.close();
    await contextB.close();
    await contextC.close();
  }
});
