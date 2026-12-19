import { createContext, useContext, useEffect, useState } from 'react';

// 下書きは「利用者ID:団体ID」ごとに分け、別の人や別の団体の画面に出さない。
export const DraftScope = createContext<string | null>(null);

export type DraftFields = { body: string; title: string; tags: string };

const prefix = 'logeek.draft.';
const delay = 400;
let generation = 0;

function store(): Storage | null {
  try { return window.localStorage; }
  catch { return null; }
}

function isEmpty(fields: DraftFields) {
  return !fields.body.trim() && !fields.title.trim() && !fields.tags.trim();
}

function read(key: string | null): DraftFields | null {
  if (!key) return null;
  try {
    const value: unknown = JSON.parse(store()?.getItem(key) ?? 'null');
    if (!value || typeof value !== 'object') return null;
    const { body, title, tags } = value as Record<string, unknown>;
    return typeof body === 'string' && typeof title === 'string' && typeof tags === 'string' ? { body, title, tags } : null;
  } catch { return null; }
}

function remove(key: string | null) {
  if (!key) return;
  try { store()?.removeItem(key); }
  catch { /* 保存できない環境でも入力は続けられる。 */ }
}

// ログアウト時に呼び、共有端末へ書きかけの内容を残さない。
export function clearDrafts() {
  generation++;
  const storage = store();
  if (!storage) return;
  try {
    for (const key of Object.keys(storage)) if (key.startsWith(prefix)) storage.removeItem(key);
  } catch { /* 同上 */ }
}

// name が null（編集中など）のときは保存しない。
export function useDraft(name: string | null, initial: DraftFields) {
  const scope = useContext(DraftScope);
  const key = scope && name ? prefix + scope + '.' + name : null;
  const [fields, setFields] = useState(() => read(key) ?? initial);
  const [restored] = useState(() => Boolean(read(key)));
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!key) return;
    const active = generation;
    setSaved(false);
    const timer = window.setTimeout(() => {
      if (active !== generation) return;
      if (isEmpty(fields)) return remove(key);
      try {
        store()?.setItem(key, JSON.stringify(fields));
        setSaved(true);
      } catch { /* 容量不足などでは保存表示を出さない。 */ }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [key, fields]);

  return {
    fields,
    restored,
    saved: Boolean(key) && saved && !isEmpty(fields),
    empty: isEmpty(fields),
    update: (changes: Partial<DraftFields>) => setFields(old => ({ ...old, ...changes })),
    reset: () => {
      remove(key);
      setSaved(false);
      setFields({ body: '', title: '', tags: '' });
    },
  };
}
