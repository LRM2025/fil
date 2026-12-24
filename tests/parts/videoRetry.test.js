import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = { origin: 'https://fil.test' };
globalThis.localStorage = (() => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
})();
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};

const answers = new Map();
const asked = [];
globalThis.fetch = async (href) => {
  asked.push(href);
  const status = answers.get(href)?.shift() ?? 200;
  return status === 200
    ? new Response(new Blob([new Uint8Array(10)], { type: 'video/mp4' }), {
        status,
      })
    : new Response(null, { status });
};

mock.timers.enable({ apis: ['setTimeout'] });
const { MediaStore } = await import('../../src/backend/video/media.js');
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};
const store = () =>
  new MediaStore({
    url: (id) => `https://files.test/${id}`,
    asset: () => null,
  });

test('a file that couldn’t be loaded is tried again once by itself', async () => {
  const s = store();
  answers.set('https://files.test/a', [500]);
  await s.blob('a', true).catch(() => {});
  await settle();
  assert.equal(s.status('a').state, 'failed');
  assert.deepEqual(s.failures(['a']), {
    n: 1,
    scenes: false,
    stale: false,
    playing: false,
    why: 'Storage answered 500: Try again.',
    list: [{ id: 'a', why: 'Storage answered 500: Try again.' }],
  });
  mock.timers.tick(2000);
  await settle();
  assert.equal(s.status('a').state, 'ready');
  assert.equal(s.failures(['a']), null);
  assert.equal(asked.filter((h) => h.endsWith('/a')).length, 2);
  s.dispose();
});

test('one that fails again waits for Try again', async () => {
  const s = store();
  answers.set('https://files.test/b', [500, 503, 500]);
  await s.blob('b', true).catch(() => {});
  mock.timers.tick(2000);
  await settle();
  assert.equal(s.status('b').state, 'failed');
  mock.timers.tick(10_000);
  await settle();
  assert.equal(
    asked.filter((h) => h.endsWith('/b')).length,
    2,
    'no third try by itself',
  );
  s.retry();
  await settle();
  assert.equal(s.status('b').state, 'failed');
  mock.timers.tick(10_000);
  await settle();
  assert.equal(asked.filter((h) => h.endsWith('/b')).length, 3);
  s.retry();
  await settle();
  assert.equal(s.status('b').state, 'ready');
  s.dispose();
});

test('a scene whose drawing part is gone with an older build asks for a reload', () => {
  const s = store();
  const id = 'scene:11111111-1111-4111-8111-000000000001#abc';
  const error =
    'Failed to fetch dynamically imported module: https://fil.test/assets/sceneRender-SY3PbyF9.js';
  const f = {
    state: 'failed',
    error,
    now: true,
    users: 1,
    subs: new Set(),
    promise: Promise.reject(new Error(error)),
  };
  f.promise.catch(() => {});
  s.files.set(id, f);
  s.failed(id, f, new Error(error));
  assert.deepEqual(s.failures([id, 'not-here']), {
    n: 1,
    scenes: true,
    stale: true,
    playing: false,
    why: error,
    list: [{ id, why: error }],
  });
  const before = asked.length;
  mock.timers.tick(10_000);
  assert.equal(s.files.get(id), f, 'not tried again: a reload fixes it');
  assert.equal(asked.length, before);
  s.dispose();
});

test('what was made of a file while it was missing is made again with it', async () => {
  const s = store();
  answers.set('https://files.test/c', [500, 500]);
  s.metas.set('c', { w: 0, h: 0, len: 0 });
  s.images.set('c', {});
  s.heard.set('c', null);
  s.sounds.set('c', Promise.resolve(null));
  s.metas.set('d', { w: 1920, h: 1080, len: 5 });
  await s.blob('c', true).catch(() => {});
  mock.timers.tick(2000);
  await settle();
  s.again('c', true);
  assert.ok(
    !s.metas.has('c') &&
      !s.images.has('c') &&
      !s.heard.has('c') &&
      !s.sounds.has('c'),
  );
  assert.deepEqual(s.metas.get('d'), { w: 1920, h: 1080, len: 5 });
  await settle();
  assert.equal(s.status('c').state, 'ready');
  s.dispose();
});

test('a waveform that couldn’t be read is read again once its file is back', async () => {
  const s = store();
  answers.set('https://files.test/w', [500, 500]);
  await s.blob('w', true).catch(() => {});
  mock.timers.tick(2000);
  await settle();
  assert.equal(s.status('w').state, 'failed');
  let reads = 0;
  const soundOf = s.soundOf.bind(s);
  s.soundOf = (id) => (reads++, soundOf(id));
  assert.equal(s.peaksNow('w'), null);
  await settle();
  assert.equal(reads, 1);
  assert.equal(s.peaksNow('w'), null);
  assert.equal(reads, 1, 'kept as read');
  s.retry();
  await settle();
  assert.equal(s.status('w').state, 'ready');
  s.peaksNow('w');
  await settle();
  assert.equal(reads, 2, 'read again');
  s.dispose();
});

test('a file with no sound track has no sound; one whose sound can’t be decoded isn’t measured', async () => {
  const s = store();
  await s.blob('none', true);
  await s.blob('odd', true);
  s.reader = () => ({
    ask: async ({ key }) => {
      if (key === 'none') return null;
      throw Object.assign(new Error('Its sound can’t be decoded here.'), {
        unreadable: true,
      });
    },
  });
  s.audioContext = () => ({
    decodeAudioData: (bytes, ok, no) => no(new Error('No.')),
  });
  assert.equal(s.quietNow('none'), undefined, 'not measured yet');
  assert.equal(s.quietNow('odd'), undefined, 'not measured yet');
  await settle();
  assert.equal(s.quietNow('none'), null);
  assert.equal(s.quietIf('none'), null);
  assert.equal(s.quietNow('odd'), undefined, 'it may be someone speaking');
  assert.equal(s.quietIf('odd'), undefined);
  assert.equal(await s.quietOf('odd'), undefined);
  s.dispose();
});
