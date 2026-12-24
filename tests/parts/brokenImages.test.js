import test from 'node:test';
import assert from 'node:assert/strict';

import { GONE, hideBrokenImages } from '../../src/backend/brokenImages.js';
import { linkedSnaps } from '../../src/backend/canvasThumb.js';

function fakeDoc() {
  const on = {};
  return {
    on,
    addEventListener: (type, fn, capture) => {
      assert.equal(capture, true, 'load and error don’t bubble');
      on[type] = fn;
    },
    removeEventListener: (type) => delete on[type],
  };
}
function fakeEl(tagName) {
  const attrs = new Set();
  return {
    tagName,
    has: (n) => attrs.has(n),
    setAttribute: (n) => attrs.add(n),
    removeAttribute: (n) => attrs.delete(n),
  };
}

test('a picture that fails is marked until a link loads', () => {
  const doc = fakeDoc();
  const stop = hideBrokenImages(doc);
  const img = fakeEl('IMG');
  doc.on.error({ target: img });
  assert(img.has(GONE));
  doc.on.load({ target: img });
  assert(!img.has(GONE));
  stop();
  assert.deepEqual(doc.on, {});
});

test('only pictures are marked', () => {
  const doc = fakeDoc();
  hideBrokenImages(doc);
  const video = fakeEl('VIDEO');
  doc.on.error({ target: video });
  assert(!video.has(GONE));
  doc.on.error({ target: doc });
});

test('linkedSnaps gives each snapshot its link', () => {
  const newest = new Map([
    ['a', { name: 'a.webp', nodes: 2 }],
    ['b', { name: 'b.webp', nodes: 3 }],
  ]);
  const links = { 'a.webp': { url: 'https://x/a', at: 5 } };
  const out = linkedSnaps(newest, (n) => links[n], new Map());
  assert.deepEqual(
    [...out.keys()],
    ['a'],
    'no link, no snapshot: the card draws its miniature',
  );
  assert.deepEqual(out.get('a'), {
    name: 'a.webp',
    nodes: 2,
    url: 'https://x/a',
    at: 5,
  });
});

test('a file gets one more link after it fails, then stays off its card', () => {
  const newest = new Map([['a', { name: 'a.webp', nodes: 2 }]]);
  const link = () => ({ url: 'https://x/a', at: 5 });
  const shown = (times) =>
    linkedSnaps(newest, link, new Map([['a.webp', times]])).has('a');
  assert.equal(shown(1), true);
  assert.equal(shown(2), false);
  assert.equal(
    linkedSnaps(
      new Map([['a', { name: 'a2.webp', nodes: 2 }]]),
      link,
      new Map([['a.webp', 2]]),
    ).has('a'),
    true,
  );
});
