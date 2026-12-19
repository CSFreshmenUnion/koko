import '@testing-library/jest-dom/vitest';
import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { OpenProfile } from './Author';
import { createAccounts } from './profileApi';
import Discovery from './Discovery';
import Layout from '../components/Layout';

afterEach(cleanup);
const person = { id: 'p', displayName: '蒼', tags: [
  { name: '写真', kind: 'hobby', visibility: 'org' },
  { name: '非公開タグ', kind: 'interest', visibility: 'private' },
] };

function renderDiscovery(content: ReactNode) {
  render(<Layout member="凪" home="/orgs/test/home" pageTitle="メンバーを探す" navigate={vi.fn()}>{content}</Layout>);
}

it('combines trimmed name and tag, protects private fields and opens a profile', async () => {
  const send = vi.fn().mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json([person, { ...person, id: 'hidden', displayName: '秘密', visibility: 'private' }]));
  const open = vi.fn();
  renderDiscovery(<OpenProfile.Provider value={open}><Discovery api={createAccounts(send)} viewer="self" /></OpenProfile.Provider>);
  expect(await screen.findByText('該当するメンバーがいません')).toBeVisible();
  await userEvent.type(screen.getByLabelText('名前・キーワード'), ' A&B ');
  await userEvent.type(screen.getByLabelText('公開タグ'), ' UI ');
  await userEvent.click(screen.getByText('検索'));
  expect(await screen.findByText('#写真')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('検索結果 1件');
  expect(screen.queryByText(/秘密|非公開タグ/)).toBeNull();
  expect(send).toHaveBeenLastCalledWith('/api/v1/members?q=A%26B&tag=UI', expect.anything());
  await userEvent.click(screen.getByRole('button', { name: '蒼のプロフィールを開く' }));
  expect(open).toHaveBeenCalledWith('p');
});

it('retries recommendations and excludes self and private profiles', async () => {
  const send = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([
      { member: { ...person, id: 'self' }, reasons: ['本人'] },
      { member: { ...person, visibility: 'private' }, reasons: ['秘密'] },
      { member: person, reasons: ['写真に興味がある'] },
    ]));
  renderDiscovery(<Discovery api={createAccounts(send)} viewer="self" recommended />);
  await userEvent.click(await screen.findByText('再試行'));
  expect(await screen.findByText('写真に興味がある')).toBeVisible();
  expect(screen.queryByText(/本人|秘密/)).toBeNull();
  expect(send).toHaveBeenLastCalledWith('/api/v1/recommendations/members', expect.anything());
});

it('explains an empty recommendation list and shows the full reason', async () => {
  const reason = '共通の公開タグ'.repeat(40);
  const send = vi.fn().mockResolvedValueOnce(Response.json([{ member: { ...person, id: 'self' }, reasons: ['本人'] }]))
    .mockResolvedValueOnce(Response.json([{ member: person, reasons: [reason] }]));
  const { rerender } = render(<Discovery api={createAccounts(send)} viewer="self" recommended />);
  expect(await screen.findByText(/共通の公開タグを持つ/)).toHaveTextContent('共通の公開タグを持つメンバーが見つかりませんでした。');
  rerender(<Discovery api={createAccounts(send)} viewer="self" recommended />);
  expect(await screen.findByText(reason)).toBeVisible();
});
