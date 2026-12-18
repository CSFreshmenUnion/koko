import { useState } from 'react';
import HomePage from './HomePage';
import { previewField, previewRelated } from './previewField';
import { deletedPost, type Feed, type Post } from './feed';
import type { Accounts, Profile } from './profileApi';


const samples: [string,string,string,string][] = [
  ['凪','夜の地図','星空観察に使える地図を作っています。暗い場所でも読みやすい配色を試しました。','デザイン'],
  ['律','週末の散歩記録','川沿いの桜を撮りました。次は夕暮れにも歩きたいです。','写真'],
  ['杏','アイコンの相談','線の太さを変えたら、小さい画面でも見やすくなりました。','デザイン'],
  ['海','Pythonで写真整理','撮影日ごとにフォルダを作るスクリプトが完成！','Python'],
  ['澪','','フィルムカメラを借りました。おすすめの撮影スポットを教えてください。','写真'],
  ['灯','もくもく会','土曜日に図書館でデータ分析の続きをやります。一緒にどうですか？','Python'],
  ['空','文化祭ゲームの敵AI','迷路の最短経路を探索してプレイヤーを追いかけます。',''],
  ['葵','AtCoderでBFS','幅優先探索で最短経路を求めました。',''],
  ['翠','読書会のお誘い','来週のお昼に短編小説を持ち寄りませんか？','読書'],
];

function mockFeed() {
  let me: Profile = { id: 'self', displayName: 'プレビュー', bio: '週末に写真を撮っています。',
    visibility: 'org', tags: [{ name: '写真', kind: 'hobby', visibility: 'private' }] };
  const posts: Post[] = samples.map(([displayName,title,body,tag], i) => ({
    id: String(i), author: { id: 'member-' + i, displayName }, title: title || null, body, tags: tag ? [tag] : [],
    createdAt: new Date(Date.now() - (i * 21 + 3) * 60000).toISOString(),
    likeCount: 8 - i, likedByMe: false, replyCount: 0,
  }));
  const conversation: Post[] = [];
  const liked = new Set<string>();
  const following = new Set<string>();
  const find = (id: string) => [...posts, ...conversation].find(p => p.id === id)!;
  const accounts: Accounts = {
    async members(q, tag, signal) {
      const people = await Promise.all([null, ...samples.map((_, i) => 'member-' + i)]
        .map(id => accounts.profile(id, signal)));
      const norm = (s: string) => s.trim().normalize('NFKC').toLowerCase();
      return people.map(p => ({ ...p, tags: p.tags.filter(t => t.visibility === 'org') }))
        .filter(p => (!tag || p.tags.some(t => norm(t.name).includes(norm(tag)))) &&
          [p.displayName, ...p.tags.map(t => t.name)].some(s => norm(s).includes(norm(q))))
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ja'));
    },
    async recommendations(signal) {
      const people = await accounts.members('', '', signal);
      return people.filter(p => p.id !== me.id).map(member => ({
        member, reasons: member.tags.filter(t => me.tags.some(m => m.visibility === 'org' && m.name === t.name))
          .map(t => t.name + 'に興味がある'),
      })).filter(item => item.reasons.length > 0);
    },
    async follow(id, method) {
      if (id === me.id || !posts.some(p => p.author.id === id)) throw new Error('not-found');
      if (method === 'PUT') following.add(id);
      if (method === 'DELETE') following.delete(id);
      return { following: following.has(id) };
    },
    async follows(id, kind, _cursor, signal) {
      const ids = kind === 'following' && id === me.id ? [...following].reverse()
        : kind === 'followers' && following.has(id) && me.visibility === 'org' ? [me.id] : [];
      const items = await Promise.all(ids.map(async target => {
        const profile = await accounts.profile(target === me.id ? null : target, signal);
        return { id: target, displayName: profile.displayName, tags: profile.tags.filter(t => t.visibility === 'org') };
      }));
      return { items, nextCursor: null };
    },
    async profile(id) {
      if (id === null) return me;
      const post = posts.find(item => item.author.id === id);
      if (!post) throw new Error('not-found');
      return { id, displayName: post.author.displayName, bio: '',
        tags: post.tags.map(name => ({ name, kind: 'interest', visibility: 'org' })) };
    },
    async save(changes) {
      me = { ...me, ...changes };
      for (const post of [...posts, ...conversation]) {
        if (post.author.id === me.id) post.author.displayName = me.displayName;
      }
      return me;
    },
    async history(id, kind) {
      const source = kind === 'posts' ? posts : [...conversation].reverse();
      return { items: source.filter(post => !post.isDeleted && post.author.id === id), nextCursor: null };
    },
  };
  const feed: Feed = {
    async likes() {
      const items = [...liked].reverse().map(find).filter(post => !post.isDeleted);
      return { items, nextCursor: null };
    },
    async edit(id, changes) {
      const post = find(id);
      if (post.author.id !== me.id || post.isDeleted) throw new Error();
      Object.assign(post, changes, { updatedAt: new Date().toISOString() });
      return { ...post };
    },
    async remove(id) {
      const post = find(id);
      if (post.author.id !== me.id) throw new Error();
      if (post.isDeleted) return;
      Object.assign(post, deletedPost(post));
      liked.delete(id);
      if (post.replyToId) find(post.replyToId).replyCount--;
      if (post.rootPostId && post.rootPostId !== post.replyToId) find(post.rootPostId).replyCount--;
    },
    async field() { return previewField(posts); },
    async related(id) { return previewRelated(find(id), [...posts, ...conversation].filter(p => p.author.id !== me.id)); },
    async detail(id) { return { ...find(id) }; },
    async replies(id) {
      return { items: conversation.filter(p => p.rootPostId === id), nextCursor: null };
    },
    async create(draft) {
      const post = { ...draft, id: crypto.randomUUID(), title: draft.title ?? null,
        author: { id: me.id, displayName: me.displayName }, createdAt: new Date().toISOString(),
        likeCount: 0, likedByMe: false, replyCount: 0 };
      if (draft.replyToId) {
        const parent = find(draft.replyToId);
        const rootPostId = parent.rootPostId ?? parent.id;
        parent.replyCount++;
        if (parent.id !== rootPostId) find(rootPostId).replyCount++;
        const reply = { ...post, rootPostId };
        conversation.push(reply);
        return reply;
      }
      posts.unshift(post);
      return post;
    },
    async list(params) {
      const q = params.get('q')?.toLowerCase() ?? '';
      const tag = params.get('tag')?.normalize('NFKC').toLowerCase();
      return { items: posts.filter(p => !p.isDeleted && ((p.title ?? '') + ' ' + p.body).toLowerCase().includes(q)
        && (!tag || p.tags.some(t => t.toLowerCase() === tag))), nextCursor: null };
    },
    async like(post) {
      const value = { likedByMe: !post.likedByMe, likeCount: post.likeCount + (post.likedByMe ? -1 : 1) };
      if (value.likedByMe) liked.add(post.id);
      else liked.delete(post.id);
      Object.assign(find(post.id), value);
      return value;
    },
  };
  return { accounts, feed };
}

export default function HomePreview() {
  const [api] = useState(mockFeed);
  return <HomePage member="架空データ · プレビュー" viewer="self" {...api} />;
}
