import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import worker from '../deploy/cloudflare/worker.mjs';

afterEach(() => mock.restoreAll());

test('serves application routes with the asset binding', async () => {
  const request = new Request('https://koko.example/login');
  const env = { ASSETS: { fetch: mock.fn(async incoming => {
    assert.equal(incoming, request);
    return new Response('application');
  }) } };
  assert.equal(await (await worker.fetch(request, env)).text(), 'application');
});

test('forwards API method, query, body and bearer without following redirects', async () => {
  mock.method(globalThis, 'fetch', async (request, options) => {
    assert.equal(request.url, 'https://api.example/api/v1/posts?tag=photo');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.get('Authorization'), 'Bearer fictional-token');
    assert.equal(await request.text(), '{"body":"test"}');
    assert.equal(options.redirect, 'manual');
    return new Response('{"id":"test"}', { status: 201 });
  });
  const result = await worker.fetch(new Request('https://koko.example/api/v1/posts?tag=photo', {
    method: 'POST',
    headers: { Authorization: 'Bearer fictional-token' },
    body: '{"body":"test"}',
  }), { API_ORIGIN: 'https://api.example' });
  assert.equal(result.status, 201);
  assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(result.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.deepEqual(await result.json(), { id: 'test' });
});

test('preserves authentication failures from the API', async () => {
  mock.method(globalThis, 'fetch', async () => Response.json({ error: { code: 'UNAUTHORIZED' } }, { status: 401 }));
  const response = await worker.fetch(new Request('https://koko.example/api/v1/posts'), { API_ORIGIN: 'https://api.example' });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, 'UNAUTHORIZED');
});

test('returns JSON 503 instead of the SPA when the API is unavailable', async () => {
  mock.method(globalThis, 'fetch', async () => { throw new Error('fictional connection failure'); });
  const response = await worker.fetch(new Request('https://koko.example/api/ready'), { API_ORIGIN: 'https://api.example' });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'SERVICE_UNAVAILABLE');
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
});
