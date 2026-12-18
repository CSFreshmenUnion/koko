import { useContext, useEffect, useRef, useState } from 'react';
import PostActions, { Management } from './PostActions';
import type { Accounts, HistoryKind } from './profileApi';
import { elapsed, type Post } from './feed';

export default function MemberPosts({ api, id, kind }: { api: Accounts; id: string; kind: HistoryKind }) {
  const [page, setPage] = useState<{ cursor: string | null }>({ cursor: null });
  const change = useContext(Management)?.lastChange;
  const previous = useRef(change);
  useEffect(() => {
    if (!change || previous.current === change) return;
    previous.current = change;
    setItems(old => old.map(p => p.id === change.id ? change : p).filter(p => !p.isDeleted));
    setPage({ cursor: null });
  }, [change]);
  const [items, setItems] = useState<Post[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    api.history(id, kind, page.cursor, signal).then(result => {
      if (signal.aborted) return;
      setItems(old => (page.cursor ? [...old, ...result.items] : result.items).filter(p => !p.isDeleted));
      setNext(result.nextCursor);
      setStatus('ready');
    }).catch(() => { if (!signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [api, id, kind, page]);

  return <>
    {items.map(post => <article key={post.id}>
      <time dateTime={post.createdAt}>{elapsed(post.createdAt)}</time>
      {post.title && <h2>{post.title}</h2>}
      <p>{post.body}</p>
      <div className="tags">{post.tags.map(tag => <span key={tag}>#{tag}</span>)}</div>
      <PostActions post={post} />
    </article>)}
    {status === 'loading' && <p role="status">一覧を読み込み中…</p>}
    {status === 'error' && <p role="alert">一覧を読み込めませんでした。
      <button onClick={() => setPage({ ...page })}>再試行</button></p>}
    {status === 'ready' && !items.length && <p>まだ{kind === 'posts' ? '投稿' : '返信'}がありません</p>}
    {status === 'ready' && next && <button onClick={() => setPage({ cursor: next })}>もっと見る</button>}
  </>;
}
