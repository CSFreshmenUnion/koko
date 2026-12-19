import { expect, it } from 'vitest';
import { topicPages } from './topicPages';

it('keeps the previous page order and exposes all arrivals while paused', () => {
  const topics = Array.from({ length: 21 }, (_, n) => ({ key: String(n) }));
  const initial = topicPages(topics.slice(0, 5), 2, []);
  const keys = initial.map(page => page.map(t => t.key));
  const next = topicPages([...topics].reverse(), 2, keys);
  expect(next.slice(0, 3)).toEqual(initial);
  expect(next.every(page => page.length <= 2)).toBe(true);
  expect(new Set(next.flat())).toEqual(new Set(topics));
  expect(topicPages([topics[4]], 2, keys)).toEqual([[topics[4]]]);
});
