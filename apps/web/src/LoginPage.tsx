import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from './supabase';
import HomePage from './pages/HomePage';

type Me = {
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

export default function LoginPage() {
  const localEmailAuth = import.meta.env.DEV
    && import.meta.env.VITE_SUPABASE_LOCAL_EMAIL_AUTH === 'true';
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const activeToken = useRef<string | null>(null);
  const [account, setAccount] = useState<Me | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [email, setEmail] = useState('');
  const [mailSent, setMailSent] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.access_token ?? null;
      if (activeToken.current !== next) setAccount(null);
      activeToken.current = next;
      setToken(next);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setAccount(null);
    if (!token) return;
    const controller = new AbortController();
    setFailure('');
    fetch('/api/v1/me', {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).then(readMe).then((account) => {
      if (!controller.signal.aborted) setAccount(account);
    }).catch(() => {
      if (!controller.signal.aborted) setFailure('ログイン状態を確認できませんでした。');
    });
    return () => controller.abort();
  }, [token, retry]);

  useEffect(() => {
    if (token === undefined || (token && !account)) return;
    const needsOnboarding = account && (!account.organization || !account.profileCompleted);
    const destination = !token ? '/login' : needsOnboarding ? '/onboarding'
      : window.location.pathname.startsWith('/posts/') ? window.location.pathname : '/';
    if (window.location.pathname !== destination) window.history.replaceState(null, '', destination);
  }, [token, account]);

  async function signIn() {
    if (!supabase) return;
    setBusy(true);
    setFailure('');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: new URL('/login', window.location.origin).href },
      });
      if (error) throw error;
    } catch {
      setFailure('Googleログインを開始できませんでした。');
      setBusy(false);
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
      const response = await fetch('/api/v1/me', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      const updated = await readMe(response);
      if (activeToken.current !== token) return;
      setAccount(updated);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'プロフィールを保存できませんでした。');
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
      const response = await fetch('/api/v1/organizations/join', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode: inviteCode.trim() }),
      });
      const updated = await readMe(response);
      if (activeToken.current !== token) return;
      setAccount(updated);
      setInviteCode('');
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '団体に参加できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  if (token && account?.organization && account.profileCompleted) {
    return <HomePage key={token} token={token} member={account.displayName}
      logout={signOut} busy={busy} failure={failure} />;
  }

  return (
    <main className="login-shell">
      <section className="card login-card" aria-labelledby="login-title">
        <h1 id="login-title">{account && !account.profileCompleted ? 'LoGeek 初期設定' : 'LoGeek ログイン'}</h1>
        {!supabase && <p role="status">Supabaseの接続設定が必要です。</p>}
        {supabase && token === undefined && <p role="status">ログイン状態を確認しています…</p>}
        {supabase && token === null && (localEmailAuth ? (
          <form onSubmit={sendLoginLink}>
            <label htmlFor="login-email">テスト用メールアドレス</label>
            <input id="login-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            <button type="submit" disabled={busy}>ログインリンクを送る</button>
            {mailSent && <p role="status">ローカルのメール受信箱でログインリンクを開いてください。</p>}
          </form>
        ) : (
          <button type="button" onClick={signIn} disabled={busy}>Googleでログイン</button>
        ))}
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
