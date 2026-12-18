import { useContext, useEffect, useRef, useState } from 'react';
import PostActions, { Management } from './PostActions';
import type { Accounts, HistoryKind } from './profileApi';
import { elapsed, type Post } from './feed';
import Conversation from './Conversation';

export default function MemberPosts({ api, id, kind, search }: {
  api: Accounts; id: string; kind: HistoryKind; search?: (tag: string) => void;
}) {
  const feed = useContext(Management)?.feed;
  const [selected, setSelected] = useState<Post | null>(null);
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
      {feed && <button className="open-conversation" aria-haspopup="dialog" onClick={() => setSelected(post)}>
        {post.rootPostId ? 'この返信を会話で見る' : '会話を開く'}</button>}
    </article>)}
    {feed && selected && <dialog aria-label="投稿詳細" ref={node => {
      if (node && !node.open) node.showModal();
    }} onClose={() => setSelected(null)}>
      <button autoFocus onClick={event => event.currentTarget.closest('dialog')?.close()}>閉じる</button>
      <Conversation key={selected.id} root={selected} feed={feed}
        search={tag => { setSelected(null); search?.(tag); }}
        update={post => setItems(old => old.map(p => p.id === post.id ? post : p))} />
    </dialog>}
    {status === 'loading' && <p role="status">一覧を読み込み中…</p>}
    {status === 'error' && <p role="alert">一覧を読み込めませんでした。
      <button onClick={() => setPage({ ...page })}>再試行</button></p>}
    {status === 'ready' && !items.length && <p>まだ{kind === 'posts' ? '投稿' : '返信'}がありません</p>}
    {status === 'ready' && next && <button onClick={() => setPage({ cursor: next })}>もっと見る</button>}
  </>;
}
