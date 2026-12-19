import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import OrganizationProfileEditor from './OrganizationProfileEditor';
import OrganizationIcon, { OrganizationIconRequest } from './OrganizationIcon';
import { OrganizationAdminPage, type OrganizationAdminApi } from './OrganizationAdmin';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const organization = { id: 'org-a', name: '元の団体名', description: '元の紹介', iconVersion: null as string | null };
function api(): OrganizationAdminApi {
  return {
    getAdministration: vi.fn(), rotateInviteCode: vi.fn(), setAdministrator: vi.fn(),
    updateProfile: vi.fn().mockResolvedValue({ ...organization, name: '新しい団体名', description: '新しい紹介' }),
    uploadIcon: vi.fn().mockResolvedValue({ ...organization, iconVersion: 'version-1' }),
    removeIcon: vi.fn().mockResolvedValue(organization),
  };
}
function objectUrls() {
  const create = vi.fn(() => 'blob:fictional-icon'), revoke = vi.fn();
  class TestURL extends URL { static createObjectURL = create; static revokeObjectURL = revoke; }
  vi.stubGlobal('URL', TestURL);
  return { create, revoke };
}

test('failed profile save keeps inputs and a successful retry updates its parent', async () => {
  const service = api(), changed = vi.fn(), dirty = vi.fn();
  vi.mocked(service.updateProfile).mockRejectedValueOnce(new Error('保存失敗'));
  render(<OrganizationProfileEditor api={service} organization={organization} changed={changed} onDirtyChange={dirty} />);
  fireEvent.change(screen.getByLabelText('団体名'), { target: { value: '新しい団体名' } });
  fireEvent.change(screen.getByLabelText('団体紹介'), { target: { value: '新しい紹介' } });
  fireEvent.click(screen.getByText('基本情報を保存'));
  expect(await screen.findByRole('alert')).toHaveTextContent('保存失敗');
  expect(screen.getByLabelText('団体名')).toHaveValue('新しい団体名');
  expect(screen.getByLabelText('団体紹介')).toHaveValue('新しい紹介');
  expect(dirty).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByText('基本情報を保存'));
  await screen.findByText('団体プロフィールを保存しました。');
  expect(service.updateProfile).toHaveBeenLastCalledWith({ name: '新しい団体名', description: '新しい紹介' });
  expect(changed).toHaveBeenCalledWith(expect.objectContaining({ id: 'org-a', name: '新しい団体名' }));
  await waitFor(() => expect(dirty).toHaveBeenLastCalledWith(false));
});

test('image validation blocks unsupported/large files and a retry keeps unrelated draft fields', async () => {
  objectUrls();
  const service = api();
  let resolve!: (value: typeof organization & { iconVersion: string }) => void;
  vi.mocked(service.uploadIcon).mockReturnValueOnce(new Promise(done => { resolve = done; }));
  render(<OrganizationProfileEditor api={service} organization={organization} changed={vi.fn()} />);
  const input = screen.getByLabelText('アイコン画像');
  fireEvent.change(input, { target: { files: [new File(['<svg/>'], 'bad.svg', { type: 'image/svg+xml' })] } });
  expect(screen.getByRole('alert')).toHaveTextContent('PNG・JPEG・WebP');
  fireEvent.change(input, { target: { files: [new File([new Uint8Array(2097153)], 'large.png', { type: 'image/png' })] } });
  expect(screen.getByRole('alert')).toHaveTextContent('2MB');
  expect(service.uploadIcon).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('団体名'), { target: { value: 'まだ保存していない名前' } });
  const file = new File(['fictional'], 'icon.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  const submit = screen.getByText('アイコンをアップロード');
  fireEvent.click(submit); fireEvent.click(submit);
  expect(service.uploadIcon).toHaveBeenCalledTimes(1);
  expect(submit).toBeDisabled();
  resolve({ ...organization, iconVersion: 'version-1' });
  await screen.findByText('団体アイコンを更新しました。');
  expect(screen.getByLabelText('団体名')).toHaveValue('まだ保存していない名前');
  expect(screen.queryByText('選択中：icon.png')).toBeNull();
  fireEvent.click(screen.getByText('標準アイコンに戻す'));
  await waitFor(() => expect(service.removeIcon).toHaveBeenCalledOnce());
});

test('appointed administrators can edit the organization but cannot assign administrators', async () => {
  const service = api();
  vi.mocked(service.getAdministration).mockResolvedValue({ organization, viewerRole: 'admin', viewerIsOwner: false,
    canRotateInviteCode: true, canManageAdministrators: false, canEditProfile: true, members: [] });
  render(<OrganizationAdminPage api={service} back={vi.fn()} />);
  expect(await screen.findByLabelText('団体名')).toHaveValue('元の団体名');
  expect(screen.queryByText('管理者に指定')).toBeNull();
});

test('private icons use authenticated requests and release their object URLs on unmount', async () => {
  const { create, revoke } = objectUrls();
  const request = vi.fn().mockResolvedValue(new Response(new Blob(['fake-png'], { type: 'image/png' })));
  const { container, unmount } = render(<OrganizationIconRequest.Provider value={request}>
    <OrganizationIcon organization={{ ...organization, iconVersion: 'version-1' }} />
  </OrganizationIconRequest.Provider>);
  await waitFor(() => expect(container.querySelector('img')).toHaveAttribute('src', 'blob:fictional-icon'));
  expect(request).toHaveBeenCalledWith('/api/v1/account/organizations/org-a/icon', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  expect(create).toHaveBeenCalledOnce();
  unmount();
  expect(revoke).toHaveBeenCalledWith('blob:fictional-icon');
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
});
