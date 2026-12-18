import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { supabase } from './supabase';
import { createFeed } from './pages/feed';
import HomePage from './pages/HomePage';
import { createAccounts } from './pages/profileApi';
import { enabledProviders, type AuthProvider } from './authProviders';
import { usePageTitle } from './pageTitle';
import { clearDrafts } from './pages/drafts';

type Me = {
  id: string;
  displayName: string;
  organization: { id: string; name: string } | null;
  profileCompleted: boolean;
};

async function readMe(response: Response): Promise<Me> {
  if (response.ok) return response.json() as Promise<Me>;
  const payload = await response.json().catch(() => null);
  const message = payload?.error?.message;
  throw new Error(typeof message === 'string' ? message : 'APIに接続できませんでした。');
}

// fetch() rejects with a TypeError when the network fails; show the shared message, not the browser's.
function failureMessage(error: unknown, fallback: string) {
  if (error instanceof TypeError) return '接続を確認できませんでした。再試行してください';
  return error instanceof Error ? error.message : fallback;
}

// Supabase returns a failed or cancelled sign-in as ?error=... or #error=...
function signInError() {
  const { search, hash } = window.location;
  return [search, hash.replace(/^#/, '?')].some(part => new URLSearchParams(part).has('error'))
    ? 'ログインできませんでした。もう一度お試しください。' : '';
}

export default function LoginPage() {
  const localEmailAuth = import.meta.env.DEV
    && import.meta.env.VITE_SUPABASE_LOCAL_EMAIL_AUTH === 'true';
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [identity, setIdentity] = useState('');
  const activeUser = useRef('');
  const activeToken = useRef<string | null>(null);
  const [account, setAccount] = useState<Me | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [email, setEmail] = useState('');
  const [mailSent, setMailSent] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState<AuthProvider | null>(null);
  const providers = enabledProviders();
  const googleReady = providers.some(provider => provider.id === 'google');
  const [failure, setFailure] = useState(signInError);
  const [retry, setRetry] = useState(0);

  // Going back from Google can restore this page from the cache with the button still disabled.
  useEffect(() => {
    const enable = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy(false);
      setStarting(null);
    };
    window.addEventListener('pageshow', enable);
    return () => window.removeEventListener('pageshow', enable);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.access_token ?? null;
      const id = session?.user?.id ?? '';
      if (!next || activeUser.current !== id) {
        setAccount(null);
        setInviteCode('');
        setDisplayName('');
      }
      activeUser.current = id;
      setIdentity(id);
      activeToken.current = next;
      setToken(next);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Keep requests stable across token rotations, but isolate different accounts.
  const api = useMemo(() => {
    async function request(path: string, options: RequestInit = {}) {
      const client = supabase;
      const valid = () => activeUser.current === identity && !options.signal?.aborted;
      if (!client || !valid() || !activeToken.current) throw new Error('ログインが必要です。');
      const send = (token: string) => fetch(path, {
        ...options, headers: { ...options.headers, Authorization: 'Bearer ' + token },
      });
      const original = activeToken.current;
      let response = await send(original);
      if (response.status === 401 && valid()) {
        let next: string | null = activeToken.current;
        if (next === original) {
          const result = await client.auth.refreshSession().catch(() => null);
          const session = result?.data.session;
          next = session?.user?.id === identity ? session.access_token : null;
        }
        if (!valid()) throw new Error('ログイン状態が変わりました。');
        if (next && next !== original) {
          activeToken.current = next;
          setToken(next);
          response = await send(next);
        }
        if (response.status === 401 && valid()) {
          activeToken.current = null;
          setToken(null);
          setAccount(null);
          setFailure('認証の有効期限が切れました。もう一度ログインしてください。');
          void client.auth.signOut({ scope: 'local' }).catch(() => {});
          throw new Error('もう一度ログインしてください。');
        }
      }
      if (response.status === 403 && valid() && (path.startsWith('/api/v1/posts')
        || path.startsWith('/api/v1/members') || path === '/api/v1/recommendations/members')
        && (await response.clone().json().catch(() => null))?.error?.code === 'NOT_MEMBER' && valid()) {
        setAccount(null);
        setRetry(value => value + 1);
      }
      return response;
    }
    return { request, feed: createFeed(request), accounts: createAccounts(request) };
  }, [identity]);

  const signedIn = Boolean(token);
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    setFailure('');
    api.request('/api/v1/me', { signal: controller.signal }).then(readMe).then(account => {
      if (!controller.signal.aborted) setAccount(account);
    }).catch(() => {
      if (!controller.signal.aborted && activeToken.current) setFailure('ログイン状態を確認できませんでした。');
    });
    return () => controller.abort();
  }, [api, signedIn, retry]);

  useEffect(() => {
    if (token === undefined || (token && !account)) return;
    const needsOnboarding = account && (!account.organization || !account.profileCompleted);
    const destination = !token ? '/login' : needsOnboarding ? '/onboarding'
      : /^\/(posts\/.*|me|settings|members(?:\/[^/]+(?:\/following|\/followers)?)?)$/.test(window.location.pathname) ? window.location.pathname : '/';
    if (window.location.pathname !== destination) window.history.replaceState(null, '', destination);
  }, [token, account]);

  async function signIn(provider: AuthProvider) {
    if (!supabase || busy) return;
    setBusy(true);
    setStarting(provider);
    setFailure('');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: provider.id,
        options: { redirectTo: new URL('/login', window.location.origin).href },
      });
      if (error) throw error;
    } catch {
      setFailure(provider.label + 'ログインを開始できませんでした。');
      setBusy(false);
      setStarting(null);
    }
  }

  async function sendLoginLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !email.trim()) return;
    setBusy(true);
    setFailure('');
    setMailSent(false);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: new URL('/login', window.location.origin).href },
      });
      if (error) throw error;
      setMailSent(true);
    } catch {
      setFailure('ログインリンクを送信できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    setBusy(true);
    setFailure('');
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      clearDrafts();
      activeToken.current = null;
      setToken(null);
      setAccount(null);
      setInviteCode('');
      setDisplayName('');
    } catch {
      setFailure('ログアウトできませんでした。');
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !displayName.trim()) return;
    setBusy(true);
    setFailure('');
    try {
      const response = await api.request('/api/v1/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      const updated = await readMe(response);
      if (activeUser.current !== identity || !activeToken.current) return;
      setAccount(updated);
    } catch (error) {
      setFailure(failureMessage(error, 'プロフィールを保存できませんでした。'));
    } finally {
      setBusy(false);
    }
  }

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !inviteCode.trim()) return;
    setBusy(true);
    setFailure('');
    try {
      const response = await api.request('/api/v1/organizations/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode: inviteCode.trim() }),
      });
      const updated = await readMe(response);
      if (activeUser.current !== identity || !activeToken.current) return;
      setAccount(updated);
      setInviteCode('');
    } catch (error) {
      setFailure(failureMessage(error, '団体に参加できませんでした。'));
    } finally {
      setBusy(false);
    }
  }

  usePageTitle(token && account?.organization && account.profileCompleted ? null
    : account && !account.profileCompleted ? '初期設定' : 'ログイン');

  if (token && account?.organization && account.profileCompleted) {
    return <HomePage key={identity + account.organization.id} feed={api.feed} member={account.displayName}
      accounts={api.accounts} viewer={account.id} draftScope={identity + ':' + account.organization.id}
      logout={signOut} busy={busy} failure={failure} />;
  }

  return (
    <main className="login-shell">
      <section className="card login-card" aria-labelledby="login-title">
        <h1 id="login-title">{account && !account.profileCompleted ? 'LoGeek 初期設定' : 'LoGeek ログイン'}</h1>
        {!supabase && <p role="status">Supabaseの接続設定が必要です。</p>}
        {supabase && token === undefined && <p role="status">ログイン状態を確認しています…</p>}
        {supabase && token === null && <>
          {!localEmailAuth && providers.length > 0 && <div className="login-providers" role="group" aria-label="外部アカウントでログイン">
            {providers.map(provider => <button key={provider.id} type="button" onClick={() => signIn(provider)}
              disabled={busy} aria-busy={starting === provider}>
              {starting === provider ? provider.label + 'に移動しています…' : provider.label + 'でログイン'}
            </button>)}
          </div>}
          {!localEmailAuth && !googleReady && <p className="login-note">Googleログインは準備中です。ほかの方法でログインしてください。</p>}
          {!localEmailAuth && providers.length > 0 && <p className="login-divider">またはメールで受け取る</p>}
          <form onSubmit={sendLoginLink}>
            <label htmlFor="login-email">{localEmailAuth ? 'テスト用メールアドレス' : 'メールアドレス'}</label>
            <input id="login-email" type="email" autoComplete="email" value={email} onChange={(event) => {
              setEmail(event.target.value);
              setMailSent(false);
            }} required disabled={busy} />
            <button type="submit" disabled={busy || !email.trim()}>ログインリンクを送る</button>
            {mailSent && <p role="status">{localEmailAuth
              ? 'ローカルのメール受信箱でログインリンクを開いてください。'
              : 'メールを確認し、このブラウザでログインリンクを開いてください。届かない場合は迷惑メールも確認してください。'}</p>}
          </form>
        </>}
        {token && !account && !failure && <p role="status">所属を確認しています…</p>}
        {token && !account && failure && (
          <button type="button" onClick={() => setRetry((value) => value + 1)}>再試行</button>
        )}
        {token && account && (!account.organization ? (
          <form onSubmit={join}>
            <label htmlFor="invite-code">招待コード</label>
            <input id="invite-code" value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} required />
            <button type="submit" disabled={busy || !inviteCode.trim()}>団体に参加</button>
          </form>
        ) : !account.profileCompleted ? (
          <form onSubmit={saveProfile}>
            <label htmlFor="display-name">表示名</label>
            <input id="display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} required />
            <p>1〜30文字で入力してください。</p>
            <button type="submit" disabled={busy || !displayName.trim() || Array.from(displayName.trim()).length > 30}>
              プロフィールを保存
            </button>
          </form>
        ) : (
          <p>{account.displayName}さんは{account.organization.name}に参加しています。</p>
        ))}
        {token && <button type="button" disabled={busy} onClick={signOut}>ログアウト</button>}
        {failure && <p role="alert">{failure}</p>}
        <a href="/">トップに戻る</a>
      </section>
    </main>
  );
}
