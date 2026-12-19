import { useEffect, useRef, useState, type FormEvent } from 'react';
import OrganizationIcon, { type OrganizationIdentity } from './OrganizationIcon';
import type { OrganizationAdminApi } from './OrganizationAdmin';

export default function OrganizationProfileEditor({ api, organization, changed, onDirtyChange }: {
  api: OrganizationAdminApi; organization: OrganizationIdentity;
  changed: (organization: OrganizationIdentity) => void; onDirtyChange?: (dirty: boolean) => void;
}) {
  const [saved, setSaved] = useState(organization);
  const [name, setName] = useState(organization.name), [description, setDescription] = useState(organization.description ?? '');
  const [file, setFile] = useState<File | null>(null), [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const pending = useRef(false), input = useRef<HTMLInputElement>(null);
  const dirty = name !== saved.name || description !== (saved.description ?? '') || Boolean(file);
  const nameLength = Array.from(name.trim()).length, descriptionLength = Array.from(description.trim()).length;
  const invalid = nameLength < 1 || nameLength > 100 || descriptionLength > 500;
  useEffect(() => { onDirtyChange?.(dirty); return () => onDirtyChange?.(false); }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!file || !URL.createObjectURL) { setPreview(''); return; }
    const source = URL.createObjectURL(file); setPreview(source);
    return () => URL.revokeObjectURL(source);
  }, [file]);
  function clearFile() { setFile(null); if (input.current) input.current.value = ''; }
  async function perform(action: () => Promise<OrganizationIdentity>, profile: boolean) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const result = await action(); setSaved(result); changed(result);
      if (profile) { setName(result.name); setDescription(result.description ?? ''); }
      else clearFile();
      setNotice(profile ? '団体プロフィールを保存しました。' : '団体アイコンを更新しました。');
    } catch (reason) { setError(reason instanceof Error ? reason.message : '保存できませんでした。再試行してください。'); }
    finally { pending.current = false; setBusy(false); }
  }
  function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (invalid || busy) return;
    void perform(() => api.updateProfile({ name: name.trim(), description: description.trim() }), true);
  }
  function chooseFile(selected?: File) {
    setError(''); setNotice('');
    if (!selected) { clearFile(); return; }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(selected.type)) { clearFile(); setError('PNG・JPEG・WebPの画像を選んでください。'); return; }
    if (selected.size > 2 * 1024 * 1024) { clearFile(); setError('画像は2MB以内にしてください。'); return; }
    setFile(selected);
  }
  return <div className="admin-card organization-profile-editor">
    <h2>団体プロフィールとアイコン</h2>
    <p>作成者と指定管理者が変更できます。所属メンバーに表示される団体の情報です。</p>
    <form onSubmit={saveProfile}>
      <label htmlFor="edit-org-name">団体名</label>
      <input id="edit-org-name" required aria-describedby="edit-org-name-count" value={name} disabled={busy}
        onChange={event => setName(event.target.value)} />
      <p id="edit-org-name-count">{nameLength} / 100文字</p>
      <label htmlFor="edit-org-description">団体紹介</label>
      <textarea id="edit-org-description" aria-describedby="edit-org-description-count" value={description} disabled={busy}
        onChange={event => setDescription(event.target.value)} />
      <p id="edit-org-description-count">{descriptionLength} / 500文字</p>
      <button disabled={busy || invalid}>基本情報を保存</button>
      <button type="button" disabled={busy} onClick={() => { setName(saved.name); setDescription(saved.description ?? ''); clearFile(); setError(''); setNotice(''); }}>変更を取り消す</button>
    </form>
    <h3>団体アイコン</h3>
    <div className="organization-icon-preview" aria-label="団体アイコンのプレビュー">
      {preview ? <img className="organization-icon" src={preview} alt="選択した団体アイコン" /> : <OrganizationIcon organization={{ ...saved, name }} />}
    </div>
    <label htmlFor="edit-org-icon">アイコン画像</label>
    <input id="edit-org-icon" ref={input} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
      aria-describedby="org-icon-help" onChange={event => chooseFile(event.target.files?.[0])} />
    <p id="org-icon-help">PNG・JPEG・WebP、2MBまで。縦横4096px以内の画像を選んでください。</p>
    {file && <p className="organization-file-name">選択中：{file.name}</p>}
    <div className="admin-actions">
      <button type="button" disabled={busy || !file} onClick={() => file && void perform(() => api.uploadIcon(file), false)}>アイコンをアップロード</button>
      <button type="button" disabled={busy || (!file && !saved.iconVersion)} onClick={() => {
        if (!saved.iconVersion) { clearFile(); return; }
        void perform(() => api.removeIcon(), false);
      }}>標準アイコンに戻す</button>
    </div>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </div>;
}
