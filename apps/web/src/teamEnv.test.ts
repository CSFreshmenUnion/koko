import { expect, it } from 'vitest';
import { resolveTeamWebEnv } from '../teamEnv';

it('uses team web settings as fallbacks without exposing database settings', () => {
  expect(resolveTeamWebEnv(
    { VITE_SUPABASE_URL: 'local-url' },
    {
      VITE_SUPABASE_URL: 'shared-url',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'shared-public-key',
      VITE_DEV_PASSWORD_LOGIN: 'true',
      API_PROXY_TARGET: 'http://api:47311',
      DATABASE_URL: 'must-not-be-exposed',
    },
    {},
  )).toEqual({
    VITE_SUPABASE_URL: 'local-url',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'shared-public-key',
    VITE_DEV_PASSWORD_LOGIN: 'true',
    API_PROXY_TARGET: 'http://api:47311',
  });
});

it('preserves process environment overrides over local and shared settings', () => {
  expect(resolveTeamWebEnv(
    { VITE_SUPABASE_URL: 'local-url' },
    { VITE_SUPABASE_URL: 'shared-url' },
    { VITE_SUPABASE_URL: 'process-url' },
  )).toEqual({ VITE_SUPABASE_URL: 'process-url' });
});
