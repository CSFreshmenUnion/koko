import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import ActivityRanking, { type ActivityRankingApi } from './ActivityRanking';
import Layout from '../components/Layout';

afterEach(cleanup);

const row = {
  rank: 1,
  memberId: 'member-a',
  displayName: '蒼',
  avatarUrl: null,
  postCount: 2,
  replyCount: 1,
  receivedLikeCount: 3,
  activityCount: 6,
};

function renderRanking(api: ActivityRankingApi) {
  render(<Layout member="凪" home="/" pageTitle="活動量ランキング" navigate={vi.fn()}>
    <ActivityRanking api={api} />
  </Layout>);
}

it('loads the selected calendar period and shows the activity breakdown', async () => {
  const list = vi.fn().mockResolvedValue([row]);
  const api: ActivityRankingApi = { list };
  renderRanking(api);

  expect(await screen.findByText('蒼')).toBeVisible();
  expect(screen.getByText('投稿 2 ・ 返信 1 ・ 受け取ったいいね 3')).toBeVisible();
  expect(screen.getByText('6')).toBeVisible();
  expect(list).toHaveBeenLastCalledWith('day', expect.any(AbortSignal));

  await userEvent.click(screen.getByRole('button', { name: '今月' }));
  expect(await screen.findByText('蒼')).toBeVisible();
  expect(list).toHaveBeenLastCalledWith('month', expect.any(AbortSignal));
  expect(screen.getByRole('button', { name: '今月' })).toHaveAttribute('aria-pressed', 'true');
});

it('previews five members and can expand the complete ranking', async () => {
  const list = vi.fn().mockResolvedValue(Array.from({ length: 7 }, (_, index) => ({
    ...row,
    rank: index + 1,
    memberId: `member-${index + 1}`,
    displayName: `Member ${index + 1}`,
  })));
  renderRanking({ list });

  expect(await screen.findByText('Member 5')).toBeVisible();
  expect(screen.queryByText('Member 6')).toBeNull();
  const showAll = await screen.findByRole('button', { name: '全員を表示（7名）' });
  expect(document.getElementById('sidebar')).toContainElement(showAll);
  expect(showAll).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(showAll);
  expect(screen.getByText('Member 7')).toBeVisible();
  expect(screen.getByRole('button', { name: '上位5名だけ表示' })).toHaveAttribute('aria-expanded', 'true');
});

it('shows an empty state and retries a failed request accessibly', async () => {
  const list = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce([]);
  const api: ActivityRankingApi = { list };
  renderRanking(api);

  expect(await screen.findByRole('alert')).toHaveTextContent('ランキングを取得できませんでした。');
  const retry = screen.getByRole('button', { name: '再試行' });
  for (let index = 0; index < 20 && document.activeElement !== retry; index += 1) await userEvent.tab();
  expect(retry).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  expect(await screen.findByText('この期間の活動はまだありません。')).toBeVisible();
  expect(list).toHaveBeenCalledTimes(2);
});

it('marks only the signed-in member even when names and scores match', async () => {
  const list = vi.fn().mockResolvedValue([row, { ...row, memberId: 'other' }]);
  render(<ActivityRanking api={{ list }} viewer="other" />);
  expect((await screen.findByText('（あなた）')).closest('li')).toBe(screen.getAllByRole('listitem')[1]);
});

it('refreshes at JST midnight and once on return after a missed day', async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-19T23:59:59+09:00'));
    const list = vi.fn().mockResolvedValue([]);
    render(<ActivityRanking api={{ list }} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(61000); });
    expect(list).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date('2026-12-21T09:00:00+09:00'));
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(list).toHaveBeenCalledTimes(3);
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});
