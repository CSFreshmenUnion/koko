import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark' | 'dopagaki';
const themeKey = 'koko-theme';
const effectsKey = 'koko-effects';
const root = document.documentElement;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function currentTheme(): Theme {
  const value = root.dataset.theme;
  return value === 'dark' || value === 'dopagaki' ? value : 'light';
}

export function useAppearance() {
  const theme = useSyncExternalStore(subscribe, currentTheme);
  const effects = useSyncExternalStore(subscribe, () => root.dataset.effects !== 'off');
  return { theme, effects };
}

function apply(key: string, value: string | null) {
  if (key === themeKey) {
    root.dataset.theme = value === 'dark' || value === 'dopagaki' ? value : 'light';
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content',
      currentTheme() === 'light' ? '#ffffff' : '#0f172a');
  } else if (key === effectsKey) {
    root.dataset.effects = value === 'off' ? 'off' : 'on';
  } else return;
  document.querySelectorAll('.orb-effect').forEach(node => node.remove());
  listeners.forEach(listener => listener());
}

function save(key: string, value: string) {
  apply(key, value);
  try { localStorage.setItem(key, value); return true; }
  catch { return false; }
}
export const setTheme = (theme: Theme) => save(themeKey, theme);
export const setEffects = (enabled: boolean) => save(effectsKey, enabled ? 'on' : 'off');

export function syncAppearance() {
  const visibility = () => { root.toggleAttribute('data-inactive', document.hidden); };
  visibility();
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('storage', e => {
    if (e.key === null) { apply(themeKey, null); apply(effectsKey, null); }
    else apply(e.key, e.newValue);
  });
}
