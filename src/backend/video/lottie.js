import {
  frameOf,
  groupsOf,
  lengthOf,
  mediaOf,
  sourceTime,
  trackOf,
  withMembers,
} from './edit.js';
import { FIELD_KEYS, keyedAt } from './keys.js';
import {
  drawFrame,
  drawSeen,
  fontOf,
  partsOf,
  seeThrough,
  shotsAt,
  textLayout,
  unitLooks,
} from './frame.js';
import { animsOf, wipeRect } from './anims.js';
import { LENS_SHAPES, drawShape } from './shapes.js';
import { capOf, drawCaptions } from './captions.js';
import { isScreen, zoomsOf } from './screenFx.js';
import { loadCursor } from './cursorTrack.js';
import { mediabunny } from './media.js';
import { Frames, loadFonts, orStop, pictureOf } from './render.js';
import { cutsReady } from './cutout.js';
import { mattesOf, planOf, throughOf } from './trackMattes.js';
import { cssOf } from '../effects.js';

/* A video edit as a Lottie (the Export's Lottie): an animation players
   draw from its layers, sharp at any size, for apps and websites. What
   Lottie can hold is made of its own layers: words are text layers (a
   line, a word or a letter each, as they're animated), shapes are shape
   layers (their paths, fills and lines, drawn on with trim paths), and a
   picture is drawn once into the file, then moved, sized, turned and faded
   by keyframes. Each layer's motion is read from frame.js as the preview
   draws it, a frame at a time (keyframes, eases, paths, animations,
   groups, transitions), then thinned to the keyframes that matter. A clip
   seen through a matte (trackMattes.js) is one of Lottie's own track
   mattes, its matte the layer just over it (a copy for each clip seen
   through it); a group seen through one, all of it in one composition.
   Keyed looks are the layers' own keyframes too: words' colour (their text
   again as it changes), a shape's fill, line, line width, corners and size (its paths
   and colours keyed), so long as its outline keeps its form. What it can't
   hold, videos, HTML scenes, screen recordings that zoom, blur and pixelate
   boxes, captions, other keyed looks, and a group with effects of its own,
   goes in as pictures, SEQ_FPS a second, a picture only where it changed.
   No sound. */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r2 = (n) => Math.round(n * 100) / 100;
/** Pictures a second for what goes in as pictures, and how sharp (their
    short side, frame pixels being 1080): half size unless asked sharp
    (`short`, up to the frame's own: about three times the file). */
export const SEQ_FPS = 12;
export const SEQ_SHORT = 540;
/** How sharp pictures go in at, their short side, for an export asked at
    `short` (lottieOf): half the frame's unless asked more, up to all of it. */
export const seqShort = (F, short) =>
  Math.round(clamp(Number(short) || SEQ_SHORT, SEQ_SHORT, Math.min(F.w, F.h)));
// A picture drawn into the file: up to this sharp on its long side.
const PIC_MOST = 2400;
const abort = () => new DOMException('The export was stopped.', 'AbortError');

/* Keyframes. */
/** Keyframes thinned (frame `t` and value `v`, a number or a list): kept
    only where a straight line from the last one kept would stray more
    than `tol` from what's between. */
export function thin(t, v, tol) {
  const n = t.length;
  if (n <= 2) return [...Array(n).keys()];
  const at = (i) => (Array.isArray(v[i]) ? v[i] : [v[i]]);
  const keep = [0];
  let a = 0;
  for (let b = 2; b < n; b++) {
    const va = at(a),
      vb = at(b);
    let ok = true;
    for (let j = a + 1; j < b && ok; j++) {
      const q = (t[j] - t[a]) / (t[b] - t[a]);
      const vj = at(j);
      for (let d = 0; d < va.length; d++)
        if (Math.abs(va[d] + (vb[d] - va[d]) * q - vj[d]) > tol) ok = false;
    }
    if (!ok) {
      keep.push(b - 1);
      a = b - 1;
    }
  }
  keep.push(n - 1);
  return keep;
}
/** A Lottie property from values `v` at frames `t`: still when they all
    are (within `tol`), else keyframes going straight from one to the
    next. */
export function prop(t, v, tol = 0.01) {
  const wrap = (x) => (Array.isArray(x) ? x.map(r2) : [r2(x)]);
  const first = v[0];
  const still = v.every((x) =>
    Array.isArray(x)
      ? x.every((d, i) => Math.abs(d - first[i]) <= tol)
      : Math.abs(x - first) <= tol,
  );
  if (still || t.length < 2)
    return { a: 0, k: Array.isArray(first) ? first.map(r2) : r2(first) };
  const idx = thin(t, v, tol);
  return {
    a: 1,
    k: idx.map((i, j) =>
      j < idx.length - 1
        ? {
            t: t[i],
            s: wrap(v[i]),
            i: { x: [1], y: [1] },
            o: { x: [0], y: [0] },
          }
        : { t: t[i], s: wrap(v[i]) },
    ),
  };
}

/* Colours. */
let paint = null;
/** CSS colour `c` as [r, g, b] (0–1) and its opacity (0–1). */
export function colourOf(c) {
  let v = String(c || '#000').trim();
  if (!/^#|^rgba?\(/i.test(v) && typeof OffscreenCanvas !== 'undefined') {
    paint ||= new OffscreenCanvas(1, 1).getContext('2d');
    paint.fillStyle = '#000';
    paint.fillStyle = v;
    v = String(paint.fillStyle);
  }
  let m = v.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16) / 255;
    return { rgb: [n(0), n(2), n(4)], a: h.length === 8 ? n(6) : 1 };
  }
  m = v.match(/^rgba?\(([^)]+)\)/i);
  if (m) {
    const p = m[1]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(parseFloat);
    return { rgb: [p[0] / 255, p[1] / 255, p[2] / 255], a: p[3] ?? 1 };
  }
  return { rgb: [0, 0, 0], a: 1 };
}

/* Paths: a canvas path recorded (pathRecorder), as Lottie's. */
const K = 0.5522847498; // a quarter circle's handles
/** A stand-in for a canvas 2D context that keeps what's drawn on it as
    Lottie paths: `ops` [{ paths, fill?, stroke?, alpha }], each path
    { v, i, o, c } (vertices and their handles, closed). Only what shapes.js
    draws with: paths, fills and lines. */
export function pathRecorder() {
  const ops = [];
  let paths = [],
    cur = null;
  const st = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
  };
  const stack = [];
  const start = (x, y) => {
    cur = { v: [[x, y]], i: [[0, 0]], o: [[0, 0]], c: false };
    paths.push(cur);
  };
  const last = () => cur.v[cur.v.length - 1];
  const line = (x, y) => {
    if (!cur) return start(x, y);
    cur.v.push([x, y]);
    cur.i.push([0, 0]);
    cur.o.push([0, 0]);
  };
  const cubic = (c1x, c1y, c2x, c2y, x, y) => {
    if (!cur) start(c1x, c1y);
    const p = last();
    cur.o[cur.o.length - 1] = [c1x - p[0], c1y - p[1]];
    cur.v.push([x, y]);
    cur.i.push([c2x - x, c2y - y]);
    cur.o.push([0, 0]);
  };
  // An arc of an ellipse (radii rx, ry about cx, cy) from a0 to a1, in
  // quarter turns at most.
  const arc = (cx, cy, rx, ry, a0, a1, ccw) => {
    let sweep = a1 - a0;
    if (!ccw && sweep < 0) sweep += Math.PI * 2;
    if (ccw && sweep > 0) sweep -= Math.PI * 2;
    if (Math.abs(a1 - a0) >= Math.PI * 2 - 1e-6)
      sweep = ccw ? -Math.PI * 2 : Math.PI * 2;
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const d = sweep / n;
    const k = (4 / 3) * Math.tan(d / 4);
    const pt = (a) => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    const p0 = pt(a0);
    if (!cur) start(...p0);
    else line(...p0);
    for (let j = 0; j < n; j++) {
      const s = a0 + d * j,
        e = s + d;
      const ps = pt(s),
        pe = pt(e);
      cubic(
        ps[0] - k * rx * Math.sin(s),
        ps[1] + k * ry * Math.cos(s),
        pe[0] + k * rx * Math.sin(e),
        pe[1] - k * ry * Math.cos(e),
        pe[0],
        pe[1],
      );
    }
    // All the way round: a closed shape.
    if (Math.abs(sweep) >= Math.PI * 2 - 1e-6) ctx.closePath();
  };
  const ctx = {
    ...st,
    ops,
    save: () => stack.push({ ...pick(ctx) }),
    restore: () => Object.assign(ctx, stack.pop() || {}),
    beginPath: () => {
      paths = [];
      cur = null;
    },
    moveTo: (x, y) => start(x, y),
    lineTo: (x, y) => line(x, y),
    bezierCurveTo: (a, b, c, d, x, y) => cubic(a, b, c, d, x, y),
    quadraticCurveTo: (qx, qy, x, y) => {
      if (!cur) start(qx, qy);
      const p = last();
      cubic(
        p[0] + (2 / 3) * (qx - p[0]),
        p[1] + (2 / 3) * (qy - p[1]),
        x + (2 / 3) * (qx - x),
        y + (2 / 3) * (qy - y),
        x,
        y,
      );
    },
    closePath: () => {
      if (!cur) return;
      // (A last vertex on the first is the same point.)
      const a = cur.v[0],
        b = last();
      if (cur.v.length > 1 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) {
        cur.i[0] = cur.i.pop();
        cur.v.pop();
        cur.o.pop();
      }
      cur.c = true;
      cur = null;
    },
    arc: (x, y, r, a0, a1, ccw = false) => arc(x, y, r, r, a0, a1, ccw),
    ellipse: (x, y, rx, ry, rot, a0, a1, ccw = false) =>
      arc(x, y, rx, ry, a0, a1, ccw),
    rect: (x, y, w, h) => {
      start(x, y);
      line(x + w, y);
      line(x + w, y + h);
      line(x, y + h);
      ctx.closePath();
    },
    roundRect: (x, y, w, h, r = 0) => {
      const rr = clamp(
        Array.isArray(r) ? r[0] || 0 : r || 0,
        0,
        Math.min(Math.abs(w), Math.abs(h)) / 2,
      );
      if (rr <= 0) return ctx.rect(x, y, w, h);
      const k = rr * K;
      start(x + rr, y);
      line(x + w - rr, y);
      cubic(x + w - rr + k, y, x + w, y + rr - k, x + w, y + rr);
      line(x + w, y + h - rr);
      cubic(x + w, y + h - rr + k, x + w - rr + k, y + h, x + w - rr, y + h);
      line(x + rr, y + h);
      cubic(x + rr - k, y + h, x, y + h - rr + k, x, y + h - rr);
      line(x, y + rr);
      cubic(x, y + rr - k, x + rr - k, y, x + rr, y);
      ctx.closePath();
    },
    fill: () =>
      ops.push({
        paths: paths.map(copyPath),
        fill: ctx.fillStyle,
        alpha: ctx.globalAlpha,
      }),
    stroke: () =>
      ops.push({
        paths: paths.map(copyPath),
        stroke: {
          colour: ctx.strokeStyle,
          w: ctx.lineWidth,
          cap: ctx.lineCap,
          join: ctx.lineJoin,
        },
        alpha: ctx.globalAlpha,
      }),
    setLineDash: () => {},
    clip: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  return ctx;
}
const pick = (c) => ({
  fillStyle: c.fillStyle,
  strokeStyle: c.strokeStyle,
  lineWidth: c.lineWidth,
  lineCap: c.lineCap,
  lineJoin: c.lineJoin,
  globalAlpha: c.globalAlpha,
});
const copyPath = (p) => ({
  v: p.v.map((q) => q.map(r2)),
  i: p.i.map((q) => q.map(r2)),
  o: p.o.map((q) => q.map(r2)),
  c: p.c,
});

const CAPS = { butt: 1, round: 2, square: 3 },
  JOINS = { miter: 1, round: 2, bevel: 3 };
const still = (k) => ({ a: 0, k });
const TR = () => ({
  ty: 'tr',
  p: still([0, 0]),
  a: still([0, 0]),
  s: still([100, 100]),
  r: still(0),
  o: still(100),
  sk: still(0),
  sa: still(0),
});
/** What a recorder drew (pathRecorder's `ops`) as Lottie shape groups, the
    lines drawn on as far as `trim` says (a property of 0–100), when given. */
export function shapeGroups(ops, trim = null) {
  return ops.map((op, n) => {
    const it = op.paths.map((p) => ({
      ty: 'sh',
      ks: still({ i: p.i, o: p.o, v: p.v, c: p.c }),
    }));
    if (op.fill) {
      const { rgb, a } = colourOf(op.fill);
      it.push({
        ty: 'fl',
        c: still([...rgb.map(r2), 1]),
        o: still(r2(a * 100)),
        r: 1,
      });
    } else {
      const { rgb, a } = colourOf(op.stroke.colour);
      if (trim) it.push({ ty: 'tm', s: still(0), e: trim, o: still(0), m: 1 });
      it.push({
        ty: 'st',
        c: still([...rgb.map(r2), 1]),
        o: still(r2(a * 100)),
        w: still(r2(op.stroke.w)),
        lc: CAPS[op.stroke.cap] || 2,
        lj: JOINS[op.stroke.join] || 2,
        ml: 4,
      });
    }
    const tr = TR();
    tr.o = still(r2((op.alpha ?? 1) * 100));
    it.push(tr);
    return { ty: 'gr', nm: `${op.fill ? 'Fill' : 'Line'} ${n + 1}`, it };
  });
}

/** What a recorder drew at each frame `t` (`recs`, pathRecorder `ops` of the
    same form) as Lottie shape groups whose paths, colours and line widths
    are keyed where they change (a shape's keyed looks); null when their
    form changes. */
export function movingGroups(t, recs, trim = null) {
  if (recs.some((ops) => formOf(ops) !== formOf(recs[0]))) return null;
  const keyedAs = (vs, tol) => prop(t, vs, tol);
  return recs[0].map((op0, n) => {
    const ops = recs.map((r) => r[n]);
    const it = op0.paths.map((_, j) => {
      const paths = ops.map((o) => o.paths[j]);
      const same = paths.every(
        (x) => JSON.stringify(x) === JSON.stringify(paths[0]),
      );
      return {
        ty: 'sh',
        ks: same ? still(paths[0]) : { a: 1, k: thinPaths(t, paths) },
      };
    });
    const cols = ops.map((o) => colourOf(o.fill || o.stroke.colour));
    const c = keyedAs(
      cols.map((x) => [...x.rgb, 1]),
      0.002,
    );
    const o = keyedAs(
      cols.map((x) => x.a * 100),
      0.2,
    );
    if (op0.fill) it.push({ ty: 'fl', c, o, r: 1 });
    else {
      if (trim) it.push({ ty: 'tm', s: still(0), e: trim, o: still(0), m: 1 });
      it.push({
        ty: 'st',
        c,
        o,
        w: keyedAs(
          ops.map((x) => x.stroke.w),
          0.05,
        ),
        lc: CAPS[op0.stroke.cap] || 2,
        lj: JOINS[op0.stroke.join] || 2,
        ml: 4,
      });
    }
    const tr = TR();
    tr.o = keyedAs(
      ops.map((x) => (x.alpha ?? 1) * 100),
      0.2,
    );
    it.push(tr);
    return { ty: 'gr', nm: `${op0.fill ? 'Fill' : 'Line'} ${n + 1}`, it };
  });
}

/* Transforms. */
// Where a shot's local point (0, 0) of a part drawn about (`cx`, `cy`) goes
// on the frame, and its turn and size: its group's place, then its pose.
function worldOf(shot, cx, cy) {
  const P = shot.pose,
    g = shot.group;
  let x = cx + P.x,
    y = cy + P.y,
    rot = P.rot || 0,
    s = P.s;
  if (g) {
    const a = ((g.rot || 0) * Math.PI) / 180;
    const dx = (x - g.cx) * g.s,
      dy = (y - g.cy) * g.s;
    x = g.cx + g.x + dx * Math.cos(a) - dy * Math.sin(a);
    y = g.cy + g.y + dx * Math.sin(a) + dy * Math.cos(a);
    rot += g.rot || 0;
    s *= g.s;
  }
  return { x, y, rot, s };
}
// World `w` then a point (`u`, `v`) of what it places: where that point is.
function apply(w, u, v) {
  const a = (w.rot * Math.PI) / 180;
  return [
    w.x + (u * Math.cos(a) - v * Math.sin(a)) * w.s,
    w.y + (u * Math.sin(a) + v * Math.cos(a)) * w.s,
  ];
}
// World `w`, then a part's own moves (unitLooks' ['move', x, y, rot, s, cx,
// cy]), then a point: as one place, turn and size.
function moved(w, ops) {
  let m = { x: 0, y: 0, rot: 0, s: 1 };
  for (const o of ops) {
    if (o[0] !== 'move') continue;
    const [, x, y, rot, s, cx, cy] = o;
    // m ∘ T(x, y) R(rot) S(s) T(-cx, -cy)
    const inner = { x, y, rot, s };
    const [px, py] = apply(m, inner.x, inner.y);
    const nm = { x: px, y: py, rot: m.rot + rot, s: m.s * s };
    const [qx, qy] = apply(nm, -cx, -cy);
    m = { x: qx, y: qy, rot: nm.rot, s: nm.s };
  }
  const [x, y] = apply(w, m.x, m.y);
  return { x, y, rot: w.rot + m.rot, s: w.s * m.s };
}
// The keyframes of a layer placed at `ws` (each frame's world, null where
// it isn't shown), its content's (0, 0) at local point (`ax`, `ay`).
function transform(frames, ws, ops, { ax = 0, ay = 0 } = {}) {
  const t = frames;
  return {
    a: still([r2(ax), r2(ay), 0]),
    p: prop(
      t,
      ws.map((w) => [w.x, w.y, 0]),
      0.3,
    ),
    s: prop(
      t,
      ws.map((w) => [w.s * 100, w.s * 100, 100]),
      0.15,
    ),
    r: prop(
      t,
      ws.map((w) => w.rot),
      0.05,
    ),
    o: prop(
      t,
      ops.map((o) => clamp(o, 0, 1) * 100),
      0.4,
    ),
  };
}
const blurFx = (t, blur) => ({
  ty: 29,
  nm: 'Gaussian Blur',
  np: 5,
  mn: 'ADBE Gaussian Blur 2',
  ix: 1,
  en: 1,
  // (Lottie's blurriness is about three times the blur's spread.)
  ef: [
    {
      ty: 0,
      nm: 'Blurriness',
      mn: 'ADBE Gaussian Blur 2-0001',
      ix: 1,
      v: prop(
        t,
        blur.map((b) => b / 0.3),
        0.5,
      ),
    },
    {
      ty: 7,
      nm: 'Blur Dimensions',
      mn: 'ADBE Gaussian Blur 2-0002',
      ix: 2,
      v: still(1),
    },
    {
      ty: 7,
      nm: 'Repeat Edge Pixels',
      mn: 'ADBE Gaussian Blur 2-0003',
      ix: 3,
      v: still(0),
    },
  ],
});
const shadowFx = (size) => ({
  ty: 25,
  nm: 'Drop Shadow',
  np: 8,
  mn: 'ADBE Drop Shadow',
  ix: 1,
  en: 1,
  ef: [
    {
      ty: 2,
      nm: 'Shadow Color',
      mn: 'ADBE Drop Shadow-0001',
      ix: 1,
      v: still([0, 0, 0, 1]),
    },
    { ty: 0, nm: 'Opacity', mn: 'ADBE Drop Shadow-0002', ix: 2, v: still(115) },
    {
      ty: 0,
      nm: 'Direction',
      mn: 'ADBE Drop Shadow-0003',
      ix: 3,
      v: still(180),
    },
    {
      ty: 0,
      nm: 'Distance',
      mn: 'ADBE Drop Shadow-0004',
      ix: 4,
      v: still(r2(size * 0.04)),
    },
    {
      ty: 0,
      nm: 'Softness',
      mn: 'ADBE Drop Shadow-0005',
      ix: 5,
      v: still(r2(size * 0.25)),
    },
    {
      ty: 7,
      nm: 'Shadow Only',
      mn: 'ADBE Drop Shadow-0006',
      ix: 6,
      v: still(0),
    },
  ],
});
// A rectangle's path (x, y, w, h).
const rectPath = (x, y, w, h) => ({
  i: [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  o: [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  v: [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ].map((p) => p.map(r2)),
  c: true,
});
// A mask of rectangles at frames `t` (null where it's all shown).
function maskOf(t, rects) {
  if (rects.every((r) => !r)) return null;
  const big = [-1e5, -1e5, 2e5, 2e5];
  const paths = rects.map((r) => rectPath(...(r || big)));
  const same = paths.every(
    (p) => JSON.stringify(p) === JSON.stringify(paths[0]),
  );
  const pt = same ? still(paths[0]) : { a: 1, k: thinPaths(t, paths) };
  return [
    { inv: false, mode: 'a', pt, o: still(100), x: still(0), nm: 'Mask 1' },
  ];
}
function thinPaths(t, paths) {
  const flat = paths.map((p) => p.v.flat());
  const idx = thin(t, flat, 0.3);
  return idx.map((i, j) =>
    j < idx.length - 1
      ? { t: t[i], s: [paths[i]], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }
      : { t: t[i], s: [paths[i]] },
  );
}

/* What goes in how. */
const keyed = (c) => !!c.keys && FIELD_KEYS.some((k) => c.keys[k]?.length);
/* Keyed looks a Lottie holds as keyframes of a layer's own: words' colour; a
   shape's fill, line, line width, corners and size. */
const TEXT_KEYS = ['color'],
  SHAPE_KEYS = ['fill', 'stroke', 'sw', 'rad', 'w', 'h'];
const keyedOnly = (c, ok) =>
  FIELD_KEYS.every((k) => !c.keys?.[k]?.length || ok.includes(k));
// What a recorder drew, by its form: each fill or line, its paths' points.
const formOf = (ops) =>
  JSON.stringify(
    ops.map((o) => [!!o.fill, o.paths.map((p) => [p.v.length, p.c])]),
  );
/** Whether shape `c`'s keyed looks keep its outline's form (its paths'
    points), so they can be its own keyframes: drawn at each of its keys
    and its ends. Corners going from none to round add points: no. */
function shapeHolds(c, edit) {
  if (!keyedOnly(c, SHAPE_KEYS)) return false;
  const F = frameOf(edit?.ratio);
  const at = new Set([0, c.dur]);
  for (const k of SHAPE_KEYS)
    for (const [t] of c.keys?.[k] || []) at.add(clamp(t, 0, c.dur));
  let form = null;
  for (const t of at) {
    const rec = pathRecorder();
    drawShape(rec, keyedAt(c, t), { draw: 1 }, F);
    const f = formOf(rec.ops);
    if (form != null && f !== form) return false;
    form = f;
  }
  return true;
}
// Tilted in 3D (itself or a group it's in), its numbers counting up, a
// person cut out: only as pictures.
const tilted = (c) =>
  !!c && !!(c.rx || c.ry || c.keys?.rx?.length || c.keys?.ry?.length);
const flatOnly = (c, edit) =>
  tilted(c) ||
  !!c.cut ||
  c.pulse > 0 ||
  c.shape === 'glow' ||
  c.shape === 'grad' ||
  animsOf(c).some((a) => a.type === 'count') ||
  (!!c.grp && !!edit && groupsOf(edit, c).some(tilted));
// A group's effects of its own (it's drawn as one with them: trackMattes.js).
const hasFx = (g) => !!(g?.fx?.length && cssOf(g.fx, { pixels: false }));
/** How clip `c` (of edit `edit`) goes into a Lottie: 'text', 'shape' or
    'picture' (layers of its own), 'frames' (pictures, SEQ_FPS a second),
    or null (left out: a sound, a blur or pixelate box, a clip still to
    record). Seen through a matte, it's layers seen through a Lottie's own
    track matte when its matte can be layers too, else pictures. A group
    with effects of its own goes in as pictures of all of it (lottieOf). */
export function lottieKind(c, edit) {
  const k = ownKind(c, edit);
  return k &&
    k !== 'frames' &&
    throughOf(c) &&
    !(edit && matteNative(edit, c.id))
    ? 'frames'
    : k;
}
// How clip `c` goes in by itself, whatever it's seen through.
function ownKind(c, edit) {
  if (c.kind === 'audio' || c.kind === 'group') return null;
  if (c.kind === 'text')
    return (keyed(c) && !keyedOnly(c, TEXT_KEYS)) || flatOnly(c, edit)
      ? 'frames'
      : 'text';
  if (c.kind === 'shape') {
    if (LENS_SHAPES.includes(c.shape)) return null;
    // (A pen drawing drawn on, an arrow's head and a scrawl's coming in as
    // it's drawn, and keyed looks: as pictures.)
    return (keyed(c) && !shapeHolds(c, edit)) ||
      flatOnly(c, edit) ||
      ((c.shape === 'pen' || c.shape === 'arrow' || c.shape === 'scrawl') &&
        drawsOn(c))
      ? 'frames'
      : 'shape';
  }
  if (!c.asset) return null;
  if (
    c.kind === 'image' &&
    !c.html &&
    !keyed(c) &&
    !flatOnly(c, edit) &&
    !(isScreen(c) && zoomsOf(c).length)
  )
    return 'picture';
  return 'frames';
}
const drawsOn = (c) =>
  [c.anIn, c.anOut, ...(c.anims || []).map((a) => a.type ?? a.t)].includes(
    'draw',
  );
/** Whether what clip or group `id` of edit `edit` is seen through can be a
    Lottie's own matte: each clip of it layers of their own (words, shapes,
    pictures), none in a group with effects (drawn as one with them). Its
    own matte doesn't count: a matte is drawn as it is (frame.js). */
export function matteNative(edit, id) {
  const M = mattesOf(edit);
  const ids = new Set(
    withMembers(
      edit,
      [...M.mattes].filter(([, list]) => list.includes(id)).map(([m]) => m),
    ),
  );
  for (const x of edit.clips) {
    if (!ids.has(x.id)) continue;
    if (
      x.kind === 'group'
        ? hasFx(x)
        : ownKind(x, edit) === 'frames' || groupsOf(edit, x).some(hasFx)
    )
      return false;
  }
  return true;
}
/** Whether group `g` of edit `edit`, drawn as one (seen through a matte),
    can be layers of its own in a composition seen through a Lottie's
    matte: no effects of its own, its matte and all in it layers (a group
    in it drawn as one, the same). */
export function groupNative(edit, g, depth = 0) {
  if (
    hasFx(g) ||
    tilted(g) ||
    depth > 32 ||
    (throughOf(g) && !matteNative(edit, g.id))
  )
    return false;
  const whole = mattesOf(edit).whole;
  for (const x of edit.clips) {
    if (x.id === g.id || !groupsOf(edit, x).some((o) => o.id === g.id))
      continue;
    if (x.kind === 'group') {
      if (whole.has(x.id) && !groupNative(edit, x, depth + 1)) return false;
      continue;
    }
    // (A blur or pixelate box shows what's under it, in the group.)
    if (x.kind === 'shape' && LENS_SHAPES.includes(x.shape)) return false;
    if (lottieKind(x, edit) === 'frames') return false;
  }
  return true;
}

/** Edit `edit` as a Lottie (JSON, a Blob; written into export file `file`
    when there's one), its files from `store` (media.js). Says how far it's
    got (`onProgress`, 0–1, and what it's doing), stops when `stopped()`
    says so. */
export async function renderLottie(
  edit,
  {
    store,
    onProgress,
    stopped = () => false,
    file = null,
    name = 'Video edit',
    short = SEQ_SHORT,
  },
) {
  const letGo = store.hold?.();
  try {
    const json = await lottieOf(edit, {
      store,
      onProgress,
      stopped,
      name,
      short,
    });
    const blob = new Blob([JSON.stringify(json)], { type: 'application/json' });
    if (file) {
      await file.write(blob);
      return file.read();
    }
    return blob;
  } finally {
    letGo?.();
  }
}

/** Edit `edit` as a Lottie's JSON (renderLottie), what goes in as pictures
    `short` sharp (seqShort). */
export async function lottieOf(
  edit,
  {
    store,
    onProgress,
    stopped = () => false,
    name = 'Video edit',
    short = SEQ_SHORT,
  },
) {
  const length = lengthOf(edit);
  if (!(length > 0)) throw new Error('Add a clip to export a video.');
  const say = (p, what) => onProgress?.(clamp(p, 0, 1), what);
  const F = frameOf(edit.ratio);
  const fr = edit.fps || 30;
  const N = Math.max(1, Math.round(length * fr));

  // Its files, fonts and cursors, as an export gets them (render.js).
  const kinds = new Map(edit.clips.map((c) => [c.id, lottieKind(c, edit)]));
  const media = edit.clips.filter(
    (c) => c.asset && kinds.get(c.id) && !trackOf(edit, c.track)?.hide,
  );
  const ids = [...new Set(media.map(mediaOf))];
  say(0, 'Getting files');
  const sceneBack = store.scenesAtLeast?.(F.w, F.h);
  try {
    store.noteScenes?.(edit);
    await orStop(
      Promise.all(
        ids.map((id) =>
          store
            .blob(id)
            .catch((e) =>
              media.find((x) => mediaOf(x) === id)?.kind === 'image'
                ? null
                : Promise.reject(e),
            ),
        ),
      ),
      stopped,
    );
    await orStop(
      Promise.all(
        media
          .filter((c) => isScreen(c) && c.kind === 'video')
          .map((c) => loadCursor(store, c.asset)),
      ),
      stopped,
    );
    await orStop(loadFonts(edit), stopped);
    await orStop(cutsReady(edit), stopped);
    const mb = await mediabunny();

    // Every frame: each clip's shot (frame.js), its place in the stack. A
    // matte isn't drawn (trackMattes.js), but kept as it's drawn for each
    // clip or group seen through it (`mats`); a group drawn as one is one
    // unit where its top layer is, its clips (and groups drawn as one) in
    // it (`members`).
    say(0.05, 'Reading its motion');
    const byId = new Map(edit.clips.map((x) => [x.id, x]));
    const seen = new Map(); // id → { c, frames: [i], shots: [shot], rank, at, members }
    const mats = new Map(); // id seen through a matte → its matte's clips, as seen
    // Unit `id` (clip or group `c`) of `map` shown at frame `i`, `shot` its
    // first shot then; with what it's seen through then (`plan`'s).
    const note = (map, id, c, shot, i, plan) => {
      let u = map.get(id);
      if (!u)
        map.set(
          id,
          (u = {
            c,
            frames: [],
            shots: [],
            rank: shot.rank,
            at: c.at,
            members: c.kind === 'group' ? new Map() : null,
          }),
        );
      u.rank = Math.max(u.rank, shot.rank);
      if (u.frames.at(-1) === i) return u;
      u.frames.push(i);
      u.shots.push(shot);
      const m = plan?.matte.get(id);
      if (m) {
        let by = mats.get(id);
        if (!by) mats.set(id, (by = new Map()));
        // (Words as a matte leave out their soft shadow.)
        for (const ms of m.shots)
          note(
            by,
            ms.clip.id,
            byId.get(ms.clip.id),
            ms.clip.kind === 'text' && ms.clip.shadow !== false
              ? { ...ms, clip: { ...ms.clip, shadow: false } }
              : ms,
            i,
            null,
          );
      }
      return u;
    };
    for (let i = 0; i < N; i++) {
      const shots = shotsAt(edit, i / fr);
      const plan = planOf(edit, shots);
      for (const shot of shots) {
        if (plan?.hide.has(shot)) continue;
        const c = shot.clip;
        // (In the groups drawn as one it's in, the outermost first.)
        const wholes = plan
          ? (shot.groups || []).filter((g) => plan.whole.has(g.id)).reverse()
          : [];
        if (!wholes.length && !kinds.get(c.id)) continue;
        let map = seen;
        for (const g of wholes)
          map = note(map, g.id, plan.whole.get(g.id), shot, i, plan).members;
        note(map, c.id, byId.get(c.id), shot, i, plan);
      }
      if (i % 30 === 0 && stopped()) throw abort();
    }
    // A group drawn as one, or a clip seen through a matte, that can't be
    // layers: one run of pictures (`only`, its id).
    for (const s of seen.values()) {
      if (s.c.kind === 'group')
        kinds.set(s.c.id, groupNative(edit, s.c) ? 'group' : 'frames');
      if (kinds.get(s.c.id) === 'frames' && (s.members || throughOf(s.c)))
        s.only = new Set([s.c.id]);
    }
    const order = [...seen.values()].sort(byRank);

    const out = { assets: [], fonts: [], layers: [] }; // layers bottom first
    const ctx = {
      F,
      fr,
      N,
      store,
      mb,
      edit,
      out,
      stopped,
      assets: 0,
      comps: 0,
      kinds,
      mats,
      seq: seqShort(F, short),
    };
    const pictures = new Map();
    ctx.picture = async (id) => {
      if (!pictures.has(id))
        pictures.set(id, await pictureOf(store, id).catch(() => null));
      return pictures.get(id);
    };
    // Its background, when it has one.
    if (!seeThrough(edit.bg))
      out.layers.push({
        ddd: 0,
        ind: 0,
        ty: 1,
        nm: 'Background',
        sr: 1,
        ks: transform([0], [{ x: F.w / 2, y: F.h / 2, rot: 0, s: 1 }], [1], {
          ax: F.w / 2,
          ay: F.h / 2,
        }),
        ao: 0,
        sw: F.w,
        sh: F.h,
        sc: hexOf(edit.bg || '#000000'),
        ip: 0,
        op: N,
        st: 0,
        bm: 0,
      });
    let done = 0;
    for (const s of order) {
      if (stopped()) throw abort();
      const kind = kinds.get(s.c.id);
      say(
        0.08 + (0.85 * done++) / Math.max(1, order.length),
        kind === 'frames' ? `Drawing ${s.c.name || 'a clip'}` : 'Making layers',
      );
      // (Pictures have their transitions drawn in; the colour one dips
      // through is a layer of its own.)
      if (kind === 'frames')
        out.layers.push(...(await frameLayers(s, ctx)), ...dipLayers(s, ctx));
      else out.layers.push(...(await unitLayers(s, ctx)));
    }
    // Captions, as pictures where they change.
    if (capOf(edit)?.on) out.layers.push(...(await captionLayers(ctx)));
    for (const p of pictures.values()) p?.img?.close?.();
    say(0.98, 'Finishing');
    // Lottie's first layer is the top one.
    const layers = out.layers.reverse().map((l, i) => ({ ...l, ind: i + 1 }));
    return {
      v: '5.7.4',
      fr,
      ip: 0,
      op: N,
      w: F.w,
      h: F.h,
      nm: String(name || 'Video edit').slice(0, 120),
      ddd: 0,
      assets: out.assets,
      ...(out.fonts.length ? { fonts: { list: out.fonts } } : {}),
      layers,
      markers: [],
      meta: { g: 'Fil' },
    };
  } finally {
    sceneBack?.();
  }
}

const hexOf = (c) => {
  const { rgb } = colourOf(c);
  return (
    '#' +
    rgb
      .map((v) =>
        Math.round(v * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
// What a layer needs whatever it is.
const base = (ty, nm, ip, op, ks, more = {}) => ({
  ddd: 0,
  ind: 0,
  ty,
  nm: String(nm || 'Layer').slice(0, 80),
  sr: 1,
  ks,
  ao: 0,
  ip,
  op,
  st: 0,
  bm: 0,
  ...more,
  ...(more.masksProperties ? { hasMask: true } : {}),
});
// Its frames, and the stretch it shows.
const span = (s) => [s.frames[0], s.frames.at(-1) + 1];
// A shot's opacity as drawn (none where drawShot draws nothing).
const opOf = (shot) =>
  shot.pose.op > 0.002 &&
  shot.pose.s > 0.001 &&
  shot.pose.reveal > 0.001 &&
  shot.pose.draw > 0.001
    ? shot.pose.op
    : 0;
// A blur effect for these frames, when any of them blur.
const blurOf = (t, blurs) =>
  blurs.some((b) => b > 0.3) ? [blurFx(t, blurs)] : [];
// Lowest lane first; on one lane, the earlier first.
const byRank = (a, b) => a.rank - b.rank || a.at - b.at;
const STILL_KS = () => ({
  a: still([0, 0, 0]),
  p: still([0, 0, 0]),
  s: still([100, 100, 100]),
  r: still(0),
  o: still(100),
});

/* A clip, or a group drawn as one, as layers (bottom first), seen through
   its matte as Lottie's own track matte: the matte the layer just over
   what's seen through it (`td`), which says how (`tt`: 1 its alpha, 2
   where it isn't, 3 its brightness). Either, when it's more than one
   layer, is a composition of them, the frame's size. */
async function unitLayers(s, ctx) {
  let body = [];
  if (s.members)
    for (const u of [...s.members.values()].sort(byRank))
      body.push(...(await unitLayers(u, ctx)));
  else body = await clipLayers(s, ctx, ctx.kinds.get(s.c.id));
  if (throughOf(s.c)) body = await matted(body, s, ctx);
  // The colour a clip's transition dips through, over it (in a group drawn
  // as one, in it: frame.js drawWhole).
  return s.members ? body : [...body, ...dipLayers(s, ctx)];
}
// Clip `s`'s own layers (as `kind` says), each cut by its transition (a
// wipe, an iris) under a matte of its own. Its colours the other way
// round, `invert`.
async function clipLayers(s, ctx, kind, { invert = false } = {}) {
  const made =
    kind === 'text'
      ? textLayers(s, ctx)
      : kind === 'shape'
        ? shapeLayers(s, ctx)
        : kind === 'picture'
          ? await pictureLayers(s, ctx, { invert })
          : [];
  // A shape whose keyed looks change its outline's form: its pictures.
  if (!made) return frameLayers(s, ctx);
  if (invert) inverted(made);
  const cuts = cutsOf(s, ctx.F);
  const out = [];
  for (const l of made) {
    out.push(l);
    if (cuts.some(Boolean)) {
      l.tt = 1;
      out.push(matteOf(s, cuts, ctx.F));
    }
  }
  return out;
}
// Layers `body` of unit `s` seen through its matte (as frame.js
// drawThrough draws it): the matte's clips as each frame draws them, their
// own matte left out. With nothing to see through, none of it (all of it,
// inverted). Brightness inverted is a white solid with the matte's colours
// the other way round over it, seen through by brightness: as bright as
// the matte isn't (lottie-web draws no `tt` 4).
async function matted(body, s, ctx) {
  if (!body.length) return body;
  const inv = !!s.c.tmInv,
    luma = throughOf(s.c) === 'brightness';
  const flip = luma && inv;
  let matte = [];
  for (const u of [...(ctx.mats.get(s.c.id)?.values() || [])].sort(byRank))
    matte.push(
      ...(await clipLayers(u, ctx, ownKind(u.c, ctx.edit), { invert: flip })),
    );
  if (!matte.length) return inv ? body : [];
  const [ip, op] = span(s);
  const { F } = ctx;
  const nm = s.c.name || (s.members ? 'Group' : 'Clip');
  if (flip)
    matte = [
      base(
        1,
        `${nm} · white`,
        ip,
        op,
        transform([0], [{ x: F.w / 2, y: F.h / 2, rot: 0, s: 1 }], [1], {
          ax: F.w / 2,
          ay: F.h / 2,
        }),
        { sw: F.w, sh: F.h, sc: '#ffffff' },
      ),
      ...matte,
    ];
  const one = (list) => list.length === 1 && !list[0].tt && !list[0].td;
  const seen = one(body) ? body[0] : precomp(ctx, body, ip, op, nm);
  const over = one(matte)
    ? matte[0]
    : precomp(ctx, matte, ip, op, `${nm} · matte`);
  seen.tt = luma ? 3 : inv ? 2 : 1;
  over.td = 1;
  return [seen, over];
}
// Layers `layers` (bottom first) in a composition of their own, the frame's
// size, as a layer from `ip` to `op`.
function precomp(ctx, layers, ip, op, nm) {
  const id = `comp_${ctx.comps++}`;
  ctx.out.assets.push({
    id,
    nm: String(nm).slice(0, 80),
    layers: layers
      .slice()
      .reverse()
      .map((l, i) => ({ ...l, ind: i + 1 })),
  });
  return base(0, nm, ip, op, STILL_KS(), { refId: id, w: ctx.F.w, h: ctx.F.h });
}
// Layers' colours the other way round (each 1 − it), their pictures made so
// by pictureLayers: over white, as bright as they aren't over black.
function inverted(layers) {
  const flip = (k) => k.map((v, i) => (i < 3 ? r2(1 - v) : v));
  // (A keyed colour: each of its keyframes.)
  const flipProp = (p) => {
    if (!p.a) p.k = flip(p.k);
    else for (const kf of p.k) kf.s = flip(kf.s);
  };
  const walk = (list) => {
    for (const x of list || []) {
      if (x.ty === 'gr') walk(x.it);
      else if (x.ty === 'fl' || x.ty === 'st') flipProp(x.c);
    }
  };
  for (const l of layers) {
    if (l.ty === 4) walk(l.shapes);
    else if (l.ty === 5) {
      for (const d of l.t.d.k) d.s.fc = flip(d.s.fc);
      for (const an of l.t.a || []) if (an.a?.fc) flipProp(an.a.fc);
    } else if (l.ty === 1)
      l.sc = hexOf(
        `rgb(${flip(colourOf(l.sc).rgb)
          .map((v) => Math.round(v * 255))
          .join(',')})`,
      );
  }
  return layers;
}

/* Words: a text layer a line (or, played one by one or typed, a word or a
   letter), set left at where Fil's canvas puts it, so they sit where the
   preview has them in any player. */
function fontKey(ctx, c) {
  const family = c.font || 'Inter';
  const w = c.weight || 400;
  const style =
    {
      100: 'Thin',
      200: 'ExtraLight',
      300: 'Light',
      400: 'Regular',
      500: 'Medium',
      600: 'SemiBold',
      700: 'Bold',
      800: 'ExtraBold',
      900: 'Black',
    }[Math.round(w / 100) * 100] || 'Regular';
  const key = `${family}-${style}${c.italic ? 'Italic' : ''}`.replace(
    /\s+/g,
    '',
  );
  if (!ctx.out.fonts.some((f) => f.fName === key))
    ctx.out.fonts.push({
      fName: key,
      fFamily: family,
      fStyle: `${style}${c.italic ? ' Italic' : ''}`,
      fWeight: String(w),
      ascent: 75,
      fPath: `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:${c.italic ? 'ital,' : ''}wght@${c.italic ? '1,' : ''}${w}&display=swap`,
      fOrigin: 'g',
    });
  return key;
}
let measure = null;
const measurer = () => (measure ||= new OffscreenCanvas(8, 8).getContext('2d'));
function textLayers(s, ctx) {
  const { F } = ctx;
  const c = s.shots[0].clip;
  const m = measurer();
  const L = textLayout(m, c, F);
  m.font = fontOf(c, L.size);
  if ('letterSpacing' in m) m.letterSpacing = `${c.ls || 0}px`;
  // Its baseline below a line's middle (where the canvas draws it): how
  // much higher its letters' tops are over it than over the middle, else
  // from its em box. (Chromium has no em box measures, and the font's own
  // box put every line some 0.06 em low.)
  m.textBaseline = 'middle';
  const top = m.measureText('Hg').actualBoundingBoxAscent;
  m.textBaseline = 'alphabetic';
  const em = m.measureText('Hg');
  const down =
    Number.isFinite(top) && Number.isFinite(em.actualBoundingBoxAscent)
      ? em.actualBoundingBoxAscent - top
      : ((em.emHeightAscent ?? em.fontBoundingBoxAscent ?? L.size * 0.8) -
          (em.emHeightDescent ?? em.fontBoundingBoxDescent ?? L.size * 0.2)) /
        2;
  const align = c.align || 'center';
  const inner = L.bw - L.pad[1] * 2;
  const x0 = align === 'left' ? -inner / 2 : align === 'right' ? inner / 2 : 0;
  const units = s.shots.some((sh) => sh.pose.units);
  const typed = s.shots.some((sh) => sh.pose.chars < 1);
  const fine = units ? null : typed ? 'letter' : 'line';
  const [ip, op] = span(s);
  const t = s.frames;
  const key = fontKey(ctx, c);
  const { rgb, a: alpha } = colourOf(c.color || '#fff');
  // Its colour keyed: each frame's, in its text (colourDocs) and its alpha
  // in its opacity.
  const cols = s.c.keys?.color?.length
    ? s.shots.map((sh) => colourOf(sh.clip.color || '#fff'))
    : null;
  const shadow = !c.bg && c.shadow !== false ? [shadowFx(L.size)] : [];
  const layers = [];
  // Its box behind it.
  if (c.bg) {
    const r = Math.min(L.size * 0.22, L.bh / 2);
    const rec = pathRecorder();
    rec.roundRect(-L.bw / 2, -L.bh / 2, L.bw, L.bh, r);
    rec.fillStyle = c.bg;
    rec.fill();
    const ws = s.shots.map((sh) => worldOf(sh, L.cx, L.cy));
    layers.push(
      base(
        4,
        `${c.text?.slice(0, 30) || 'Words'} · box`,
        ip,
        op,
        transform(t, ws, s.shots.map(opOf)),
        {
          shapes: shapeGroups(rec.ops),
          masksProperties: revealMask(s, L) || undefined,
          ef: blurOf(
            t,
            s.shots.map((sh) => sh.pose.blur),
          ),
        },
      ),
    );
  }
  // Its parts: as the first frame lays them out (and, played one by one,
  // as each frame has them).
  const parts = units
    ? unitLooks(m, L, s.shots.find((sh) => sh.pose.units).pose, align, x0).map(
        (u) => u.q,
      )
    : partsOf(m, L, align, x0, fine).parts;
  const total = L.lines.reduce((n, l) => n + [...l].length, 0);
  const looks = units
    ? s.shots.map((sh) =>
        sh.pose.units ? unitLooks(m, L, sh.pose, align, x0) : null,
      )
    : null;
  parts.forEach((q, j) => {
    const ws = [],
      ops = [],
      blurs = [];
    s.shots.forEach((sh, f) => {
      const w = worldOf(sh, L.cx, L.cy);
      const u = looks?.[f]?.[j];
      let o = opOf(sh) * (cols ? cols[f].a : alpha);
      // Typed so far.
      if (
        fine === 'letter' &&
        sh.pose.chars < 1 &&
        q.k >= Math.floor(total * sh.pose.chars)
      )
        o = 0;
      if (u && (!u.show || u.op <= 0.002)) o = 0;
      else if (u) o *= u.op;
      const pw = u ? moved(w, u.ops) : w;
      const [x, y] = apply(pw, q.x, q.y + down);
      ws.push({ x, y, rot: pw.rot, s: pw.s });
      ops.push(o);
      blurs.push(sh.pose.blur + (u?.blur || 0));
    });
    const doc = {
      s: L.size,
      f: key,
      t: q.s,
      j: 0,
      tr: r2(((c.ls || 0) / L.size) * 1000),
      lh: r2(L.lh),
      ls: 0,
      fc: rgb.map(r2),
    };
    layers.push(
      base(5, q.s.slice(0, 40), ip, op, transform(t, ws, ops), {
        t: {
          d: { k: cols ? colourDocs(t, cols, doc) : [{ s: doc, t: 0 }] },
          p: {},
          m: { g: 1, a: still([0, 0]) },
          a: [],
        },
        ef: [...shadow, ...blurOf(t, blurs)],
        ...(units
          ? {}
          : {
              masksProperties: revealMask(s, L, [q.x, q.y + down]) || undefined,
            }),
      }),
    );
  });
  return layers;
}
/** Words' colour keyed (`cols`, colourOf's at frames `t`) as text document
    `doc` again each time it changes (by more than a step of 255): a text
    document holds till the next. (An animator over their letters would
    blend it, but lottie-web lays words with one out letter by letter,
    without their kerning.) */
export function colourDocs(t, cols, doc) {
  const out = [];
  let last = null;
  cols.forEach((x, i) => {
    const fc = x.rgb.map((v) => Math.round(v * 1000) / 1000);
    if (last && fc.every((v, j) => Math.abs(v - last[j]) < 0.004)) return;
    last = fc;
    out.push({ s: { ...doc, fc }, t: t[i] });
  });
  return out;
}
// Words wiped on (their pose's reveal, from its side): a mask over the part
// shown, in the layer's own place (`at`: where its content's (0, 0) is in
// the block).
function revealMask(s, L, at = [0, 0]) {
  if (!s.shots.some((sh) => sh.pose.reveal < 1)) return null;
  return maskOf(
    s.frames,
    s.shots.map((sh) =>
      sh.pose.reveal < 1
        ? wipeRect(sh.pose, -L.bw / 2 - at[0], -L.bh / 2 - at[1], L.bw, L.bh)
        : null,
    ),
  );
}

/* Shapes: their paths, as shapes.js draws them, drawn on with a trim. */
function shapeLayers(s, ctx) {
  const { F } = ctx;
  const c = s.shots[0].clip;
  const rec = pathRecorder();
  drawShape(rec, c, { draw: 1 }, F);
  // Its keyed looks (its fill, line, corners, size), as each frame draws it.
  const moving = SHAPE_KEYS.some((k) => s.c.keys?.[k]?.length)
    ? s.shots.map((sh) => {
        const r = pathRecorder();
        drawShape(r, sh.clip, { draw: 1 }, F);
        return r.ops;
      })
    : null;
  const t = s.frames;
  const draws = s.shots.map((sh) => clamp(sh.pose.draw ?? 1, 0, 1));
  const on = draws.some((d) => d < 0.999);
  const lines = rec.ops.some((o) => o.stroke);
  // A filled box with no line comes on from the left.
  const box = on && !lines;
  const trim =
    on && lines
      ? prop(
          t,
          draws.map((d) => d * 100),
          0.3,
        )
      : null;
  const ws = s.shots.map((sh) => worldOf(sh, F.w / 2, F.h / 2));
  const [ip, op] = span(s);
  const { w, h } = { w: c.w ?? 360, h: c.h ?? 360 };
  const mask = box
    ? maskOf(
        t,
        draws.map((d) =>
          d < 0.999 ? [-w / 2 - 1, -h / 2 - 1, (w + 2) * d, h + 2] : null,
        ),
      )
    : null;
  // (Drawn while it's drawn at all.)
  const ops = s.shots.map((sh) =>
    on && sh.pose.draw <= 0.001
      ? 0
      : sh.pose.op > 0.002 && sh.pose.s > 0.001
        ? sh.pose.op
        : 0,
  );
  const shapes = moving
    ? movingGroups(t, moving, trim)
    : shapeGroups(rec.ops, trim);
  // (Its outline changing form after all: as pictures.)
  if (!shapes) return null;
  return [
    base(
      4,
      c.name || `Shape · ${c.shape || 'box'}`,
      ip,
      op,
      transform(t, ws, ops),
      {
        shapes,
        ...(mask ? { masksProperties: mask } : {}),
        ef: blurOf(
          t,
          s.shots.map((sh) => sh.pose.blur),
        ),
      },
    ),
  ];
}

/* Pictures: drawn once into the file as Fil shows it still (its crop,
   mask, effects, look), then moved by its keyframes. Its colours the
   other way round, `invert` (a brightness matte inverted). */
async function pictureLayers(s, ctx, { invert = false } = {}) {
  const { F } = ctx;
  const sh0 = s.shots[0];
  const c = sh0.clip;
  const m = await ctx.picture(c.asset);
  if (!m) return [];
  // As sharp as it's ever shown, within reason.
  const most = Math.max(
    ...s.shots.map((sh) => sh.pose.s * (sh.group?.s ?? 1)),
    1,
  );
  const k = Math.min(1.5, most, PIC_MOST / Math.max(F.w, F.h));
  const neutral = {
    ...sh0,
    pose: {
      ...sh0.pose,
      op: 1,
      x: 0,
      y: 0,
      s: 1,
      rot: 0,
      blur: 0,
      reveal: 1,
      chars: 1,
      draw: 1,
      units: null,
    },
    group: null,
    clipRect: null,
    clipCircle: null,
    dip: null,
  };
  // In a rounded box or a circle: drawn square (a JPEG, not a PNG with
  // clear corners), its corners a mask of Lottie's own.
  const round = c.mask === 'round' || c.mask === 'circle';
  if (round) neutral.clip = { ...c, mask: undefined };
  // (Drawn once for each copy of a matte it's in.)
  const key = `${c.id}|${k}|${invert}`;
  if (!ctx.baked?.has(key)) {
    const img = await drawn(neutral, ctx, k, (sh) => m, invert);
    (ctx.baked ||= new Map()).set(key, img && { img, id: asset(ctx, img) });
  }
  const got = ctx.baked.get(key);
  if (!got) return [];
  const { img, id } = got;
  const t = s.frames;
  const ws = s.shots.map((sh) => worldOf(sh, F.w / 2, F.h / 2));
  const [ip, op] = span(s);
  // Its (0, 0) is the frame's middle as it's drawn still.
  const layer = base(
    2,
    c.name || 'Picture',
    ip,
    op,
    transform(t, ws, s.shots.map(opOf), {
      ax: F.w / 2 - img.x,
      ay: F.h / 2 - img.y,
    }),
    {
      refId: id,
      ef: blurOf(
        t,
        s.shots.map((sh) => sh.pose.blur),
      ),
    },
  );
  const masks = [];
  if (round) {
    const d = Math.min(img.w, img.h);
    const path =
      c.mask === 'circle'
        ? circlePath(img.w / 2, img.h / 2, d / 2)
        : (() => {
            const rec = pathRecorder();
            rec.roundRect(0, 0, img.w, img.h, Math.min(d / 2, c.rad ?? 24));
            rec.fill();
            return rec.ops[0].paths[0];
          })();
    masks.push({
      inv: false,
      mode: 'a',
      pt: still(path),
      o: still(100),
      x: still(0),
      nm: 'Corners',
    });
  }
  // Wiped on: what's shown of it, from its side.
  if (s.shots.some((sh) => sh.pose.reveal < 1))
    masks.push(
      ...maskOf(
        t,
        s.shots.map((sh) =>
          sh.pose.reveal < 1 ? wipeRect(sh.pose, 0, 0, img.w, img.h) : null,
        ),
      ).map((q) => ({ ...q, mode: 'i', nm: 'Wipe' })),
    );
  if (masks.length) {
    masks[0].mode = 'a';
    layer.masksProperties = masks;
    layer.hasMask = true;
  }
  return [layer];
}

// A shot drawn on its own, at `k` frame pixels a pixel, on a clear frame,
// cut to what's drawn: { url, x, y, w, h } in frame pixels, or null when
// nothing is. `media(c, time)` gives its picture or video frame. Its
// colours the other way round, `invert`.
let pad = null;
async function drawn(shot, ctx, k, media, invert = false) {
  const { F } = ctx;
  const W = Math.max(2, Math.round(F.w * k)),
    H = Math.max(2, Math.round(F.h * k));
  if (!pad || pad.width !== W || pad.height !== H)
    pad = new OffscreenCanvas(W, H);
  const g = pad.getContext('2d', { willReadFrequently: true });
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.setTransform(k, 0, 0, k, 0, 0);
  if (shot.cap) drawCaptions(g, ctx.edit, shot.t, F);
  // (Drawn as the frame is, through its matte or as one: trackMattes.js.)
  else if (shot.only)
    drawFrame(g, ctx.edit, shot.t, { W, H, media, only: shot.only });
  else drawSeen(g, shot, F, { k, W, media, fps: ctx.fr });
  return cut(g, W, H, k, invert);
}
/** The frames to read of clips `clips` (edit `edit`'s) for a picture at
    `t`: [clip, time in its file] for clip `c` (it's drawn: held on its
    first or last frame through a transition), or with `c` null, each of
    them drawn then (shotsAt's). */
export function framesAt(edit, clips, c, t) {
  const on = c
    ? new Set([c.id])
    : new Set(shotsAt(edit, t).map((s) => s.clip.id));
  return clips
    .filter((x) => on.has(x.id))
    .map((x) => [x, sourceTime(x, x.at + clamp(t - x.at, 0, x.dur))]);
}
// Clip `c` (a group: and what's in it) with what it's seen through, its
// layers' mattes too, and what's in those.
function withMatte(edit, c) {
  const ids = new Set(withMembers(edit, [c.id]));
  const M = mattesOf(edit);
  const by = [...M.mattes]
    .filter(([, list]) => list.some((id) => ids.has(id)))
    .map(([id]) => id);
  for (const id of withMembers(edit, by)) ids.add(id);
  return edit.clips.filter((x) => ids.has(x.id));
}
// What's drawn on `g` (`W` × `H`, `k` a frame pixel), cut to its box, as a
// picture: a JPEG where it's all solid, else a PNG; its colours the other
// way round, `invert`.
async function cut(g, W, H, k, invert = false) {
  const px = g.getImageData(0, 0, W, H).data;
  let x0 = W,
    y0 = H,
    x1 = -1,
    y1 = -1,
    solid = true;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = px[(y * W + x) * 4 + 3];
      if (!a) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  if (x1 < 0) return null;
  for (let y = y0; y <= y1 && solid; y++)
    for (let x = x0; x <= x1; x++)
      if (px[(y * W + x) * 4 + 3] < 255) ((solid = false), (x = x1));
  const w = x1 - x0 + 1,
    h = y1 - y0 + 1;
  const c = new OffscreenCanvas(w, h);
  const cg = c.getContext('2d');
  cg.drawImage(g.canvas, x0, y0, w, h, 0, 0, w, h);
  if (invert) {
    const d = cg.getImageData(0, 0, w, h);
    for (let i = 0; i < d.data.length; i += 4) {
      d.data[i] = 255 - d.data[i];
      d.data[i + 1] = 255 - d.data[i + 1];
      d.data[i + 2] = 255 - d.data[i + 2];
    }
    cg.putImageData(d, 0, 0);
  }
  const blob = await c.convertToBlob(
    solid ? { type: 'image/jpeg', quality: 0.86 } : { type: 'image/png' },
  );
  const url = await new Promise((done) => {
    const r = new FileReader();
    r.onload = () => done(r.result);
    r.readAsDataURL(blob);
  });
  return {
    url,
    x: x0 / k,
    y: y0 / k,
    w: w / k,
    h: h / k,
    sum: sumOf(px, W, x0, y0, w, h),
  };
}
// A quick sum of a picture's pixels (to tell one frame from the next).
function sumOf(px, W, x0, y0, w, h) {
  let s = 0;
  for (let y = y0; y < y0 + h; y += 2)
    for (let x = x0; x < x0 + w; x += 2)
      s =
        (s * 31 +
          px[(y * W + x) * 4] +
          px[(y * W + x) * 4 + 1] * 3 +
          px[(y * W + x) * 4 + 2] * 7 +
          px[(y * W + x) * 4 + 3] * 11) %
        2147483647;
  return `${x0},${y0},${w},${h}:${s}`;
}
function asset(ctx, img) {
  const id = `image_${ctx.assets++}`;
  ctx.out.assets.push({
    id,
    w: Math.round(img.w),
    h: Math.round(img.h),
    u: '',
    p: img.url,
    e: 1,
  });
  return id;
}
// A picture still on the frame from `ip` to `op`, at its place.
const still_ = (ctx, img, ip, op, nm) => {
  const id = asset(ctx, img);
  return base(
    2,
    nm,
    ip,
    op,
    {
      a: still([0, 0, 0]),
      p: still([r2(img.x), r2(img.y), 0]),
      s: still([
        100 * (img.w / Math.round(img.w)),
        100 * (img.h / Math.round(img.h)),
        100,
      ]),
      r: still(0),
      o: still(100),
    },
    { refId: id },
  );
};

/* What a Lottie can't hold, as pictures SEQ_FPS a second: each drawn as
   the preview draws it (its place, fade, transition and all), a new
   picture only where it changed. */
async function frameLayers(s, ctx) {
  const { fr } = ctx;
  const step = Math.max(1, Math.round(fr / SEQ_FPS));
  const k = ctx.seq / Math.min(ctx.F.w, ctx.F.h);
  const c = s.c;
  // Drawn as the frame draws it with what it's seen through (`s.only`: a
  // group drawn as one, its layers, and their mattes): each video's
  // frames and each picture of them all.
  const clips = s.only ? withMatte(ctx.edit, s.c) : [c];
  const readers = new Map(
    clips
      .filter((x) => x.kind === 'video' && x.asset)
      .map((x) => [
        x.id,
        new Frames(ctx.mb, ctx.store, x, ctx.F.w * k, ctx.F.h * k, ctx.edit),
      ]),
  );
  const pics = new Map();
  for (const x of clips)
    if (x.kind === 'image' && x.asset)
      pics.set(x.asset, await ctx.picture(x.asset));
  const layers = [];
  let last = null;
  try {
    for (let n = 0; n < s.frames.length; n += step) {
      if (ctx.stopped()) throw abort();
      const sh = s.shots[n];
      const f = s.frames[n];
      // (A transition's dip is a layer of its own.)
      const shot = s.only ? { only: s.only, t: sh.t } : { ...sh, dip: null };
      const frames = new Map();
      for (const [x, at] of framesAt(ctx.edit, clips, s.only ? null : c, sh.t))
        if (readers.has(x.id)) frames.set(x.id, await readers.get(x.id).at(at));
      const img = await drawn(shot, ctx, k, (cc) =>
        cc.kind === 'image' ? pics.get(cc.asset) : frames.get(cc.id) || null,
      );
      const end = Math.min(s.frames.at(-1) + 1, f + step);
      if (last && img && last.img.sum === img.sum) {
        last.layer.op = end;
        continue;
      }
      if (!img) {
        last = null;
        continue;
      }
      const layer = still_(
        ctx,
        img,
        f,
        end,
        `${c.name || 'Clip'} · ${Math.round((f / fr) * 100) / 100}s`,
      );
      layers.push(layer);
      last = { img, layer };
    }
  } finally {
    for (const r of readers.values()) r.close();
  }
  return layers;
}

// Captions, as pictures, a new one only when they change.
async function captionLayers(ctx) {
  const { fr, N } = ctx;
  const step = Math.max(1, Math.round(fr / SEQ_FPS));
  const k = ctx.seq / Math.min(ctx.F.w, ctx.F.h);
  const layers = [];
  let last = null;
  for (let f = 0; f < N; f += step) {
    if (ctx.stopped()) throw abort();
    const img = await drawn({ cap: true, t: f / fr }, ctx, k, null);
    const end = Math.min(N, f + step);
    if (last && img && last.img.sum === img.sum) {
      last.layer.op = end;
      continue;
    }
    last = img ? { img, layer: still_(ctx, img, f, end, 'Captions') } : null;
    if (last) layers.push(last.layer);
  }
  return layers;
}

/* Transitions that cut the frame to a region (a wipe) or a circle (an
   iris): a matte over the layers they cut; and the colour a cut dips
   through (black, white, a flash): a solid over the frame. Only where
   they're drawn as layers (pictures have them drawn in). */
function dipLayers(s, ctx) {
  const { F } = ctx;
  const out = [];
  const t = s.frames;
  const dips = s.shots.map((sh) => sh.dip?.a || 0);
  if (dips.some((a) => a > 0.002)) {
    const colour = s.shots.find((sh) => sh.dip?.a > 0)?.dip.color || '#000';
    const [ip, op] = span(s);
    out.push(
      base(
        1,
        'Dip',
        ip,
        op,
        transform(
          t,
          t.map(() => ({ x: F.w / 2, y: F.h / 2, rot: 0, s: 1 })),
          dips,
          { ax: F.w / 2, ay: F.h / 2 },
        ),
        { sw: F.w, sh: F.h, sc: hexOf(colour) },
      ),
    );
  }
  return out;
}

/** Where a transition cuts clip `s`'s frame, each frame: { rect: [x0, y0,
    x1, y1] } (a wipe), { circle: r } about the middle (an iris), or null
    (all of it). */
export function cutsOf(s, F) {
  return s.shots.map((sh) =>
    sh.clipRect
      ? { rect: sh.clipRect.map((v, i) => v * (i % 2 ? F.h : F.w)) }
      : sh.clipCircle != null
        ? { circle: Math.max(0.01, sh.clipCircle * Math.hypot(F.w, F.h) * 0.5) }
        : null,
  );
}
// A circle's path about (cx, cy).
const circlePath = (cx, cy, r) => {
  const k = r * K;
  return {
    v: [
      [cx, cy - r],
      [cx + r, cy],
      [cx, cy + r],
      [cx - r, cy],
    ].map((p) => p.map(r2)),
    i: [
      [-k, 0],
      [0, -k],
      [k, 0],
      [0, k],
    ].map((p) => p.map(r2)),
    o: [
      [k, 0],
      [0, k],
      [-k, 0],
      [0, -k],
    ].map((p) => p.map(r2)),
    c: true,
  };
};
// The matte a layer of clip `s` is cut by (`cuts`, cutsOf's): over it, in
// the frame's own place.
function matteOf(s, cuts, F) {
  const paths = cuts.map((q) =>
    q?.rect
      ? rectPath(
          q.rect[0],
          q.rect[1],
          q.rect[2] - q.rect[0],
          q.rect[3] - q.rect[1],
        )
      : q?.circle
        ? circlePath(F.w / 2, F.h / 2, q.circle)
        : rectPath(-10, -10, F.w + 20, F.h + 20),
  );
  // (A circle's path and a rectangle's both have four points: one can
  // follow the other.)
  const ks = paths.every((p) => JSON.stringify(p) === JSON.stringify(paths[0]))
    ? still(paths[0])
    : { a: 1, k: thinPaths(s.frames, paths) };
  const [ip, op] = span(s);
  return base(
    4,
    'Transition',
    ip,
    op,
    {
      a: still([0, 0, 0]),
      p: still([0, 0, 0]),
      s: still([100, 100, 100]),
      r: still(0),
      o: still(100),
    },
    {
      td: 1,
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'sh', ks },
            { ty: 'fl', c: still([1, 1, 1, 1]), o: still(100), r: 1 },
            TR(),
          ],
        },
      ],
    },
  );
}
