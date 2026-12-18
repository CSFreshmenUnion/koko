import { useDrag } from '@use-gesture/react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Post } from './feed';

type Point = [number, number];

// offsetLeft/Top are the original grid position, independent of both translations.
function constrain(button: HTMLButtonElement, [x, y]: Point): Point {
  const field = button.parentElement!;
  const left = -button.offsetLeft;
  const top = -button.offsetTop;
  return [
    Math.max(left, Math.min(x, left + field.clientWidth - button.offsetWidth)),
    Math.max(top + 8, Math.min(y, top + field.clientHeight - button.offsetHeight - 8)),
  ];
}

export default function Bubble({ post, open }: { post: Post; open: (post: Post) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<Point>([0, 0]);
  const [dragging, setDragging] = useState(false);
  const handle = useRef<HTMLSpanElement>(null);
  const canDrag = useRef(false);
  const bind = useDrag(({ offset, active, tap }) => {
    if (!canDrag.current || tap) return;
    setDragging(active);
    if (button.current) setPosition(constrain(button.current, offset));
  }, {
    from: () => position,
    filterTaps: true,
    tapsThreshold: 6,
    pointer: { keys: false, capture: false },
  });

  useLayoutEffect(() => {
    const node = button.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      setPosition(old => {
        const next = constrain(node, old);
        return next[0] === old[0] && next[1] === old[1] ? old : next;
      });
    });
    observer.observe(node.parentElement!);
    return () => observer.disconnect();
  }, []);

  return <button {...bind()} ref={button} aria-haspopup="dialog"
    onPointerDownCapture={event => {
      canDrag.current = event.pointerType === 'mouse' || event.target === handle.current;
    }}
    onClick={event => {
      if (event.target !== handle.current) open(post);
    }}
    data-dragging={dragging} style={{ translate: position[0] + 'px ' + position[1] + 'px' }}>
    {post.title && <strong>{post.title}</strong>}
    <span>{post.body}</span>
    {post.tags.length > 0 && <small>{post.tags.map(t => '#' + t).join(' ')}</small>}
    <span className="bubble-handle" ref={handle} aria-hidden="true" title="ドラッグして移動">✥</span>
  </button>;
}
