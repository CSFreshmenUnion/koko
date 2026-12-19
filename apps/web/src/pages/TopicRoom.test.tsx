import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TopicRoom from './TopicRoom';
import { createFeed } from './feed';

afterEach(cleanup);
const move = vi.fn();
const feed = createFeed(async () => Response.json({ likeCount: 1, likedByMe: true }));
function room(likeCount = 0) {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const posts = ['1','2'].map(id => ({ id, title: null, body: id, tags: ['A'], likeCount,
    author: { id, displayName: 'A' }, likedByMe: false, createdAt: new Date().toISOString(), replyCount: 0 }));
  return <TopicRoom topic={{ key: '#a', label: '#A', posts, members: 2, keywords: [] }}
    feed={feed} move={move} at={{ index: 0 }} tint="blue" open={vi.fn()} close={vi.fn()} compose={vi.fn()} />;
}
it('accepts fresh counts after a confirmed like', async () => {
  const { rerender } = render(room());
  fireEvent.click(screen.getByRole('button', { name: /いいね 0/ }));
  expect(await screen.findByRole('button', { name: /いいね 1/ })).toBeVisible();
  rerender(room(8));
  expect(screen.getByRole('button', { name: /いいね 8/ })).toBeVisible();
});
it('ignores a second pointer and cancels an interrupted swipe', () => {
  const { container } = render(room());
  const stage = container.querySelector('.room-stage')!;
  const start = { button: 0, pointerId: 1, clientX: 150 };
  const end = { pointerId: 2, clientX: 30 };
  fireEvent.pointerDown(stage, start);
  fireEvent.pointerDown(stage, { ...start, pointerId: 2 });
  fireEvent.pointerMove(stage, end);
  fireEvent.pointerUp(stage, end);
  expect(move).not.toHaveBeenCalled();
  fireEvent.pointerMove(stage, { ...end, pointerId: 1 });
  fireEvent.pointerUp(stage, { ...end, pointerId: 1 });
  expect(move).toHaveBeenCalledTimes(1);
  fireEvent.pointerDown(stage, start);
  fireEvent.pointerCancel(stage, start);
  fireEvent.pointerMove(stage, { ...end, pointerId: 1 });
  fireEvent.pointerUp(stage, { ...end, pointerId: 1 });
  expect(move).toHaveBeenCalledTimes(1);
});
