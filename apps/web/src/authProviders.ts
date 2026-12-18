import type { Provider } from '@supabase/supabase-js';

// Supabase側で資格情報とcallbackを設定済みの方式だけを VITE_AUTH_PROVIDERS に並べる。
// 値は公開して問題ない方式名だけで、Client SecretなどはSupabaseの管理画面にだけ置く。
export const providerCatalog = [
  { id: 'google', label: 'Google' },
  { id: 'discord', label: 'Discord' },
  { id: 'github', label: 'GitHub' },
  { id: 'slack_oidc', label: 'Slack' },
] as const satisfies readonly { id: Provider; label: string }[];

export type AuthProvider = (typeof providerCatalog)[number];

// 未指定のときは従来どおりGoogleだけを出す。未知の名前や重複は無視する。
export function enabledProviders(raw: string | undefined = import.meta.env.VITE_AUTH_PROVIDERS): AuthProvider[] {
  if (raw === undefined) return providerCatalog.filter(provider => provider.id === 'google');
  const wanted = new Set(raw.split(',').map(name => name.trim().toLowerCase()).filter(Boolean));
  return providerCatalog.filter(provider => wanted.has(provider.id));
}
