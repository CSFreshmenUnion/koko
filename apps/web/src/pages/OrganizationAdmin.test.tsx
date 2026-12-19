import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CreateOrganization, OrganizationAdminPage, type OrganizationAdminApi } from './OrganizationAdmin';
import Layout from '../components/Layout';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/organizations/new');
});
afterEach(cleanup);

test('creates an organization, shows invite code once without storage, and prevents double submit', async () => {
  let resolveSubmit!: (res: Response) => void;
  const request = vi.fn(
    () =>
      new Promise<Response>(resolve => {
        resolveSubmit = resolve;
      })
  );
  const created = vi.fn();
  const open = vi.fn();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });

  render(<CreateOrganization request={request} created={created} open={open} back={vi.fn()} />);

  const name = screen.getByLabelText('団体名（必須）');
  expect(name).toBeRequired();
  expect(name).toHaveAttribute('aria-describedby', 'organization-name-count');
  fireEvent.change(name, { target: { value: '新しいサークル' } });
  fireEvent.change(screen.getByLabelText('説明（任意）'), { target: { value: '説明文' } });

  const submitButton = screen.getByRole('button', { name: '団体を作成' });
  fireEvent.click(submitButton);
  fireEvent.click(submitButton);
  expect(request).toHaveBeenCalledTimes(1);

  resolveSubmit(
    Response.json(
      {
        organization: { id: 'org-new', name: '新しいサークル', joinedAt: '2026-12-19T00:00:00Z', role: 'admin', isOwner: true },
        profile: { id: 'user-1', displayName: '作成者', avatarUrl: null, bio: '', tags: [], visibility: 'org', organization: { id: 'org-new', name: '新しいサークル' }, profileCompleted: true },
        inviteCode: 'secret-once-code-1234',
      },
      { status: 201 }
    )
  );

  expect(await screen.findByText('secret-once-code-1234')).toBeVisible();
  expect(created).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(localStorage)).not.toContain('secret-once-code-1234');
  expect(JSON.stringify(sessionStorage)).not.toContain('secret-once-code-1234');
  expect(location.href).not.toContain('secret-once-code-1234');

  fireEvent.click(screen.getByRole('button', { name: '招待コードをコピー' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('secret-once-code-1234'));
  fireEvent.click(screen.getByRole('button', { name: '団体プロフィールを確認して進む' }));
  expect(open).toHaveBeenCalledWith('/orgs/org-new/profile/setup');
});

test('owner sees rotate and administrator role buttons while appointed admin only sees rotate', async () => {
  const ownerApi: OrganizationAdminApi = {
    updateProfile: vi.fn(), uploadIcon: vi.fn(), removeIcon: vi.fn(),
    getAdministration: vi.fn().mockResolvedValue({
      organization: { id: 'org-1', name: 'テスト団体' },
      viewerRole: 'admin',
      viewerIsOwner: true,
      canRotateInviteCode: true,
      canManageAdministrators: true,
      members: [
        { id: 'u-owner', displayName: '作成者さん', avatarUrl: null, role: 'admin', isOwner: true },
        { id: 'u-member', displayName: 'メンバーさん', avatarUrl: null, role: 'member', isOwner: false },
      ],
    }),
    rotateInviteCode: vi.fn().mockResolvedValue({ organizationId: 'org-1', inviteCode: 'rotated-code-9999' }),
    setAdministrator: vi.fn().mockResolvedValue({
      id: 'u-member',
      displayName: 'メンバーさん',
      avatarUrl: null,
      role: 'admin',
      isOwner: false,
    }),
  };

  render(<OrganizationAdminPage api={ownerApi} back={vi.fn()} />);
  expect(await screen.findByText('作成者（解除不可）')).toBeVisible();
  expect(screen.getByRole('button', { name: '管理者に指定' })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: '管理者に指定' }));
  expect(await screen.findByRole('button', { name: '管理者を解除' })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: '招待コードを再発行' }));
  fireEvent.click(screen.getByRole('button', { name: '新しいコードを発行する' }));
  expect(await screen.findByText('rotated-code-9999')).toBeVisible();

  cleanup();

  const appointedApi: OrganizationAdminApi = {
    ...ownerApi,
    getAdministration: vi.fn().mockResolvedValue({
      organization: { id: 'org-1', name: 'テスト団体' },
      viewerRole: 'admin',
      viewerIsOwner: false,
      canRotateInviteCode: true,
      canManageAdministrators: false,
      members: [
        { id: 'u-owner', displayName: '作成者さん', avatarUrl: null, role: 'admin', isOwner: true },
        { id: 'u-member', displayName: 'メンバーさん', avatarUrl: null, role: 'admin', isOwner: false },
      ],
    }),
  };

  render(<OrganizationAdminPage api={appointedApi} back={vi.fn()} />);
  expect(await screen.findByRole('button', { name: '招待コードを再発行' })).toBeVisible();
  expect(screen.queryByRole('button', { name: '管理者に指定' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '管理者を解除' })).not.toBeInTheDocument();
});

test('retries loading organization administration after a temporary failure', async () => {
  const getAdministration = vi.fn()
    .mockRejectedValueOnce(new Error('一時的に読み込めませんでした。'))
    .mockResolvedValueOnce({
      organization: { id: 'org-1', name: 'テスト団体' },
      viewerRole: 'admin' as const,
      viewerIsOwner: true,
      canRotateInviteCode: true,
      canManageAdministrators: true,
      members: [],
    });
  const api: OrganizationAdminApi = {
    updateProfile: vi.fn(), uploadIcon: vi.fn(), removeIcon: vi.fn(),
    getAdministration,
    rotateInviteCode: vi.fn(),
    setAdministrator: vi.fn(),
  };

  render(<Layout member="作成者" home="/orgs/org-1/home" pageTitle="団体管理" navigate={vi.fn()}>
    <OrganizationAdminPage api={api} back={vi.fn()} />
  </Layout>);
  expect(await screen.findByRole('alert')).toHaveTextContent('一時的に読み込めませんでした。');
  const retry = screen.getByRole('button', { name: '再試行' });
  for (let index = 0; index < 20 && document.activeElement !== retry; index += 1) await userEvent.tab();
  expect(retry).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: '招待コードの管理' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '団体管理' })).toBeVisible();
  expect(getAdministration).toHaveBeenCalledTimes(2);
});
