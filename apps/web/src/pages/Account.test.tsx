import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { createAccounts } from './profileApi';
import Account from './Account';
import HomePreview from './HomePreview';

afterEach(() => { cleanup(); history.replaceState(null, '', '/'); });
const profile = { id: 'a', displayName: '杏', bio: '写真',
  tags: [{ name: '秘密', kind: 'interest', visibility: 'private' }], visibility: 'org' };

it('disables save after reverting tag edits and omits unchanged tags from a bio update', async () => {
  const initial = { ...profile, tags: [{ ...profile.tags[0], name: 'Python' }] };
  const send = vi.fn().mockResolvedValueOnce(Response.json(initial))
    .mockResolvedValueOnce(Response.json({ ...initial, bio: '写真部' }));
  render(<Account api={createAccounts(send)} editing memberId={null} edit={vi.fn()} saved={vi.fn()} />);
  const save = await screen.findByText('保存する');
  await userEvent.click(screen.getByText(/タグを追加/));
  await userEvent.click(screen.getByLabelText('タグを削除 2'));
  expect(save).toBeDisabled();
  const name = screen.getByLabelText('タグ名 1');
  await userEvent.clear(name);
  await userEvent.type(name, '別名');
  expect(save).toBeEnabled();
  await userEvent.clear(name);
  await userEvent.type(name, ' ＰＹＴＨＯＮ ');
  expect(save).toBeDisabled();
  await userEvent.type(screen.getByLabelText(/自己紹介/), '部');
  await userEvent.click(save);
  await screen.findByText('保存しました');
  expect(send).toHaveBeenLastCalledWith('/api/v1/me', expect.objectContaining({ body: JSON.stringify({ bio: '写真部' }) }));
});

it.each([
  ['種類 1', 'kind', 'skill', 'interest'],
  ['タグの公開範囲 1', 'visibility', 'org', 'private'],
])('saves a change to %s alone and disables save on revert', async (label, key, value, original) => {
  const tags = [{ ...profile.tags[0], [key]: value }];
  const send = vi.fn().mockResolvedValueOnce(Response.json(profile))
    .mockResolvedValueOnce(Response.json({ ...profile, tags }));
  render(<Account api={createAccounts(send)} editing memberId={null} edit={vi.fn()} saved={vi.fn()} />);
  const control = await screen.findByLabelText(label);
  const save = screen.getByText('保存する');
  await userEvent.selectOptions(control, value);
  expect(save).toBeEnabled();
  await userEvent.selectOptions(control, original);
  expect(save).toBeDisabled();
  await userEvent.selectOptions(control, value);
  await userEvent.click(save);
  await screen.findByText('保存しました');
  expect(send).toHaveBeenLastCalledWith('/api/v1/me', expect.objectContaining({ body: JSON.stringify({ tags }) }));
  expect(save).toBeDisabled();
});

it('detects a change to tag order alone', async () => {
  const tags = ['犬', '猫'].map(name => ({ name, kind: 'hobby', visibility: 'org' }));
  const send = vi.fn().mockResolvedValueOnce(Response.json({ ...profile, tags }));
  render(<Account api={createAccounts(send)} editing memberId={null} edit={vi.fn()} saved={vi.fn()} />);
  await userEvent.click(await screen.findByLabelText('タグを削除 1'));
  await userEvent.click(screen.getByText(/タグを追加/));
  await userEvent.type(screen.getByLabelText('タグ名 2'), '犬');
  expect(screen.getByText('保存する')).toBeEnabled();
});

it('blocks only the overlong bio and saves after correction to 500 characters', async () => {
  const bio = 'あ'.repeat(499) + '🌸';
  const send = vi.fn().mockResolvedValueOnce(Response.json(profile))
    .mockResolvedValueOnce(Response.json({ ...profile, bio }));
  render(<Account api={createAccounts(send)} editing memberId={null} edit={vi.fn()} saved={vi.fn()} />);
  const input = await screen.findByLabelText(/自己紹介/);
  const save = screen.getByText('保存する');
  fireEvent.change(input, { target: { value: bio + 'い' } });
  expect(input).toHaveAccessibleDescription(/501 \/ 500文字.*1文字減らしてください/);
  expect(input).toBeInvalid();
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getByLabelText(/表示名/)).toBeValid();
  expect(screen.getByLabelText('タグ名 1')).toBeValid();
  expect(save).toBeDisabled();
  fireEvent.change(input, { target: { value: bio } });
  expect(input).toHaveAccessibleDescription('500 / 500文字');
  expect(input).toBeValid();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(save).toBeEnabled();
  await userEvent.click(save);
  await screen.findByText('保存しました');
  expect(send).toHaveBeenLastCalledWith('/api/v1/me', expect.objectContaining({ body: JSON.stringify({ bio }) }));
});

it('associates validation messages with the affected name and tag only', async () => {
  const send = vi.fn().mockResolvedValueOnce(Response.json(profile));
  render(<Account api={createAccounts(send)} editing memberId={null} edit={vi.fn()} saved={vi.fn()} />);
  const name = await screen.findByLabelText(/表示名/);
  await userEvent.clear(name);
  await userEvent.click(screen.getByText(/タグを追加/));
  const tag = screen.getByLabelText('タグ名 2');
  expect(name).toHaveAccessibleDescription('表示名を入力してください。');
  expect(tag).toHaveAccessibleDescription('タグ名を入力してください。');
  expect(screen.getByLabelText('タグ名 1')).toBeValid();
  fireEvent.change(name, { target: { value: '名'.repeat(31) } });
  fireEvent.change(tag, { target: { value: '名'.repeat(21) } });
  expect(name).toHaveAccessibleDescription(/30文字以内/);
  expect(tag).toHaveAccessibleDescription(/20文字以内/);
  expect(screen.getByText('保存する')).toBeDisabled();
});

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
  await userEvent.click(await screen.findByText('#デザイン'));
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

it('retries a failed profile load with the keyboard', async () => {
  let profileAttempts = 0;
  const send = vi.fn((path: string) => {
    if (path === '/api/v1/members/a') {
      profileAttempts += 1;
      return Promise.resolve(profileAttempts === 1
        ? new Response(null, { status: 503 })
        : Response.json(profile));
    }
    if (path.endsWith('/follow')) return Promise.resolve(Response.json({ following: false }));
    return Promise.resolve(Response.json({ items: [], nextCursor: null }));
  });
  render(<Account api={createAccounts(send)} editing={false} memberId="a" edit={vi.fn()} saved={vi.fn()} />);

  expect(await screen.findByRole('alert')).toHaveTextContent('プロフィールを読み込めませんでした。');
  const retry = screen.getByRole('button', { name: '再試行' });
  await userEvent.tab();
  expect(retry).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: '杏' })).toBeVisible();
  expect(send.mock.calls.filter(([path]) => path === '/api/v1/members/a')).toHaveLength(2);
});
