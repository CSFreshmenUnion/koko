import type { FieldCluster, FieldResponse, Post, RelatedPost } from './feed';

// Small, deterministic examples for the offline preview. Production scores come from the API.
const normalize = (s: string) => s.normalize('NFKC').toLowerCase();
const text = (p: Post) => normalize((p.title ?? '') + ' ' + p.body);
const topics = [
  ['競プロ・アルゴリズム', /atcoder|幅優先|探索|最短経路/],
  ['写真・カメラ', /フィルム|撮影|カメラ|桜/],
  ['デザイン', /配色|アイコン/],
] as const;

export function previewRelated(source: Post, posts: Post[]) {
  const results: (RelatedPost & { score: number })[] = [];
  for (const post of posts) {
    if (post.id === source.id || post.isDeleted || source.isDeleted) continue;
    const commonTags = source.tags.filter(t => post.tags.some(u => normalize(t) === normalize(u)));
    const crossMatchedTags = [...new Set([
      ...source.tags.filter(t => text(post).includes(normalize(t))),
      ...post.tags.filter(t => text(source).includes(normalize(t))),
    ])];
    const matchedKeywords = ['最短経路', 'データ分析', '撮影', '地図'].filter(k => text(source).includes(k) && text(post).includes(k));
    const sharedTopics = topics.filter(([, re]) => re.test(text(source)) && re.test(text(post))).map(([name]) => name);
    const [score, summary] = commonTags.length ? [85, '共通のタグ：' + commonTags.join('、')]
      : matchedKeywords.length ? [72, '共通のキーワード：' + matchedKeywords.join('、')]
      : crossMatchedTags.length ? [55, '本文に話題あり：' + crossMatchedTags.join('、')]
      : sharedTopics.length ? [40, '近いテーマ：' + sharedTopics.join('、')] : [0, ''];
    if (score) results.push({ post, score, reason: { commonTags, crossMatchedTags, matchedKeywords, sharedTopics, summary } });
  }
  return results.sort((a, b) => b.score - a.score);
}

export function previewField(posts: Post[]): FieldResponse {
  const available = new Set(posts.filter(p => !p.isDeleted && !p.rootPostId));
  const clusters: FieldCluster[] = [];
  const isolated: Post[] = [];
  for (const seed of available) {
    available.delete(seed);
    const matches = previewRelated(seed, [...available]);
    const primaryTag = matches[0]?.reason.commonTags[0] ?? null;
    const group = matches.filter(m => primaryTag ? m.reason.commonTags.includes(primaryTag) : true);
    if (!group.length) { isolated.push(seed); continue; }
    const items = [seed, ...group.map(m => m.post)];
    items.forEach(p => available.delete(p));
    const keywords = [...new Set(group.flatMap(({ reason }) =>
      [...reason.matchedKeywords ?? [], ...reason.sharedTopics ?? [], ...reason.crossMatchedTags ?? []]))];
    const tags = [...new Set(items.flatMap(p => p.tags))];
    clusters.push({
      id: seed.id, label: primaryTag ? '#' + primaryTag : keywords[0] ?? '共通の話題',
      primaryTag, tags, keywords, posts: items, postCount: items.length,
      memberCount: new Set(items.map(p => p.author.id)).size,
      activityCount: items.reduce((n, p) => n + p.likeCount + p.replyCount, 0),
      edges: group.map(({ post, score, reason }) => ({ sourceId: seed.id, targetId: post.id, score, reason })),
    });
  }
  return { clusters, isolated, bridgeEdges: [] };
}
