/* Several clips picked in the video editor, as several layers are in
   Figma (VideoInspector.jsx Many, Stage.jsx): a setting they all share
   shows its value and changes them all; one they differ on shows Mixed
   (a value typed sets them all, a step steps each from its own). On the
   frame they're sized and turned as one: sized about the corner of the
   box around them opposite the one dragged (resize.js), turned about its
   middle. */

/** What a setting shows when the clips picked differ on it. */
export const MIXED = Symbol('mixed');

const same = (a, b) =>
  a === b ||
  (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-6) ||
  (a &&
    b &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    JSON.stringify(a) === JSON.stringify(b));

/** The value `f(c)` every clip of `clips` has, else MIXED. */
export function shared(clips, f) {
  if (!clips.length) return MIXED;
  const v = f(clips[0]);
  return clips.every((c) => same(f(c), v)) ? v : MIXED;
}

/** The box (frame pixels: { cx, cy, w, h, rot }) around boxes `boxes`
    ({ cx, cy, w, h, rot }), each as it's turned: turned as they are when
    they're all turned alike, else square to the frame; null for none. */
export function boxAround(boxes) {
  const list = boxes.filter(Boolean);
  if (!list.length) return null;
  const rot = list.every(
    (b) => Math.abs((b.rot || 0) - (list[0].rot || 0)) < 0.01,
  )
    ? list[0].rot || 0
    : 0;
  // Measured in the frame turned back by `rot`.
  const a = (-rot * Math.PI) / 180,
    cos = Math.cos(a),
    sin = Math.sin(a);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const b of list) {
    const u = b.cx * cos - b.cy * sin,
      v = b.cx * sin + b.cy * cos;
    const d = (((b.rot || 0) - rot) * Math.PI) / 180;
    const hw = (Math.abs(b.w * Math.cos(d)) + Math.abs(b.h * Math.sin(d))) / 2,
      hh = (Math.abs(b.w * Math.sin(d)) + Math.abs(b.h * Math.cos(d))) / 2;
    x0 = Math.min(x0, u - hw);
    x1 = Math.max(x1, u + hw);
    y0 = Math.min(y0, v - hh);
    y1 = Math.max(y1, v + hh);
  }
  const u = (x0 + x1) / 2,
    v = (y0 + y1) / 2;
  // Its middle, turned forward again.
  return {
    cx: u * cos + v * sin,
    cy: -u * sin + v * cos,
    w: x1 - x0,
    h: y1 - y0,
    rot,
  };
}

const r1 = (n) => Math.round(n * 10) / 10;
const r3 = (n) => Math.round(n * 1000) / 1000;

/** Clips `list` ({ id, x, y, scale, mid: [x, y] where its middle is, at:
    [x, y] the point they're sized about, both in its own frame }) sized
    `f` times as large about that point: [[id, { x, y, scale }]]. */
export function sizedAbout(list, f) {
  return list.map((c) => {
    const s = r3(Math.max(0.05, Math.min(10, (c.scale ?? 1) * f)));
    // (Held at its smallest or largest, it moves as far as it grew.)
    const g = s / (c.scale ?? 1);
    return [
      c.id,
      {
        x: r1(c.x + (c.mid[0] - c.at[0]) * (g - 1)),
        y: r1(c.y + (c.mid[1] - c.at[1]) * (g - 1)),
        scale: s,
      },
    ];
  });
}

/** Clips `list` (as sizedAbout's, with `rot`) turned `deg` degrees about
    their point: [[id, { x, y, rot }]]. */
export function turnedAbout(list, deg) {
  const a = (deg * Math.PI) / 180,
    cos = Math.cos(a),
    sin = Math.sin(a);
  return list.map((c) => {
    const u = c.mid[0] - c.at[0],
      v = c.mid[1] - c.at[1];
    const nu = u * cos - v * sin,
      nv = u * sin + v * cos;
    return [
      c.id,
      {
        x: Math.round(c.x + nu - u),
        y: Math.round(c.y + nv - v),
        rot: Math.round(((c.rot || 0) + deg) * 10) / 10,
      },
    ];
  });
}
