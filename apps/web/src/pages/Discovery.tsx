import { useContext, useEffect, useState } from 'react';
import SidebarPortal from '../components/SidebarPortal';
import { OpenProfile } from './Author';
import OrganizationLink from './OrganizationLink';
import type { Accounts, Recommendation } from './profileApi';
import './discovery.css';

type Props = {
  api: Accounts;
  viewer: string;
  recommended?: boolean;
  browse?: () => void;
  settings?: () => void;
};

export default function Discovery({ api, viewer, recommended = false, browse, settings }: Props) {
  const open = useContext(OpenProfile);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [query, setQuery] = useState({ q: '', tag: '' });
  const [items, setItems] = useState<Recommendation[]>([]);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState('loading');
    async function load() {
      const result = recommended ? await api.recommendations(signal)
        : (await api.members(query.q, query.tag, signal)).map(member => ({ member, reasons: [] }));
      if (signal.aborted) return;
      const visible = result.filter(({ member, reasons }) => {
        if (member.id === viewer) return !recommended;
        return member.visibility !== 'private' && (!recommended || reasons.length > 0);
      });
      setItems(recommended ? visible.slice(0, 5) : visible);
      setState('ready');
    }
    load().catch(() => { if (!signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [api, viewer, recommended, query]);

  const title = recommended ? 'おすすめのメンバー' : 'メンバーを探す';
  return <section className={recommended ? 'discovery suggested' : 'discovery'} aria-label={title}>
    {recommended ? <div className="discovery-heading">
      <h2>{title}</h2>
      {browse && <OrganizationLink path="/members" onClick={browse}>メンバーを探す</OrganizationLink>}
    </div> : <>
      <SidebarPortal><section className="sidebar-tool-group discovery-tools" aria-label="メンバー検索">
      <form role="search" aria-label="メンバーを検索" onSubmit={event => {
        event.preventDefault();
        setQuery({ q: q.trim(), tag: tag.trim() });
      }}>
        <label>名前・キーワード<input type="search" maxLength={50} value={q} placeholder="表示名や興味のあること"
          onChange={event => setQ(event.target.value)} /></label>
        <label>公開タグ<input type="search" maxLength={50} value={tag} placeholder="例：写真"
          onChange={event => setTag(event.target.value)} /></label>
        <button>検索</button>
      </form>
      {(query.q || query.tag) && <button onClick={() => {
        setQ(''); setTag(''); setQuery({ q: '', tag: '' });
      }}>検索を解除</button>}
      </section></SidebarPortal>
      <div className="discovery-heading">
        <h2>{query.q || query.tag ? '検索結果' : '団体のメンバー'}</h2>
      </div>
    </>}
    {state === 'loading' && <p role="status">メンバーを読み込み中…</p>}
    {state === 'error' && <p role="alert">{title}のデータを取得できませんでした。
      <button onClick={() => setQuery({ ...query })}>再試行</button></p>}
    {state === 'ready' && !items.length && <div className="discovery-empty">
      <p role="status">{recommended ? '共通の公開タグを持つメンバーが見つかりませんでした。' : '該当するメンバーがいません'}</p>
      {recommended && settings && <OrganizationLink path="/settings" onClick={settings}>プロフィールにタグを登録</OrganizationLink>}
    </div>}
    {!recommended && state === 'ready' && items.length > 0 &&
      <p role="status" aria-atomic="true">検索結果 {items.length}件</p>}
    {state === 'ready' && items.length > 0 && <div className="member-grid">
      {items.map(({ member, reasons }) => <OrganizationLink memberId={member.id} key={member.id} className="discovery-card"
        aria-label={member.displayName + 'のプロフィールを開く'} onClick={() => open?.(member.id)}>
        <span className="member-name"><b aria-hidden="true">{Array.from(member.displayName)[0]}</b>
          <strong>{member.displayName}</strong><span aria-hidden="true">›</span></span>
        {recommended ? reasons.map(reason => <small key={reason}>{reason}</small>)
          : <span className="member-tags">{member.tags.filter(t => t.visibility === 'org')
            .map(t => <small key={t.kind + t.name}>#{t.name}</small>)}</span>}
      </OrganizationLink>)}
    </div>}
  </section>;
}
