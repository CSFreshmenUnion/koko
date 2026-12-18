import type { Page } from './feed';

export const kinds = { hobby: '趣味', interest: '興味', skill: '得意分野', learning: '学びたい分野' };
export type Visibility = 'org' | 'private';
export type ProfileTag = { name: string; kind: keyof typeof kinds; visibility: Visibility };
export type Profile = {
  id: string; displayName: string; avatarUrl?: string | null; bio: string; tags: ProfileTag[]; visibility?: Visibility;
};
export type Changes = Partial<Omit<Profile, 'id'>>;
export type HistoryKind = 'posts' | 'replies';
export type FollowKind = 'following' | 'followers';
export type MemberSummary = Pick<Profile, 'id' | 'displayName' | 'tags' | 'visibility'>;
export type Recommendation = { member: MemberSummary; reasons: string[] };
export type FollowPage = {
  items: MemberSummary[];
  nextCursor: string | null;
};
export class InvalidFollowCursor extends Error {}

export function createAccounts(send: (path: string, options: RequestInit) => Promise<Response>) {
  async function request<T>(path: string, options: RequestInit): Promise<T> {
    const response = await send('/api/v1/' + path, options);
    if (!response.ok) throw new Error(response.status === 404 ? 'not-found' : 'request-failed');
    return response.json();
  }
  return {
    members(q: string, tag: string, signal: AbortSignal) {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (tag.trim()) params.set('tag', tag.trim());
      return request<MemberSummary[]>('members' + (params.size ? '?' + params : ''), { signal });
    },
    recommendations: (signal: AbortSignal) =>
      request<Recommendation[]>('recommendations/members', { signal }),
    follow(id: string, method: 'GET' | 'PUT' | 'DELETE', signal?: AbortSignal) {
      return request<{ following: boolean }>('members/' + encodeURIComponent(id) + '/follow', { method, signal });
    },
    async follows(id: string, kind: FollowKind, cursor: string | null, signal: AbortSignal): Promise<FollowPage> {
      const query = cursor ? '?' + new URLSearchParams({ cursor }) : '';
      const path = '/api/v1/members/' + encodeURIComponent(id) + '/' + kind + query;
      const response = await send(path, { method: 'GET', signal });
      if (cursor && response.status === 400) throw new InvalidFollowCursor();
      if (!response.ok) throw new Error('request-failed');
      return response.json();
    },
    profile: (id: string | null, signal: AbortSignal) =>
      request<Profile>(id === null ? 'me' : 'members/' + encodeURIComponent(id), { signal }),
    save: (changes: Changes) => request<Profile>('me', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes),
    }),
    history(id: string, kind: HistoryKind, cursor: string | null, signal: AbortSignal) {
      const params = new URLSearchParams({ kind });
      if (cursor) params.set('cursor', cursor);
      return request<Page>('members/' + encodeURIComponent(id) + '/posts?' + params, { signal });
    },
  };
}
export type Accounts = ReturnType<typeof createAccounts>;
