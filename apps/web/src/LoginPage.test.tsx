import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import LoginPage from './LoginPage';

const auth = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  signInWithOAuth: vi.fn(),
  signInWithOtp: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  refreshSession: vi.fn(),
}));
vi.mock('./supabase', () => ({ supabase: { auth } }));

it.each([[false, 'true'], [true, 'false']])('does not expose team password login with DEV=%s and flag=%s', async (development, flag) => {
  vi.stubEnv('DEV', development);
  vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', flag);
  auth.onAuthStateChange.mockImplementation(callback => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  render(<LoginPage />);
  await screen.findByLabelText('メールアドレス');
  expect(screen.queryByLabelText('テストアカウントのパスワード')).toBeNull();
});

it.each([[true, true], [false, false]])('defaults team password login to %s when flag is unset and DEV=%s', async (expected, development) => {
  vi.stubEnv('DEV', development);
  vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', '');
  auth.onAuthStateChange.mockImplementation(callback => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  render(<LoginPage />);
  await screen.findByLabelText('メールアドレス');
  if (expected) {
    expect(screen.getByText('チームテスト用ログイン')).toBeVisible();
  } else {
    expect(screen.queryByText('チームテスト用ログイン')).toBeNull();
  }
});

it('authenticates a team test account and clears its password without sending a magic link', async () => {
  vi.stubEnv('DEV', true);
  vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'true');
  auth.onAuthStateChange.mockImplementation(callback => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  auth.signInWithPassword.mockResolvedValue({ error: null });
  render(<LoginPage />);
  await userEvent.click(await screen.findByText('チームテスト用ログイン'));
  const password = screen.getByLabelText('テストアカウントのパスワード');
  await userEvent.type(screen.getByLabelText('テストアカウントのメールアドレス'), 'owner@example.com');
  await userEvent.type(password, 'fictional-test-password');
  await userEvent.click(screen.getByRole('button', { name: 'テストアカウントでログイン' }));
  expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'owner@example.com', password: 'fictional-test-password' });
  expect(password).toHaveValue('');
  expect(auth.signInWithOtp).not.toHaveBeenCalled();
});

it('blocks repeated test login submissions and keeps only the email after a failure', async () => {
  vi.stubEnv('DEV', true);
  vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'true');
  auth.onAuthStateChange.mockImplementation(callback => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  let finish!: (result: { error: Error }) => void;
  auth.signInWithPassword.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  render(<LoginPage />);
  await userEvent.click(await screen.findByText('チームテスト用ログイン'));
  const email = screen.getByLabelText('テストアカウントのメールアドレス');
  const password = screen.getByLabelText('テストアカウントのパスワード');
  await userEvent.type(email, 'member@example.com');
  await userEvent.type(password, 'fictional-test-password');
  const submit = screen.getByRole('button', { name: 'テストアカウントでログイン' });
  await userEvent.click(submit);
  await userEvent.click(submit);
  expect(submit).toBeDisabled();
  expect(email).toBeDisabled();
  expect(password).toBeDisabled();
  expect(auth.signInWithPassword).toHaveBeenCalledTimes(1);
  await act(async () => finish({ error: new Error('Invalid login credentials') }));
  expect(await screen.findByRole('alert')).toHaveTextContent('メールアドレスとパスワードを確認');
  expect(email).toHaveValue('member@example.com');
  expect(password).toHaveValue('');
  expect(password).toBeEnabled();
  await userEvent.type(password, 'fictional-retry-password');
  expect(submit).toBeEnabled();
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
  sessionStorage.clear();
});

it('sends a magic link when local email authentication is enabled', async () => {
  vi.stubEnv('VITE_SUPABASE_LOCAL_EMAIL_AUTH', 'true');
  auth.onAuthStateChange.mockImplementation((callback) => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  auth.signInWithOtp.mockResolvedValue({ error: null });
  render(<LoginPage />);
  await userEvent.type(await screen.findByLabelText('テスト用メールアドレス'), 'member@example.com');
  await userEvent.click(screen.getByRole('button', { name: 'ログインリンクを送る' }));
  expect(await screen.findByText(/ローカルのメール受信箱/)).toBeInTheDocument();
  expect(auth.signInWithOtp).toHaveBeenCalledWith({
    email: 'member@example.com',
    options: { emailRedirectTo: new URL('/login', window.location.origin).href },
  });
});

it('starts Google OAuth with the app login URL as the return destination', async () => {
  auth.onAuthStateChange.mockImplementation((callback) => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  auth.signInWithOAuth.mockResolvedValue({ error: null });
  render(<LoginPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Googleでログイン' }));
  expect(auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: 'google',
    options: { redirectTo: new URL('/login', window.location.origin).href },
  });
});

it('offers email links alongside Google outside local development', async () => {
  vi.stubEnv('DEV', false);
  auth.onAuthStateChange.mockImplementation(callback => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  auth.signInWithOtp.mockResolvedValue({ error: null });
  render(<LoginPage />);
  expect(await screen.findByRole('button', { name: 'Googleでログイン' })).toBeVisible();
  const submit = screen.getByRole('button', { name: 'ログインリンクを送る' });
  expect(submit).toBeDisabled();
  await userEvent.type(screen.getByLabelText('メールアドレス'), 'member@example.com');
  await userEvent.click(submit);
  expect(auth.signInWithOtp).toHaveBeenCalledWith({
    email: 'member@example.com',
    options: { emailRedirectTo: new URL('/login', window.location.origin).href },
  });
  expect(await screen.findByText(/このブラウザでログインリンク/)).toBeVisible();
  expect(screen.queryByText(/ローカルのメール受信箱/)).toBeNull();
});

it('keeps the email on failure and prevents duplicate submissions while sending', async () => {
  auth.onAuthStateChange.mockImplementation(callback => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  let finish!: (value: { error: Error }) => void;
  auth.signInWithOtp.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  render(<LoginPage />);
  const email = await screen.findByLabelText('メールアドレス');
  await userEvent.type(email, 'member@example.com');
  const submit = screen.getByRole('button', { name: 'ログインリンクを送る' });
  await userEvent.click(submit);
  expect(submit).toBeDisabled();
  expect(email).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Googleでログイン' })).toBeDisabled();
  await act(async () => finish({ error: new Error('rate limited') }));
  expect(await screen.findByRole('alert')).toHaveTextContent('ログインリンクを送信できませんでした。');
  expect(email).toHaveValue('member@example.com');
  expect(submit).toBeEnabled();
  expect(screen.queryByText(/このブラウザでログインリンク/)).toBeNull();
  expect(auth.signInWithOtp).toHaveBeenCalledTimes(1);
});

it.each(['?error=access_denied', '#error=access_denied&error_description=cancelled'])(
  'explains a failed Google sign-in returned as %s', async (suffix) => {
    window.history.replaceState(null, '', '/login' + suffix);
    auth.onAuthStateChange.mockImplementation((callback) => {
      callback('INITIAL_SESSION', null);
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    render(<LoginPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('ログインできませんでした。');
    expect(screen.getByRole('button', { name: 'Googleでログイン' })).toBeEnabled();
  });

it('enables Google sign-in again when the browser restores the page from its cache', async () => {
  auth.onAuthStateChange.mockImplementation((callback) => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  auth.signInWithOAuth.mockResolvedValue({ error: null });
  render(<LoginPage />);
  const button = await screen.findByRole('button', { name: 'Googleでログイン' });
  await userEvent.click(button);
  expect(button).toBeDisabled();
  act(() => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); });
  expect(button).toBeEnabled();
});

const globalProfile = { id: 'one', displayName: '空', avatarUrl: null, bio: '' };
const member = { ...globalProfile, organization: { id: 'org', name: 'LoGeek' }, profileCompleted: true };
function baseResponse(path: string) {
  if (path === '/api/v1/account') return Response.json(globalProfile);
  if (path === '/api/v1/account/organizations') return Response.json({ items: [{ id: 'org', name: 'LoGeek' }] });
  if (path.endsWith('/me')) return Response.json(member);
  if (path.includes('/recommendations/') || path.endsWith('/members')) return Response.json([]);
  if (path.includes('/field')) return Response.json({ clusters: [], isolated: [], bridgeEdges: [] });
  return Response.json({ items: [], nextCursor: null });
}
function sessionMock(path = '/orgs/org/home') {
  history.replaceState(null, '', path);
  let emit!: (event: string, session: { access_token: string; user: { id: string } }) => void;
  auth.onAuthStateChange.mockImplementation(callback => {
    emit = callback;
    callback('INITIAL_SESSION', { access_token: 'first', user: { id: 'one' } });
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  const request = vi.fn(async (url: string, _options?: RequestInit) => baseResponse(url));
  vi.stubGlobal('fetch', request);
  return { request, refresh: () => act(() => emit('TOKEN_REFRESHED', { access_token: 'next', user: { id: 'one' } })) };
}

it.each([
  [404, 'INVALID_INVITE_CODE', '招待コードが無効です。'],
  [409, 'ALREADY_JOINED', '団体への参加記録があります。'],
  [429, 'RATE_LIMITED', '時間をおいて再試行してください。'],
])('shows the API message for an invite rejected with %i', async (status, code, message) => {
  const { request } = sessionMock('/organizations/join');
  request.mockImplementation(async (path, options) => options?.method === 'POST'
    ? Response.json({ error: { code, message } }, { status }) : baseResponse(path));
  render(<LoginPage />);
  await userEvent.type(await screen.findByLabelText('招待コード'), 'wrong');
  await userEvent.click(screen.getByRole('button', { name: '団体に参加' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByLabelText('招待コード')).toHaveValue('wrong');
});

it('keeps template input and shows Japanese guidance on a network failure', async () => {
  const { request } = sessionMock('/account/settings');
  request.mockImplementation(async (path, options) => {
    if (options?.method === 'PATCH') throw new TypeError('Failed to fetch');
    return baseResponse(path);
  });
  render(<LoginPage />);
  const name = await screen.findByLabelText('表示名');
  await userEvent.clear(name); await userEvent.type(name, 'やまだ');
  await userEvent.click(screen.getByRole('button', { name: '保存して進む' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('接続を確認できませんでした');
  expect(name).toHaveValue('やまだ');
});

it('joins using the bearer token and confirms the copied organization profile', async () => {
  const { request } = sessionMock('/organizations/join');
  request.mockImplementation(async (path, options) => options?.method === 'POST'
    ? Response.json({ organization: { id: 'org', name: 'LoGeek' }, profile: member }, { status: 201 }) : baseResponse(path));
  render(<LoginPage />);
  await userEvent.type(await screen.findByLabelText('招待コード'), ' code ');
  await userEvent.click(screen.getByRole('button', { name: '団体に参加' }));
  expect(await screen.findByRole('heading', { name: '団体プロフィールの確認' })).toBeVisible();
  expect(request).toHaveBeenCalledWith('/api/v1/account/organizations/join', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ inviteCode: 'code' }), headers: { Authorization: 'Bearer first', 'Content-Type': 'application/json' },
  }));
});

it('preserves /organizations/new after sign-in and renders creation form', async () => {
  sessionMock('/organizations/new');
  render(<LoginPage />);
  expect(await screen.findByRole('heading', { name: '団体を作成' })).toBeVisible();
  expect(location.pathname).toBe('/organizations/new');
});

it('keeps the search and paused state on refresh, and uses the new token', async () => {
  const { request, refresh } = sessionMock();
  render(<LoginPage />);
  await userEvent.click(await screen.findByText('動きを止める'));
  await userEvent.type(await screen.findByLabelText('キーワード'), 'test{Enter}');
  refresh();
  expect(screen.getByLabelText('キーワード')).toHaveValue('test');
  expect(screen.queryByText('動きを再開')).toBeNull();
  await userEvent.click(screen.getByText('検索を解除'));
  expect(screen.getByText('動きを再開')).toBeVisible();
  expect(request).toHaveBeenCalledWith('/api/v1/orgs/org/posts?limit=60', expect.objectContaining({ headers: { Authorization: 'Bearer next' } }));
});

it('returns to login when a rejected session cannot refresh', async () => {
  const { request } = sessionMock();
  request.mockImplementation(async () => new Response(null, { status: 401 }));
  auth.refreshSession.mockResolvedValue({ data: { session: null }, error: new Error() });
  auth.signOut.mockResolvedValue({ error: null });
  render(<LoginPage />);
  expect(await screen.findByText('Googleでログイン')).toBeVisible();
  await waitFor(() => expect(location.pathname).toBe('/login'));
});

it('retains a failed organization draft and posts it only to that organization', async () => {
  const { request } = sessionMock();
  const post = { id: 'p', title: null, body: 'メモ', tags: ['UI'], author: { displayName: '空' },
    createdAt: new Date().toISOString(), replyCount: 0, likeCount: 0, likedByMe: false };
  let attempts = 0, created = false;
  request.mockImplementation(async (path, options) => {
    if (options?.method === 'POST') { attempts++; if (attempts === 1) return new Response(null, { status: 503 }); created = true; return Response.json(post, { status: 201 }); }
    if (created && path.includes('/posts?')) return Response.json({ items: [post], nextCursor: null });
    return baseResponse(path);
  });
  render(<LoginPage />);
  await userEvent.click(await screen.findByText('＋ 投稿する'));
  expect(location.pathname).toBe('/orgs/org/posts/new');
  const submit = screen.getByText('投稿する');
  await userEvent.type(screen.getByLabelText(/本文/), 'メモ');
  await userEvent.type(screen.getByLabelText(/タグ/), 'ＵＩ,ui');
  await userEvent.click(submit);
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.getByLabelText(/本文/)).toHaveValue('メモ');
  await userEvent.click(submit);
  await userEvent.click(await screen.findByRole('button', { name: '一覧表示' }));
  expect(await screen.findByText('メモ')).toBeVisible();
  expect(location.pathname).toBe('/orgs/org/home');
  expect(request).toHaveBeenCalledWith('/api/v1/orgs/org/posts', expect.objectContaining({ method: 'POST', body: JSON.stringify({ body: 'メモ', tags: ['UI'] }) }));
});

it('retries account loading once after a 401 with the refreshed token', async () => {
  const { request } = sessionMock('/organizations');
  let first = true;
  request.mockImplementation(async path => { if (first) { first = false; return new Response(null, { status: 401 }); } return baseResponse(path); });
  auth.refreshSession.mockResolvedValue({ data: { session: { access_token: 'valid', user: { id: 'one' } } } });
  render(<LoginPage />);
  expect(await screen.findByRole('heading', { name: '所属団体一覧' })).toBeVisible();
  expect(auth.refreshSession).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('/api/v1/account', expect.objectContaining({ headers: { Authorization: 'Bearer valid' } }));
});

it('restores this tab organization URL after authentication', async () => {
  sessionMock('/login');
  sessionStorage.setItem('logeek.auth.returnPath', '/orgs/org/home');
  render(<LoginPage />);
  expect(await screen.findByRole('heading', { name: 'ホーム' })).toBeVisible();
  expect(location.pathname).toBe('/orgs/org/home');
  expect(sessionStorage.getItem('logeek.auth.returnPath')).toBeNull();
});

it('shows a failed logout while keeping the current organization visible', async () => {
  sessionMock();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  auth.signOut.mockResolvedValue({ error: new Error('offline') });
  render(<LoginPage />);
  await screen.findByRole('heading', { name: 'ホーム' });
  await userEvent.click(await screen.findByRole('button', { name: 'ログアウト' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('ログアウトできませんでした');
  expect(screen.getByRole('heading', { name: 'ホーム' })).toBeVisible();
});

it.each([
  ['google', 'Google'], ['discord', 'Discord'], ['github', 'GitHub'], ['slack_oidc', 'Slack'],
])('starts %s OAuth returning to /login, and shows a retryable error when it cannot start', async (id, label) => {
  vi.stubEnv('VITE_AUTH_PROVIDERS', 'google,discord,github,slack_oidc');
  auth.onAuthStateChange.mockImplementation((callback) => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  auth.signInWithOAuth.mockResolvedValueOnce({ error: new Error('provider is not enabled') });
  render(<LoginPage />);
  const button = await screen.findByRole('button', { name: label + 'でログイン' });
  expect(button.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'ログインリンクを送る' }).querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
  await userEvent.click(button);
  expect(auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: id,
    options: { redirectTo: new URL('/login', window.location.origin).href },
  });
  expect(await screen.findByRole('alert')).toHaveTextContent(label + 'ログインを開始できませんでした。');
  for (const provider of ['Google', 'Discord', 'GitHub', 'Slack']) {
    expect(screen.getByRole('button', { name: provider + 'でログイン' })).toBeEnabled();
  }

  let finish: (value: { error: null }) => void = () => {};
  auth.signInWithOAuth.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await userEvent.click(button);
  expect(screen.getByRole('button', { name: label + 'に移動しています…' })).toBeDisabled();
  for (const provider of ['Google', 'Discord', 'GitHub', 'Slack'].filter(name => name !== label)) {
    expect(screen.getByRole('button', { name: provider + 'でログイン' })).toBeDisabled();
  }
  await userEvent.click(screen.getByRole('button', { name: label + 'に移動しています…' }));
  expect(auth.signInWithOAuth).toHaveBeenCalledTimes(2);
  await act(async () => finish({ error: null }));
});

it('explains that Google is not ready when only the other providers are configured', async () => {
  vi.stubEnv('VITE_AUTH_PROVIDERS', 'discord,github,slack_oidc');
  auth.onAuthStateChange.mockImplementation((callback) => {
    callback('INITIAL_SESSION', null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  render(<LoginPage />);
  expect(await screen.findByText(/Googleログインは準備中です/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Googleでログイン' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Slackでログイン' })).toBeVisible();
  expect(screen.getByLabelText('メールアドレス')).toBeVisible();
  expect(document.title).toBe('ログイン | LoGeek');
});
