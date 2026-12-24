import test from 'node:test';
import assert from 'node:assert/strict';
import { readText, pageText, TEXT_MOST } from '../../src/backend/pageText.js';

function served(chunks, headers = {}) {
  const seen = { reads: 0, cancelled: false };
  const list = Array.isArray(chunks) ? chunks : null;
  let i = 0;
  const body = {
    getReader: () => ({
      read: async () => {
        const n = list ? list.length : chunks.count;
        if (i >= n) return { done: true };
        seen.reads++;
        const value = list ? list[i] : chunks.make(i);
        i++;
        return { done: false, value };
      },
      cancel: async () => {
        seen.cancelled = true;
      },
    }),
    cancel: async () => {
      seen.cancelled = true;
    },
  };
  const h = new Headers(headers);
  return { seen, res: { ok: true, status: 200, headers: h, body } };
}
const enc = (s) => new TextEncoder().encode(s);
const fetchOf = (res) => async () => res;

test('a page is read in parts, whole, as it was sent', async () => {
  const { res, seen } = served(
    [enc('<!doctype html><title>Plumb</title>'), enc('<p>caf'), enc('é</p>')],
    { 'content-type': 'text/html' },
  );
  assert.equal(
    await readText('u', { fetch: fetchOf(res) }),
    '<!doctype html><title>Plumb</title><p>café</p>',
  );
  assert.equal(seen.cancelled, false);
  const whole = {
    ok: true,
    headers: new Headers({ 'content-type': 'application/json' }),
    body: null,
    text: async () => '{"a":1}',
  };
  assert.equal(await readText('u', { fetch: fetchOf(whole) }), '{"a":1}');
  await assert.rejects(
    readText('u', {
      fetch: fetchOf({ ok: false, status: 404, headers: new Headers() }),
    }),
  );
});

test('a 1.6 GB video named as the page is stopped by its length or its type, nothing read', async () => {
  const big = served(
    { count: 800, make: () => new Uint8Array(2 * 1024 * 1024) },
    { 'content-length': String(1638029700), 'content-type': 'video/mp4' },
  );
  await assert.rejects(readText('u', { fetch: fetchOf(big.res) }));
  assert.equal(big.seen.reads, 0);
  assert.equal(big.seen.cancelled, true);
  for (const type of [
    'video/mp4',
    'audio/mpeg',
    'image/jpeg',
    'application/octet-stream',
    'application/pdf',
    'font/woff2',
  ]) {
    const s = served([enc('x')], { 'content-type': type });
    await assert.rejects(
      readText('u', { fetch: fetchOf(s.res) }),
      undefined,
      type,
    );
    assert.equal(s.seen.reads, 0, type);
  }
  assert.equal(
    await readText('u', {
      fetch: fetchOf(
        served([enc('<svg/>')], { 'content-type': 'image/svg+xml' }).res,
      ),
    }),
    '<svg/>',
  );
});

test('sent with no length and no type, it stops once it has read more than a page can be', async () => {
  const s = served({ count: 100000, make: () => new Uint8Array(1024 * 1024) });
  await assert.rejects(
    readText('u', { fetch: fetchOf(s.res), max: 8 * 1024 * 1024 }),
  );
  assert.equal(s.seen.reads, 9);
  assert.equal(s.seen.cancelled, true);
  assert.ok(TEXT_MOST >= 8723589 * 4, 'well past the biggest page there is');
});

test('pageText reads a page once, and forgets a read that failed', async () => {
  const real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = async () => {
    asked++;
    return asked === 1
      ? served([enc('x')], { 'content-type': 'video/mp4' }).res
      : served([enc('<p>ok</p>')], { 'content-type': 'text/html' }).res;
  };
  try {
    const asset = { id: 'pt-1', url: 'https://fil.test/f/page' };
    await assert.rejects(pageText(asset));
    assert.equal(await pageText(asset), '<p>ok</p>');
    assert.equal(await pageText(asset), '<p>ok</p>');
    assert.equal(asked, 2);
    await assert.rejects(pageText({ id: 'pt-2' }));
  } finally {
    globalThis.fetch = real;
  }
});
