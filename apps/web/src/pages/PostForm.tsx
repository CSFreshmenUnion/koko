import { useState, type FormEvent } from 'react';
import type { Feed, Post } from './feed';

const length = (value: string) => Array.from(value.trim()).length;

export default function PostForm({ feed, preview, back, done }: {
  feed: Feed; preview: boolean; back: () => void; done: (post: Post) => void;
}) {
  const [body, setBody] = useState('');
  const [title, setTitle] = useState('');
  const [rawTags, setRawTags] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const tags: string[] = [];
  for (const part of rawTags.normalize('NFKC').split(/[,、]/)) {
    const tag = part.trim();
    if (tag && !tags.some(t => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  const invalidTags = tags.length > 3 || tags.some(t => length(t) > 30);
  const invalid = invalidTags || !length(body) || length(body) > 1000 || length(title) > 100;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending || invalid) return;
    setSending(true);
    setError(false);
    try {
      const post = await feed.create({ body: body.trim(), tags, ...(title.trim() && { title: title.trim() }) });
      done(post);
    } catch {
      setError(true);
      setSending(false);
    }
  }

  return <>
    <header><h1>新規投稿</h1><button disabled={sending} onClick={back}>ホームに戻る</button></header>
    {preview && <p>プレビューの投稿はこの画面だけに表示され、再読み込みで消えます。</p>}
    <form className="post-form" onSubmit={submit}>
      <label>タグ（任意・カンマ区切りで3件まで）
        <input value={rawTags} disabled={sending} placeholder="写真, Python" onChange={e => setRawTags(e.target.value)} />
      </label>
      {invalidTags && <span role="alert">タグは各30文字以内、3件までです。</span>}
      <label>タイトル（任意）
        <input value={title} disabled={sending} onChange={e => setTitle(e.target.value)} />
        <small>{length(title)} / 100</small>
      </label>
      <label>本文
        <textarea required rows={7} value={body} disabled={sending} onChange={e => setBody(e.target.value)}
          placeholder="最近の活動や相談したいことを書いてみましょう" />
        <small>{length(body)} / 1000</small>
      </label>
      {error && <p role="alert">投稿できませんでした。入力内容と接続を確認して、もう一度お試しください。</p>}
      <button type="submit" disabled={invalid || sending}>{sending ? '送信中…' : '投稿する'}</button>
    </form>
  </>;
}
