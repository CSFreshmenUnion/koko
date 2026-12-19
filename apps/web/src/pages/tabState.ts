const prefix = 'logeek.tab.';
type Entry = { query?: string; open?: string | null; topic?: string; filter?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function currentEntryKey() {
  const state: unknown = history.state;
  return isRecord(state) && typeof state.tabEntry === 'string' ? state.tabEntry : null;
}

// Only an opaque reference lives in browser history. Logout can erase even older entries.
export function readEntry(scope?: string): Entry {
  const key = currentEntryKey();
  if (!key) return {};
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(prefix + (scope ?? 'preview') + '.' + key) ?? 'null');
    if (!isRecord(data)) return {};
    return {
      ...(typeof data.query === 'string' && { query: data.query }),
      ...((data.filter === 'active' || data.filter === 'solo') && { filter: data.filter }),
      ...((typeof data.open === 'string' || data.open === null) && { open: data.open }),
      ...(typeof data.topic === 'string' && { topic: data.topic }),
    };
  } catch { return {}; }
}

export function updateEntry(scope: string | undefined, changes: Entry) {
  try {
    const state: unknown = history.state;
    const base = isRecord(state) ? state : {};
    const key = currentEntryKey() ?? crypto.randomUUID();
    if (!currentEntryKey()) history.replaceState({ ...base, tabEntry: key }, '');
    sessionStorage.setItem(prefix + (scope ?? 'preview') + '.' + key, JSON.stringify({ ...readEntry(scope), ...changes }));
  } catch { /* Storage is optional. */ }
}

export function clearTabState() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(prefix) || key === 'logeek.bubbles.paused' || key.startsWith('logeek.bubbles.paused.')) {
        sessionStorage.removeItem(key);
      }
    }
  } catch { /* Storage is optional. */ }
  try {
    for (const key of Object.keys(localStorage)) {
      if (key === 'logeek.home.view' || key.startsWith('logeek.home.view.')) localStorage.removeItem(key);
    }
  } catch { /* Storage is optional. */ }
}
