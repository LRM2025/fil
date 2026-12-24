/* An SVG element's transform as a matrix, so the Design tab can move,
   scale and rotate it and write the result back short: translate(), rotate()
   and scale() where they say it, matrix() only for a skew. Matrices are
   [a, b, c, d, e, f], as in matrix(a b c d e f). */

export const IDENTITY = [1, 0, 0, 1, 0, 0];
const RAD = Math.PI / 180;

/** m · n: n first, then m. */
export function mul(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
export function invert(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return IDENTITY.slice();
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}
export const point = (m, x, y) => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];
export const translate = (x, y = 0) => [1, 0, 0, 1, x, y];
export const scale = (x, y = x) => [x, 0, 0, y, 0, 0];
export function rotate(deg, cx = 0, cy = 0) {
  const c = Math.cos(deg * RAD),
    s = Math.sin(deg * RAD);
  const r = [c, s, -s, c, 0, 0];
  return cx || cy ? mul(translate(cx, cy), mul(r, translate(-cx, -cy))) : r;
}

/** A transform attribute's list as one matrix; identity when empty or
    unreadable. */
export function parseTransform(text) {
  let m = IDENTITY.slice();
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi;
  for (const [, fn, args] of String(text ?? '').matchAll(re)) {
    const n = args
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (n.some((x) => !Number.isFinite(x))) continue;
    const f = fn.toLowerCase();
    const step =
      f === 'matrix' && n.length === 6
        ? n
        : f === 'translate'
          ? translate(n[0] || 0, n[1] || 0)
          : f === 'scale'
            ? scale(n[0] ?? 1, n[1] ?? n[0] ?? 1)
            : f === 'rotate'
              ? rotate(n[0] || 0, n[1] || 0, n[2] || 0)
              : f === 'skewx'
                ? [1, 0, Math.tan((n[0] || 0) * RAD), 1, 0, 0]
                : f === 'skewy'
                  ? [1, Math.tan((n[0] || 0) * RAD), 0, 1, 0, 0]
                  : null;
    if (step) m = mul(m, step);
  }
  return m;
}

/** A matrix as translate, rotation (degrees), scale and skew (degrees), so
    that compose() of them gives it back. */
export function decompose(m) {
  const [a, b, c, d, e, f] = m;
  const sx = Math.hypot(a, b);
  if (!sx) return { x: e, y: f, rotate: 0, sx: 0, sy: 0, skew: 0 };
  const r = Math.atan2(b, a);
  const dot = (a * c + b * d) / sx;
  const sy = (a * d - b * c) / sx;
  return {
    x: e,
    y: f,
    rotate: r / RAD,
    sx,
    sy,
    skew: Math.atan2(dot, sy) / RAD,
  };
}

const n3 = (v) => {
  const r = Math.round(v * 1000) / 1000;
  return String(Object.is(r, -0) ? 0 : r);
};
const near = (a, b) => Math.abs(a - b) < 1e-6;
/** The shortest transform attribute for `m`; '' for none. */
export function fmtTransform(m) {
  const t = decompose(m);
  return near(t.skew, 0) ? fmtParts(t) : `matrix(${m.map(n3).join(' ')})`;
}
function fmtParts(t) {
  const out = [];
  if (!near(t.x, 0) || !near(t.y, 0))
    out.push(`translate(${n3(t.x)} ${n3(t.y)})`);
  if (!near(t.rotate, 0)) out.push(`rotate(${n3(t.rotate)})`);
  if (!near(t.sx, 1) || !near(t.sy, 1))
    out.push(
      near(t.sx, t.sy)
        ? `scale(${n3(t.sx)})`
        : `scale(${n3(t.sx)} ${n3(t.sy)})`,
    );
  return out.join(' ');
}

/** The box around rectangle `r` ({ x, y, w, h }) once `m` maps it. */
export function boxOf(m, r) {
  const pts = [
    point(m, r.x, r.y),
    point(m, r.x + r.w, r.y),
    point(m, r.x, r.y + r.h),
    point(m, r.x + r.w, r.y + r.h),
  ];
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
/** The matrix that maps box `from` onto box `to` (both { x, y, w, h }). */
export function fitBox(from, to) {
  const sx = from.w ? to.w / from.w : 1,
    sy = from.h ? to.h / from.h : 1;
  return mul(
    translate(to.x, to.y),
    mul(scale(sx, sy), translate(-from.x, -from.y)),
  );
}
