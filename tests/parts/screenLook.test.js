import test from 'node:test';
import assert from 'node:assert/strict';

import { norm } from '../../src/backend/video/cursorTrack.js';
import {
  BACKGROUNDS,
  SCREEN_LOOK,
  ZOOM_SPEEDS,
  autoZooms,
  backgroundCss,
  cameraAt,
  drawScreen,
  fxOf,
  hasFx,
  isBackground,
  isScreen,
  screenPatch,
  screenish,
} from '../../src/backend/video/screenFx.js';
import {
  CHANGES,
  CHANGE_ZOOM,
  changeReader,
  changeZooms,
} from '../../src/backend/video/screenChanges.js';
import {
  applyOps,
  describeClip,
  setClip,
} from '../../src/backend/video/ops.js';
import { fitSize, boxOf } from '../../src/backend/video/frame.js';
import * as E from '../../src/backend/video/edit.js';

const cursor = (more = {}) =>
  norm({
    v: 1,
    w: 1440,
    h: 900,
    dpr: 2,
    hidden: true,
    pts: [
      0, 5000, 5000, 1000, 5000, 5000, 2000, 5000, 5000, 2400, 9000, 5000, 4000,
      9000, 5000,
    ],
    shapes: [[0, 'arrow']],
    clicks: [[3000, 9000, 5000, 0]],
    ups: [3100],
    ...more,
  });

test('any video or picture can be a screen recording, and is offered when it looks like one', () => {
  const v = { id: 'v', kind: 'video', asset: 'a', at: 0, dur: 5 };
  assert.ok(!isScreen(v));
  assert.ok(isScreen({ ...v, scr: true }));
  assert.ok(isScreen({ ...v, kind: 'image', scr: true }));
  assert.ok(isScreen({ ...v, rec: 'screen' }));
  assert.ok(!isScreen({ ...v, scr: true, html: {} }), 'an HTML scene is not');
  assert.ok(!isScreen({ ...v, kind: 'audio', scr: true }));
  assert.ok(
    !isScreen({ ...v, asset: null, rec: 'screen' }),
    'a placeholder is not, until recorded',
  );
  const on = { ...v, ...screenPatch(v, true) };
  assert.deepEqual(
    [on.scr, on.bgc, on.pad, on.rad, on.mb],
    [true, SCREEN_LOOK.bgc, SCREEN_LOOK.pad, SCREEN_LOOK.rad, SCREEN_LOOK.mb],
  );
  assert.ok(hasFx(on));
  assert.equal(
    screenPatch({ ...v, kind: 'image' }, true).mb,
    undefined,
    'a picture has no motion blur',
  );
  assert.equal(
    screenPatch({ ...on, bgc: 'aurora' }, true).bgc,
    undefined,
    'its own background stays',
  );
  assert.deepEqual(screenPatch(on, false), { scr: undefined });
  const F = E.frameOf('16:9');
  const b = boxOf({ clip: on, pose: { x: 0, y: 0, s: 1, rot: 0 } }, F, {
    dims: () => ({ w: 1440, h: 900 }),
  });
  assert.deepEqual([b.w, b.h], [F.w, F.h]);
  assert.ok(screenish('Screen Recording 2026-10-27 at 10.12.31'));
  assert.ok(screenish('Screenshot 2026-10-27 at 10.20.04', 0, 0, 'image'));
  assert.ok(screenish('CleanShot 2026-10-27'));
  assert.ok(screenish('RPReplay_Final1698'));
  assert.ok(screenish('clip', 2880, 1800));
  assert.ok(screenish('clip', 1179, 2556));
  assert.ok(!screenish('clip', 1920, 1080), 'a 16:9 video is anything');
  assert.ok(!screenish('Beach', 3000, 2000, 'image'), 'a photo is not');
});

test('backgrounds: gradients, soft-lit ones, a colour of your own, or the take blurred', () => {
  for (const id of ['blur', 'graphite', 'aurora', '#1c1c1e'])
    assert.ok(isBackground(id), id);
  for (const id of ['none', '', 'nope', '#fff', null])
    assert.ok(!isBackground(id), String(id));
  assert.equal(fxOf({ bgc: 'nope' }).bgc, 'none');
  assert.equal(fxOf({ bgc: '#1c1c1e' }).bgc, '#1c1c1e');
  assert.equal(BACKGROUNDS.length, 15, 'three rows of five swatches');
  assert.match(backgroundCss('aurora'), /radial-gradient.*linear-gradient/);
  assert.equal(backgroundCss('#336699'), '#336699');
  assert.equal(backgroundCss('blur'), null);
  assert.equal(fxOf({ bgc: 'graphite' }).sh, 0.5);
  assert.equal(fxOf({ bgc: 'graphite', sh: 0.9 }).sh, 0.9);
  assert.equal(fxOf({ bgc: 'graphite', shadow: false, sh: 0.9 }).sh, 0);
  assert.equal(fxOf({ bgc: 'none', sh: 0.9 }).sh, 0);
});

test('it draws each background, the blurred one from the take itself', () => {
  globalThis.Path2D ??= class {};
  const calls = [];
  const styles = [];
  const ctx = new Proxy(
    {
      getTransform: () => ({ a: 1, b: 0 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    {
      get(t, k) {
        if (k in t) return t[k];
        if (k === 'globalAlpha') return 1;
        return (...a) => calls.push([k, ...a]);
      },
      set(t, k, v) {
        if (k === 'shadowColor') styles.push(v);
        return true;
      },
    },
  );
  const F = E.frameOf('16:9');
  const img = { width: 1440, height: 900 };
  const m = { img, w: 1440, h: 900 };
  const c = { kind: 'video', scr: true, asset: 'none-here', ...SCREEN_LOOK };
  drawScreen(ctx, { ...c, bgc: 'blur' }, F, m, 1, { fit: fitSize });
  assert.equal(
    calls.filter(([k, i]) => k === 'drawImage' && i === img).length,
    2,
  );
  calls.length = 0;
  drawScreen(ctx, { ...c, bgc: 'aurora', sh: 1 }, F, m, 1, { fit: fitSize });
  assert.equal(
    calls.filter(([k, i]) => k === 'drawImage' && i === img).length,
    1,
  );
  assert.ok(calls.filter(([k]) => k === 'fillRect').length >= 5);
  assert.ok(styles.includes('rgba(0, 0, 0, 0.760)'), 'the deepest shadow');
});

test('zooms go in as fast as set, and auto zooms are in by the first click', () => {
  const d = cursor();
  const map = (q) => q;
  const z = [[1, 4, 2, 0.5, 0.5]];
  const s = (zsp) =>
    cameraAt(
      fxOf({ kind: 'video', rec: 'screen', asset: 'x', zooms: z, zsp }),
      d,
      1.4,
      map,
      'speed-' + zsp,
    ).s;
  assert.ok(s('rapid') > 1.99, 'rapid: in by 0.3 s');
  assert.ok(s('slow') < s('calm') && s('calm') < s('quick'));
  assert.deepEqual(
    ZOOM_SPEEDS.map((r) => r[0]),
    ['slow', 'calm', 'quick', 'rapid'],
  );
  const [slow] = autoZooms(d, { len: 9, zsp: 'slow' });
  const [calm] = autoZooms(d, { len: 9 });
  assert.ok(slow[0] < calm[0]);
  assert.ok(slow[0] + 1.1 <= 3 + 1e-6);
});

function frames(len, paint, W = CHANGES.w, H = 240) {
  const r = changeReader({ W, H, fps: CHANGES.fps });
  for (let i = 0; i < len * CHANGES.fps; i++) {
    const t = i / CHANGES.fps;
    const g = new Uint8Array(W * H).fill(235);
    for (let y = 20; y < H; y += 24)
      for (let x = 20; x < W - 40; x++) if (x % 9 < 6) g[y * W + x] = 60;
    paint(g, t, W, H);
    r.push(t + 0.01, g);
  }
  return { ...r.done(), len };
}
const box = (g, W, x0, y0, w, h, v = 20) => {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) g[y * W + x] = v;
};

test('zooms where a recording’s picture changes: on a menu that opens, not a passing cursor or a new page', () => {
  const menu = frames(
    12,
    (g, t, W) => t >= 3 && t < 6 && box(g, W, 290, 40, 70, 60),
  );
  const z = changeZooms(menu, { len: 12 });
  assert.equal(z.length, 1);
  const [at, dur, s, x, y] = z[0];
  assert.ok(
    at < 3 - 0.75 && at >= 3 - 0.8 - 0.25,
    `in by the time it opens (${at})`,
  );
  assert.ok(at + dur > 6, 'still in as it closes');
  assert.ok(
    Math.abs(x - (290 + 35) / CHANGES.w) < 0.06 &&
      Math.abs(y - 70 / 240) < 0.08,
    `held on it (${x}, ${y})`,
  );
  assert.ok(s > 1.5 && s <= 1.8);
  const cur = frames(12, (g, t, W) => {
    const k = Math.floor(t / 1.5);
    box(g, W, 30 + ((k * 97) % 300), 30 + ((k * 61) % 170), 6, 9, 0);
  });
  assert.deepEqual(changeZooms(cur, { len: 12 }), []);
  const page = frames(12, (g, t, W) => t >= 4 && box(g, W, 0, 0, W, 200, 120));
  assert.deepEqual(changeZooms(page, { len: 12 }), []);
  const typed = frames(12, (g, t, W) => {
    const n = t < 3 ? 0 : Math.min(40, Math.floor((t - 3) * 8));
    for (let i = 0; i < n; i++) box(g, W, 40 + i * 4, 200, 3, 5, 0);
  });
  const tz = changeZooms(typed, { len: 12 });
  assert.ok(
    tz.length >= 1 && tz.every((z) => z[4] > 0.75),
    'down where it’s typed',
  );
  tz.slice(1).forEach((z, i) => {
    assert.ok(Math.abs(tz[i][0] + tz[i][1] - z[0]) < 1e-6, 'touching');
    assert.ok(z[3] > tz[i][3], 'on along the line');
  });
  const crop = changeZooms(menu, { len: 12, crop: [0.5, 0, 1, 0.5] });
  assert.ok(crop[0][3] > 0.6 && crop[0][4] > 0.4);
  assert.deepEqual(changeZooms(menu, { len: 12, crop: [0, 0.5, 0.5, 1] }), []);
  assert.ok(CHANGE_ZOOM.whole < 0.5);
});

test('agents set the screen look: on any video, zooms in timeline seconds', () => {
  const v = {
    id: 'v',
    kind: 'video',
    track: 'v1',
    asset: 'a',
    at: 10,
    dur: 8,
    in: 2,
    len: 30,
    speed: 2,
  };
  const x = setClip(v, {
    screen_background: 'blur',
    inset: 0.1,
    window_shadow: 0.8,
    zoom_speed: 'quick',
    corner_radius: 20,
    zooms: [
      { at: 12, duration: 2, scale: 2.5, x: 0.8, y: 0.2 },
      { at: 11, duration: 5, scale: 9 },
    ],
  });
  assert.equal(x.scr, true, 'any screen field makes it one');
  assert.deepEqual(
    [x.bgc, x.pad, x.sh, x.zsp, x.rad, x.mask],
    ['blur', 0.1, 0.8, 'quick', 20, undefined],
  );
  assert.deepEqual(x.zooms, [
    [4, 2, 4],
    [6, 4, 2.5, 0.8, 0.2],
  ]);
  const d = describeClip(x);
  assert.equal(d.screen, true);
  assert.equal(d.screen_background, 'blur');
  assert.deepEqual(d.zooms, [
    { at: 11, duration: 1, scale: 4 },
    { at: 12, duration: 2, scale: 2.5, x: 0.8, y: 0.2 },
  ]);
  assert.equal(d.window_shadow, 0.8);
  assert.equal(d.zoom_speed, 'quick');
  assert.equal(setClip(x, { screen: false }).scr, undefined);
  assert.throws(
    () => setClip(x, { screen_background: 'plaid' }),
    /screen_background is/,
  );
  assert.throws(
    () => setClip(v, { screen: false, zooms: [] }),
    /isn’t a screen recording/,
  );
  const take = { ...v, rec: 'screen', in: 0, speed: 1 };
  const t = setClip(take, {
    cursor_size: 4,
    cursor_style: 'pointer',
    cursor_tilt: true,
    cursor_smoothing: 0.8,
    screen_background: '#1C1C1E',
  });
  assert.deepEqual(
    [t.cz, t.cst, t.ct, t.cs, t.bgc, t.scr],
    [4, 'pointer', true, 0.8, '#1c1c1e', undefined],
  );
  const edit = {
    tracks: [{ id: 'v1', kind: 'video' }],
    clips: [{ ...v, speed: 1, in: 0 }],
  };
  const out = applyOps(edit, [{ op: 'set', clip: 'v', set: { screen: true } }]);
  assert.equal(out.edit.clips[0].scr, true);
  assert.equal(out.edit.clips[0].bgc, SCREEN_LOOK.bgc);
});
