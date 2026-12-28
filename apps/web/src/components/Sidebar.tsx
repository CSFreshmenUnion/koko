import { Fragment } from 'react';
import { AppearanceButton } from '../AppearanceSettings';
import OrganizationIcon, { type OrganizationIdentity } from '../pages/OrganizationIcon';

const paths = {
  bell: 'M5 17h14l-2-4V9a5 5 0 0 0-10 0v4z M10 20q2 2 4 0',
  settings: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z',
  menu: 'M3 5h18M3 12h18M3 19h18',
  close: 'M5 5l14 14M5 19L19 5',
  chevron: 'M15 5l-7 7 7 7',
  home: 'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
  members: 'M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M15 15l6 6',
  search: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16 M21 21l-4.35-4.35',
  ranking: 'M4 20V4m0 16h17M8 16v-4h3v4m2 0V8h3v8m2 0V5h3v11',
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21a8 7 0 0 1 16 0',
  plus: 'M12 5v14M5 12h14',
  logout: 'M10 3H4v18h6 M9 12h12 M16 7l5 5-5 5',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

export default function Sidebar({ member, logout, busy, home, homeLabel = 'ホーム', compose, writing, navigate, account, viewing,
  dismiss, members, discovering, managing, ranking, rankingActive, settings, editing, pageTitle, organization, organizationList,
  globalProfile, administration, adminActive, collapsed = false, toggleSidebar }: {
  settings?: string; editing?: boolean;
  members?: string; discovering?: boolean; managing?: boolean; ranking?: string; rankingActive?: boolean;
  homeLabel?: string; pageTitle?: string; organization?: OrganizationIdentity;
  organizationList?: string; globalProfile?: string; administration?: string; adminActive?: boolean;
  collapsed?: boolean; toggleSidebar?: () => void;
  dismiss?: () => void;
  account?: string; viewing?: boolean;
  home: string; compose?: string; writing?: boolean; navigate: (path: string) => void;
  member: string; logout?: () => void; busy?: boolean;
}) {
  const links = [
    { icon: 'home', label: homeLabel, href: home, active: !writing && !viewing && !discovering && !managing && !rankingActive },
    { icon: 'members', label: 'メンバー検索', href: members, active: discovering },
    { icon: 'ranking', label: '活動量ランキング', href: ranking, active: rankingActive },
    { icon: 'account', label: 'マイページ', href: account, active: viewing && !editing },
    { icon: 'settings', label: '設定', href: settings, active: editing },
  ] as const;
  const current = !writing && !adminActive ? links.find(link => link.href && link.active) : undefined;
  const tools = <section className="sidebar-page-tools" aria-label="画面の操作">
    {pageTitle && <h1 className="sidebar-page-title">{pageTitle}</h1>}
    <div className="sidebar-tools" data-sidebar-tools />
  </section>;
  return <aside id="sidebar" aria-label="サイドバー">
    <div className="sidebar-header">
      <strong className="sidebar-brand"><span aria-hidden="true">✳</span><span className="sidebar-text">LoGeek</span></strong>
      {toggleSidebar && <button className="sidebar-toggle" aria-expanded={!collapsed} aria-controls="sidebar"
        title={collapsed ? 'サイドバーを展開' : 'サイドバーを折りたたむ'}
        aria-label={collapsed ? 'サイドバーを展開' : 'サイドバーを折りたたむ'} onClick={toggleSidebar}>
        <Icon name="chevron" />
      </button>}
      {dismiss && <button className="drawer-close" aria-label="メニューを閉じる" onClick={dismiss}>
        <Icon name="close" />
      </button>}
    </div>
    {compose && <a className="sidebar-primary" href={compose} aria-current={writing ? 'page' : undefined}
      title="投稿する" onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        dismiss?.();
        if (!writing) navigate(compose);
      }}>
      <Icon name="plus" /><span className="sidebar-text">＋ 投稿する</span>
    </a>}
    {!current && !(administration && adminActive) && tools}
    <nav aria-label="メインメニュー">
      {collapsed && <button className="sidebar-search-expand" title="検索・画面操作を表示"
        aria-label="検索・画面操作を表示" onClick={() => {
          toggleSidebar?.();
          requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-sidebar-tools] input[type="search"]')?.focus());
        }}><Icon name="search" /></button>}
      {links.map(({ icon, label, href, active }) => href && (
        <Fragment key={icon}>
        <a href={href} aria-label={label} title={label} aria-current={current?.icon === icon ? 'page' : undefined}
          onClick={event => {
            // 修飾キー付き・中クリックは新しいタブなどブラウザ標準の動作に任せる。
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            dismiss?.();
            if (!active || icon === 'account') navigate(href);
          }}>
          <Icon name={icon} /><span className="sidebar-text">{label}</span>
        </a>
        {current?.icon === icon && tools}
        </Fragment>
      ))}
      {organizationList && <a href={organizationList} aria-label="団体を切り替える" title="団体を切り替える" onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); dismiss?.(); navigate(event.currentTarget.href.replace(location.origin, ""));
      }}>
        <Icon name="home" /><span className="sidebar-text">団体を切り替える</span>
      </a>}
      {globalProfile && <a href={globalProfile} aria-label="全体プロフィール" title="全体プロフィール" onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); dismiss?.(); navigate(event.currentTarget.href.replace(location.origin, ""));
      }}>
        <Icon name="account" /><span className="sidebar-text">全体プロフィール</span>
      </a>}
      {administration && <a href={administration} aria-label="団体管理" title="団体管理"
        aria-current={adminActive ? 'page' : undefined} onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          dismiss?.();
          if (!adminActive) navigate(administration);
        }}>
        <Icon name="settings" /><span className="sidebar-text">団体管理</span>
      </a>}
      {administration && adminActive && tools}
      <AppearanceButton />
      <span className="pending-notice" aria-disabled="true" title="通知（準備中）">
        <Icon name="bell" /><span className="sidebar-text">通知（準備中）</span>
      </span>
    </nav>
    {organization && <div className="sidebar-organization" title={organization.name}>
      <OrganizationIcon organization={organization} />
      <span className="sidebar-text">{organization.name}</span>
      {organization.description && <small className="sidebar-text">{organization.description}</small>}
    </div>}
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
