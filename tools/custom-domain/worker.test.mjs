import assert from 'node:assert/strict';
import {test} from 'node:test';
import worker from './worker.js';

test('serves the latest published assets without forwarding private headers', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url.origin, 'https://vladimirpetkovic.github.io');
    assert.equal(url.pathname, '/audiograph/pro/scenes/web.ag');
    assert.equal(url.searchParams.get('v'), 'latest');
    assert.ok(url.searchParams.has('__audiograph_refresh'));
    assert.equal(options.headers.get('Cookie'), null);
    assert.equal(options.headers.get('Authorization'), null);
    assert.equal(options.headers.get('Range'), 'bytes=0-99');
    return new Response('scene', {status: 206, headers: {'Content-Range': 'bytes 0-99/1000'}});
  };
  try {
    const result = await worker.fetch(new Request(
      'https://vladimirpetkovic.com/audiograph/pro/scenes/web.ag?v=latest',
      {headers: {Cookie: 'private', Authorization: 'private', Range: 'bytes=0-99'}},
    ));
    assert.equal(result.status, 206);
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
    assert.equal(result.headers.get('Content-Range'), 'bytes 0-99/1000');
    assert.equal(await result.text(), 'scene');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('keeps redirects on the custom domain and preserves origin errors', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(null, {
      status: 301, headers: {Location: 'https://vladimirpetkovic.github.io/audiograph/pro/'},
    });
    const request = new Request('https://vladimirpetkovic.com/audiograph/pro');
    const redirect = await worker.fetch(request);
    assert.equal(redirect.headers.get('Location'), 'https://vladimirpetkovic.com/audiograph/pro/');
    globalThis.fetch = async () => new Response('missing', {status: 404});
    const missing = await worker.fetch(request);
    assert.equal(missing.status, 404);
    assert.equal(await missing.text(), 'missing');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('does not serve other website paths or accept write requests', async () => {
  assert.equal((await worker.fetch(new Request('https://vladimirpetkovic.com/art/'))).status, 404);
  assert.equal((await worker.fetch(new Request(
    'https://vladimirpetkovic.com/audiograph/pro/', {method: 'POST'},
  ))).status, 405);
});
