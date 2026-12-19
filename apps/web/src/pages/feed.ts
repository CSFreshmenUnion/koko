export type Reaction = { likeCount: number; likedByMe: boolean };
export type Post = Reaction & {
  isDeleted?: boolean; updatedAt?: string | null;
  replyToId?: string | null; rootPostId?: string | null;
  id: string; title: string | null; body: string; tags: string[];
  author: { id?: string; displayName: string; avatarUrl?: string | null }; createdAt: string; replyCount: number;
};
export type Page = { items: Post[]; nextCursor: string | null };
export type Draft = { body: string; title?: string; tags: string[]; replyToId?: string };
export type RelatedReason = {
  commonTags: string[]; crossMatchedTags?: string[]; matchedKeywords?: string[];
  sharedTopics?: string[]; summary?: string;
};
export type RelatedPost = { post: Post; reason: RelatedReason; score?: number };
export type FieldEdge = { sourceId: string; targetId: string; score: number; reason: RelatedReason };
export type FieldCluster = {
  id: string; label: string; primaryTag: string | null; tags: string[]; keywords: string[];
  postCount: number; memberCount: number; activityCount: number; posts: Post[]; edges: FieldEdge[];
};
export type FieldResponse = { clusters: FieldCluster[]; isolated: Post[]; bridgeEdges: FieldEdge[] };
export type PostPatch = Partial<Pick<Post, 'title' | 'body' | 'tags'>>;
export function deletedPost(post: Post): Post {
  return { ...post, isDeleted: true, body: '', title: null, tags: [], likedByMe: false, likeCount: 0 };
}
export class InvalidLikeCursor extends Error {}
export type Feed = {
  field: (signal: AbortSignal) => Promise<FieldResponse>;
  likes: (cursor: string | null, signal: AbortSignal) => Promise<Page>;
  edit: (id: string, changes: PostPatch) => Promise<Post>;
  remove: (id: string) => Promise<void>;
  related: (id: string, signal: AbortSignal) => Promise<RelatedPost[]>;
  detail: (id: string, signal: AbortSignal) => Promise<Post>;
  replies: (id: string, cursor: string | null, signal: AbortSignal) => Promise<Page>;
  create: (draft: Draft) => Promise<Post>;
  list: (params: URLSearchParams, signal: AbortSignal) => Promise<Page>;
  like: (post: Post) => Promise<Reaction>;
  watchLikes?: (refresh: () => void) => () => void;
};

export function createFeed(send: (path: string, options: RequestInit) => Promise<Response>, scope?: string): Feed {
  // Only send invalidation signals. Each tab reloads through its own authenticated API.
  let listener: BroadcastChannel | undefined;
  function channel() {
    if (!scope || typeof BroadcastChannel === 'undefined') return;
    try { return new BroadcastChannel('logeek.likes.' + scope); }
    catch { return undefined; }
  }
  async function request(path: string, method = 'GET', signal?: AbortSignal, draft?: Draft | PostPatch) {
    const response = await send('/api/v1/posts' + path, {
      method, signal, ...(draft && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) }),
    });
    if (!response.ok) throw new Error('投稿を取得できませんでした');
    if (response.status === 204) return;
    return response.json();
  }
  return {
    field: signal => request('/field?limit=60', 'GET', signal),
    async likes(cursor, signal) {
      const query = cursor ? '?' + new URLSearchParams({ cursor }) : '';
      const response = await send('/api/v1/me/likes' + query, { method: 'GET', signal });
      if (cursor && response.status === 400) throw new InvalidLikeCursor();
      if (!response.ok) throw new Error('いいね一覧を取得できませんでした');
      return response.json();
    },
    edit: (id, changes) => request('/' + encodeURIComponent(id), 'PATCH', undefined, changes),
    remove: id => request('/' + encodeURIComponent(id), 'DELETE'),
    related: (id, signal) => request('/' + encodeURIComponent(id) + '/related', 'GET', signal),
    detail: (id, signal) => request('/' + encodeURIComponent(id), 'GET', signal),
    replies: (id, cursor, signal) => request('/' + encodeURIComponent(id) + '/replies' +
      (cursor ? '?' + new URLSearchParams({ cursor }) : ''), 'GET', signal),
    create: draft => request('', 'POST', undefined, draft),
    list: (params, signal) => request(params.size ? '?' + params : '', 'GET', signal),
    watchLikes(refresh) {
      const current = channel();
      listener = current;
      if (current) current.onmessage = () => refresh();
      return () => {
        current?.close();
        if (listener === current) listener = undefined;
      };
    },
    async like(post) {
      const result = await request('/' + encodeURIComponent(post.id) + '/like', post.likedByMe ? 'DELETE' : 'PUT');
      const sender = listener ?? channel();
      try { sender?.postMessage('refresh'); }
      catch { /* Tab focus also revalidates the list. */ }
      finally { if (sender !== listener) sender?.close(); }
      return result;
    },
  };
}

export function elapsed(timestamp: string) {
  const minutes = Math.floor((Date.now() - Date.parse(timestamp)) / 60000);
  if (minutes < 1) return 'たった今';
  if (minutes < 60) return minutes + '分前';
  return minutes < 1440 ? Math.floor(minutes / 60) + '時間前' : Math.floor(minutes / 1440) + '日前';
}
