import { easeFn } from './eases.js';

/* A clip's motion path: the line its middle travels along through its
   position keyframes (keys.x and keys.y at the same times), straight from
   one to the next, or curved where a keyframe has bends: a position key's
   fourth element, `[t, v, ease, [out, in]]`, how far its curve's handles
   reach out after it and back before it on that axis (frame pixels), as
   After Effects' spatial tangents. Along a curve it goes at an even speed
   (by length, not by the curve's own steps), eased as its keyframe says.
   Pure (keys.js reads positions through it; Stage.jsx draws and drags it;
   ops.js sets it). */

const NEAR = 1 / 60;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r1 = (n) => Math.round(n * 10) / 10;
const r3 = (n) => Math.round(n * 1000) / 1000;

/** Key `k`'s bends on its axis, [out, in], or null. */
export const bendOf = (k) =>
  Array.isArray(k?.[3]) && k[3].length === 2 && k[3].every(Number.isFinite)
    ? k[3]
    : null;
/** Whether clip `c`'s path curves anywhere. */
export const hasBends = (c) =>
  !!(c?.keys?.x?.some(bendOf) || c?.keys?.y?.some(bendOf));
/** Whether position keyframes `xs` and `ys` are at the same times. */
export const aligned = (xs, ys) =>
  !!xs &&
  !!ys &&
  xs.length === ys.length &&
  xs.every((k, i) => Math.abs(k[0] - ys[i][0]) <= NEAR);

const cubic = (a, b, c, d, u) => {
  const v = 1 - u;
  return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
};
// The lengths along a curve, kept for each (its four points as a string).
const lengths = new Map();
const SAMPLES = 24;
function lengthTable(p0, c1, c2, p1) {
  const id = [p0, c1, c2, p1].flat().join(',');
  let tab = lengths.get(id);
  if (tab) return tab;
  tab = [0];
  let [px, py] = p0;
  for (let i = 1; i <= SAMPLES; i++) {
    const u = i / SAMPLES;
    const x = cubic(p0[0], c1[0], c2[0], p1[0], u),
      y = cubic(p0[1], c1[1], c2[1], p1[1], u);
    tab.push(tab[i - 1] + Math.hypot(x - px, y - py));
    [px, py] = [x, y];
  }
  if (lengths.size > 400) lengths.clear();
  lengths.set(id, tab);
  return tab;
}
// The curve's own step at a share `p` of its length.
function stepAt(tab, p) {
  const total = tab[SAMPLES];
  if (!(total > 1e-6)) return p;
  const want = p * total;
  let i = 1;
  while (i < SAMPLES && tab[i] < want) i++;
  const a = tab[i - 1],
    b = tab[i];
  return (i - 1 + (b > a ? (want - a) / (b - a) : 0)) / SAMPLES;
}

/** Where position keyframes `xs`, `ys` put the middle at `lt` seconds:
    [x, y], following their bends. */
export function pathAt(xs, ys, lt) {
  if (aligned(xs, ys) && xs.length > 1) {
    if (lt <= xs[0][0]) return [xs[0][1], ys[0][1]];
    const n = xs.length - 1;
    if (lt >= xs[n][0]) return [xs[n][1], ys[n][1]];
    let i = 0;
    while (i < n - 1 && lt > xs[i + 1][0]) i++;
    const [t0, x0, e] = xs[i],
      [t1, x1] = xs[i + 1];
    const y0 = ys[i][1],
      y1 = ys[i + 1][1];
    if (e === 'hold') return [x0, y0];
    const p = easeFn(e)(t1 > t0 ? clamp((lt - t0) / (t1 - t0), 0, 1) : 1);
    const bx0 = bendOf(xs[i]),
      by0 = bendOf(ys[i]),
      bx1 = bendOf(xs[i + 1]),
      by1 = bendOf(ys[i + 1]);
    if (!bx0 && !by0 && !bx1 && !by1)
      return [x0 + (x1 - x0) * p, y0 + (y1 - y0) * p];
    const P0 = [x0, y0],
      P1 = [x1, y1];
    const C1 = [x0 + (bx0?.[0] || 0), y0 + (by0?.[0] || 0)],
      C2 = [x1 + (bx1?.[1] || 0), y1 + (by1?.[1] || 0)];
    const u = stepAt(lengthTable(P0, C1, C2, P1), p);
    return [
      cubic(P0[0], C1[0], C2[0], P1[0], u),
      cubic(P0[1], C1[1], C2[1], P1[1], u),
    ];
  }
  return [axisAt(xs, lt), axisAt(ys, lt)];
}
// One axis on its own (its keyframes at other times than the other's).
function axisAt(list, lt) {
  if (!list?.length) return 0;
  if (lt <= list[0][0]) return list[0][1];
  const last = list.at(-1);
  if (lt >= last[0]) return last[1];
  let i = 0;
  while (i < list.length - 2 && lt > list[i + 1][0]) i++;
  const [t0, v0, e] = list[i],
    [t1, v1] = list[i + 1];
  if (e === 'hold') return v0;
  const p = easeFn(e)(t1 > t0 ? clamp((lt - t0) / (t1 - t0), 0, 1) : 1);
  const b0 = bendOf(list[i]),
    b1 = bendOf(list[i + 1]);
  return b0 || b1
    ? cubic(v0, v0 + (b0?.[0] || 0), v1 + (b1?.[1] || 0), v1, p)
    : v0 + (v1 - v0) * p;
}

/** The way clip `c` heads along its path at `lt` (degrees, 0 to the
    right), from its position keyframes `pos(lt)`; where it stands still
    (before its first, after its last), the way it heads into or out of
    the nearest move. */
export function headingAt(c, lt, pos) {
  const times = [...(c.keys?.x || []), ...(c.keys?.y || [])].map((k) => k[0]);
  if (times.length < 2) return 0;
  const lo = Math.min(...times),
    hi = Math.max(...times);
  if (!(hi > lo)) return 0;
  const h = Math.min(1 / 120, (hi - lo) / 50);
  const at = clamp(lt, lo + h, hi - h);
  const [ax, ay] = pos(at - h),
    [bx, by] = pos(at + h);
  if (Math.hypot(bx - ax, by - ay) < 1e-4) return 0;
  return (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
}

/** Clip `c`'s path's points: each time it has a position keyframe (of
    either axis), `{ t, x, y, out, in }`, the handles as [dx, dy] or null. */
export function pathPoints(c, pos) {
  const xs = c.keys?.x || [],
    ys = c.keys?.y || [];
  const times = [];
  for (const [t] of [...xs, ...ys])
    if (!times.some((o) => Math.abs(o - t) <= NEAR)) times.push(t);
  times.sort((a, b) => a - b);
  const near = (list, t) => list.find((k) => Math.abs(k[0] - t) <= NEAR);
  return times.map((t) => {
    const kx = near(xs, t),
      ky = near(ys, t);
    const [x, y] = pos(t);
    const bx = bendOf(kx),
      by = bendOf(ky);
    return {
      t,
      x: kx ? kx[1] : x,
      y: ky ? ky[1] : y,
      out: bx || by ? [bx?.[0] || 0, by?.[0] || 0] : null,
      in: bx || by ? [bx?.[1] || 0, by?.[1] || 0] : null,
    };
  });
}

/** Clip `c` with points `pts` (pathPoints') as its position keyframes,
    each axis's eases kept where it had a keyframe (else the other's). */
export function withPoints(c, pts) {
  const xs = c.keys?.x || [],
    ys = c.keys?.y || [];
  const near = (list, t) => list.find((k) => Math.abs(k[0] - t) <= NEAR);
  const key = (k, other, t, v, b) => {
    const e = (k || other)?.[2] ?? null;
    const out = [r3(t), Math.round(v * 10) / 10];
    if (b) out.push(e, [r1(b[0]), r1(b[1])]);
    else if (e) out.push(e);
    return out;
  };
  const kx = [],
    ky = [];
  for (const p of pts) {
    const a = near(xs, p.t),
      b = near(ys, p.t);
    const bends = p.out || p.in;
    kx.push(
      key(a, b, p.t, p.x, bends ? [p.out?.[0] || 0, p.in?.[0] || 0] : null),
    );
    ky.push(
      key(b, a, p.t, p.y, bends ? [p.out?.[1] || 0, p.in?.[1] || 0] : null),
    );
  }
  const keys = { ...c.keys };
  if (pts.length) {
    keys.x = kx;
    keys.y = ky;
  } else {
    delete keys.x;
    delete keys.y;
  }
  return { ...c, keys: Object.keys(keys).length ? keys : undefined };
}

/** Points `pts` with the one at `i` rounded (its handles along the line
    from the point before to the one after, a sixth of the way each, as a
    smooth curve through them goes) or, `round` false, sharp. */
export function roundPoint(pts, i, round = true) {
  const out = pts.slice();
  const p = pts[i];
  if (!p) return out;
  if (!round) {
    out[i] = { ...p, out: null, in: null };
    return out;
  }
  const a = pts[i - 1] || p,
    b = pts[i + 1] || p;
  let dx = (b.x - a.x) / 6,
    dy = (b.y - a.y) / 6;
  // An end: toward its one neighbour, a third of the way.
  if (!pts[i - 1] || !pts[i + 1]) {
    dx *= 2;
    dy *= 2;
  }
  out[i] = { ...p, out: [dx, dy], in: [-dx || 0, -dy || 0] };
  return out;
}
/** Points `pts` all rounded, or all sharp. */
export const roundAll = (pts, round = true) =>
  pts.reduce((acc, _, i) => roundPoint(acc, i, round), pts);
/** Whether point `p` is rounded. */
export const isRound = (p) =>
  !!(p?.out && (Math.abs(p.out[0]) > 0.05 || Math.abs(p.out[1]) > 0.05)) ||
  !!(p?.in && (Math.abs(p.in[0]) > 0.05 || Math.abs(p.in[1]) > 0.05));

// A line through `pts` with as few points as stay within `tol` of it
// (Ramer–Douglas–Peucker), the first and last kept.
function simplify(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a],
      [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1e-9;
    let far = -1,
      at = -1;
    for (let i = a + 1; i < b; i++) {
      const d =
        Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) /
        len;
      if (d > far) [far, at] = [d, i];
    }
    if (far > tol && at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
/** The most points a drawn path keeps. */
export const DRAWN_MAX = 14;

/** Path points for a line drawn on the frame (`pts`, [x, y] positions of
    the clip's middle, frame pixels from its spot) from `t0` to `t1`
    seconds into it: as few points as follow it (within `tol` pixels, at
    most DRAWN_MAX), each rounded, timed by how far along the line it is
    (so it goes at an even speed), eased evenly through them. */
export function drawnPoints(pts, t0, t1, tol = 6) {
  const clean = pts.filter(
    (p, i) =>
      i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.5,
  );
  if (clean.length < 2) return [];
  let kept = simplify(clean, tol);
  for (let k = tol * 1.5; kept.length > DRAWN_MAX; k *= 1.5)
    kept = simplify(clean, k);
  // How far along the drawn line each kept point is.
  const along = [0];
  for (let i = 1; i < clean.length; i++)
    along.push(
      along[i - 1] +
        Math.hypot(
          clean[i][0] - clean[i - 1][0],
          clean[i][1] - clean[i - 1][1],
        ),
    );
  const total = along.at(-1) || 1;
  let j = 0;
  const at = kept.map((p) => {
    while (j < clean.length - 1 && clean[j] !== p) j++;
    return along[j] / total;
  });
  const span = Math.max(0.1, t1 - t0);
  const out = kept.map((p, i) => ({
    t: r3(t0 + at[i] * span),
    x: p[0],
    y: p[1],
    out: null,
    in: null,
    ease: i < kept.length - 1 ? 'linear' : null,
  }));
  return kept.length > 2 ? roundAll(out) : out;
}

/** Clip `c` with drawn points `drawn` (drawnPoints') in place of its path
    from their first time to their last (its position keyframes before
    stay), the drawn ones moving at an even speed. */
export function withDrawn(c, drawn, pos) {
  if (drawn.length < 2) return c;
  const t0 = drawn[0].t - NEAR,
    t1 = drawn.at(-1).t + NEAR;
  const kept = pathPoints(c, pos).filter((p) => p.t < t0 || p.t > t1);
  const pts = [...kept, ...drawn].sort((a, b) => a.t - b.t);
  let next = withPoints({ ...c, keys: { ...c.keys, x: [], y: [] } }, pts);
  // Linear through the drawn points (an even speed); the rest as they were.
  const lin = (list) =>
    list.map((k) =>
      drawn.some((d) => d.ease === 'linear' && Math.abs(d.t - k[0]) <= NEAR)
        ? [k[0], k[1], 'linear', ...(bendOf(k) ? [k[3]] : [])]
        : k,
    );
  next = {
    ...next,
    keys: { ...next.keys, x: lin(next.keys.x), y: lin(next.keys.y) },
  };
  return next;
}
