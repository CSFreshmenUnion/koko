import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { createFeed } from './feed';
import PostActions, { Management } from './PostActions';
import Conversation from './Conversation';
import HomePreview from './HomePreview';

afterEach(() => { cleanup(); vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const root = { id: 'one', author: { id: 'me', displayName: '空' }, title: '題', body: '本文です',
  tags: ['UI'], createdAt: new Date().toISOString(), replyCount: 1, likeCount: 1, likedByMe: true };
const reply = { ...root, id: 'two', title: null, body: '残る返信', replyToId: 'one', rootPostId: 'one' };

it('edits from my page and removes a bubble without closing the conversation', async () => {
  history.replaceState(null, '', '/preview/home');
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<HomePreview />);
  await userEvent.click(screen.getByText('＋ 投稿する'));
  await userEvent.type(screen.getByLabelText(/本文/), '初稿');
  await userEvent.click(screen.getByText('投稿する'));
  await userEvent.click(await screen.findByText(/マイページ/));
  await userEvent.click(await screen.findByText('編集'));
  await userEvent.type(screen.getByLabelText(/本文/), '修正');
  await userEvent.click(screen.getByText('保存する'));
  expect(await screen.findByText('初稿修正')).toBeVisible();
  await userEvent.click(screen.getByText('ホームに戻る'));
  await userEvent.click(await screen.findByText('タグなし'));
  await userEvent.click(await screen.findByText('初稿修正'));
  await userEvent.type(screen.getByLabelText(/返信本文/), '会話の続き');
  await userEvent.click(screen.getByText('返信を送信'));
  await screen.findByText('会話の続き');
  await userEvent.click(screen.getAllByText('削除')[0]!);
  expect(await screen.findByText('削除済みの投稿です')).toBeVisible();
  expect(screen.getByText('会話の続き')).toBeVisible();
  expect(screen.queryByText('初稿修正')).toBeNull();
  expect(screen.queryByText('元投稿に返信')).toBeNull();
});

it('cancels without sending, keeps failed edits and clears the title with null', async () => {
  const send = vi.fn().mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ ...root, title: null }));
  const changed = vi.fn();
  render(<Management.Provider value={{ viewer: 'me', feed: createFeed(send), changed }}>
    <PostActions post={root} />
  </Management.Provider>);
  await userEvent.click(screen.getByText('編集'));
  expect(screen.getByLabelText(/本文/)).toHaveValue(root.body);
  await userEvent.click(screen.getByText('キャンセル'));
  expect(send).not.toHaveBeenCalled();
  await userEvent.click(screen.getByText('編集'));
  await userEvent.clear(screen.getByLabelText(/タイトル/));
  await userEvent.click(screen.getByText('保存する'));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.getByLabelText(/タイトル/)).toHaveValue('');
  await userEvent.click(screen.getByText('保存する'));
  expect(send).toHaveBeenCalledWith('/api/v1/posts/one', expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ title: null }),
  }));
  expect(changed).toHaveBeenCalledOnce();
});

it('never submits a title on replies and requires confirmation before deletion', async () => {
  const send = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  const changed = vi.fn();
  render(<Management.Provider value={{ viewer: 'me', feed: createFeed(send), changed }}>
    <PostActions post={reply} />
  </Management.Provider>);
  await userEvent.click(screen.getByText('編集'));
  expect(screen.queryByLabelText(/タイトル/)).toBeNull();
  await userEvent.click(screen.getByText('キャンセル'));
  await userEvent.click(screen.getByText('削除'));
  expect(confirm).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
  await userEvent.click(screen.getByText('削除'));
  expect(await screen.findByRole('alert')).toBeVisible();
  await userEvent.click(screen.getByText('削除'));
  expect(send).toHaveBeenCalledWith('/api/v1/posts/two', expect.objectContaining({ method: 'DELETE' }));
  expect(changed).toHaveBeenCalledWith(expect.objectContaining({ isDeleted: true }));
});

it('keeps replies readable and hides actions on tombstones and same-name nonowners', async () => {
  const deleted = { ...root, isDeleted: true, body: '', title: null, tags: [] };
  const send = vi.fn().mockResolvedValueOnce(Response.json(deleted))
    .mockResolvedValueOnce(Response.json({ items: [{ ...reply, author: { id: 'other', displayName: '空' } }], nextCursor: null }));
  const feed = createFeed(send);
  render(<Management.Provider value={{ viewer: 'me', feed, changed: vi.fn() }}>
    <Conversation root={deleted} feed={feed} search={vi.fn()} update={vi.fn()} />
  </Management.Provider>);
  expect(await screen.findByText(reply.body)).toBeVisible();
  expect(screen.getByText('削除済みの投稿です')).toBeVisible();
  expect(screen.queryByText(/編集|元投稿に返信/)).toBeNull();
  expect(screen.getAllByText(/いいね/)).toHaveLength(1);
  await userEvent.click(screen.getByText('この返信に返信'));
  expect(screen.getByText('返信を送信')).toBeVisible();
});
