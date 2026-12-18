import { useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import { kinds, type Accounts, type Changes, type HistoryKind, type Profile, type ProfileTag, type Visibility } from './profileApi';
import MemberPosts from './MemberPosts';
import Likes from './Likes';
import { FollowButton } from './Follow';
import type { FollowKind } from './profileApi';
import type { Feed } from './feed';
import './account.css';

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
  const [kind, setKind] = useState<HistoryKind | 'likes'>('posts');
  const own = memberId === null;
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
      <header><h1>{profile.displayName}</h1>
        {own && <button className="compose" onClick={edit}>プロフィールを編集</button>}
        {!own && <FollowButton api={api} id={profile.id} />}
      </header>
      {own && <small>{profile.visibility === 'private' ? '非公開' : '団体内に公開'}</small>}
      {profile.bio && <p>{profile.bio}</p>}
      {openList && <div className="follow-links">
        <button onClick={() => openList(profile.id, 'following')}>フォロー中</button>
        <button onClick={() => openList(profile.id, 'followers')}>フォロワー</button>
      </div>}
      {Object.entries(kinds).map(([key, label]) => {
        const tags = profile.tags.filter(tag => tag.kind === key && (own || tag.visibility === 'org'));
        return tags.length > 0 && <div key={key} className="tags"><strong>{label}</strong>
          {tags.map(tag => <span key={tag.name}>{tag.name}{tag.visibility === 'private' && '（非公開）'}</span>)}
        </div>;
      })}
    </article>
    <div role="group" aria-label="投稿の種類">
      <button aria-pressed={kind === 'posts'} onClick={() => setKind('posts')}>元の投稿</button>
      <button aria-pressed={kind === 'replies'} onClick={() => setKind('replies')}>返信</button>
      {own && likes && <button aria-pressed={kind === 'likes'} onClick={() => setKind('likes')}>いいね</button>}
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
  const invalid = !length(draft.displayName) || length(draft.displayName) > 30 || length(draft.bio) > 500 ||
    draft.tags.some(tag => {
      const n = length(tag.name.normalize('NFKC'));
      return !n || n > 20;
    });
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
    <fieldset disabled={saving}>
      <label>表示名（必須・30文字まで）
        <input required value={draft.displayName} onChange={e => change({ displayName: e.target.value })} />
      </label>
      <label>自己紹介（500文字まで）
        <textarea rows={4} value={draft.bio} onChange={e => change({ bio: e.target.value })} />
      </label>
      <label>プロフィールの公開範囲
        <Scope label="プロフィールの公開範囲" value={draft.visibility ?? 'org'} change={visibility => change({ visibility })} />
      </label>
      <small>非公開でも投稿者名は表示されます。</small>
      <strong>タグ（各20文字・最大30件）</strong>
      {draft.tags.map((tag, i) => <div className="profile-tag" key={i}>
        <input aria-label={'タグ名 ' + (i + 1)} required value={tag.name} onChange={e => tagChange(i, { name: e.target.value })} />
        <select aria-label={'種類 ' + (i + 1)} value={tag.kind} onChange={e => tagChange(i, { kind: e.target.value as ProfileTag['kind'] })}>
          {Object.entries(kinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        <Scope label={'タグの公開範囲 ' + (i + 1)} value={tag.visibility} change={visibility => tagChange(i, { visibility })} />
        <button type="button" aria-label={'タグを削除 ' + (i + 1)}
          onClick={() => change({ tags: draft.tags.filter((_, index) => index !== i) })}>削除</button>
      </div>)}
      <button type="button" disabled={draft.tags.length >= 30}
        onClick={() => change({ tags: [...draft.tags, { name: '', kind: 'hobby', visibility: 'org' }] })}>＋ タグを追加</button>
    </fieldset>
    {invalid && <p role="alert">表示名と各タグ名を入力し、文字数を確認してください。</p>}
    {status === 'error' && <p role="alert">保存できませんでした。入力内容と接続を確認してください。</p>}
    {status === 'done' && <p role="status">保存しました</p>}
    <button disabled={disabled}>{saving ? '保存中…' : '保存する'}</button>
  </form>;
}
