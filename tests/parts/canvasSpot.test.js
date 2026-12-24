import test from 'node:test';
import assert from 'node:assert/strict';
import {
  spotOf,
  viewOf,
  anyInView,
  canvasSpots,
} from '../../src/backend/canvasSpot.js';

test('a canvas opens on the spot it was left at, whatever the window and panels', () => {
  const wide = { l: 0, r: 0, w: 1600, h: 900 };
  const view = { tx: -1200, ty: 300, k: 0.5 };
  const spot = spotOf(view, wide);
  assert.deepEqual(spot, { x: 4000, y: 300, k: 0.5 });
  assert.deepEqual(viewOf(spot, wide), view);
  const narrow = { l: 400, r: 300, w: 1200, h: 700 };
  const v = viewOf(spot, narrow);
  assert.deepEqual(spotOf(v, narrow), spot);
  assert.equal((400 + (1200 - 400 - 300) / 2 - v.tx) / v.k, 4000);
});

test('a spot with nothing of the canvas in view is told apart', () => {
  const box = { l: 0, r: 0, w: 1000, h: 800 };
  const view = viewOf({ x: 0, y: 0, k: 1 }, box);
  assert.equal(
    anyInView([{ x: 100, y: 100, w: 200, h: 200 }], view, box),
    true,
  );
  assert.equal(
    anyInView([{ x: 2000, y: 0, w: 200, h: 200 }], view, box),
    false,
  );
  const panel = { l: 600, r: 0, w: 1000, h: 800 };
  const v = { tx: 0, ty: 0, k: 1 };
  assert.equal(
    anyInView([{ x: 100, y: 100, w: 200, h: 200 }], v, panel),
    false,
  );
});

test('spots are kept per canvas, the oldest forgotten past 200, and bad ones ignored', () => {
  const data = new Map();
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  let now = 1;
  const kept = canvasSpots(
    () => storage,
    () => now++,
  );
  assert.equal(kept.get('a'), null);
  kept.set('a', { x: 10, y: -20, k: 1.5 });
  assert.deepEqual(kept.get('a'), { x: 10, y: -20, k: 1.5 });
  kept.set('b', { x: NaN, y: 0, k: 1 });
  kept.set('c', { x: 0, y: 0, k: 0 });
  assert.equal(kept.get('b'), null);
  assert.equal(kept.get('c'), null);
  for (let i = 0; i < 205; i++) kept.set('n' + i, { x: i, y: i, k: 1 });
  assert.equal(kept.get('a'), null);
  assert.equal(kept.get('n4'), null);
  assert.deepEqual(kept.get('n5'), { x: 5, y: 5, k: 1 });
  assert.equal(
    Object.keys(JSON.parse(data.get('fil.canvasSpots'))).length,
    200,
  );
  data.set('fil.canvasSpots', '{nope');
  assert.equal(kept.get('n5'), null);
  const off = canvasSpots(() => {
    throw new Error('disabled');
  });
  assert.equal(off.get('a'), null);
  off.set('a', { x: 1, y: 1, k: 1 });
});
