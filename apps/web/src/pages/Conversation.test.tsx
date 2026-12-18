import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { createFeed } from './feed';
import Conversation from './Conversation';

afterEach(cleanup);

it('opens a related reply on a later page and lets the reader jump to the root', async () => {
  const root = { id: 'root', author: { displayName: '空' }, title: null, body: '最初の投稿',
    tags: [], createdAt: new Date().toISOString(), replyCount: 2, likeCount: 0, likedByMe: false };
  const first = { ...root, id: 'first', body: '最初の返信', rootPostId: root.id, replyToId: root.id };
  const entry = { ...first, id: 'entry', body: '関連した返信', replyToId: first.id };
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const source = { ...root, id: 'source', body: '検索元' };
  const child = { ...first, id: 'child', body: '検索元の返信', rootPostId: source.id, replyToId: source.id };
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json(source))
    .mockResolvedValueOnce(Response.json({ items: [child], nextCursor: null }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([{ post: entry, reason: { commonTags: ['写真'] } }]))
    .mockResolvedValueOnce(Response.json(root))
    .mockResolvedValueOnce(Response.json({ items: [first], nextCursor: 'next' }))
    .mockResolvedValueOnce(Response.json({ items: [entry], nextCursor: null }));
  render(<Conversation feed={createFeed(send)} root={source} update={vi.fn()} search={vi.fn()} />);
  await screen.findByText(child.body);
  const toggles = screen.getAllByText('関連する投稿');
  expect(send).toHaveBeenCalledTimes(2);
  await userEvent.click(toggles[0]!);
  expect(await screen.findByRole('alert')).toHaveTextContent('関連する投稿を取得できませんでした');
  expect(send).toHaveBeenLastCalledWith('/api/v1/posts/source/related', expect.anything());
  await userEvent.type(screen.getByLabelText(/返信本文/), '下書き');
  expect(screen.getByText('返信を送信')).toBeEnabled();
  await userEvent.click(toggles[0]!);
  expect(toggles[0]).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(toggles[1]!);
  expect(send).toHaveBeenLastCalledWith('/api/v1/posts/child/related', expect.anything());
  await userEvent.click(await screen.findByText('共通のタグ：写真'));
  const jump = await screen.findByText('元投稿へ');
  await waitFor(() => expect(jump.closest('article')).toHaveFocus());
  expect(send).toHaveBeenCalledWith('/api/v1/posts/root/replies?cursor=next', expect.anything());
  await userEvent.click(screen.getByText('元投稿へ'));
  expect(screen.getByText(root.body).closest('article')).toHaveFocus();
});

it('pages through a thread and retries a nested reply without losing the draft', async () => {
  const root = { id: 'a', author: { displayName: '空' }, title: null, body: '元投稿',
    tags: [], createdAt: new Date().toISOString(), replyCount: 1, likeCount: 0, likedByMe: false };
  const child = { ...root, id: 'b', body: 'こんにちは', rootPostId: 'a', replyToId: 'a' };
  const reply = { ...child, id: 'c', body: 'ありがとう', replyToId: 'b' };
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json(root))
    .mockResolvedValueOnce(Response.json({ items: [child], nextCursor: 'x' }))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json(reply))
    .mockResolvedValueOnce(Response.json({ ...root, replyCount: 2 }))
    .mockResolvedValueOnce(Response.json({ items: [child, reply], nextCursor: null }));
  const update = vi.fn();
  render(<Conversation feed={createFeed(send)} root={root} update={update} search={vi.fn()} />);
  await userEvent.click(await screen.findByText('返信をもっと見る'));
  expect(send).toHaveBeenCalledWith('/api/v1/posts/a/replies?cursor=x', expect.anything());
  await userEvent.click(screen.getByText('この返信に返信'));
  const submit = screen.getByText('返信を送信');
  expect(submit).toBeDisabled();
  const body = screen.getByLabelText(/返信本文/);
  await userEvent.type(body, reply.body);
  await userEvent.type(screen.getByLabelText(/タグ/), 'UI');
  await userEvent.click(submit);
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(body).toHaveValue(reply.body);
  expect(JSON.parse(send.mock.calls[3][1].body)).toEqual({ body: reply.body, tags: ['UI'], replyToId: 'b' });
  await userEvent.click(submit);
  expect(await screen.findByText(reply.body)).toBeVisible();
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ replyCount: 2 }));
});
