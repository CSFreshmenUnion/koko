import { useState, type FormEvent } from 'react';
import type { Feed, Post, PostPatch } from './feed';

const length = (value: string) => Array.from(value.trim()).length;

export default function PostForm({ feed, preview, back, done, replyToId, editing }: {
  editing?: Post;
  feed: Feed; replyToId?: string; preview?: boolean; back?: () => void; done: (post: Post) => void;
}) {
  const [body, setBody] = useState(editing?.body ?? '');
  const [title, setTitle] = useState(editing?.title ?? '');
  const [rawTags, setRawTags] = useState(editing?.tags.join(', ') ?? '');
  const reply = Boolean(replyToId || editing?.rootPostId || editing?.replyToId);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const tags: string[] = [];
  for (const part of rawTags.normalize('NFKC').split(/[,、]/)) {
    const tag = part.trim();
    if (tag && !tags.some(t => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  const invalidTags = tags.length > 3 || tags.some(t => length(t) > 30);
  const changes: PostPatch = {};
  if (editing) {
    if (body.trim() !== editing.body) changes.body = body.trim();
    if (!reply && (title.trim() || null) !== editing.title) changes.title = title.trim() || null;
    if (rawTags !== editing.tags.join(', ')) changes.tags = tags;
  }
  const invalid = invalidTags || !length(body) || length(body) > 1000 || length(title) > 100 ||
    Boolean(editing && !Object.keys(changes).length);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending || invalid) return;
    setSending(true);
    setError(false);
    try {
      if (editing) {
        done(await feed.edit(editing.id, changes));
        return;
      }
      const post = await feed.create({ body: body.trim(), tags, ...(replyToId && { replyToId }), ...(title.trim() && { title: title.trim() }) });
      if (replyToId) {
        setBody('');
        setRawTags('');
        setSending(false);
      }
      done(post);
    } catch {
      setError(true);
      setSending(false);
    }
  }

  return <>
    {!editing && !replyToId && <header><h1>新規投稿</h1><button disabled={sending} onClick={back}>ホームに戻る</button></header>}
    {preview && <p>プレビューの投稿はこの画面だけに表示され、再読み込みで消えます。</p>}
    <form className="post-form" onSubmit={submit}>
      <label>タグ（任意・カンマ区切りで3件まで）
        <input value={rawTags} disabled={sending} placeholder="写真, Python" onChange={e => setRawTags(e.target.value)} />
      </label>
      {invalidTags && <span role="alert">タグは各30文字以内、3件までです。</span>}
      {!reply && <label>タイトル（任意）
        <input value={title} disabled={sending} onChange={e => setTitle(e.target.value)} />
        <small>{length(title)} / 100</small>
      </label>}
      <label>{replyToId ? "返信本文" : "本文"}
        <textarea required rows={replyToId ? 3 : 7} value={body} disabled={sending} onChange={e => setBody(e.target.value)}
          placeholder={replyToId ? '返信を書く…' : '最近の活動や相談したいことを書いてみましょう'} />
        <small>{length(body)} / 1000</small>
      </label>
      {error && <p role="alert">{editing ? '保存できませんでした。' : '投稿できませんでした。'}入力内容と接続を確認して、もう一度お試しください。</p>}
      <button type="submit" disabled={invalid || sending}>{sending ? '送信中…' : editing ? '保存する' : replyToId ? '返信を送信' : '投稿する'}</button>
      {editing && <button type="button" onClick={back} disabled={sending}>キャンセル</button>}
    </form>
  </>;
}
