import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import OrganizationApp from './OrganizationApp';

beforeEach(() => { history.replaceState(null, '', '/organizations'); localStorage.clear(); });
afterEach(cleanup);
const profile = { id: 'user', displayName: '全体の名前', avatarUrl: null, bio: 'ひな形' };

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
