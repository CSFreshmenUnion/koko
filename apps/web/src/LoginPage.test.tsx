import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import LoginPage from './LoginPage';

const auth = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  signInWithOAuth: vi.fn(),
  signInWithOtp: vi.fn(),
  signOut: vi.fn(),
  refreshSession: vi.fn(),
}));
vi.mock('./supabase', () => ({ supabase: { auth } }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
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

it.each([
  [404, 'INVALID_INVITE_CODE', '招待コードが無効です。'],
  [409, 'ALREADY_JOINED', '団体への参加記録があります。'],
  [429, 'RATE_LIMITED', '時間をおいて再試行してください。'],
])('shows the API message for an invite rejected with %i', async (status, code, message) => {
  auth.onAuthStateChange.mockImplementation((callback) => {
    callback('INITIAL_SESSION', { access_token: 'token', user: { id: 'member-a' } });
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ displayName: 'メンバー', organization: null, profileCompleted: false }))
    .mockResolvedValueOnce(Response.json({ error: { code, message } }, { status })));
  render(<LoginPage />);
  await userEvent.type(await screen.findByLabelText('招待コード'), 'wrong');
  await userEvent.click(screen.getByRole('button', { name: '団体に参加' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByLabelText('招待コード')).toHaveValue('wrong');
});

it('shows a Japanese message and keeps the input when the network fails', async () => {
  auth.onAuthStateChange.mockImplementation((callback) => {
    callback('INITIAL_SESSION', { access_token: 'token', user: { id: 'member-a' } });
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ displayName: 'メンバー', organization: { id: 'o', name: 'LoGeek' }, profileCompleted: false }))
    .mockRejectedValueOnce(new TypeError('Failed to fetch')));
  render(<LoginPage />);
  await userEvent.type(await screen.findByLabelText('表示名'), 'やまだ');
  await userEvent.click(screen.getByRole('button', { name: 'プロフィールを保存' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('接続を確認できませんでした。再試行してください');
  expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('表示名')).toHaveValue('やまだ');
});

it('checks membership and submits the invite with the Supabase access token', async () => {
  auth.onAuthStateChange.mockImplementation((callback) => {
    callback('INITIAL_SESSION', { access_token: 'test-access-token' });
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ displayName: 'メンバー', organization: null, profileCompleted: false }))
    .mockResolvedValueOnce(Response.json({
      displayName: 'メンバー', organization: { id: 'test', name: 'LoGeek' }, profileCompleted: false,
    }))
    .mockResolvedValueOnce(Response.json({
      displayName: 'テスト', organization: { id: 'test', name: 'LoGeek' }, profileCompleted: true,
    }))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  vi.stubGlobal('fetch', request);
  render(<LoginPage />);
  await userEvent.type(await screen.findByLabelText('招待コード'), ' test-code ');
  await userEvent.click(screen.getByRole('button', { name: '団体に参加' }));
  await userEvent.type(await screen.findByLabelText('表示名'), 'テスト');
  await userEvent.click(screen.getByRole('button', { name: 'プロフィールを保存' }));
  expect(await screen.findByText('まだ投稿がありません')).toBeInTheDocument();
  expect(location.pathname).toBe('/');
  expect(request).toHaveBeenCalledWith('/api/v1/me', expect.objectContaining({
    headers: { Authorization: 'Bearer test-access-token' },
  }));
  expect(request).toHaveBeenCalledWith('/api/v1/organizations/join', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ inviteCode: 'test-code' }),
  }));
  expect(request).toHaveBeenCalledWith('/api/v1/me', expect.objectContaining({
    method: 'PATCH',
    body: JSON.stringify({ displayName: 'テスト' }),
  }));
});

const member = { displayName: '空', organization: { id: 'org', name: 'LoGeek' }, profileCompleted: true };
function sessionMock() {
  let emit!: (event: string, session: { access_token: string; user: { id: string } }) => void;
  auth.onAuthStateChange.mockImplementation(callback => {
    emit = callback;
    callback('INITIAL_SESSION', { access_token: 'first', user: { id: 'one' } });
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  const request = vi.fn().mockResolvedValueOnce(Response.json(member));
  vi.stubGlobal('fetch', request);
  return { request, refresh: () => act(() => emit('TOKEN_REFRESHED', { access_token: 'next', user: { id: 'one' } })) };
}

it('keeps the search and paused state on refresh, and uses the new token', async () => {
  const { request, refresh } = sessionMock();
  request.mockImplementation(async () => Response.json({ items: [], nextCursor: null }));
  render(<LoginPage />);
  await userEvent.click(await screen.findByText('動きを止める'));
  await userEvent.type(await screen.findByLabelText('キーワード'), 'test{Enter}');
  refresh();
  expect(screen.getByLabelText('キーワード')).toHaveValue('test');
  await userEvent.click(screen.getByText('検索を解除'));
  expect(screen.getByText('動きを再開')).toBeVisible();
  expect(request).toHaveBeenLastCalledWith('/api/v1/posts?limit=60', expect.objectContaining({
    headers: { Authorization: 'Bearer next' },
  }));
});

it('returns to login when a rejected session cannot refresh', async () => {
  const { request } = sessionMock();
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  auth.refreshSession.mockResolvedValue({ data: { session: null }, error: new Error() });
  auth.signOut.mockResolvedValue({ error: null });
  render(<LoginPage />);
  expect(await screen.findByText('Googleでログイン')).toBeVisible();
  expect(location.pathname).toBe('/login');
  expect(screen.queryByText('再試行')).toBeNull();
});

it('retains a failed draft and shows the created post once on home', async () => {
  const { request } = sessionMock();
  const post = { id: 'p', title: null, body: 'メモ', tags: ['UI'], author: { displayName: '空' },
    createdAt: new Date().toISOString(), replyCount: 0, likeCount: 0, likedByMe: false };
  request.mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json(post, { status: 201 }))
    .mockResolvedValueOnce(Response.json({ items: [post], nextCursor: null }));
  render(<LoginPage />);
  await userEvent.click(await screen.findByText('＋ 投稿する'));
  expect(location.pathname).toBe('/posts/new');
  const submit = screen.getByText('投稿する');
  expect(submit).toBeDisabled();
  await userEvent.type(screen.getByLabelText(/本文/), 'メモ');
  await userEvent.type(screen.getByLabelText(/タグ/), 'ＵＩ,ui');
  await userEvent.click(submit);
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.getByLabelText(/本文/)).toHaveValue('メモ');
  expect(screen.getByLabelText(/タグ/)).toHaveValue('ＵＩ,ui');
  expect(request).toHaveBeenCalledWith('/api/v1/posts', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ body: 'メモ', tags: ['UI'] }),
    headers: { Authorization: 'Bearer first', 'Content-Type': 'application/json' },
  }));
  await userEvent.click(submit);
  expect(await screen.findByText('メモ')).toBeVisible();
  expect(location.pathname).toBe('/');
});

it('retries /me once after a 401 with the refreshed token', async () => {
  const { request } = sessionMock();
  request.mockReset().mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json(member))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  auth.refreshSession.mockResolvedValue({ data: { session: { access_token: 'valid', user: { id: 'one' } } } });
  render(<LoginPage />);
  expect(await screen.findByText('まだ投稿がありません')).toBeVisible();
  expect(auth.refreshSession).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenNthCalledWith(2, '/api/v1/me', expect.objectContaining({
    headers: { Authorization: 'Bearer valid' },
  }));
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
  await userEvent.click(button);
  expect(auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: id,
    options: { redirectTo: new URL('/login', window.location.origin).href },
  });
  expect(await screen.findByRole('alert')).toHaveTextContent(label + 'ログインを開始できませんでした。');
  for (const other of screen.getAllByRole('button', { name: /でログイン$/ })) expect(other).toBeEnabled();

  let finish: (value: { error: null }) => void = () => {};
  auth.signInWithOAuth.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await userEvent.click(button);
  expect(screen.getByRole('button', { name: label + 'に移動しています…' })).toBeDisabled();
  for (const other of screen.getAllByRole('button', { name: /でログイン$/ })) expect(other).toBeDisabled();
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
