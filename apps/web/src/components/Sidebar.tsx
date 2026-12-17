export default function Sidebar({ member, logout, busy }: {
  member: string; logout?: () => void; busy?: boolean;
}) {
  return <aside>
    <strong><span>✳</span> LoGeek</strong>
    <nav>
      <a href={logout ? '/' : '/preview/home'} aria-current="page">⌂　ホーム</a>
      <a href="/posts/new">＋　投稿作成</a>
    </nav>
    <div>{member}<br />
      {logout && <button disabled={busy} onClick={logout}>ログアウト</button>}
    </div>
  </aside>;
}
