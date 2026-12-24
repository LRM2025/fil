import { isHidden, turnOf, wrapDeg } from './imageTools.js';

/* Layers in motion (LayerTimeline.jsx): the composition as a short video,
   from where its layers started to where they are now. Each layer keeps
   its start (`motion.from`: its place, size, turn, opacity and flips when
   the picture was split, or when Start from here was chosen). A layer
   that's changed since goes from there to here, one that wasn't there
   comes in (fades up), and one that hasn't changed stays still. When each
   goes is a preset (one by one, a moment apart, or all at once; an ease)
   unless its own bar was moved (`motion.t`). Kept on the composition as
   `motion`, only what isn't the default. */

export const SEQS = [
  ['one', 'One by one', 'Each a moment after the one above it'],
  ['all', 'All at once', 'Every layer together'],
];
export const EASES = [
  ['out', 'Ease out', 'Fast, then settling'],
  ['in', 'Ease in', 'Slow, then fast'],
  ['inOut', 'Ease in and out', 'Slow at both ends'],
  ['linear', 'Linear', 'One speed'],
  ['spring', 'Spring', 'Past the mark, and back'],
];
export const MOTION = { seq: 'one', ease: 'out', dur: 0.8, gap: 0.2 };
// Still before the first layer moves and after the last one stops, in
// seconds; the shortest a layer's move and the longest a video; how far a
// layer coming in rises, as a share of the picture's height; frames a
// second.
export const LEAD = 0.4,
  TAIL = 1,
  MIN_DUR = 0.1,
  MAX_LEN = 60,
  RISE = 0.04,
  FPS = 30;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r2 = (n) => Math.round(n * 100) / 100;

const EASE = {
  linear: (p) => p,
  in: (p) => p * p * p,
  out: (p) => 1 - (1 - p) ** 3,
  inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2),
  // A spring: past the mark by about a tenth, then back, still at the end.
  spring: (p) =>
    p >= 1 ? 1 : 1 - Math.exp(-5 * p) * Math.cos(2.5 * Math.PI * p),
};
export const easeOf = (name) => EASE[name] || EASE.out;

/** The composition's motion settings, the defaults filled in. */
export const motionOf = (comp) => ({ ...MOTION, ...comp?.motion });

/** Layer `it`'s pose: its frame's place and size (text: its size in `w`),
    turn, opacity and flips (-1 flipped, 1 not). */
export function poseOf(it) {
  const text = it.type === 'text';
  return {
    x: it.x,
    y: it.y,
    w: text ? it.size : it.w,
    h: text ? 0 : it.h,
    rot: it.rot || 0,
    op: it.opacity ?? 1,
    fx: it.flipX ? -1 : 1,
    fy: it.flipY ? -1 : 1,
  };
}
/** Whether two poses look the same (to half a pixel). */
export const samePose = (a, b) =>
  Math.abs(a.x - b.x) < 0.5 &&
  Math.abs(a.y - b.y) < 0.5 &&
  Math.abs(a.w - b.w) < 0.5 &&
  Math.abs(a.h - b.h) < 0.5 &&
  Math.abs(wrapDeg(a.rot - b.rot)) < 0.05 &&
  Math.abs(a.op - b.op) < 0.005 &&
  a.fx === b.fx &&
  a.fy === b.fy;
/** A pose as it's kept: [x, y, w, h, rot, opacity, flips], the last ones
    left off while they're the default. */
export function packPose(p) {
  const out = [
    r2(p.x),
    r2(p.y),
    r2(p.w),
    r2(p.h),
    r2(p.rot),
    r2(p.op),
    (p.fx < 0 ? 1 : 0) | (p.fy < 0 ? 2 : 0),
  ];
  while (out.length > 4 && out.at(-1) === [0, 1, 0][out.length - 5]) out.pop();
  return out;
}
export const unpackPose = (a) => ({
  x: a[0],
  y: a[1],
  w: a[2],
  h: a[3],
  rot: a[4] ?? 0,
  op: a[5] ?? 1,
  fx: a[6] & 1 ? -1 : 1,
  fy: a[6] & 2 ? -1 : 1,
});

/** Layers `items` where they are now, as the start of the video. */
export const startOf = (items) =>
  Object.fromEntries(items.map((it) => [it.id, packPose(poseOf(it))]));
/** Composition `comp` starting where its layers are now (its bars back to
    the preset). */
export function withStart(comp) {
  const { t, ...m } = comp.motion || {};
  return { ...comp, motion: { ...m, from: startOf(comp.items) } };
}

/** Where each layer starts (id → pose); a layer with none comes in. Kept
    since the timeline came, or, for a composition from before it: a split's
    layers (and elements made for it) start filling the picture, as they
    were made, and the picture itself where it is. */
export function startsOf(comp) {
  const from = comp.motion?.from;
  const out = new Map();
  for (const it of comp.items) {
    if (from) {
      if (from[it.id]) out.set(it.id, unpackPose(from[it.id]));
    } else if (it.id === 'original') out.set(it.id, poseOf(it));
    else if (
      it.type === 'image' &&
      it.w > 0 &&
      it.h > 0 &&
      Math.abs(it.w / it.h / (comp.w / comp.h) - 1) < 0.01
    )
      out.set(it.id, {
        x: 0,
        y: 0,
        w: comp.w,
        h: comp.h,
        rot: 0,
        op: 1,
        fx: 1,
        fy: 1,
      });
  }
  return out;
}

/** The video's tracks, top layer first (as the layers list): each shown
    layer that moves or comes in ({ id, kind: 'move' | 'in', start, dur,
    own }: seconds; `own` when its bar was moved). */
export function tracksOf(comp, starts = startsOf(comp)) {
  const m = motionOf(comp);
  const list = [];
  for (const it of comp.items.slice().reverse()) {
    if (isHidden(comp, it)) continue;
    const s = starts.get(it.id);
    const kind = !s ? 'in' : samePose(s, poseOf(it)) ? null : 'move';
    if (kind) list.push({ id: it.id, kind });
  }
  list.forEach((tr, i) => {
    const own = m.t?.[tr.id];
    tr.start = own ? own[0] : LEAD + (m.seq === 'all' ? 0 : i * m.gap);
    tr.dur = own ? own[1] : m.dur;
    tr.own = !!own;
  });
  return list;
}
/** How long the video runs: to the end of the last track, then held. */
export const lengthOf = (tracks) =>
  tracks.length
    ? Math.min(MAX_LEN, Math.max(...tracks.map((t) => t.start + t.dur)) + TAIL)
    : 0;

// Vector (dx, dy) turned `rot` degrees (clockwise on screen, as CSS turns).
function turnVec(dx, dy, rot) {
  const a = (rot * Math.PI) / 180;
  return [
    dx * Math.cos(a) - dy * Math.sin(a),
    dx * Math.sin(a) + dy * Math.cos(a),
  ];
}

/** The composition's layers at `t` seconds into the video: each on its
    way from its start to where it is, turning about the middle of its own
    pixels (`pivot(it)`: shares of its unflipped frame; `frame(it)`: its
    frame, a text layer's measured), so it moves in a straight line however
    it's turned. A layer on its way has `sx`/`sy` for its flips as they
    turn over (turnCss, and drawn so). */
export function frameAt(
  comp,
  tracks,
  starts,
  t,
  { frame = (it) => it, pivot = () => [0.5, 0.5] } = {},
) {
  const ease = easeOf(motionOf(comp).ease);
  const by = new Map(tracks.map((tr) => [tr.id, tr]));
  return comp.items.map((it) => {
    const tr = by.get(it.id);
    if (!tr) return it;
    const raw = clamp((t - tr.start) / Math.max(tr.dur, 1e-3), 0, 1);
    if (raw >= 1) return it;
    const p = ease(raw);
    if (tr.kind === 'in')
      return {
        ...it,
        opacity: (it.opacity ?? 1) * clamp(p, 0, 1),
        y: it.y + (1 - p) * comp.h * RISE,
      };
    return between(starts.get(it.id), it, p, frame(it), pivot(it));
  });
}
// Layer `it` a share `p` of the way from pose `s` to where it is.
function between(s, it, p, f1, [u, v]) {
  const a = poseOf(it);
  const text = it.type === 'text';
  // A pose's frame size: a text layer's grows with its size.
  const dims = (q) =>
    text ? [(f1.w * q.w) / it.size, (f1.h * q.w) / it.size] : [q.w, q.h];
  const pivotOf = (q) => {
    const [w, h] = dims(q);
    const d = turnVec(q.fx * (u - 0.5) * w, q.fy * (v - 0.5) * h, q.rot);
    return [q.x + w / 2 + d[0], q.y + h / 2 + d[1]];
  };
  const lerp = (x, y) => x + (y - x) * p;
  const P0 = pivotOf(s),
    P1 = pivotOf(a);
  const rot = s.rot + wrapDeg(a.rot - s.rot) * p;
  const sx = lerp(s.fx, a.fx),
    sy = lerp(s.fy, a.fy);
  const size = Math.max(text ? 1 : 0.5, lerp(s.w, a.w));
  const [w, h] = text
    ? dims({ w: size })
    : [size, Math.max(0.5, lerp(s.h, a.h))];
  // Its frame placed so the middle of its pixels is where it's got to.
  const d = turnVec(sx * (u - 0.5) * w, sy * (v - 0.5) * h, rot);
  const x = lerp(P0[0], P1[0]) - d[0] - w / 2,
    y = lerp(P0[1], P1[1]) - d[1] - h / 2;
  const out = {
    ...it,
    x,
    y,
    rot,
    opacity: clamp(lerp(s.op, a.op), 0, 1),
    sx,
    sy,
  };
  if (text) out.size = size;
  else Object.assign(out, { w, h });
  return out;
}

/** A layer's turn and flips as a CSS transform about its middle, flips on
    their way over included. */
const r4 = (n) => Math.round(n * 1e4) / 1e4;
export const turnCss = (it) =>
  it.sx == null
    ? turnOf(it)
    : `rotate(${r4(it.rot || 0)}deg) scale(${r4(it.sx)}, ${r4(it.sy)})`;

/** Motion `m` with a preset changed (`patch`): every bar back to it. */
export function withPreset(m, patch) {
  const { t, ...rest } = { ...m, ...patch };
  return rest;
}
/** Motion `m` with layer `id`'s bar at `start` for `dur` seconds. */
export const withTrack = (m, id, start, dur) => ({
  ...m,
  t: {
    ...m?.t,
    [id]: [r2(clamp(start, 0, MAX_LEN)), r2(clamp(dur, MIN_DUR, MAX_LEN))],
  },
});

/** Motion `m` as it's kept with layers `items`: starts and bars of layers
    still there, sizes rounded, settings left off while they're the
    default. Undefined when there's nothing to keep. */
export function savedMotion(m, items) {
  if (!m) return undefined;
  const ids = new Set(items.map((it) => it.id));
  const keep = (o) => {
    const e = o && Object.entries(o).filter(([id]) => ids.has(id));
    return e?.length ? Object.fromEntries(e) : undefined;
  };
  const out = {};
  for (const k of Object.keys(MOTION))
    if (m[k] != null && m[k] !== MOTION[k]) out[k] = m[k];
  const from = keep(m.from),
    t = keep(m.t);
  if (from) out.from = from;
  if (t) out.t = t;
  return Object.keys(out).length ? out : undefined;
}

/** Seconds as the timeline shows them: 0:01.2. */
export function clockOf(s) {
  const d = Math.round(Math.max(0, s) * 10);
  const m = Math.floor(d / 600),
    r = (d % 600) / 10;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}
