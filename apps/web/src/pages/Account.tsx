import { useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import { kinds, type Accounts, type Changes, type HistoryKind, type Profile, type ProfileTag, type Visibility } from './profileApi';
import MemberPosts from './MemberPosts';
import Avatar from './Avatar';
import Likes from './Likes';
import { FollowButton } from './Follow';
import type { FollowKind } from './profileApi';
import type { Feed } from './feed';
import './account.css';
import OrganizationLink from './OrganizationLink';

type Props = {
  onDirtyChange?: (dirty: boolean) => void;
  openList?: (id: string, kind: FollowKind) => void;
  likes?: { feed: Feed; search: (tag: string) => void };
  api: Accounts; memberId: string | null; editing: boolean;
  edit: () => void; saved: (profile: Profile) => void;
};

export default function Account({ api, memberId, editing, edit, saved, likes, openList, onDirtyChange }: Props) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState<HistoryKind | 'likes'>(() => {
    const restored = history.state?.profileTab;
    if (restored === 'likes' && memberId === null && likes) return 'likes';
    return restored === 'replies' ? 'replies' : 'posts';
  });
  const own = memberId === null;
  function chooseTab(tab: HistoryKind | 'likes') {
    history.replaceState({ ...history.state, profileTab: tab }, '');
    setKind(tab);
  }
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    api.profile(memberId, signal).then(value => {
      if (signal.aborted) return;
      if (!own && (value.id !== memberId || value.visibility === 'private')) throw new Error('not-found');
      setProfile(value);
    }).catch(reason => {
      if (!signal.aborted) setError(reason.message === 'not-found'
        ? 'このプロフィールは表示できません。' : 'プロフィールを読み込めませんでした。');
    });
    return () => controller.abort();
  }, [api, memberId, attempt, own]);

  if (error) return <p role="alert">{error}<button onClick={() => setAttempt(n => n + 1)}>再試行</button></p>;
  if (!profile) return <p role="status">プロフィールを読み込み中…</p>;
  if (own && editing) return <Editor api={api} initial={profile} saved={saved} onDirtyChange={onDirtyChange} />;
  return <section className="account">
    <article>
      <header><Avatar profile={profile} /><h1>{profile.displayName}</h1>
        {own && <OrganizationLink path="/settings" className="compose" onClick={edit}>プロフィールを編集</OrganizationLink>}
        {!own && <FollowButton api={api} id={profile.id} />}
      </header>
      {own && <small>{profile.visibility === 'private' ? '非公開' : '団体内に公開'}</small>}
      {profile.bio && <p>{profile.bio}</p>}
      {openList && <div className="follow-links">
        {(['following', 'followers'] as const).map(kind =>
          <OrganizationLink key={kind} path={'/members/' + encodeURIComponent(profile.id) + '/' + kind}
            onClick={() => openList(profile.id, kind)}>{kind === 'following' ? 'フォロー中' : 'フォロワー'}</OrganizationLink>)}
      </div>}
      {Object.entries(kinds).map(([key, label]) => {
        const tags = profile.tags.filter(tag => tag.kind === key && (own || tag.visibility === 'org'));
        return tags.length > 0 && <div key={key} className="tags"><strong>{label}</strong>
          {tags.map(tag => <span key={tag.name}>{tag.name}{tag.visibility === 'private' && '（非公開）'}</span>)}
        </div>;
      })}
    </article>
    <div role="group" aria-label="投稿の種類">
      <button aria-pressed={kind === 'posts'} onClick={() => chooseTab('posts')}>元の投稿</button>
      <button aria-pressed={kind === 'replies'} onClick={() => chooseTab('replies')}>返信</button>
      {own && likes && <button aria-pressed={kind === 'likes'} onClick={() => chooseTab('likes')}>いいね</button>}
    </div>
    {kind === 'likes' ? own && likes && <Likes {...likes} />
      : <MemberPosts key={kind} api={api} id={profile.id} kind={kind} search={likes?.search} />}
  </section>;
}

function Scope({ label, value, change }: { label: string; value: Visibility; change: (v: Visibility) => void }) {
  return <select aria-label={label} value={value} onChange={e => change(e.target.value as Visibility)}>
    <option value="org">団体内</option><option value="private">非公開</option>
  </select>;
}

const length = (s: string) => Array.from(s.trim()).length;
const normalizeTagName = (name: string) => name.normalize('NFKC').trim();

function sameTags(tags: ProfileTag[], saved: ProfileTag[]) {
  return tags.length === saved.length && tags.every((tag, i) => {
    const other = saved[i];
    return tag.kind === other.kind && tag.visibility === other.visibility &&
      normalizeTagName(tag.name).toLowerCase() === normalizeTagName(other.name).toLowerCase();
  });
}

function Editor({ api, initial, saved, onDirtyChange }: Pick<Props, 'api' | 'saved' | 'onDirtyChange'> & { initial: Profile }) {
  const [base, setBase] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [status, setStatus] = useState<'idle' | 'saving' | 'error' | 'done'>('idle');
  const saving = status === 'saving';
  function change(value: Changes) {
    setDraft({ ...draft, ...value });
    setStatus('idle');
  }
  function tagChange(index: number, patch: Partial<ProfileTag>) {
    change({ tags: draft.tags.map((t, i) => i === index ? { ...t, ...patch } : t) });
  }
  const nameLength = length(draft.displayName);
  const nameError = !nameLength ? '表示名を入力してください。' :
    nameLength > 30 ? '表示名は30文字以内で入力してください。' : '';
  const bioLength = length(draft.bio);
  const bioError = bioLength > 500;
  const tagErrors = draft.tags.map(tag => {
    const n = length(tag.name.normalize('NFKC'));
    return !n ? 'タグ名を入力してください。' : n > 20 ? 'タグ名は20文字以内で入力してください。' : '';
  });
  const invalid = Boolean(nameError) || bioError || tagErrors.some(Boolean);
  const changes: Changes = {};
  if (draft.displayName.trim() !== base.displayName) changes.displayName = draft.displayName.trim();
  if (draft.bio.trim() !== base.bio) changes.bio = draft.bio.trim();
  if (draft.visibility !== base.visibility) changes.visibility = draft.visibility;
  if (!sameTags(draft.tags, base.tags)) {
    changes.tags = draft.tags.map(tag => ({ ...tag, name: normalizeTagName(tag.name) }));
  }
  const dirty = Object.keys(changes).length > 0;
  useLayoutEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const disabled = saving || invalid || !dirty;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    setStatus('saving');
    try {
      const result = await api.save(changes);
      setDraft(result);
      setBase(result);
      saved(result);
      setStatus('done');
    } catch { setStatus('error'); }
  }
  return <form className="post-form account" onSubmit={submit}>
    <h1>プロフィール編集</h1>
    <p>変更はこの団体だけに反映されます。全体プロフィールや他の団体のプロフィールは変わりません。</p>
    <Avatar profile={base} />
    <fieldset disabled={saving}>
      <label>表示名（必須・30文字まで）
        <input required value={draft.displayName} onChange={e => change({ displayName: e.target.value })}
          aria-invalid={!!nameError} aria-describedby={nameError ? 'profile-name-error' : undefined} />
      </label>
      {nameError && <small role="alert" id="profile-name-error">{nameError}</small>}
      <label>自己紹介
        <textarea rows={4} value={draft.bio} onChange={e => change({ bio: e.target.value })}
          aria-invalid={bioError} aria-describedby={bioError ? 'bio-count bio-error' : 'bio-count'} />
      </label>
      <small id="bio-count">{bioLength} / 500文字</small>
      {bioError && <small role="alert" id="bio-error">自己紹介をあと{bioLength - 500}文字減らしてください。</small>}
      <label>プロフィールの公開範囲
        <Scope label="プロフィールの公開範囲" value={draft.visibility ?? 'org'} change={visibility => change({ visibility })} />
      </label>
      <small>非公開でも投稿者名は表示されます。</small>
      <strong>タグ（各20文字・最大30件）</strong>
      {draft.tags.map((tag, i) => <div className="profile-tag" key={i}>
        <input aria-label={'タグ名 ' + (i + 1)} required value={tag.name} onChange={e => tagChange(i, { name: e.target.value })}
          aria-invalid={!!tagErrors[i]} aria-describedby={tagErrors[i] ? 'tag-error-' + i : undefined} />
        <select aria-label={'種類 ' + (i + 1)} value={tag.kind} onChange={e => tagChange(i, { kind: e.target.value as ProfileTag['kind'] })}>
          {Object.entries(kinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        <Scope label={'タグの公開範囲 ' + (i + 1)} value={tag.visibility} change={visibility => tagChange(i, { visibility })} />
        <button type="button" aria-label={'タグを削除 ' + (i + 1)}
          onClick={() => change({ tags: draft.tags.filter((_, index) => index !== i) })}>削除</button>
        {tagErrors[i] && <small role="alert" id={'tag-error-' + i}>{tagErrors[i]}</small>}
      </div>)}
      <button type="button" disabled={draft.tags.length >= 30}
        onClick={() => change({ tags: [...draft.tags, { name: '', kind: 'hobby', visibility: 'org' }] })}>＋ タグを追加</button>
    </fieldset>
    {status === 'error' && <p role="alert">保存できませんでした。入力内容と接続を確認してください。</p>}
    {status === 'done' && <p role="status">保存しました</p>}
    <button disabled={disabled}>{saving ? '保存中…' : '保存する'}</button>
  </form>;
}
