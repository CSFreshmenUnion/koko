import { useEffect, useState } from 'react';
import Layout from '../components/Layout';
import { elapsed, type Feed, type Post } from './feed';

import PostForm from './PostForm';
import './bubbles.css';

type Props = { feed: Feed; member: string; logout?: () => void; busy?: boolean; failure?: string };

export default function HomePage({ feed, failure, ...sidebar }: Props) {
  const preview = import.meta.env.DEV && !sidebar.logout;
  const home = preview ? '/preview/home' : '/';
  const compose = preview ? '/preview/home?new' : '/posts/new';
  const isNew = () => location.pathname + location.search === compose;
  const [writing, setWriting] = useState(isNew);
  const [created, setCreated] = useState<Post | null>(null);
  useEffect(() => {
    const sync = () => setWriting(isNew());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [compose]);

  function navigate(path: string, replace = false) {
    if (replace) history.replaceState(null, '', path);
    else history.pushState(null, '', path);
    setWriting(path === compose);
  }

  return <Layout {...sidebar} writing={writing} home={home} compose={compose} navigate={navigate}>
    {failure && <p role="alert">{failure}</p>}
    {writing ? <PostForm feed={feed} preview={preview} back={() => navigate(home, true)}
      done={post => { setCreated(post); navigate(home, true); }} />
      : <Timeline feed={feed} created={created} compose={() => navigate(compose)} />}
  </Layout>;
}

function Timeline({ feed, created, compose }: { feed: Feed; created: Post | null; compose: () => void }) {
  const [paused, setPaused] = useState(false);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [query, setQuery] = useState('');
  function search(value: string) {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (value.trim()) params.set('tag', value.trim());
    setTag(value);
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

function Results({ created, query, feed, paused, search }: {
  created: Post | null; query: string; feed: Feed; paused: boolean; search: (tag: string) => void;
}) {
  const [selected, select] = useState('');
  const [posts, setPosts] = useState<Post[]>(created ? [created] : []);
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

  function detail(post: Post) {
    return <article key={post.id}>
      <div className="byline"><b>{Array.from(post.author.displayName)[0]}</b>{post.author.displayName}
        <time dateTime={post.createdAt}>{elapsed(post.createdAt)}</time></div>
      {post.title && <h2>{post.title}</h2>}<p>{post.body}</p>
      <div className="tags">{post.tags.map(t =>
        <button key={t} onClick={() => { select(''); search(t); }}>#{t}</button>)}</div>
      <div className="reactions">
        <Like post={post} feed={feed} update={reaction =>
          setPosts(old => old.map(item => item.id === post.id ? { ...item, ...reaction } : item))} />
        <span>返信 {post.replyCount}</span>
      </div>
    </article>;
  }
  const current = posts.find(p => p.id === selected);
  const grouped = [...posts].sort((a, b) =>
    Number(b.id === created?.id) - Number(a.id === created?.id) ||
    (a.tags[0] ?? '').localeCompare(b.tags[0] ?? '', 'ja', { sensitivity: 'base' }));
  return <>
    <div className="bubbles" data-paused={paused}>
      {grouped.map(p => (
        <button key={p.id} onClick={() => select(p.id)} aria-haspopup="dialog">
          {p.title && <strong>{p.title}</strong>}
          <span>{p.body}</span>
          {p.tags.length > 0 && <small>{p.tags.map(t => '#' + t).join(' ')}</small>}
        </button>
      ))}
    </div>
    {current && <dialog aria-label="投稿詳細" ref={node => {
      if (node && !node.open) node.showModal();
    }} onClose={() => select('')}>
      <button autoFocus onClick={e => e.currentTarget.closest('dialog')?.close()}>閉じる</button>
      {detail(current)}
    </dialog>}
    {status === 'loading' && <div role="status" aria-label="投稿を読み込み中"><div className="skeleton" /><div className="skeleton" /></div>}
    {status === 'error' && <p role="alert">投稿を読み込めませんでした。<button onClick={() => setPage({ ...page })}>再試行</button></p>}
    {status === 'ready' && !posts.length && <p role="status">{query ? '条件に一致する投稿がありません' : 'まだ投稿がありません'}</p>}
    {status === 'ready' && next && <button onClick={() => setPage({ cursor: next })}>もっと見る</button>}
  </>;
}

function Like({ post, feed, update }: { post: Post; feed: Feed; update: (value: Awaited<ReturnType<Feed['like']>>) => void }) {
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');
  async function toggle() {
    setStatus('saving');
    try {
      update(await feed.like(post));
      setStatus('idle');
    } catch { setStatus('error'); }
  }
  return <>
    <button aria-pressed={post.likedByMe} disabled={status === 'saving'} onClick={toggle}>
      {post.likedByMe ? '♥' : '♡'} いいね {post.likeCount}
    </button>
    {status === 'error' && <span role="alert">更新できませんでした。もう一度お試しください。</span>}
  </>;
}
