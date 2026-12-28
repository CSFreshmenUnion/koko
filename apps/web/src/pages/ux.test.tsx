import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PostForm, { validate } from './PostForm';
import { clearDrafts, DraftScope } from './drafts';
import Timeline, { type HomeMemory } from './Timeline';
import { clearTabState } from './tabState';
import Sidebar from '../components/Sidebar';
import Layout from '../components/Layout';
import { enabledProviders } from '../authProviders';
import type { Feed, Post } from './feed';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => { cleanup(); history.replaceState(null, '', '/'); vi.useRealTimers(); });

it('clears tab-scoped search and display preferences on logout', () => {
  sessionStorage.setItem('logeek.tab.u:org-a.entry', JSON.stringify({ query: 'tag=private', open: 'post-a' }));
  sessionStorage.setItem('logeek.bubbles.paused.u:org-a', 'true');
  sessionStorage.setItem('unrelated', 'keep');
  localStorage.setItem('logeek.home.view.u:org-a', 'list');
  localStorage.setItem('unrelated', 'keep');

  clearTabState();

  expect(sessionStorage.getItem('logeek.tab.u:org-a.entry')).toBeNull();
  expect(sessionStorage.getItem('logeek.bubbles.paused.u:org-a')).toBeNull();
  expect(sessionStorage.getItem('unrelated')).toBe('keep');
  expect(localStorage.getItem('logeek.home.view.u:org-a')).toBeNull();
  expect(localStorage.getItem('unrelated')).toBe('keep');
});

const post = (id: string, extra: Partial<Post> = {}): Post => ({
  id, author: { id: 'a-' + id, displayName: '凪' + id }, title: null, body: '本文' + id, tags: ['写真'],
  createdAt: new Date(Date.UTC(2026, 11, 18, 9, Number(id) || 0)).toISOString(),
  likeCount: 2, likedByMe: false, replyCount: 1, ...extra,
});

function fakeFeed(items: Post[]): Feed & { list: ReturnType<typeof vi.fn> } {
  const list = vi.fn(async (params: URLSearchParams) => {
    const q = params.get('q') ?? '';
    const tag = params.get('tag') ?? '';
    return { items: items.filter(p => p.body.includes(q) && (!tag || p.tags.includes(tag))), nextCursor: null };
  });
  const never = () => new Promise<never>(() => {});
  return {
    list, detail: vi.fn(async (id: string) => items.find(p => p.id === id) ?? Promise.reject(new Error('404'))),
    replies: vi.fn(async () => ({ items: [], nextCursor: null })), related: vi.fn(async () => []),
    field: async () => ({ clusters: [], isolated: items, bridgeEdges: [] }),
    create: vi.fn(async draft => post('9', { body: draft.body })), like: never, edit: never, remove: never, likes: never,
  };
}

it('explains which field blocks sending and by how much', () => {
  expect(validate({ body: '  ', title: '', tags: [] }).body).toBe('本文が空白だけです。文字を入力してください。');
  expect(validate({ body: 'a', title: 'あ'.repeat(101), tags: [] }).title).toContain('1文字多すぎます');
  expect(validate({ body: 'b'.repeat(1003), title: '', tags: [] }).body).toContain('3文字多すぎます');
  expect(validate({ body: 'a', title: '', tags: ['1', '2', '3', '4'] }).tags).toContain('1件多すぎます');
  expect(validate({ body: 'a', title: '', tags: ['x'.repeat(31)] }).tags).toContain('各30文字まで');
});

it('marks the over-long title and names the reason next to the submit button', async () => {
  render(<DraftScope.Provider value="u:o"><PostForm feed={fakeFeed([])} done={vi.fn()} back={vi.fn()} /></DraftScope.Provider>);
  await userEvent.type(screen.getByLabelText(/本文/), 'メモ');
  fireEvent.change(screen.getByLabelText(/タイトル/), { target: { value: 'あ'.repeat(102) } });
  const title = screen.getByLabelText(/タイトル/);
  expect(title).toHaveAttribute('aria-invalid', 'true');
  expect(title).toHaveAccessibleDescription(/2文字多すぎます/);
  expect(screen.getByText(/送信できない理由/)).toHaveTextContent('タイトルが2文字多すぎます');
  expect(screen.getByRole('button', { name: '投稿する' })).toBeDisabled();
  fireEvent.change(title, { target: { value: '短い題' } });
  expect(title).not.toHaveAttribute('aria-invalid');
  expect(screen.getByRole('button', { name: '投稿する' })).toBeEnabled();
});

it('keeps a new-post draft per user and clears it after posting or logging out', async () => {
  const feed = fakeFeed([]);
  const form = (scope: string) => <DraftScope.Provider value={scope}><PostForm feed={feed} done={vi.fn()} back={vi.fn()} /></DraftScope.Provider>;
  const first = render(form('u1:o1'));
  await userEvent.type(screen.getByLabelText(/タグ/), '写真');
  await userEvent.type(screen.getByLabelText(/本文/), '書きかけ');
  await screen.findByText('下書きを保存しました');
  first.unmount();

  const other = render(form('u2:o1'));
  expect(screen.getByLabelText(/本文/)).toHaveValue('');
  other.unmount();

  const again = render(form('u1:o1'));
  expect(screen.getByLabelText(/本文/)).toHaveValue('書きかけ');
  expect(screen.getByLabelText(/タグ/)).toHaveValue('写真');
  expect(screen.getByText('前回の書きかけを復元しました。')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
  await waitFor(() => expect(screen.getByLabelText(/本文/)).toHaveValue(''));
  again.unmount();
  render(form('u1:o1'));
  expect(screen.getByLabelText(/本文/)).toHaveValue('');
  cleanup();

  render(form('u1:o1'));
  await userEvent.type(screen.getByLabelText(/本文/), '共有端末');
  await screen.findByText('下書きを保存しました');
  clearDrafts();
  cleanup();
  render(form('u1:o1'));
  expect(screen.getByLabelText(/本文/)).toHaveValue('');
});

it('keeps reply drafts apart per reply target and asks before discarding', async () => {
  const feed = fakeFeed([]);
  const reply = (id: string) => <DraftScope.Provider value="u:o"><PostForm key={id} feed={feed} replyToId={id} done={vi.fn()} /></DraftScope.Provider>;
  const view = render(reply('p1'));
  await userEvent.type(screen.getByLabelText(/返信本文/), 'p1への返信');
  await screen.findByText('下書きを保存しました');
  view.rerender(reply('p2'));
  expect(screen.getByLabelText(/返信本文/)).toHaveValue('');
  view.rerender(reply('p1'));
  expect(screen.getByLabelText(/返信本文/)).toHaveValue('p1への返信');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  await userEvent.click(screen.getByRole('button', { name: '下書きを破棄' }));
  expect(screen.getByLabelText(/返信本文/)).toHaveValue('p1への返信');
  await userEvent.click(screen.getByRole('button', { name: '下書きを破棄' }));
  expect(screen.getByLabelText(/返信本文/)).toHaveValue('');
  expect(confirm).toHaveBeenCalledTimes(2);
});

it('does not send while Japanese input is still being converted', async () => {
  const feed = fakeFeed([]);
  render(<DraftScope.Provider value="u:o"><PostForm feed={feed} done={vi.fn()} back={vi.fn()} /></DraftScope.Provider>);
  const body = screen.getByLabelText(/本文/);
  await userEvent.type(body, 'にほんご');
  fireEvent.compositionStart(body);
  fireEvent.submit(body.closest('form')!);
  expect(feed.create).not.toHaveBeenCalled();
  fireEvent.compositionEnd(body);
  fireEvent.submit(body.closest('form')!);
  await waitFor(() => expect(feed.create).toHaveBeenCalledTimes(1));
});

function Home({ feed, memory, scope = 'u:o' }: { feed: Feed; memory?: { current: HomeMemory | null }; scope?: string }) {
  const own = useRef<HomeMemory | null>(null);
  return <Layout member="凪" home="/" compose="/posts/new" writing={false} pageTitle="ホーム" navigate={vi.fn()}>
    <Timeline feed={feed} created={null} compose={vi.fn()} initialTag="" memory={memory ?? own}
      motion={{ paused: false, reduced: false, toggle: vi.fn() }} storageScope={scope} />
  </Layout>;
}

it('keeps the home title and all top-bar controls in the sidebar', async () => {
  render(<Home feed={fakeFeed([post('1')])} />);
  const sidebar = document.getElementById('sidebar')!;
  await screen.findByText('#写真');
  expect(within(sidebar).getByRole('heading', { name: 'ホーム' })).toBeVisible();
  expect(within(sidebar).getByRole('link', { name: /投稿する/ })).toBeVisible();
  expect(within(sidebar).queryByRole('link', { name: '投稿作成' })).not.toBeInTheDocument();
  expect(within(sidebar).getByRole('searchbox', { name: 'キーワード' })).toBeVisible();
  expect(within(sidebar).getByRole('searchbox', { name: 'タグ' })).toBeVisible();
  expect(within(sidebar).getByLabelText('絞り込み')).toBeVisible();
  expect(within(sidebar).getByText(/件の話題/)).toBeVisible();
  expect(document.querySelector('main > form[role=search]')).toBeNull();
  expect(document.querySelector('main > header h1')).toBeNull();
});

it('switches between bubbles and a list with author, time, tags and counts, and remembers the choice', async () => {
  const feed = fakeFeed([post('1', { title: '夜の地図' }), post('2')]);
  render(<Home feed={feed} />);
  await screen.findByText('#写真');
  expect(screen.getByRole('button', { name: 'コミュニティ表示' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: '一覧表示' }));
  const list = screen.getByRole('list', { name: '投稿一覧' });
  expect(list).toHaveTextContent('凪1');
  expect(list).toHaveTextContent('#写真');
  expect(list).toHaveTextContent('返信 1');
  expect(list.querySelectorAll('time')).toHaveLength(2);
  expect(feed.list).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('logeek.home.view.u:o')).toBe('list');
  await userEvent.click(screen.getAllByRole('button', { name: /夜の地図/ })[0]!);
  expect(screen.getByRole('dialog', { name: '投稿詳細' })).toBeVisible();
  cleanup();
  render(<Home feed={feed} />);
  expect(screen.getByRole('button', { name: '一覧表示' })).toHaveAttribute('aria-pressed', 'true');
});

it('keeps paged posts in both views without reviving stale field content', async () => {
  const posts = [post('1'), post('2')];
  const feed = fakeFeed(posts);
  feed.list.mockResolvedValueOnce({ items: posts, nextCursor: 'next' })
    .mockResolvedValueOnce({ items: [post('3')], nextCursor: null });
  feed.field = async () => ({
    clusters: [{ id: 'photos', label: '写真の話', primaryTag: '写真', tags: ['写真'], keywords: ['撮影'],
      postCount: 2, memberCount: 2, activityCount: 0, edges: [], posts: [post('1', { body: '古い本文' }), post('2')] }],
    isolated: [post('4')], bridgeEdges: [],
  });
  render(<Home feed={feed} />);
  await screen.findByText('#写真');
  await userEvent.click(screen.getByText('もっと見る'));
  await userEvent.click(await screen.findByText('投稿 3件'));
  const room = await screen.findByRole('dialog', { name: '#写真' });
  await userEvent.click(within(room).getByRole('button', { name: '次の投稿' }));
  await within(room).findByText('本文3');
  expect(screen.queryByText('古い本文')).toBeNull();
  expect(screen.queryByText('本文4')).toBeNull();
  await userEvent.click(within(room).getByRole('button', { name: /閉じる/ }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '#写真' })).toBeNull());
  await userEvent.click(screen.getByRole('button', { name: '一覧表示' }));
  expect(screen.getByRole('list', { name: '投稿一覧' }).querySelectorAll('li')).toHaveLength(3);
  await userEvent.click(screen.getByRole('button', { name: 'コミュニティ表示' }));
  await userEvent.click(await screen.findByText('投稿 3件'));
  await userEvent.keyboard('{ArrowRight}{ArrowRight}');
  expect(await screen.findByText('本文3')).toBeVisible();
  expect(feed.list).toHaveBeenCalledTimes(2);
});

it('shows applied conditions as chips that can be removed one by one', async () => {
  const feed = fakeFeed([post('1', { body: 'Python入門', tags: ['写真'] }), post('2', { body: 'Python応用', tags: ['道具'] })]);
  render(<Home feed={feed} />);
  await screen.findByText('#写真');
  await userEvent.type(screen.getByRole('searchbox', { name: 'キーワード' }), 'Python');
  await userEvent.type(screen.getByRole('searchbox', { name: 'タグ' }), '#写真');
  await userEvent.click(screen.getByRole('button', { name: '検索' }));
  const chips = await screen.findByRole('group', { name: '適用中の検索条件' });
  expect(chips).toHaveTextContent('キーワード「Python」');
  expect(chips).toHaveTextContent('#写真');
  await userEvent.type(screen.getByRole('searchbox', { name: 'キーワード' }), '変更中');
  expect(screen.getByRole('group', { name: '適用中の検索条件' })).toHaveTextContent('キーワード「Python」');
  await userEvent.click(screen.getByRole('button', { name: 'タグ「写真」を解除' }));
  await screen.findByText('Python応用');
  expect(screen.getByRole('group', { name: '適用中の検索条件' })).not.toHaveTextContent('#写真');
  expect(feed.list).toHaveBeenLastCalledWith(new URLSearchParams({ q: 'Python' }), expect.anything());
});

it('restores search, loaded posts and the open conversation when returning to home', async () => {
  const feed = fakeFeed([post('1', { body: '写真A' }), post('2', { body: '写真B', tags: ['道具'] })]);
  const memory: { current: HomeMemory | null } = { current: null };
  const first = render(<Home feed={feed} memory={memory} />);
  await screen.findByText('#写真');
  await userEvent.type(screen.getByRole('searchbox', { name: 'タグ' }), '道具');
  await userEvent.click(screen.getByRole('button', { name: '検索' }));
  await screen.findByRole('group', { name: '適用中の検索条件' });
  await waitFor(() => expect(screen.queryByText('写真A')).toBeNull());
  await userEvent.click(screen.getByRole('button', { name: /写真B/ }));
  const reference = history.state.tabEntry;
  expect(reference).toEqual(expect.any(String));
  expect(history.state).not.toHaveProperty('open');
  expect(sessionStorage.getItem('logeek.tab.u:o.' + reference)).toContain('"open":"2"');
  expect(sessionStorage.getItem('logeek.tab.u:o.' + reference)).toContain('"query":"tag=%E9%81%93%E5%85%B7"');
  first.unmount();
  const calls = feed.list.mock.calls.length;

  render(<Home feed={feed} memory={memory} />);
  expect(screen.getByRole('group', { name: '適用中の検索条件' })).toHaveTextContent('#道具');
  expect(screen.getByRole('searchbox', { name: 'タグ' })).toHaveValue('道具');
  expect(await screen.findByRole('dialog', { name: '投稿詳細' })).toBeVisible();
  expect(feed.list.mock.calls.length).toBe(calls);
  await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
  expect(history.state).not.toHaveProperty('open');
  expect(sessionStorage.getItem('logeek.tab.u:o.' + reference)).toContain('"open":null');
});

it('tells the reader when the conversation they come back to is gone', async () => {
  history.replaceState({ tabEntry: 'gone' }, '');
  sessionStorage.setItem('logeek.tab.u:o.gone', JSON.stringify({ open: 'gone' }));
  render(<Home feed={fakeFeed([post('1')])} />);
  expect(await screen.findByText(/開いていた投稿は削除されたか/)).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(history.state).not.toHaveProperty('open');
  expect(sessionStorage.getItem('logeek.tab.u:o.gone')).toContain('"open":null');
});

it('restores search and conversation from per-organization tab storage after a reload', async () => {
  const posts = [post('1', { body: '写真A' }), post('2', { body: '写真B', tags: ['道具'] })];
  const first = render(<Home feed={fakeFeed(posts)} scope="u:org-a" />);
  await screen.findByText('#写真');
  await userEvent.type(screen.getByRole('searchbox', { name: 'タグ' }), '道具');
  await userEvent.click(screen.getByRole('button', { name: '検索' }));
  await screen.findByRole('group', { name: '適用中の検索条件' });
  await userEvent.click(screen.getByRole('button', { name: /写真B/ }));

  const reference = history.state.tabEntry;
  expect(history.state).not.toHaveProperty('query');
  expect(history.state).not.toHaveProperty('open');
  expect(history.state).not.toHaveProperty('topic');
  expect(sessionStorage.getItem('logeek.tab.u:org-a.' + reference)).toContain('"open":"2"');
  first.unmount();

  const otherOrg = render(<Home feed={fakeFeed(posts)} scope="u:org-b" />);
  expect(screen.getByRole('searchbox', { name: 'タグ' })).toHaveValue('');
  expect(await screen.findByText('#写真')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  otherOrg.unmount();

  render(<Home feed={fakeFeed(posts)} scope="u:org-a" />);
  expect(screen.getByRole('searchbox', { name: 'タグ' })).toHaveValue('道具');
  expect(await screen.findByRole('dialog', { name: '投稿詳細' })).toBeVisible();
});

it('lets modified and middle clicks on sidebar links reach the browser', () => {
  const navigate = vi.fn();
  render(<Sidebar member="凪" home="/" compose="/posts/new" writing={false} navigate={navigate} account="/me" />);
  const link = screen.getByRole('link', { name: 'マイページ' });
  for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) {
    expect(fireEvent.click(link, init)).toBe(true);
  }
  expect(fireEvent.click(link, { button: 1 })).toBe(true);
  expect(navigate).not.toHaveBeenCalled();
  expect(fireEvent.click(link)).toBe(false);
  expect(navigate).toHaveBeenCalledWith('/me');
});

it('lists only the configured sign-in providers and keeps Google as the default', () => {
  expect(enabledProviders(undefined).map(p => p.id)).toEqual(['google']);
  expect(enabledProviders('github, slack_oidc,unknown,github').map(p => p.label)).toEqual(['GitHub', 'Slack']);
  expect(enabledProviders('')).toEqual([]);
});
