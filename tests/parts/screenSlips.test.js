import test from 'node:test';
import assert from 'node:assert/strict';
import { norm } from '../../src/backend/video/cursorTrack.js';
import { addZoom, cameraAt, fxOf } from '../../src/backend/video/screenFx.js';
import * as screenFx from '../../src/backend/video/screenFx.js';

const data = (more = {}) =>
  norm({
    v: 1,
    w: 1440,
    h: 900,
    dpr: 2,
    hidden: true,
    pts: [
      0, 5000, 5000, 4000, 5000, 5000, 4100, 13000, 5000, 8000, 13000, 5000,
    ],
    shapes: [[0, 'arrow']],
    clicks: [],
    ups: [],
    ...more,
  });
const map = (q) => q;

test('a zoom split in two goes straight from one part to the next', () => {
  const c = { rec: 'screen', asset: 'x', zooms: [[1, 4, 2]], cs: 0.5 };
  const { list } = addZoom(c, 3);
  const split = fxOf({ ...c, zooms: list.map((z) => [z.at, z.dur, z.s]) });
  assert.equal(split.zooms.length, 2);
  for (let t = 1.8; t <= 4.2; t += 1 / 60)
    assert.ok(
      cameraAt(split, data(), t, map, 'seam').s > 1.99,
      `in at ${t.toFixed(2)}`,
    );
  const deeper = fxOf({
    ...c,
    zooms: [
      [1, 2, 2],
      [3, 2, 3],
    ],
  });
  let low = Infinity;
  for (let t = 2.5; t <= 3.6; t += 1 / 60)
    low = Math.min(low, cameraAt(deeper, data(), t, map, 'deeper').s);
  assert.ok(low > 1.99, `lowest ${low}`);
  assert.ok(Math.abs(cameraAt(deeper, data(), 4, map, 'deeper').s - 3) < 0.01);
  const apart = fxOf({
    ...c,
    zooms: [
      [1, 2, 2],
      [4, 2, 2],
    ],
  });
  assert.equal(cameraAt(apart, data(), 3.5, map, 'apart').s, 1);
});

test('rings only for clicks in what was recorded, and the cursor fades out past its edges', () => {
  const { ringsAt, edgeFade } = screenFx;
  const d = data({
    clicks: [
      [1000, 5000, 5000, 0],
      [2000, 13000, 5000, 0],
      [3000, 5000, -400, 0],
    ],
  });
  assert.deepEqual(
    ringsAt(d, 1.2).map((c) => c.t),
    [1],
  );
  assert.deepEqual(ringsAt(d, 2.2), []);
  assert.deepEqual(ringsAt(d, 3.2), []);
  assert.equal(edgeFade({ x: 0.5, y: 0.5 }), 1);
  assert.equal(edgeFade({ x: 1, y: 0 }), 1);
  assert.ok(
    edgeFade({ x: 1.015, y: 0.5 }) > 0.4 &&
      edgeFade({ x: 1.015, y: 0.5 }) < 0.6,
  );
  assert.equal(edgeFade({ x: 1.3, y: 0.5 }), 0);
  assert.equal(edgeFade({ x: 0.5, y: -0.05 }), 0);
});

test('motion blur draws nothing once the GPU has let go of it, so the sharp frame is drawn', async () => {
  let lost = false;
  const gl = new Proxy(
    {},
    {
      get: (_, k) =>
        k === 'isContextLost'
          ? () => lost
          : k === 'getShaderParameter' || k === 'getProgramParameter'
            ? () => true
            : typeof k === 'string' && /^[A-Z0-9_]+$/.test(k)
              ? 1
              : () => ({}),
    },
  );
  const heard = {};
  globalThis.OffscreenCanvas = class {
    constructor(w, h) {
      Object.assign(this, { width: w, height: h });
    }
    getContext() {
      return gl;
    }
    addEventListener(type, fn) {
      heard[type] = fn;
    }
  };
  const { smear } = await import('../../src/backend/video/motionBlur.js');
  const src = {};
  assert.ok(smear(src, 100, 100, 0, [10, 0], 8));
  assert.ok(heard.webglcontextlost, 'it listens for WebGL losing its context');
  lost = true;
  assert.equal(smear(src, 100, 100, 0, [10, 0], 8), null);
  delete globalThis.OffscreenCanvas;
});
