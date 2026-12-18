import { useContext, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import PostActions, { Management } from './PostActions';
import { elapsed, type Feed, type Post } from './feed';
import PostForm from './PostForm';
import RelatedPosts from './RelatedPosts';
import Author from './Author';

type Props = {
  feed: Feed;
  root: Post;
  update: (post: Post) => void;
  search: (tag: string) => void;
};

function RelatedConversation({ feed, root, update, search }: Props) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const [destination, setDestination] = useState<Post | null>(null);
  return <>
    <button className="related-toggle" aria-expanded={expanded} aria-controls={panelId}
      onClick={() => setExpanded(!expanded)}>関連する投稿</button>
    <div id={panelId} hidden={!expanded}>
      {expanded && <RelatedPosts key={root.id} feed={feed} id={root.id} open={setDestination} />}
    </div>
    {destination && <dialog aria-label="関連する会話" ref={node => {
      if (node && !node.open) node.showModal();
    }} onClose={() => setDestination(null)}>
      <button autoFocus onClick={event => event.currentTarget.closest('dialog')?.close()}>前の会話に戻る</button>
      <Conversation root={destination} feed={feed} update={update} search={search} />
    </dialog>}
  </>;
}

export default function Conversation({ feed, root: entry, update, search }: Props) {
  const rootId = entry.rootPostId ?? entry.id;
  const [latestRoot, setLatestRoot] = useState<Post | null>(null);
  const root = latestRoot ?? entry;
  const prefix = useId();
  const focusReply = useRef(entry.rootPostId ? entry.id : null);
  const [items, setItems] = useState<Post[]>([]);
  const [target, setTarget] = useState(rootId);
  const [page, setPage] = useState<{ cursor: string | null }>({ cursor: null });
  const [next, setNext] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const composer = useRef<HTMLDivElement>(null);
  const change = useContext(Management)?.lastChange;
  const previous = useRef(change);
  useEffect(() => {
    if (!change || previous.current === change) return;
    previous.current = change;
    if ((change.rootPostId ?? change.id) !== rootId) return;
    if (change.id === rootId) setLatestRoot(change);
    else {
      setItems(old => old.map(item => item.id === change.id ? change : item));
      focusReply.current = change.id;
    }
    setPage({ cursor: null });
  }, [change, rootId]);
  const publish = useEffectEvent((post: Post) => {
    setLatestRoot(post);
    update(post);
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    async function load() {
      const [latest, result] = await Promise.all([
        page.cursor ? null : feed.detail(rootId, signal),
        feed.replies(rootId, page.cursor, signal),
      ]);
      if (signal.aborted) return;
      if (latest) publish(latest);
      setItems(old => page.cursor ? [...old, ...result.items] : result.items);
      setNext(result.nextCursor);
      setStatus('ready');
    }
    load().catch(() => { if (!signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [feed, rootId, page]);

  useEffect(() => {
    const id = focusReply.current;
    if (!id || status !== 'ready') return;
    if (items.some(item => item.id === id)) {
      document.getElementById(prefix + id)?.focus();
      focusReply.current = null;
    } else if (next && next !== page.cursor) {
      setPage({ cursor: next });
    } else {
      focusReply.current = null;
    }
  }, [items, status, next, prefix]);

  if (entry.rootPostId && !latestRoot) {
    return status === 'error' ? <p role="alert">元投稿を取得できませんでした。
      <button onClick={() => setPage({ cursor: null })}>再読み込み</button></p>
      : <p role="status">元投稿を読み込み中…</p>;
  }
  const posts = [root, ...items];
  const byId = new Map(posts.map(post => [post.id, post]));
  const selected = byId.get(target) ?? root;
  function jump(id: string) {
    document.getElementById(prefix + id)?.focus();
  }
  return <>
    {posts.map(post => {
      const parent = post.replyToId && byId.get(post.replyToId);
      return <article key={post.id} id={prefix + post.id} tabIndex={-1}>
        <div className="byline"><b>{Array.from(post.author.displayName)[0]}</b><Author author={post.author} />
          <time dateTime={post.createdAt}>{elapsed(post.createdAt)}</time></div>
        {parent && <button onClick={() => jump(parent.id)}>返信先へ（{parent.author.displayName}）</button>}
        {parent && parent.id !== root.id && <button onClick={() => jump(root.id)}>元投稿へ</button>}
        {post.isDeleted ? <><p>削除済みの投稿です</p><small>返信 {post.replyCount}</small></> : <>
        {post.updatedAt && <small>編集済み</small>}
        {post.title && <h2>{post.title}</h2>}<p>{post.body}</p>
        <PostActions post={post} />
        <div className="tags">{post.tags.map(t =>
          <button key={t} onClick={() => search(t)}>#{t}</button>)}</div>
        <div className="reactions">
          <Like post={post} feed={feed} update={reaction => {
            if (post.id === root.id) {
              const changed = { ...root, ...reaction };
              setLatestRoot(changed);
              update(changed);
            }
            else setItems(old => old.map(p => p.id === post.id ? { ...p, ...reaction } : p));
          }} />
          <span>返信 {post.replyCount}</span>
          <button onClick={() => {
            setTarget(post.id);
            requestAnimationFrame(() => composer.current?.querySelector('textarea')?.focus());
          }}>{post.id === root.id ? '元投稿に返信' : 'この返信に返信'}</button>
        </div>
        <RelatedConversation root={post} feed={feed} update={update} search={search} />
        </>}
      </article>;
    })}
    {status === 'loading' && <p role="status">会話を読み込み中…</p>}
    {status === 'error' && <p role="alert">会話を取得できませんでした。
      <button onClick={() => setPage({ ...page })}>再読み込み</button></p>}
    {status === 'ready' && !items.length && !root.isDeleted && <p>最初の返信をしましょう</p>}
    {status === 'ready' && next && <button onClick={() => setPage({ cursor: next })}>返信をもっと見る</button>}
    <div ref={composer} hidden={selected.isDeleted}>
      {!selected.isDeleted && <>
      <p className="reply-target">返信先　{selected.author.displayName}「{Array.from(selected.body).slice(0, 32).join('')}」</p>
      <PostForm key={selected.id} feed={feed} replyToId={selected.id} done={() => {
        setTarget(root.id);
        setPage({ cursor: null });
      }} />
      </>}
    </div>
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
