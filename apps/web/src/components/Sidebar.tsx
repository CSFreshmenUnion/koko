export default function Sidebar({ member, logout, busy, home, compose, writing, navigate, account, viewing }: {
  account?: string; viewing?: boolean;
  home: string; compose: string; writing: boolean; navigate: (path: string) => void;
  member: string; logout?: () => void; busy?: boolean;
}) {
  return <aside>
    <strong><span>✳</span> LoGeek</strong>
    <nav>
      <a href={home} aria-current={!writing && !viewing ? 'page' : undefined}
        onClick={event => { event.preventDefault(); if (writing || viewing) navigate(home); }}>⌂　ホーム</a>
      {account && <a className="account-link" href={account} aria-current={viewing ? 'page' : undefined}
        onClick={event => { event.preventDefault(); navigate(account); }}>◎　マイページ</a>}
      <a href={compose} aria-current={writing ? 'page' : undefined}
        onClick={event => { event.preventDefault(); if (!writing) navigate(compose); }}>＋　投稿作成</a>
    </nav>
    <div>{member}<br />
      {logout && <button disabled={busy} onClick={logout}>ログアウト</button>}
    </div>
  </aside>;
}
