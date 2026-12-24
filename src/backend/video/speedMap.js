import { easeFn } from './eases.js';

/* Where a clip is in its file, at a speed that may change as it plays (a
   speed ramp, as Final Cut's). A video or a sound plays its file from `in`
   at `speed` (1 as recorded, 0.25–4); with speed keyframes (`keys.speed`,
   [[t, speed, ease]] as keys.js keeps any keyframe, t seconds into the
   clip) its speed eases from one to the next instead, and where it is in
   its file `lt` seconds into it is `in` plus its speed added up from its
   start to there. Before its first speed keyframe it plays at that one's
   speed, after its last at the last one's.

   Its length on the timeline is its own: a keyframe added, moved or taken
   off leaves the clip where it was and as long, and the part of its file
   it plays follows the curve (a ramp up to 2× plays more of it). When that
   runs past its file's end (`overrun`), a video holds its last frame and a
   sound goes quiet there, and the inspector says so. A ramp made in one go
   (rampKeys, edit.js setRamp) and one speed for all of it (edit.js
   setSpeed) keep the part of the file it plays instead, its length
   following, as the Speed menu always has.

   Its sound plays the file as its picture does, `sd` seconds later on the
   timeline (edit.js soundIn), pitched up or down with its speed as a tape
   would be, as one speed always was. Everything that turns timeline time
   into file time goes through here: the preview (player.js: a video's
   playbackRate following the curve, the sound's AudioBufferSourceNode
   playbackRate automated along it, putRate), the export (render.js: its
   frames, and its mix through the same putRate), drawing (frame.js),
   filmstrips and waves, captions, J and L cuts, the mix's voices. At one
   speed each answer is exactly the sum it always was. */

export const SPEED_MIN = 0.25,
  SPEED_MAX = 4;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const keep = (v) => clamp(v, SPEED_MIN, SPEED_MAX);
const r3 = (n) => Math.round(n * 1000) / 1000;
// Clip `c`'s one speed (without keyframes).
const base = (c) => c.speed || 1;

/* A curve between two keyframes, added up: how much of the file a share
   `p` of the way along plays, in the gap's own length, for the eases that
   can be added up exactly (each the integral of keys.js's from 0 to p);
   a curve or a spring is drawn as TABLE straight steps, added up exactly. */
const SUMS = {
  linear: (p) => (p * p) / 2,
  smooth: (p) => p / 2 - Math.sin(Math.PI * p) / (2 * Math.PI),
  in: (p) => (p * p * p * p) / 4,
  out: (p) => p + ((1 - p) ** 4 - 1) / 4,
};
const TABLE = 128;

// The speed keyframes of clip `c` as a map, worked out once for each list
// (a keyframe changed is a new list): times `t`, speeds `v` (kept to
// 0.25–4), each gap's curve `seg`, and `C`, the file played from the first
// keyframe to each; null when it has none.
const maps = new WeakMap();
function mapOf(c) {
  const list = c?.keys?.speed;
  if (!list?.length) return null;
  let m = maps.get(list);
  if (m !== undefined) return m;
  const ks = list
    .filter(
      (k) => Array.isArray(k) && Number.isFinite(k[0]) && Number.isFinite(k[1]),
    )
    .sort((a, b) => a[0] - b[0]);
  if (!ks.length) {
    maps.set(list, null);
    return null;
  }
  const t = ks.map((k) => k[0]),
    v = ks.map((k) => keep(k[1]));
  const seg = [],
    C = [0];
  for (let i = 0; i < ks.length - 1; i++) {
    const e = ks[i][2] || 'smooth';
    const d = t[i + 1] - t[i];
    let s;
    if (e === 'hold') s = { hold: true };
    else if (SUMS[e]) s = { sum: SUMS[e], ease: easeFn(e) };
    else {
      // Its speeds TABLE steps along (kept to 0.25–4: a spring overshoots),
      // and the file played up to each.
      const fn = easeFn(e);
      const vals = new Float64Array(TABLE + 1),
        cum = new Float64Array(TABLE + 1);
      for (let k = 0; k <= TABLE; k++)
        vals[k] = keep(v[i] + (v[i + 1] - v[i]) * fn(k / TABLE));
      for (let k = 1; k <= TABLE; k++)
        cum[k] = cum[k - 1] + (vals[k - 1] + vals[k]) / 2 / TABLE;
      s = { vals, cum };
    }
    seg.push(s);
    C.push(C[i] + (d > 0 ? d * segSum(s, v[i], v[i + 1], 1) : 0));
  }
  m = { t, v, seg, C, n: ks.length };
  m.F0 = sumTo(m, 0);
  maps.set(list, m);
  return m;
}
// Gap `s`'s speed a share `p` of the way from `v0` to `v1`.
function segSpeed(s, v0, v1, p) {
  if (s.hold) return v0;
  if (s.ease) return v0 + (v1 - v0) * s.ease(p);
  const x = clamp(p, 0, 1) * TABLE,
    k = Math.min(TABLE - 1, Math.floor(x));
  return s.vals[k] + (s.vals[k + 1] - s.vals[k]) * (x - k);
}
// What gap `s` plays from its start to a share `p` along, in its length.
function segSum(s, v0, v1, p) {
  if (s.hold) return v0 * p;
  if (s.sum) return v0 * p + (v1 - v0) * s.sum(p);
  const x = clamp(p, 0, 1) * TABLE,
    k = Math.min(TABLE - 1, Math.floor(x)),
    f = x - k;
  const a = s.vals[k],
    b = a + (s.vals[k + 1] - a) * f;
  return s.cum[k] + ((a + b) / 2) * (f / TABLE);
}
// The gap time `x` is in: i with t[i] <= x < t[i + 1].
function gapAt(m, x) {
  let lo = 0,
    hi = m.n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (m.t[mid] <= x) lo = mid;
    else hi = mid;
  }
  return lo;
}
// The file played from the first keyframe to `x` seconds into the clip
// (negative before it).
function sumTo(m, x) {
  const { t, v, C, n } = m;
  if (x <= t[0]) return (x - t[0]) * v[0];
  if (x >= t[n - 1]) return C[n - 1] + (x - t[n - 1]) * v[n - 1];
  const i = gapAt(m, x);
  const d = t[i + 1] - t[i];
  return (
    C[i] + (d > 0 ? d * segSum(m.seg[i], v[i], v[i + 1], (x - t[i]) / d) : 0)
  );
}
// Where `sumTo` is `y`: the speed is always more than 0, so there's one.
function timeTo(m, y) {
  const { t, v, C, n } = m;
  if (y <= 0) return t[0] + y / v[0];
  if (y >= C[n - 1]) return t[n - 1] + (y - C[n - 1]) / v[n - 1];
  let i = 0;
  while (i < n - 2 && C[i + 1] <= y) i++;
  const d = t[i + 1] - t[i];
  if (!(d > 0)) return t[i];
  const s = m.seg[i],
    want = (y - C[i]) / d;
  // Newton's steps from a straight guess, kept inside by halving.
  let lo = 0,
    hi = 1,
    p = clamp(want / Math.max(1e-9, segSum(s, v[i], v[i + 1], 1)), 0, 1);
  for (let k = 0; k < 60; k++) {
    const f = segSum(s, v[i], v[i + 1], p) - want;
    if (Math.abs(f) < 1e-13) break;
    if (f > 0) hi = p;
    else lo = p;
    const next = p - f / segSpeed(s, v[i], v[i + 1], p);
    p = next > lo && next < hi ? next : (lo + hi) / 2;
    if (hi - lo < 1e-15) break;
  }
  return t[i] + p * d;
}

/** Whether clip `c`'s speed changes as it plays (it has speed keyframes). */
export const ramped = (c) => !!mapOf(c);

/** Clip `c`'s speed `lt` seconds into it. */
export function speedAt(c, lt) {
  const m = mapOf(c);
  if (!m) return base(c);
  const { t, v, n } = m;
  if (lt <= t[0]) return v[0];
  if (lt >= t[n - 1]) return v[n - 1];
  const i = gapAt(m, lt);
  const d = t[i + 1] - t[i];
  return d > 0 ? segSpeed(m.seg[i], v[i], v[i + 1], (lt - t[i]) / d) : v[i + 1];
}

/** Where clip `c`'s picture is in its file `lt` seconds into it (before
    its start or past its end too, at the speed there). */
export function fileAt(c, lt) {
  const m = mapOf(c);
  if (!m) return (c.in || 0) + lt * base(c);
  return (c.in || 0) + sumTo(m, lt) - m.F0;
}
/** How many seconds into clip `c` its picture is at `f` in its file
    (fileAt's other way round). */
export function timeAt(c, f) {
  const m = mapOf(c);
  if (!m) return (f - (c.in || 0)) / base(c);
  return timeTo(m, f - (c.in || 0) + m.F0);
}
/** Where in its file clip `c`'s picture ends. */
export const fileEnd = (c) => fileAt(c, c.dur);
/** How much of its file clip `c` plays, in seconds of it. */
export const fileSpan = (c) =>
  mapOf(c) ? fileAt(c, c.dur) - (c.in || 0) : c.dur * base(c);

/** Where clip `c`'s sound is in its file `lt` seconds into it: as its
    picture was `sd` seconds before (edit.js soundIn). */
export function soundAt(c, lt) {
  if (!mapOf(c)) return (c.in || 0) - (c.sd || 0) * base(c) + lt * base(c);
  return fileAt(c, lt - (c.sd || 0));
}
/** How many seconds into clip `c` its sound is at `f` in its file. */
export function soundTimeAt(c, f) {
  if (!mapOf(c)) return (f - ((c.in || 0) - (c.sd || 0) * base(c))) / base(c);
  return timeAt(c, f) + (c.sd || 0);
}
/** Clip `c`'s sound's speed `lt` seconds into it. */
export const soundSpeedAt = (c, lt) =>
  mapOf(c) ? speedAt(c, lt - (c.sd || 0)) : base(c);

/** How many seconds clip `c` runs past the end of its file (its picture
    held on its last frame, its sound quiet), 0 when it doesn't or its
    file's length isn't known (or it's a freeze frame, one frame of it:
    freeze.js). */
export function overrun(c) {
  if (
    !(c.len > 0) ||
    c.html ||
    Number.isFinite(c.freeze) ||
    !(c.kind === 'video' || c.kind === 'audio')
  )
    return 0;
  const most = timeAt(c, c.len);
  return c.dur > most + 1e-3 ? r3(c.dur - most) : 0;
}

/** Whether clip `b` plays on in its file from where clip `a` ends, at the
    speed it ended at (a clip split in two: no cut to see or hear). */
export function playsOn(a, b) {
  if (!mapOf(a) && !mapOf(b))
    return (
      base(a) === base(b) &&
      Math.abs((a.in || 0) + a.dur * base(a) - (b.in || 0)) < 0.02
    );
  return (
    Math.abs(speedAt(a, a.dur) - speedAt(b, 0)) < 0.01 &&
    Math.abs(fileEnd(a) - (b.in || 0)) < 0.02
  );
}

/** What tells clip `c`'s speed curve from another's, for caches ('' at one
    speed). */
export const rampKey = (c) => (mapOf(c) ? JSON.stringify(c.keys.speed) : '');

/** Clip `c`'s stretch from `from` seconds into it, `dur` long, as a clip
    of its own (a J cut's sound before its picture, words put back): where
    it starts in its file, and its speed keyframes from there. */
export function partOf(c, from, dur) {
  const x = {
    ...c,
    at: r3(c.at + from),
    dur: r3(dur),
    in: r3(Math.max(0, fileAt(c, from))),
  };
  if (!x.in) delete x.in;
  if (mapOf(c) && from)
    x.keys = {
      ...c.keys,
      speed: c.keys.speed.map(([t, ...rest]) => [r3(t - from), ...rest]),
    };
  return x;
}

/** Sets AudioParam `param` (a sound's playbackRate) to follow clip `c`'s
    sound's speed from `from` to `to` seconds into it, `k` times as fast
    (the preview's shuttle), `clock(lt)` the audio context's time it's
    heard there, `rate` its sample rate. Its speed sampled every
    RATE_STEP, straight between. A playbackRate holds each 128-sample
    block's first value through the block, so the curve goes half a block
    early: the file it plays is then within half a millisecond of
    soundAt's, even ramping from 1× to 4× in 0.3 s (2 to 4 ms without). */
export const RATE_STEP = 1 / 60;
export function putRate(param, c, from, to, clock, k = 1, rate = 0) {
  if (!mapOf(c) || !(to > from)) {
    param.value = soundSpeedAt(c, from) * k;
    return;
  }
  const n = clamp(Math.ceil((to - from) / RATE_STEP), 1, 20000);
  const vals = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++)
    vals[i] = soundSpeedAt(c, from + ((to - from) * i) / n) * k;
  const a = clock(from),
    lead = rate > 0 ? 64 / rate : 0;
  try {
    param.setValueCurveAtTime(
      vals,
      Math.max(0, a - lead),
      Math.max(1e-4, clock(to) - a),
    );
  } catch {
    // (Something already set there: its first speed, steady.)
    param.value = vals[0];
  }
}

/* A ramp made in one go (the clip's right-click menu, edit_video's
   speed_ramp): its speed keyframes as shares of its length, eased smooth,
   from its own speed `s`: a ramp up to twice as fast and back, up, or
   down. */
export const RAMPS = [
  ['ramp', 'Speed ramp'],
  ['up', 'Ramp up'],
  ['down', 'Ramp down'],
];
const RAMP_SHAPES = {
  ramp: (s) => [
    [0, s],
    [0.5, keep(s * 2)],
    [1, s],
  ],
  up: (s) => [
    [0, s],
    [1, keep(s * 2)],
  ],
  down: (s) => [
    [0, keep(s * 2)],
    [1, s],
  ],
};
/** Ramp `kind`'s speed keyframes over `dur` seconds from speed `s`, and how
    much of the file they play a second (on average): null for no such
    ramp. */
export function rampKeys(kind, s, dur) {
  const shape = RAMP_SHAPES[kind];
  if (!shape) return null;
  const keys = shape(keep(s)).map(([p, v]) => [r3(p * dur), r3(v)]);
  const unit = { dur: 1, keys: { speed: shape(keep(s)) } };
  return { keys, rate: fileSpan(unit) };
}
