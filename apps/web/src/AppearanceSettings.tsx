import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { setEffects, setTheme, useAppearance } from './appearance';

const choices = [
  ['light', 'ライトモード', '白とパステルの軽やかな配色'],
  ['dark', 'ダークモード', '深いネイビーと淡く光る泡'],
  ['dopagaki', 'ドパガキモード', '虹色に輝く泡と流れる光'],
] as const;

export function AppearanceSettings() {
  const { theme, effects } = useAppearance();
  const name = useId();
  const [saved, setSaved] = useState(true);
  return <div className="appearance">
    <h2>外観設定</h2>
    <fieldset>
      <legend>テーマ設定</legend>
      {choices.map(([id, title, description]) => <label key={id} className="theme-choice">
        <input type="radio" name={name} value={id} checked={theme === id} aria-label={title}
          onChange={() => setSaved(setTheme(id))} />
        <span className={'theme-preview ' + id} aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
            {id === 'light' ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>
              : id === 'dark' ? <path d="M19 16A9 9 0 0 1 9 3a9.3 9.3 0 1 0 10 13Z"/>
              : <><path stroke="#ff7996" d="M2 17a10 10 0 0 1 20 0"/><path stroke="#ffe568" d="M5 17a7 7 0 0 1 14 0"/><path stroke="#5fffea" d="M8 17a4 4 0 0 1 8 0"/></>}
          </svg>
        </span>
        <span><strong>{title}</strong><small>{description}</small></span>
        <b aria-hidden="true">{theme === id && '✓'}</b>
      </label>)}
    </fieldset>
    <label className="effects-toggle"><input type="checkbox" checked={effects}
      onChange={e => setSaved(setEffects(e.target.checked))} />テーマのアニメーション</label>
    <small>泡の浮遊はホームで個別に停止できます。</small>
    {!saved && <p role="status">保存できないため、このページでのみ反映します。</p>}
  </div>;
}

export function AppearanceButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="appearance-open" aria-label="外観設定" title="外観設定"
      aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 2a10 10 0 1 0 0 20c4 0 1-5 5-5 7 0 7-15-5-15Z"/>
        <circle cx="7" cy="12" r="1"/><circle cx="11" cy="7" r="1"/><circle cx="17" cy="9" r="1"/>
      </svg>
      <span className="sidebar-text">外観設定</span>
    </button>
    {createPortal(<dialog ref={dialog} className="appearance-dialog" aria-label="外観設定"
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <div>
        <button type="button" className="appearance-close" aria-label="外観設定を閉じる"
          onClick={() => dialog.current?.close()}>×</button>
        <AppearanceSettings />
      </div>
    </dialog>, document.body)}
  </>;
}
