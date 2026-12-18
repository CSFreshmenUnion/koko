import { useEffect, useRef, useState } from 'react';
import { Management } from './PostActions';
import Layout from '../components/Layout';
import Account from './Account';
import Discovery from './Discovery';
import { FollowList } from './Follow';
import { OpenProfile } from './Author';
import type { Accounts } from './profileApi';
import Timeline, { type HomeMemory } from './Timeline';
import { type Feed, type Post } from './feed';
import { DraftScope } from './drafts';
import { usePageTitle } from '../pageTitle';

import PostForm from './PostForm';
import './bubbles.css';

type Props = { feed: Feed; accounts?: Accounts; viewer?: string; member: string; logout?: () => void; busy?: boolean; failure?: string; draftScope?: string };

const pauseKey = 'logeek.bubbles.paused';
const motionQuery = '(prefers-reduced-motion: reduce)';

export function useBubbleMotion() {
  const [manualPause, setManualPause] = useState(() => {
    try { return sessionStorage.getItem(pauseKey) === 'true'; }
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
    try { sessionStorage.setItem(pauseKey, String(next)); }
    catch { /* HomePage still retains the choice during in-app navigation. */ }
  }
  return { paused: manualPause || reduced, reduced, toggle };
}

export default function HomePage({ feed, failure, accounts, viewer, draftScope, ...sidebar }: Props) {
  const motion = useBubbleMotion();
  const preview = import.meta.env.DEV && !sidebar.logout;
  const home = preview ? '/preview/home' : '/';
  const compose = preview ? '/preview/home?new' : '/posts/new';
  const url = (path: string) => preview ? home + '?account=' + path : path;
  const currentPath = () => location.pathname + location.search;
  const [path, setPath] = useState(currentPath);
  const [name, setName] = useState(sidebar.member);
  const route = preview ? new URLSearchParams(path.split('?')[1]).get('account') : path.split('?')[0];
  const memberRoute = route?.match(/^\/members\/([^/]+)(?:\/(following|followers))?$/);
  const memberId = memberRoute?.[1];
  const list = memberRoute?.[2];
  const editing = route === '/settings';
  const discovering = route === '/members';
  const viewing = Boolean(accounts && (route === '/me' || editing || memberId));
  const writing = path === compose;
  const [created, setCreated] = useState<Post | null>(null);
  const [lastChange, setLastChange] = useState<Post>();
  const [initialTag, setInitialTag] = useState('');
  const memory = useRef<HomeMemory | null>(null);
  usePageTitle(writing ? '新規投稿' : !accounts ? 'ホーム' : discovering ? 'メンバー検索' : editing ? 'プロフィール編集'
    : list === 'following' ? 'フォロー中' : list === 'followers' ? 'フォロワー'
    : memberId && memberId !== viewer ? 'メンバー' : viewing ? 'マイページ' : 'ホーム');
  function changed(post: Post) {
    setLastChange(post);
    setCreated(old => old?.id === post.id ? null : old);
  }
  useEffect(() => {
    const sync = () => { setInitialTag(''); setPath(currentPath()); };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [compose]);

  function navigate(path: string, replace = false) {
    setInitialTag('');
    if (replace) history.replaceState(null, '', path);
    else history.pushState(null, '', path);
    setPath(path);
  }

  return <Layout {...sidebar} member={name} writing={writing} home={home} compose={compose} navigate={navigate}
    members={accounts && viewer ? url('/members') : undefined} discovering={discovering}
    account={accounts && url('/me')} viewing={viewing}>
    {failure && <p role="alert">{failure}</p>}
    <DraftScope.Provider value={draftScope ?? (preview ? 'preview' : null)}>
    <Management.Provider value={{ viewer, feed, lastChange, changed }}>
    <OpenProfile.Provider value={accounts ? id => navigate(url(id === viewer ? '/me' : '/members/' + encodeURIComponent(id))) : null}>
    {accounts && viewer && discovering ? <>
      <button onClick={() => navigate(home)}>ホームに戻る</button>
      <Discovery api={accounts} viewer={viewer} />
    </> : accounts && memberId && (list === 'following' || list === 'followers') ? <>
      <button onClick={() => navigate(url(memberId === viewer ? '/me' : '/members/' + memberId))}>プロフィールに戻る</button>
      <FollowList key={path} api={accounts} id={memberId} kind={list} />
    </> : accounts && viewing ? <>
      <button onClick={() => navigate(editing ? url('/me') : home)}>{editing ? 'マイページに戻る' : 'ホームに戻る'}</button>
      {preview && <p>架空データの変更は再読み込みで消えます。</p>}
      <Account key={path} api={accounts} editing={editing} memberId={memberId && memberId !== viewer ? memberId : null}
        openList={(id, kind) => navigate(url('/members/' + encodeURIComponent(id) + '/' + kind))}
        likes={{ feed, search: tag => { navigate(home); setInitialTag(tag); } }}
        edit={() => navigate(url('/settings'))} saved={profile => setName(profile.displayName)} />
    </> : writing ? <PostForm feed={feed} preview={preview} back={() => navigate(home, true)}
      done={post => { setCreated(post); navigate(home, true); }} />
      : <>
        <Timeline motion={motion} initialTag={initialTag} feed={feed} created={created} compose={() => navigate(compose)} memory={memory} />
        {accounts && viewer && <Discovery recommended api={accounts} viewer={viewer}
          browse={() => navigate(url('/members'))} settings={() => navigate(url('/settings'))} />}
      </>}
    </OpenProfile.Provider>
    </Management.Provider>
    </DraftScope.Provider>
  </Layout>;
}

