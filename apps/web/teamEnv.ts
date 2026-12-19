const webEnvironmentKeys = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_DEV_PASSWORD_LOGIN',
  'VITE_AUTH_PROVIDERS',
  'API_PROXY_TARGET',
] as const;

export function resolveTeamWebEnv(
  localEnv: Record<string, string | undefined>,
  sharedEnv: Record<string, string | undefined>,
  processEnv: Record<string, string | undefined>,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  for (const key of webEnvironmentKeys) {
    const value = processEnv[key] ?? localEnv[key] ?? sharedEnv[key];
    if (value !== undefined) resolved[key] = value;
  }
  return resolved;
}
