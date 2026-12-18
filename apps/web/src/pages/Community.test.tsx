import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import HomePreview from './HomePreview';
import { createFeed } from './feed';

beforeEach(() => {
  history.replaceState(null, '', '/preview/home');
  localStorage.clear();
  sessionStorage.clear();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
});
afterEach(() => { cleanup(); history.replaceState(null, '', '/'); });

it('requests the field with cancellation support', async () => {
  const send = vi.fn(async () => Response.json({ clusters: [], isolated: [], bridgeEdges: [] }));
  const signal = new AbortController().signal;
  await createFeed(send).field(signal);
  expect(send).toHaveBeenCalledWith('/api/v1/posts/field?limit=60', expect.objectContaining({ signal }));
});

it('switches views and creates a tagged post in the chosen community', async () => {
  render(<HomePreview />);
  const island = () => screen.findByRole('region', { name: '#Python' });
  const area = within(await island());
  for (const label of ['交流エリア', '参加 2人', '投稿 2件']) expect(area.getByText(label)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '一覧表示' }));
  expect(screen.getByRole('list', { name: '投稿一覧' })).toHaveTextContent('もくもく会');
  await userEvent.click(screen.getByRole('button', { name: 'コミュニティ表示' }));
  await userEvent.click(within(await island()).getByText('この話題で投稿'));
  expect(screen.getByLabelText(/タグ（任意/)).toHaveValue('Python');
  await userEvent.type(screen.getByLabelText(/本文/), '集計を試しました');
  await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
  const updated = within(await island());
  expect(updated.getByText('集計を試しました')).toBeVisible();
  expect(updated.getByText('投稿 3件')).toBeVisible();
});

it('opens a tagless recommendation with a score and explanation', async () => {
  render(<HomePreview />);
  await userEvent.click(await screen.findByText('文化祭ゲームの敵AI'));
  await userEvent.click(await screen.findByRole('button', { name: /関連する投稿/ }));
  const match = await screen.findByText('共通のキーワード：最短経路');
  expect(screen.getByText('関連度 72%')).toBeVisible();
  await userEvent.click(match);
  expect(await within(screen.getByRole('dialog', { name: '関連する会話' })).findByText('AtCoderでBFS')).toBeVisible();
});
