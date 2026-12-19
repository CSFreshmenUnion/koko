import { test, expect } from '@playwright/test';

test.skip(process.env.TEAM_PASSWORD_E2E !== '1', 'requires the development-only team password flag');

test('team password failure at 375px clears only the secret and can be retried by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const password = 'fictional-browser-test-password';
  let attempts = 0;
  await page.route('**/auth/v1/**', async route => {
    if (route.request().url().includes('/token?grant_type=password')) {
      attempts++;
      const body = route.request().postDataJSON();
      expect(body.email).toBe('fictional@example.com');
      expect(body.password).toBe(password);
      await route.fulfill({ status: 400, json: { code: 'invalid_credentials', msg: 'Invalid login credentials' } });
    } else await route.abort();
  });
  await page.goto('/login');
  await page.getByText('チームテスト用ログイン', { exact: true }).press('Enter');
  const email = page.getByLabel('テストアカウントのメールアドレス');
  const secret = page.getByLabel('テストアカウントのパスワード');
  await email.fill('fictional@example.com');
  await secret.fill(password);
  await secret.press('Enter');
  await expect(page.getByRole('alert')).toContainText('メールアドレスとパスワードを確認');
  await expect(email).toHaveValue('fictional@example.com');
  await expect(secret).toHaveValue('');
  expect(attempts).toBe(1);
  expect(await page.evaluate(value => [location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage)]
    .some(data => data.includes(value)), password)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await secret.fill(password);
  await expect(page.getByRole('button', { name: 'テストアカウントでログイン', exact: true })).toBeEnabled();
});
