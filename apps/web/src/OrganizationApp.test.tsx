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

test('shows an empty organization list without forcing an invitation form', async () => {
  const request = vi.fn(async (path: string) => Response.json(path.endsWith('/organizations') ? { items: [] } : profile));
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  expect(await screen.findByRole('heading', { name: '所属団体一覧' })).toBeVisible();
  expect(screen.getByRole('link', { name: '団体を作成' })).toHaveAttribute('href', '/organizations/new');
  expect(screen.getByRole('link', { name: '招待コードで団体に参加' })).toHaveAttribute('href', '/organizations/join');
  expect(screen.queryByLabelText('招待コード')).not.toBeInTheDocument();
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
