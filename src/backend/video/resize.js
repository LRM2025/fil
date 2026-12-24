import { mapPoint } from './tilt.js';

/* A clip sized on the video editor's stage by one of its handles
   (Stage.jsx), as Figma sizes a layer: the corner or side opposite the
   one dragged stays exactly where it is and the one dragged follows the
   pointer; with ⌥ its middle stays instead, and ⇧ keeps its shape. A
   picture, video, words or group has one size (`scale`, its shape always
   kept): it grows about its middle (a group about its own point, frame.js
   toGroup) and moves as far as keeps what stays where it was. A shape has
   a width and a height. Boxes are frame.js boxOf's ({ cx, cy, w, h, rot },
   frame pixels, turned `rot` degrees about the middle); a tilted clip's
   (tilt.js) is the flat one, with the homography it's seen through. */

/** Each handle, as shares of its box's half size from the middle. */
export const SIDE = {
  tl: [-1, -1],
  t: [0, -1],
  tr: [1, -1],
  r: [1, 0],
  br: [1, 1],
  b: [0, 1],
  bl: [-1, 1],
  l: [-1, 0],
};

const rad = (d) => ((d || 0) * Math.PI) / 180;
const r1 = (n) => Math.round(n * 10) / 10;
const r3 = (n) => Math.round(n * 1000) / 1000;
// Box `b`'s own (u, v), turned as it is, on the frame; and back.
const turn = (b, u, v) => {
  const a = rad(b.rot);
  return [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)];
};
const unturn = (b, x, y) => {
  const a = -rad(b.rot);
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};

/** Where on the frame box `b`'s share (`sx`, `sy`) of its half size from
    its middle is (a handle's: SIDE). */
export function pointOf(b, sx, sy) {
  const [x, y] = turn(b, (sx * b.w) / 2, (sy * b.h) / 2);
  return [b.cx + x, b.cy + y];
}

/** What stays put while handle `h` sizes box `b`: the corner or side
    opposite it, or its middle (`mid`, ⌥). */
export function anchorOf(b, h, mid = false) {
  const [sx, sy] = SIDE[h];
  return mid ? [b.cx, b.cy] : pointOf(b, -sx, -sy);
}

/** How many times as large box `b`, its shape kept, is with handle `h`
    pressed at `from` and dragged to `to` (frame points): the handle as
    far from what stays (`mid`: the middle) as the pointer's way along the
    line between them. */
export function scaleFor(b, h, from, to, mid = false) {
  const [sx, sy] = SIDE[h];
  const k = mid ? 1 : 2;
  // The handle from what stays, in the box's own axes, and the pointer's way.
  const Du = (k * sx * b.w) / 2,
    Dv = (k * sy * b.h) / 2;
  const [du, dv] = unturn(b, to[0] - from[0], to[1] - from[1]);
  const len = Du * Du + Dv * Dv;
  return len > 0 ? 1 + (du * Du + dv * Dv) / len : 1;
}

/** How far to move a clip sized `f` times about point `pivot` so frame
    point `keep` stays where it is: [dx, dy]. */
export const keepAt = (keep, pivot, f) => [
  (1 - f) * (keep[0] - pivot[0]),
  (1 - f) * (keep[1] - pivot[1]),
];

/** Tilted, seen through homography `H` about its middle `mid`: how much
    further to move a clip whose middle goes to `mid2` (flat) so frame
    point `keep` (flat, where it is after) is seen where it was. Exact for
    a tilt seen from in front of its middle (tilt.js, no `eye`). */
export function tiltShift(H, mid, mid2, keep) {
  const was = mapPoint(H, keep[0], keep[1]),
    now = mapPoint(H, mid[0] + keep[0] - mid2[0], mid[1] + keep[1] - mid2[1]);
  if (!was || !now) return [0, 0];
  return [
    was[0] - now[0] - (mid2[0] - mid[0]),
    was[1] - now[1] - (mid2[1] - mid[1]),
  ];
}

/** A clip of one size (`scale`; a picture, video, words, a group) sized
    by handle `h` of its box `box` (flat), pressed at `from` and dragged to
    `to`: { x, y, scale } from `start` ({ x, y, scale } at the playhead).
    It grows about `pivot` (its middle unless said); `tilt`: the
    homography its box is seen through. Held at its smallest or largest
    (`min`, `max`), what stays still stays. */
export function scaled({
  box,
  h,
  from,
  to,
  mid = false,
  start,
  pivot = [box.cx, box.cy],
  tilt = null,
  min = 0.05,
  max = 10,
}) {
  const s0 = start.scale || 1;
  const scale = r3(
    Math.max(min, Math.min(max, s0 * scaleFor(box, h, from, to, mid))),
  );
  const f = scale / s0;
  const keep = anchorOf(box, h, mid);
  let [dx, dy] = keepAt(keep, pivot, f);
  if (tilt) {
    const mid2 = [
      pivot[0] + f * (box.cx - pivot[0]) + dx,
      pivot[1] + f * (box.cy - pivot[1]) + dy,
    ];
    const [ex, ey] = tiltShift(tilt, [box.cx, box.cy], mid2, keep);
    dx += ex;
    dy += ey;
  }
  return { x: r1((start.x || 0) + dx), y: r1((start.y || 0) + dy), scale };
}

/** A shape sized by handle `h` of its box `box` (flat), pressed at
    `from` and dragged to `to`: { x, y, w, h } from `start` ({ x, y } at
    the playhead), its width and height in its own pixels as `s` (its
    size, pose.s) draws them. A side sizes one way; ⇧ (`keep`) keeps its
    shape (from a side, about that side's middle); no smaller than `min`
    frame pixels either way. */
export function sized({
  box,
  h,
  from,
  to,
  mid = false,
  keep = false,
  start,
  s = 1,
  tilt = null,
  min = 8,
}) {
  const [sx, sy] = SIDE[h];
  const k = mid ? 2 : 1;
  const [du, dv] = unturn(box, to[0] - from[0], to[1] - from[1]);
  let w = sx ? box.w + k * sx * du : box.w,
    ht = sy ? box.h + k * sy * dv : box.h;
  const least = Math.max(min, 4 * s);
  if (keep) {
    const r = Math.max(
      sx && sy ? scaleFor(box, h, from, to, mid) : sx ? w / box.w : ht / box.h,
      least / box.w,
      least / box.h,
    );
    w = box.w * r;
    ht = box.h * r;
  }
  // In its own whole pixels, as it's kept (never under its least).
  const W = Math.max(Math.ceil(least / s), Math.round(w / s)),
    H = Math.max(Math.ceil(least / s), Math.round(ht / s));
  w = W * s;
  ht = H * s;
  // Its middle moves half as far as it grew, away from what stays.
  let [dx, dy] = mid
    ? [0, 0]
    : turn(box, (sx * (w - box.w)) / 2, (sy * (ht - box.h)) / 2);
  if (tilt) {
    const [ex, ey] = tiltShift(
      tilt,
      [box.cx, box.cy],
      [box.cx + dx, box.cy + dy],
      anchorOf(box, h, mid),
    );
    dx += ex;
    dy += ey;
  }
  return { x: r1((start.x || 0) + dx), y: r1((start.y || 0) + dy), w: W, h: H };
}
