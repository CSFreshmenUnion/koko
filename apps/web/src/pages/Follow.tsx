import { useContext, useEffect, useState } from 'react';
import { OpenProfile } from './Author';
import OrganizationLink from './OrganizationLink';
import { InvalidFollowCursor, type Accounts, type FollowKind, type FollowPage } from './profileApi';

type Props = { api: Accounts; id: string };

export function FollowButton({ api, id }: Props) {
  const [following, setFollowing] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError(false);
    setFollowing(null);
    api.follow(id, 'GET', signal).then(state => {
      if (!signal.aborted) setFollowing(state.following);
    }).catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, [api, id, attempt]);

  async function toggle() {
    if (saving || following === null) return;
    setSaving(true);
    setError(false);
    try {
      const state = await api.follow(id, following ? 'DELETE' : 'PUT');
      setFollowing(state.following);
    } catch (reason) {
      if (reason instanceof Error && reason.message === 'not-found') setAttempt(n => n + 1);
      else setError(true);
    }
    finally { setSaving(false); }
  }

  if (following === null) return error ? <div role="alert">フォロー状態を取得できませんでした。
    <button onClick={() => setAttempt(n => n + 1)}>再試行</button></div>
    : <small role="status">フォロー状態を確認中…</small>;
  return <div>
    <button className={following ? undefined : 'compose'} disabled={saving} onClick={toggle}>
      {saving ? '更新中…' : following ? 'フォローを解除' : 'フォローする'}
    </button>
    {error && <p role="alert">更新できませんでした。もう一度お試しください。</p>}
  </div>;
}

export function FollowList({ api, id, kind }: Props & { kind: FollowKind }) {
  const open = useContext(OpenProfile);
  const [page, setPage] = useState<{ cursor: string | null }>({ cursor: null });
  const [result, setResult] = useState<FollowPage>({ items: [], nextCursor: null });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    api.follows(id, kind, page.cursor, signal).then(data => {
      if (signal.aborted) return;
      setResult(old => {
        const items = page.cursor ? [...old.items, ...data.items] : data.items;
        return { items: [...new Map(items.map(item => [item.id, item])).values()], nextCursor: data.nextCursor };
      });
      setStatus('ready');
    }).catch(error => {
      if (signal.aborted) return;
      if (page.cursor && error instanceof InvalidFollowCursor) {
        setResult({ items: [], nextCursor: null });
        setPage({ cursor: null });
      } else setStatus('error');
    });
    return () => controller.abort();
  }, [api, id, kind, page]);

  return <section className="follow-list">
    <h1>{kind === 'following' ? 'フォロー中' : 'フォロワー'}</h1>
    <p>この団体で閲覧できるメンバーのみを表示しています。</p>
    {result.items.map(member => <OrganizationLink memberId={member.id} className="member-row" key={member.id} onClick={() => open?.(member.id)}>
      <b aria-hidden="true">{Array.from(member.displayName)[0]}</b>
      <span><strong>{member.displayName}</strong>
        <small>{member.tags.filter(t => t.visibility === 'org').map(t => '#' + t.name).join('　')}</small>
      </span>
      <span aria-hidden="true">›</span>
    </OrganizationLink>)}
    {status === 'loading' && <p role="status">一覧を読み込み中…</p>}
    {status === 'error' && <p role="alert">一覧を読み込めませんでした。
      <button onClick={() => setPage({ ...page })}>再試行</button></p>}
    {status === 'ready' && !result.items.length && <p>
      {kind === 'following' ? 'まだフォローしている人はいません' : 'まだフォロワーはいません'}
    </p>}
    {status === 'ready' && result.nextCursor &&
      <button onClick={() => setPage({ cursor: result.nextCursor })}>もっと見る</button>}
  </section>;
}
