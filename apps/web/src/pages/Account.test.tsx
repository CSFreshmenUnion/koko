import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { createAccounts } from './profileApi';
import Account from './Account';
import HomePreview from './HomePreview';

afterEach(() => { cleanup(); history.replaceState(null, '', '/'); });
const profile = { id: 'a', displayName: '杏', bio: '写真',
  tags: [{ name: '秘密', kind: 'interest', visibility: 'private' }], visibility: 'org' };

it('reopens saved settings and opens another author from a bubble', async () => {
  history.replaceState(null, '', '/preview/home');
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  render(<HomePreview />);
  await userEvent.click(screen.getByText(/マイページ/));
  await userEvent.click(await screen.findByText('プロフィールを編集'));
  const input = await screen.findByLabelText(/自己紹介/);
  await userEvent.clear(input);
  await userEvent.type(input, '夜景が好きです');
  await userEvent.selectOptions(screen.getByLabelText('タグの公開範囲 1'), 'org');
  await userEvent.click(screen.getByText('保存する'));
  await screen.findByText('保存しました');
  await userEvent.click(screen.getByText('マイページに戻る'));
  expect(await screen.findByText('夜景が好きです')).toBeVisible();
  expect(screen.getByText('写真')).toBeVisible();
  await userEvent.click(screen.getByText('ホームに戻る'));
  await userEvent.click(await screen.findByText('夜の地図'));
  await userEvent.click(await screen.findByRole('button', { name: '凪' }));
  expect(await screen.findByRole('heading', { name: '凪' })).toBeVisible();
  expect(screen.queryByText('プロフィールを編集')).toBeNull();
});

it('keeps edits on failure and preserves private tags when only editing bio', async () => {
  const send = vi.fn().mockResolvedValueOnce(Response.json(profile))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ ...profile, bio: '写真部' }));
  render(<Account api={createAccounts(send)} editing memberId={null} edit={vi.fn()} saved={vi.fn()} />);
  const input = await screen.findByLabelText(/自己紹介/);
  await userEvent.type(input, '部');
  await userEvent.click(screen.getByText('保存する'));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(input).toHaveValue('写真部');
  await userEvent.click(screen.getByText('保存する'));
  expect(await screen.findByText('保存しました')).toBeVisible();
  expect(send).toHaveBeenLastCalledWith('/api/v1/me', expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ bio: '写真部' }),
  }));
});

it('hides private fields and separates pages of posts from replies', async () => {
  const post = { id: '1', body: '山の写真', tags: [], createdAt: new Date().toISOString() };
  const send = vi.fn().mockResolvedValueOnce(Response.json(profile))
    .mockResolvedValueOnce(Response.json({ following: false }))
    .mockResolvedValueOnce(Response.json({ items: [post], nextCursor: 'x' }))
    .mockResolvedValueOnce(Response.json({ items: [{ ...post, id: '2', body: '海の写真' }], nextCursor: null }))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  render(<Account api={createAccounts(send)} editing={false} memberId="a" edit={vi.fn()} saved={vi.fn()} />);
  await userEvent.click(await screen.findByText('もっと見る'));
  expect(await screen.findByText('海の写真')).toBeVisible();
  expect(screen.getByText('山の写真')).toBeVisible();
  expect(screen.queryByText(/秘密|プロフィールを編集/)).toBeNull();
  expect(send).toHaveBeenLastCalledWith('/api/v1/members/a/posts?kind=posts&cursor=x', expect.anything());
  await userEvent.click(screen.getByText('返信'));
  expect(await screen.findByText('まだ返信がありません')).toBeVisible();
  expect(screen.queryByText('山の写真')).toBeNull();
  expect(send).toHaveBeenLastCalledWith('/api/v1/members/a/posts?kind=replies', expect.anything());
});
