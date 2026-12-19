import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import Avatar from './Avatar';
import { symbol } from './Bubble';
import { Management } from './PostActions';
import { elapsed, type Feed, type Post } from './feed';
import type { Topic } from './topics';
import './topicRoom.css';

type Props = {
  topic: Topic; tint: string; feed: Feed;
  open: (post: Post) => void; compose: () => void; close: () => void;
  // 投稿詳細を閉じたあとも同じ投稿を中央に残すため、選択位置は呼び出し側が持つ。
  at: { id?: string; index: number }; move: (at: { id?: string; index: number }) => void;
};

const swipe = 48;

export default function TopicRoom({ topic, tint, feed, open, compose, close, at, move }: Props) {
  const management = useContext(Management);
  const [reactions, setReactions] = useState<Record<string, { source: Post; reaction: Pick<Post, 'likeCount' | 'likedByMe'> }>>({});
  const [failed, setFailed] = useState('');
  const pointer = useRef<{ id: number; x: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const posts = topic.posts.map(p => reactions[p.id]?.source === p ? { ...p, ...reactions[p.id].reaction } : p);
  const latest = useRef(topic.posts);
  latest.current = topic.posts;
  useEffect(() => {
    const cancel = () => { pointer.current = null; };
    window.addEventListener('blur', cancel);
    return () => window.removeEventListener('blur', cancel);
  }, []);
  const found = posts.findIndex(p => p.id === at.id);
  // 選択中の投稿が消えたときは同じ位置付近の投稿を表示する。
  const index = found >= 0 ? found : Math.max(0, Math.min(at.index, posts.length - 1));
  const go = (next: number) => {
    if (next < 0 || next >= posts.length) return;
    move({ id: posts[next].id, index: next });
  };

  function node(dialog: HTMLDialogElement | null) {
    if (!dialog) return;
    const main = dialog.parentElement?.closest('main');
    const left = main && getComputedStyle(main).position !== 'fixed' ? main.getBoundingClientRect().left : 0;
    dialog.style.setProperty('--room-left', Math.max(0, left) + 'px');
    if (!dialog.open) dialog.showModal();
  }

  useEffect(() => {
    // 投稿詳細などのダイアログが上にある間は、背面のカルーセルを動かさない。
    const keys = (event: KeyboardEvent) => {
      if (document.querySelectorAll('dialog[open]').length > 1) return;
      if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable]')) return;
      if (event.key === 'ArrowLeft') go(index - 1);
      else if (event.key === 'ArrowRight') go(index + 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });

  async function like(post: Post) {
    const source = topic.posts.find(p => p.id === post.id);
    if (!source) return;
    setFailed('');
    try {
      const reaction = await feed.like(post);
      if (!latest.current.includes(source)) return;
      setReactions(old => ({ ...old, [post.id]: { source, reaction } }));
      management?.changed({ ...post, ...reaction });
    } catch { setFailed(post.id); }
  }

  const visible = [index - 1, index, index + 1].filter(i => i >= 0 && i < posts.length);
  return <dialog className="topic-room" aria-label={topic.label} ref={node} style={{ '--tint': tint } as CSSProperties}
    onClose={close}>
    <div className="room-bubble" aria-hidden="true" />
    <header className="room-head">
      <svg width="28" height="28" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
        strokeLinejoin="round" fill="none" aria-hidden="true"><path d={symbol(topic.label)} /></svg>
      <h2>{topic.label}<span>交流エリア</span></h2>
      <small>読み込み済みの投稿を対象に、同じタグはまとめて集計しています。</small>
      <p><span>{topic.unknownMembers ? '参加人数不明' : `参加 ${topic.members}人`}</span>　<span>投稿 {topic.posts.length}件</span></p>
      {topic.keywords.length > 0 && <p className="room-keywords">{topic.keywords.join(' ・ ')}</p>}
    </header>
    <button className="room-close" onClick={event => event.currentTarget.closest('dialog')?.close()}>
      <span aria-hidden="true">×</span> 閉じる
    </button>
    <div className="room-stage" onPointerDown={event => {
      if (event.button !== 0 || pointer.current) return;
      dragged.current = false;
      pointer.current = { id: event.pointerId, x: event.clientX, moved: false };
    }} onPointerMove={event => {
      if (pointer.current && pointer.current.id === event.pointerId && Math.abs(event.clientX - pointer.current.x) > 8) pointer.current.moved = true;
    }} onPointerUp={event => {
      const start = pointer.current;
      if (!start || start.id !== event.pointerId) return;
      pointer.current = null;
      dragged.current = !!start?.moved;
      if (!start?.moved) return;
      const dx = event.clientX - start.x;
      if (dx <= -swipe) go(index + 1);
      else if (dx >= swipe) go(index - 1);
    }} onPointerCancel={event => {
      if (pointer.current?.id === event.pointerId) pointer.current = null;
    }} onLostPointerCapture={event => {
      if (pointer.current?.id === event.pointerId) pointer.current = null;
    }} onPointerLeave={event => {
      if (event.pointerType === 'mouse' && pointer.current?.id === event.pointerId) pointer.current = null;
    }} onClickCapture={event => {
      // ドラッグやスワイプの直後に発生するクリックでは詳細を開かない。
      if (!dragged.current) return;
      dragged.current = false;
      event.stopPropagation();
      event.preventDefault();
    }}>
      {!posts.length ? <div className="room-message" role="status">まだ投稿がありません</div>
        : <>
          <button className="room-arrow" aria-label="前の投稿" disabled={index === 0} onClick={() => go(index - 1)}>‹</button>
          <ul className="room-cards" aria-roledescription="カルーセル" aria-label={topic.label + 'の投稿'}>
            {visible.map(i => {
              const post = posts[i];
              const place = i < index ? 'prev' : i > index ? 'next' : 'current';
              return <li key={post.id} className="room-card" data-place={place}
                aria-current={place === 'current' ? 'true' : undefined}>
                <div className="room-card-head">
                  <Avatar profile={post.author} />
                  <span className="room-card-author">{post.author.displayName}</span>
                  <time dateTime={post.createdAt}>{elapsed(post.createdAt)}</time>
                  {place === 'current' && <details className="room-menu">
                    <summary aria-label="その他の操作">…</summary>
                    <button onClick={() => open(post)}>詳細を開く</button>
                  </details>}
                </div>
                <button className="room-card-open" tabIndex={place === 'current' ? 0 : -1}
                  aria-haspopup={place === 'current' ? 'dialog' : undefined}
                  onClick={() => place === 'current' ? open(post) : go(i)}>
                  {post.title && <strong>{post.title}</strong>}
                  <span className="room-card-body">{post.body}</span>
                  {!post.tags.length && topic.label !== 'タグなし' && <span className="room-card-tags">関連する内容から推定した話題</span>}
                  {post.tags.length > 0 && <span className="room-card-tags">{post.tags.map(t => '#' + t).join(' ')}</span>}
                </button>
                {place === 'current' && <div className="room-card-foot">
                  <button aria-pressed={post.likedByMe} onClick={() => like(post)}>
                    {post.likedByMe ? '♥' : '♡'} いいね {post.likeCount}
                  </button>
                  <button aria-haspopup="dialog" onClick={() => open(post)}>💬 返信 {post.replyCount}</button>
                  {failed === post.id && <span role="alert">更新できませんでした</span>}
                </div>}
              </li>;
            })}
          </ul>
          <button className="room-arrow" aria-label="次の投稿" disabled={index === posts.length - 1}
            onClick={() => go(index + 1)}>›</button>
          <p className="room-position" aria-live="polite">{index + 1} / {posts.length}</p>
        </>}
    </div>
    <button className="room-compose" onClick={compose}>＋ この話題で投稿</button>
  </dialog>;
}
