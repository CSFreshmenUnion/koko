import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import HomePage from './pages/HomePage';
import Layout from './components/Layout';
import { AppearanceSettings } from './AppearanceSettings';
import Avatar from './pages/Avatar';
import OrganizationIcon, { OrganizationIconRequest } from './pages/OrganizationIcon';
import { SpaLink } from './pages/OrganizationLink';
import {
  CreateOrganization,
  createOrganizationAdmin,
  type OrganizationMembership,
} from './pages/OrganizationAdmin';
import { createFeed } from './pages/feed';
import { createAccounts } from './pages/profileApi';
import { createActivityRanking } from './pages/ActivityRanking';
import { usePageTitle } from './pageTitle';
import './organizations.css';

type Account = { id: string; displayName: string; avatarUrl: string | null; bio: string };
type Organization = OrganizationMembership;
type Request = (path: string, options?: RequestInit) => Promise<Response>;
const templateNote = '新しく参加する団体では、このプロフィールが初期値になります。すでに参加している団体のプロフィールには反映されません。';
const discardMessage = '未保存の変更を破棄しますか？';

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
        : path === '/account/settings'
          ? '全体プロフィール編集'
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
      const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
      function checkTab() {
        if (signal.aborted || !orgId || !location.pathname.startsWith('/orgs/' + orgId + '/')) {
          throw new DOMException('Aborted', 'AbortError');
        }
      }
      checkTab();
      const prefix = '/api/v1/orgs/' + encodeURIComponent(orgId!) + '/';
      controllers.add(controller);
      try {
        const result = await request(url.replace(/^\/api\/v1\//, prefix), { ...options, signal });
        checkTab();
        if (result.status === 404 || result.status === 403) {
          const membership = url === '/api/v1/me' ? result : await request(prefix + 'me', { signal });
          checkTab();
          if (membership.status === 404 || (membership.status === 403 &&
            (await membership.clone().json().catch(() => null))?.error?.code === 'NOT_MEMBER')) {
            checkTab();
            setMembership(undefined);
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
      feed: createFeed(send, orgId ? identity + ':' + orgId : undefined),
      accounts: createAccounts(send),
      ranking: createActivityRanking(send),
      admin: createOrganizationAdmin(send),
    };
  }, [orgId, request, identity]);
  useEffect(() => () => scoped.abort(), [scoped]);
  const [membership, setMembership] = useState<{ orgId: string; profile: Account }>();
  const member = membership && membership.orgId === orgId ? membership.profile : undefined;
  const [orgError, setOrgError] = useState('');
  useEffect(() => {
    setMembership(undefined); setOrgError('');
    if (!orgId) return;
    const controller = new AbortController();
    scoped.send('/api/v1/me', { signal: controller.signal }).then(read<Account>).then(value => {
      if (!controller.signal.aborted) setMembership({ orgId, profile: value });
    }).catch(reason => { if (!controller.signal.aborted) setOrgError(reason.message); });
    return () => controller.abort();
  }, [orgId, scoped, retry]);

  const [editorDirty, setEditorDirty] = useState(false);
  function navigate(destination: string) {
    history.pushState(null, '', destination); setPath(destination);
  }
  // リンクからの遷移は未保存の編集があれば確認し、キャンセル時は入力を保ったまま留まる。
  function follow(destination: string) {
    if (editorDirty && !confirm(discardMessage)) return;
    setEditorDirty(false); navigate(destination);
  }
  if (organization && member && path !== `/orgs/${orgId}/profile/setup`) return <OrganizationIconRequest.Provider value={request}><HomePage
    key={identity + ':' + orgId} feed={scoped.feed} accounts={scoped.accounts} admin={scoped.admin} viewer={identity}
    member={member.displayName} organization={organization} draftScope={identity + ':' + orgId} logout={logout} failure={authFailure} busy={busy}
    ranking={scoped.ranking} leave={navigate}
    organizationChanged={updated => setOrganizations(current => current?.map(item => item.id === updated.id ? { ...item, ...updated } : item))} /></OrganizationIconRequest.Provider>;

  const globalEditing = path === '/account/settings';
  const setupProfile = path === `/orgs/${orgId}/profile/setup`;
  const pageTitle = setupProfile ? '団体プロフィールの確認'
    : orgId ? !organizations ? '団体を確認中' : !organization ? 'この団体は開けません' : !member ? '所属を確認中' : '団体'
      : path === '/account/settings' ? '全体プロフィール編集'
        : path === '/account' ? '全体プロフィール'
          : path === '/organizations/new' ? '団体を作成'
            : path === '/organizations/join' ? '団体に参加' : '所属団体一覧';
  const canAdminister = Boolean(orgId && organization && (organization.isOwner || organization.role === 'admin'));
  const shellHome = orgId ? `/orgs/${orgId}/home` : '/organizations';
  const shellCompose = orgId && member && !setupProfile ? `/orgs/${orgId}/posts/new` : undefined;
  return <OrganizationIconRequest.Provider value={request}>
    <Layout member={orgId ? member?.displayName ?? '読み込み中' : account?.displayName ?? 'アカウント'} home={shellHome}
      homeLabel={orgId ? 'ホーム' : '所属団体一覧'} compose={shellCompose} writing={false} navigate={follow}
      pageTitle={pageTitle} organization={organization} organizationList={orgId ? '/organizations' : undefined}
      globalProfile={orgId ? '/account' : undefined}
      administration={canAdminister ? `/orgs/${orgId}/admin` : undefined}
      adminActive={path === `/orgs/${orgId}/admin`} members={orgId && member ? `/orgs/${orgId}/members` : undefined}
      logout={() => { if (!editorDirty || confirm(discardMessage)) logout(); }} busy={busy} account="/account" viewing={path === '/account' || globalEditing}
      settings={path.startsWith('/account') ? '/account/settings' : undefined} editing={globalEditing}>
    <div className="organization-shell">
    {authFailure && <p role="alert">{authFailure}</p>}
    {(error || orgError) && <p role="alert">{error || orgError}<button onClick={() => setRetry(n => n + 1)}>再試行</button></p>}
    {!account || !organizations ? !error && <p role="status">アカウントを読み込んでいます…</p>
      : orgId ? !organization ? <p>この団体は開けません。所属団体一覧から選び直してください。</p>
        : path === `/orgs/${orgId}/profile/setup` ? <ProfileEditor key={orgId} initial={member}
          heading="団体プロフィールの確認" cancelLabel="変更せずホームへ"
          note={organization.name + 'のプロフィールに全体プロフィールをコピーしました。ここで変更しても、全体プロフィールや他の団体には反映されません。'}
          save={changes => scoped.send('/api/v1/me', json(changes)).then(read<Account>).then(profile => setMembership({ orgId, profile }))}
          done={() => navigate(`/orgs/${orgId}/home`)} onDirtyChange={setEditorDirty} /> : <p role="status">団体を確認しています…</p>
      : path.startsWith('/account') ? path === '/account/settings' ? <><AppearanceSettings /><ProfileEditor initial={account}
          heading="全体プロフィールの編集" note={templateNote}
          save={changes => request('/api/v1/account', json(changes)).then(read<Account>).then(setAccount)} done={() => navigate('/account')} onDirtyChange={setEditorDirty} /></>
        : <section className="global-profile"><Avatar profile={account} /><h2>{account.displayName}</h2><p className="profile-bio">{account.bio || '自己紹介はまだありません。'}</p>
          <p>初回ログイン時に、認証サービスの情報から表示名とアイコンを自動設定します。取得できない場合は仮の名前や標準アイコンを使います。</p>
          <p>{templateNote}</p><SpaLink href="/account/settings" navigate={follow}>全体プロフィールを編集</SpaLink></section>
      : path === '/organizations/new' ? <CreateOrganization<Account> request={request}
          created={org => setOrganizations(old => [...(old ?? []), org])}
          open={destination => navigate(destination)}
          back={() => navigate('/organizations')} />
      : path === '/organizations/join' ? <Join request={request} joined={org => {
          setOrganizations(old => [...(old ?? []), org]); navigate(`/orgs/${org.id}/profile/setup`);
        }} />
      : <section><p>{account.displayName}さんの参加先です。別タブで別の団体も開けます。</p>
          {!organizations.length && <p>まだ所属している団体はありません。新しい団体を作成するか、招待コードで参加してください。</p>}
          <ul>{organizations.map(org => <li key={org.id} className="org-list-item"><SpaLink href={`/orgs/${org.id}/home`} navigate={follow} className="organization-identity"><OrganizationIcon organization={org} /><span>{org.name}</span></SpaLink>{org.description && <p className="organization-description">{org.description}</p>}{org.isOwner ? <span className="role-badge">作成者</span> : org.role === 'admin' ? <span className="role-badge">管理者</span> : null}</li>)}</ul>
          <div className="org-entry-actions"><SpaLink href="/organizations/new" navigate={follow}>団体を作成</SpaLink><SpaLink href="/organizations/join" navigate={follow}>招待コードで団体に参加</SpaLink></div></section>}
    </div>
    </Layout>
  </OrganizationIconRequest.Provider>;
}

const json = (value: unknown): RequestInit => ({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
type ProfileProps = {
  heading: string; note: string; cancelLabel?: string;
  save: (changes: { displayName: string; bio: string }) => Promise<void>; done: () => void;
  onDirtyChange?: (dirty: boolean) => void;
};
function ProfileEditor({ initial, ...props }: ProfileProps & { initial?: Account }) {
  if (!initial) return <p role="status">プロフィールを読み込み中…</p>;
  return <ProfileFields key={initial.id} initial={initial} {...props} />;
}
function ProfileFields({ initial, heading, note, save, done, onDirtyChange, cancelLabel = '変更せず戻る' }: ProfileProps & { initial: Account }) {
  const [name, setName] = useState(initial.displayName), [bio, setBio] = useState(initial.bio);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const dirty = name !== initial.displayName || bio !== initial.bio;
  const nameLength = Array.from(name.trim()).length;
  const bioLength = Array.from(bio.trim()).length;
  const invalid = !nameLength || nameLength > 30 || bioLength > 500;
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    const original = location.pathname + location.search;
    const back = () => {
      if (location.pathname + location.search === original) return;
      if (!confirm(discardMessage)) {
        history.pushState(null, '', original);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    };
    window.addEventListener('beforeunload', guard);
    window.addEventListener('popstate', back);
    return () => { window.removeEventListener('beforeunload', guard); window.removeEventListener('popstate', back); };
  }, [dirty]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || invalid) return;
    setBusy(true); setError('');
    try { await save({ displayName: name.trim(), bio: bio.trim() }); done(); }
    catch (reason) { setError(reason instanceof TypeError ? '接続を確認できませんでした。再試行してください。' : reason instanceof Error ? reason.message : '保存できませんでした。'); }
    finally { setBusy(false); }
  }
  return <section aria-label={heading}><p>{note}</p><Avatar profile={initial} /><form onSubmit={submit}>
    <label>表示名<input required aria-describedby="name-limit" aria-invalid={!nameLength || nameLength > 30} value={name} onChange={event => setName(event.target.value)} disabled={busy} /></label>
    <p id="name-limit">{nameLength} / 30文字{(!nameLength || nameLength > 30) && '　表示名は1〜30文字で入力してください。'}</p>
    <label>自己紹介<textarea aria-describedby="bio-limit" aria-invalid={bioLength > 500} value={bio} onChange={event => setBio(event.target.value)} disabled={busy} /></label>
    <p id="bio-limit">{bioLength} / 500文字{bioLength > 500 && '　自己紹介は500文字以内で入力してください。'}</p>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy || invalid}>{busy ? '保存中…' : '保存して進む'}</button>
    <button type="button" disabled={busy} onClick={() => { if (!dirty || confirm(discardMessage)) done(); }}>{cancelLabel}</button>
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
  return <section><p>全体プロフィールをひな形に、団体用のプロフィールを作成します。</p><form onSubmit={submit}>
    <label>招待コード<input value={code} onChange={event => setCode(event.target.value)} disabled={busy} autoComplete="off" /></label>
    {error && <p role="alert">{error}</p>}{remaining > 0 && <p>{remaining}秒後に再試行できます。</p>}
    <button disabled={busy || !code.trim() || remaining > 0}>{busy ? '参加中…' : '団体に参加'}</button>
    <a href="/organizations">所属団体一覧に戻る</a>
  </form></section>;
}
