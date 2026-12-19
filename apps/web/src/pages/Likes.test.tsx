import '@testing-library/jest-dom/vitest';
import { fireEvent, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { createFeed } from './feed';
import Likes from './Likes';
import HomePreview from './HomePreview';
import { Management } from './PostActions';

afterEach(() => { cleanup(); history.replaceState(null, '', '/'); });
const root = { id: 'a', title: null, body: '写真の話', tags: [], author: { id: 'user', displayName: '凪' },
  createdAt: new Date().toISOString(), replyCount: 1, likedByMe: true, likeCount: 2 };
const reply = { ...root, id: 'b', rootPostId: 'a', replyToId: 'a', body: '撮影しました' };
const page = (items: typeof root[], nextCursor: string | null = null) => Response.json({ items, nextCursor });

it('notifies only other tabs for this user and organization after a successful like', async () => {
  const changed = vi.fn(), otherOrg = vi.fn(), otherUser = vi.fn();
  const send = vi.fn().mockResolvedValueOnce(Response.json({ likedByMe: false, likeCount: 1 }));
  const watch = (scope: string, fn: () => void) => createFeed(send, scope).watchLikes!(fn);
  const stop = [watch('a:one', changed), watch('a:two', otherOrg), watch('b:one', otherUser)];
  try {
    await createFeed(send, 'a:one').like(root);
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(otherOrg).not.toHaveBeenCalled();
    expect(otherUser).not.toHaveBeenCalled();
  } finally { stop.forEach(close => close()); }
});

it('refreshes the first page on edit and deletion and keeps a failed unlike visible', async () => {
  const edited = { ...root, body: '更新後' };
  const send = vi.fn().mockResolvedValueOnce(page([root]))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(page([edited]))
    .mockResolvedValueOnce(page([]));
  const feed = createFeed(send);
  const view = (lastChange?: typeof root & { isDeleted?: boolean }) =>
    <Management.Provider value={{ feed, viewer: 'user', changed: vi.fn(), lastChange }}>
      <Likes feed={feed} search={vi.fn()} />
    </Management.Provider>;
  const { rerender } = render(view());
  await userEvent.click(await screen.findByText('いいねを解除'));
  expect(await screen.findByRole('alert')).toHaveTextContent('解除できませんでした');
  expect(screen.getByText(root.body)).toBeVisible();
  rerender(view(edited));
  expect(await screen.findByText(edited.body)).toBeVisible();
  rerender(view({ ...edited, isDeleted: true }));
  expect(await screen.findByText('まだいいねした投稿や返信はありません')).toBeVisible();
  expect(send.mock.calls.map(call => call[0])).toEqual([
    '/api/v1/me/likes', '/api/v1/posts/a/like', '/api/v1/me/likes', '/api/v1/me/likes',
  ]);
});

it('lists home likes on my page only, newest like first', async () => {
  history.replaceState(null, '', '/preview/home');
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  render(<HomePreview />);
  await userEvent.click(screen.getByRole('button', { name: '一覧表示' }));
  for (const title of ['夜の地図', '週末の散歩記録']) {
    await userEvent.click(await screen.findByText(title));
    await userEvent.click(await screen.findByRole('button', { name: /♡ いいね/ }));
    await userEvent.click(screen.getByText('閉じる'));
  }
  await userEvent.click(screen.getByText(/マイページ/));
  await userEvent.click(await screen.findByRole('button', { name: 'いいね' }));
  const entries = await screen.findAllByText(/夜の地図|週末の散歩記録/);
  expect(entries.map(el => el.textContent)).toEqual(['週末の散歩記録', '夜の地図']);
  await userEvent.click(screen.getByRole('button', { name: '律' }));
  await screen.findByRole('heading', { name: '律' });
  expect(screen.queryByRole('button', { name: 'いいね' })).toBeNull();
});

it('opens the liked reply, then refreshes from the start on unlike inside the conversation', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const send = vi.fn().mockResolvedValueOnce(page([root], 'x'))
    .mockResolvedValueOnce(page([reply]))
    .mockResolvedValueOnce(Response.json(root))
    .mockResolvedValueOnce(page([reply]))
    .mockResolvedValueOnce(Response.json({ likedByMe: false, likeCount: 1 }))
    .mockResolvedValueOnce(page([root]));
  render(<Likes feed={createFeed(send)} search={vi.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent('読み込み中');
  await userEvent.click(await screen.findByText('もっと見る'));
  expect(send).toHaveBeenLastCalledWith('/api/v1/me/likes?cursor=x', expect.anything());
  await userEvent.click(await screen.findByText(reply.body));
  const dialog = within(screen.getByRole('dialog'));
  await dialog.findByText(reply.body);
  await userEvent.click(dialog.getAllByRole('button', { name: /いいね/ })[1]!);
  expect(send).toHaveBeenCalledWith('/api/v1/posts/b/like', expect.objectContaining({ method: 'DELETE' }));
  expect(send).toHaveBeenLastCalledWith('/api/v1/me/likes', expect.anything());
  expect(screen.getAllByText(reply.body)).toHaveLength(1);
});

it('retries failures, handles an invalid cursor and reloads after removing the last like', async () => {
  const send = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(page([root], 'expired'))
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValueOnce(page([reply]))
    .mockResolvedValueOnce(Response.json({ likedByMe: false, likeCount: 1 }))
    .mockResolvedValueOnce(page([]));
  render(<Likes feed={createFeed(send)} search={vi.fn()} />);
  await userEvent.click(await screen.findByText('再試行'));
  await userEvent.click(await screen.findByText('もっと見る'));
  expect(await screen.findByText(reply.body)).toBeVisible();
  expect(screen.queryByText(root.body)).toBeNull();
  await userEvent.click(screen.getByText('いいねを解除'));
  expect(await screen.findByText('まだいいねした投稿や返信はありません')).toBeVisible();
});

it.each(['focus', 'visibilitychange'])('refreshes likes once on %s', async event => {
  const send = vi.fn().mockResolvedValueOnce(page([root])).mockResolvedValueOnce(page([]));
  render(<Likes feed={createFeed(send)} search={vi.fn()} />);
  expect(await screen.findByText(root.body)).toBeVisible();
  if (event === 'visibilitychange') fireEvent(document, new Event(event));
  fireEvent(window, new Event('focus'));
  expect(await screen.findByText('まだいいねした投稿や返信はありません')).toBeVisible();
  expect(send).toHaveBeenCalledTimes(2);
});
