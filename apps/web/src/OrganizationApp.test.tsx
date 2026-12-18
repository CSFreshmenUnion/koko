import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import OrganizationApp from './OrganizationApp';

beforeEach(() => { history.replaceState(null, '', '/organizations'); localStorage.clear(); });
afterEach(cleanup);
const profile = { id: 'user', displayName: '全体の名前', avatarUrl: null, bio: 'ひな形' };

test('keeps failed edits, saves only to A and refreshes only the current author in restored posts', async () => {
  history.replaceState(null, '', '/orgs/a/home');
  let member = { ...profile, displayName: '旧名', visibility: 'org', tags: [] };
  const posts = ['user', 'other'].map(id => ({
    id, author: { id, displayName: '旧名' }, body: id, tags: [], createdAt: '2026-01-01', replyCount: 0, likeCount: 0,
  }));
  let attempts = 0;
  const request = vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith('/organizations')) return Response.json({ items: [{ id: 'a', name: '団体A' }, { id: 'b', name: '団体B' }] });
    if (path.endsWith('/account')) return Response.json(profile);
    if (path.endsWith('/me')) {
      if (options?.method === 'PATCH') {
        if (!attempts++) return new Response(null, { status: 503 });
        member = { ...member, ...JSON.parse(String(options.body)) };
      }
      return Response.json(member);
    }
    if (path.endsWith('/field?limit=60')) return Response.json({ clusters: [], isolated: posts, bridgeEdges: [] });
    return Response.json(path.includes('/posts') ? { items: posts, nextCursor: null } : []);
  });
  render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: '一覧表示' }));
  await screen.findByText('other');
  fireEvent.click(screen.getByRole('link', { name: 'マイページ' }));
  fireEvent.click(await screen.findByText('プロフィールを編集'));
  const name = await screen.findByLabelText(/^表示名/);
  fireEvent.change(name, { target: { value: '新名' } });
  fireEvent.change(screen.getByLabelText('プロフィールの公開範囲'), { target: { value: 'private' } });
  fireEvent.click(screen.getByText('保存する'));
  await screen.findByText(/保存できませんでした/);
  expect(name).toHaveValue('新名');
  expect(screen.getByLabelText('プロフィールの公開範囲')).toHaveValue('private');
  fireEvent.click(screen.getByText('保存する'));
  await screen.findByText('保存しました');
  expect(request.mock.calls.filter(([, o]) => o?.method === 'PATCH').map(([p]) => p))
    .toEqual(['/api/v1/orgs/a/me', '/api/v1/orgs/a/me']);
  fireEvent.click(screen.getByRole('link', { name: 'ホーム' }));
  await screen.findByText('other');
  expect(screen.getAllByText('新名', { selector: '.post-row-author' })).toHaveLength(1);
  expect(screen.getAllByText('旧名', { selector: '.post-row-author' })).toHaveLength(1);
});

test.each([['a', '団体Aの名前', 'private'], ['b', '団体Bの名前', 'org']])(
  'uses only the profile and visibility of organization %s', async (id, displayName, visibility) => {
    history.replaceState(null, '', '/orgs/' + id + '/settings');
    const request = vi.fn(async (path: string) => {
      if (path.endsWith('/organizations')) return Response.json({ items: [{ id: 'a', name: '団体A' }, { id: 'b', name: '団体B' }] });
      if (path === '/api/v1/orgs/' + id + '/me') return Response.json({
        ...profile, displayName, visibility, avatarUrl: 'https://example.test/' + id, tags: [],
      });
      return Response.json(profile);
    });
    const { container } = render(<OrganizationApp identity="user" request={request} logout={vi.fn()} />);
    expect(await screen.findByLabelText(/^表示名/)).toHaveValue(displayName);
    expect(screen.getByLabelText('プロフィールの公開範囲')).toHaveValue(visibility);
    expect(screen.queryByText('全体の名前')).not.toBeInTheDocument();
    const avatar = container.querySelector('img.profile-avatar')!;
    expect(avatar).toHaveAttribute('src', 'https://example.test/' + id);
    fireEvent.error(avatar);
    expect(container.querySelector('span.profile-avatar')).toHaveTextContent('団');
  },
);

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
