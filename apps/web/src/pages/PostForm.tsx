import { useId, useRef, useState, type FormEvent } from 'react';
import type { Feed, Post, PostPatch } from './feed';
import { useDraft } from './drafts';

export const limits = { title: 100, body: 1000, tags: 3, tag: 30 } as const;

const length = (value: string) => Array.from(value.trim()).length;

export function parseTags(raw: string) {
  const tags: string[] = [];
  for (const part of raw.normalize('NFKC').split(/[,、]/)) {
    const tag = part.trim();
    if (tag && !tags.some(t => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  return tags;
}

// 入力欄ごとの問題を返す。表示文はそのまま読み上げられる。
export function validate({ body, title, tags }: { body: string; title: string; tags: string[] }) {
  const problems: { body?: string; title?: string; tags?: string } = {};
  const bodyLength = length(body);
  if (body && !bodyLength) problems.body = '本文が空白だけです。文字を入力してください。';
  else if (bodyLength > limits.body) problems.body = `本文が${bodyLength - limits.body}文字多すぎます（${bodyLength} / ${limits.body}文字）。`;
  const titleLength = length(title);
  if (titleLength > limits.title) problems.title = `タイトルが${titleLength - limits.title}文字多すぎます（${titleLength} / ${limits.title}文字）。`;
  const long = tags.find(tag => length(tag) > limits.tag);
  if (tags.length > limits.tags) problems.tags = `タグが${tags.length - limits.tags}件多すぎます（${limits.tags}件まで）。`;
  else if (long) problems.tags = `タグ「${Array.from(long).slice(0, 12).join('')}…」が${length(long) - limits.tag}文字多すぎます（各${limits.tag}文字まで）。`;
  return problems;
}

export default function PostForm({ feed, preview, back, done, replyToId, editing, initialTag = '' }: {
  initialTag?: string;
  editing?: Post;
  feed: Feed; replyToId?: string; preview?: boolean; back?: () => void; done: (post: Post) => void;
}) {
  const draft = useDraft(editing ? null : replyToId ? 'reply.' + replyToId : initialTag ? 'topic.' + initialTag : 'new', {
    body: editing?.body ?? '', title: editing?.title ?? '', tags: editing?.tags.join(', ') ?? initialTag,
  });
  const { body, title, tags: rawTags } = draft.fields;
  const reply = Boolean(replyToId || editing?.rootPostId || editing?.replyToId);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const [tried, setTried] = useState(false);
  const composing = useRef(false);
  const id = useId();
  const tags = parseTags(rawTags);
  const problems = validate({ body, title: reply ? '' : title, tags });
  const changes: PostPatch = {};
  if (editing) {
    if (body.trim() !== editing.body) changes.body = body.trim();
    if (!reply && (title.trim() || null) !== editing.title) changes.title = title.trim() || null;
    if (rawTags !== editing.tags.join(', ')) changes.tags = tags;
  }
  const reasons = [
    ...(!body.trim() && !problems.body ? [reply ? '返信本文を入力してください。' : '本文を入力してください。'] : []),
    ...Object.values(problems),
    ...(editing && !Object.keys(changes).length ? ['変更がありません。'] : []),
  ];
  const invalid = reasons.length > 0;
  const showReasons = invalid && (tried || !draft.empty) && !(editing && !Object.keys(changes).length && !tried);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (composing.current) return;
    setTried(true);
    if (sending || invalid) return;
    setSending(true);
    setError(false);
    try {
      if (editing) {
        done(await feed.edit(editing.id, changes));
        return;
      }
      const post = await feed.create({ body: body.trim(), tags, ...(replyToId && { replyToId }), ...(title.trim() && { title: title.trim() }) });
      draft.reset();
      setTried(false);
      setSending(false);
      done(post);
    } catch {
      setError(true);
      setSending(false);
    }
  }

  function discard() {
    if (draft.empty || window.confirm(reply ? '書きかけの返信を破棄しますか？' : '書きかけの投稿を破棄しますか？')) {
      draft.reset();
      setTried(false);
    }
  }

  const ime = {
    onCompositionStart: () => { composing.current = true; },
    onCompositionEnd: () => { composing.current = false; },
  };
  const field = (name: 'body' | 'title' | 'tags', counter = false) => ({
    'aria-invalid': Boolean(problems[name]) || (name === 'body' && tried && !body.trim()) || undefined,
    'aria-describedby': [counter && id + name + '-count', problems[name] && id + name + '-error'].filter(Boolean).join(' ') || undefined,
  });

  return <>
    {!editing && !replyToId && <header><h1>新規投稿</h1><button disabled={sending} onClick={back}>ホームに戻る</button></header>}
    {preview && <p>プレビューの投稿はこの画面だけに表示され、再読み込みで消えます。</p>}
    {!editing && draft.restored && !draft.empty && <p className="draft-note" role="status">前回の書きかけを復元しました。</p>}
    <form className="post-form" onSubmit={submit} noValidate>
      <label>タグ（任意・カンマ区切りで3件まで）
        <input value={rawTags} disabled={sending} placeholder="写真, Python" {...ime} {...field('tags')}
          onChange={e => draft.update({ tags: e.target.value })} />
      </label>
      {problems.tags && <span className="field-error" id={id + 'tags-error'} role="alert">{problems.tags}</span>}
      {!reply && <label>タイトル（任意）
        <input value={title} disabled={sending} {...ime} {...field('title', true)} onChange={e => draft.update({ title: e.target.value })} />
        <small id={id + 'title-count'} data-over={length(title) > limits.title}>{length(title)} / {limits.title}</small>
      </label>}
      {problems.title && <span className="field-error" id={id + 'title-error'} role="alert">{problems.title}</span>}
      <label>{replyToId ? '返信本文' : '本文'}
        <textarea required rows={replyToId ? 3 : 7} value={body} disabled={sending} {...ime} {...field('body', true)}
          onChange={e => draft.update({ body: e.target.value })}
          placeholder={replyToId ? '返信を書く…' : '最近の活動や相談したいことを書いてみましょう'} />
        <small id={id + 'body-count'} data-over={length(body) > limits.body}>{length(body)} / {limits.body}</small>
      </label>
      {problems.body && <span className="field-error" id={id + 'body-error'} role="alert">{problems.body}</span>}
      {error && <p role="alert">{editing ? '保存できませんでした。' : '投稿できませんでした。'}入力内容と接続を確認して、もう一度お試しください。</p>}
      {showReasons && <p className="form-reasons" id={id + 'reasons'}>送信できない理由：{reasons.join(' ')}</p>}
      <div className="form-actions">
        <button type="submit" disabled={invalid || sending}
          aria-describedby={showReasons ? id + 'reasons' : undefined}>
          {sending ? '送信中…' : editing ? '保存する' : replyToId ? '返信を送信' : '投稿する'}
        </button>
        {editing && <button type="button" onClick={back} disabled={sending}>キャンセル</button>}
        {!editing && !draft.empty && <button type="button" className="discard" onClick={discard} disabled={sending}>下書きを破棄</button>}
        {!editing && <small className="draft-status" aria-live="polite">{draft.saved ? '下書きを保存しました' : ''}</small>}
      </div>
    </form>
  </>;
}
