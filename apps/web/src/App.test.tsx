import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import { createFeed } from './pages/feed';
import HomePage from './pages/HomePage';

vi.mock('./supabase', () => ({ supabase: null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('keeps the feed private without Supabase', () => {
  render(<App />);
  expect(screen.getByText(/接続設定/)).toBeVisible();
  expect(screen.queryByText('ホーム')).toBeNull();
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
