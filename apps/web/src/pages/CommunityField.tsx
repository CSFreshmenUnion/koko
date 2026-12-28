import { topicPages } from './topicPages';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Bubble, { tints } from './Bubble';
import TopicRoom from './TopicRoom';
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
  const all = topicsFor(posts, field?.clusters ?? []);
  const topics = all.filter(t => {
    if (t.unknownMembers && (filter === 'active' || filter === 'solo')) return false;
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
      <TopicBoard key={JSON.stringify([filter, term, tag])} topics={topics} all={all} feed={feed}
        paused={paused} open={open} compose={compose} layout={layout} />}
    </div>
  </>;
}

type Room = { key: string; label: string; tag?: string; tint: string };
const returnKey = 'logeek.tab.room';
const popMs = 600;

function roomFromHistory(): Room | null {
  const room: unknown = history.state?.topicRoom;
  return room && typeof room === 'object' && typeof (room as Room).key === 'string' ? room as Room : null;
}

function animated() {
  return !!window.matchMedia && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function TopicBoard({ topics, all, feed, paused, open, compose, layout }: Pick<Props, 'paused'|'open'|'compose'|'layout'|'feed'> & {
  topics: Topic[]; all: Topic[];
}) {
  const area = useRef<HTMLDivElement>(null);
  const [{ width, height }, resize] = useState({ width: 960, height: 540 });
  const [page, setPage] = useState(0);
  const [room, setRoom] = useState(roomFromHistory);
  const [at, setAt] = useState<{ id?: string; index: number }>({ index: 0 });
  const [pop, setPop] = useState<(Room & { x: number; y: number; size: number }) | null>(null);
  const selected = room && topics.find(t => t.key === room.key);
  const filteredOut = room && !selected && all.some(t => t.key === room.key);
  const moved = at.id && !selected?.posts.some(p => p.id === at.id)
    ? topics.find(t => t.posts.some(p => p.id === at.id && p.tags.length === 0)) : undefined;
  const topic = room && !filteredOut && (moved ?? selected ??
    { ...room, posts: [], members: 0, keywords: [] });
  useLayoutEffect(() => {
    if (!topic) return;
    if (moved && room) {
      const next = { key: moved.key, label: moved.label, tag: moved.tag, tint: room.tint };
      history.replaceState({ ...history.state, topicRoom: next }, '');
      setRoom(next);
    }
    if (!at.id && topic.posts[0]) setAt({ id: topic.posts[0].id, index: 0 });
  }, [topic, moved, room, at.id]);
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

  function enter(next: Room) {
    // 戻る操作で閉じられるよう、同じURLのまま履歴を1つ積む。
    history.pushState({ ...history.state, topicRoom: next }, '');
    setAt({ index: 0 });
    setRoom(next);
  }
  useEffect(() => {
    const sync = () => setRoom(roomFromHistory());
    window.addEventListener('popstate', sync);
    // 「この話題で投稿」から戻ったときは同じ話題を開き直す。
    try {
      const saved = sessionStorage.getItem(returnKey);
      sessionStorage.removeItem(returnKey);
      if (saved && !roomFromHistory()) enter(JSON.parse(saved));
    } catch { /* Storage is optional. */ }
    return () => window.removeEventListener('popstate', sync);
  }, []);
  useEffect(() => {
    if (!pop) return;
    const timer = window.setTimeout(() => { setPop(null); enter(pop); }, popMs);
    return () => window.clearTimeout(timer);
  }, [pop]);

  function choose(t: Topic, node: HTMLButtonElement) {
    if (pop || topic) return;
    const next = { key: t.key, label: t.label, tag: t.tag, tint: node.style.getPropertyValue('--tint') || tints[0] };
    if (!animated()) return enter(next);
    const stage = area.current!.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    setPop({ ...next, x: rect.left - stage.left + rect.width / 2, y: rect.top - stage.top + rect.height / 2, size: rect.width });
  }
  function leave() {
    if (roomFromHistory()) history.back();
    else setRoom(null);
  }

  const perPage = capacity({ width, height });
  const snapshot = useRef<{ layout: number; capacity: number; keys: string[][] } | null>(null);
  const previous = snapshot.current;
  const keep = paused && previous?.layout === layout && previous.capacity === perPage;
  const batches = topicPages(topics, perPage, keep ? previous.keys : []);
  useLayoutEffect(() => {
    if (!keep) snapshot.current = { layout, capacity: perPage, keys: batches.map(batch => batch.map(t => t.key)) };
  });
  const pages = Math.max(1, batches.length);
  const current = Math.min(page, pages - 1);
  const items = batches[current] ?? [];
  return <div className="topic-board">
    <div className="topic-stage" ref={area} data-paused={paused} data-popping={!!pop}>
      {items.length ? <Orbs key={JSON.stringify([layout,width,height,current,items.map(t => t.key)])}
        items={items} paused={paused || Boolean(room && topic) || !!pop} width={width} height={height} select={choose} /> : <p>条件に合う話題はありません</p>}
      {pop && <>
        <div className="orb-pop" aria-hidden="true" style={{ '--x': pop.x + 'px', '--y': pop.y + 'px', '--s': pop.size + 'px',
          '--cx': width / 2 + 'px', '--cy': height / 2 + 'px', '--tint': pop.tint } as CSSProperties} />
        {Array.from({ length: 14 }, (_, i) => {
          const angle = i / 14 * Math.PI * 2;
          const reach = pop.size * (1.05 + (i % 3) * .18);
          return <span key={i} className="orb-drop" aria-hidden="true" style={{ '--cx': width / 2 + 'px', '--cy': height / 2 + 'px',
            '--d': 6 + (i % 4) * 3 + 'px', '--tint': pop.tint,
            '--dx': Math.cos(angle) * reach + 'px', '--dy': Math.sin(angle) * reach + 'px' } as CSSProperties} />;
        })}
      </>}
    </div>
    {pages > 1 && <nav aria-label="話題のページ">
      <button disabled={!current} onClick={() => setPage(current - 1)}>前へ</button>
      <span aria-live="polite">{current + 1} / {pages}</span>
      <button disabled={current + 1 === pages} onClick={() => setPage(current + 1)}>次へ</button>
    </nav>}
    {room && topic && <TopicRoom topic={topic} tint={room.tint} feed={feed} open={open} close={leave} at={at} move={setAt}
      compose={() => {
        try { sessionStorage.setItem(returnKey, JSON.stringify(room)); }
        catch { /* 戻ったときに開き直せないだけで投稿はできる。 */ }
        compose(topic.tag);
      }} />}
  </div>;
}

function Orbs({ items, width, height, select, paused }: {
  items: Topic[]; width: number; height: number; select: (topic: Topic, node: HTMLButtonElement) => void; paused: boolean;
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
    open={node => select(t, node)} move={(x, y) => {
      const previous = positions.current;
      positions.current = dragTo(previous, i, x, y, { width, height });
      positions.current.forEach((point, j) => {
        if (i !== j && (previous[j].x !== point.x || previous[j].y !== point.y)) ripple(j);
      });
      paint();
    }} />);
}
