import { useContext, useEffect, useRef, useState } from 'react';
import { Management } from './PostActions';
import Layout from '../components/Layout';
import Account from './Account';
import Discovery from './Discovery';
import { FollowList } from './Follow';
import { OpenProfile } from './Author';
import type { Accounts } from './profileApi';
import Conversation from './Conversation';
import { type Feed, type Post } from './feed';

import PostForm from './PostForm';
import './bubbles.css';

type Props = { feed: Feed; accounts?: Accounts; viewer?: string; member: string; logout?: () => void; busy?: boolean; failure?: string };

export default function HomePage({ feed, failure, accounts, viewer, ...sidebar }: Props) {
  const preview = import.meta.env.DEV && !sidebar.logout;
  const home = preview ? '/preview/home' : '/';
  const compose = preview ? '/preview/home?new' : '/posts/new';
  const url = (path: string) => preview ? home + '?account=' + path : path;
  const currentPath = () => location.pathname + location.search;
  const [path, setPath] = useState(currentPath);
  const [name, setName] = useState(sidebar.member);
  const route = preview ? new URLSearchParams(path.split('?')[1]).get('account') : path.split('?')[0];
  const memberRoute = route?.match(/^\/members\/([^/]+)(?:\/(following|followers))?$/);
  const memberId = memberRoute?.[1];
  const list = memberRoute?.[2];
  const editing = route === '/settings';
  const discovering = route === '/members';
  const viewing = Boolean(accounts && (route === '/me' || editing || memberId));
  const writing = path === compose;
  const [created, setCreated] = useState<Post | null>(null);
  const [lastChange, setLastChange] = useState<Post>();
  const [initialTag, setInitialTag] = useState('');
  function changed(post: Post) {
    setLastChange(post);
    setCreated(old => old?.id === post.id ? null : old);
  }
  useEffect(() => {
    const sync = () => { setInitialTag(''); setPath(currentPath()); };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [compose]);

  function navigate(path: string, replace = false) {
    setInitialTag('');
    if (replace) history.replaceState(null, '', path);
    else history.pushState(null, '', path);
    setPath(path);
  }

  return <Layout {...sidebar} member={name} writing={writing} home={home} compose={compose} navigate={navigate}
    members={accounts && viewer ? url('/members') : undefined} discovering={discovering}
    account={accounts && url('/me')} viewing={viewing}>
    {failure && <p role="alert">{failure}</p>}
    <Management.Provider value={{ viewer, feed, lastChange, changed }}>
    <OpenProfile.Provider value={accounts ? id => navigate(url(id === viewer ? '/me' : '/members/' + encodeURIComponent(id))) : null}>
    {accounts && viewer && discovering ? <>
      <button onClick={() => navigate(home)}>ホームに戻る</button>
      <Discovery api={accounts} viewer={viewer} />
    </> : accounts && memberId && (list === 'following' || list === 'followers') ? <>
      <button onClick={() => navigate(url(memberId === viewer ? '/me' : '/members/' + memberId))}>プロフィールに戻る</button>
      <FollowList key={path} api={accounts} id={memberId} kind={list} />
    </> : accounts && viewing ? <>
      <button onClick={() => navigate(editing ? url('/me') : home)}>{editing ? 'マイページに戻る' : 'ホームに戻る'}</button>
      {preview && <p>架空データの変更は再読み込みで消えます。</p>}
      <Account key={path} api={accounts} editing={editing} memberId={memberId && memberId !== viewer ? memberId : null}
        openList={(id, kind) => navigate(url('/members/' + encodeURIComponent(id) + '/' + kind))}
        likes={{ feed, search: tag => { navigate(home); setInitialTag(tag); } }}
        edit={() => navigate(url('/settings'))} saved={profile => setName(profile.displayName)} />
    </> : writing ? <PostForm feed={feed} preview={preview} back={() => navigate(home, true)}
      done={post => { setCreated(post); navigate(home, true); }} />
      : <>
        <Timeline initialTag={initialTag} feed={feed} created={created} compose={() => navigate(compose)} />
        {accounts && viewer && <Discovery recommended api={accounts} viewer={viewer}
          browse={() => navigate(url('/members'))} settings={() => navigate(url('/settings'))} />}
      </>}
    </OpenProfile.Provider>
    </Management.Provider>
  </Layout>;
}

function Timeline({ feed, created, compose, initialTag }: { feed: Feed; created: Post | null; compose: () => void; initialTag: string }) {
  const [paused, setPaused] = useState(false);
  const [q, setQ] = useState('');
  const normalizedInitialTag = normalizeTagSearch(initialTag);
  const [tag, setTag] = useState(normalizedInitialTag);
  const [query, setQuery] = useState(() => normalizedInitialTag
    ? new URLSearchParams({ tag: normalizedInitialTag }).toString() : '');
  function search(value: string) {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    const normalizedTag = normalizeTagSearch(value);
    if (normalizedTag) params.set('tag', normalizedTag);
    setTag(normalizedTag);
    setQuery(params.toString());
  }
  return <>
    <header>
      <h1>ホーム</h1>
      <button onClick={() => setPaused(!paused)}>{paused ? '動きを再開' : '動きを止める'}</button>
      <button className="compose" onClick={compose}>＋ 投稿する</button>
    </header>
    <form role="search" onSubmit={e => { e.preventDefault(); search(tag); }}>
      <input type="search" aria-label="キーワード" placeholder="投稿を検索" maxLength={50}
        value={q} onChange={e => setQ(e.target.value)} />
      <input type="search" aria-label="タグ" placeholder="# タグ" maxLength={30}
        value={tag} onChange={e => setTag(e.target.value)} />
      <button>検索</button>
    </form>
    <div className="feed-label">{query ? '検索結果' : 'すべて'}
      {query && <button onClick={() => { setQ(''); setTag(''); setQuery(''); }}>検索を解除</button>}
    </div>
    <Results created={query ? null : created} key={query} query={query} feed={feed} paused={paused} search={search} />
  </>;
}

function normalizeTagSearch(value: string) {
  return value.normalize('NFKC').trim().replace(/^#/, '').trim();
}

function Results({ created, query, feed, paused, search }: {
  created: Post | null; query: string; feed: Feed; paused: boolean; search: (tag: string) => void;
}) {
  const [selected, select] = useState<Post | null>(null);
  const change = useContext(Management)?.lastChange;
  const [posts, setPosts] = useState<Post[]>(created ? [created] : []);
  const previous = useRef(change);
  useEffect(() => {
    if (!change || previous.current === change) return;
    previous.current = change;
    setPosts(old => old.map(p => p.id === change.id ? change : p));
    if (query && !change.rootPostId) setPage({ cursor: '' });
  }, [change, query]);
  const [next, setNext] = useState<string | null>(null);
  const [page, setPage] = useState({ cursor: '' });
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(query);
    if (page.cursor) params.set('cursor', page.cursor);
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

  const current = selected && (posts.find(p => p.id === selected.id) ?? selected);
  const grouped = posts.filter(p => !p.isDeleted && !(change?.id === p.id && change.isDeleted)).sort((a, b) =>
    Number(b.id === created?.id) - Number(a.id === created?.id) ||
    (a.tags[0] ?? '').localeCompare(b.tags[0] ?? '', 'ja', { sensitivity: 'base' }));
  return <>
    <div className="bubbles" data-paused={paused}>
      {grouped.map(p => (
        <button key={p.id} onClick={() => select(p)} aria-haspopup="dialog">
          {p.title && <strong>{p.title}</strong>}
          <span>{p.body}</span>
          {p.tags.length > 0 && <small>{p.tags.map(t => '#' + t).join(' ')}</small>}
        </button>
      ))}
    </div>
    {current && <dialog aria-label="投稿詳細" ref={node => {
      if (node && !node.open) node.showModal();
    }} onClose={() => select(null)}>
      <button autoFocus onClick={e => e.currentTarget.closest('dialog')?.close()}>閉じる</button>
      <Conversation key={current.id} root={current} feed={feed}
        search={tag => { select(null); search(tag); }}
        update={post => setPosts(old => old.map(p => p.id === post.id ? post : p))} />
    </dialog>}
    {status === 'loading' && <div role="status" aria-label="投稿を読み込み中"><div className="skeleton" /><div className="skeleton" /></div>}
    {status === 'error' && <p role="alert">投稿を読み込めませんでした。<button onClick={() => setPage({ ...page })}>再試行</button></p>}
    {status === 'ready' && !grouped.length && !next && <p role="status">{query ? '条件に一致する投稿がありません' : 'まだ投稿がありません'}</p>}
    {status === 'ready' && next && <button onClick={() => setPage({ cursor: next })}>もっと見る</button>}
  </>;
}
