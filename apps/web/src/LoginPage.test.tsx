import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import LoginPage from './LoginPage';

const auth = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  signInWithOAuth: vi.fn(),
  signInWithOtp: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock('./supabase', () => ({ supabase: { auth } }));

afterEach(() => {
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
