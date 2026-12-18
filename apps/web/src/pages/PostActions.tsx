import { createContext, useContext, useState } from 'react';
import { deletedPost, type Feed, type Post } from './feed';
import PostForm from './PostForm';

export const Management = createContext<{
  viewer?: string; feed: Feed; changed: (post: Post) => void; lastChange?: Post;
} | null>(null);

export default function PostActions({ post }: { post: Post }) {
  const context = useContext(Management);
  const [mode, setMode] = useState<'idle' | 'editing' | 'deleting' | 'failed'>('idle');
  if (!context?.viewer || context.viewer !== post.author.id || post.isDeleted) return null;
  const { feed, changed } = context;
  const busy = mode === 'deleting';

  async function remove() {
    const label = post.rootPostId ? '返信' : '投稿';
    if (busy || !window.confirm('この' + label + 'を削除しますか？\n「' + (post.title || post.body) +
      '」\n本文・タグ・いいねは復元できません。この投稿に寄せられた返信は残ります。')) return;
    setMode('deleting');
    try {
      await feed.remove(post.id);
      changed(deletedPost(post));
    } catch { setMode('failed'); }
  }

  if (mode === 'editing') return <PostForm feed={feed} editing={post}
    back={() => setMode('idle')} done={updated => { setMode('idle'); changed(updated); }} />;
  return <div className="post-actions">
    <button disabled={busy} onClick={() => setMode('editing')}>編集</button>
    <button disabled={busy} onClick={remove}>{busy ? '削除中…' : '削除'}</button>
    {mode === 'failed' && <span role="alert">削除できませんでした。もう一度お試しください。</span>}
  </div>;
}
