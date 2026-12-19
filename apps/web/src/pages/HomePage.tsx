import { useEffect, useRef, useState } from 'react';
import { Management } from './PostActions';
import Layout from '../components/Layout';
import SidebarPortal from '../components/SidebarPortal';
import Account from './Account';
import Discovery from './Discovery';
import { FollowList } from './Follow';
import { OpenProfile } from './Author';
import type { Accounts, Profile } from './profileApi';
import { OrganizationRoutes } from './OrganizationLink';
import { OrganizationAdminPage, type OrganizationAdminApi } from './OrganizationAdmin';
import { type OrganizationIdentity } from './OrganizationIcon';
import ActivityRanking, { type ActivityRankingApi } from './ActivityRanking';
import Timeline, { type HomeMemory } from './Timeline';
import { type Feed, type Post } from './feed';
import { DraftScope } from './drafts';
import { AppearanceSettings } from '../AppearanceSettings';
import { readEntry, updateEntry } from './tabState';
import { usePageTitle } from '../pageTitle';

import PostForm from './PostForm';
import './bubbles.css';

type Props = {
  organization?: OrganizationIdentity & { role?: 'member' | 'admin'; isOwner?: boolean };
  organizationChanged?: (organization: OrganizationIdentity) => void;
  feed: Feed;
  accounts?: Accounts;
  admin?: OrganizationAdminApi;
  ranking?: ActivityRankingApi;
  leave?: (destination: string) => void;
  viewer?: string;
  member: string;
  logout?: () => void;
  busy?: boolean;
  failure?: string;
  draftScope?: string;
};

function confirmLeave(dirty: boolean) {
  return !dirty || window.confirm('プロフィールの未保存の変更を破棄しますか？\nキャンセルすると編集を続けられます。');
}

const pauseKey = 'logeek.bubbles.paused';
const motionQuery = '(prefers-reduced-motion: reduce)';

export function useBubbleMotion(scope?: string) {
  const storageKey = scope ? pauseKey + "." + scope : pauseKey;
  const [manualPause, setManualPause] = useState(() => {
    try { return sessionStorage.getItem(storageKey) === 'true'; }
    catch { return false; }
  });
  const [reduced, setReduced] = useState(() => window.matchMedia?.(motionQuery).matches ?? false);

  useEffect(() => {
    const media = window.matchMedia?.(motionQuery);
    if (!media) return;
    const sync = () => setReduced(media.matches);
    media.addEventListener('change', sync);
    sync();
    return () => media.removeEventListener('change', sync);
  }, []);

  function toggle() {
    const next = !manualPause;
    setManualPause(next);
    try { sessionStorage.setItem(storageKey, String(next)); }
    catch { /* HomePage still retains the choice during in-app navigation. */ }
  }
  return { paused: manualPause || reduced, reduced, toggle };
}

export default function HomePage({ feed, failure, accounts, admin, ranking, leave, viewer, draftScope, organization, organizationChanged, ...sidebar }: Props) {
  const motion = useBubbleMotion(draftScope);
  const preview = import.meta.env.DEV && !sidebar.logout;
  const base = organization ? '/orgs/' + encodeURIComponent(organization.id) : '';
  const home = preview ? '/preview/home' : base ? base + '/home' : '/';
  const compose = preview ? '/preview/home?new' : base + '/posts/new';
  const url = (path: string) => preview ? home + '?account=' + path : base + path;
  const currentPath = () => location.pathname + location.search;
  const [path, setPath] = useState(currentPath);
  const [dirty, setDirty] = useState(false);
  const index = useRef<number>(history.state?.pageIndex ?? 0);
  const [name, setName] = useState(sidebar.member);
  const route = preview ? new URLSearchParams(path.split('?')[1]).get('account') : path.split('?')[0].slice(base.length);
  const memberRoute = route?.match(/^\/members\/([^/]+)(?:\/(following|followers))?$/);
  const memberId = memberRoute?.[1];
  const list = memberRoute?.[2];
  const editing = route === '/settings';
  const managing = Boolean(organization && admin && route === '/admin');
  const rankingPage = Boolean(ranking && route === '/ranking');
  const discovering = route === '/members';
  const viewing = Boolean(accounts && (route === '/me' || editing || memberId));
  const writing = path === compose;
  const pageTitle = rankingPage ? '活動量ランキング' : writing ? '新規投稿' : managing ? '団体管理' : !accounts ? 'ホーム'
    : discovering ? 'メンバーを探す' : editing ? 'プロフィール編集'
      : list === 'following' ? 'フォロー中' : list === 'followers' ? 'フォロワー'
        : memberId && memberId !== viewer ? 'メンバー' : viewing ? 'マイページ' : 'ホーム';
  const [created, setCreated] = useState<Post | null>(null);
  const [lastChange, setLastChange] = useState<Post>();
  const [initialTag, setInitialTag] = useState('');
  const memory = useRef<HomeMemory | null>(null);
  usePageTitle(pageTitle);
  function profileSaved({ id, displayName, avatarUrl }: Profile) {
    setName(displayName);
    const refresh = (post: Post) => post.author.id === id
      ? { ...post, author: { ...post.author, displayName, avatarUrl } }
      : post;
    const cached = memory.current;
    if (cached) memory.current = { ...cached, posts: cached.posts.map(refresh) };
    setCreated(post => post && refresh(post));
    setLastChange(post => post && refresh(post));
  }
  function changed(post: Post) {
    setLastChange(post);
    setCreated(old => old?.id === post.id ? null : old);
  }
  useEffect(() => {
    if (history.state?.pageIndex == null) {
      history.replaceState({ ...history.state, pageIndex: index.current }, '');
    }
    const sync = () => {
      const next = history.state?.pageIndex;
      if (currentPath() === path) return;
      if (!confirmLeave(dirty)) {
        // popstate fires after traversal. Restore the original entry without adding a duplicate.
        if (typeof next === 'number' && next !== index.current) history.go(index.current - next);
        else history.pushState({ pageIndex: index.current }, '', path);
        return;
      }
      index.current = next ?? 0;
      setInitialTag('');
      setPath(currentPath());
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [path, dirty]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // 団体の外（団体一覧・全体プロフィール）へ出る遷移。未保存確認を通し、キャンセル時は留まる。
  function leaveTo(destination: string) {
    if (!confirmLeave(dirty)) return;
    if (leave) leave(destination);
    else location.assign(destination);
  }

  function navigate(path: string, replace = false, topic?: string) {
    if (!confirmLeave(dirty)) return;
    setInitialTag('');
    const state = { pageIndex: index.current };
    if (replace) history.replaceState(state, '', path);
    else history.pushState({ ...state, pageIndex: ++index.current }, '', path);
    if (topic) updateEntry(draftScope, { topic });
    setPath(path);
  }

  return <Layout {...sidebar} member={name} writing={writing} managing={managing} rankingActive={rankingPage} home={home} compose={compose}
    pageTitle={pageTitle} organization={organization} organizationList={organization && '/organizations'}
    globalProfile={organization && '/account'}
    administration={admin && organization && (organization.isOwner || organization.role === 'admin') ? url('/admin') : undefined}
    adminActive={managing} navigate={path => path === '/organizations' || path === '/account' ? leaveTo(path) : navigate(path)}
    logout={sidebar.logout && (() => { if (confirmLeave(dirty)) sidebar.logout?.(); })}
    members={accounts && viewer ? url('/members') : undefined} discovering={discovering}
    ranking={ranking ? url('/ranking') : undefined}
    account={accounts && url('/me')} viewing={viewing} settings={accounts && url('/settings')} editing={editing}>
    {failure && <p role="alert">{failure}</p>}
    <OrganizationRoutes.Provider value={base ? { base, viewer } : null}>
    <DraftScope.Provider value={draftScope ?? (preview ? 'preview' : null)}>
    <Management.Provider value={{ viewer, feed, lastChange, changed }}>
    <OpenProfile.Provider value={accounts ? id => navigate(url(id === viewer ? '/me' : '/members/' + encodeURIComponent(id))) : null}>
    {rankingPage && ranking ? <ActivityRanking api={ranking} viewer={viewer} />
      : managing && admin ? <OrganizationAdminPage api={admin} back={() => navigate(home)} changed={organizationChanged} onDirtyChange={setDirty} />
        : accounts && viewer && discovering ? <Discovery api={accounts} viewer={viewer} />
          : accounts && memberId && (list === 'following' || list === 'followers') ? <>
      <SidebarPortal><section className="sidebar-tool-group">
        <button onClick={() => history.state?.fromProfile ? history.back() : navigate(url(memberId === viewer ? '/me' : '/members/' + memberId))}>プロフィールに戻る</button>
      </section></SidebarPortal>
      <FollowList key={path} api={accounts} id={memberId} kind={list} />
    </> : accounts && viewing ? <>
      <SidebarPortal><section className="sidebar-tool-group">
        <button onClick={() => navigate(editing ? url('/me') : home)}>
          {editing ? 'マイページに戻る' : 'ホームに戻る'}
        </button>
      </section></SidebarPortal>
      {preview && <p>架空データの変更は再読み込みで消えます。</p>}
      {editing && <AppearanceSettings />}
      <Account key={path} api={accounts} editing={editing} memberId={memberId && memberId !== viewer ? memberId : null}
        onDirtyChange={setDirty}
        openList={(id, kind) => {
          navigate(url('/members/' + encodeURIComponent(id) + '/' + kind));
          history.replaceState({ ...history.state, fromProfile: true }, '');
        }}
        likes={{ feed, search: tag => { navigate(home); setInitialTag(tag); } }}
        edit={() => navigate(url('/settings'))} saved={profileSaved} />
    </> : writing ? <PostForm feed={feed} initialTag={readEntry(draftScope).topic} preview={preview} back={() => navigate(home, true)}
      done={post => { setCreated(post); navigate(home, true); }} />
      : <>
        <Timeline motion={motion} initialTag={initialTag} feed={feed} created={created}
          compose={topic => navigate(compose, false, topic)} memory={memory} storageScope={draftScope} />
        {accounts && viewer && <Discovery recommended api={accounts} viewer={viewer}
          browse={() => navigate(url('/members'))} settings={() => navigate(url('/settings'))} />}
      </>}
    </OpenProfile.Provider>
    </Management.Provider>
    </DraftScope.Provider>
    </OrganizationRoutes.Provider>
  </Layout>;
}

