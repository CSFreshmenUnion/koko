import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from './supabase';

type Me = { displayName: string; organization: { id: string; name: string } | null };

async function readMe(response: Response): Promise<Me> {
  if (response.ok) return response.json() as Promise<Me>;
  const payload = await response.json().catch(() => null);
  const message = payload?.error?.message;
  throw new Error(typeof message === 'string' ? message : 'APIに接続できませんでした。');
}

export default function LoginPage() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [account, setAccount] = useState<Me | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setToken(session?.access_token ?? null);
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
    } catch {
      setFailure('ログアウトできませんでした。');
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
      setAccount(await readMe(response));
      setInviteCode('');
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '団体に参加できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="card login-card" aria-labelledby="login-title">
        <h1 id="login-title">LoGeek ログイン</h1>
        {!supabase && <p role="status">Supabaseの接続設定が必要です。</p>}
        {supabase && token === undefined && <p role="status">ログイン状態を確認しています…</p>}
        {supabase && token === null && (
          <button type="button" onClick={signIn} disabled={busy}>Googleでログイン</button>
        )}
        {token && !account && !failure && <p role="status">所属を確認しています…</p>}
        {token && !account && failure && (
          <button type="button" onClick={() => setRetry((value) => value + 1)}>再試行</button>
        )}
        {token && account && (account.organization ? (
          <p>{account.displayName}さんは{account.organization.name}に参加しています。</p>
        ) : (
          <form onSubmit={join}>
            <label htmlFor="invite-code">招待コード</label>
            <input id="invite-code" value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} required />
            <button type="submit" disabled={busy || !inviteCode.trim()}>団体に参加</button>
          </form>
        ))}
        {token && <button type="button" disabled={busy} onClick={signOut}>ログアウト</button>}
        {failure && <p role="alert">{failure}</p>}
        <a href="/">トップに戻る</a>
      </section>
    </main>
  );
}
