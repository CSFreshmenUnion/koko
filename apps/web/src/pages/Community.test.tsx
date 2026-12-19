import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import HomePreview from './HomePreview';
import CommunityField from './CommunityField';
import { createFeed } from './feed';
import { topicsFor } from './topics';

beforeEach(() => {
  history.replaceState(null, '', '/preview/home');
  localStorage.clear();
  sessionStorage.clear();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
});
afterEach(() => { cleanup(); history.replaceState(null, '', '/'); });

it('merges normalized tags while counting each author and post only once per topic', () => {
  const item = { id: '1', title: null, body: 'test', tags: ['＃Ｐｙｔｈｏｎ', 'python', 'C#'],
    author: { id: 'a', displayName: 'A' }, createdAt: '', likeCount: 0, likedByMe: false, replyCount: 0 };
  const topics = topicsFor([item, item, { ...item, id: '2', tags: ['Python'] },
    { ...item, id: '3', isDeleted: true }, { ...item, id: '4', replyToId: '1' }], []);
  expect(topics.map(t => [t.label, t.members, t.posts.length])).toEqual([['#Python', 1, 2], ['#C#', 1, 1]]);
});

it('requests the field with cancellation support', async () => {
  const send = vi.fn(async () => Response.json({ clusters: [], isolated: [], bridgeEdges: [] }));
  const signal = new AbortController().signal;
  await createFeed(send).field(signal);
  expect(send).toHaveBeenCalledWith('/api/v1/posts/field?limit=60', expect.objectContaining({ signal }));
});

it('keeps posts available and retries the list fallback after a field request fails', async () => {
  const post = {
    id: 'solo', title: null, body: 'ひとつの投稿', tags: [],
    author: { displayName: '参加者' }, createdAt: new Date().toISOString(),
    likeCount: 0, likedByMe: false, replyCount: 0,
  };
  const send = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ clusters: [], isolated: [], bridgeEdges: [] }));
  render(<CommunityField feed={createFeed(send)} posts={[post]} paused={false}
    open={vi.fn()} compose={vi.fn()} layout={0} />);

  expect(await screen.findByText(/関連テーマを取得できなかった/)).toBeVisible();
  expect(screen.getByRole('button', { name: /タグなし/ })).toBeVisible();
  await userEvent.tab();
  const retry = screen.getByRole('button', { name: '再試行' });
  expect(retry).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await userEvent.click(await screen.findByRole('button', { name: /タグなし/ }));
  expect(await screen.findByRole('button', { name: /ひとつの投稿/ })).toBeVisible();
  expect(screen.queryByText(/関連テーマを取得できなかった/)).toBeNull();
  expect(send).toHaveBeenCalledTimes(2);
});

it('switches views and creates a tagged post in the chosen community', async () => {
  render(<HomePreview />);
  const island = () => screen.findByRole('button', { name: /#Python/ });
  const area = within(await island());
  expect(screen.queryByText('もくもく会')).toBeNull();
  for (const label of ['交流エリア', '参加 2人', '投稿 2件']) expect(area.getByText(label)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '一覧表示' }));
  expect(screen.getByRole('list', { name: '投稿一覧' })).toHaveTextContent('もくもく会');
  await userEvent.click(screen.getByRole('button', { name: 'コミュニティ表示' }));
  await userEvent.click(await island());
  await userEvent.click(screen.getByRole('button', { name: '＋ この話題で投稿' }));
  expect(screen.getByLabelText(/タグ（任意/)).toHaveValue('Python');
  await userEvent.type(screen.getByLabelText(/本文/), '集計を試しました');
  await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
  // 投稿後は同じ話題の投稿一覧に戻り、件数と投稿が反映される。
  const room = await screen.findByRole('dialog', { name: '#Python' });
  expect(within(room).getByText('投稿 3件')).toBeVisible();
  expect(within(room).getByText('集計を試しました')).toBeVisible();
});

it('opens a tagless recommendation with a score and explanation', async () => {
  render(<HomePreview />);
  await userEvent.click(await screen.findByRole('button', { name: /最短経路/ }));
  await userEvent.click(await screen.findByText('文化祭ゲームの敵AI'));
  await userEvent.click(await screen.findByRole('button', { name: /関連する投稿/ }));
  const match = await screen.findByText('共通のキーワード：最短経路');
  expect(screen.getByText('関連度 72%')).toBeVisible();
  await userEvent.click(match);
  expect(await within(screen.getByRole('dialog', { name: '関連する会話' })).findByText('AtCoderでBFS')).toBeVisible();
});

function item(id: string, body: string) {
  return { id, title: null, body, tags: ['設計'], author: { id: 'u' + id, displayName: '投稿者' + id },
    createdAt: new Date().toISOString(), likeCount: 0, likedByMe: false, replyCount: 0 };
}
const emptyField = () => Response.json({ clusters: [], isolated: [], bridgeEdges: [] });

it('keeps the current untagged post visible when its inferred topic changes', async () => {
  const post = { ...item('1', '推定対象'), tags: [] };
  const field = (name: string) => {
    const cluster = { id: name, label: name, primaryTag: name, tags: [], posts: [post], keywords: [] };
    const feed = createFeed(async () => Response.json({ clusters: [cluster], isolated: [], bridgeEdges: [] }));
    return <CommunityField feed={feed} posts={[post]} paused layout={0} compose={vi.fn()} open={vi.fn()} />;
  };
  const { rerender } = render(field('写真'));
  await userEvent.click(await screen.findByRole('button', { name: /#写真/ }));
  expect(await screen.findByText('関連する内容から推定した話題')).toBeVisible();
  rerender(field('旅行'));
  const room = await screen.findByRole('dialog', { name: '#旅行' });
  expect(within(room).getByText('推定対象')).toBeVisible();
  expect(within(room).getByText(/読み込み済みの投稿/)).toBeVisible();
});

it('browses a topic as a carousel without duplicating posts and opens the centered one', async () => {
  const open = vi.fn();
  const posts = [item('1', '一件目'), item('2', '二件目')];
  render(<CommunityField feed={createFeed(vi.fn(async () => emptyField()))} posts={posts} paused
    open={open} compose={vi.fn()} layout={0} />);
  await userEvent.click(await screen.findByRole('button', { name: /#設計/ }));
  const room = screen.getByRole('dialog', { name: '#設計' });
  expect(within(room).getAllByRole('listitem')).toHaveLength(2);
  expect(within(room).getByText('参加 2人')).toBeVisible();
  expect(within(room).getByRole('button', { name: '前の投稿' })).toBeDisabled();
  await userEvent.click(within(room).getByRole('button', { name: /二件目/ }));
  expect(open).not.toHaveBeenCalled();
  expect(within(room).getByText('2 / 2')).toBeVisible();
  await userEvent.keyboard('{ArrowLeft}');
  expect(within(room).getByText('1 / 2')).toBeVisible();
  await userEvent.click(within(room).getByRole('button', { name: /一件目/ }));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
  expect(within(room).getByText('1 / 2')).toBeVisible();
});

it('likes the centered post and returns home with the browser back action', async () => {
  const send = vi.fn(async (path: string) => path.endsWith('/like')
    ? Response.json({ likeCount: 1, likedByMe: true }) : emptyField());
  render(<CommunityField feed={createFeed(send)} posts={[item('1', '一件目')]} paused
    open={vi.fn()} compose={vi.fn()} layout={0} />);
  await userEvent.click(await screen.findByRole('button', { name: /#設計/ }));
  const room = screen.getByRole('dialog', { name: '#設計' });
  await userEvent.click(within(room).getByRole('button', { name: /いいね 0/ }));
  expect(await within(room).findByRole('button', { name: /いいね 1/ })).toHaveAttribute('aria-pressed', 'true');
  expect(send).toHaveBeenCalledWith('/api/v1/posts/1/like', expect.objectContaining({ method: 'PUT' }));
  history.back();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '#設計' })).toBeNull());
  expect(screen.getByRole('button', { name: /#設計/ })).toBeVisible();
});

it('respects the filter for restored rooms and excludes unknown counts', async () => {
  history.replaceState({ topicRoom: { key: '#設計', label: '#設計', tint: 'blue' } }, '');
  const feed = createFeed(vi.fn(async () => emptyField()));
  const post = item('1', '一件目');
  const field = (filter: string, data: typeof post | Omit<typeof post, 'author'> & {author: {displayName: string}}) =>
    <CommunityField feed={feed} posts={[data]} filter={filter} paused open={vi.fn()} compose={vi.fn()} layout={0} />;
  const { rerender } = render(field('active', post));
  expect(await screen.findByText('条件に合う話題はありません')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  history.replaceState(null, '');
  const unknown = { ...post, author: { displayName: 'A' } };
  rerender(field('', unknown));
  expect(await screen.findByText('参加人数不明')).toBeVisible();
  for (const filter of ['active', 'solo']) {
    rerender(field(filter, unknown));
    expect(screen.queryByText('参加人数不明')).toBeNull();
  }
});
