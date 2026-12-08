import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../../src/worker/index.ts', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { default: worker } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const credentials = { PUBLISH_ADMIN_KEY: 'test-admin', INSTAGRAM_ACCESS_TOKEN: 'test-token', INSTAGRAM_USER_ID: '12345' };
const reply = (value, status = 200) => Response.json(value, { status });
const request = (path, env = {}, body) => worker.fetch(new Request(`https://publisher.test/api/publisher/instagram/${path}`, {
  method: body ? 'POST' : 'GET',
  headers: { 'X-Publisher-Key': 'test-admin', 'Content-Type': 'application/json' },
  ...(body ? { body: JSON.stringify(body) } : {}),
}), { ...credentials, ...env });

test('legacy status keeps the existing Instagram endpoint', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).origin + new URL(url).pathname, 'https://graph.instagram.com/v24.0/me');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    return reply({ id: '12345', username: 'test-account' });
  });
  assert.equal((await (await request('status')).json()).authorized, true);
});

test('Unified status uses the Instagram account, rejects a mismatched identity', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).origin + new URL(url).pathname, 'https://graph.facebook.com/v27.0/12345');
    return reply({ id: 'system-user-id' });
  });
  const result = await (await request('status', { INSTAGRAM_LOGIN_MODE: 'unified' })).json();
  assert.equal(result.authorized, false);
  assert.equal(result.idMatches, false);
});

test('expired token is reported without exposing credential-like text', async (t) => {
  const secret = 'x'.repeat(80);
  t.mock.method(globalThis, 'fetch', async () => reply({ error: { code: 190, message: `Expired ${secret}` } }, 401));
  const response = await request('status', { INSTAGRAM_LOGIN_MODE: 'unified' });
  const result = await response.json();
  assert.equal(response.status, 502);
  assert.equal(result.authorized, false);
  assert.equal(result.metaErrorCode, 190);
  assert.equal(JSON.stringify(result).includes(secret), false);
});

test('invalid mode makes no request to a fallback provider', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', () => { throw new Error('Must not call'); });
  assert.equal((await request('status', { INSTAGRAM_LOGIN_MODE: 'typo' })).status, 502);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('Unified daily publication checks the account and sends all eight cards through Facebook Graph', async (t) => {
  const calls = [];
  const written = new Map();
  let mediaCount = 0;
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    calls.push({ path: url.pathname, method: options.method || 'GET' });
    assert.equal(url.origin, 'https://graph.facebook.com');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.equal(url.searchParams.has('access_token'), false);
    if (options.method === 'POST') {
      assert.match(url.pathname, /^\/v27\.0\/12345\/media(?:_publish)?$/);
      if (url.pathname.endsWith('/media_publish')) return reply({ id: 'published-media' });
      return reply({ id: `container-${++mediaCount}` });
    }
    if (url.pathname === '/v27.0/12345/media') return reply({ data: [] });
    assert.match(url.pathname, /^\/v27\.0\/container-\d+$/);
    return reply({ status_code: 'FINISHED' });
  });
  const env = {
    INSTAGRAM_LOGIN_MODE: 'unified',
    INSTAGRAM_MEDIA: {
      get: async (key) => key.endsWith('/manifest.json') ? { json: async () => ({ edition: '2026-12-08', caption: 'Test caption', approved: true }) } : null,
      head: async (key) => key.endsWith('.png') ? {} : written.get(key) || null,
      put: async (key, value) => written.set(key, JSON.parse(value)),
    },
  };
  const result = await (await request('publish/2026-12-08', env, {})).json();
  assert.equal(result.published, true);
  assert.equal(mediaCount, 9); // Eight children plus the carousel.
  assert.deepEqual(calls[0], { path: '/v27.0/12345/media', method: 'GET' });
  assert.equal(written.get('2026-12-08/published.json').mediaId, 'published-media');
});

test('Unified duplicate detection blocks publication before any media is created', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    calls.push(options.method || 'GET');
    assert.equal(new URL(input).pathname, '/v27.0/12345/media');
    return reply({ data: [{ caption: 'Test caption', timestamp: '2026-12-08T10:00:00Z' }] });
  });
  const response = await request('publish/2026-12-08', {
    INSTAGRAM_LOGIN_MODE: 'unified',
    INSTAGRAM_MEDIA: {
      get: async (key) => key.endsWith('/manifest.json') ? { json: async () => ({ edition: '2026-12-08', caption: 'Test caption', approved: true }) } : null,
      head: async () => ({}),
      put: async () => { throw new Error('Must not write'); },
    },
  }, {});
  assert.equal(response.status, 409);
  assert.match((await response.json()).reason, /already exists/);
  assert.deepEqual(calls, ['GET']);
});
