import test from 'node:test';
import assert from 'node:assert/strict';
import {
  withCursor,
  readCursor,
  norm,
  keepCursor,
  cursorNow,
} from '../../src/backend/video/cursorTrack.js';
import {
  AUTO,
  autoZooms,
  cameraAt,
  cameraBlur,
  cursorAt,
  fxOf,
  hasFx,
  shapeAt,
  stillFor,
  zoomsOf,
  drawScreen,
  layoutOf,
  SCREEN_LOOK,
} from '../../src/backend/video/screenFx.js';
import { addZoom } from '../../src/backend/video/screenFx.js';
const r = (n) => Math.round(n * 1000) / 1000;
import {
  longest,
  tapsFor,
  MAX_TAPS,
} from '../../src/backend/video/motionBlur.js';
import { cursorOfCss, CURSORS } from '../../src/backend/video/cursors.js';
import { pickTab } from '../../src/backend/video/captureHandle.js';
import { fitSize } from '../../src/backend/video/frame.js';
import * as E from '../../src/backend/video/edit.js';

function mp4() {
  const box = (type, n) => {
    const b = new Uint8Array(8 + n);
    new DataView(b.buffer).setUint32(0, 8 + n);
    b.set(
      [...type].map((c) => c.charCodeAt(0)),
      4,
    );
    return b;
  };
  return new Blob([box('ftyp', 16), box('moov', 300), box('mdat', 5000)]);
}
const data = (more = {}) =>
  norm({
    v: 1,
    w: 1440,
    h: 900,
    dpr: 2,
    hidden: true,
    pts: [
      0, 5000, 5000, 1000, 5000, 5000, 2000, 5000, 5000, 2200, 8000, 5000, 4000,
      8000, 5000, 6000, 8000, 8500, 9000, 8000, 8500,
    ],
    shapes: [
      [0, 'arrow'],
      [2100, 'pointer'],
    ],
    clicks: [
      [1000, 5000, 5000, 0],
      [1500, 5100, 5000, 0],
      [6000, 8000, 8500, 0],
    ],
    ups: [1100, 1600, 6100],
    ...more,
  });

test('the cursor goes inside the MP4 and comes back out', async () => {
  const d = data();
  const file = await withCursor(await mp4().arrayBuffer(), d);
  assert.equal(file.type, 'video/mp4');
  assert.ok(file.size > mp4().size + 24);
  assert.deepEqual(await readCursor(file), d);
  assert.equal(await readCursor(mp4()), null);
  assert.equal(
    await readCursor(new Blob([new Uint8Array([0, 0, 0, 3, 1, 2, 3, 4])])),
    null,
  );
  assert.equal(norm({ v: 2, pts: [] }), null);
  keepCursor('a1', d);
  assert.equal(cursorNow('a1'), d);
});

test('clicks close together make one zoom, apart two', () => {
  const z = autoZooms(data(), { len: 9 });
  assert.equal(z.length, 2);
  const [a, b] = z;
  assert.ok(a[0] <= 1 - 0.5 && a[0] >= 0, 'starts before the first click');
  assert.ok(a[0] + a[1] >= 1.5 + 1.5, 'lasts past the last click');
  assert.ok(b[0] < 6 && b[0] + b[1] <= 9 + 1e-9);
  assert.equal(a[2], 1.8);
  const near = autoZooms(
    data({
      clicks: [
        [1500, 5000, 5000, 0],
        [3900, 5000, 5000, 0],
      ],
    }),
    { len: 9 },
  );
  assert.equal(near.length, 1);
  assert.equal(
    autoZooms(
      data({
        clicks: [
          [1500, 5000, 5000, 0],
          [6500, 8000, 8500, 0],
        ],
      }),
      { len: 12 },
    ).length,
    2,
  );
  assert.deepEqual(autoZooms(data({ clicks: [] })), []);
});

test('the cursor is smoothed, as much as asked', () => {
  const d = data();
  const raw = cursorAt(d, 2.1, 0);
  const soft = cursorAt(d, 2.1, 0.5);
  const softer = cursorAt(d, 2.1, 1);
  assert.ok(Math.abs(raw.x - 0.65) < 0.01);
  assert.ok(soft.x < raw.x && softer.x < soft.x);
  assert.ok(Math.abs(cursorAt(d, 5, 1).x - 0.8) < 0.01);
  assert.equal(shapeAt(d, 1), 'arrow');
  assert.equal(shapeAt(d, 3), 'pointer');
  assert.ok(stillFor(d, 1.9) > 1.5);
  assert.ok(stillFor(d, 2.2) < 0.05);
});

test('the camera zooms in, follows the cursor, and stays inside', () => {
  const d = data();
  const c = { rec: 'screen', asset: 'x', zooms: [[1, 4, 2]], cs: 0.5 };
  const fx = fxOf(c);
  const map = (q) => q;
  const at = (t) => cameraAt(fx, d, t, map, 'k1');
  assert.deepEqual(at(0.5), { s: 1, x: 0.5, y: 0.5 });
  const mid = at(2);
  assert.ok(Math.abs(mid.s - 2) < 0.01);
  for (let t = 0; t < 6; t += 0.05) {
    const v = at(t);
    const h = 0.5 / v.s;
    assert.ok(
      v.x >= h - 1e-6 &&
        v.x <= 1 - h + 1e-6 &&
        v.y >= h - 1e-6 &&
        v.y <= 1 - h + 1e-6,
      `inside at ${t}`,
    );
  }
  assert.ok(at(3.5).x > at(1.9).x + 0.1);
  assert.equal(at(5.5).s, 1);
  const held = fxOf({ ...c, zooms: [[1, 4, 3, 0.2, 0.3]] });
  const v = cameraAt(held, d, 3, map, 'k2');
  assert.ok(Math.abs(v.s - 3) < 0.01);
  assert.ok(Math.abs(v.x - 0.2) < 0.01 && Math.abs(v.y - 0.3) < 0.01);
  assert.deepEqual(
    zoomsOf({
      zooms: [
        [2, 1, 99, 3, -1],
        [-1, 2, 2],
        [0, 0, 2],
        [0.5, 1, 0],
      ],
    }).map((z) => [z.at, z.s, z.x, z.y]),
    [
      [0.5, 1.8, null, null],
      [2, 4, 1, 0],
    ],
  );
});

test('a screen take is laid out on its background, inset', () => {
  const F = E.frameOf('16:9');
  const L = layoutOf(
    fxOf({ bgc: 'graphite', pad: 0.06 }),
    {},
    F,
    2880,
    1800,
    fitSize,
  );
  assert.equal(L.bw, F.w);
  assert.equal(L.bh, F.h);
  assert.ok(Math.abs(L.wh - (F.h - 2 * 0.06 * F.h)) < 1e-6);
  assert.ok(Math.abs(L.ww / L.wh - 1.6) < 1e-6);
  const plain = layoutOf(fxOf({}), { fit: 'contain' }, F, 2880, 1800, fitSize);
  assert.equal(plain.ww, plain.bw);
  assert.ok(!hasFx({ rec: 'screen', asset: 'n' }));
  assert.ok(hasFx({ rec: 'screen', asset: 'n', ...SCREEN_LOOK }));
  assert.ok(!hasFx({ rec: 'cam', asset: 'n', ...SCREEN_LOOK }));
});

test('it draws, zoomed and blurred, without a cursor when the take has its own', () => {
  globalThis.Path2D ??= class {};
  const calls = [];
  let alpha = 1;
  const ctx = new Proxy(
    {
      getTransform: () => ({ a: 1, b: 0 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    {
      get(t, k) {
        if (k in t) return t[k];
        if (k === 'globalAlpha') return alpha;
        return (...a) => calls.push(k);
      },
      set(t, k, v) {
        if (k === 'globalAlpha') alpha = v;
        return true;
      },
    },
  );
  const F = E.frameOf('16:9');
  const m = { img: {}, w: 2880, h: 1800 };
  keepCursor('drawn', data());
  keepCursor('baked', data({ hidden: false }));
  const c = {
    rec: 'screen',
    asset: 'drawn',
    ...SCREEN_LOOK,
    mb: 1,
    zooms: [[1, 4, 2]],
  };
  drawScreen(ctx, c, F, m, 1.3, { fit: fitSize, fps: 30 });
  assert.equal(calls.filter((k) => k === 'drawImage').length, 1);
  calls.length = 0;
  drawScreen(ctx, c, F, m, 3.5, { fit: fitSize, fps: 30 });
  assert.equal(calls.filter((k) => k === 'drawImage').length, 1);
  assert.ok(calls.includes('fill'));
  calls.length = 0;
  drawScreen(
    ctx,
    { ...c, asset: 'baked', bgc: 'none', shadow: false },
    F,
    m,
    2.5,
    { fit: fitSize, fps: 30 },
  );
  assert.ok(
    !calls.includes('fill'),
    'no cursor drawn over the one in the take',
  );
});

test('cursors from CSS', () => {
  assert.equal(cursorOfCss('pointer'), 'pointer');
  assert.equal(cursorOfCss('url("x.svg") 4 4, crosshair'), 'crosshair');
  assert.equal(cursorOfCss('col-resize'), 'ew');
  assert.equal(cursorOfCss('wat'), 'arrow');
  assert.equal(cursorOfCss('none'), 'none');
  for (const c of Object.values(CURSORS)) assert.ok(c.d && c.hot.length === 2);
});

test('the Fil tab recorded is the one shaped as the take, in view and used', () => {
  const d = (n) => ({ v: 1, pts: new Array(n * 3).fill(1) });
  const replies = [
    { tab: 'fil:a', w: 1440, h: 900, seen: 9000, moves: 3, data: d(3) },
    { tab: 'fil:b', w: 1440, h: 900, seen: 9000, moves: 80, data: d(80) },
    { tab: 'fil:c', w: 1280, h: 1000, seen: 9000, moves: 400, data: d(400) },
    { tab: 'fil:d', w: 1440, h: 900, seen: 100, moves: 500, data: d(500) },
  ];
  assert.equal(pickTab(replies, { w: 2880, h: 1800 }), replies[1].data);
  assert.equal(
    pickTab(replies, { tab: 'fil:c', w: 2880, h: 1800 }),
    replies[2].data,
  );
  assert.equal(pickTab([], { w: 2880, h: 1800 }), null);
});

test('presses outside what was recorded make no zoom', () => {
  const d = data({
    clicks: [
      [2000, 5000, 5000, 0],
      [3000, 23711, 14659, 0],
      [5000, -900, 4000, 0],
    ],
  });
  assert.deepEqual(
    autoZooms(d, { len: 9 }).map((z) => z[0]),
    [1.2],
  );
  assert.deepEqual(
    autoZooms(data({ clicks: [[2000, 10050, 5000, 0]] }), { len: 9 }).length,
    1,
    'a hair over the edge still counts',
  );
});

test('motion blur smears along the camera’s move, never in copies', () => {
  const L = { bw: 1920, bh: 1080 };
  const at = (s, x = 0.5, y = 0.5) => ({ s, x, y });
  assert.equal(cameraBlur(at(2), at(2), at(2), L, 1, 1920, 1080), null);
  const z = cameraBlur(at(1.4), at(1.5), at(1.6), L, 1, 1920, 1080);
  assert.ok(z.a > 0);
  const mid = [z.a * 960 + z.b[0], z.a * 540 + z.b[1]];
  assert.ok(Math.hypot(...mid) < 1e-6, 'the middle stays put');
  assert.ok(z.n > 3 && z.n <= MAX_TAPS);
  const pan = cameraBlur(at(2, 0.4), at(2, 0.45), at(2, 0.5), L, 1, 1920, 1080);
  assert.equal(pan.a, 0);
  assert.ok(pan.b[0] < 0 && Math.abs(pan.b[1]) < 1e-9);
  assert.equal(tapsFor(0.5), 0);
  assert.equal(tapsFor(10), 8);
  assert.equal(tapsFor(1e4), MAX_TAPS);
  assert.equal(longest(0, [3, 4], 10, 10), 5);
});

test('zooms come and go as Screen Studio’s do', () => {
  const take = data({
    pts: [
      0, 7000, 5500, 700, 7063, 5504, 2800, 6608, 2944, 4000, 7535, 3092, 4600,
      6497, 2907, 5200, 6500, 2900, 7500, 5282, 9900,
    ],
    clicks: [
      [740, 7063, 5504, 0],
      [2856, 6608, 2944, 0],
      [3006, 6608, 2944, 0],
      [4047, 7535, 3092, 0],
      [4625, 6497, 2907, 0],
      [7560, 5282, 12413, 0],
    ],
  });
  const [z, more] = autoZooms(take, { len: 7.661 });
  assert.equal(more, undefined, 'one zoom');
  assert.equal(z[0], r(2.856 - AUTO.lead));
  assert.ok(
    z[0] + z[1] >= 4.625 + AUTO.hold - 1e-9 &&
      z[0] + z[1] <= 7.661 - AUTO.close + 1e-9,
  );
  assert.deepEqual(
    autoZooms(
      data({
        clicks: [
          [200, 5000, 5000, 0],
          [700, 5000, 5000, 0],
        ],
      }),
      { len: 9 },
    )[0][0],
    AUTO.open,
  );
  assert.deepEqual(
    autoZooms(data({ clicks: [[8000, 5000, 5000, 0]] }), { len: 9 }),
    [],
  );
  const left = autoZooms(
    data({
      pts: [0, 5000, 5000, 3000, 5000, 5000, 3300, 9500, 9500],
      clicks: [[3000, 5000, 5000, 0]],
    }),
    { len: 12 },
  )[0];
  assert.ok(left[0] + left[1] <= 3 + AUTO.hold + 1e-9);
});

test('a zoom heads for its first click, not where the cursor was a lead before it', () => {
  const pts = [];
  for (let ms = 0; ms <= 8000; ms += 8) {
    const t = ms / 1000,
      p = Math.min(1, Math.max(0, (t - 2) / 0.5));
    pts.push(ms, Math.round((0.15 + 0.7 * p * p * (3 - 2 * p)) * 10000), 5000);
  }
  const d = data({
    pts,
    shapes: [],
    clicks: [[2700, 8500, 5000, 0]],
    ups: [2780],
  });
  const zooms = autoZooms(d, { len: 8 });
  assert.deepEqual(zooms, [[r(2.7 - AUTO.lead), zooms[0][1], 1.8]]);
  const fx = fxOf({ rec: 'screen', asset: 'x', zooms, cs: 0.5 });
  const seen = (t) => {
    const v = cameraAt(fx, d, t, (q) => q, 'aim1');
    const h = 0.5 / v.s;
    return (cursorAt(d, t, 0.5).x - (v.x - h)) / (2 * h);
  };
  for (let t = zooms[0][0]; t <= 3.5; t += 0.05)
    assert.ok(seen(t) >= 0 && seen(t) <= 1, `in view at ${r(t)}: ${seen(t)}`);
  assert.ok(seen(2.7) < 0.8, 'the click lands well inside');
  const v = cameraAt(fx, d, 2.6, (q) => q, 'aim1');
  assert.ok(Math.abs(v.x - (1 - 0.5 / v.s)) < 0.01);
});

test('a pause between clicks near each other (typing) keeps the zoom in', () => {
  const still = (x2 = 0.55, away = null) => {
    const pts = [];
    for (let ms = 0; ms <= 14000; ms += 10) {
      const t = ms / 1000;
      const x = away && t > away[0] && t < away[1] ? 0.95 : t < 8.2 ? 0.4 : x2;
      pts.push(ms, Math.round(x * 10000), 3000);
    }
    return pts;
  };
  const typed = data({
    pts: still(),
    shapes: [],
    clicks: [
      [2000, 4000, 3000, 0],
      [8500, 5500, 3000, 0],
    ],
    ups: [],
  });
  const z = autoZooms(typed, { len: 12 });
  assert.equal(z.length, 1, JSON.stringify(z));
  assert.equal(z[0][0], r(2 - AUTO.lead));
  assert.ok(z[0][0] + z[0][1] >= 8.5 + AUTO.hold - 1e-9);
  assert.equal(
    autoZooms(
      data({
        pts: still(0.55, [4, 5]),
        shapes: [],
        clicks: typed.clicks,
        ups: [],
      }),
      { len: 12 },
    ).length,
    2,
  );
  assert.equal(
    autoZooms(
      data({
        pts: still(),
        shapes: [],
        clicks: [
          [1500, 4000, 3000, 0],
          [12000, 4000, 3000, 0],
        ],
        ups: [],
      }),
      { len: 15 },
    ).length,
    2,
  );
  assert.equal(
    autoZooms(
      data({
        pts: still(0.85),
        shapes: [],
        clicks: [
          [2000, 4000, 3000, 0],
          [8500, 8500, 3000, 0],
        ],
        ups: [],
      }),
      { len: 12 },
    ).length,
    2,
  );
});

test('a zoom can always be added where there’s room', () => {
  const c = { len: 10, zooms: [[2, 5, 1.8]] };
  const a = addZoom(c, 4);
  assert.deepEqual(
    a.list.map((z) => [z.at, z.dur]),
    [
      [2, 2],
      [4, 3],
    ],
  );
  assert.equal(a.i, 1);
  assert.deepEqual(addZoom(c, 8).list.at(-1), {
    at: 8,
    dur: 2,
    s: 1.8,
    x: null,
    y: null,
  });
  assert.equal(addZoom(c, 2.1).list.find((z) => z.at < 2).at, 1.5);
  assert.equal(addZoom({ len: 3, zooms: [[0, 3, 1.8]] }, 0.2), null);
});
