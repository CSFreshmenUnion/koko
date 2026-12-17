export default function Sidebar({ member, logout, busy, home, compose, writing, navigate }: {
  home: string; compose: string; writing: boolean; navigate: (path: string) => void;
  member: string; logout?: () => void; busy?: boolean;
}) {
  return <aside>
    <strong><span>✳</span> LoGeek</strong>
    <nav>
      <a href={home} aria-current={!writing ? 'page' : undefined}
        onClick={event => { event.preventDefault(); if (writing) navigate(home); }}>⌂　ホーム</a>
      <a href={compose} aria-current={writing ? 'page' : undefined}
        onClick={event => { event.preventDefault(); if (!writing) navigate(compose); }}>＋　投稿作成</a>
    </nav>
    <div>{member}<br />
      {logout && <button disabled={busy} onClick={logout}>ログアウト</button>}
    </div>
  </aside>;
}
