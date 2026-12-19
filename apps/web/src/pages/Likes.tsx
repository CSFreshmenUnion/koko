import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Conversation from './Conversation';
import { elapsed, InvalidLikeCursor, type Feed, type Post } from './feed';
import { Management } from './PostActions';
import Author from './Author';

export default function Likes({ feed, search }: { feed: Feed; search: (tag: string) => void }) {
  const change = useContext(Management)?.lastChange;
  const [items, setItems] = useState<Post[]>([]);
  const [page, setPage] = useState<{ cursor: string | null }>({ cursor: null });
  const [next, setNext] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selected, select] = useState<Post | null>(null);
  const [busy, setBusy] = useState('');
  const [failure, setFailure] = useState('');

  const restart = useCallback(() => {
    setItems([]);
    setNext(null);
    setStatus('loading');
    setFailure('');
    setPage({ cursor: null });
  }, []);

  // A like can also change inside a nested conversation.
  const conversationFeed = useMemo<Feed>(() => ({
    ...feed,
    async like(post) {
      const result = await feed.like(post);
      restart();
      return result;
    },
  }), [feed, restart]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    feed.likes(page.cursor, signal).then(result => {
      if (signal.aborted) return;
      setItems(old => {
        const posts = page.cursor ? [...old, ...result.items] : result.items;
        return [...new Map(posts.filter(p => !p.isDeleted).map(p => [p.id, p])).values()];
      });
      setNext(result.nextCursor);
      setStatus('ready');
    }).catch(error => {
      if (signal.aborted) return;
      if (page.cursor && error instanceof InvalidLikeCursor) restart();
      else setStatus('error');
    });
    return () => controller.abort();
  }, [feed, page, restart]);

  useEffect(() => {
    let scheduled: number | undefined;
    const sync = () => {
      window.clearTimeout(scheduled);
      if (document.visibilityState === 'visible') scheduled = window.setTimeout(restart, 40);
    };
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);
    window.addEventListener('focus', sync);
    const unsubscribe = feed.watchLikes?.(sync);
    return () => {
      unsubscribe?.();
      window.clearTimeout(scheduled);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, [feed, restart]);

  const seen = useRef(change);
  useEffect(() => {
    if (seen.current === change) return;
    seen.current = change;
    restart();
  }, [change, restart]);

  async function unlike(post: Post) {
    if (busy) return;
    setBusy(post.id);
    setFailure('');
    try { await conversationFeed.like({ ...post, likedByMe: true }); }
    catch { setFailure(post.id); }
    finally { setBusy(''); }
  }

  return <>
    {items.map(post => <article key={post.id}>
      <div className="byline">
        <Author author={post.author} />
        <small>{post.rootPostId ? '返信' : '投稿'}</small>
        <time dateTime={post.createdAt}>{elapsed(post.createdAt)}</time>
      </div>
      <button className="liked-content" aria-haspopup="dialog" onClick={() => select(post)}>
        {post.title && <strong>{post.title}</strong>}
        <span>{post.body}</span>
      </button>
      <div className="reactions">
        <button onClick={() => select(post)} aria-haspopup="dialog">会話を開く</button>
        <button disabled={!!busy} onClick={() => unlike(post)}>{busy === post.id ? '解除中…' : 'いいねを解除'}</button>
      </div>
      {failure === post.id && <p role="alert">いいねを解除できませんでした。もう一度お試しください。</p>}
    </article>)}
    {status === 'loading' && <p role="status">いいね一覧を読み込み中…</p>}
    {status === 'error' && <p role="alert">いいね一覧を読み込めませんでした。
      <button onClick={() => setPage({ ...page })}>再試行</button></p>}
    {status === 'ready' && !items.length && <p>まだいいねした投稿や返信はありません</p>}
    {status === 'ready' && next && <button onClick={() => setPage({ cursor: next })}>もっと見る</button>}
    {selected && <dialog aria-label="いいねした投稿の詳細" ref={node => {
      if (node && !node.open) node.showModal();
    }} onClose={() => select(null)}>
      <button autoFocus onClick={event => event.currentTarget.closest('dialog')?.close()}>閉じる</button>
      <Conversation feed={conversationFeed} root={selected} search={search}
        update={post => setItems(old => old.map(item => item.id === post.id ? post : item))} />
    </dialog>}
  </>;
}
