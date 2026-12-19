import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import OrganizationApp from './OrganizationApp';

beforeEach(() => { history.replaceState(null, '', '/organizations'); localStorage.clear(); });
afterEach(cleanup);
const profile = { id: 'user', displayName: '全体の名前', avatarUrl: null, bio: 'ひな形' };

test('waits for the destination membership before mounting a different organization feed', async () => {
  history.replaceState(null, '', '/orgs/a/home');
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>(done => { resolve = done; });
  const request = vi.fn(async (path: string) => {
    if (path.endsWith('/organizations')) return Response.json({ items: [{ id: 'a', name: '団体A' }, { id: 'b', name: '団体B' }] });
    if (path === '/api/v1/orgs/b/me') return pending;
    if (path.includes('/posts')) return Response.json({ items: [], nextCursor: null });
    if (path.includes('/recommendations')) return Response.json([]);
    return Response.json(profile);
  });
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  await screen.findByRole('heading', { name: 'ホーム' });
  act(() => {
    history.pushState(null, '', '/orgs/b/home');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(screen.queryByText('全体の名前')).toBeNull();
  expect(request.mock.calls.some(([path]) => path.startsWith('/api/v1/orgs/b/posts'))).toBe(false);
  resolve(Response.json({ ...profile, displayName: 'Bの名前' }));
  expect(await screen.findByText('Bの名前')).toBeVisible();
  expect(screen.getByRole('link', { name: 'マイページ' })).toHaveAttribute('href', '/orgs/b/me');
  expect(request.mock.calls.some(([path]) => path.startsWith('/api/v1/orgs/b/posts'))).toBe(true);
});

test('retries loading a private template without exposing organization tags', async () => {
  history.replaceState(null, '', '/account');
  const request = vi.fn(async (path: string) => Response.json(path.endsWith('/organizations') ? { items: [] }
    : { ...profile, bio: '', tags: [{ name: '団体限定' }] }));
  request.mockResolvedValueOnce(new Response(null, { status: 503 }));
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  fireEvent.click(await screen.findByText('再試行'));
  expect(await screen.findByText('自己紹介はまだありません。')).toBeVisible();
  expect(screen.getByText(/自動設定/)).toBeVisible();
  expect(screen.getByText(/すでに参加/)).toBeVisible();
  expect(screen.queryByText(/団体限定/)).toBeNull();
});

test('validates template limits and keeps the draft through cancelled discard and failed save', async () => {
  history.replaceState(null, '', '/account/settings');
  let attempts = 0;
  const request = vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith('/organizations')) return Response.json({ items: [] });
    if (options?.method !== 'PATCH') return Response.json(profile);
    if (++attempts === 1) throw new TypeError('offline');
    return Response.json({ ...profile, ...JSON.parse(String(options.body)) });
  });
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  const name = await screen.findByLabelText('表示名');
  const bio = screen.getByLabelText('自己紹介');
  const submit = screen.getByText('保存して進む');
  for (const n of [0, 1, 31, 30]) {
    fireEvent.change(name, { target: { value: '名'.repeat(n) } });
    expect(submit.matches(':disabled')).toBe(n === 0 || n > 30);
  }
  fireEvent.change(bio, { target: { value: '文'.repeat(501) } });
  expect(submit).toBeDisabled();
  const text = '文'.repeat(499) + '🌸';
  fireEvent.change(bio, { target: { value: text } });
  expect(submit).toBeEnabled();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  try {
    fireEvent.click(screen.getByText('変更せず戻る'));
    expect(confirm).toHaveBeenCalledOnce();
    expect(bio).toHaveValue(text);
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('再試行');
    expect(name).toHaveValue('名'.repeat(30));
    expect(bio).toHaveValue(text);
    fireEvent.click(submit);
    await screen.findByRole('heading', { name: '全体プロフィール' });
    expect(screen.getByText(text)).toBeVisible();
    expect(JSON.parse(String(request.mock.calls.at(-1)?.[1]?.body))).toEqual({ displayName: '名'.repeat(30), bio: text });
  } finally { confirm.mockRestore(); }
});

test('shows an empty organization list without forcing an invitation form', async () => {
  const request = vi.fn(async (path: string) => Response.json(path.endsWith('/organizations') ? { items: [] } : profile));
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  expect(await screen.findByRole('heading', { name: '所属団体一覧' })).toBeVisible();
  expect(screen.getByRole('link', { name: '団体を作成' })).toHaveAttribute('href', '/organizations/new');
  expect(screen.getByRole('link', { name: '招待コードで団体に参加' })).toHaveAttribute('href', '/organizations/join');
  expect(screen.queryByLabelText('招待コード')).not.toBeInTheDocument();
});

test('retries a failed membership list and retains the join link with one membership', async () => {
  const request = vi.fn(async (path: string) => Response.json(path.endsWith('/organizations')
    ? { items: [{ id: 'a', name: '団体A' }] } : profile));
  request.mockResolvedValueOnce(Response.json(profile)).mockResolvedValueOnce(new Response(null, { status: 503 }));
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  fireEvent.click(await screen.findByText('再試行'));
  expect(await screen.findByRole('link', { name: '団体A' })).toHaveAttribute('href', '/orgs/a/home');
  expect(screen.getByText('招待コードで団体に参加')).toHaveAttribute('href', '/organizations/join');
});

test('blocks duplicate submissions and honors Retry-After before retrying', async () => {
  history.replaceState(null, '', '/organizations/join');
  let attempts = 0;
  const request = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method !== 'POST') return Response.json(path.endsWith('/organizations') ? { items: [] } : profile);
    attempts++;
    return Response.json({ error: { code: 'RATE_LIMITED', message: '時間をおいて再試行してください。' } },
      { status: 429, headers: { 'Retry-After': '2' } });
  });
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  const input = await screen.findByLabelText('招待コード');
  const form = input.closest('form')!;
  fireEvent.change(input, { target: { value: 'fictional' } });
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(await screen.findByText('2秒後に再試行できます。')).toBeVisible();
  fireEvent.submit(form);
  expect(attempts).toBe(1);
  const button = screen.getByRole('button', { name: '団体に参加' });
  expect(button).toBeDisabled();
  await waitFor(() => expect(button).toBeEnabled(), { timeout: 3500 });
  expect(input).toHaveValue('fictional');
  expect(screen.queryByRole('alert')).toBeNull();
});

test('organization links can be opened independently by the browser', async () => {
  const request = vi.fn(async (path: string) => Response.json(path.endsWith('/organizations') ? {
    items: [{ id: 'a', name: '団体A' }, { id: 'b', name: '団体B' }],
  } : profile));
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  expect(await screen.findByRole('link', { name: '団体A' })).toHaveAttribute('href', '/orgs/a/home');
  expect(screen.getByRole('link', { name: '団体B' })).toHaveAttribute('href', '/orgs/b/home');
});

test('edits the template through account API without updating an organization', async () => {
  history.replaceState(null, '', '/account/settings');
  const request = vi.fn(async (path: string, options?: RequestInit) => Response.json(path.endsWith('/organizations') ? { items: [] }
    : options?.method === 'PATCH' ? { ...profile, ...JSON.parse(String(options.body)) } : profile));
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('表示名'), { target: { value: '新しい全体名' } });
  fireEvent.click(screen.getByRole('button', { name: '保存して進む' }));
  await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/account', expect.objectContaining({ method: 'PATCH' })));
  expect(request.mock.calls.some(([path]) => path.includes('/orgs/'))).toBe(false);
});
