export type Reaction = { likeCount: number; likedByMe: boolean };
export type Post = Reaction & {
  id: string; title: string | null; body: string; tags: string[];
  author: { displayName: string }; createdAt: string; replyCount: number;
};
export type Page = { items: Post[]; nextCursor: string | null };
export type Draft = { body: string; title?: string; tags: string[] };
export type Feed = {
  create: (draft: Draft) => Promise<Post>;
  list: (params: URLSearchParams, signal: AbortSignal) => Promise<Page>;
  like: (post: Post) => Promise<Reaction>;
};

export function createFeed(send: (path: string, options: RequestInit) => Promise<Response>): Feed {
  async function request(path: string, method = 'GET', signal?: AbortSignal, draft?: Draft) {
    const response = await send('/api/v1/posts' + path, {
      method, signal, ...(draft && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) }),
    });
    if (!response.ok) throw new Error('投稿を取得できませんでした');
    return response.json();
  }
  return {
    create: draft => request('', 'POST', undefined, draft),
    list: (params, signal) => request(params.size ? '?' + params : '', 'GET', signal),
    like: post => request('/' + encodeURIComponent(post.id) + '/like', post.likedByMe ? 'DELETE' : 'PUT'),
  };
}

export function elapsed(timestamp: string) {
  const minutes = Math.floor((Date.now() - Date.parse(timestamp)) / 60000);
  if (minutes < 1) return 'たった今';
  if (minutes < 60) return minutes + '分前';
  return minutes < 1440 ? Math.floor(minutes / 60) + '時間前' : Math.floor(minutes / 1440) + '日前';
}
