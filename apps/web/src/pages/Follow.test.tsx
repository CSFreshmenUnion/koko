import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { createAccounts } from './profileApi';
import { FollowButton, FollowList } from './Follow';
import { OpenProfile } from './Author';
import HomePreview from './HomePreview';

afterEach(() => { cleanup(); history.replaceState(null, '', '/'); });

it('drops delayed list results after switching directions twice', async () => {
  const response = (displayName: string) => Response.json({
    items: [{ id: displayName, displayName, tags: [] }], nextCursor: null,
  });
  let finish!: (value: Response) => void;
  const send = vi.fn().mockResolvedValueOnce(response('最初'))
    .mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(response('最新'));
  const api = createAccounts(send);
  const list = (kind: 'following' | 'followers') =>
    <FollowList key={kind} api={api} id="self" kind={kind} />;
  const { rerender } = render(list('following'));
  expect(await screen.findByText('最初')).toBeVisible();
  rerender(list('followers'));
  expect(screen.queryByText('最初')).toBeNull();
  rerender(list('following'));
  expect(send.mock.calls[1][1].signal.aborted).toBe(true);
  expect(await screen.findByText('最新')).toBeVisible();
  await act(async () => { finish(response('遅延')); });
  expect(screen.queryByText('遅延')).toBeNull();
  expect(screen.getByText('最新')).toBeVisible();
});

it('reflects a follow on both pages and restores the state after reopening a profile', async () => {
  history.replaceState(null, '', '/preview/home');
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  render(<HomePreview />);
  const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
  await userEvent.click(await screen.findByText('#デザイン'));
  await userEvent.click(await screen.findByText('夜の地図'));
  await click('凪');
  await click('フォローする');
  await screen.findByText('フォローを解除');
  await click('フォロワー');
  expect(location.search).toContain('/members/member-0/followers');
  await click('プレビュー');
  await screen.findByText('プロフィールを編集');
  expect(screen.queryByText('フォローする')).toBeNull();
  expect(screen.queryByText('フォローを解除')).toBeNull();
  await click('返信');
  await click('フォロー中');
  await click('プロフィールに戻る');
  expect(await screen.findByRole('button', { name: '返信' })).toHaveAttribute('aria-pressed', 'true');
  await click('フォロー中');
  expect(location.search).toContain('/members/self/following');
  await userEvent.click(await screen.findByRole('button', { name: /^凪/ }));
  await click('フォローを解除');
  await screen.findByText('フォローする');
  await click('フォロワー');
  expect(await screen.findByText('まだフォロワーはいません')).toBeVisible();
  await userEvent.click(screen.getByText(/マイページ/));
  await click('フォロー中');
  expect(await screen.findByText('まだフォローしている人はいません')).toBeVisible();
});

it('waits for the server, blocks duplicate writes and keeps the last confirmed state on failure', async () => {
  let finish!: (value: Response) => void;
  const pending = new Promise<Response>(resolve => { finish = resolve; });
  const send = vi.fn().mockResolvedValueOnce(Response.json({ following: false }))
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ following: false }));
  render(<FollowButton api={createAccounts(send)} id="a" />);
  const button = await screen.findByRole('button', { name: 'フォローする' });
  await userEvent.click(button);
  expect(button).toBeDisabled();
  await userEvent.click(button);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith('/api/v1/members/a/follow', expect.objectContaining({ method: 'PUT' }));
  finish(Response.json({ following: true }));
  await userEvent.click(await screen.findByText('フォローを解除'));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.getByText('フォローを解除')).toBeEnabled();
  await userEvent.click(screen.getByText('フォローを解除'));
  expect(await screen.findByText('フォローする')).toBeVisible();
  expect(send).toHaveBeenLastCalledWith('/api/v1/members/a/follow', expect.objectContaining({ method: 'DELETE' }));
  expect(send).toHaveBeenCalledTimes(4);
});

it('retries list errors and opens a member from the second page', async () => {
  const page = (id: string, displayName: string, nextCursor: string | null) =>
    Response.json({ items: [{ id, displayName, tags: [] }], nextCursor });
  const send = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(page('a', '凪', 'cursor'))
    .mockResolvedValueOnce(page('b', '杏', null));
  const open = vi.fn();
  render(<OpenProfile.Provider value={open}>
    <FollowList api={createAccounts(send)} id="self" kind="following" />
  </OpenProfile.Provider>);
  await userEvent.click(await screen.findByText('再試行'));
  await userEvent.click(await screen.findByText('もっと見る'));
  expect(send).toHaveBeenLastCalledWith('/api/v1/members/self/following?cursor=cursor', expect.anything());
  await userEvent.click(await screen.findByRole('button', { name: '杏' }));
  expect(screen.getByRole('button', { name: '凪' })).toBeVisible();
  expect(open).toHaveBeenCalledWith('b');
});

it('restarts the followers list when a relationship cursor has expired', async () => {
  const send = vi.fn().mockResolvedValueOnce(Response.json({ items: [{ id: 'a', displayName: '凪', tags: [] }], nextCursor: 'gone' }))
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  render(<FollowList api={createAccounts(send)} id="a" kind="followers" />);
  await userEvent.click(await screen.findByText('もっと見る'));
  expect(await screen.findByText('まだフォロワーはいません')).toBeVisible();
  expect(screen.queryByText('凪')).toBeNull();
  expect(send).toHaveBeenLastCalledWith('/api/v1/members/a/followers', expect.anything());
});

it('checks the relationship again when the target disappears during removal', async () => {
  const send = vi.fn().mockResolvedValueOnce(Response.json({ following: true }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  render(<FollowButton api={createAccounts(send)} id="a" />);
  await userEvent.click(await screen.findByText('フォローを解除'));
  expect(await screen.findByText(/フォロー状態を取得できませんでした/)).toBeVisible();
  expect(send).toHaveBeenCalledTimes(3);
});
