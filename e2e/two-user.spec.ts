// Issue #32: two members keep a conversation on screen; a member of another organization sees nothing.
// Runs only when TWO_USER_E2E=1, against a real API and PostgreSQL. Supabase Auth is replaced by a local
// stand-in that answers /auth/v1/user the way apps/api/app/auth.py expects, so real Google sign-in is not covered.
// Setup: docs/mvp-verification-two-user.md
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { expect, test, type Page, type Locator } from '@playwright/test';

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
  if (!/127\.0\.0\.1:47324\/koko_latest_test$/.test(process.env.DATABASE_URL ?? '')) throw new Error('Use a dedicated local test database');
  const python = process.env.E2E_PYTHON;
  const out = execFileSync(python ?? 'uv', [...(python ? [] : ['run', '--frozen', 'python']), '-m', 'app.invitations', '--create', name],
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
  await page.addInitScript(([key,value]) => localStorage.setItem(key, value), [process.env.E2E_STORAGE_KEY ?? 'sb-localhost-auth-token', JSON.stringify(session)]);
  const response = await fetch(apiUrl + '/api/v1/account/organizations', { headers: { authorization: 'Bearer ' + token } });
  const { items } = await response.json();
  await page.goto('/orgs/' + items[0].id + '/home');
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
  await pageA.getByRole('button', { name: '一覧表示' }).click();
  await pageA.getByRole('button', { name: '＋ 投稿する' }).click();
  await pageA.getByLabel('タグ（任意・カンマ区切りで3件まで）').fill('写真');
  await pageA.getByLabel('本文').fill(body);
  await pageA.getByRole('button', { name: '投稿する', exact: true }).click();
  await expect(pageA.getByRole('button', { name: new RegExp(body) })).toBeVisible();

  const pageB = await (await browser.newContext()).newPage();
  await signIn(pageB, b);
  await pageB.getByRole('button', { name: /#写真/ }).press('Enter');
  await pageB.getByRole('button', { name: new RegExp(body) }).press('Enter');
  const dialog = pageB.getByRole('dialog', { name: '投稿詳細' });
  const author = dialog.getByRole('link', { name: '検証A', exact: true });
  const org = new URL(pageB.url()).pathname.replace(/\/home$/, '');
  await expect(author).toHaveAttribute('href', org + '/members/' + users.get(a));
  const [profile] = await Promise.all([pageB.context().waitForEvent('page'), author.click({ modifiers: ['ControlOrMeta'] })]);
  await expect(profile.getByRole('heading', { name: '検証A' })).toBeVisible();
  await expect(profile.getByRole('link', { name: 'フォロワー', exact: true }))
    .toHaveAttribute('href', org + '/members/' + users.get(a) + '/followers');
  await profile.close();
  await dialog.getByRole('button', { name: /いいね 0/ }).click();
  await expect(dialog.getByRole('button', { name: /いいね 1/ })).toHaveAttribute('aria-pressed', 'true');

  await pageB.reload();
  await expect(pageB.getByRole('dialog', { name: '投稿詳細' })).toBeVisible();
  await expect(pageB.getByRole('dialog').getByRole('button', { name: /いいね 1/ }))
    .toHaveAttribute('aria-pressed', 'true');
  await pageA.reload();
  await pageA.getByRole('button', { name: new RegExp(body) }).press('Enter');
  await expect(pageA.getByRole('dialog').getByRole('button', { name: /いいね 1/ }))
    .toHaveAttribute('aria-pressed', 'false');
});

test('two members form a community and can compose from it', async ({ page }) => {
  await signIn(page, b);
  await page.getByRole('button', { name: '＋ 投稿する' }).click();
  await page.getByLabel(/タグ（任意/).fill('写真');
  await page.getByLabel(/^本文/).fill('写真のファイルを日付で整理しました');
  await page.getByRole('button', { name: '投稿する', exact: true }).click();
  const island = page.getByRole('button', { name: /#写真/ });
  await expect(island.getByText('参加 2人')).toBeVisible();
  await expect(island.getByText('投稿 2件')).toBeVisible();
  await island.press('Enter');
  await page.getByRole('button', { name: 'この話題で投稿' }).click();
  await expect(page.getByLabel(/タグ（任意/)).toHaveValue('写真');
  await page.getByLabel(/^本文/).fill('写真の整理を自動化したい');
  await page.getByRole('button', { name: '投稿する', exact: true }).click();
  // 投稿後は同じ話題の投稿一覧に戻り、新しい投稿が中央に表示される。
  const room = page.getByRole('dialog', { name: '#写真' });
  await expect(room.getByText('投稿 3件')).toBeVisible();
  await room.getByRole('button', { name: /写真の整理を自動化したい/ }).press('Enter');
  await page.getByRole('button', { name: '関連する投稿' }).click();
  await expect(page.getByText(/関連度 \d+%/).first()).toBeVisible();
});

test('related topics connect posts without a common tag', async ({ page }) => {
  for (const [token, title, text, tags] of [
    [a, '文化祭ゲームの敵移動', '迷路で敵の最短経路を求めるアルゴリズムを作りたい', []],
    [b, 'BFSの練習', '幅優先探索で最短経路を求める実装をした', ['AtCoder']],
  ] as const) {
    const response = await page.request.post(apiUrl + '/api/v1/posts', {
      headers: { authorization: 'Bearer ' + token }, data: { title, body: text, tags },
    });
    expect(response.ok()).toBe(true);
  }
  await signIn(page, a);
  await page.getByRole('button', { name: /#AtCoder/ }).press('Enter');
  const island = page.getByRole('dialog');
  await expect(island.getByText('BFSの練習')).toBeVisible();
  await openCard(island, /文化祭ゲームの敵移動/);
  await page.getByRole('button', { name: '関連する投稿' }).click();
  const candidate = page.getByRole('dialog', { name: '投稿詳細' }).getByRole('button', { name: /BFSの練習/ });
  await expect(candidate).toContainText(/関連度 \d+%/);
  await expect(candidate).toContainText(/共通のキーワード|近いテーマ|本文に話題/);
  await candidate.click();
  await expect(page.getByRole('dialog', { name: '関連する会話' }).getByRole('heading', { name: 'BFSの練習' })).toBeVisible();
});

test('tag-to-text matches show field keywords, an isolated post and the API reason', async ({ page }) => {
  const code = invite('話題別表示検証');
  const author = await member(code, '検証用作成者');
  const reader = await member(code, '検証用参加者');
  for (const [token, title, text, tags] of [
    [author, 'アイコン制作', 'アプリのデザインを見直します', ['配色']],
    [reader, '画面設計', '配色を調整してレイアウトを変えました', []],
    [reader, '読書会', '短編小説を持ち寄ります', []],
  ] as const) {
    const response = await page.request.post(apiUrl + '/api/v1/posts', {
      headers: { authorization: 'Bearer ' + token }, data: { title, body: text, tags },
    });
    expect(response.ok()).toBe(true);
  }
  await signIn(page, reader);
  await page.getByRole('button', { name: /タグなし/ }).press('Enter');
  await expect(page.getByText('読書会')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /#配色/ }).press('Enter');
  const island = page.getByRole('dialog');
  await expect(island.getByText('アイコン制作')).toBeVisible();
  await expect(island.getByRole('heading', { level: 2 })).toHaveText(/\S/);
  await expect(island.locator('.room-head p').first()).toHaveText(/\S/);
  await expect(island.getByText('画面設計')).toBeVisible();
  await openCard(island, /画面設計/);
  await page.getByRole('button', { name: '関連する投稿' }).click();
  const candidate = page.getByRole('dialog').getByRole('button', { name: /アイコン制作/ });
  await expect(candidate).toContainText('本文に話題あり：配色');
  await expect(candidate).toContainText(/関連度 [1-9]\d*%/);
});

test('B replies to A and both can reopen the conversation after reload', async ({ browser }) => {
  const response = '日付のフォルダを作る方法を試しました';
  for (const token of [b, a]) {
    const page = await browser.newPage();
    await signIn(page, token);
    await page.getByRole('button', { name: '一覧表示' }).click();
    const open = () => page.getByRole('button', { name: new RegExp(body) }).press('Enter');
    if (token === b) {
      await open();
      await page.getByLabel(/^返信本文/).fill(response);
      await page.getByRole('button', { name: '返信を送信' }).click();
      await expect(page.getByText(response, { exact: true })).toBeVisible();
    }
    await page.reload();
    if (token === a) await open();
    await expect(page.getByRole('dialog', { name: '投稿詳細' })).toBeVisible();
    await expect(page.getByText(response, { exact: true })).toBeVisible();
    await page.close();
  }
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
  await page.route('**/api/v1/orgs/*/posts?*', route => fail ? route.abort() : route.continue());
  await page.route('**/api/v1/orgs/*/posts', route => fail ? route.abort() : route.continue());
  await page.reload();
  await expect(page.getByText('投稿を読み込めませんでした。')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: '再試行' }).click();
  await expect(page.getByText('まだ投稿がありません')).toBeVisible();
});

test('375px wide, the feed fits and works from the keyboard', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 740 } })).newPage();
  await signIn(page, b);
  await page.getByRole('button', { name: /#写真/ }).press('Enter');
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

test('related failure and zero results leave editing, search, deletion and paging usable', async ({ page }) => {
  test.setTimeout(90000);
  const token = await member(invite('追加読み込み検証団体'), '検証E');
  for (let i = 0; i <= 60; i++) {
    const response = await page.request.post(apiUrl + '/api/v1/posts', {
      headers: { authorization: 'Bearer ' + token }, data: { body: '検証記事 ' + i, tags: ['記録'] },
    });
    expect(response.ok()).toBe(true);
  }
  await signIn(page, token);
  await page.getByRole('button', { name: 'もっと見る', exact: true }).click();
  await page.getByRole('button', { name: '一覧表示' }).click();
  await expect(page.getByRole('list', { name: '投稿一覧' }).getByRole('listitem')).toHaveCount(61);
  await page.getByRole('button', { name: 'コミュニティ表示' }).click();
  await page.getByRole('button', { name: /#記録/ }).press('Enter');
  await page.getByRole('button', { name: /検証記事 0/ }).press('Enter');
  const dialog = page.getByRole('dialog', { name: '投稿詳細' });
  await page.route('**/related*', route => route.fulfill({ status: 503 }));
  await dialog.getByRole('button', { name: '関連する投稿' }).click();
  await expect(dialog.getByRole('alert')).toContainText('関連する投稿を取得できませんでした');
  await page.unroute('**/related*');
  await dialog.getByRole('button', { name: '再試行' }).click();
  await expect(dialog.getByText('関連する投稿がありません')).toBeVisible();
  await dialog.getByRole('button', { name: '編集', exact: true }).click();
  await dialog.getByLabel(/^本文/).fill('変更済みの検証記事');
  await dialog.getByRole('button', { name: '保存する' }).click();
  await expect(dialog.getByText('変更済みの検証記事', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('searchbox', { name: 'キーワード' }).fill('変更済み');
  await page.getByRole('button', { name: '検索', exact: true }).click();
  await page.getByRole('list', { name: '投稿一覧' }).getByText('変更済みの検証記事').click();
  page.once('dialog', prompt => prompt.accept());
  await dialog.getByRole('button', { name: '削除', exact: true }).click();
  await expect(dialog.getByText('削除済みの投稿です')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('条件に一致する投稿がありません')).toBeVisible();
});

// 左右のカードは選ぶと中央に移るので、中央に来てから詳細を開く。
async function openCard(room: Locator, name: RegExp) {
  const card = room.getByRole('button', { name });
  if (await card.getAttribute('aria-haspopup') !== 'dialog') await card.click();
  await expect(card).toHaveAttribute('aria-haspopup', 'dialog');
  await card.press('Enter');
}
