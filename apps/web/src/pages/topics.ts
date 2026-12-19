import type { FieldCluster, Post } from './feed';

export type Topic = { key: string; label: string; tag?: string; posts: Post[]; members: number; keywords: string[] };

export function topicsFor(posts: Post[], clusters: FieldCluster[]): Topic[] {
  const groups = new Map<string, Topic>();
  const related = new Map(clusters.flatMap(c => c.posts.map(p => [p.id, c] as const)));
  for (const post of posts) {
    if (post.isDeleted || post.replyToId) continue;
    const cluster = related.get(post.id);
    const tags = post.tags.map(t => t.normalize('NFKC').trim().replace(/^#/, '').trim()).filter(Boolean);
    const inferred = cluster?.primaryTag ?? cluster?.tags[0];
    for (const tag of tags.length ? tags : [inferred]) {
      const label = tag ? '#' + tag : cluster?.label || 'タグなし';
      const key = label.normalize('NFKC').toLowerCase();
      const group: Topic = groups.get(key) ?? { key, label, tag, posts: [], members: 0, keywords: [] };
      if (!group.posts.some(p => p.id === post.id)) group.posts.push(post);
      group.tag ??= tag ?? cluster?.primaryTag ?? undefined;
      if (cluster) group.keywords = [...new Set([...group.keywords, ...cluster.keywords])];
      groups.set(key, group);
    }
  }
  return [...groups.values()].map(group => ({
    ...group, members: new Set(group.posts.map(p => p.author.id ?? p.author.displayName)).size,
  })).sort((a, b) => b.posts.length + b.members - a.posts.length - a.members);
}
