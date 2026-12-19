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
  await expect(page.getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
  await page.evaluate(value => localStorage.setItem('sb-127-auth-token', value), JSON.stringify(session));
}

test('owner creates organization, delegates admin to rotate invite code, and revokes admin access', async ({ browser }) => {
  test.setTimeout(90_000);
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const contextC = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const pageC = await contextC.newPage();

  try {
    await signInAs(pageA, 'Owner User');
    await pageA.goto('/organizations');
    await pageA.getByRole('link', { name: '団体を作成' }).press('Enter');
    await expect(pageA.getByRole('heading', { name: '団体を作成' })).toBeVisible();
    await pageA.getByLabel('団体名（必須）').fill('F14 E2E団体');
    await pageA.getByLabel('説明（任意）').fill('作成者テスト団体');
    await pageA.getByRole('button', { name: '団体を作成', exact: true }).click();

    const codeLocatorA = pageA.getByTestId('issued-invite-code');
    await expect(codeLocatorA).toBeVisible();
    const initialCode = (await codeLocatorA.textContent())!.trim();
    expect(initialCode.length).toBeGreaterThanOrEqual(16);
    await contextA.grantPermissions(['clipboard-read', 'clipboard-write']);
    await pageA.bringToFront();
    await pageA.getByRole('button', { name: '招待コードをコピー' }).press('Enter');
    expect(await pageA.evaluate(async code => {
      const matches = await navigator.clipboard.readText() === code;
      await navigator.clipboard.writeText('');
      return matches && !location.href.includes(code);
    }, initialCode)).toBe(true);
    expect(await pageA.evaluate(c => JSON.stringify(localStorage).includes(c) || JSON.stringify(sessionStorage).includes(c), initialCode)).toBe(false);

    await pageA.getByRole('button', { name: '団体のホームを開く' }).click();
    await expect(pageA.getByRole('link', { name: '団体管理' })).toBeVisible();
    const orgUrl = new URL(pageA.url()).pathname.replace(/\/home$/, '');
    await expect(codeLocatorA).toHaveCount(0);

    // The same private icon is visible in administration and the organization header after reload.
    await pageA.getByRole('link', { name: '団体管理', exact: true }).click();
    await pageA.getByLabel('団体名', { exact: true }).fill('F15 団体プロフィール');
    await pageA.getByLabel('団体紹介', { exact: true }).fill('勉強と制作の記録を共有する架空団体です。');
    await pageA.getByRole('button', { name: '基本情報を保存', exact: true }).click();
    await expect(pageA.getByRole('status')).toContainText('団体プロフィールを保存しました');
    const organizationNav = pageA.getByRole('navigation', { name: '団体メニュー' });
    await expect(organizationNav).toContainText('F15 団体プロフィール');
    await pageA.getByLabel('アイコン画像', { exact: true }).setInputFiles({ name: 'fictional-icon.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGNkYGhgwAaYsIoOWgkAaYgAkK2VydMAAAAASUVORK5CYII=', 'base64') });
    await pageA.getByRole('button', { name: 'アイコンをアップロード', exact: true }).click();
    await expect(organizationNav.locator('img.organization-icon')).toHaveAttribute('src', /^blob:/);
    await pageA.reload();
    await expect(organizationNav.locator('img.organization-icon')).toHaveAttribute('src', /^blob:/);
    await pageA.setViewportSize({ width: 375, height: 812 });
    expect(await pageA.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await pageA.getByRole('button', { name: '標準アイコンに戻す', exact: true }).click();
    await expect(organizationNav.locator('img.organization-icon')).toHaveCount(0);
    await pageA.setViewportSize({ width: 1280, height: 800 });
    await pageA.getByRole('link', { name: 'ホーム', exact: true }).click();

    // Member B joins using initial code and cannot access administration.
    await signInAs(pageB, 'Member User');
    await pageB.goto('/organizations/join');
    await pageB.getByLabel('招待コード').fill(initialCode);
    await pageB.getByRole('button', { name: '団体に参加', exact: true }).click();
    await expect(pageB.getByRole('heading', { name: '団体プロフィールの確認' })).toBeVisible();
    await pageB.getByRole('button', { name: '保存して進む' }).click();
    await expect(pageB.getByRole('heading', { name: 'ホーム', exact: true })).toBeVisible();
    await expect(pageB.getByRole('link', { name: '団体管理' })).toHaveCount(0);
    await pageB.getByRole('link', { name: 'マイページ' }).click();
    await pageB.getByRole('link', { name: 'プロフィールを編集' }).click();
    await pageB.getByLabel(/自己紹介/).fill('検証専用非公開本文');
    await pageB.getByLabel('プロフィールの公開範囲').selectOption('private');
    await pageB.getByText(/タグを追加/).click();
    await pageB.getByLabel('タグ名 1').fill('検証専用非公開タグ');
    await pageB.getByLabel('タグの公開範囲 1').selectOption('private');
    await pageB.getByRole('button', { name: '保存する' }).click();
    await expect(pageB.getByText('保存しました')).toBeVisible();

    await signInAs(pageC, 'Third User');
    await pageC.goto('/organizations');
    await pageC.getByRole('link', { name: '団体を作成' }).click();
    await pageC.getByLabel('団体名（必須）').fill('分離確認用の別団体');
    await pageC.getByRole('button', { name: '団体を作成', exact: true }).click();
    await pageC.getByRole('button', { name: '団体のホームを開く' }).click();

    await pageB.goto(`${orgUrl}/admin`);
    await expect(pageB.getByRole('alert')).toContainText('管理者権限が必要です');
    await expect(pageB.getByRole('button', { name: /招待コードを再発行|管理者に指定|管理者を解除/ })).toHaveCount(0);

    // Owner promotes Member B to admin.
    const adminResponse = pageA.waitForResponse(r => r.url().endsWith('/administration'));
    await pageA.getByRole('link', { name: '団体管理' }).press('Enter');
    const admin = await (await adminResponse).json();
    expect(admin.members.length).toBe(2);
    expect(admin.members.some((m: object) => 'bio' in m || 'tags' in m)).toBe(false);
    expect(JSON.stringify(admin)).not.toMatch(/検証専用非公開|分離確認用の別団体|Third User/);
    await expect(pageA.locator('main')).not.toContainText(/検証専用非公開|分離確認用の別団体|Third User/);
    expect(await pageA.evaluate(code => document.body.innerText.includes(code), initialCode)).toBe(false);
    await expect(pageA.getByText('作成者（解除不可）')).toBeVisible();
    await pageA.getByRole('button', { name: '管理者に指定' }).click();
    await expect(pageA.getByRole('button', { name: '管理者を解除' })).toBeVisible();

    // Appointed admin B can rotate invite code, cannot manage roles.
    await pageB.goto(`${orgUrl}/admin`);
    await expect(pageB.getByRole('button', { name: '招待コードを再発行' })).toBeVisible();
    await pageB.getByLabel('団体紹介', { exact: true }).fill('指定管理者が紹介文を更新しました。');
    await pageB.getByRole('button', { name: '基本情報を保存', exact: true }).click();
    await expect(pageB.getByRole('status')).toContainText('団体プロフィールを保存しました');
    await expect(pageB.getByRole('button', { name: '管理者に指定' })).toHaveCount(0);
    await expect(pageB.getByRole('button', { name: '管理者を解除' })).toHaveCount(0);
    await pageB.getByRole('button', { name: '招待コードを再発行' }).click();
    await pageB.getByRole('button', { name: '新しいコードを発行する' }).click();
    const rotatedLocator = pageB.getByTestId('rotated-invite-code');
    await expect(rotatedLocator).toBeVisible();
    const newCode = (await rotatedLocator.textContent())!.trim();
    expect(newCode.length >= 16 && newCode !== initialCode).toBe(true);
    expect(await pageB.evaluate(code => [location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage),
      document.cookie].some(value => value.includes(code)), newCode)).toBe(false);
    await pageB.reload();
    await expect(pageB.getByRole('button', { name: '招待コードを再発行' })).toBeVisible();
    await expect(rotatedLocator).toHaveCount(0);

    // User C fails with old code and succeeds with rotated code.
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
