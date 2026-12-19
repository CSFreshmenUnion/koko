import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import { createFeed } from './pages/feed';
import HomePage from './pages/HomePage';
import { createAccounts } from './pages/profileApi';
import type { ActivityRankingApi } from './pages/ActivityRanking';

vi.mock('./supabase', () => ({ supabase: null }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  sessionStorage.clear();
  localStorage.clear();
});

it('keeps the feed private without Supabase', () => {
  render(<App />);
  expect(screen.getByText(/接続設定/)).toBeVisible();
  expect(screen.queryByText('ホーム')).toBeNull();
});

it('shows homepage recommendations and opens the member search', async () => {
  const member = { id: 'member-a', displayName: '蒼', tags: [{ name: '写真', kind: 'hobby', visibility: 'org' }] };
  const send = vi.fn(async (path: string) => {
    if (path === '/api/v1/recommendations/members') {
      return Response.json([{ member, reasons: ['写真に興味がある'] }]);
    }
    if (path === '/api/v1/members') return Response.json([member]);
    return Response.json({ items: [], nextCursor: null });
  });
  render(<HomePage feed={createFeed(send)} accounts={createAccounts(send)} viewer="self" member="test" />);

  expect(await screen.findByText('写真に興味がある')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'メンバーを探す' }));
  expect(await screen.findByRole('heading', { name: 'メンバーを探す' })).toBeVisible();
  expect(send).toHaveBeenCalledWith('/api/v1/members', expect.anything());
});

it('opens the organization activity ranking from the sidebar', async () => {
  const list = vi.fn().mockResolvedValue([{
    rank: 1, memberId: 'member-a', displayName: '蒼', avatarUrl: null,
    postCount: 1, replyCount: 2, receivedLikeCount: 3, activityCount: 6,
  }]);
  const ranking: ActivityRankingApi = { list };
  const send = vi.fn().mockResolvedValue(Response.json({ items: [], nextCursor: null }));
  render(<HomePage feed={createFeed(send)} ranking={ranking} member="test" logout={vi.fn()} />);

  await userEvent.click(screen.getByRole('link', { name: '活動量ランキング' }));
  expect(await screen.findByRole('heading', { name: '活動量ランキング' })).toBeVisible();
  expect(await screen.findByText('蒼')).toBeVisible();
  expect(list).toHaveBeenCalledWith('day', expect.any(AbortSignal));
  expect(screen.getByRole('link', { name: '活動量ランキング' })).toHaveAttribute('aria-current', 'page');
});

const post = { id: 'one', title: null, body: 'hello', tags: ['UI'], author: { displayName: '空' },
  createdAt: new Date().toISOString(), replyCount: 2, likedByMe: false, likeCount: 0 };
function mount() {
  // jsdom does not implement the native dialog API.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  request.mockResolvedValueOnce(Response.json({ items: [post], nextCursor: 'next' }));
  render(<HomePage feed={createFeed((path, options) => fetch(path, { ...options, headers: { Authorization: 'Bearer test' } }))} member="test" logout={vi.fn()} />);
  return request;
}

it('appends pages and toggles likes in the bubble detail panel', async () => {
  const request = mount();
  await userEvent.click(screen.getByRole('button', { name: '一覧表示' }));
  await screen.findByText('hello');
  request.mockResolvedValueOnce(Response.json({ items: [{ ...post, id: 'two', body: 'second' }], nextCursor: null }));
  await userEvent.click(screen.getByText('もっと見る'));
  expect(await screen.findByText('second')).toBeVisible();
  expect(request).toHaveBeenCalledWith('/api/v1/posts?cursor=next', expect.anything());
  request.mockResolvedValueOnce(Response.json(post))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  await userEvent.click(screen.getByText('hello'));
  for (const likedByMe of [true, false]) {
    request.mockResolvedValueOnce(Response.json({ likedByMe, likeCount: Number(likedByMe) }));
    const button = screen.getAllByRole('button', { name: /いいね/ })[0]!;
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', String(likedByMe));
    expect(request).toHaveBeenLastCalledWith('/api/v1/posts/one/like', expect.objectContaining({
      method: likedByMe ? 'PUT' : 'DELETE', headers: { Authorization: 'Bearer test' },
    }));
  }
});

it('combines filters and retries the failed search', async () => {
  const request = mount();
  await userEvent.click(screen.getByRole('button', { name: '一覧表示' }));
  await screen.findByText('hello');
  await userEvent.type(screen.getByLabelText('キーワード'), 'hello');
  request.mockResolvedValueOnce(Response.json(post))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  await userEvent.click(screen.getByText('hello'));
  request.mockRejectedValueOnce(new Error());
  await userEvent.click(screen.getByRole('button', { name: '#UI' }));
  request.mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  await userEvent.click(await screen.findByText('再試行'));
  expect(await screen.findByText('条件に一致する投稿がありません')).toBeVisible();
  expect(request).toHaveBeenLastCalledWith('/api/v1/posts?q=hello&tag=UI', expect.anything());
});

it('normalizes leading tag markers for typed and tag-button searches while preserving C#', async () => {
  const python = { ...post, tags: ['Python'] };
  const csharp = { ...post, id: 'two', body: 'C sharp post', tags: ['C#'] };
  const request = vi.fn(async (path: string) => {
    if (path === '/api/v1/posts?tag=Python') return Response.json({ items: [python], nextCursor: null });
    if (path === '/api/v1/posts?tag=C%23') return Response.json({ items: [csharp], nextCursor: null });
    if (path.startsWith('/api/v1/posts?')) return Response.json({ items: [python, csharp], nextCursor: null });
    if (path === '/api/v1/posts/one') return Response.json(python);
    if (path === '/api/v1/posts/one/replies') return Response.json({ items: [], nextCursor: null });
    return Response.json({ items: [python, csharp], nextCursor: null });
  });
  render(<HomePage feed={createFeed(request)} member="test" logout={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: '一覧表示' }));
  await screen.findByText('hello');

  const tagInput = screen.getByLabelText('タグ');
  await userEvent.type(tagInput, '  ＃Python  ');
  await userEvent.click(screen.getByText('検索'));
  await screen.findByText('hello');
  expect(request).toHaveBeenCalledWith('/api/v1/posts?tag=Python', expect.anything());
  expect(tagInput).toHaveValue('Python');

  await userEvent.click(screen.getByText('検索を解除'));
  await screen.findByText('C sharp post');
  await userEvent.clear(tagInput);
  await userEvent.type(tagInput, ' #Python ');
  await userEvent.click(screen.getByText('検索'));
  await screen.findByText('hello');
  expect(request).toHaveBeenCalledWith('/api/v1/posts?tag=Python', expect.anything());

  await userEvent.click(screen.getByText('検索を解除'));
  await screen.findByText('C sharp post');
  await userEvent.click(screen.getByText('hello'));
  await userEvent.click(await screen.findByRole('button', { name: '#Python' }));
  expect(request).toHaveBeenCalledWith('/api/v1/posts?tag=Python', expect.anything());

  await userEvent.click(screen.getByText('検索を解除'));
  await screen.findByText('C sharp post');
  await userEvent.clear(tagInput);
  await userEvent.type(tagInput, 'C#');
  await userEvent.click(screen.getByText('検索'));
  await screen.findByText('C sharp post');
  expect(request).toHaveBeenCalledWith('/api/v1/posts?tag=C%23', expect.anything());
});
