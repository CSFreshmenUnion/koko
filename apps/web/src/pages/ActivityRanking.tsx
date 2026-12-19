import { useEffect, useState } from 'react';
import SidebarPortal from '../components/SidebarPortal';
import './activityRanking.css';

export type RankingPeriod = 'day' | 'month' | 'year';

export type ActivityRankingEntry = {
  rank: number;
  memberId: string;
  displayName: string;
  avatarUrl: string | null;
  postCount: number;
  replyCount: number;
  receivedLikeCount: number;
  activityCount: number;
};

export type ActivityRankingResponse = ActivityRankingEntry[];
export type ActivityRankingApi = {
  list: (period: RankingPeriod, signal: AbortSignal) => Promise<ActivityRankingResponse>;
};

export function createActivityRanking(
  send: (path: string, options: RequestInit) => Promise<Response>,
): ActivityRankingApi {
  return {
    async list(period, signal) {
      const response = await send('/api/v1/activity-ranking?period=' + period, { signal });
      if (!response.ok) throw new Error('活動量ランキングを取得できませんでした。');
      return response.json();
    },
  };
}

const periods: { value: RankingPeriod; label: string }[] = [
  { value: 'day', label: '今日' },
  { value: 'month', label: '今月' },
  { value: 'year', label: '今年' },
];

const dayMs = 86400000;
const jstTime = () => Date.now() + 9 * 3600000;
const today = () => Math.floor(jstTime() / dayMs);

export default function ActivityRanking({ api, viewer }: { api: ActivityRankingApi; viewer?: string }) {
  const [day, setDay] = useState(today);
  useEffect(() => {
    let timer: number;
    function refresh() {
      clearTimeout(timer);
      if (document.hidden) return;
      const now = jstTime();
      setDay(Math.floor(now / dayMs));
      timer = window.setTimeout(refresh, dayMs - now % dayMs);
    }
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const [period, setPeriod] = useState<RankingPeriod>('day');
  const [items, setItems] = useState<ActivityRankingResponse>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setItems(undefined);
    setError(false);
    setShowAll(false);
    api.list(period, controller.signal).then(result => {
      if (!controller.signal.aborted) setItems(result);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [api, period, attempt, day]);

  const visibleItems = items && (showAll ? items : items.slice(0, 5));

  return <section className="activity-ranking" aria-label="活動量ランキング">
    <p>投稿・返信・期間内に受け取った有効ないいねを各1件として集計します。</p>
    <SidebarPortal><section className="sidebar-tool-group">
    <div className="activity-ranking-periods" role="group" aria-label="集計期間">
      {periods.map(item => <button key={item.value} type="button" aria-pressed={period === item.value}
        onClick={() => setPeriod(item.value)}>{item.label}</button>)}
    </div>
    </section></SidebarPortal>
    {items === undefined && !error && <p role="status">ランキングを読み込み中…</p>}
    {error && <p role="alert">ランキングを取得できませんでした。
      <button type="button" onClick={() => setAttempt(value => value + 1)}>再試行</button>
    </p>}
    {items?.length === 0 && <p role="status">この期間の活動はまだありません。</p>}
    {items && items.length > 0 && <>
      <ol id="activity-ranking-list" className="activity-ranking-list" aria-label="ランキング">
      {visibleItems?.map(item => <li key={item.memberId} className="activity-ranking-item">
        <strong className="activity-ranking-place">{item.rank}位</strong>
        <div className="activity-ranking-member">
          <b>{item.displayName}</b>{viewer && item.memberId === viewer && <span>（あなた）</span>}
          <small>投稿 {item.postCount} ・ 返信 {item.replyCount} ・ 受け取ったいいね {item.receivedLikeCount}</small>
        </div>
        <strong className="activity-ranking-count">{item.activityCount}<small>件</small></strong>
      </li>)}
      </ol>
      {items.length > 5 && <SidebarPortal><section className="sidebar-tool-group"><button type="button" aria-controls="activity-ranking-list" aria-expanded={showAll}
        onClick={() => setShowAll(value => !value)}>
        {showAll ? '上位5名だけ表示' : `全員を表示（${items.length}名）`}
      </button></section></SidebarPortal>}
    </>}
  </section>;
}
