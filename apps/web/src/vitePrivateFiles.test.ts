// @vitest-environment node
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createServer as createHttpServer, type Server } from 'node:http';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, isFileServingAllowed, normalizePath, type ViteDevServer } from 'vite';

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const marker = 'NON_SECRET_VITE_SECURITY_TEST_CONTENT';
let fixture: string;
let vite: ViteDevServer | undefined;
let backend: Server | undefined;
let baseUrl: string;
const paths = ['accounts.json', 'team.env', 'nested/snapshot.dump', 'nested/team-share.zip'];

beforeAll(async () => {
  // A unique ignored directory; never read, overwrite or request actual credentials.
  fixture = await mkdtemp(join(workspaceRoot, '.env.vite-security-test-'));
  for (const path of paths) {
    const target = join(fixture, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, marker);
  }
  backend = createHttpServer((_request, response) => {
    response.writeHead(401, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: { code: 'UNAUTHENTICATED' } }));
  });
  await new Promise<void>((resolveListen, reject) => {
    backend!.once('error', reject);
    backend!.listen(0, '127.0.0.1', resolveListen);
  });
  const backendAddress = backend.address();
  if (!backendAddress || typeof backendAddress === 'string') throw new Error('No backend port');
  vite = await createServer({
    root: join(workspaceRoot, 'apps/web'),
    configFile: join(workspaceRoot, 'apps/web/vite.config.ts'),
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: {
      host: '127.0.0.1', port: 0, watch: null, preTransformRequests: false,
      proxy: { '/api': { target: `http://127.0.0.1:${backendAddress.port}`, changeOrigin: true } },
    },
  });
  await vite.listen();
  const address = vite.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('No Vite port');
  baseUrl = `http://127.0.0.1:${address.port}`;
}, 30_000);

afterAll(async () => {
  try {
    await vite?.close();
  } finally {
    try {
      if (backend) await new Promise<void>((done, reject) => backend!.close(error => error ? reject(error) : done()));
    } finally {
      if (fixture) {
        const target = resolve(fixture);
        if (dirname(target) !== workspaceRoot || !target.startsWith(workspaceRoot + sep + '.env.vite-security-test-')) {
          throw new Error('Refusing to remove an unexpected fixture directory');
        }
        await rm(target, { recursive: true });
      }
    }
  }
});

it.each(paths)('rejects HTTP access to a private directory file: %s', async path => {
  const url = `${baseUrl}/@fs/${normalizePath(join(fixture, path))}`;
  const response = await fetch(url);
  expect(response.status).toBe(403);
  expect(await response.text()).not.toContain(marker);
});

it.each(['?raw', '?url', '?raw&import'])('rejects private module requests with query parameters: %s', async query => {
  const response = await fetch(`${baseUrl}/@fs/${normalizePath(join(fixture, 'accounts.json'))}${query}`);
  expect(response.status).toBe(403);
  expect(await response.text()).not.toContain(marker);
});

it('denies actual private directory paths without requesting their contents', () => {
  for (const path of ['.env.team-test/accounts.json', '.env.team-test/team.env', '.env.team-test/team-share.zip', '.env.cloud-backup/example.dump']) {
    expect(isFileServingAllowed(vite!.config, normalizePath(join(workspaceRoot, path)))).toBe(false);
  }
});

it('preserves the default environment, certificate and Git metadata restrictions', () => {
  for (const path of ['.env', '.env.local', 'secret.pem', 'secret.crt', '.git/config']) {
    expect(isFileServingAllowed(vite!.config, normalizePath(join(workspaceRoot, path)))).toBe(false);
  }
});

it('continues to serve the normal application and a source module', async () => {
  const page = await fetch(baseUrl);
  expect(page.status).toBe(200);
  expect(await page.text()).toContain('/src/main.tsx');
  const source = await fetch(`${baseUrl}/src/main.tsx`);
  expect(source.status).toBe(200);
});

it('keeps API proxy authentication responses intact', async () => {
  const response = await fetch(`${baseUrl}/api/v1/posts`);
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: { code: 'UNAUTHENTICATED' } });
});
