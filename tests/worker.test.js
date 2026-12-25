import assert from 'node:assert/strict';
import { test } from 'node:test';

/* The worker that runs a 3D model's code (procWorker.js): it reads what it's
   given and sends back what it makes, and reaches nothing else. */

const NETWORK =
  'fetch XMLHttpRequest WebSocket EventSource importScripts FontFace fonts'.split(
    ' ',
  );
const STORED = ['indexedDB', 'caches', 'BroadcastChannel'];
const HELD = ['storage', 'storageBuckets', 'locks'];

// The worker as a module, its global as a browser's: each name is on what
// `self` inherits from, some from further up than others.
const far = Object.fromEntries(
  [...NETWORK, ...STORED].map((k) => [k, () => 'out']),
);
const near = Object.create(far);
for (const k of ['fetch', 'indexedDB'])
  Object.defineProperty(near, k, {
    get: () => () => 'out',
    configurable: true,
    enumerable: true,
  });
Object.setPrototypeOf(globalThis, near);
globalThis.self = globalThis;
Object.defineProperty(globalThis, 'navigator', {
  value: Object.create(Object.fromEntries(HELD.map((k) => [k, {}]))),
  configurable: true,
});
const posted = [];
globalThis.postMessage = (m) => posted.push(m);
await import('../src/backend/model3d/procWorker.js');

test('code finds no way out, not even on what the worker inherits', () => {
  const code = `const found = [];
    const look = (from, names) => {
      for (const k of names)
        for (let on = from; on; on = Object.getPrototypeOf(on))
          if (on[k]) { found.push(k); break; }
    };
    look(self, ${JSON.stringify([...NETWORK, ...STORED])});
    look(navigator, ${JSON.stringify(HELD)});
    const made = box(1, 1, 1);
    made.name = 'found: ' + found.join(' ');
    return made;`;
  self.onmessage({
    data: {
      id: 1,
      task: 'build',
      input: { code, all: { min: [0, 0, 0], max: [1, 1, 1] } },
    },
  });
  const [out] = posted;
  assert.equal(out.ok, true, out.error);
  assert.equal(out.out.json.object.name, 'found: ');
});

test('what code sends back asks Fil’s window for no picture', async () => {
  const { ownPixels } = await import('../src/backend/model3d/proc.js');
  const pixels = {
    uuid: 'a',
    url: { data: [1, 2, 3, 4], width: 1, height: 1, type: 'Uint8Array' },
  };
  const good = {
    object: {},
    images: [pixels, { uuid: 'b', url: [pixels.url, pixels.url] }],
  };
  assert.equal(ownPixels(good), good);
  const plain = { object: {} };
  assert.equal(ownPixels(plain), plain);
  for (const url of [
    'https://evil.example/?d=1',
    '//evil.example/a',
    '/mcp',
    [pixels.url, 'https://evil.example/a'],
  ])
    assert.throws(
      () => ownPixels({ object: {}, images: [pixels, { uuid: 'c', url }] }),
      /can’t load a picture/,
    );
});
