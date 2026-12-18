import { useContext, useEffect, useState } from 'react';
import { Management } from './PostActions';
import type { Feed, Post, RelatedPost } from './feed';

type Props = { feed: Feed; id: string; open: (post: Post) => void };

export default function RelatedPosts({ feed, id, open }: Props) {
  const [items, setItems] = useState<RelatedPost[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const change = useContext(Management)?.lastChange;

  useEffect(() => {
    const controller = new AbortController();
    setItems(null);
    setFailed(false);
    const { signal } = controller;
    feed.related(id, signal).then(result => {
      if (!signal.aborted) setItems(result.filter(item => !item.post.isDeleted).slice(0, 3));
    }).catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [feed, id, attempt, change]);

  if (failed) return <p role="alert">関連する投稿を取得できませんでした。
    <button onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>再試行</button>
  </p>;
  if (!items) return <p role="status">関連する投稿を読み込み中…</p>;
  if (!items.length) return <p role="status">関連する投稿がありません</p>;
  return <div className="related-posts">
    {items.map(({ post, reason, score }) => (
      <button key={post.id} onClick={() => open(post)}>
        <strong>{post.author.displayName}の{post.rootPostId ? '返信' : '投稿'}</strong>
        <span>{post.title && post.title + '　'}{post.body}</span>
        <small>{typeof score === 'number' && score > 0 && <b className="match-score">関連度 {score}%</b>}
          {reason.summary || '共通のタグ：' + reason.commonTags.join('、')}</small>
      </button>
    ))}
  </div>;
}
