import { FADES, addLook, animLook, orderOf } from './anims.js';
import { easeFn } from './eases.js';

/* How an element moved in an HTML scene (sceneLayers.js), read back as
   Fil's own animations (anims.js) where they say it: an entrance before
   it settles and an exit after (Fade, Rise, Drop, Left, Right, Pop, Zoom,
   Blur, each with its strength, timing and the ease that follows it), a
   loop while it shows (Pulse, Float, Spin, from where in its round it
   starts). What none of them say stays
   as keyframes. Every reading is drawn again through anims.js and kept
   only when it lands on the samples it came from. */

// How far a value may stray and still be "the same", by property: frame
// pixels, size, degrees, opacity, blur.
export const TOL = {
  x: 0.6,
  y: 0.6,
  scale: 0.004,
  rot: 0.25,
  opacity: 0.012,
  blur: 0.4,
  w: 0.6,
  h: 0.6,
  rx: 0.25,
  ry: 0.25,
  reveal: 0.004,
};
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

// Eases to fit a run to: Fil's names, CSS's own, and the usual ease-out,
// ease-in and ease-in-out curves.
const EASES = [
  'linear',
  'in',
  'out',
  'smooth',
  'cubic-bezier(0.25, 0.1, 0.25, 1)',
  'cubic-bezier(0.42, 0, 1, 1)',
  'cubic-bezier(0, 0, 0.58, 1)',
  'cubic-bezier(0.42, 0, 0.58, 1)',
  'cubic-bezier(0.33, 1, 0.68, 1)',
  'cubic-bezier(0.25, 1, 0.5, 1)',
  'cubic-bezier(0.22, 1, 0.36, 1)',
  'cubic-bezier(0.16, 1, 0.3, 1)',
  'cubic-bezier(0.2, 0.7, 0.2, 1)',
  'cubic-bezier(0.32, 0, 0.67, 0)',
  'cubic-bezier(0.65, 0, 0.35, 1)',
  'cubic-bezier(0.83, 0, 0.17, 1)',
  'cubic-bezier(0.34, 1.56, 0.64, 1)',
];
const NAMED = ['out', 'in', 'smooth', 'linear'];
const errOf = (f, ts, qs, at, dur) => {
  let e = 0;
  for (let i = 0; i < ts.length; i++)
    e += (f(clamp((ts[i] - at) / dur, 0, 1)) - qs[i]) ** 2;
  return e;
};
/** The ease (EASES') whose curve best follows progress `qs` (0–1) at
    times `ts`, a run of `dur` seconds from `at`. */
export function fitEase(ts, qs, at, dur) {
  let best = 'linear',
    err = Infinity;
  for (const name of EASES) {
    const e = errOf(easeFn(name), ts, qs, at, dur);
    if (e < err - 1e-9) {
      err = e;
      best = name;
    }
  }
  return best;
}
/** A curve of its own (cubic-bezier) that follows progress `qs` (0–1) at
    times `ts`, a run of `dur` seconds from `at`, closer than `from` (an
    ease of EASES') does: nudged from `from`'s points, or from CSS's
    `ease`. */
export function fitCurve(ts, qs, at, dur, from = 'ease') {
  const m = /cubic-bezier\(([^)]*)\)/.exec(from);
  let p = m ? m[1].split(',').map(Number) : [0.25, 0.1, 0.25, 1];
  const name = (v) =>
    `cubic-bezier(${v.map((x) => Math.round(x * 10000) / 10000).join(', ')})`;
  const err = (v) => errOf(easeFn(name(v)), ts, qs, at, dur);
  let best = err(p);
  for (let step = 0.1; step > 0.0001; step /= 2)
    for (let round = 0, moved = true; moved && round < 8; round++) {
      moved = false;
      for (let i = 0; i < 4; i++)
        for (const dir of [1, -1]) {
          const v = p.slice();
          v[i] =
            i % 2
              ? clamp(v[i] + dir * step, -0.6, 1.6)
              : clamp(v[i] + dir * step, 0, 1);
          const e = err(v);
          if (e < best - 1e-12) {
            best = e;
            p = v;
            moved = true;
          }
        }
    }
  return name(p);
}
/** A run of progress `qs` at times `ts`, from its first value to 1: from
    frame `start` (its last at its first value; else the frame before it
    first moves) to frame `done` (its first at 1; else the first at
    0.999). Where it starts and how long it takes, each somewhere between
    its frame and the next, and its ease: { at, dur, ease }, or null. */
export function runOf(ts, qs, done = -1, start = -1) {
  const a =
    start >= 0 ? start : Math.max(0, qs.findIndex((q) => q > qs[0] + 1e-6) - 1);
  const b = done >= 0 ? done : qs.findIndex((q) => q >= 0.999);
  if (b <= a) return null;
  const tz = ts.slice(a, b + 1),
    qz = qs.slice(a, b + 1);
  // The eases that fit best as the frames have it, then each nudged within
  // a frame at either end.
  const at0 = ts[a],
    dur0 = Math.max(0.03, ts[b] - ts[a]);
  const ranked = EASES.map((name) => [
    name,
    errOf(easeFn(name), tz, qz, at0, dur0),
  ]).sort((x, y) => x[1] - y[1]);
  const lo0 = ts[a],
    hi0 = ts[Math.min(a + 1, b)],
    lo1 = ts[Math.max(b - 1, a)],
    hi1 = ts[b];
  let best = { at: at0, dur: dur0, ease: ranked[0][0], e: ranked[0][1] };
  const N = 6;
  for (const [name] of ranked.slice(0, 3)) {
    const f = easeFn(name);
    for (let i = 0; i <= N; i++)
      for (let k = 0; k <= N; k++) {
        const at = lo0 + ((hi0 - lo0) * i) / N,
          dur = lo1 + ((hi1 - lo1) * k) / N - at;
        if (dur < 0.03) continue;
        const e = errOf(f, tz, qz, at, dur);
        if (e < best.e - 1e-12) best = { at, dur, ease: name, e };
      }
  }
  return { at: best.at, dur: best.dur, ease: best.ease };
}

/** A run of progress `qs` at times `ts` from 0 to 1 that leaves 0 after
    frame `s` and is near 1 from frame `e` (an ease that slows to a stop
    may get there well before it's done), seen up to frame `last`: where it
    starts (within a frame), how long it takes and its ease, those that
    draw it closest: { at, dur, ease }, or null. */
export function fitRun(ts, qs, s, e, last) {
  if (!(e > s)) return null;
  const step = ts[Math.min(s + 1, ts.length - 1)] - ts[s] || 1 / 30;
  const lo = ts[Math.max(s + 1, e - 1)],
    hi = Math.max(lo + step, ts[s] + 2.2 * (ts[e] - ts[s]));
  const n =
    Math.min(
      last,
      ts.findLastIndex((t) => t <= hi + step),
    ) + 1;
  const tz = ts.slice(s, n),
    qz = qs.slice(s, n);
  // Each ease over its likely lengths, then the best three nudged finely.
  const coarse = [];
  for (const name of EASES) {
    const f = easeFn(name);
    let best = null;
    for (let i = 0; i < 3; i++)
      for (let k = 0; k <= 24; k++) {
        const at = ts[s] + (step * i) / 3,
          dur = lo + ((hi - lo) * k) / 24 - at;
        const err = errOf(f, tz, qz, at, dur);
        if (!best || err < best.err) best = { name, at, dur, err };
      }
    coarse.push(best);
  }
  coarse.sort((a, b) => a.err - b.err);
  let best = coarse[0];
  const span = (hi - lo) / 24;
  for (const c of coarse.slice(0, 3)) {
    const f = easeFn(c.name);
    for (let i = 0; i <= 6; i++)
      for (let k = -6; k <= 6; k++) {
        const at = ts[s] + (step * i) / 6,
          end = c.at + c.dur + (span * k) / 6;
        if (end - at < 0.03) continue;
        const err = errOf(f, tz, qz, at, end - at);
        if (err < best.err - 1e-12)
          best = { name: c.name, at, dur: end - at, err };
      }
  }
  // Then closer still, a step at a time, halving the step when none helps.
  const closer = (from) => {
    const f = easeFn(from.name);
    let b = from,
      da = step / 12,
      de = span / 12;
    for (let it = 0; it < 16; it++) {
      let moved = false;
      for (const [x, y] of [
        [da, 0],
        [-da, 0],
        [0, de],
        [0, -de],
      ]) {
        const at = b.at + x,
          dur = b.dur - x + y;
        if (dur < 0.03) continue;
        const err = errOf(f, tz, qz, at, dur);
        if (err < b.err - 1e-12) {
          b = { ...b, at, dur, err };
          moved = true;
        }
      }
      if (!moved) {
        da /= 2;
        de /= 2;
      }
    }
    return b;
  };
  best = closer(best);
  // None of them close (a rise that overshoots and settles back): a curve
  // of its own, if it's far closer and follows it well (off by a percent of
  // its way, at most, on the whole).
  if (Math.sqrt(best.err / tz.length) > 0.006) {
    const name = fitCurve(tz, qz, best.at, best.dur, best.name);
    const own = closer({
      name,
      at: best.at,
      dur: best.dur,
      err: errOf(easeFn(name), tz, qz, best.at, best.dur),
    });
    if (own.err < best.err * 0.5 && Math.sqrt(own.err / tz.length) <= 0.01)
      return { at: own.at, dur: own.dur, ease: own.name };
  }
  // One of Fil's own eases where it's as good as (a run off by under a
  // percent of its way): easier to change than a curve.
  if (!NAMED.includes(best.name))
    for (const name of NAMED) {
      const b = closer({
        name,
        at: best.at,
        dur: best.dur,
        err: errOf(easeFn(name), tz, qz, best.at, best.dur),
      });
      if (Math.sqrt(b.err / tz.length) <= 0.006) {
        best = b;
        break;
      }
    }
  return { at: best.at, dur: best.dur, ease: best.name };
}

// The value a property holds longest: a run of at least a tenth of its
// frames (and three) within `tol` of each other, { v (its middle value),
// a, b (its first and last frames) }, or null.
function heldOf(vs, tol) {
  let best = null;
  for (let i = 0; i < vs.length; ) {
    let j = i,
      lo = vs[i],
      hi = vs[i];
    while (
      j + 1 < vs.length &&
      Math.max(hi, vs[j + 1]) - Math.min(lo, vs[j + 1]) <= tol * 2
    ) {
      j++;
      lo = Math.min(lo, vs[j]);
      hi = Math.max(hi, vs[j]);
    }
    if (!best || j - i > best.b - best.a) best = { a: i, b: j };
    i = j + 1;
  }
  if (!best || best.b - best.a + 1 < Math.max(3, vs.length * 0.1)) return null;
  const run = vs.slice(best.a, best.b + 1).sort((x, y) => x - y);
  return { ...best, v: run[run.length >> 1] };
}

// What an entrance from `d` away (its first value less its held one `V`)
// or an exit (`out`) to it is, by property, and how strong: a move of 1
// being `u` frame pixels across (x) or down (y).
const STYLE = {
  opacity: (d, V) =>
    Math.abs(V + d) <= 0.02 && V > 0.05 ? { type: 'fade' } : null,
  y: (d, V, u, out) => ({
    type: d > 0 !== out ? 'rise' : 'drop',
    amt: Math.abs(d) / u.y,
  }),
  x: (d, V, u) => ({ type: d < 0 ? 'left' : 'right', amt: Math.abs(d) / u.x }),
  scale: (d, V) => {
    if (!(V > 0.01)) return null;
    const k = (V + d) / V;
    return k > 1
      ? { type: 'zoom', amt: (k - 1) / 0.25 }
      : { type: 'pop', amt: (1 - k) / 0.4 };
  },
  blur: (d) => (d > 0 ? { type: 'blur', amt: d / 36 } : null),
  // (How much is uncovered from the left: a Wipe.)
  reveal: (d, V) =>
    Math.abs(V + d) <= 0.01 && V > 0.99 ? { type: 'wipe' } : null,
};

// Property `p`'s entrance (its frames up to its held run `h`) or exit
// (`out`, after it) as an animation of its own (`prop`: what it moves;
// a move, size or blur not fading), or null.
function edge(p, ts, vs, h, out, u, len) {
  if (!STYLE[p]) return null;
  const V = h.v;
  let far = out ? vs.at(-1) : vs[0];
  // (A fade the clip ends during, still under way at its last frame: to
  // nothing, just after.)
  if (
    out &&
    p === 'opacity' &&
    vs.length > 1 &&
    vs.at(-1) < vs.at(-2) - 1e-4 &&
    vs.at(-1) < V
  )
    far = 0;
  const d = far - V;
  if (Math.abs(d) <= (TOL[p] ?? 0.5) * 2) return null;
  const style = STYLE[p](d, V, u, out);
  // (As strong as an animation can be, anims.js: past that, keyframes.)
  if (!style || style.amt > 10) return null;
  // The frames it leaves one value on and first nears the other.
  const eps = Math.max(Math.abs(d) * 0.003, (TOL[p] ?? 0.5) * 0.1);
  let s, e;
  if (out) {
    s = h.b;
    while (s > h.a && Math.abs(vs[s] - V) > eps) s--;
    e = vs.length - 1;
    while (e - 1 > s && Math.abs(vs[e - 1] - far) <= eps) e--;
  } else {
    s = 0;
    while (s + 1 <= h.b && Math.abs(vs[s + 1] - far) <= eps) s++;
    e = h.a;
    while (e < h.b && Math.abs(vs[e] - V) > eps) e++;
  }
  const qs = vs.map((v) => (out ? (v - V) / d : 1 - (v - V) / d));
  const run = fitRun(ts, qs, s, e, out ? vs.length - 1 : h.b);
  if (!run) return null;
  const a = {
    k: out ? 'out' : 'in',
    type: style.type,
    dur: r3(run.dur),
    ease: run.ease,
    prop: p,
  };
  if (style.amt != null) a.amt = r3(style.amt);
  if (FADES.includes(style.type)) a.fade = false;
  const at = out ? len - (run.at + run.dur) : run.at;
  if (at > 0.001) a.at = r3(at);
  return a;
}

// A loop over the whole of frames `vs`: Pulse (size), Float (up and down),
// Spin (turn), as anims.js draws them: { base, anim }, or null.
function loopOf(p, ts, vs, u) {
  const lo = Math.min(...vs),
    hi = Math.max(...vs);
  if (p === 'rot') {
    // Turning clockwise at a steady rate.
    const rate = (vs.at(-1) - vs[0]) / (ts.at(-1) - ts[0] || 1);
    if (!(rate > 1)) return null;
    return {
      base: vs[0] - rate * ts[0],
      anim: { k: 'loop', type: 'spin', dur: r3(360 / rate), prop: p },
    };
  }
  if (p !== 'scale' && p !== 'y') return null;
  // Its turns, where it stops going one way and goes the other (between
  // two frames when it's level there), its first or last frame one too if
  // it's at its highest or lowest then; its round twice the time from one
  // turn to the next.
  const tol = TOL[p] ?? 0.5;
  const turns = [];
  let dir = 0,
    moved = 0;
  for (let i = 1; i < vs.length; i++) {
    const d = Math.sign(vs[i] - vs[i - 1]);
    if (!d) continue;
    if (dir && d !== dir) {
      const turn = {
        t: (ts[moved] + ts[i - 1]) / 2,
        v: vs[i - 1],
        high: dir > 0,
      };
      // (A wobble smaller than it can tell isn't a turn.)
      if (turns.length && Math.abs(turn.v - turns.at(-1).v) <= tol * 2)
        turns.pop();
      else turns.push(turn);
    }
    dir = d;
    moved = i;
  }
  const at = (i) =>
    Math.abs(vs[i] - lo) <= tol
      ? { t: ts[i], high: false }
      : Math.abs(vs[i] - hi) <= tol
        ? { t: ts[i], high: true }
        : null;
  const first = at(0),
    last = at(vs.length - 1);
  if (
    turns.length < 2 &&
    first &&
    (!turns.length || turns[0].high !== first.high)
  )
    turns.unshift(first);
  if (
    turns.length < 2 &&
    last &&
    (!turns.length || turns.at(-1).high !== last.high)
  )
    turns.push(last);
  if (turns.length < 2) return null;
  const round = (2 * (turns.at(-1).t - turns[0].t)) / (turns.length - 1);
  if (!(round > 0.2)) return null;
  const mid = (lo + hi) / 2;
  const frac = (v) => ((v % 1) + 1) % 1;
  // (Still for a while first: a loop that waits, its delay.)
  let still = 0;
  while (still + 1 < vs.length && Math.abs(vs[still + 1] - vs[0]) < 1e-6)
    still++;
  const delay = still >= 2 ? ts[still] - ts[0] : 0;
  const wait = delay > 0.001 ? { at: r3(delay) } : {};
  // Where in a round it starts (anims.js `ph`): Pulse is smallest as a
  // round starts, Float highest a quarter round in.
  if (p === 'scale') {
    const low = turns.find((x) => !x.high);
    if (!low || !(lo > 0.01)) return null;
    const ph = frac(-(low.t - ts[0] - delay) / round);
    return {
      base: lo,
      anim: {
        k: 'loop',
        type: 'pulse',
        dur: r3(round),
        amt: r3((hi / lo - 1) / 0.08),
        ...wait,
        ...(ph > 0.001 && ph < 0.999 ? { ph: r3(ph) } : {}),
        prop: p,
      },
    };
  }
  // (Highest on the frame: least far down.)
  const top = turns.find((x) => !x.high);
  if (!top) return null;
  const ph = frac(0.25 - (top.t - ts[0] - delay) / round);
  return {
    base: mid,
    anim: {
      k: 'loop',
      type: 'float',
      dur: r3(round),
      amt: r3((hi - lo) / 2 / (0.35 * u.y)),
      ...wait,
      ...(ph > 0.001 && ph < 0.999 ? { ph: r3(ph) } : {}),
      prop: p,
    },
  };
}

/** Base values `base` with animations `anims` (anims.js', on a clip `len`
    long) drawn at times `ts`, for part `j` of `n` (words played one by
    one, as frame.js unitLooks plays them), a move of 1 being `u` frame
    pixels ({ x, y }): each property's values. */
export function drawn(base, anims, ts, len, u, j = 0, n = 1) {
  const out = {
    opacity: [],
    x: [],
    y: [],
    scale: [],
    rot: [],
    blur: [],
    reveal: [],
  };
  for (const t of ts) {
    const P = {
      op: 1,
      x: 0,
      y: 0,
      s: 1,
      rot: 0,
      blur: 0,
      reveal: 1,
      chars: 1,
      count: 1,
      draw: 1,
    };
    for (const a of anims)
      addLook(P, animLook(a, t, len, orderOf(j, n, a.order, n), n), u.x, u.y);
    out.opacity.push((base.opacity ?? 1) * P.op);
    out.x.push((base.x ?? 0) + P.x);
    out.y.push((base.y ?? 0) + P.y);
    out.scale.push((base.scale ?? 1) * P.s);
    out.rot.push((base.rot ?? 0) + P.rot);
    out.blur.push((base.blur ?? 0) + P.blur);
    out.reveal.push(Math.min(base.reveal ?? 1, P.reveal));
  }
  return out;
}
/** How far values `got` stray from samples `vs` at worst. */
export const missOf = (got, vs) =>
  vs.reduce((m, v, i) => Math.max(m, Math.abs(got[i] - v)), 0);
/** How far property `p` drawn by animations may stray from its samples
    `vs`: a little more than keyframes may, and a share of how far it
    goes. */
export const slack = (p, vs) =>
  Math.max((TOL[p] ?? 0.5) * 2, (Math.max(...vs) - Math.min(...vs)) * 0.04);

/** Samples `series` ({ prop: [values] } at times `ts`, seconds into a clip
    `len` long) read as Fil's animations, a move of 1 being `units` frame
    pixels ({ x, y }): { base: { prop: value }, anims (anims.js', each
    with `prop`, the property it was read from), left: { prop: [values] }
    (what none of them say, for keyframes) }. Properties `plain` are only
    ever keyframes (a place that moves as a tilt turns). */
export function motionOf(ts, series, { units, len, plain = [] }) {
  const base = {},
    left = {},
    read = {};
  let anims = [];
  for (const [p, vs] of Object.entries(series)) {
    const tol = TOL[p] ?? 0.5;
    const lo = Math.min(...vs),
      hi = Math.max(...vs);
    if (hi - lo <= tol) {
      base[p] = r3((lo + hi) / 2);
      continue;
    }
    // As it comes in and goes out about a value it holds, else as a loop:
    // kept only if, drawn again, it lands on its samples.
    const ways = [
      () => {
        const h = heldOf(vs, tol);
        if (!h) return null;
        const ins = h.a > 0 ? edge(p, ts, vs, h, false, units, len) : null;
        const outs =
          h.b < vs.length - 1 ? edge(p, ts, vs, h, true, units, len) : null;
        return (h.a === 0 || ins) && (h.b === vs.length - 1 || outs)
          ? { base: h.v, anims: [ins, outs].filter(Boolean) }
          : null;
      },
      () => {
        const loop = loopOf(p, ts, vs, units);
        return loop && { base: loop.base, anims: [loop.anim] };
      },
      () => {
        // Comes in, then goes round: its entrance up to where it stays in
        // the loop's reach, the loop from there.
        const tail = vs.slice(Math.floor(vs.length * 0.4));
        const lt = Math.min(...tail) - tol,
          ht = Math.max(...tail) + tol;
        let i = vs.length - 1;
        while (i > 0 && vs[i - 1] >= lt && vs[i - 1] <= ht) i--;
        if (i < 3 || i > vs.length * 0.7) return null;
        const loop = loopOf(
          p,
          ts.slice(i).map((t) => t - ts[i]),
          vs.slice(i),
          units,
        );
        const ins =
          loop && edge(p, ts, vs, { a: i, b: i, v: vs[i] }, false, units, len);
        return (
          ins && {
            base: loop.base,
            anims: [
              ins,
              { ...loop.anim, at: r3((loop.anim.at || 0) + ts[i] - ts[0]) },
            ],
          }
        );
      },
    ];
    let got = null;
    for (const way of plain.includes(p) ? [] : ways) {
      const g = way();
      // (One no animation draws, a box's size, as it holds.)
      if (
        g &&
        missOf(
          drawn({ [p]: g.base }, g.anims, ts, len, units)[p] ||
            vs.map(() => g.base),
          vs,
        ) <= slack(p, vs)
      ) {
        got = g;
        break;
      }
    }
    if (got) {
      base[p] = r3(got.base);
      anims.push(...got.anims);
      read[p] = vs;
    } else left[p] = vs;
  }
  // An entrance's or exit's Fade carried by the move it comes with (a Rise
  // that fades in), when drawn so it still lands.
  for (const k of ['in', 'out']) {
    const fade = anims.find((a) => a.k === k && a.type === 'fade');
    const near = (a) =>
      Math.abs((a.at || 0) - (fade.at || 0)) <= 0.05 &&
      Math.abs(a.dur - fade.dur) <= 0.05;
    const host =
      fade &&
      anims.find(
        (a) =>
          a.k === k &&
          ['rise', 'drop', 'left', 'right', 'zoom', 'blur'].includes(a.type) &&
          near(a),
      );
    if (!host) continue;
    const { fade: _, ...carried } = host;
    const joined = anims
      .filter((a) => a !== fade)
      .map((a) => (a === host ? carried : a));
    if (
      missOf(drawn(base, joined, ts, len, units).opacity, read.opacity) <=
      slack('opacity', read.opacity)
    )
      anims = joined;
  }
  return { base, anims, left };
}
