import { useState } from 'react';
import HomePage from './HomePage';
import type { Feed, Post } from './feed';


const samples: [string,string,string,string][] = [
  ['凪','夜の地図','星空観察に使える地図を作っています。暗い場所でも読みやすい配色を試しました。','デザイン'],
  ['律','週末の散歩記録','川沿いの桜を撮りました。次は夕暮れにも歩きたいです。','写真'],
  ['杏','アイコンの相談','線の太さを変えたら、小さい画面でも見やすくなりました。','デザイン'],
  ['海','Pythonで写真整理','撮影日ごとにフォルダを作るスクリプトが完成！','Python'],
  ['澪','','フィルムカメラを借りました。おすすめの撮影スポットを教えてください。','写真'],
  ['灯','もくもく会','土曜日に図書館でデータ分析の続きをやります。一緒にどうですか？','Python'],
];

function mockFeed(): Feed {
  const posts: Post[] = samples.map(([displayName,title,body,tag], i) => ({
    id: String(i), author: { displayName }, title: title || null, body, tags: [tag],
    createdAt: new Date(Date.now() - (i * 21 + 3) * 60000).toISOString(),
    likeCount: 8 - i, likedByMe: false, replyCount: i,
  }));
  return {
    async create(draft) {
      const post = { ...draft, id: crypto.randomUUID(), title: draft.title ?? null,
        author: { displayName: 'プレビュー' }, createdAt: new Date().toISOString(),
        likeCount: 0, likedByMe: false, replyCount: 0 };
      posts.unshift(post);
      return post;
    },
    async list(params) {
      const q = params.get('q')?.toLowerCase() ?? '';
      const tag = params.get('tag')?.normalize('NFKC').toLowerCase();
      return { items: posts.filter(p => ((p.title ?? '') + ' ' + p.body).toLowerCase().includes(q)
        && (!tag || p.tags.some(t => t.toLowerCase() === tag))), nextCursor: null };
    },
    async like(post) {
      const value = { likedByMe: !post.likedByMe, likeCount: post.likeCount + (post.likedByMe ? -1 : 1) };
      Object.assign(posts.find(p => p.id === post.id)!, value);
      return value;
    },
  };
}

export default function HomePreview() {
  const [feed] = useState(mockFeed);
  return <HomePage member="架空データ · プレビュー" feed={feed} />;
}
