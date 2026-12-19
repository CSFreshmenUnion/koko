import { expect, it } from 'vitest';
import { topicsFor } from './topics';
import type { Post, FieldCluster } from './feed';

const post = (id: string, ...tags: string[]): Post => ({
  id, tags, title: null, body: 'test', author: { id: 'a', displayName: 'A' },
  createdAt: '', likeCount: 0, likedByMe: false, replyCount: 0,
});
const cluster = (id: string, primaryTag: string, posts: Post[]): FieldCluster => ({
  id, primaryTag, posts, label: primaryTag, tags: [], keywords: [' Ａ ', 'a', ''],
  postCount: posts.length, memberCount: 1, activityCount: 0, edges: [],
});

it('selects the lowest cluster ID and sorts ties independently of response order', () => {
  const p = post('1', '＃ # ');
  const a = cluster('a', '＃ ＃Ａ', [p]);
  const b = cluster('b', 'B', [p]);
  const q = post('2', '＃Ｃ#', 'c#');
  const result = topicsFor([p, q], [a, b]);
  expect(result).toEqual(topicsFor([q, p], [b, a]));
  expect(result.map(t => t.label)).toEqual(['#A', '#C#']);
  expect(result[0].keywords).toEqual(['A']);
});

it('prefers explicit tags, merges clusters and keeps untagged posts separate', () => {
  const a = post('1', 'python', 'タグなし');
  const b = post('2', 'Python');
  const groups = [cluster('1', 'other', [a]), cluster('2', 'other', [b])];
  for (const items of [[a,b], [b,a]]) {
    const result = topicsFor([...items, post('3')], groups);
    expect(result[0]).toMatchObject({ label: '#Python', members: 1 });
    expect(result[0].posts).toHaveLength(2);
    expect(result.map(t => t.label)).toEqual(['#Python', '#タグなし', 'タグなし']);
  }
});

it('recomputes after edits and deletions and deduplicates a large topic', () => {
  const items = Array.from({ length: 5000 }, (_, i) => post(String(i), 'X'));
  expect(topicsFor([...items, ...items], [])[0].posts).toHaveLength(5000);
  expect(topicsFor([{ ...items[0], isDeleted: true }, post('1', 'Y')], []).map(t => t.label)).toEqual(['#Y']);
});

it('never substitutes a display name for a missing identifier', () => {
  const unknown = { ...post('2','A'), author: { displayName: 'A' } };
  expect(topicsFor([post('1','A'), unknown], [])[0].unknownMembers).toBe(true);
});
