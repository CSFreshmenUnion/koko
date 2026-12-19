import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { createFeed } from './feed';
import RelatedPosts from './RelatedPosts';

afterEach(cleanup);

it('shows API reasons in order, caps results and opens the matching reply', async () => {
  const items = [1, 2, 3, 4].map(n => ({
    post: { id: String(n), rootPostId: 'root', author: { displayName: '空' }, body: '候補' + n },
    reason: { commonTags: ['Python', '写真'] },
  }));
  const send = vi.fn().mockResolvedValue(Response.json(items));
  const open = vi.fn();
  render(<RelatedPosts feed={createFeed(send)} id="a/b" open={open} />);
  expect(screen.getByRole('status')).toHaveTextContent('読み込み中');
  expect(await screen.findAllByText('共通のタグ：Python、写真')).toHaveLength(3);
  expect(screen.queryByText('候補4')).toBeNull();
  expect(send).toHaveBeenCalledWith('/api/v1/posts/a%2Fb/related', expect.objectContaining({ method: 'GET' }));
  await userEvent.click(screen.getByText('候補2'));
  expect(open).toHaveBeenCalledWith(items[1]!.post);
});

it('hides deleted candidates and zero scores while retaining the topic summary', async () => {
  const author = { displayName: '検証用' };
  const reason = { commonTags: [], sharedTopics: ['写真・カメラ'], summary: '近いテーマ：写真・カメラ' };
  const send = vi.fn().mockResolvedValue(Response.json([
    { post: { id: 'hidden', author, body: '削除済み候補', isDeleted: true }, reason, score: 99 },
    { post: { id: 'topic', author, body: '星空撮影' }, reason, score: 0 },
  ]));
  render(<RelatedPosts feed={createFeed(send)} id="source" open={vi.fn()} />);
  expect(await screen.findByText(reason.summary)).toBeVisible();
  expect(screen.queryByText('削除済み候補')).toBeNull();
  expect(screen.queryByText(/関連度/)).toBeNull();
});

it('can retry a failed request and show an empty result', async () => {
  const send = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([]));
  render(<RelatedPosts feed={createFeed(send)} id="b" open={vi.fn()} />);
  await userEvent.click(await screen.findByText('再試行'));
  expect(await screen.findByText('関連する投稿がありません')).toBeVisible();
});
