import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import Bubble from './Bubble';
import { orbEffect } from './orbEffects';
import { advance, arrange, capacity, dragTo, type Orb } from './orbMotion';
import { topicsFor, type Topic } from './topics';
import './topics.css';
import type { Feed, FieldResponse, Post } from './feed';

type Props = {
  toolbar?: (count: number) => ReactNode;
  feed: Feed; posts: Post[]; paused: boolean; change?: Post; layout: number; filter?: string; keyword?: string; tag?: string;
  open: (post: Post) => void; compose: (topic?: string) => void;
};

export default function CommunityField({ feed, posts, paused, open, compose, change, layout, toolbar, filter = '', keyword = '', tag = '' }: Props) {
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

  if (!hasPosts) return toolbar?.(0) ?? null;
  const term = keyword.normalize('NFKC').trim().toLowerCase();
  const topics = topicsFor(posts, field?.clusters ?? []).filter(t => {
    if (filter === 'active' && t.members < 2 || filter === 'solo' && t.members > 1) return false;
    if (tag && !t.key.includes(tag.toLowerCase())) return false;
    return !term || [t.label, ...t.keywords, ...t.posts.flatMap(p => [p.title ?? '', p.body])]
      .some(text => text.normalize('NFKC').toLowerCase().includes(term));
  });
  return <>
    {toolbar?.(topics.length)}
    <div className="topic-space">
    {field === null && <p className="notice" role="status">
      関連テーマを取得できなかったためタグで分類しています。
      <button onClick={() => setAttempt(value => value + 1)}>再試行</button>
    </p>}
    {field === undefined ? <div className="skeleton" role="status" aria-label="コミュニティを読み込み中" /> :
      <TopicBoard key={JSON.stringify([filter, term, tag])} topics={topics} paused={paused} open={open} compose={compose} layout={layout} />}
    </div>
  </>;
}

function TopicBoard({ topics, paused, open, compose, layout }: Pick<Props, 'paused'|'open'|'compose'|'layout'> & { topics: Topic[] }) {
  const area = useRef<HTMLDivElement>(null);
  const [{ width, height }, resize] = useState({ width: 960, height: 540 });
  const [page, setPage] = useState(0);
  const [selected, select] = useState('');
  const topic = topics.find(t => t.key === selected);
  useLayoutEffect(() => {
    const rect = area.current!.getBoundingClientRect();
    if (rect.width && rect.height) resize({ width: rect.width, height: rect.height });
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) resize({ width, height });
    });
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, []);
  const perPage = capacity({ width, height });
  const pages = Math.max(1, Math.ceil(topics.length / perPage));
  const current = Math.min(page, pages - 1);
  const items = topics.slice(current * perPage, (current + 1) * perPage);
  return <div className="topic-board">
    <div className="topic-stage" ref={area} data-paused={paused}>
      {items.length ? <Orbs key={JSON.stringify([layout,width,height,current,items.map(t => [t.key,t.posts.length,t.members])])}
        items={items} paused={paused || !!topic} width={width} height={height} select={select} /> : <p>条件に合う話題はありません</p>}
    </div>
    {pages > 1 && <nav aria-label="話題のページ">
      <button disabled={!current} onClick={() => setPage(current - 1)}>前へ</button>
      <span aria-live="polite">{current + 1} / {pages}</span>
      <button disabled={current + 1 === pages} onClick={() => setPage(current + 1)}>次へ</button>
    </nav>}
    {topic && <dialog className="topic-panel" aria-label={topic.label} ref={node => {
      if (node && !node.open) node.showModal();
    }} onClose={() => select('')}>
      <button autoFocus onClick={event => event.currentTarget.closest('dialog')?.close()}>閉じる</button>
      <h2>{topic.label}</h2>
      {topic.keywords.length > 0 && <p>{topic.keywords.join(' ・ ')}</p>}
      <button className="topic-compose" onClick={() => compose(topic.tag)}>この話題で投稿</button>
      <ul className="post-list">{topic.posts.map(p => <li key={p.id}>
        <button className="post-row" onClick={() => { select(''); open(p); }}>
          <span className="post-row-author">{p.author.displayName}</span>
          {p.title && <strong>{p.title}</strong>}<span className="post-row-body">{p.body}</span>
          <small>♡ {p.likeCount}　返信 {p.replyCount}</small>
        </button>
      </li>)}</ul>
    </dialog>}
  </div>;
}

function Orbs({ items, width, height, select, paused }: {
  items: Topic[]; width: number; height: number; select: (key: string) => void; paused: boolean;
}) {
  // Remounted when the stage or the set of visible topics changes.
  const [initial] = useState(() => arrange({ width, height },
    items.map(t => 148 + 13 * t.posts.length + 12 * t.members)));
  const positions = useRef<Orb[]>(initial.map(o => ({ ...o })));
  const nodes = useRef<(HTMLButtonElement | null)[]>([]);
  function ripple(index: number) {
    const node = nodes.current[index];
    if (node) orbEffect(node, false);
  }
  function paint() {
    positions.current.forEach(({ x, y }, i) => {
      const node = nodes.current[i];
      if (!node) return;
      node.style.left = x + 'px';
      node.style.top = y + 'px';
    });
  }
  useLayoutEffect(() => {
    if (paused || !window.requestAnimationFrame) return;
    let last = performance.now();
    let frame: number;
    function tick(now: number) {
      const seconds = Math.max(0, Math.min(.05, (now - last) / 1000));
      last = now;
      if (!nodes.current.some(node => node?.dataset.dragging === 'true')) {
        const fixed = nodes.current.map(node => !!node?.matches(':hover, :focus-visible, :active'));
        advance(positions.current, { width, height }, seconds, fixed, ripple);
        paint();
      }
      frame = requestAnimationFrame(tick);
    }
    function syncVisibility() {
      cancelAnimationFrame(frame);
      if (!document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, [paused, width, height]);

  return items.map((t, i) => <Bubble key={t.key} topic={t} spot={initial[i]} index={i}
    register={node => { nodes.current[i] = node; }}
    open={() => select(t.key)} move={(x, y) => {
      const previous = positions.current;
      positions.current = dragTo(previous, i, x, y, { width, height });
      positions.current.forEach((point, j) => {
        if (i !== j && (previous[j].x !== point.x || previous[j].y !== point.y)) ripple(j);
      });
      paint();
    }} />);
}
