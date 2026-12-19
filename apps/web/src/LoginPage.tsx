import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Layout from './components/Layout';
import { supabase } from './supabase';
import LoginIcon from './LoginIcon';
import OrganizationApp from './OrganizationApp';
import { enabledProviders, type AuthProvider } from './authProviders';
import { usePageTitle } from './pageTitle';
import { clearDrafts } from './pages/drafts';
import { clearTabState } from './pages/tabState';

type Me = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
};

async function readMe(response: Response): Promise<Me> {
  if (response.ok) return response.json() as Promise<Me>;
  const payload = await response.json().catch(() => null);
  const message = payload?.error?.message;
  throw new Error(typeof message === 'string' ? message : 'APIに接続できませんでした。');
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
  const teamPasswordLogin = import.meta.env.DEV
    && import.meta.env.VITE_DEV_PASSWORD_LOGIN !== 'false';
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [identity, setIdentity] = useState('');
  const activeUser = useRef('');
  const activeToken = useRef<string | null>(null);
  const signingOut = useRef(false);
  const [account, setAccount] = useState<Me | null>(null);
  const [email, setEmail] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [testPassword, setTestPassword] = useState('');
  const passwordPending = useRef(false);
  const [mailSent, setMailSent] = useState(false);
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
      if (_event === 'SIGNED_OUT') {
        try { sessionStorage.removeItem('logeek.auth.returnPath'); } catch { /* Storage may be unavailable. */ }
        history.replaceState(null, '', '/login');
      }
      const next = session?.access_token ?? null;
      const id = session?.user?.id ?? '';
      if (!next || (activeUser.current && activeUser.current !== id)) {
        clearDrafts();
        clearTabState();
      }
      if (!next || activeUser.current !== id) {
        setAccount(null);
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
      const group = path.match(/^\/api\/v1\/orgs\/([^/]+)\//)?.[1];
      const valid = () => activeUser.current === identity && !options.signal?.aborted &&
        (!group || location.pathname.startsWith('/orgs/' + group + '/'));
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
    return { request };
  }, [identity]);

  const signedIn = Boolean(token);
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    setFailure('');
    api.request('/api/v1/account', { signal: controller.signal }).then(readMe).then(account => {
      if (!controller.signal.aborted) setAccount(account);
    }).catch(() => {
      if (!controller.signal.aborted && activeToken.current) setFailure('ログイン状態を確認できませんでした。');
    });
    return () => controller.abort();
  }, [api, signedIn, retry]);

  useEffect(() => {
    if (token === undefined || (token && !account)) return;
    const path = window.location.pathname;
    let destination = '/login';
    try {
      if (!token && !signingOut.current && path.startsWith('/orgs/')) sessionStorage.setItem('logeek.auth.returnPath', path);
      if (token) {
        const saved = sessionStorage.getItem('logeek.auth.returnPath');
        sessionStorage.removeItem('logeek.auth.returnPath');
        destination = path.startsWith('/orgs/') || ['/account','/account/settings','/organizations','/organizations/join','/organizations/new'].includes(path) ? path
          : saved?.startsWith('/orgs/') ? saved : '/organizations';
      }
    } catch {
      if (token) destination = path.startsWith('/orgs/') ? path : '/organizations';
    }
    if (window.location.pathname !== destination) {
      window.history.replaceState(null, '', destination);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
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

  async function signInTestAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!teamPasswordLogin || !supabase || busy || passwordPending.current || !testEmail.trim() || !testPassword) return;
    passwordPending.current = true;
    setBusy(true);
    setFailure('');
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: testEmail.trim(), password: testPassword });
      if (error) throw error;
    } catch {
      setFailure('ログインできませんでした。メールアドレスとパスワードを確認し、もう一度お試しください。');
    } finally {
      setTestPassword('');
      passwordPending.current = false;
      setBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    if (!window.confirm('ログアウトすると、すべてのタブの書きかけを破棄します。よろしいですか？')) return;
    signingOut.current = true;
    try { sessionStorage.removeItem('logeek.auth.returnPath'); } catch { /* Storage may be unavailable. */ }
    setBusy(true);
    setFailure('');
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      clearDrafts();
      clearTabState();
      activeToken.current = null;
      setToken(null);
      setAccount(null);
    } catch {
      setFailure('ログアウトできませんでした。');
    } finally {
      setBusy(false);
      signingOut.current = false;
    }
  }

  usePageTitle(token ? null : 'ログイン');

  if (token && account) return <OrganizationApp request={api.request} identity={identity} logout={signOut} authFailure={failure} busy={busy} />;

  return (
    <Layout member="ゲスト" home="/login" homeLabel="ログイン" pageTitle="ログイン" writing={false} navigate={() => {}}>
    <div className="login-shell">
      <section className="card login-card" aria-labelledby="login-title">
        <h1 id="login-title">LoGeek ログイン</h1>
        {!supabase && <p role="status">Supabaseの接続設定が必要です。</p>}
        {supabase && token === undefined && <p role="status">ログイン状態を確認しています…</p>}
        {supabase && token === null && <>
          {!localEmailAuth && providers.length > 0 && <div className="login-providers" role="group" aria-label="外部アカウントでログイン">
            {providers.map(provider => <button key={provider.id} type="button" onClick={() => signIn(provider)}
              disabled={busy} aria-busy={starting === provider}>
              <LoginIcon id={provider.id} />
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
            <button type="submit" disabled={busy || !email.trim()}><LoginIcon id="email" />ログインリンクを送る</button>
            {mailSent && <p role="status">{localEmailAuth
              ? 'ローカルのメール受信箱でログインリンクを開いてください。'
              : 'メールを確認し、このブラウザでログインリンクを開いてください。届かない場合は迷惑メールも確認してください。'}</p>}
          </form>
          {teamPasswordLogin && <details className="team-test-login">
            <summary>チームテスト用ログイン</summary>
            <p>共有されたテストアカウントでログインできます。</p>
            <form onSubmit={signInTestAccount}>
              <label htmlFor="test-login-email">テストアカウントのメールアドレス</label>
              <input id="test-login-email" type="email" autoComplete="username" value={testEmail}
                onChange={event => setTestEmail(event.target.value)} required disabled={busy} />
              <label htmlFor="test-login-password">テストアカウントのパスワード</label>
              <input id="test-login-password" type="password" autoComplete="off" value={testPassword}
                onChange={event => setTestPassword(event.target.value)} required disabled={busy} />
              <button type="submit" disabled={busy || !testEmail.trim() || !testPassword}>テストアカウントでログイン</button>
            </form>
          </details>}
        </>}
        {token && !account && !failure && <p role="status">所属を確認しています…</p>}
        {token && !account && failure && (
          <button type="button" onClick={() => setRetry((value) => value + 1)}>再試行</button>
        )}
        {token && <button type="button" disabled={busy} onClick={signOut}>ログアウト</button>}
        {failure && <p role="alert">{failure}</p>}
      </section>
    </div>
    </Layout>
  );
}
