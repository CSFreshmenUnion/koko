import type { FieldCluster, Post } from './feed';

export type Topic = { key: string; label: string; tag?: string; posts: Post[]; members: number; unknownMembers?: boolean; keywords: string[] };

const cleanTag = (value: string) => value.normalize('NFKC').trim().replace(/^(?:#\s*)+/, '');
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function topicsFor(posts: Post[], clusters: FieldCluster[]): Topic[] {
  const groups = new Map<string, Topic>();
  const related = new Map<string, FieldCluster>();
  for (const cluster of clusters) {
    for (const post of cluster.posts) {
      const previous = related.get(post.id);
      if (!previous || cluster.id < previous.id) related.set(post.id, cluster);
    }
  }
  const seen = new Set<string>();
  const words = new Map<string, Map<string, string>>();
  const sources = new Map<string, Set<string>>();
  for (const post of posts) {
    if (post.isDeleted || post.replyToId || seen.has(post.id)) continue;
    seen.add(post.id);
    const cluster = related.get(post.id);
    const tags = post.tags.map(cleanTag).filter(Boolean);
    const inferred = cleanTag(cluster?.primaryTag ?? '') || cluster?.tags.map(cleanTag).find(Boolean);
    const assigned = new Set<string>();
    for (const tag of tags.length ? tags : [inferred]) {
      const label = tag ? '#' + tag : cluster?.label.normalize('NFKC').trim() || 'タグなし';
      const key = label.toLowerCase();
      let group = groups.get(key);
      if (!group) {
        group = { key, label, tag, posts: [], members: 0, keywords: [] };
        groups.set(key, group);
        words.set(key, new Map());
        sources.set(key, new Set());
      }
      if (label < group.label) {
        group.label = label;
        group.tag = tag;
      }
      if (assigned.has(key)) continue;
      assigned.add(key);
      group.posts.push(post);
      if (!cluster || sources.get(key)!.has(cluster.id)) continue;
      sources.get(key)!.add(cluster.id);
      const keywords = words.get(key)!;
      for (const raw of cluster.keywords) {
        const word = raw.normalize('NFKC').trim();
        const normalized = word.toLowerCase();
        if (word && word <= (keywords.get(normalized) ?? word)) keywords.set(normalized, word);
      }
    }
  }
  return [...groups.values()].map(group => ({
    ...group, keywords: [...words.get(group.key)!.values()].sort(),
    unknownMembers: group.posts.some(p => !p.author.id),
    members: new Set(group.posts.map(p => p.author.id).filter(Boolean)).size,
  })).sort((a, b) => b.posts.length + b.members - a.posts.length - a.members || compare(a.key, b.key));
}
