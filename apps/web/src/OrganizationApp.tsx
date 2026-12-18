import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import HomePage from './pages/HomePage';
import {
  CreateOrganization,
  createOrganizationAdmin,
  type OrganizationMembership,
} from './pages/OrganizationAdmin';
import { createFeed } from './pages/feed';
import { createAccounts } from './pages/profileApi';
import { usePageTitle } from './pageTitle';
import './organizations.css';

type Account = { id: string; displayName: string; avatarUrl: string | null; bio: string };
type Organization = OrganizationMembership;
type Request = (path: string, options?: RequestInit) => Promise<Response>;

async function read<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error?.message ?? '接続を確認できませんでした。');
  }
  return response.json();
}

export default function OrganizationApp({ request, identity, logout, authFailure, busy }: { request: Request; identity: string; logout: () => void; authFailure?: string; busy?: boolean }) {
  const [path, setPath] = useState(location.pathname);
  const [account, setAccount] = useState<Account>();
  const [organizations, setOrganizations] = useState<Organization[]>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const match = path.match(/^\/orgs\/([^/]+)(?:\/|$)/);
  const orgId = match?.[1];
  const organization = organizations?.find(org => org.id === orgId);
  usePageTitle(
    path.endsWith('/profile/setup')
      ? '団体プロフィールの確認'
      : orgId
        ? null
        : path.startsWith('/account')
          ? '全体プロフィール'
          : path === '/organizations/new'
            ? '団体を作成'
            : path === '/organizations/join'
              ? '団体に参加'
              : '所属団体一覧'
  );
  useEffect(() => {
    const sync = () => setPath(location.pathname);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    Promise.all([
      request('/api/v1/account', { signal: controller.signal }).then(read<Account>),
      request('/api/v1/account/organizations', { signal: controller.signal }).then(read<{ items: Organization[] }>),
    ]).then(([profile, groups]) => {
      if (!controller.signal.aborted) { setAccount(profile); setOrganizations(groups.items); }
    }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [request, identity, retry]);
  const scoped = useMemo(() => {
    const controllers = new Set<AbortController>();
    const send: Request = async (url, options = {}) => {
      const controller = new AbortController();
      controllers.add(controller);
      try {
        const result = await request(url.replace('/api/v1/', '/api/v1/orgs/' + encodeURIComponent(orgId ?? '') + '/'),
          { ...options, signal: options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal });
        if (controller.signal.aborted || !location.pathname.startsWith('/orgs/' + orgId + '/')) throw new DOMException('Aborted', 'AbortError');
        if (result.status === 404) {
          const membership = url === '/api/v1/me' ? result : await request('/api/v1/orgs/' + orgId + '/me', { signal: controller.signal });
          if (membership.status === 404 && !controller.signal.aborted) {
            setMember(undefined);
            setOrgError('この団体の参加状態を確認できません。所属団体一覧から選び直してください。');
            setOrganizations(current => current?.filter(org => org.id !== orgId));
          }
        }
        return result;
      } finally {
        controllers.delete(controller);
      }
    };
    return {
      abort: () => controllers.forEach(controller => controller.abort()),
      send,
      feed: createFeed(send),
      accounts: createAccounts(send),
      admin: createOrganizationAdmin(send),
    };
  }, [orgId, request]);
  useEffect(() => () => scoped.abort(), [scoped]);
  const [member, setMember] = useState<Account>();
  const [orgError, setOrgError] = useState('');
  useEffect(() => {
    setMember(undefined); setOrgError('');
    if (!orgId) return;
    const controller = new AbortController();
    scoped.send('/api/v1/me', { signal: controller.signal }).then(read<Account>).then(value => {
      if (!controller.signal.aborted) setMember(value);
    }).catch(reason => { if (!controller.signal.aborted) setOrgError(reason.message); });
    return () => controller.abort();
  }, [orgId, scoped, retry]);

  function navigate(destination: string) {
    history.pushState(null, '', destination); setPath(destination);
  }
  if (organization && member && path !== `/orgs/${orgId}/profile/setup`) return <HomePage
    key={identity + ':' + orgId} feed={scoped.feed} accounts={scoped.accounts} admin={scoped.admin} viewer={identity}
    member={member.displayName} organization={organization} draftScope={identity + ':' + orgId} logout={logout} failure={authFailure} busy={busy} />;

  return <main className="organization-shell">
    <nav aria-label="アカウントメニュー"><a href="/organizations">所属団体一覧</a><a href="/account">全体プロフィール</a>
      <button onClick={logout} disabled={busy}>ログアウト</button></nav>
    {authFailure && <p role="alert">{authFailure}</p>}
    {(error || orgError) && <p role="alert">{error || orgError}<button onClick={() => setRetry(n => n + 1)}>再試行</button></p>}
    {!account || !organizations ? <p role="status">アカウントを読み込んでいます…</p>
      : orgId ? !organization ? <><h1>この団体は開けません</h1><p>所属団体一覧から選び直してください。</p></>
        : path === `/orgs/${orgId}/profile/setup` ? <ProfileEditor key={orgId} initial={member}
          heading="団体プロフィールの確認" cancelLabel="変更せずホームへ"
          note={organization.name + 'のプロフィールに全体プロフィールをコピーしました。ここで変更しても、全体プロフィールや他の団体には反映されません。'}
          save={changes => scoped.send('/api/v1/me', json(changes)).then(read<Account>).then(setMember)}
          done={() => navigate(`/orgs/${orgId}/home`)} /> : <p role="status">団体を確認しています…</p>
      : path.startsWith('/account') ? path === '/account/settings' ? <ProfileEditor initial={account}
          heading="全体プロフィールの編集" note="新しく参加する団体のひな形です。既存の団体プロフィールは変わりません。"
          save={changes => request('/api/v1/account', json(changes)).then(read<Account>).then(setAccount)} done={() => navigate('/account')} />
        : <section><h1>全体プロフィール</h1><Avatar profile={account} /><h2>{account.displayName}</h2><p>{account.bio || '自己紹介はまだありません。'}</p>
          <p>初回ログイン時の情報をもとに作成しました。団体参加時のひな形に使われます。</p><a href="/account/settings">全体プロフィールを編集</a></section>
      : path === '/organizations/new' ? <CreateOrganization<Account> request={request}
          created={(org, profile) => { setOrganizations(old => [...(old ?? []), org]); setMember(profile); }}
          open={destination => navigate(destination)}
          back={() => navigate('/organizations')} />
      : path === '/organizations/join' ? <Join request={request} joined={(org, profile) => {
          setOrganizations(old => [...(old ?? []), org]); setMember(profile); navigate(`/orgs/${org.id}/profile/setup`);
        }} />
      : <section><h1>所属団体一覧</h1><p>{account.displayName}さんの参加先です。別タブで別の団体も開けます。</p>
          {!organizations.length && <p>まだ所属している団体はありません。新しい団体を作成するか、招待コードで参加してください。</p>}
          <ul>{organizations.map(org => <li key={org.id} className="org-list-item"><a href={`/orgs/${org.id}/home`}>{org.name}</a>{org.isOwner ? <span className="role-badge">作成者</span> : org.role === 'admin' ? <span className="role-badge">管理者</span> : null}</li>)}</ul>
          <div className="org-entry-actions"><a href="/organizations/new">団体を作成</a><a href="/organizations/join">招待コードで団体に参加</a></div></section>}
  </main>;
}

const json = (value: unknown): RequestInit => ({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
function Avatar({ profile }: { profile: Account }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [profile.avatarUrl]);
  return profile.avatarUrl && !failed ? <img className="profile-avatar" src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <span className="profile-avatar" aria-hidden="true">{Array.from(profile.displayName)[0]}</span>;
}
type ProfileProps = {
  heading: string; note: string; cancelLabel?: string;
  save: (changes: { displayName: string; bio: string }) => Promise<void>; done: () => void;
};
function ProfileEditor({ initial, ...props }: ProfileProps & { initial?: Account }) {
  if (!initial) return <p role="status">プロフィールを読み込み中…</p>;
  return <ProfileFields key={initial.id} initial={initial} {...props} />;
}
function ProfileFields({ initial, heading, note, save, done, cancelLabel = '変更せず戻る' }: ProfileProps & { initial: Account }) {
  const [name, setName] = useState(initial.displayName), [bio, setBio] = useState(initial.bio);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const dirty = name !== initial.displayName || bio !== initial.bio;
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    const original = location.pathname + location.search;
    const back = () => {
      if (location.pathname + location.search === original) return;
      if (!confirm('未保存の変更を破棄しますか？')) {
        history.pushState(null, '', original);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    };
    window.addEventListener('beforeunload', guard);
    window.addEventListener('popstate', back);
    return () => { window.removeEventListener('beforeunload', guard); window.removeEventListener('popstate', back); };
  }, [dirty]);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { await save({ displayName: name.trim(), bio: bio.trim() }); done(); }
    catch (reason) { setError(reason instanceof TypeError ? '接続を確認できませんでした。再試行してください。' : reason instanceof Error ? reason.message : '保存できませんでした。'); }
    finally { setBusy(false); }
  }
  return <section><h1>{heading}</h1><p>{note}</p><Avatar profile={initial} /><form onSubmit={submit}>
    <label>表示名<input value={name} onChange={event => setName(event.target.value)} disabled={busy} /></label>
    <p>{Array.from(name.trim()).length} / 30文字</p>
    <label>自己紹介<textarea value={bio} onChange={event => setBio(event.target.value)} disabled={busy} /></label>
    <p>{Array.from(bio.trim()).length} / 500文字</p>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy || !name.trim() || Array.from(name.trim()).length > 30 || Array.from(bio.trim()).length > 500}>{busy ? '保存中…' : '保存して進む'}</button>
    <button type="button" disabled={busy} onClick={() => { if (!dirty || confirm('未保存の変更を破棄しますか？')) done(); }}>{cancelLabel}</button>
  </form></section>;
}
function Join({ request, joined }: { request: Request; joined: (org: Organization, profile: Account) => void }) {
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const pending = useRef(false);
  const [retryAt, setRetryAt] = useState(0);
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) { setRetryAt(0); setError(''); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !code.trim() || remaining) return;
    pending.current = true;
    setBusy(true); setError('');
    try {
      const response = await request('/api/v1/account/organizations/join', { ...json({ inviteCode: code.trim() }), method: 'POST' });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        if (response.status === 429) {
          const retry = Number(response.headers.get('Retry-After'));
          const seconds = Number.isSafeInteger(retry) && retry > 0 ? retry : 60;
          setRemaining(seconds);
          setRetryAt(Date.now() + seconds * 1000);
          setError('時間をおいて再試行してください。');
        } else if (data?.error?.code === 'ALREADY_JOINED') {
          setError('この団体への参加記録があります。所属団体一覧を確認してください。');
        } else if (data?.error?.code === 'INVALID_INVITE_CODE') {
          setError('招待コードが無効です。');
        } else setError('参加できませんでした。招待コードと接続を確認して再試行してください。');
        return;
      }
      const result = await read<{ organization: Organization; profile: Account }>(response);
      setCode(''); joined(result.organization, result.profile);
    } catch { setError('参加できませんでした。接続を確認して再試行してください。'); }
    finally { pending.current = false; setBusy(false); }
  }
  return <section><h1>団体に参加</h1><p>全体プロフィールをひな形に、団体用のプロフィールを作成します。</p><form onSubmit={submit}>
    <label>招待コード<input value={code} onChange={event => setCode(event.target.value)} disabled={busy} autoComplete="off" /></label>
    {error && <p role="alert">{error}</p>}{remaining > 0 && <p>{remaining}秒後に再試行できます。</p>}
    <button disabled={busy || !code.trim() || remaining > 0}>{busy ? '参加中…' : '団体に参加'}</button>
    <a href="/organizations">所属団体一覧に戻る</a>
  </form></section>;
}
