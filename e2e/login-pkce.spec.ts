import { expect, test } from '@playwright/test';

// Use a local Supabase stand-in only. Never send mail or visit an external consent page.
test.skip(process.env.LOGIN_PKCE_E2E !== '1', 'Requires all four providers and a local Auth URL');
test.use({ viewport: { width: 375, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', route => route.abort());
  await page.goto('/login');
  await expect(page.getByLabel('メールアドレス', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: '外部アカウントでログイン' }).getByRole('button')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

for (const [label, provider] of [['Google', 'google'], ['Discord', 'discord'], ['GitHub', 'github'], ['Slack', 'slack_oidc']] as const) {
  test(label + ' uses PKCE and returns to a usable login after denial', async ({ page }) => {
    const login = new URL('/login', page.url()).href;
    let valid = false;
    await page.route('**/auth/v1/authorize**', route => {
      const params = new URL(route.request().url()).searchParams;
      valid = params.get('provider') === provider && params.get('redirect_to') === login &&
        params.get('code_challenge_method')?.toLowerCase() === 's256' && !!params.get('code_challenge');
      return route.fulfill({ status: 302, headers: { location: login + '?error=access_denied' } });
    });
    const button = page.getByRole('button', { name: label + 'でログイン' });
    for (let i = 0; i < 4 && !(await button.evaluate(el => el === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('ログインできませんでした');
    expect(valid).toBe(true);
    await expect(button).toBeEnabled();
  });
}

test('email link uses PKCE and the same login origin without delivering mail', async ({ page }) => {
  const login = new URL('/login', page.url()).href;
  let valid = false;
  await page.route('**/auth/v1/otp**', route => {
    const request = route.request();
    const body = request.postDataJSON();
    valid = new URL(request.url()).searchParams.get('redirect_to') === login &&
      body.code_challenge_method?.toLowerCase() === 's256' && !!body.code_challenge;
    return route.fulfill({ json: {} });
  });
  const input = page.getByLabel('メールアドレス', { exact: true });
  await input.fill('fictional@example.invalid');
  await input.press('Enter');
  await expect(page.getByRole('status')).toContainText('このブラウザでログインリンク');
  expect(valid).toBe(true);
});
