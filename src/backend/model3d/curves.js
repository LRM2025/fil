/* Easing curves of one's own: a cubic Bézier from (0, 0) to (1, 1), written
   as CSS writes it ('cubic-bezier(0.33, 1, 0.68, 1)'), beside the named
   eases (states.js STATE_EASES, motion.js EASES) wherever they're picked:
   a state's change, a timeline key, a camera's move. The curve editor
   (CurveEditor.jsx) drags its two handles; the agent may write one. */

const NUM = '(-?(?:\\d+\\.?\\d*|\\.\\d+)(?:e-?\\d+)?)';
const RE = new RegExp(
  `^cubic-bezier\\(\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*\\)$`,
  'i',
);
// The handles' heights may go past the ends (a bounce past and back), within reason.
export const CURVE_Y = [-1, 2];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r3 = (v) => Math.round(v * 1000) / 1000 || 0;

/** Handles [x1, y1, x2, y2] kept in bounds (xs 0–1, ys CURVE_Y), rounded. */
export const clampCurve = ([x1, y1, x2, y2]) =>
  [
    clamp(x1, 0, 1),
    clamp(y1, ...CURVE_Y),
    clamp(x2, 0, 1),
    clamp(y2, ...CURVE_Y),
  ].map(r3);

/** Curve `s`'s handles [x1, y1, x2, y2], kept in bounds; null when it
    isn't a curve (a string as CSS writes one, or four numbers). */
export function parseCurve(s) {
  let n = null;
  if (Array.isArray(s) && s.length === 4) n = s.map(Number);
  else if (typeof s === 'string' && s.length <= 120) {
    const m = RE.exec(s.trim());
    if (m) n = m.slice(1).map(Number);
  }
  return n && n.every(Number.isFinite) ? clampCurve(n) : null;
}
/** Handles `c` as a curve string. */
export const curveString = (c) => `cubic-bezier(${clampCurve(c).join(', ')})`;
/** Whether `s` is a curve. */
export const isCurve = (s) => !!parseCurve(s);
/** Curve `s` written the one way (in bounds, rounded), else null. */
export function normalCurve(s) {
  const c = parseCurve(s);
  return c ? curveString(c) : null;
}

/** How far along curve `c` ([x1, y1, x2, y2]) a change is at time `x` (0–1). */
export function bezierAt([x1, y1, x2, y2], x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1,
    bx = 3 * (x2 - x1) - cx,
    ax = 1 - cx - bx;
  const cy = 3 * y1,
    by = 3 * (y2 - y1) - cy,
    ay = 1 - cy - by;
  const xAt = (t) => ((ax * t + bx) * t + cx) * t;
  const slope = (t) => (3 * ax * t + 2 * bx) * t + cx;
  // The curve's own time for `x`: Newton's steps, else halving.
  let t = x;
  for (let i = 0; i < 8; i++) {
    const d = xAt(t) - x;
    if (Math.abs(d) < 1e-6) return ((ay * t + by) * t + cy) * t;
    const s = slope(t);
    if (Math.abs(s) < 1e-6) break;
    t -= d / s;
  }
  let lo = 0,
    hi = 1;
  t = x;
  for (let i = 0; i < 40 && hi - lo > 1e-7; i++) {
    if (xAt(t) < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return ((ay * t + by) * t + cy) * t;
}

const fns = new Map();
/** Curve string `s` as a function of time (0–1), else null. */
export function curveFn(s) {
  if (typeof s !== 'string' || !s.startsWith('cubic-bezier')) return null;
  if (!fns.has(s)) {
    const c = parseCurve(s);
    if (fns.size > 200) fns.clear();
    fns.set(s, c ? (x) => bezierAt(c, x) : null);
  }
  return fns.get(s);
}

/** Curves to start from, in the editor's row. */
export const CURVE_PRESETS = {
  smooth: { label: 'Smooth', c: [0.65, 0, 0.35, 1] },
  in: { label: 'In', c: [0.32, 0, 0.67, 0] },
  out: { label: 'Out', c: [0.33, 1, 0.68, 1] },
  snap: { label: 'Snap', c: [0.2, 0.9, 0.1, 1] },
  back: { label: 'Overshoot', c: [0.34, 1.56, 0.64, 1] },
  anticipate: { label: 'Wind up', c: [0.36, 0, 0.66, -0.56] },
};
/** The curve a named ease is closest to, for the editor to start from
    when a named one becomes a custom curve. */
export const CURVE_OF = {
  linear: [0, 0, 1, 1],
  ease: CURVE_PRESETS.smooth.c,
  inout: CURVE_PRESETS.smooth.c,
  in: CURVE_PRESETS.in.c,
  out: CURVE_PRESETS.out.c,
  back: CURVE_PRESETS.back.c,
  spring: CURVE_PRESETS.back.c,
  step: [0, 0, 1, 0],
};
/** Ease `e` (a name or a curve) as a curve to edit. */
export const curveFrom = (e) =>
  parseCurve(e) || CURVE_OF[e] || CURVE_PRESETS.smooth.c;
