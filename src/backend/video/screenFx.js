import { cursorNow } from './cursorTrack.js';
import { drawCursor, styleOf, colourOf, takesColour } from './cursors.js';
import { longest, pad, smear, tapsFor } from './motionBlur.js';
import { cropOf } from './frame.js';
import { fileAt, timeAt } from './speedMap.js';
import {
  NO_CANVAS_FILTER,
  filterCanvas,
  filterSteps,
} from '../canvasFilter.js';

/* A screen take drawn as Screen Studio draws one: on a background, inset and
   with round corners and a shadow, zoomed in where it was clicked, the zoom
   following the cursor (it moves only as the cursor nears the edge of what's in
   view), the cursor drawn by Fil (bigger, smoothed, gone while still) when the
   page's own was hidden while recording, rings where it clicked, and motion
   blur on fast moves. Everything is worked out from the clip and its cursor
   (cursorTrack.js) for any time, the same on the stage and in the export. Any
   video or picture can be drawn so (`scr`): a screen recording made elsewhere,
   or a screenshot, its zooms held on a point or made from where its picture
   changes (screenChanges.js).

   A clip's fields: `zooms` [[at, dur, scale, x?, y?], ...] (seconds into
   its take; x, y a point to hold, 0–1 across and down the take, else the
   cursor's followed), `zsp` (how fast zooms go in and out, ZOOM_SPEEDS),
   `bgc` (BACKGROUNDS, 'blur' the take itself blurred behind it, a colour
   '#rrggbb', 'none' plain), `pad` (inset, a share of the frame's short
   side), `rad` (corners, frame pixels), `sh` (the shadow, 0–1; `shadow`
   false: none), `mb` (motion blur, 0–1), `cs` (cursor smoothing, 0–1), `cz`
   (cursor size, 3 to start), `cst` (cursor style, cursors.js
   CURSOR_STYLES, the Mac's to start), `cc` (its colour, for those that take
   one), `ct` (it tilts as it moves), `ch` (hide while still), `clk`
   (false: no click rings), `crop` (frame.js cropOf: a region of the
   screen, its cursor and zooms measured across that region as if it were
   all that was recorded) and `scr` (a video or picture drawn as a screen
   recording; a screen take, `rec` 'screen', always is). */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r3 = (n) => Math.round(n * 1000) / 1000;
// Eased 0 → 1.
const ease = (p) => {
  const q = clamp(p, 0, 1);
  return q * q * q * (q * (q * 6 - 15) + 10);
};

/** Backgrounds: [id, label, colours (top left to bottom right), soft
    lights over them ([x, y, size, colour], shares of the frame)]. */
export const BACKGROUNDS = [
  ['none', 'None', null],
  ['blur', 'Blurred', null],
  ['graphite', 'Graphite', ['#30343d', '#16181d']],
  ['midnight', 'Midnight', ['#232a52', '#120f22']],
  ['black', 'Black', ['#000000', '#000000']],
  ['dusk', 'Dusk', ['#5b3a8f', '#c4677d', '#f2a774']],
  ['sunset', 'Sunset', ['#ffd38a', '#ff9f7a']],
  ['ocean', 'Ocean', ['#16384a', '#2c6d7e', '#7dc1c0']],
  ['sky', 'Sky', ['#a9c6ff', '#d6ecff']],
  ['mint', 'Mint', ['#c9f2c7', '#7fd0b4']],
  ['paper', 'Paper', ['#f3f1ec', '#e7e3da']],
  [
    'aurora',
    'Aurora',
    ['#08202a', '#0b1f33'],
    [
      [0.12, 0.15, 0.75, '#1fb59a'],
      [0.88, 0.25, 0.65, '#5b4bd6'],
      [0.55, 1.05, 0.7, '#0f6e8c'],
    ],
  ],
  [
    'bloom',
    'Bloom',
    ['#ffd9c4', '#ffc4d8'],
    [
      [0.08, 0.1, 0.7, '#ff9a76'],
      [0.92, 0.2, 0.6, '#ff7eb3'],
      [0.6, 1.05, 0.8, '#ffd27a'],
    ],
  ],
  [
    'lagoon',
    'Lagoon',
    ['#cfe7ff', '#d8fff2'],
    [
      [0.15, 0.95, 0.7, '#55cfc0'],
      [0.88, 0.12, 0.7, '#7ea6ff'],
      [0.5, 0.45, 0.45, '#eef8ff'],
    ],
  ],
  [
    'ember',
    'Ember',
    ['#1c0b12', '#2a0e0a'],
    [
      [0.15, 0.9, 0.75, '#e0531a'],
      [0.88, 0.18, 0.65, '#a01d5e'],
      [0.6, 0.5, 0.4, '#3d1222'],
    ],
  ],
];
const BG = Object.fromEntries(
  BACKGROUNDS.map(([id, label, c, lights]) => [id, c && { cols: c, lights }]),
);
const HEX = /^#[0-9a-f]{6}$/i;
/** Whether `id` is a background (a colour of its own included), not none. */
export const isBackground = (id) =>
  !!id && id !== 'none' && (!!BG[id] || id === 'blur' || HEX.test(id));
/** Background `id` as CSS, for its swatch. */
export function backgroundCss(id) {
  if (HEX.test(id || '')) return id;
  const b = BG[id];
  if (!b) return null;
  const base = `linear-gradient(135deg, ${b.cols.join(', ')})`;
  return b.lights
    ? [
        ...b.lights.map(
          ([x, y, r, c]) =>
            `radial-gradient(circle at ${x * 100}% ${y * 100}%, ${c}, transparent ${Math.round(r * 75)}%)`,
        ),
        base,
      ].join(', ')
    : base;
}
/** How fast zooms go in and out: [id, label, seconds in, how fast the view
    follows the cursor (per second)]. */
export const ZOOM_SPEEDS = [
  ['slow', 'Slow', 1.1, 3.5],
  ['calm', 'Calm', 0.75, 5.5],
  ['quick', 'Quick', 0.5, 8],
  ['rapid', 'Rapid', 0.3, 12],
];
const speedRow = (id) => ZOOM_SPEEDS.find((z) => z[0] === id) || ZOOM_SPEEDS[1];
/** The shadow under a window, as it starts (0–1). */
export const SHADOW = 0.5;

/** What a new screen take starts with: a background, its window inset with
    round corners, blur on fast moves, a smoothed cursor three times its
    size, drawn as the Mac's, and rings where it clicks. */
export const SCREEN_LOOK = {
  bgc: 'graphite',
  pad: 0.06,
  rad: 18,
  mb: 0.5,
  cs: 0.5,
  cz: 3,
};
/** A cursor's size, at most. */
export const CURSOR_MAX = 5;
/** Zooms' scale to start with, and the most. */
export const ZOOM = 1.8,
  ZOOM_MAX = 4,
  ZOOM_MIN = 1.1;
// A zoom eases in (and out) over this long, at most (Calm).
const RAMP = 0.75;

/** Clip `c`'s settings, filled in. */
export function fxOf(c) {
  const bgc = isBackground(c.bgc) ? c.bgc : 'none';
  const sh =
    c.shadow !== false && bgc !== 'none' ? clamp(c.sh ?? SHADOW, 0, 1) : 0;
  const [zsp, , ramp, pan] = speedRow(c.zsp);
  return {
    bgc,
    pad: bgc !== 'none' ? clamp(c.pad ?? SCREEN_LOOK.pad, 0, 0.3) : 0,
    rad: Math.max(0, c.rad ?? 0),
    shadow: sh > 0,
    sh,
    mb: clamp(c.mb ?? 0, 0, 1),
    cs: clamp(c.cs ?? 0.5, 0, 1),
    cz: clamp(c.cz ?? SCREEN_LOOK.cz, 0.4, CURSOR_MAX),
    cst: styleOf(c.cst),
    cc: colourOf(c.cc),
    ct: !!c.ct,
    ch: !!c.ch,
    clk: c.clk !== false,
    zsp,
    ramp,
    pan,
    zooms: zoomsOf(c),
  };
}
// A zoom at its shortest (seconds of its take).
export const ZOOM_SHORTEST = 0.5;
/** A new zoom at `at` seconds into clip `c`'s take: in the free time
    there (2 s at most, and in the take); inside a zoom, that zoom split
    there, the new one its second part; else in the free time nearest. Its
    list and index, or null when the take has no room left for one. */
export function addZoom(c, at) {
  const list = zoomsOf(c);
  const len = c.len || (c.kind === 'image' ? c.dur : 0) || at + 4;
  const t = Math.max(0, Math.min(at, len));
  const add = (z, rest = list) => {
    const all = [...rest, z].sort((a, b) => a.at - b.at);
    return { list: all, i: all.indexOf(z) };
  };
  const inside = list.find((z) => t >= z.at && t < z.at + z.dur);
  if (
    inside &&
    t - inside.at >= ZOOM_SHORTEST &&
    inside.at + inside.dur - t >= ZOOM_SHORTEST
  )
    return add(
      { ...inside, at: r3(t), dur: r3(inside.at + inside.dur - t) },
      list.map((z) => (z === inside ? { ...z, dur: r3(t - z.at) } : z)),
    );
  // The free stretches between zooms: the one at `t`, else the nearest.
  const free = [];
  let lo = 0;
  for (const z of list) {
    if (z.at - lo >= ZOOM_SHORTEST) free.push([lo, z.at]);
    lo = Math.max(lo, z.at + z.dur);
  }
  if (len - lo >= ZOOM_SHORTEST) free.push([lo, len]);
  const off = ([a, b]) => (t < a ? a - t : t > b ? t - b : 0);
  const g = free.sort((p, q) => off(p) - off(q))[0];
  if (!g) return null;
  const from = Math.min(Math.max(t, g[0]), g[1] - ZOOM_SHORTEST);
  return add({
    at: r3(from),
    dur: r3(Math.min(2, g[1] - from)),
    s: ZOOM,
    x: null,
    y: null,
  });
}

/** Zoom `i` of clip `c`'s zooms `list` with its start or end (`side`
    'start' or 'end') or all of it ('move') dragged `dt` seconds along the
    timeline: through the clip's speed as it goes there (speedMap.js), so
    on a speed ramp what's dragged stays under the pointer; kept between
    the zooms beside it, ZOOM_SHORTEST long at least. Its { at, dur }. */
export function dragZoom(c, list, i, side, dt) {
  const z = list[i];
  const lo = i > 0 ? list[i - 1].at + list[i - 1].dur : 0;
  const hi = i < list.length - 1 ? list[i + 1].at : c.len || Infinity;
  const to = (s) => fileAt(c, timeAt(c, s) + dt);
  let { at, dur } = z;
  if (side === 'move') at = Math.max(lo, Math.min(hi - dur, to(z.at)));
  else if (side === 'start') {
    at = Math.max(lo, Math.min(z.at + z.dur - ZOOM_SHORTEST, to(z.at)));
    dur = z.at + z.dur - at;
  } else
    dur = Math.max(ZOOM_SHORTEST, Math.min(hi - z.at, to(z.at + z.dur) - z.at));
  return { at, dur };
}

/** Clip `c`'s zooms, checked: [{ at, dur, s, x, y }] (x, y null: follow),
    in order. */
export function zoomsOf(c) {
  return (Array.isArray(c.zooms) ? c.zooms : [])
    .filter((z) => Array.isArray(z) && z[0] >= 0 && z[1] > 0)
    .map(([at, dur, s, x, y]) => ({
      at,
      dur,
      s: clamp(s || ZOOM, ZOOM_MIN, ZOOM_MAX),
      x: Number.isFinite(x) ? clamp(x, 0, 1) : null,
      y: Number.isFinite(y) ? clamp(y, 0, 1) : null,
    }))
    .sort((a, b) => a.at - b.at);
}
/** Whether clip `c` is a screen recording (a screen take, or a video or
    picture drawn as one), for its look and zooms. */
export const isScreen = (c) =>
  !!c?.asset &&
  !c.html &&
  (c.rec === 'screen' ||
    (!!c.scr && (c.kind === 'video' || c.kind === 'image')));
/** The fields that draw video or picture `c` as a screen recording (`on`),
    with a look to start with when it has none; or as any video again, its
    look kept for next time. */
export function screenPatch(c, on) {
  if (!on) return { scr: undefined };
  return {
    scr: true,
    ...(isBackground(c.bgc)
      ? {}
      : {
          bgc: SCREEN_LOOK.bgc,
          pad: c.pad ?? SCREEN_LOOK.pad,
          rad: c.rad ?? SCREEN_LOOK.rad,
        }),
    ...(c.kind === 'video' && c.mb == null ? { mb: SCREEN_LOOK.mb } : {}),
  };
}
/** Whether a video or picture called `name`, `w` × `h`, looks like a
    screen recording or a screenshot: named so (a Mac's, an iPhone's,
    CleanShot's, Loom's…), or a video shaped as a Mac's or a phone's screen
    is. */
export function screenish(name = '', w = 0, h = 0, kind = 'video') {
  if (
    /screen ?(recording|shot|capture|cast)|screenrecording|rpreplay|cleanshot|\bloom\b|snagit|\bkap\b|\bobs\b/i.test(
      name,
    )
  )
    return true;
  if (kind !== 'video' || !(Math.min(w, h) >= 700)) return false;
  const r = Math.max(w, h) / Math.min(w, h);
  return (r > 1.53 && r < 1.61) || (r > 2.1 && r < 2.2);
}
/** Whether clip `c` is drawn as a screen take with any of this (else as
    any video). */
export const hasFx = (c) =>
  isScreen(c) &&
  (isBackground(c.bgc) ||
    c.zooms?.length > 0 ||
    !!(c.kind === 'video' && cursorNow(c.asset)?.hidden));

/* The cursor's path. */
const crops = new WeakMap(); // data → { [crop]: data seen in it }
/** Cursor `data` as region `k` ([x0, y0, x1, y1], shares of the take)
    sees it: its places and clicks across the region, its size the
    region's, so the cursor's drawn as much larger as the region is shown. */
export function croppedCursor(data, k) {
  const key = k.join(',');
  let by = crops.get(data);
  if (!by) crops.set(data, (by = {}));
  if (by[key]) return by[key];
  const [x0, y0, x1, y1] = k;
  const sx = (v) => Math.round(((v / 10000 - x0) / (x1 - x0)) * 10000),
    sy = (v) => Math.round(((v / 10000 - y0) / (y1 - y0)) * 10000);
  return (by[key] = {
    ...data,
    w: data.w * (x1 - x0),
    h: data.h * (y1 - y0),
    pts: data.pts.map((v, i) =>
      i % 3 === 1 ? sx(v) : i % 3 === 2 ? sy(v) : v,
    ),
    clicks: data.clicks.map(([t, x, y, ...rest]) => [t, sx(x), sy(y), ...rest]),
  });
}
const SMOOTH_RATE = 120;
const paths = new WeakMap(); // data → raw path
/** Cursor `data`'s points: times (s), places (0–1). */
function rawOf(data) {
  let p = paths.get(data);
  if (p) return p;
  const n = Math.floor(data.pts.length / 3);
  const t = new Float64Array(n),
    x = new Float32Array(n),
    y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    t[i] = data.pts[i * 3] / 1000;
    x[i] = data.pts[i * 3 + 1] / 10000;
    y[i] = data.pts[i * 3 + 2] / 10000;
  }
  const shapes = data.shapes.map(([ms, s]) => [ms / 1000, s]);
  const clicks = data.clicks.map(([ms, cx, cy, b]) => ({
    t: ms / 1000,
    x: cx / 10000,
    y: cy / 10000,
    b: b || 0,
  }));
  p = { t, x, y, n, shapes, clicks, end: n ? t[n - 1] : 0, smooth: new Map() };
  paths.set(data, p);
  return p;
}
// The index of the last time in sorted `t` at or before `v` (-1 before).
function before(t, v, n = t.length) {
  let lo = 0,
    hi = n - 1,
    out = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (t[m] <= v) ((out = m), (lo = m + 1));
    else hi = m - 1;
  }
  return out;
}
// Where the raw path is at `v`.
function rawAt(p, v) {
  if (!p.n) return { x: 0.5, y: 0.5 };
  const i = before(p.t, v, p.n);
  if (i < 0) return { x: p.x[0], y: p.y[0] };
  if (i >= p.n - 1) return { x: p.x[p.n - 1], y: p.y[p.n - 1] };
  const k = (v - p.t[i]) / Math.max(1e-6, p.t[i + 1] - p.t[i]);
  return {
    x: p.x[i] + (p.x[i + 1] - p.x[i]) * k,
    y: p.y[i] + (p.y[i + 1] - p.y[i]) * k,
  };
}
/** The cursor's path smoothed by `cs` (0 as it was, 1 smoothest): a
    critically damped spring after it, every 1/120 s. */
function smoothOf(p, cs) {
  const key = Math.round(cs * 100);
  let s = p.smooth.get(key);
  if (s) return s;
  const n = Math.max(2, Math.ceil(p.end * SMOOTH_RATE) + 2);
  const x = new Float32Array(n),
    y = new Float32Array(n);
  const w = 60 - 52 * Math.sqrt(clamp(cs, 0, 1)); // stiffness, per second
  const dt = 1 / SMOOTH_RATE;
  const sub = Math.max(1, Math.ceil(w * dt * 2));
  let first = rawAt(p, 0);
  let px = first.x,
    py = first.y,
    vx = 0,
    vy = 0;
  for (let i = 0; i < n; i++) {
    const to = rawAt(p, i * dt);
    if (cs <= 0.001) {
      px = to.x;
      py = to.y;
    } else
      for (let k = 0; k < sub; k++) {
        const h = dt / sub;
        vx += (w * w * (to.x - px) - 2 * w * vx) * h;
        vy += (w * w * (to.y - py) - 2 * w * vy) * h;
        px += vx * h;
        py += vy * h;
      }
    x[i] = px;
    y[i] = py;
  }
  s = { x, y, n };
  p.smooth.set(key, s);
  return s;
}
/** Where the cursor is at `t` (seconds into the take), smoothed by `cs`. */
export function cursorAt(data, t, cs = 0.5) {
  const p = rawOf(data);
  if (!p.n) return null;
  const s = smoothOf(p, cs);
  const f = clamp(t, 0, p.end) * SMOOTH_RATE;
  const i = Math.min(s.n - 2, Math.floor(f));
  const k = f - i;
  return {
    x: s.x[i] + (s.x[i + 1] - s.x[i]) * k,
    y: s.y[i] + (s.y[i + 1] - s.y[i]) * k,
  };
}
/** The cursor's look at `t`. */
export function shapeAt(data, t) {
  let out = 'arrow';
  for (const [at, s] of rawOf(data).shapes) {
    if (at > t) break;
    out = s;
  }
  return out;
}
/** How long the cursor's been still at `t` (seconds). */
export function stillFor(data, t) {
  const p = rawOf(data);
  const i = before(p.t, t, p.n);
  if (i < 1) return 0;
  // Back to where it last moved by more than a hair.
  const x = p.x[i],
    y = p.y[i];
  for (let j = i; j > 0; j--)
    if (Math.abs(p.x[j - 1] - x) + Math.abs(p.y[j - 1] - y) > 0.0015)
      return Math.max(0, t - p.t[j]);
  return t - p.t[0];
}

/* Zooms made as Screen Studio makes them (autoZooms): the take opens on
   the whole screen; a zoom starts a moment before a burst of clicks in
   what was recorded, all the way in as the first lands, aimed at it;
   clicks that follow within a few seconds, near enough to follow, keep it
   in (the camera pans to them), and so do clicks near it after a longer
   pause with the cursor staying near meanwhile (typing: keys aren't
   recorded, so it holds for the next click); it stays in while the
   cursor's busy in view and goes back out once the cursor rests or
   leaves; zooms close together become one, so it never bounces out and
   in; and the take ends on the whole screen. A press
   in another app, the click that focuses the window as the take opens and
   the one on Stop at its end make no zoom. */
export const AUTO = {
  open: 0.5, // the take shows whole at least this long before a zoom starts
  focus: 1.2, // a click before this, with nothing after it for…
  alone: 1.6, // …this long, only focused the window
  lead: 0.8, // a zoom starts this long before its first click (in by then)
  gap: 2.6, // clicks this close in time…
  reach: 0.36, // …and place (a share of the take) are one burst
  type: 10, // …or this close in time, the cursor near the first meanwhile
  rest: 1.2, // the cursor still this long, or gone further than reach: done
  hold: 1.5, // a zoom stays in at least this long after its last click…
  most: 4.5, // …and at most this long
  min: 2.2, // the shortest zoom, in and out
  bridge: 1.4, // zooms closer than this become one
  close: 0.8, // the take ends whole for at least this long
  stop: 0.6, // presses in the take's last moments (on Stop) don't count
};
// How long before its first click a zoom starts, to be in by then at speed
// `zsp`.
const leadOf = (zsp) => Math.max(AUTO.lead, speedRow(zsp)[2] + 0.05);
// When the cursor's done after click `c`: it rests (still for AUTO.rest) or
// leaves (further than AUTO.reach from it), in seconds into the take.
function activeUntil(p, c) {
  let still = c.t,
    sx = c.x,
    sy = c.y;
  for (let i = Math.max(0, before(p.t, c.t, p.n)); i < p.n; i++) {
    const t = p.t[i];
    if (t <= c.t) continue;
    if (t - still >= AUTO.rest) return still + AUTO.rest;
    if (Math.hypot(p.x[i] - c.x, p.y[i] - c.y) > AUTO.reach) return t;
    if (Math.hypot(p.x[i] - sx, p.y[i] - sy) > 0.006) {
      sx = p.x[i];
      sy = p.y[i];
      still = t;
    }
  }
  return still + AUTO.rest;
}
// Whether the cursor stayed near click `c` (within AUTO.reach) until `t`.
function stayed(p, c, t) {
  for (let i = Math.max(0, before(p.t, c.t, p.n)); i < p.n && p.t[i] < t; i++)
    if (p.t[i] > c.t && Math.hypot(p.x[i] - c.x, p.y[i] - c.y) > AUTO.reach)
      return false;
  return true;
}
// Presses in what was recorded (not in another app beside a window).
const inside = (c) =>
  c.x >= -0.01 && c.x <= 1.01 && c.y >= -0.01 && c.y <= 1.01;
/** Zooms made from cursor `data`'s clicks (AUTO), [[at, dur, scale],
    ...] in seconds into a take `len` seconds long, all the way in by each
    burst's first click at speed `zsp` (ZOOM_SPEEDS). */
export function autoZooms(data, { scale = ZOOM, len, zsp } = {}) {
  const p = rawOf(data);
  const end = len ?? p.end;
  if (!(end > 0)) return [];
  // Presses in what was recorded, and not on Stop.
  const clicks = p.clicks
    .filter((c) => inside(c) && c.t <= end - AUTO.stop)
    .sort((a, b) => a.t - b.t);
  const bursts = [];
  for (const c of clicks) {
    const b = bursts.at(-1);
    const was = b?.at(-1);
    const dt = was ? c.t - was.t : Infinity;
    if (
      was &&
      Math.hypot(c.x - was.x, c.y - was.y) < AUTO.reach &&
      (dt < AUTO.gap || (dt < AUTO.type && stayed(p, was, c.t)))
    )
      b.push(c);
    else bursts.push([c]);
  }
  const out = [];
  for (const b of bursts) {
    // The click that focused the window as the take opened.
    if (b[0].t < AUTO.focus && (b.length === 1 || b[1].t - b[0].t > AUTO.alone))
      b.shift();
    if (!b.length) continue;
    const first = b[0],
      last = b.at(-1);
    const a = Math.max(AUTO.open, first.t - leadOf(zsp));
    let e = Math.min(
      Math.max(activeUntil(p, last), last.t + AUTO.hold),
      last.t + AUTO.most,
      end - AUTO.close,
    );
    if (e - a < AUTO.min) e = Math.min(a + AUTO.min, end - AUTO.close);
    // Too near the end (or the start) to be seen going in and out.
    if (e - a < AUTO.min * 0.75) continue;
    const prev = out.at(-1);
    if (prev && a - (prev[0] + prev[1]) < AUTO.bridge)
      prev[1] = r3(Math.max(prev[0] + prev[1], e) - prev[0]);
    else out.push([r3(a), r3(e - a), scale]);
  }
  return out;
}

/* The camera: how far in it is and where it looks, every 1/60 s, worked
   out once for a clip's zooms, cursor and layout. */
const CAM_RATE = 60;
const cams = new Map();
const CAMS = 24;
/** Where the camera is at `t` (seconds into the take): its scale and the
    middle of what's in view ({ s, x, y }, 0–1 of the box it's in). `map`
    turns a point of the take (0–1) into the box's. */
export function cameraAt(fx, data, t, map, key) {
  const zooms = fx.zooms;
  if (!zooms.length) return { s: 1, x: 0.5, y: 0.5 };
  let cam = cams.get(key);
  if (!cam) {
    cam = cameraOf(zooms, data, fx, map);
    cams.set(key, cam);
    while (cams.size > CAMS) cams.delete(cams.keys().next().value);
  }
  const f = clamp(t, 0, (cam.n - 1) / CAM_RATE) * CAM_RATE;
  const i = Math.min(cam.n - 2, Math.floor(f));
  const k = f - i;
  const at = (a) => a[i] + (a[i + 1] - a[i]) * k;
  return { s: at(cam.s), x: at(cam.x), y: at(cam.y) };
}
// Whether zoom `b` starts where zoom `a` ends (a zoom split in two).
const touch = (a, b) => !!a && !!b && Math.abs(a.at + a.dur - b.at) < 0.02;
// The camera in zoom `z` at `t` ({ s, w }: its scale, and how far it looks
// at the zoom's point rather than the middle, 0–1), or null outside it.
// Coming from zoom `prev`, or going on into `next`, where they touch, it
// goes straight from one zoom to the next, not out and back in.
function zoomAt(z, t, prev, next, ramp = RAMP) {
  if (t < z.at || t >= (next ? next.at : z.at + z.dur)) return null;
  const r = Math.min(ramp, z.dur / 3);
  const into = ease((t - z.at) / r);
  let s = prev ? prev.s + (z.s - prev.s) * into : 1 + (z.s - 1) * into,
    w = prev ? 1 : into;
  if (!next) {
    const out = ease((z.at + z.dur - t) / r);
    s = 1 + (s - 1) * out;
    w *= out;
  }
  return { s, w };
}
function cameraOf(zooms, data, { cs, ramp = RAMP, pan = 5.5, zsp }, map) {
  const end = Math.max(...zooms.map((z) => z.at + z.dur)) + 1;
  const n = Math.ceil(end * CAM_RATE) + 2;
  const S = new Float32Array(n),
    X = new Float32Array(n),
    Y = new Float32Array(n);
  let cx = 0.5,
    cy = 0.5,
    was = null,
    from = null;
  const dt = 1 / CAM_RATE;
  const prev = zooms.map((z, k) =>
    touch(zooms[k - 1], z) ? zooms[k - 1] : null,
  );
  const next = zooms.map((z, k) =>
    touch(z, zooms[k + 1]) ? zooms[k + 1] : null,
  );
  // A following zoom from out heads for its first click, not for where the
  // cursor is as it starts (a lead before it, on its way there): there
  // until that click lands, then after the cursor.
  const clicks = data ? rawOf(data).clicks.filter(inside) : [];
  const aims = zooms.map((z, k) =>
    z.x == null && !prev[k]
      ? clicks.find(
          (c) =>
            c.t >= z.at && c.t <= z.at + Math.min(z.dur, leadOf(zsp) + ramp),
        ) || null
      : null,
  );
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    // The zoom the camera's in now.
    let z = null,
      at = null,
      aim = null;
    for (let k = 0; k < zooms.length && !z; k++) {
      at = zoomAt(zooms[k], t, prev[k], next[k], ramp);
      if (at) ((z = zooms[k]), (aim = aims[k]));
    }
    const s = at ? at.s : 1;
    if (z) {
      const raw =
        z.x != null
          ? { x: z.x, y: z.y }
          : aim && t < aim.t
            ? aim
            : data
              ? cursorAt(data, t, Math.max(cs, 0.35))
              : { x: 0.5, y: 0.5 };
      const f = map(raw);
      if (z !== was) {
        // Going on from the zoom before it: from where the camera was, to
        // its point over its ramp (or following on, when both follow).
        // From out: straight for its point.
        from =
          touch(was, z) && !(z.x == null && was.x == null)
            ? { x: cx, y: cy, t }
            : null;
        if (!touch(was, z)) {
          cx = f.x;
          cy = f.y;
        }
      }
      const r = Math.min(ramp, z.dur / 3);
      if (from && t - from.t < r) {
        const q = ease((t - from.t) / r);
        cx = from.x + (f.x - from.x) * q;
        cy = from.y + (f.y - from.y) * q;
      } else if (z === was || touch(was, z)) {
        // Following: the camera moves only as the point nears the edge of
        // what's in view, and then smoothly.
        const h = 0.5 / s;
        const edge = h * 0.55;
        const wx =
          Math.abs(f.x - cx) > edge ? f.x - Math.sign(f.x - cx) * edge : cx;
        const wy =
          Math.abs(f.y - cy) > edge ? f.y - Math.sign(f.y - cy) * edge : cy;
        const k = 1 - Math.exp(-pan * dt);
        cx += (wx - cx) * k;
        cy += (wy - cy) * k;
      }
    }
    was = z;
    // Going out, the view comes back to the middle as the scale does.
    const h = 0.5 / s;
    const w = at ? at.w : 0;
    S[i] = s;
    X[i] = clamp(0.5 + (cx - 0.5) * w, h, 1 - h);
    Y[i] = clamp(0.5 + (cy - 0.5) * w, h, 1 - h);
  }
  return { s: S, x: X, y: Y, n };
}

/* Drawing. */
/** The box a screen clip is drawn in (frame pixels, around the clip's
    middle) and its window in it, for a take `mw` × `mh`: the whole frame
    when it has a background (the window inset in it), else the take
    fitted. */
export function layoutOf(fx, c, F, mw, mh, fit) {
  if (fx.bgc !== 'none') {
    const pad = fx.pad * Math.min(F.w, F.h);
    const k = Math.min((F.w - pad * 2) / mw, (F.h - pad * 2) / mh);
    return { bw: F.w, bh: F.h, ww: mw * k, wh: mh * k };
  }
  const [bw, bh] = fit(mw, mh, F, c.fit);
  return { bw, bh, ww: bw, wh: bh };
}
// Background `id` over the box, `w` × `h`: a gradient and its soft
// lights, a colour, or take frame `m` (its region `k`) blurred to fill it.
// (A page's video, framed, has the same: motionExport.js.)
export function fill(ctx, id, w, h, m, k) {
  if (id === 'blur') return blurred(ctx, w, h, m, k);
  const b = HEX.test(id) ? { cols: [id] } : BG[id];
  if (!b) return;
  const { cols, lights } = b;
  const g = ctx.createLinearGradient(0, 0, w, h);
  cols.forEach((c, i) =>
    g.addColorStop(cols.length > 1 ? i / (cols.length - 1) : 0, c),
  );
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  for (const [x, y, r, c] of lights || []) {
    const q = ctx.createRadialGradient(
      x * w,
      y * h,
      0,
      x * w,
      y * h,
      r * Math.max(w, h),
    );
    q.addColorStop(0, c);
    q.addColorStop(1, c + '00');
    ctx.fillStyle = q;
    ctx.fillRect(0, 0, w, h);
  }
  // A soft light from the top.
  const r = ctx.createRadialGradient(
    w * 0.3,
    0,
    0,
    w * 0.3,
    0,
    Math.max(w, h) * 0.9,
  );
  r.addColorStop(0, 'rgba(255, 255, 255, 0.10)');
  r.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, w, h);
}
// The take itself behind it, filling the box: made small, blurred there and
// drawn back up (a blur that costs the same at any size), a little darker.
const SCREEN_BG = 'blur(4px) saturate(1.25)';
const SCREEN_BG_STEPS = filterSteps(SCREEN_BG);
export function blurred(ctx, w, h, m, k) {
  const img = m.img;
  const iw =
      img.videoWidth ||
      img.naturalWidth ||
      img.displayWidth ||
      img.width ||
      m.w,
    ih =
      img.videoHeight ||
      img.naturalHeight ||
      img.displayHeight ||
      img.height ||
      m.h;
  const [sx, sy, sw, sh] = k
    ? [k[0] * iw, k[1] * ih, (k[2] - k[0]) * iw, (k[3] - k[1]) * ih]
    : [0, 0, iw, ih];
  // Covering the box.
  const s = Math.max(w / sw, h / sh);
  const dw = sw * s,
    dh = sh * s;
  const small = 96;
  const p = pad(
    'screen-bg',
    small,
    Math.max(2, Math.round((small * dh) / dw)),
    ctx.canvas,
  );
  ctx.save();
  if (p) {
    p.ctx.filter = SCREEN_BG;
    // (Past its edges, so the blur doesn't fade them in.)
    p.ctx.drawImage(
      img,
      sx,
      sy,
      sw,
      sh,
      -6,
      -6,
      p.canvas.width + 12,
      p.canvas.height + 12,
    );
    p.ctx.filter = 'none';
    if (NO_CANVAS_FILTER) filterCanvas(p.canvas, SCREEN_BG_STEPS);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(p.canvas, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else ctx.drawImage(img, sx, sy, sw, sh, (w - dw) / 2, (h - dh) / 2, dw, dh);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/** Draws screen clip `c` showing take frame `m` ({ img, w, h }) at `t`
    seconds into the take, on `ctx` placed at the clip's middle (frame
    pixels): its background, window, cursor and rings, zoomed, and blurred
    as Screen Studio blurs them (motionBlur.js): the picture once, sharp,
    smeared along the camera's move while the shutter's open (a zoom
    outwards from where it zooms), the cursor along its own. `fit`:
    frame.js fitSize. `fps`: the edit's (its shutter). */
export function drawScreen(ctx, c, F, m, t, { fit, fps = 30 } = {}) {
  const fx = fxOf(c);
  // A region of the screen: drawn as though it were the whole take.
  const k = cropOf(c);
  const whole = c.asset ? cursorNow(c.asset) : null;
  const data = whole && k ? croppedCursor(whole, k) : whole;
  const L = layoutOf(
    fx,
    c,
    F,
    k ? m.w * (k[2] - k[0]) : m.w,
    k ? m.h * (k[3] - k[1]) : m.h,
    fit,
  );
  const ox = (L.bw - L.ww) / 2,
    oy = (L.bh - L.wh) / 2;
  const map = (q) => ({
    x: (ox + q.x * L.ww) / L.bw,
    y: (oy + q.y * L.wh) / L.bh,
  });
  // (Worked out again once its cursor is read: drawn before, from its
  // poster, its zooms had aimed at the middle for good.)
  const key = `${c.asset}|${data ? 'cursor' : 'none'}|${JSON.stringify(c.zooms || [])}|${fx.cs}|${fx.zsp}|${k ? k.join(',') : ''}|${Math.round(L.bw)}x${Math.round(L.bh)}|${Math.round(L.ww)}x${Math.round(L.wh)}`;
  const camAt = (v) => cameraAt(fx, data, v, map, key);
  const shutter = fx.mb / fps;
  const tr = ctx.getTransform();
  const px = Math.hypot(tr.a, tr.b) || 1;
  const cam = camAt(t);
  ctx.save();
  ctx.translate(-L.bw / 2, -L.bh / 2);
  ctx.beginPath();
  ctx.rect(0, 0, L.bw, L.bh);
  ctx.clip();
  // The background and window: smeared when the camera moves enough to see.
  const W = Math.max(1, Math.round(L.bw * px)),
    H = Math.max(1, Math.round(L.bh * px));
  const plan =
    shutter > 0 && fx.zooms.length
      ? cameraBlur(
          camAt(t - shutter / 2),
          cam,
          camAt(t + shutter / 2),
          L,
          px,
          W,
          H,
        )
      : null;
  let done = false;
  if (plan) {
    const p = pad('scene', W, H);
    if (p) {
      p.ctx.setTransform(px, 0, 0, px, 0, 0);
      view(p.ctx, cam, L);
      scene(p.ctx, fx, L, ox, oy, m, k);
      const out = smear(p.canvas, W, H, plan.a, plan.b, plan.n);
      if (out) {
        ctx.drawImage(out, 0, 0, L.bw, L.bh);
        done = true;
      }
    }
  }
  if (!done) {
    ctx.save();
    view(ctx, cam, L);
    scene(ctx, fx, L, ox, oy, m, k);
    ctx.restore();
  }
  if (data)
    pointer(
      ctx,
      fx,
      L,
      ox,
      oy,
      data,
      t,
      cam,
      shutter > 0 ? camAt : null,
      shutter,
      px,
    );
  ctx.restore();
}
/** The camera's move while the shutter's open, from `a` (its opening) to
    `b` (its close) about `t`, as the field pixels of the box (`px` a box
    unit, `w` × `h` pixels) move along: m(o) = a·o + b, and the samples
    each takes; null when it's too little to see. */
export function cameraBlur(a, t, b, L, px, w, h) {
  const d = (q) => [-(q.s * q.x - 0.5) * L.bw, -(q.s * q.y - 0.5) * L.bh];
  const da = d(a),
    db = d(b),
    dt = d(t);
  const k = (b.s - a.s) / t.s;
  const off = [
    (db[0] - da[0] - k * dt[0]) * px,
    (db[1] - da[1] - k * dt[1]) * px,
  ];
  const n = tapsFor(longest(k, off, w, h));
  return n ? { a: k, b: off, n } : null;
}
// The camera: what's in view, `cam`, of the box.
function view(ctx, cam, L) {
  ctx.translate(-(cam.s * cam.x - 0.5) * L.bw, -(cam.s * cam.y - 0.5) * L.bh);
  ctx.scale(cam.s, cam.s);
}
// The background and the window, unzoomed, in the box.
function scene(ctx, fx, L, ox, oy, m, k = null) {
  if (fx.bgc !== 'none') fill(ctx, fx.bgc, L.bw, L.bh, m, k);
  const r = Math.min(fx.rad, L.ww / 2, L.wh / 2);
  const px = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  if (fx.shadow) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ox, oy, L.ww, L.wh, r);
    // As deep as it's set (half as it starts).
    ctx.shadowColor = `rgba(0, 0, 0, ${(0.76 * fx.sh).toFixed(3)})`;
    ctx.shadowBlur = Math.min(L.ww, L.wh) * 0.12 * fx.sh * px;
    ctx.shadowOffsetY = Math.min(L.ww, L.wh) * 0.036 * fx.sh * px;
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  if (r > 0.5) {
    ctx.beginPath();
    ctx.roundRect(ox, oy, L.ww, L.wh, r);
    ctx.clip();
  }
  // Only its region, when it has one (in the picture's own pixels: a
  // video may be decoded smaller than it is).
  const img = m.img;
  const iw =
      img.videoWidth ||
      img.naturalWidth ||
      img.displayWidth ||
      img.width ||
      m.w,
    ih =
      img.videoHeight ||
      img.naturalHeight ||
      img.displayHeight ||
      img.height ||
      m.h;
  if (k)
    ctx.drawImage(
      img,
      k[0] * iw,
      k[1] * ih,
      (k[2] - k[0]) * iw,
      (k[3] - k[1]) * ih,
      ox,
      oy,
      L.ww,
      L.wh,
    );
  else ctx.drawImage(img, ox, oy, L.ww, L.wh);
  ctx.restore();
}
// The rings where it clicked and the cursor, when it's Fil's to draw (the
// page's own was hidden), over the box at `t` as camera `cam` shows it;
// the cursor smeared along where it went while the shutter was open
// (`camAt`, the camera then), as the window is.
function pointer(ctx, fx, L, ox, oy, data, t, cam, camAt, shutter, px) {
  const unit = (L.ww / data.w) * (data.hidden ? fx.cz : 1);
  if (fx.clk) {
    ctx.save();
    view(ctx, cam, L);
    rings(ctx, data, t, ox, oy, L, unit, takesColour(fx.cst) ? fx.cc : null);
    ctx.restore();
  }
  if (!data.hidden) return;
  let a = 1;
  if (fx.ch) {
    const still = stillFor(data, t);
    a = still > 1.5 ? clamp(1 - (still - 1.5) / 0.3, 0, 1) : 1;
  }
  // Past the edges of what's recorded (over another app beside a window
  // that was): faded out, gone 3% of the way past them.
  a *= edgeFade(cursorAt(data, t, fx.cs));
  if (a <= 0.01) return;
  const shape = shapeAt(data, t);
  if (shape === 'none') return;
  // Where it is in the box, and in view (the camera then).
  const inBox = (v) => {
    const p = cursorAt(data, v, fx.cs);
    return p && [ox + p.x * L.ww, oy + p.y * L.wh];
  };
  const shown = (q, k) =>
    q && [
      k.s * q[0] - (k.s * k.x - 0.5) * L.bw,
      k.s * q[1] - (k.s * k.y - 0.5) * L.bh,
    ];
  const here = inBox(t);
  if (!here) return;
  // A touch presses in as it clicks; it leans as it moves.
  const tilt = fx.ct ? tiltAt(data, t, fx.cs) : 0;
  const look = {
    style: fx.cst,
    colour: fx.cc,
    press: fx.cst === 'touch' ? pressAt(data, t) : 0,
    tilt,
  };
  const draw = (g) => {
    g.save();
    view(g, cam, L);
    drawCursor(g, shape, here[0], here[1], unit, a, look);
    g.restore();
  };
  if (camAt) {
    const p0 = shown(inBox(t - shutter / 2), camAt(t - shutter / 2)),
      p1 = shown(inBox(t + shutter / 2), camAt(t + shutter / 2));
    const v = p0 && p1 ? [(p1[0] - p0[0]) * px, (p1[1] - p0[1]) * px] : [0, 0];
    const n = tapsFor(Math.hypot(v[0], v[1]));
    if (n) {
      // The cursor alone, sharp, in a picture just big enough for its streak.
      const at = shown(here, cam);
      const r = unit * cam.s * 34 + 4 / px;
      const x0 = at[0] - r - Math.abs(v[0]) / px / 2,
        y0 = at[1] - r - Math.abs(v[1]) / px / 2;
      const w = Math.ceil((2 * r + Math.abs(v[0]) / px) * px),
        h = Math.ceil((2 * r + Math.abs(v[1]) / px) * px);
      const p = w * h < 4e6 && pad('cursor', w, h);
      if (p) {
        p.ctx.setTransform(px, 0, 0, px, -x0 * px, -y0 * px);
        draw(p.ctx);
        const out = smear(p.canvas, w, h, 0, v, n);
        if (out) {
          ctx.drawImage(out, x0, y0, w / px, h / px);
          return;
        }
      }
    }
  }
  draw(ctx);
}
/** How far the cursor leans as it moves at `t` (radians, clockwise as it
    heads right): its tail trailing, as a pointer pulled along by its tip,
    upright again as it slows. */
export function tiltAt(data, t, cs = 0.5) {
  const s = Math.max(cs, 0.6);
  const a = cursorAt(data, t - 0.08, s),
    b = cursorAt(data, t, s);
  if (!a || !b) return 0;
  // Across the take a second.
  const vx = (b.x - a.x) / 0.08;
  return clamp(vx * 0.3, -0.35, 0.35);
}
/** How far a click has pressed the cursor in at `t` (0–1): at once, then
    back out over a quarter of a second. */
export function pressAt(data, t) {
  let out = 0;
  for (const c of rawOf(data).clicks) {
    const age = t - c.t;
    if (age < 0) continue;
    if (age < 0.06) out = Math.max(out, age / 0.06);
    else if (age < 0.31) out = Math.max(out, 1 - (age - 0.06) / 0.25);
  }
  return out;
}
// A ring growing and fading where it clicked, for a moment after: blue,
// or the cursor's colour.
/** The clicks of cursor `data` showing a ring at `t` (half a second
    each): not one outside what's recorded (in another app beside it). */
export const ringsAt = (data, t) =>
  rawOf(data).clicks.filter(
    (c) =>
      t >= c.t &&
      t - c.t <= 0.5 &&
      c.x >= 0 &&
      c.x <= 1 &&
      c.y >= 0 &&
      c.y <= 1,
  );
/** How much of the cursor shows at `p` (0–1 of what's recorded): all of it
    inside, fading out to none 3% of the way past the edges. */
export const edgeFade = (p) =>
  p ? clamp(1 - Math.max(0, -p.x, p.x - 1, -p.y, p.y - 1) / 0.03, 0, 1) : 1;
function rings(ctx, data, t, ox, oy, L, unit, colour) {
  for (const c of ringsAt(data, t)) {
    const age = t - c.t;
    const q = age / 0.5;
    const x = ox + c.x * L.ww,
      y = oy + c.y * L.wh;
    ctx.save();
    ctx.globalAlpha *= (1 - q) * 0.9;
    ctx.beginPath();
    ctx.arc(x, y, unit * (5 + 16 * ease(q)), 0, Math.PI * 2);
    ctx.lineWidth = unit * 2.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.stroke();
    ctx.lineWidth = unit * 0.9;
    ctx.strokeStyle = colour || 'rgba(10, 132, 255, 0.95)';
    ctx.stroke();
    ctx.restore();
  }
}
