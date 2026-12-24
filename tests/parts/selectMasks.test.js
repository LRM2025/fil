import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanMask,
  levelsOf,
  refineMask,
} from '../../src/backend/selectMasks.js';

function grid(w, h, rects, value = 1) {
  const a = new Uint8Array(w * h);
  for (const [x0, y0, rw, rh] of rects)
    for (let y = y0; y < y0 + rh; y++)
      for (let x = x0; x < x0 + rw; x++) a[y * w + x] = value;
  return a;
}
const sum = (a) => a.reduce((s, v) => s + v, 0);

test('Select keeps the part clicked and large parts, and drops specks', () => {
  const on = grid(100, 100, [
    [10, 10, 40, 40],
    [70, 70, 12, 12],
    [90, 5, 2, 2],
  ]);
  const { on: out, area } = cleanMask(on, 100, 100, [20, 20]);
  assert.equal(out[20 * 100 + 20], 1);
  assert.equal(out[75 * 100 + 75], 1);
  assert.equal(out[5 * 100 + 90], 0);
  assert.equal(area, 1600 + 144);
});

test('Select fills small holes, and keeps large holes and what reaches the edge', () => {
  const on = grid(100, 100, [[10, 10, 80, 80]]);
  for (let y = 20; y < 23; y++)
    for (let x = 20; x < 23; x++) on[y * 100 + x] = 0;
  for (let y = 40; y < 70; y++)
    for (let x = 40; x < 70; x++) on[y * 100 + x] = 0;
  const { on: out } = cleanMask(on, 100, 100, [15, 15]);
  assert.equal(out[21 * 100 + 21], 1, 'a small hole fills');
  assert.equal(out[50 * 100 + 50], 0, 'a large one stays');
  assert.equal(out[5 * 100 + 5], 0, 'outside stays');
});

test('A click on nothing takes the largest part, and nothing at all is empty', () => {
  const on = grid(50, 50, [
    [0, 0, 4, 4],
    [20, 20, 20, 20],
  ]);
  const { on: out } = cleanMask(on, 50, 50, [45, 5]);
  assert.equal(out[25 * 50 + 25], 1);
  assert.equal(cleanMask(new Uint8Array(100), 10, 10, [5, 5]).area, 0);
});

test('A mask’s edge moves onto the picture’s edge', () => {
  const w = 120,
    h = 40,
    guide = new Float32Array(w * h),
    alpha = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      guide[y * w + x] = x < 60 ? 0.2 : 0.8;
      alpha[y * w + x] = x < 57 ? 1 : 0;
    }
  const out = refineMask(alpha, guide, w, h, 8);
  const row = 20 * w;
  assert.ok(out[row + 59] > 0.5, 'it reaches the edge');
  assert.ok(out[row + 61] < 0.1, 'and stops there');
  assert.ok(out[row + 10] > 0.99, 'far inside it stays');
  assert.ok(out[row + 110] < 0.01, 'far outside too');
});

test('Sizes come smallest first, like ones as one, and the surest holding the click is first choice', () => {
  const w = 64,
    h = 64,
    rgba = new Uint8ClampedArray(w * h * 4).fill(128);
  const logits = (rects) => {
    const on = grid(w, h, rects);
    return Float32Array.from(on, (v) => (v ? 8 : -8));
  };
  const { levels, best } = levelsOf(
    [
      logits([[0, 0, 60, 60]]),
      logits([[20, 20, 20, 20]]),
      logits([[20, 20, 20, 20]]),
      logits([[10, 10, 40, 40]]),
    ],
    [0.5, 0.7, 0.9, 0.8],
    rgba,
    w,
    h,
    [25, 25],
  );
  assert.equal(levels.length, 3);
  assert.ok(levels[0].area < levels[1].area && levels[1].area < levels[2].area);
  assert.equal(levels[0].score, 0.9, 'of two alike, the surer stays');
  assert.equal(best, 0);
  assert.deepEqual(levels[0].box, { x: 20, y: 20, w: 20, h: 20 });
  assert.ok(sum(levels[0].alpha) > 0);
});

test('The click decides over the score', () => {
  const w = 40,
    h = 40,
    rgba = new Uint8ClampedArray(w * h * 4).fill(90);
  const on = (rects) =>
    Float32Array.from(grid(w, h, rects), (v) => (v ? 8 : -8));
  const { levels, best } = levelsOf(
    [on([[0, 0, 8, 8]]), on([[10, 10, 24, 24]])],
    [0.99, 0.6],
    rgba,
    w,
    h,
    [20, 20],
  );
  assert.equal(levels[best].score, 0.6);
});
