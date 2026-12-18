import { useEffect, useState } from 'react';
import Bubble from './Bubble';
import type { Feed, FieldResponse, Post } from './feed';

type Props = {
  feed: Feed; posts: Post[]; paused: boolean; change?: Post; layout: number;
  open: (post: Post) => void; compose: (topic?: string) => void;
};

export default function CommunityField({ feed, posts, paused, open, compose, change, layout }: Props) {
  const [field, setField] = useState<FieldResponse | null>();
  const [attempt, setAttempt] = useState(0);
  const hasPosts = posts.length > 0;
  useEffect(() => {
    if (!hasPosts) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = window.setTimeout(() => {
      controller.abort();
      setField(null);
    }, 5000);
    feed.field(signal).then(result => {
      if (!signal.aborted) setField(result);
    }).catch(() => {
      // Field data is optional; the ordinary post feed remains available.
      if (!signal.aborted) setField(null);
    }).finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [feed, change, hasPosts, attempt]);

  if (!hasPosts) return null;
  if (field === undefined) return <div className="skeleton" role="status" aria-label="コミュニティを読み込み中" />;

  function bubbles(items: Post[]) {
    return <div className="bubbles" data-paused={paused}>
      {items.map(post => <Bubble key={post.id} post={post} open={open} layout={layout} />)}
    </div>;
  }
  // Only the paginated feed owns post state. Never revive removed posts from a field snapshot.
  const remaining = new Map(posts.map(post => [post.id, post]));
  if (!field?.clusters?.length) return <>
    {field === null && <p className="notice" role="status">
      コミュニティを取得できませんでした。通常の投稿一覧を表示しています。{' '}
      <button type="button" onClick={() => { setField(undefined); setAttempt(value => value + 1); }}>再試行</button>
    </p>}
    {bubbles(posts)}
  </>;
  function take(members: Post[]) {
    return members.flatMap(({ id }) => {
      const post = remaining.get(id);
      remaining.delete(id);
      return post ? [post] : [];
    });
  }
  const islands = field.clusters.map(cluster => {
    const items = take(cluster.posts);
    if (!items.length) return null;
    const label = 'topic-' + cluster.id;
    return <section key={cluster.id} className="island" aria-labelledby={label}>
      <div className="island-head">
        <h2 id={label}>{cluster.label}</h2>
        <button type="button" onClick={() => compose(cluster.primaryTag ?? undefined)}>この話題で投稿</button>
      </div>
      <div className="island-stats">
        {cluster.memberCount >= 2 && <strong>交流エリア</strong>}
        <span>参加 {cluster.memberCount}人</span><span>投稿 {cluster.postCount}件</span>
      </div>
      {cluster.keywords.length > 0 && <p className="island-terms">{cluster.keywords.join(' ・ ')}</p>}
      {bubbles(items)}
    </section>;
  });
  if (!islands.some(Boolean)) return bubbles(posts);
  const waiting = take(field.isolated);
  return <div className="community-field">
    {islands}
    {waiting.length > 0 && <section className="island waiting">
      <h2>つながり待ちの投稿</h2>
      <p className="island-terms">似た投稿が集まると新しいコミュニティが生まれます</p>
      {bubbles(waiting)}
    </section>}
    {remaining.size > 0 && <section className="island waiting">
      <h2>その他の投稿</h2>
      {bubbles([...remaining.values()])}
    </section>}
  </div>;
}
