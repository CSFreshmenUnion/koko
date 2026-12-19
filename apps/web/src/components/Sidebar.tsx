import { AppearanceButton } from '../AppearanceSettings';

const paths = {
  bell: 'M5 17h14l-2-4V9a5 5 0 0 0-10 0v4z M10 20q2 2 4 0',
  settings: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z',
  menu: 'M3 5h18M3 12h18M3 19h18',
  close: 'M5 5l14 14M5 19L19 5',
  chevron: 'M15 5l-7 7 7 7',
  home: 'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
  members: 'M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M15 15l6 6',
  ranking: 'M4 20V4m0 16h17M8 16v-4h3v4m2 0V8h3v8m2 0V5h3v11',
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0',
  compose: 'M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7 M9 15l1-4 9-9 3 3-9 9z',
  logout: 'M10 3H4v18h6 M9 12h12 M16 7l5 5-5 5',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

export default function Sidebar({ member, logout, busy, home, compose, writing, navigate, account, viewing, dismiss, members, discovering, managing, ranking, rankingActive, settings, editing }: {
  settings?: string; editing?: boolean;
  members?: string; discovering?: boolean; managing?: boolean; ranking?: string; rankingActive?: boolean;
  dismiss?: () => void;
  account?: string; viewing?: boolean;
  home: string; compose: string; writing: boolean; navigate: (path: string) => void;
  member: string; logout?: () => void; busy?: boolean;
}) {
  const links = [
    { icon: 'home', label: 'ホーム', href: home, active: !writing && !viewing && !discovering && !managing && !rankingActive },
    { icon: 'members', label: 'メンバー検索', href: members, active: discovering },
    { icon: 'ranking', label: '活動量ランキング', href: ranking, active: rankingActive },
    { icon: 'compose', label: '投稿作成', href: compose, active: writing },
    { icon: 'account', label: 'マイページ', href: account, active: viewing && !editing },
    { icon: 'settings', label: '設定', href: settings, active: editing },
  ] as const;
  return <aside id="sidebar" aria-label="サイドバー">
    <strong className="sidebar-brand"><span aria-hidden="true">✳</span><span className="sidebar-text">LoGeek</span></strong>
    {dismiss && <button className="drawer-close" aria-label="メニューを閉じる" onClick={dismiss}>
      <Icon name="close" />
    </button>}
    <nav aria-label="メインメニュー">
      {links.map(({ icon, label, href, active }) => href && (
        <a key={icon} href={href} aria-label={label} title={label} aria-current={active ? 'page' : undefined}
          onClick={event => {
            // 修飾キー付き・中クリックは新しいタブなどブラウザ標準の動作に任せる。
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            dismiss?.();
            if (!active || icon === 'account') navigate(href);
          }}>
          <Icon name={icon} /><span className="sidebar-text">{label}</span>
        </a>
      ))}
      <AppearanceButton />
      <span className="pending-notice" aria-disabled="true" title="通知（準備中）">
        <Icon name="bell" /><span className="sidebar-text">通知（準備中）</span>
      </span>
    </nav>
    <div className="sidebar-user">
      <div className="sidebar-identity" title={member}>
        <b aria-hidden="true">{Array.from(member)[0]}</b><span className="sidebar-text">{member}</span>
      </div>
      {logout && <button disabled={busy} title="ログアウト" aria-label="ログアウト"
        onClick={() => { dismiss?.(); logout(); }}>
        <Icon name="logout" /><span className="sidebar-text">ログアウト</span>
      </button>}
    </div>
  </aside>;
}
