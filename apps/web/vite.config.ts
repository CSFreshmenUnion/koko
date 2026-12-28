import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveTeamWebEnv } from './teamEnv';

const appRoot = dirname(fileURLToPath(import.meta.url));
const sharedWebEnvPath = resolve(appRoot, '../../.env.team-test/web.env');

export default defineConfig(({ mode }) => {
  const localEnv = {
    ...loadEnv(mode, appRoot, 'VITE_'),
    ...loadEnv(mode, appRoot, 'API_PROXY_TARGET'),
  };
  const sharedEnv = existsSync(sharedWebEnvPath)
    ? parseEnv(readFileSync(sharedWebEnvPath, 'utf8'))
    : {};
  Object.assign(process.env, resolveTeamWebEnv(localEnv, sharedEnv, process.env));

  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 47310,
      fs: {
        strict: true,
        // A custom deny list replaces Vite's defaults. Keep those protections
        // and also block every file below private .env* directories.
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.env*/**'],
      },
      proxy: {
        '/api': { target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:47311', changeOrigin: true },
      },
    },
    preview: { host: '0.0.0.0' },
  };
});
