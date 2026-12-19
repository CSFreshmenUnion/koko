import { useDrag } from '@use-gesture/react';
import { useState, useRef, type CSSProperties } from 'react';
import type { Orb } from './orbMotion';
import { orbEffect } from './orbEffects';
import type { Topic } from './topics';

function symbol(label: string) {
  if (/写真|カメラ/.test(label)) return 'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0';
  if (/python|開発|コード|AI|経路/i.test(label)) return 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16';
  if (/デザイン|アート/.test(label)) return 'M3 21l5-1L21 7l-4-4L4 16z M14 6l4 4M4 16l4 4';
  if (/本|読書/.test(label)) return 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14';
  return 'M9 3L6 21M18 3l-3 18M4 9h17M3 15h17';
}

type Props = {
  topic: Topic; spot: Orb; index: number; open: () => void;
  move: (x: number, y: number) => void;
  register: (node: HTMLButtonElement | null) => void;
};

export default function Bubble({ topic, spot, index, open, move, register }: Props) {
  const origin = useRef([0, 0]);
  const [dragging, setDragging] = useState(false);
  const bind = useDrag(({ movement: [dx, dy], active, tap, canceled }) => {
    setDragging(active && !tap && !canceled);
    if (!tap && !canceled) move(origin.current[0] + dx, origin.current[1] + dy);
  }, { filterTaps: true, tapsThreshold: 5, pointer: { keys: false, capture: false } });
  const style = {
    left: spot.x, top: spot.y, width: spot.size, height: spot.size,
    '--tint': ['#a5f3fc','#ddd6fe','#a7f3d0','#fbcfe8','#fed7aa','#bfdbfe'][index % 6],
  } as CSSProperties;
  return <button ref={register} onPointerDownCapture={e => {
    origin.current = [parseFloat(e.currentTarget.style.left), parseFloat(e.currentTarget.style.top)];
  }} {...bind()} type="button" className="topic-orb" style={style} data-dragging={dragging}
    onClick={e => { orbEffect(e.currentTarget, true); open(); }} aria-haspopup="dialog" title={topic.label}>
    <svg width="26" height="26" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={symbol(topic.label)} /></svg>
    <strong>{topic.label}</strong>
    <span>{topic.members >= 2 ? '交流エリア' : '交流エリア・参加歓迎'}</span>
    <small><span>参加 {topic.members}人</span> <span>投稿 {topic.posts.length}件</span></small>
  </button>;
}
