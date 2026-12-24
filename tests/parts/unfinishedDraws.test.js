import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beginDraw,
  endDraw,
  stuckDraws,
  STUCK_FOR,
} from '../../src/backend/unfinishedDraws.js';

const memory = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    size: () => m.size,
  };
};

test('a draw that ends, worked or not, leaves nothing behind', () => {
  const store = memory();
  beginDraw('a', { store, now: 1 });
  endDraw('a', { store, now: 2 });
  beginDraw('a', { store, now: 3 });
  endDraw('a', { store, now: 4 });
  assert.equal(stuckDraws({ store, now: 5 }).size, 0);
  assert.equal(store.size(), 0);
});

test('one draw that never ended (a tab closed mid-draw) is tried again', () => {
  const store = memory();
  beginDraw('a', { store, now: 1 });
  assert.deepEqual([...stuckDraws({ store, now: 2 })], []);
});

test('a page whose drawing stopped the tab twice in a row is left alone', () => {
  const store = memory();
  beginDraw('video-as-page', { store, now: 1 });
  beginDraw('video-as-page', { store, now: 2 });
  beginDraw('fine', { store, now: 3 });
  endDraw('fine', { store, now: 4 });
  assert.deepEqual([...stuckDraws({ store, now: 5 })], ['video-as-page']);
});

test('ending a draw starts its count again', () => {
  const store = memory();
  beginDraw('a', { store, now: 1 });
  endDraw('a', { store, now: 2 });
  beginDraw('a', { store, now: 3 });
  assert.equal(stuckDraws({ store, now: 4 }).size, 0);
});

test('it is tried again a week after its last try', () => {
  const store = memory();
  beginDraw('a', { store, now: 1 });
  beginDraw('a', { store, now: 2 });
  assert.equal(stuckDraws({ store, now: 2 + STUCK_FOR - 1 }).size, 1);
  assert.equal(stuckDraws({ store, now: 2 + STUCK_FOR }).size, 0);
  beginDraw('a', { store, now: 3 + STUCK_FOR });
  assert.equal(stuckDraws({ store, now: 4 + STUCK_FOR }).size, 0);
});

test('storage that is off, full or holds nonsense never throws', () => {
  const off = {
    getItem: () => {
      throw new Error('off');
    },
    setItem: () => {
      throw new Error('full');
    },
    removeItem: () => {},
  };
  beginDraw('a', { store: off });
  endDraw('a', { store: off });
  assert.equal(stuckDraws({ store: off }).size, 0);
  const junk = memory();
  junk.setItem('fil.pageThumbs.unfinished', '{nope');
  assert.equal(stuckDraws({ store: junk }).size, 0);
  junk.setItem(
    'fil.pageThumbs.unfinished',
    JSON.stringify({ a: null, b: { n: 'x' }, c: { n: 2, at: Date.now() } }),
  );
  assert.deepEqual([...stuckDraws({ store: junk })], ['c']);
  assert.equal(stuckDraws({ store: null }).size, 0);
});
