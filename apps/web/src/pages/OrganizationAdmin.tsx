import { useEffect, useState, type FormEvent } from 'react';
import OrganizationProfileEditor from './OrganizationProfileEditor';
import type { OrganizationIdentity } from './OrganizationIcon';

export type OrganizationMembership = OrganizationIdentity & {
  joinedAt?: string;
  role?: 'member' | 'admin';
  isOwner?: boolean;
};

export type AdminMember = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'member' | 'admin';
  isOwner: boolean;
};

export type OrganizationAdministration = {
  organization: OrganizationIdentity;
  viewerRole: 'admin';
  viewerIsOwner: boolean;
  canRotateInviteCode: boolean;
  canManageAdministrators: boolean;
  canEditProfile?: boolean;
  members: AdminMember[];
};

export type RequestFn = (path: string, options?: RequestInit) => Promise<Response>;

export type OrganizationAdminApi = {
  updateProfile: (changes: { name: string; description: string }) => Promise<OrganizationIdentity>;
  uploadIcon: (file: File) => Promise<OrganizationIdentity>;
  removeIcon: () => Promise<OrganizationIdentity>;
  getAdministration: () => Promise<OrganizationAdministration>;
  rotateInviteCode: () => Promise<{ organizationId: string; inviteCode: string }>;
  setAdministrator: (memberId: string, isAdmin: boolean) => Promise<AdminMember>;
};

async function readJson<T>(response: Response, fallbackMessage: string): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error?.message ?? fallbackMessage);
  }
  return response.json();
}

export function createOrganizationAdmin(send: RequestFn): OrganizationAdminApi {
  return {
    updateProfile: changes => send('/api/v1/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes) })
      .then(res => readJson<OrganizationIdentity>(res, '団体プロフィールを保存できませんでした。')),
    uploadIcon: file => send('/api/v1/icon', { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
      .then(res => readJson<OrganizationIdentity>(res, '団体アイコンを保存できませんでした。')),
    removeIcon: () => send('/api/v1/icon', { method: 'DELETE' })
      .then(res => readJson<OrganizationIdentity>(res, '団体アイコンを変更できませんでした。')),
    getAdministration: () =>
      send('/api/v1/administration').then(res => readJson<OrganizationAdministration>(res, '団体管理情報を読み込めませんでした。')),
    rotateInviteCode: () =>
      send('/api/v1/invite-code', { method: 'POST' }).then(res =>
        readJson<{ organizationId: string; inviteCode: string }>(res, '招待コードを再発行できませんでした。')
      ),
    setAdministrator: (memberId, isAdmin) =>
      send(`/api/v1/administrators/${encodeURIComponent(memberId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isAdmin }),
      }).then(res => readJson<AdminMember>(res, '管理者権限を更新できませんでした。')),
  };
}

function AdminAvatar({ member }: { member: AdminMember }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [member.avatarUrl]);
  return member.avatarUrl && !failed ? (
    <img className="admin-avatar" src={member.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  ) : (
    <span className="admin-avatar" aria-hidden="true">{Array.from(member.displayName)[0] ?? '?'}</span>
  );
}

function InviteCodeBox({
  code,
  testId,
}: {
  code: string;
  testId: string;
}) {
  const [copyStatus, setCopyStatus] = useState('');

  async function copyCode() {
    setCopyStatus('');
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('clipboard unavailable');
      }
      await navigator.clipboard.writeText(code);
      setCopyStatus('招待コードをコピーしました。');
    } catch {
      setCopyStatus('コピーできないため、表示された招待コードを手動で選択してください。');
    }
  }

  return (
    <div className="invite-code-panel" role="region" aria-label="発行された招待コード">
      <p className="invite-code-warning">
        この招待コードはこの画面を離れると再表示できません。紛失した場合は団体管理画面から再発行できます。
      </p>
      <div className="invite-code-row">
        <code className="invite-code-box" data-testid={testId}>{code}</code>
        <button type="button" onClick={copyCode}>招待コードをコピー</button>
      </div>
      {copyStatus && <p role="status">{copyStatus}</p>}
    </div>
  );
}

export function CreateOrganization<TProfile>({
  request,
  created,
  open,
  back,
}: {
  request: RequestFn;
  created: (org: OrganizationMembership, profile: TProfile) => void;
  open: (destination: string) => void;
  back: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ organization: OrganizationMembership; inviteCode: string } | null>(null);

  const trimmedName = name.trim();
  const trimmedDescription = description.trim();
  const nameLength = Array.from(trimmedName).length;
  const descriptionLength = Array.from(trimmedDescription).length;
  const invalid = nameLength < 1 || nameLength > 100 || descriptionLength > 500;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || invalid) return;
    setBusy(true);
    setError('');
    try {
      const response = await request('/api/v1/account/organizations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmedName, description: trimmedDescription }),
      });
      const payload = await readJson<{
        organization: OrganizationMembership;
        profile: TProfile;
        inviteCode: string;
      }>(response, '団体を作成できませんでした。');
      created(payload.organization, payload.profile);
      setResult({ organization: payload.organization, inviteCode: payload.inviteCode });
    } catch (reason) {
      setError(
        reason instanceof TypeError
          ? '接続を確認できませんでした。再試行してください。'
          : reason instanceof Error
            ? reason.message
            : '団体を作成できませんでした。'
      );
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <section>
        <h1>団体を作成しました</h1>
        <p>
          <strong>{result.organization.name}</strong> の作成者・管理者として参加しました。
        </p>
        <InviteCodeBox code={result.inviteCode} testId="issued-invite-code" />
        <div className="admin-actions">
          <button type="button" onClick={() => open(`/orgs/${result.organization.id}/profile/setup`)}>
            団体プロフィールを確認して進む
          </button>
          <button type="button" onClick={() => open(`/orgs/${result.organization.id}/home`)}>
            団体のホームを開く
          </button>
        </div>
      </section>
    );
  }

  return (
    <section>
      <h1>団体を作成</h1>
      <p>新しい団体を作成し、招待コードを発行します。全体プロフィールをひな形に団体プロフィールを作成します。</p>
      <form onSubmit={submit}>
        <label>
          団体名（必須）
          <input required aria-describedby="organization-name-count"
            value={name} onChange={event => setName(event.target.value)} disabled={busy} />
        </label>
        <p id="organization-name-count">{nameLength} / 100文字</p>
        <label>
          説明（任意）
          <textarea aria-describedby="organization-description-count"
            value={description} onChange={event => setDescription(event.target.value)} disabled={busy} />
        </label>
        <p id="organization-description-count">{descriptionLength} / 500文字</p>
        {error && <p role="alert">{error}</p>}
        <div className="admin-actions">
          <button disabled={busy || invalid}>{busy ? '作成中…' : '団体を作成'}</button>
          <button type="button" disabled={busy} onClick={back}>一覧に戻る</button>
        </div>
      </form>
    </section>
  );
}

export function OrganizationAdminPage({
  api,
  back,
  changed,
  onDirtyChange,
}: {
  api: OrganizationAdminApi;
  back: () => void;
  changed?: (organization: OrganizationIdentity) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [data, setData] = useState<OrganizationAdministration | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [rotatedCode, setRotatedCode] = useState('');
  const [actionError, setActionError] = useState('');
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    api
      .getAdministration()
      .then(result => {
        if (!cancelled) {
          setData(result);
        }
      })
      .catch(reason => {
        if (!cancelled) {
          setLoadError(reason instanceof Error ? reason.message : '団体管理画面を開けませんでした。');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api, loadAttempt]);

  async function handleRotateInviteCode() {
    if (rotating) return;
    setRotating(true);
    setActionError('');
    try {
      const result = await api.rotateInviteCode();
      setRotatedCode(result.inviteCode);
      setConfirmRotate(false);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : '招待コードを再発行できませんでした。');
    } finally {
      setRotating(false);
    }
  }

  async function handleToggleAdmin(member: AdminMember) {
    if (updatingMemberId !== null || member.isOwner) return;
    setUpdatingMemberId(member.id);
    setActionError('');
    try {
      const updated = await api.setAdministrator(member.id, member.role !== 'admin');
      setData(current =>
        current
          ? {
              ...current,
              members: current.members.map(item => (item.id === updated.id ? updated : item)),
            }
          : current
      );
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : '管理者権限を更新できませんでした。');
    } finally {
      setUpdatingMemberId(null);
    }
  }

  if (loading) {
    return <p role="status">団体管理情報を読み込んでいます…</p>;
  }

  if (loadError || !data) {
    return (
      <section className="admin-section">
        <h1>団体管理</h1>
        <p role="alert">{loadError || '団体管理画面を開けませんでした。'}</p>
        <button type="button" onClick={() => {
          setLoading(true);
          setLoadAttempt(value => value + 1);
        }}>再試行</button>
        <button type="button" onClick={back}>ホームに戻る</button>
      </section>
    );
  }

  return (
    <section className="admin-section">
      <h1>団体管理: {data.organization.name}</h1>
      {actionError && <p role="alert">{actionError}</p>}
      {data.canEditProfile && <OrganizationProfileEditor key={data.organization.id} api={api}
        organization={data.organization} onDirtyChange={onDirtyChange} changed={organization => {
          setData(current => current && { ...current, organization });
          changed?.(organization);
        }} />}

      {data.canRotateInviteCode && (
        <div className="admin-card">
          <h2>招待コードの管理</h2>
          <p>
            現在の招待コードは暗号化ハッシュのみ保存しているため再表示できません。再発行すると以前の招待コードはすぐに無効になります。
          </p>
          {!confirmRotate ? (
            <div className="admin-actions">
              <button type="button" onClick={() => setConfirmRotate(true)} disabled={rotating}>
                招待コードを再発行
              </button>
            </div>
          ) : (
            <div className="admin-confirm" role="region" aria-label="招待コード再発行の確認">
              <p>新しい招待コードを発行すると、以前の招待コードでは参加できなくなります。続けますか？</p>
              <div className="admin-actions">
                <button type="button" onClick={handleRotateInviteCode} disabled={rotating}>
                  {rotating ? '再発行中…' : '新しいコードを発行する'}
                </button>
                <button type="button" onClick={() => setConfirmRotate(false)} disabled={rotating}>
                  キャンセル
                </button>
              </div>
            </div>
          )}
          {rotatedCode && <InviteCodeBox code={rotatedCode} testId="rotated-invite-code" />}
        </div>
      )}

      <div className="admin-card">
        <h2>メンバーと管理者</h2>
        <p>
          {data.canManageAdministrators
            ? '作成者として、同団体メンバーの管理者指定と解除を行えます。指定管理者は団体プロフィール・アイコンと招待コードを管理できます。'
            : '管理者の指定・解除は団体の作成者のみ操作できます。'}
        </p>
        <ul className="admin-member-list">
          {data.members.map(member => (
            <li key={member.id} className="admin-member-row">
              <div className="admin-member-info">
                <AdminAvatar member={member} />
                <span>{member.displayName}</span>
                <span className="role-badge">
                  {member.isOwner ? '作成者' : member.role === 'admin' ? '管理者' : 'メンバー'}
                </span>
              </div>
              {data.canManageAdministrators && (
                <div className="admin-member-control">
                  {member.isOwner ? (
                    <span className="owner-fixed-note">作成者（解除不可）</span>
                  ) : (
                    <button
                      type="button"
                      disabled={updatingMemberId !== null}
                      onClick={() => handleToggleAdmin(member)}
                    >
                      {updatingMemberId === member.id
                        ? '更新中…'
                        : member.role === 'admin'
                          ? '管理者を解除'
                          : '管理者に指定'}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
