import { useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import SidebarPortal from '../components/SidebarPortal';
import { Management } from './PostActions';
import Conversation from './Conversation';
import CommunityField from './CommunityField';
import { elapsed, type Feed, type Post } from './feed';
import { readEntry, updateEntry } from './tabState';

export type View = 'bubbles' | 'list';

// ホームを離れても残す閲覧状態。HomePage が持ち、Timeline の再表示時に戻す。
export type HomeMemory = {
  q: string; tag: string; query: string;
  posts: Post[]; next: string | null; scroll: number;
};

const viewKey = 'logeek.home.view';

function savedView(key = viewKey): View {
  try { return localStorage.getItem(key) === 'list' ? 'list' : 'bubbles'; }
  catch { return 'bubbles'; }
}

export function normalizeTagSearch(value: string) {
  return value.normalize('NFKC').trim().replace(/^#/, '').trim();
}

function openInHistory(id: string | null, storageScope?: string) {
  updateEntry(storageScope, { open: id });
}

function openFromHistory(storageScope?: string): string | null {
  const open = readEntry(storageScope).open;
  return typeof open === 'string' ? open : null;
}

function Icon({ name }: { name: View }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === 'bubbles'
      ? <><circle cx="8" cy="9" r="5" /><circle cx="17" cy="15" r="4" /><circle cx="7.5" cy="19" r="2" /></>
      : <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />}
  </svg>;
}

export type Motion = { paused: boolean; reduced: boolean; toggle: () => void };

export default function Timeline({ feed, created, compose, initialTag, memory, motion, storageScope }: {
  feed: Feed; created: Post | null; compose: (topic?: string) => void; initialTag: string;
  memory: RefObject<HomeMemory | null>; motion: Motion; storageScope?: string;
}) {
  const entry = readEntry(storageScope);
  const hasEntry = typeof history.state?.tabEntry === 'string';
  const remembered = initialTag || hasEntry ? null : memory.current;
  const { paused, reduced, toggle } = motion;
  const scopedViewKey = storageScope ? viewKey + "." + storageScope : viewKey;
  const [view, setView] = useState(() => savedView(scopedViewKey));
  const normalizedInitialTag = normalizeTagSearch(initialTag);
  const storedQuery = entry.query ?? '';
  const restoredQuery = initialTag
    ? normalizedInitialTag ? new URLSearchParams({ tag: normalizedInitialTag }).toString() : ''
    : hasEntry ? storedQuery : remembered?.query ?? '';
  const restoredParams = new URLSearchParams(restoredQuery);
  const [q, setQ] = useState(initialTag ? '' : remembered?.q ?? restoredParams.get('q') ?? '');
  const [tag, setTag] = useState(initialTag ? normalizedInitialTag : remembered?.tag ?? restoredParams.get('tag') ?? '');
  const [query, setQuery] = useState(restoredQuery);
  const applied = new URLSearchParams(query);
  const appliedQ = applied.get('q') ?? '';
  const appliedTag = applied.get('tag') ?? '';

  function apply(keyword: string, value: string) {
    const params = new URLSearchParams();
    if (keyword.trim()) params.set('q', keyword.trim());
    const normalizedTag = normalizeTagSearch(value);
    if (normalizedTag) params.set('tag', normalizedTag);
    const nextQuery = params.toString();
    setTag(normalizedTag);
    setQuery(nextQuery);
    updateEntry(storageScope, { query: nextQuery });
  }
  const search = (value: string) => apply(q, value);
  function choose(next: View) {
    setView(next);
    try { localStorage.setItem(scopedViewKey, next); }
    catch { /* 保存できなくても切り替えは使える。 */ }
  }
  function clearAll() {
    setQ('');
    apply('', '');
  }

  useEffect(() => { updateEntry(storageScope, { query }); }, [storageScope, query]);

  return <>
    <SidebarPortal><section className="sidebar-tool-group">
      <form role="search" aria-label="投稿を検索" onSubmit={e => { e.preventDefault(); search(tag); }}>
        <input type="search" aria-label="キーワード" placeholder="話題・投稿を検索" maxLength={50}
          value={q} onChange={e => setQ(e.target.value)} />
        <input type="search" aria-label="タグ" placeholder="# タグ" maxLength={30}
          value={tag} onChange={e => setTag(e.target.value)} />
        <button>検索</button>
      </form>
      <div className="home-tools">
        {!query && <div className="view-switch" role="group" aria-label="表示形式">
          {(['bubbles', 'list'] as const).map(name => {
            const label = name === 'bubbles' ? 'コミュニティ表示' : '一覧表示';
            return <button key={name} type="button" aria-pressed={view === name} title={label} aria-label={label}
              onClick={() => choose(name)}><Icon name={name} /><span>{label}</span></button>;
          })}
        </div>}
        {!query && view === 'bubbles' && <button disabled={reduced} onClick={toggle}>
          {reduced ? 'OS設定で停止中' : paused ? '動きを再開' : '動きを止める'}
        </button>}
      </div>
    </section></SidebarPortal>
    <div className="feed-label">
      <span>{query ? '検索結果' : 'すべて'}</span>
      {query && <div className="search-chips" role="group" aria-label="適用中の検索条件">
        {appliedQ && <button className="chip" onClick={() => { setQ(''); apply('', appliedTag); }}
          aria-label={`キーワード「${appliedQ}」を解除`}>キーワード「{appliedQ}」<span aria-hidden="true">×</span></button>}
        {appliedTag && <button className="chip" onClick={() => { setTag(''); apply(appliedQ, ''); }}
          aria-label={`タグ「${appliedTag}」を解除`}>#{appliedTag}<span aria-hidden="true">×</span></button>}
        <button className="chip-clear" onClick={clearAll}>検索を解除</button>
      </div>}
    </div>
    <Results key={query} created={query ? null : created} query={query} feed={feed} paused={paused}
      view={query ? 'list' : view} compose={compose} search={search} clear={clearAll} memory={memory} q={q} tag={tag}
      storageScope={storageScope} />
  </>;
}

function Results({ created, query, feed, paused, view, search, clear, memory, q, tag, compose, storageScope }: {
  compose: (topic?: string) => void;
  created: Post | null; query: string; feed: Feed; paused: boolean; view: View;
  search: (tag: string) => void; clear: () => void;
  memory: RefObject<HomeMemory | null>; q: string; tag: string; storageScope?: string;
}) {
  const restore = useRef(memory.current?.query === query && !created && memory.current.posts.length > 0
    ? memory.current : null);
  const [selected, setSelected] = useState<Post | null>(null);
  const [layout, setLayout] = useState(0);
  const [filter, setFilter] = useState(() => readEntry(storageScope).filter ?? '');
  useEffect(() => { updateEntry(storageScope, { filter }); }, [storageScope, filter]);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const exit = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setExpanded(false);
    };
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [expanded]);
  const [missing, setMissing] = useState(false);
  const change = useContext(Management)?.lastChange;
  const [posts, setPosts] = useState<Post[]>(restore.current?.posts ?? (created ? [created] : []));
  const previous = useRef(change);
  const [next, setNext] = useState<string | null>(restore.current?.next ?? null);
  const [page, setPage] = useState({ cursor: '' });
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>(restore.current ? 'ready' : 'loading');
  const skipFirstLoad = useRef(Boolean(restore.current));

  useEffect(() => {
    if (!change || previous.current === change) return;
    previous.current = change;
    setPosts(old => old.map(p => p.id === change.id ? change : p));
    if (query && !change.rootPostId) setPage({ cursor: '' });
  }, [change, query]);

  useEffect(() => {
    if (skipFirstLoad.current) {
      skipFirstLoad.current = false;
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams(query);
    if (page.cursor) params.set('cursor', page.cursor);
    else if (!query) params.set('limit', '60');
    setStatus('loading');
    feed.list(params, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setPosts(old => {
        const keep = page.cursor ? old : old.filter(p => p.id === created?.id && !result.items.some(item => item.id === p.id));
        return [...keep, ...result.items.filter(item => !keep.some(p => p.id === item.id))];
      });
      setNext(result.nextCursor);
      setStatus('ready');
    }).catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [feed, query, page, created]);

  // 画面を離れても戻れるよう、条件・読み込み済みの投稿・スクロール位置を覚えておく。
  useEffect(() => {
    const save = () => {
      memory.current = { q, tag, query, posts, next, scroll: window.scrollY };
    };
    save();
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, [memory, q, tag, query, posts, next]);

  useLayoutEffect(() => {
    if (restore.current) window.scrollTo(0, restore.current.scroll);
  }, []);

  // 戻る・進むで来たときは、その履歴で開いていた会話を開き直す。
  useEffect(() => {
    const id = openFromHistory(storageScope);
    if (!id) return;
    const known = posts.find(p => p.id === id);
    if (known && !known.isDeleted) return setSelected(known);
    const controller = new AbortController();
    feed.detail(id, controller.signal).then(post => {
      if (controller.signal.aborted) return;
      if (post.isDeleted) throw new Error('deleted');
      setSelected(post);
    }).catch(() => {
      if (controller.signal.aborted) return;
      openInHistory(null, storageScope);
      setMissing(true);
    });
    return () => controller.abort();
    // 表示時に一度だけ確認する。
  }, [storageScope]);

  function select(post: Post | null) {
    setMissing(false);
    setSelected(post);
    openInHistory(post?.id ?? null, storageScope);
  }

  const current = selected && (posts.find(p => p.id === selected.id) ?? selected);
  const grouped = posts.filter(p => !p.isDeleted && !(change?.id === p.id && change.isDeleted)).sort((a, b) =>
    Number(b.id === created?.id) - Number(a.id === created?.id) ||
    (a.tags[0] ?? '').localeCompare(b.tags[0] ?? '', 'ja', { sensitivity: 'base' }));
  const listed = view === 'list'
    ? [...grouped].sort((a, b) => Number(b.id === created?.id) - Number(a.id === created?.id) || b.createdAt.localeCompare(a.createdAt))
    : grouped;
  return <>
    {missing && <p role="alert" className="notice">開いていた投稿は削除されたか、表示できなくなりました。
      <button onClick={() => setMissing(false)}>閉じる</button></p>}
    {view === 'bubbles'
      ? <CommunityField feed={feed} posts={listed} paused={paused} open={select} compose={compose}
        change={change} layout={layout} filter={filter} keyword={q} tag={normalizeTagSearch(tag)}
        toolbar={count =>
        <SidebarPortal><section className="sidebar-tool-group">
        <div className="bubble-tools" data-expanded={expanded}>
          <select aria-label="絞り込み" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">すべて</option><option value="active">参加者2人以上</option><option value="solo">参加者1人</option>
          </select>
          <span className="topic-count" aria-live="polite">{count}件の話題</span>
          <button type="button" className="expand-topics" aria-pressed={expanded}
            aria-label={expanded ? '全画面を終了' : '全画面表示'} onClick={() => setExpanded(!expanded)}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d={expanded ? 'M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6' : 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6'} />
            </svg>
            <span>{expanded ? '全画面を終了' : '全画面表示'}</span>
          </button>
          <button type="button" disabled={!grouped.length} onClick={() => setLayout(value => value + 1)}>配置を戻す</button>
          {next && <button type="button" disabled={status !== 'ready'} onClick={() => setPage({ cursor: next })}>
            {status === 'loading' ? '読み込み中…' : 'もっと見る'}
          </button>}
        </div>
        </section></SidebarPortal>} />
      : <ul className="post-list" aria-label="投稿一覧">
        {listed.map(p => <li key={p.id}><PostRow post={p} open={() => select(p)} /></li>)}
      </ul>}
    {current && <dialog aria-label="投稿詳細" ref={node => {
      if (node && !node.open) node.showModal();
    }} onClose={() => select(null)}>
      <button autoFocus onClick={e => e.currentTarget.closest('dialog')?.close()}>閉じる</button>
      <Conversation key={current.id} root={current} feed={feed}
        search={tag => { select(null); search(tag); }}
        update={post => setPosts(old => old.map(p => p.id === post.id ? post : p))} />
    </dialog>}
    {status === 'loading' && (view === 'list' || !grouped.length) && <div role="status" aria-label={query ? '検索中' : '投稿を読み込み中'}>
      <div className="skeleton" /><div className="skeleton" /></div>}
    {status === 'error' && <p role="alert">投稿を読み込めませんでした。<button onClick={() => setPage({ ...page })}>再試行</button></p>}
    {status === 'ready' && !grouped.length && !next && (query
      ? <div className="empty-state" role="status"><p>条件に一致する投稿がありません</p>
        <p>キーワードを短くするか、タグを外して探してみてください。</p>
        <button onClick={clear}>条件をすべて解除</button></div>
      : <p role="status">まだ投稿がありません</p>)}
    {view === 'list' && status === 'ready' && next && <button className="more-posts" onClick={() => setPage({ cursor: next })}>もっと見る</button>}
  </>;
}

function PostRow({ post, open }: { post: Post; open: () => void }) {
  return <button className="post-row" aria-haspopup="dialog" onClick={open}>
    <span className="post-row-head">
      <b className="avatar" aria-hidden="true">{Array.from(post.author.displayName)[0]}</b>
      <span className="post-row-author">{post.author.displayName}</span>
      <time dateTime={post.createdAt}>{elapsed(post.createdAt)}</time>
    </span>
    {post.title && <strong>{post.title}</strong>}
    <span className="post-row-body">{post.body}</span>
    <span className="post-row-foot">
      {post.tags.length > 0 && <span className="post-row-tags">{post.tags.map(t => '#' + t).join(' ')}</span>}
      <span>{post.likedByMe ? '♥' : '♡'} {post.likeCount}</span>
      <span>返信 {post.replyCount}</span>
    </span>
  </button>;
}
