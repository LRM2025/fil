import * as E from './edit.js';
import { MASKS } from './anims.js';
import { easeFn, hexOf, mixColor, rgbaOf, toLab } from './eases.js';
import { valueAt } from './keys.js';
import { customize } from './scene.js';
import { sceneRuntime, withSceneRuntime } from './sceneRuntime.js';
import { sceneSampler } from './sceneSampler.js';
import {
  TOL,
  drawn,
  fitCurve,
  fitEase,
  missOf,
  motionOf,
  runOf,
  slack,
} from './sceneMotion.js';
import { tie } from './sceneFold.js';

export { fitEase };

/* An HTML scene opened as layers: its words, library pictures, boxes and
   SVG lines become the editor's own clips (words, pictures, shapes), each
   moving as it did in the page, its motion read at every frame on the
   scene's clock (sceneSampler.js) and read as the editor's own
   animations where they say it (sceneMotion.js), as keyframes where they
   don't; words that play one after another one clip played by word.
   What can't be split (a canvas, a video, 3D, a blend, a mask, a picture
   from elsewhere) stays in the scene clip, which no longer draws what was
   split (its `h`, scene.js), and the scene and its layers are grouped, so
   they move together. */

// At most this many layers from one scene; the rest stays in it.
export const LAYERS_MAX = 60;
// Words kept within this margin of the frame (frame.js MARGIN).
const MARGIN = 0.07;
const r3 = (n) => Math.round(n * 1000) / 1000;
const r1 = (n) => Math.round(n * 10) / 10;

/** Keyframes for samples `vs` at times `ts`: as few as keep every sample
    within `tol` of what they draw, each with the ease (sceneMotion.js
    fitEase's) that carries it to the next, as [[t, v, ease]]; a number
    when it doesn't change. It's cut where it turns back or holds still,
    and a stretch no one ease follows where it's furthest out. */
export function keysOf(ts, vs, tol) {
  const lo = Math.min(...vs),
    hi = Math.max(...vs);
  if (hi - lo <= tol) return r3((lo + hi) / 2);
  const n = vs.length;
  // Where it turns back (once it's gone `tol` the other way) and where it
  // starts and stops holding still.
  const cuts = new Set([0, n - 1]);
  let dir = 0,
    ext = 0;
  for (let i = 1; i < n; i++) {
    if (!dir) {
      if (Math.abs(vs[i] - vs[0]) > tol) {
        dir = Math.sign(vs[i] - vs[0]);
        ext = i;
      }
    } else if ((vs[i] - vs[ext]) * dir >= 0) ext = i;
    else if ((vs[ext] - vs[i]) * dir > tol) {
      cuts.add(ext);
      dir = -dir;
      ext = i;
    }
  }
  const still = (i) => Math.abs(vs[i + 1] - vs[i]) <= 1e-6;
  for (let i = 0; i < n - 1; ) {
    if (!still(i)) {
      i++;
      continue;
    }
    let j = i;
    while (j < n - 1 && still(j)) j++;
    if (j - i >= 2) cuts.add(i).add(j);
    i = j;
  }
  // From frame a to b along the ease that follows it best: that ease, and
  // the frame furthest from it (-1 when none is past `tol`).
  const along = (a, b) => {
    const dv = vs[b] - vs[a],
      dt = ts[b] - ts[a] || 1;
    const flat = b - a < 2 || Math.abs(dv) <= tol * 0.02;
    const tz = ts.slice(a, b + 1),
      qs = vs.slice(a, b + 1).map((v) => (v - vs[a]) / (dv || 1));
    const farOf = (ease) => {
      const f = easeFn(ease);
      let far = -1,
        most = tol;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs(vs[a] + dv * f((ts[i] - ts[a]) / dt) - vs[i]);
        if (d > most) {
          most = d;
          far = i;
        }
      }
      return far;
    };
    const ease = flat ? 'linear' : fitEase(tz, qs, ts[a], dt);
    const far = farOf(ease);
    // (None of them: a curve of its own, as a page's cubic-bezier is.)
    if (far >= 0 && !flat && b - a >= 4) {
      const own = fitCurve(tz, qs, ts[a], dt, ease);
      if (farOf(own) < 0) return { ease: own, far: -1 };
    }
    return { ease, far };
  };
  // Each stretch split where it strays furthest until one ease carries it,
  // then those beside each other joined again where one ease carries both
  // (a long slow end isn't a hold).
  const keys = [];
  const stretch = (a, b) => {
    const { ease, far } = along(a, b);
    if (far < 0) keys.push([a, ease]);
    else {
      stretch(a, far);
      stretch(far, b);
    }
  };
  const at = [...cuts].sort((a, b) => a - b);
  for (let k = 0; k < at.length - 1; k++) stretch(at[k], at[k + 1]);
  keys.push([n - 1, 'linear']);
  for (let k = 1; k < keys.length - 1; ) {
    const both = along(keys[k - 1][0], keys[k + 1][0]);
    if (both.far < 0) {
      keys[k - 1][1] = both.ease;
      keys.splice(k, 1);
    } else k++;
  }
  return keys.map(([i, ease]) => [r3(ts[i]), r3(vs[i]), ease]);
}

/** Keyframes for colours `cs` (#rrggbb(aa), one a frame at times `ts`):
    as few as draw every one within `tol` (of 255, a channel or its alpha)
    as Fil mixes them (eases.js mixColor, through OKLab), each with the
    ease that carries it to the next, as [[t, colour, ease]]; the colour
    when it doesn't change. Cut, as keysOf cuts, where it holds still, and
    a stretch no one ease follows where it's furthest out. */
export function colourKeysOf(ts, cs, tol = 2) {
  const n = cs.length;
  const vs = cs.map((c) => rgbaOf(c) || [0, 0, 0, 1]);
  const gap = (a, b) => Math.max(...a.map((x, k) => Math.abs(x - b[k]))) * 255;
  if (vs.every((v) => gap(v, vs[0]) <= tol)) return most(cs);
  // (In OKLab with its alpha, an end that's see-through taking the other's
  // colour, as mixColor has it.)
  const lab = (v, o) => [...toLab(v[3] < 0.002 && o ? o : v), v[3]];
  const cuts = new Set([0, n - 1]),
    holds = new Set();
  const still = (i) => gap(vs[i], vs[i + 1]) === 0;
  for (let i = 0; i < n - 1; ) {
    if (!still(i)) {
      i++;
      continue;
    }
    let j = i;
    while (j < n - 1 && still(j)) j++;
    if (j - i >= 2)
      for (const x of [i, j]) {
        cuts.add(x);
        holds.add(x);
      }
    i = j;
  }
  // From frame a to b along the ease that follows it best: that ease, and
  // the frame furthest from it (-1 when none is past `tol`).
  const along = (a, b) => {
    const dt = ts[b] - ts[a] || 1;
    const A = lab(vs[a], vs[b]),
      B = lab(vs[b], vs[a]);
    const d = B.map((x, k) => x - A[k]),
      dd = d.reduce((s, x) => s + x * x, 0);
    const flat = b - a < 2 || dd < 1e-10;
    const tz = ts.slice(a, b + 1),
      qs = vs
        .slice(a, b + 1)
        .map((v) =>
          flat ? 0 : lab(v).reduce((s, x, k) => s + (x - A[k]) * d[k], 0) / dd,
        );
    const farOf = (ease) => {
      const f = easeFn(ease);
      let far = -1,
        worst = tol;
      for (let i = a + 1; i < b; i++) {
        const g = gap(
          rgbaOf(mixColor(cs[a], cs[b], f((ts[i] - ts[a]) / dt))),
          vs[i],
        );
        if (g > worst) {
          worst = g;
          far = i;
        }
      }
      return far;
    };
    const ease = flat ? 'linear' : fitEase(tz, qs, ts[a], dt);
    const far = farOf(ease);
    if (far >= 0 && !flat && b - a >= 4) {
      const own = fitCurve(tz, qs, ts[a], dt, ease);
      if (farOf(own) < 0) return { ease: own, far: -1 };
    }
    return { ease, far };
  };
  const keys = [];
  const stretch = (a, b) => {
    const { ease, far } = along(a, b);
    if (far < 0) keys.push([a, ease]);
    else {
      stretch(a, far);
      stretch(far, b);
    }
  };
  const at = [...cuts].sort((a, b) => a - b);
  for (let k = 0; k < at.length - 1; k++) stretch(at[k], at[k + 1]);
  keys.push([n - 1, 'linear']);
  // (Not over a hold: a colour that's there is there, however it eases.)
  for (let k = 1; k < keys.length - 1; ) {
    if (holds.has(keys[k][0])) {
      k++;
      continue;
    }
    const both = along(keys[k - 1][0], keys[k + 1][0]);
    if (both.far < 0) {
      keys[k - 1][1] = both.ease;
      keys.splice(k, 1);
    } else k++;
  }
  // (Held at either end without keys of its own: a clip keeps its first
  // and last.)
  while (keys.length > 2 && gap(vs[keys[0][0]], vs[keys[1][0]]) === 0)
    keys.shift();
  while (keys.length > 2 && gap(vs[keys.at(-1)[0]], vs[keys.at(-2)[0]]) === 0)
    keys.pop();
  return keys.map(([i, ease]) => [r3(ts[i]), cs[i], ease]);
}
// Turns that don't jump at ±180°.
const unwrap = (list) => {
  const out = list.slice();
  for (let i = 1; i < out.length; i++) {
    while (out[i] - out[i - 1] > 180) out[i] -= 360;
    while (out[i] - out[i - 1] < -180) out[i] += 360;
  }
  return out;
};

const numberIn = (t) =>
  parseFloat((/\d[\d,]*(\.\d+)?/.exec(t)?.[0] || '0').replace(/,/g, ''));

/** How the words in `texts` (one a frame) change: 'same', 'type' (typed
    out: each a start of the last), 'count' (only their numbers change),
    or null. */
export function textChange(texts) {
  const last = texts.at(-1);
  if (texts.every((t) => t === last)) return 'same';
  if (
    texts.every(
      (t, i) =>
        last.startsWith(t) && (i === 0 || t.length >= texts[i - 1].length),
    )
  )
    return 'type';
  // (A + or a % may come at the end, once it's done.)
  const shape = (t) => t.replace(/\d[\d,.]*/g, '#');
  if (/\d/.test(last) && texts.every((t) => shape(last).startsWith(shape(t))))
    return 'count';
  return null;
}

/** Scene samples `frames` ([{ t, looks }], t seconds into the scene) as
    layers for a clip starting `from` seconds into the scene and playing
    `speed` times as fast, on frame `F`: { layers: [{ order, kind, from,
    dur, clip }], hide: ['v:0.1', …], kept } (from and dur: seconds of the
    clip; clip: its fields; bb: where it goes on the frame, at most; hide:
    what the scene no longer draws; kept: how many elements stay in it).
    `whys`, a Map, is told why each that could be a layer stays. */
export function layersFrom(
  frames,
  { F, from = 0, speed = 1, whys, camera = false } = {},
) {
  if (!frames?.length) return { layers: [], hide: [], kept: 0 };
  const lt = (t) => (t - from) / (speed || 1);
  // A whole clip's move of 1 (frame.js).
  const WHOLE = { x: 0.06 * F.w, y: 0.05 * F.h };
  const step = frames.length > 1 ? lt(frames[1].t) - lt(frames[0].t) : 1 / 30;
  const end = lt(frames.at(-1).t) + step;
  // The scene's camera, taken off what's in it to be the group's own move.
  const cam = camera ? cameraOf(frames, F) : null;
  if (cam) frames = cam.frames;
  // Each element's looks by its path, in the order they're drawn.
  const byPath = new Map();
  const keep = new Set();
  // What stays in the scene at each frame, where it's seen and when it's
  // drawn (its order).
  const stayAt = frames.map(() => []);
  const seen = (l) => l.bb && !(l.op <= 0.002);
  frames.forEach((f, i) => {
    for (const l of f.looks) {
      if (!l.path && l.path !== '') continue;
      if (l.keep) {
        keep.add(l.path);
        if (seen(l)) stayAt[i].push(l);
        continue;
      }
      let e = byPath.get(l.path);
      if (!e)
        byPath.set(l.path, (e = { path: l.path, order: l.order, at: [] }));
      e.order = Math.min(e.order, l.order);
      e.at.push([i, l]);
    }
  });
  const layers = [],
    hide = [];
  // Layers are drawn over the scene, so one drawn before something that
  // stays in it, and seen under it at the same moment, stays too.
  const over = (a, b) =>
    a[0] < b[2] - 0.5 &&
    b[0] < a[2] - 0.5 &&
    a[1] < b[3] - 0.5 &&
    b[1] < a[3] - 0.5;
  const bbOf = (e) =>
    e.at.reduce(
      (u, [, l]) =>
        l.bb
          ? u
            ? [
                Math.min(u[0], l.bb[0]),
                Math.min(u[1], l.bb[1]),
                Math.max(u[2], l.bb[2]),
                Math.max(u[3], l.bb[3]),
              ]
            : l.bb.slice()
          : u,
      null,
    );
  const els = [...byPath.values()]
    .filter((e) => !keep.has(e.path))
    .sort((a, b) => a.order - b.order);
  // The same words twice, one over the other, with nothing between them
  // (a label in one colour, a copy of it in another fading in over it):
  // one layer of the two, its colour and opacity what they make together
  // at each frame, the copy hidden from the scene with it (`twins`).
  const twins = new Map();
  const bare = (l) =>
    l.text &&
    !l.box &&
    !l.win &&
    !l.inset &&
    !l.fx &&
    !l.rx &&
    !l.ry &&
    !l.text.at &&
    !l.text.shadow &&
    !l.text.kids;
  const SAME = [
    'raw',
    'font',
    'size',
    'weight',
    'italic',
    'upper',
    'ls',
    'lh',
    'align',
    'w',
    'dx',
    'dy',
  ];
  const twin = (a, b) =>
    SAME.every((k) =>
      typeof a.text[k] === 'number'
        ? Math.abs(a.text[k] - b.text[k]) < 0.5
        : a.text[k] === b.text[k],
    ) &&
    Math.abs(a.x - b.x) < 0.5 &&
    Math.abs(a.y - b.y) < 0.5 &&
    Math.abs((a.s ?? 1) - (b.s ?? 1)) < 0.002 &&
    Math.abs((a.rot || 0) - (b.rot || 0)) < 0.1 &&
    Math.abs((a.blur || 0) - (b.blur || 0)) < 0.2;
  for (let x = 0; x < els.length; x++) {
    const e = els[x];
    if (!e.at.every(([, l]) => bare(l))) continue;
    for (let y = x + 1; y < els.length; y++) {
      const f = els[y];
      if (
        f.at.length !== e.at.length ||
        !f.at.every(
          ([i, l], j) => i === e.at[j][0] && bare(l) && twin(e.at[j][1], l),
        )
      )
        continue;
      if (
        e.at.some(
          ([i, l]) =>
            l.bb &&
            frames[i].looks.some(
              (k) =>
                k.order > e.order &&
                k.order < f.order &&
                seen(k) &&
                over(k.bb, l.bb),
            ),
        )
      )
        continue;
      e.at = e.at.map(([i, a], j) => {
        const b = f.at[j][1];
        const ca = rgbaOf(a.text.color) || [1, 1, 1, 1],
          cb = rgbaOf(b.text.color) || [1, 1, 1, 1];
        const oa = a.op * ca[3],
          ob = b.op * cb[3];
        const o = oa + ob - oa * ob;
        const c =
          o > 1e-4
            ? [0, 1, 2].map((k) => (cb[k] * ob + ca[k] * oa * (1 - ob)) / o)
            : ca;
        return [
          i,
          {
            ...a,
            op: o,
            bb: a.bb || b.bb,
            text: { ...a.text, color: hexOf([c[0], c[1], c[2]]) },
          },
        ];
      });
      twins.set(e, f);
      els.splice(y, 1);
      break;
    }
  }
  // Element `e` as layers: { layers, hide } (what the scene no longer draws
  // of it), null where it stays in the scene (`why`), undefined where it's
  // never seen; read as it is on the frame, or about where the window it's
  // seen through takes it (`carrying`, carry below).
  let why = null;
  const make = (e, carrying) => {
    const no = (w) => {
      why = w;
      whys?.set(e.path, w);
      return null;
    };
    const seen = e.at.filter(([, l]) => l.op > 0.002);
    if (!seen.length) return undefined;
    // From the frame before it shows to the one after it's gone, so a fade
    // starts and ends at nothing.
    const present = new Set(e.at.map(([i]) => i));
    const i0 = present.has(seen[0][0] - 1) ? seen[0][0] - 1 : seen[0][0],
      i1 = present.has(seen.at(-1)[0] + 1)
        ? seen.at(-1)[0] + 1
        : seen.at(-1)[0];
    const span = e.at.filter(([i]) => i >= i0 && i <= i1);
    // Every frame in its span has it (an element that comes and goes stays).
    if (span.length !== i1 - i0 + 1) return no('comes and goes');
    const t0 = lt(frames[i0].t);
    const ts = span.map(([i]) => lt(frames[i].t) - t0);
    const dur = Math.min(end, lt(frames[i1].t) + step) - t0;
    // Its motion over frames `sp` (all of its span, or a part of it `len`
    // long): its animations (sceneMotion.js), and keyframes for the rest,
    // their times from that part's start.
    const motion = (fields, pick, sp = span, len = dur) => {
      const tz = sp.map(([i]) => lt(frames[i].t) - lt(frames[sp[0][0]].t));
      const series = {};
      for (const [k, prop] of fields) {
        const vs = sp.map(([, l]) => pick(l, k));
        series[prop] = k === 'rot' ? unwrap(vs) : vs;
      }
      // (Turning in 3D, where it is and how big moves with the turn: no
      // Rise or Zoom of its own.)
      const turning =
        cam &&
        ['rx', 'ry'].some(
          (k) =>
            series[k] && Math.max(...series[k]) - Math.min(...series[k]) > 0.25,
        );
      const plain = turning ? ['x', 'y', 'scale'] : [];
      if (!carry) return fieldsOf(tz, series, len, WHOLE, plain);
      // Carried by its window (below): its own moves read about where the
      // window takes it (as far as they'd be at the window's size where it
      // settles: one waiting behind its edge waits still), and that as
      // keyframes under them.
      const held = {};
      for (const [k, prop] of fields)
        if (prop === 'x' || prop === 'y' || prop === 'scale')
          held[prop] = sp.map(([i]) => pick(carry.at(i), k));
      const ks = sp.map(([i]) => carry.at(i).k);
      const own = { ...series };
      for (const [p, hs] of Object.entries(held))
        own[p] = series[p].map((v, j) =>
          p === 'scale' ? v / (hs[j] || 1) : (v - hs[j]) / ks[j],
        );
      const got = fieldsOf(tz, own, len, WHOLE, plain);
      const out = { ...got },
        keys = { ...got.keys };
      for (const [p, hs] of Object.entries(held)) {
        // (One its moves don't say is keyframes of where it is all along.)
        const k = keysOf(
          tz,
          got.keys?.[p]
            ? series[p]
            : hs.map((h, j) =>
                p === 'scale' ? h * (got[p] ?? 1) : h + (got[p] ?? 0) * ks[j],
              ),
          TOL[p] ?? 0.5,
        );
        delete out[p];
        delete keys[p];
        if (Array.isArray(k)) keys[p] = k;
        else out[p] = k;
      }
      delete out.keys;
      return Object.keys(keys).length ? { ...out, keys } : out;
    };
    const first = span[0][1];
    // (Sized more one way than the other, a word squashed as it lands or a
    // bar grown with scaleX, sceneSampler.js `str`: only while a layer,
    // sized alike both ways, puts its edges within 1.5 px of where they
    // are.)
    if (
      span.some(
        ([, l]) =>
          l.str &&
          l.bb &&
          l.op > 0.002 &&
          (Math.abs(l.str - 1) *
            Math.max(l.bb[2] - l.bb[0], l.bb[3] - l.bb[1])) /
            2 >
            1.5,
      )
    )
      return no('stretched');
    // (Its look as it is all along, but for the colours keyframes change,
    // colourOf: its words', a plain box's fill and line, a shape's or a
    // line's. One whose other looks change stays in the scene.)
    const paintOf = (l) =>
      JSON.stringify([
        l.box && {
          ...l.box,
          w: 0,
          h: 0,
          ...(l.box.shades ? {} : { fill: 0, stroke: 0, sw: 0 }),
        },
        l.text && [
          l.text.shadow,
          l.text.font,
          l.text.weight,
          l.text.italic,
          l.text.upper,
          l.text.align,
        ],
        l.fx,
      ]);
    const paint = paintOf(first);
    if (
      span.some(([, l]) => paintOf(l) !== paint) ||
      new Set(span.map(([, l]) => l.box?.stroke && l.box.sw).filter(Boolean))
        .size > 1
    )
      return no('its look changes');
    // A colour of what it draws over frames `sp`, as a clip's field and its
    // keyframes (colourKeysOf) where it changes: see-through where it has
    // none, the colour it has next; {} when it never has one.
    const colourOf = (prop, get, sp = span) => {
      const cs = sp.map(([, l]) => get(l));
      if (!cs.some(Boolean)) return {};
      const near = (j) =>
        cs.slice(j).find(Boolean) || cs.slice(0, j).reverse().find(Boolean);
      const tz = sp.map(([i]) => lt(frames[i].t) - lt(frames[sp[0][0]].t));
      const k = colourKeysOf(
        tz,
        cs.map((c, j) => c || near(j).slice(0, 7) + '00'),
      );
      return Array.isArray(k)
        ? { [prop]: k[0][1], keys: { [prop]: k } }
        : { [prop]: k };
    };
    // Where it settles: of the frames it's seen whole, the first it moves
    // least from.
    const home = (() => {
      let best = null,
        least = Infinity;
      span.forEach(([, l], j) => {
        if (l.win || !(l.op > 0.002)) return;
        const n = (span[j + 1] || span[j - 1])?.[1];
        const d = n ? Math.hypot(n.x - l.x, n.y - l.y) : 0;
        if (d < least - 0.05) {
          least = d;
          best = l;
        }
      });
      return best;
    })();
    // Seen through a window that moves and sizes with it (its card zooming
    // slowly as its words rise from behind their line): where the window
    // takes it from where it settles at each frame, `carry.at(i)`, so its
    // own moves are read about that (motion) and from behind the window's
    // edge as it is there (below). Not a line's, a tilted one's, or one
    // that holds still as its window changes over it (a Wipe, below).
    const carry = (() => {
      if (
        !carrying ||
        !home ||
        first.kind === 'line' ||
        span.some(([, l]) => !l.via || l.rx || l.ry || l.text?.at)
      )
        return null;
      if (
        !span.some(([, l]) => l.win) ||
        span.every(([, l]) =>
          l.via.every((v, k) => Math.abs(v - first.via[k]) <= 0.75),
        )
      )
        return null;
      if (
        !span.some(
          ([, l]) =>
            Math.abs(l.x - first.x) > 0.75 || Math.abs(l.y - first.y) > 0.75,
        )
      )
        return null;
      const H = home;
      const V = H.via;
      const mid = (v) => [(v[0] + v[2]) / 2, (v[1] + v[3]) / 2];
      const c0 = mid(V);
      // (Sized alike both ways; where it isn't, as it last was, if it
      // doesn't cut it there: a window wiped away beside it.)
      const by = new Map();
      let was = null;
      for (const [i, l] of span) {
        const k = (l.via[2] - l.via[0]) / (V[2] - V[0] || 1);
        const ok =
          Math.abs((l.via[3] - l.via[1]) / (V[3] - V[1] || 1) - k) *
            Math.max(V[2] - V[0], V[3] - V[1]) <=
          0.75;
        if (!ok && l.win) return null;
        by.set(i, ok ? (was = { k, c: mid(l.via) }) : was);
      }
      const next = [...by.values()].find(Boolean);
      for (const [i, v] of by) if (!v) by.set(i, next);
      return {
        W: V,
        at: (i) => {
          const { k, c } = by.get(i);
          return {
            ...H,
            x: c[0] + (H.x - c0[0]) * k,
            y: c[1] + (H.y - c0[1]) * k,
            s: (H.s || 1) * k,
            k,
          };
        },
      };
    })();
    if (carrying && !carry) return null;
    // Turned in 3D (sceneSampler.js tiltOf): tilted, from one camera all
    // along (its distance and eye; one that moves stays in the scene).
    const turned = span.filter(([, l]) => l.rx || l.ry);
    const cam = turned.length
      ? { persp: r1(turned[0][1].persp), eye: turned[0][1].eye.map(r1) }
      : null;
    if (
      cam &&
      turned.some(
        ([, l]) =>
          Math.abs(l.persp - cam.persp) > 1 ||
          Math.hypot(l.eye[0] - cam.eye[0], l.eye[1] - cam.eye[1]) > 1,
      )
    )
      return no('its 3D camera moves');
    const TILTS = cam
      ? [
          ['rx', 'rx'],
          ['ry', 'ry'],
        ]
      : [];
    const parts = [];
    // Its box: a shape (its colour, its gradients over it, its line).
    if (first.box && span.every(([, l]) => l.box)) {
      const b = first.box;
      // (Its line, wherever it has one.)
      const lined = span.find(([, l]) => l.box.stroke)?.[1].box;
      const sw = lined ? lined.sw : 0;
      // Its place, size and turn as its element's, its box `inset` in by
      // half of it all round (a line's drawn astride its edge).
      const moves = (inset) =>
        motion(
          [
            ['x', 'x'],
            ['y', 'y'],
            ['scale', 'scale'],
            ['rot', 'rot'],
            ['opacity', 'opacity'],
            ['blur', 'blur'],
            ['w', 'w'],
            ['h', 'h'],
            ...TILTS,
          ],
          (l, k) =>
            k === 'x'
              ? l.x - F.w / 2
              : k === 'y'
                ? l.y - F.h / 2
                : k === 'scale'
                  ? l.s
                  : k === 'opacity'
                    ? l.op
                    : k === 'w'
                      ? Math.max(4, l.box.w - inset)
                      : k === 'h'
                        ? Math.max(4, l.box.h - inset)
                        : (l[k] ?? 0),
        );
      const corners = (inset) =>
        b.rad - inset / 2 > 0.5 ? { rad: r1(b.rad - inset / 2) } : {};
      // (A shadow's blur in CSS is twice the spread a drop shadow takes.)
      let shadow = b.shadow
        ? {
            fx: [
              {
                t: 'drop_shadow',
                x: b.shadow.x,
                y: b.shadow.y,
                b: r1(b.shadow.b / 2),
                c: b.shadow.c,
                o: b.shadow.o,
              },
            ],
          }
        : {};
      const box = (more, inset, ...colours) =>
        dyed(
          {
            kind: 'shape',
            shape: 'rect',
            name: 'Box',
            ...more,
            ...corners(inset),
            ...moves(inset),
          },
          ...colours,
        );
      if (!b.shades?.length)
        parts.push({
          part: 'b',
          clip: box(
            { ...(lined ? { sw } : {}), ...shadow },
            sw,
            colourOf('fill', (l) => l.box.fill),
            lined ? colourOf('stroke', (l) => l.box.stroke) : {},
          ),
        });
      else {
        if (b.fill) {
          parts.push({ part: 'b', clip: box({ fill: b.fill, ...shadow }, 0) });
          shadow = {};
        }
        for (const g of b.shades) {
          const glow = g.shape === 'glow';
          const clip = {
            kind: 'shape',
            shape: g.shape,
            name: glow ? 'Glow' : 'Gradient',
            fill: g.fill,
            fill2: g.fill2,
            ...(glow || g.stops.length ? { stops: g.stops } : {}),
            ...(!glow && g.ang !== 180 ? { ang: g.ang } : {}),
            ...(glow && (g.gc[0] !== 0.5 || g.gc[1] !== 0.5)
              ? { gc: g.gc }
              : {}),
            ...(glow && (g.gr[0] !== 0.5 || g.gr[1] !== 0.5)
              ? { gr: g.gr }
              : {}),
            ...corners(0),
            ...shadow,
            ...moves(0),
          };
          shadow = {};
          parts.push({ part: 'b', clip });
        }
        if (b.stroke)
          parts.push({ part: 'b', clip: box({ stroke: b.stroke, sw }, sw) });
      }
    }
    // Its words.
    if (first.text && span.every(([, l]) => l.text)) {
      const texts = span.map(([, l]) => l.text.raw);
      const how = textChange(texts);
      const last = span.at(-1)[1].text;
      if (how) {
        const T = last;
        const m = MARGIN * Math.min(F.w, F.h);
        // The words' middle, as their element moves, sizes and turns them
        // (typed or counted, as they're laid out once done: Fil lays out
        // the whole of them from the start, from where the element starts
        // as it grows, its top and the side its words are set from).
        const fixed = how === 'type' || how === 'count' ? T : null;
        const side = T.align === 'left' ? -1 : T.align === 'right' ? 1 : 0;
        const mid = (l) => {
          if (l.text.at) return l.text.at;
          const a = (l.rot * Math.PI) / 180,
            s = l.s || 1;
          const o = fixed || l.text;
          const ox = fixed
              ? (side * ((l.text.ew ?? 0) - (fixed.ew ?? 0))) / 2
              : 0,
            oy = fixed ? ((fixed.eh ?? 0) - (l.text.eh ?? 0)) / 2 : 0;
          const dx = (o.dx + ox) * s,
            dy = (o.dy + oy) * s;
          return [
            l.x + dx * Math.cos(a) - dy * Math.sin(a),
            l.y + dx * Math.sin(a) + dy * Math.cos(a),
          ];
        };
        // Held by their left or right edge as Fil lays words out, so words
        // typed or counted grow from where the page has them grow.
        const tw = (l) => (fixed || l.text).w || 0;
        const pos = T.align === 'left' ? 'l' : T.align === 'right' ? 'r' : 'c';
        // Its size and letter spacing over frames `sp`, as keyframes where
        // they change.
        const measure = (prop, sp, get, tol) => {
          const tz = sp.map(([i]) => lt(frames[i].t) - lt(frames[sp[0][0]].t));
          const k = keysOf(
            tz,
            sp.map(([, l]) => get(l.text)),
            tol,
          );
          return Array.isArray(k)
            ? { [prop]: k[0][1], keys: { [prop]: k } }
            : Math.abs(k) > 0.05 || prop === 'size'
              ? { [prop]: r1(k) }
              : {};
        };
        const words = (text, sp, len) =>
          dyed(
            {
              kind: 'text',
              name: T.raw.slice(0, 40),
              text,
              font: T.font,
              weight: T.weight,
              align: T.align,
              pos,
              wrap: 4,
              lh: r3(T.lh || 1.15),
              ...(T.italic ? { italic: true } : {}),
              ...(T.upper ? { upper: true } : {}),
              ...(T.shadow
                ? {
                    fx: [
                      {
                        t: 'drop_shadow',
                        x: T.shadow.x,
                        y: T.shadow.y,
                        b: r1(T.shadow.b / 2),
                        c: T.shadow.c,
                        o: T.shadow.o,
                      },
                    ],
                  }
                : { shadow: false }),
              ...motion(
                [
                  ['x', 'x'],
                  ['y', 'y'],
                  ['scale', 'scale'],
                  ['rot', 'rot'],
                  ['opacity', 'opacity'],
                  ['blur', 'blur'],
                  ...TILTS,
                ],
                (l, k) => {
                  if (k === 'x') {
                    const cx = mid(l)[0];
                    return pos === 'l'
                      ? cx - tw(l) / 2 - m
                      : pos === 'r'
                        ? cx + tw(l) / 2 + m - F.w
                        : cx - F.w / 2;
                  }
                  if (k === 'y') return mid(l)[1] - F.h / 2;
                  return k === 'scale'
                    ? l.text.at
                      ? l.text.at[2]
                      : l.s
                    : k === 'opacity'
                      ? l.op
                      : (l[k] ?? 0);
                },
                sp,
                len,
              ),
            },
            measure('size', sp, (t) => t.size, 0.1),
            measure('ls', sp, (t) => t.ls, 0.1),
            colourOf('color', (l) => l.text.color, sp),
          );
        if (how === 'type' || how === 'count') {
          // Typed out or counted up: from where it starts to the frame it
          // reads as it ends, along the ease that follows it best.
          const n = T.raw.length,
            end = numberIn(T.raw) || 1;
          const done = texts.findIndex((t) => t === T.raw);
          const qs = texts.map((t) =>
            how === 'type' ? t.length / (n || 1) : numberIn(t) / end,
          );
          const run = runOf(ts, qs, done);
          const anims = run
            ? [
                {
                  k: 'in',
                  type: how,
                  dur: r3(run.dur),
                  ...(run.at > 0.001 ? { at: r3(run.at) } : {}),
                  ease: run.ease,
                },
              ]
            : null;
          // A count whose end comes once it's done ("7,000", then
          // "7,000+"): counted without it, then its last words.
          const shape = (t) => t.replace(/\d[\d,.]*/g, '#');
          const tail =
            how === 'count' && done > 0
              ? shape(T.raw).length - shape(texts[done - 1]).length
              : 0;
          if (anims && tail > 0 && T.text.length > tail) {
            parts.push({
              part: 't',
              clip: plus(
                words(T.text.slice(0, -tail), span.slice(0, done), ts[done]),
                anims,
              ),
              dur: ts[done],
            });
            parts.push({
              part: 't',
              clip: words(T.text, span.slice(done), dur - ts[done]),
              from: ts[done],
            });
          } else
            parts.push({ part: 't', clip: plus(words(T.text, span), anims) });
        } else {
          // (One word, or one letter, as it is all along: it may play with
          // those beside it, together().)
          const clip = words(T.text, span);
          const word =
            !/\s/.test(T.raw) && T.sp > 0
              ? {
                  T,
                  pos,
                  m,
                  ts,
                  series: {
                    x: span.map(([, l]) => mid(l)[0]),
                    y: span.map(([, l]) => mid(l)[1]),
                    opacity: span.map(([, l]) => l.op),
                    scale: span.map(([, l]) => l.s),
                    rot: unwrap(span.map(([, l]) => l.rot)),
                    blur: span.map(([, l]) => l.blur),
                  },
                }
              : null;
          parts.push({ part: 't', clip, word });
        }
      }
    }
    // A library picture.
    if (first.kind === 'image') {
      const l = first;
      // Cropped to the box it fills (cover, or stretched), or whole (contain).
      let crop = null,
        sw = l.iw,
        sh = l.ih;
      if (l.fit !== 'contain' && l.w > 0 && l.h > 0) {
        const want = l.w / l.h,
          has = l.iw / l.ih;
        if (Math.abs(want - has) / want > 0.01) {
          if (has > want) {
            const k = want / has;
            crop = [r3((1 - k) / 2), 0, r3(1 - (1 - k) / 2), 1];
            sw = l.iw * k;
          } else {
            const k = has / want;
            crop = [0, r3((1 - k) / 2), 1, r3(1 - (1 - k) / 2)];
            sh = l.ih * k;
          }
        }
      }
      // Drawn fitted whole into the frame, then sized to its box.
      const fitted = Math.min(F.w / sw, F.h / sh) * sw;
      const shown =
        l.fit === 'contain' ? Math.min(l.w / sw, l.h / sh) * sw : l.w;
      const k0 = shown / fitted;
      const clip = {
        kind: 'image',
        asset: l.asset,
        name: 'Picture',
        fit: 'contain',
        ...(crop ? { crop } : {}),
        ...(l.rad > 0.5 ? { mask: 'round', rad: r1(l.rad) } : {}),
        ...(l.shadow
          ? {
              fx: [
                {
                  t: 'drop_shadow',
                  x: l.shadow.x,
                  y: l.shadow.y,
                  b: r1(l.shadow.b / 2),
                  c: l.shadow.c,
                  o: l.shadow.o,
                },
              ],
            }
          : {}),
        ...motion(
          [
            ['x', 'x'],
            ['y', 'y'],
            ['scale', 'scale'],
            ['rot', 'rot'],
            ['opacity', 'opacity'],
            ['blur', 'blur'],
            ...TILTS,
          ],
          (x, k) =>
            k === 'x'
              ? x.x - F.w / 2
              : k === 'y'
                ? x.y - F.h / 2
                : k === 'scale'
                  ? x.s * k0
                  : k === 'opacity'
                    ? x.op
                    : (x[k] ?? 0),
        ),
      };
      parts.push({ part: 'v', clip });
    }
    // An SVG circle, ellipse or box: its own size, sized by its transforms
    // (its line, as SVG draws it, astride its edge). (One smaller than a
    // shape can be, a star a pixel across in its viewBox, made that much
    // bigger and sized that much less.)
    if (first.kind === 'shape') {
      const l = first;
      const lined = span.find(([, x]) => x.stroke)?.[1];
      const up =
        Math.min(l.w, l.h) > 0 ? Math.max(1, 4 / Math.min(l.w, l.h)) : 1;
      const clip = dyed(
        {
          kind: 'shape',
          shape: l.shape,
          name: l.shape === 'ellipse' ? 'Circle' : 'Box',
          w: r1(Math.max(4, l.w * up)),
          h: r1(Math.max(4, l.h * up)),
          ...(lined ? { sw: r1(lined.sw * up) } : {}),
          ...(l.rad > 0.5 ? { rad: r1(l.rad * up) } : {}),
          ...motion(
            [
              ['x', 'x'],
              ['y', 'y'],
              ['scale', 'scale'],
              ['rot', 'rot'],
              ['opacity', 'opacity'],
              ['blur', 'blur'],
            ],
            (x, k) =>
              k === 'x'
                ? x.x - F.w / 2
                : k === 'y'
                  ? x.y - F.h / 2
                  : k === 'scale'
                    ? x.s / up
                    : k === 'opacity'
                      ? x.op
                      : x[k],
          ),
        },
        colourOf('fill', (x) => x.fill),
        colourOf('stroke', (x) => x.stroke),
      );
      parts.push({ part: 'v', clip });
    }
    // An SVG line: a drawing of its points, drawn on as its dash was.
    if (first.kind === 'line') {
      // It may move and size as a whole, about its middle (an icon popping
      // in); a line that changes its shape stays. Its shape as it is at its
      // biggest.
      const boxOf = (ps) => [
        Math.min(...ps.map((p) => p[0])),
        Math.min(...ps.map((p) => p[1])),
        Math.max(...ps.map((p) => p[0])),
        Math.max(...ps.map((p) => p[1])),
      ];
      const sizeOf = (b) => Math.max(b[2] - b[0], b[3] - b[1]);
      const ref = span.reduce(
        (m, x) => (sizeOf(boxOf(x[1].pts)) > sizeOf(boxOf(m.pts)) ? x[1] : m),
        first,
      );
      const pts = ref.pts;
      const rb = boxOf(pts),
        rs = sizeOf(rb) || 1;
      const fits = span.map(([, l]) => {
        if (l.pts.length !== pts.length) return no('its line changes shape');
        const b = boxOf(l.pts),
          k = sizeOf(b) / rs;
        const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        return l.pts.every(
          (p, i) =>
            Math.abs(p[0] - (c[0] + (pts[i][0] - (rb[0] + rb[2]) / 2) * k)) <
              0.75 &&
            Math.abs(p[1] - (c[1] + (pts[i][1] - (rb[1] + rb[3]) / 2) * k)) <
              0.75,
        )
          ? { c, k }
          : null;
      });
      if (fits.every(Boolean)) {
        const [x0, y0] = rb;
        const w = Math.max(1, rb[2] - x0),
          h = Math.max(1, rb[3] - y0);
        const ons = span.map(([, l]) => l.drawn);
        let anims = null;
        if (ons.some((v) => v < 0.995)) {
          const b = ons.findIndex((v) => v >= 0.995);
          // Drawn on once, from nothing to whole; else it stays.
          const run =
            ons[0] < 0.005 && b > 0 && ons.slice(b).every((v) => v >= 0.995)
              ? runOf(ts, ons)
              : null;
          if (!run) return no('drawn on partly');
          anims = [
            {
              k: 'in',
              type: 'draw',
              dur: r3(run.dur),
              ...(run.at > 0.001 ? { at: r3(run.at) } : {}),
              ease: run.ease,
            },
          ];
        }
        // Its dashes, still or travelling along it at a steady speed (one
        // dash and gap every `pulse` seconds); else it stays. (As long as
        // they are at its biggest, as its line is drawn.)
        let dashed = {};
        if (first.dash) {
          const da = span.map(
            ([, l], j) => l.dash && l.dash.map((v) => v / (fits[j].k || 1)),
          );
          const [L, G] = da[0],
            run = L + G;
          if (
            !da.every(
              (d) =>
                d && Math.abs(d[0] - L) < 0.05 && Math.abs(d[1] - G) < 0.05,
            )
          )
            return no('its dashes change');
          // How far they've come at each frame, unwound past each round.
          const offs = [da[0][2]];
          for (let j = 1; j < span.length; j++) {
            let dv = da[j][2] - da[j - 1][2];
            dv -= Math.round(dv / run) * run;
            offs.push(offs[j - 1] + dv);
          }
          const rate = (offs.at(-1) - offs[0]) / (ts.at(-1) - ts[0] || 1);
          if (
            offs.some(
              (o, j) => Math.abs(offs[0] + rate * (ts[j] - ts[0]) - o) > 0.5,
            ) ||
            rate > 0.01
          )
            return no('its dashes move unevenly');
          const o0 = (((offs[0] - rate * ts[0]) % run) + run) % run;
          dashed = {
            dash: [r1(L), r1(G), r1(o0)],
            ...(rate < -0.01 ? { pulse: r3(run / -rate) } : {}),
          };
        }
        const strokes = colourOf('stroke', (l) => l.stroke);
        const clip = plus(
          dyed(
            {
              kind: 'shape',
              shape: 'pen',
              name: 'Line',
              w: r1(Math.max(4, w)),
              h: r1(Math.max(4, h)),
              pts: [
                pts.flatMap(([x, y]) => [
                  r3((x - x0) / w),
                  r3(h > 1 ? (y - y0) / h : 0.5),
                ]),
              ],
              sw: r1(ref.sw),
              ...dashed,
              ...(first.cap ? { cap: first.cap } : {}),
              ...motion(
                [
                  ['x', 'x'],
                  ['y', 'y'],
                  ['scale', 'scale'],
                  ['opacity', 'opacity'],
                  ['blur', 'blur'],
                ],
                (l, k) => {
                  const f = fits[span.findIndex(([, x]) => x === l)];
                  return k === 'x'
                    ? f.c[0] - F.w / 2
                    : k === 'y'
                      ? f.c[1] - F.h / 2
                      : k === 'scale'
                        ? f.k
                        : k === 'opacity'
                          ? l.op
                          : l[k];
                },
              ),
            },
            strokes,
          ),
          anims,
        );
        // (A whole line, drawn all along in one colour: it may join those
        // beside it in one drawing, together().)
        const line =
          !anims && !first.dash && !strokes.keys
            ? {
                pts,
                fits,
                ts,
                op: span.map(([, l]) => l.op),
                blur: span.map(([, l]) => l.blur),
                style: JSON.stringify([
                  first.stroke,
                  r1(ref.sw),
                  first.cap || null,
                  clip.fx || null,
                ]),
              }
            : null;
        parts.push({ part: 'v', clip, line });
      }
    }
    if (!parts.length) return no('nothing a layer draws');
    if (cam)
      for (const p of parts)
        p.clip = { ...p.clip, persp: cam.persp, eye: cam.eye };
    // Seen through an edge that stays put (a parent's overflow or clip-path,
    // sceneSampler.js `win`) as it moves in or out: a move from behind its
    // own edge (anims.js `mask`), with the room it has there; else it
    // stays.
    // (Carried by its window, that window where it settles, and how far it
    // is at each frame from where the window takes it, carry above.)
    const cutAt = span.map(([, l], j) => [j, l]).filter(([, l]) => l.win);
    const W = carry ? carry.W : cutAt[0]?.[1].win;
    // (Moving as what it's seen through changes over it.)
    let moving = false;
    if (
      W &&
      !carry &&
      cutAt.some(([, l]) => l.win.some((v, k) => Math.abs(v - W[k]) > 1.5))
    ) {
      // One that grows or shrinks over it (a box filling in behind its
      // words, a card wiped on as it drops into place): cut where it is at
      // each frame, as a clip-path of its own would cut it, a Wipe (below);
      // one turned, not.
      moving = span.some(
        ([, l]) =>
          Math.abs(l.x - first.x) > 0.75 || Math.abs(l.y - first.y) > 0.75,
      );
      if (span.some(([, l]) => Math.abs(l.rot || 0) > 0.1))
        return no(
          moving ? 'what it is seen through moves' : 'cut while turned',
        );
      for (const [j, l] of cutAt) {
        const s = l.s || 1;
        span[j] = [
          span[j][0],
          {
            ...l,
            inset: [
              Math.max(0, l.win[1] - l.rect[1]) / s,
              Math.max(0, l.rect[2] - l.win[2]) / s,
              Math.max(0, l.rect[3] - l.win[3]) / s,
              Math.max(0, l.win[0] - l.rect[0]) / s,
            ],
          },
        ];
      }
    } else if (W) {
      if (!home?.bb) return no('never all seen');
      // Which side it comes from (or goes to): where it's furthest out.
      const off = ([j, l]) => {
        const o = carry ? carry.at(span[j][0]) : home;
        return [l.x - o.x, l.y - o.y];
      };
      const [dx, dy] = off(
        cutAt.reduce((m, x) =>
          Math.hypot(...off(x)) > Math.hypot(...off(m)) ? x : m,
        ),
      );
      const b = home.bb;
      for (const p of parts) {
        const len = p.dur ?? dur - (p.from || 0);
        const unit =
          p.part === 't'
            ? (first.text.lh || 1.15) * first.text.size * (home.s || 1)
            : Math.min(b[2] - b[0], b[3] - b[1]) || 1;
        // How far the edge is from where what it draws stops, the way it
        // comes from: its box, or its words as Fil sets them (its lines, a
        // line height each, about their middle).
        let q = b;
        if (p.part === 't') {
          const T = home.text,
            s = home.s || 1;
          const cx = home.x + T.dx * s,
            cy = home.y + T.dy * s;
          const hw = ((T.w || 0) * s) / 2,
            hh = (T.text.split('\n').length * unit) / 2;
          q = [cx - hw, cy - hh, cx + hw, cy + hh];
        }
        const room =
          Math.abs(dy) >= Math.abs(dx)
            ? dy > 0
              ? W[3] - q[3]
              : q[1] - W[1]
            : dx > 0
              ? W[2] - q[2]
              : q[0] - W[0];
        const mask = r3(Math.max(0, Math.min(2, room / unit)));
        // A move out from where it waited, cut, to where it's seen is a
        // move in to there (its place where it ends up).
        const moved = {};
        const anims = (p.clip.anims || []).map((a) => {
          const start = len - (a.at || 0) - a.dur;
          const side = a.type === 'left' || a.type === 'right' ? 'x' : 'y';
          if (
            a.k !== 'out' ||
            !MASKS.includes(a.type) ||
            (p.clip.keys?.[side] && !carry) ||
            moved[side] ||
            !cutAt.every(([j]) => ts[j] - (p.from || 0) <= start + a.dur + 1e-6)
          )
            return a;
          moved[side] =
            (a.type === 'rise' || a.type === 'left' ? -1 : 1) *
            (a.amt ?? 1) *
            WHOLE[side];
          const { k: _k, at: _at, ...rest } = a;
          return {
            ...rest,
            k: 'in',
            type:
              a.type === 'left'
                ? 'right'
                : a.type === 'right'
                  ? 'left'
                  : a.type,
            ...(start > 0.001 ? { at: r3(start) } : {}),
          };
        });
        // (Carried, its keyframes all moved there.)
        for (const [side, d] of Object.entries(moved))
          p.clip = p.clip.keys?.[side]
            ? {
                ...p.clip,
                keys: {
                  ...p.clip.keys,
                  [side]: p.clip.keys[side].map(([t, v, ...e]) => [
                    t,
                    r3(v + d),
                    ...e,
                  ]),
                },
              }
            : { ...p.clip, [side]: r3((p.clip[side] ?? 0) + d) };
        // Every moment it's cut, one of its moves is playing (or waiting
        // to come in, or gone out).
        // (One that moves it the way it's out of its place, as far.)
        const ok = cutAt.every((x) => {
          const t = ts[x[0]] - (p.from || 0);
          if (t < 0 || t > len + 1e-6) return true;
          const [ox, oy] = off(x);
          const side = Math.abs(oy) >= Math.abs(ox) ? 'y' : 'x',
            far = Math.max(Math.abs(ox), Math.abs(oy));
          const i = anims.findIndex(
            (a) =>
              MASKS.includes(a.type) &&
              (a.k === 'in'
                ? t <= (a.at || 0) + a.dur + 1e-6
                : a.k === 'out' && t >= len - (a.at || 0) - a.dur - 1e-6) &&
              (far <= 1.5 ||
                ((a.type === 'left' || a.type === 'right' ? 'x' : 'y') ===
                  side &&
                  (a.amt ?? 1) * WHOLE[side] >= far * 0.8 - 1.5)),
          );
          if (i < 0) return false;
          anims[i] = { ...anims[i], mask };
          return true;
        });
        if (!ok) return no('cut while it is not moving in or out');
        p.clip = { ...p.clip, anims };
      }
    }
    // Cut in from one side by its own clip-path (sceneSampler.js insetOf)
    // and uncovered from the other, or from all four alike to its middle:
    // a Wipe in, or out, from there; another cut stays. (A side never cut
    // more than 3 px, a card a little wider than the window it drops into,
    // is drawn whole.)
    if (span.some(([, l]) => l.inset)) {
      const cuts = span.map(([, l]) => l.inset || [0, 0, 0, 0]);
      const from =
        WIPE_SIDES[
          cuts
            .reduce(
              (m, c) => m.map((v, k) => v || c[k] > 3),
              [false, false, false, false],
            )
            .map(Number)
            .join('')
        ];
      const more = moving
        ? 'what it is seen through moves'
        : 'cut on more sides';
      if (!from || parts.some((p) => p.from || p.clip.shape === 'pen'))
        return no(more);
      let wiped = true;
      for (const p of parts) {
        // How much of what it draws is uncovered, across and down: of its
        // box, or of its words (where Fil sets them in it).
        const shown = span.map(([, l], j) => {
          const [ct, cr, cb, cl] = cuts[j];
          const T = l.text;
          const [EW, EH, x0, x1, y0, y1] =
            p.part === 't'
              ? (() => {
                  const ew = T.ew ?? 0,
                    eh = T.eh ?? 0,
                    th = T.text.split('\n').length * T.lh * T.size;
                  const a = ew / 2 + T.dx - T.w / 2,
                    c = eh / 2 + T.dy - th / 2;
                  return [ew, eh, a, a + T.w, c, c + th];
                })()
              : p.part === 'b'
                ? [l.box.w, l.box.h, 0, l.box.w, 0, l.box.h]
                : [l.w, l.h, 0, l.w, 0, l.h];
          // (Only the side it's wiped from cuts it, or from the middle, both.)
          const q = (lo, hi, a, b) =>
            Math.max(
              0,
              Math.min(1, (Math.min(b, hi) - Math.max(a, lo)) / (hi - lo || 1)),
            );
          const mid = from === 'middle';
          return [
            q(
              x0,
              x1,
              from === 'right' || mid ? cl : -Infinity,
              from === 'left' || mid ? EW - cr : Infinity,
            ),
            q(
              y0,
              y1,
              from === 'bottom' || mid ? ct : -Infinity,
              from === 'top' || mid ? EH - cb : Infinity,
            ),
            Math.abs(cl - cr),
            Math.abs(ct - cb),
            from === 'top' || from === 'bottom' ? y1 - y0 : x1 - x0,
          ];
        });
        // (From the middle: both ways alike, as far either side.)
        if (
          from === 'middle' &&
          shown.some(
            ([a, b, dx, dy]) => Math.abs(a - b) > 0.02 || dx > 1.5 || dy > 1.5,
          )
        )
          return no(more);
        const qs = shown.map(([a, b]) =>
          from === 'top' || from === 'bottom' ? b : a,
        );
        // (Held at a sliver before it's wiped on, or after, within 3 px of
        // none or all of it: none or all, as a Wipe has it.)
        const len = Math.max(...shown.map((x) => x[4]));
        const still = (j) => Math.abs(qs[j] - qs[0]) < 1e-4;
        if (qs[0] > 0 && qs[0] * len <= 3)
          for (let j = 0; j < qs.length && still(j); j++) qs[j] = 0;
        const z = qs.length - 1,
          end = qs[z];
        if (end < 1 && (1 - end) * len <= 3)
          for (let j = z; j >= 0 && Math.abs(qs[j] - end) < 1e-4; j--)
            qs[j] = 1;
        const got = motionOf(ts, { reveal: qs }, { units: WHOLE, len: dur });
        if (got.left.reveal || Math.abs((got.base.reveal ?? 1) - 1) > 0.01)
          wiped = false;
        else if (got.anims.length)
          p.clip = plus(
            p.clip,
            got.anims.map(({ prop, ...a }) =>
              from === 'left' ? a : { ...a, from },
            ),
          );
      }
      if (!wiped)
        return no(moving ? 'what it is seen through moves' : 'not wiped on');
    }
    // Its own filter's shadows and glows (and a picture's colour changes):
    // on what it draws, all of it; on the box under the rest when it has
    // more than one part, if nothing shows through it.
    if (first.fx?.length) {
      const under = parts.find((p) => p.part === 'b');
      if (parts.length > 1 && !(under && solid(under.clip)))
        return no('a filter on several parts');
      for (const p of parts.length > 1 ? [under] : parts)
        p.clip = { ...p.clip, fx: [...(p.clip.fx || []), ...first.fx] };
    }
    // What the scene no longer draws of it: all of it, its box or its words.
    const has = new Set(parts.map((p) => p.part));
    const bb = bbOf(e);
    // (One with elements in it beside its words keeps them: its paint and
    // its words go, not it.)
    const kids = !!first.text?.kids;
    return {
      hide: kids
        ? [
            ...(has.has('b') ? ['b:' + e.path] : []),
            ...(has.has('t') ? ['t:' + e.path] : []),
          ]
        : [
            (has.has('v') || (has.has('b') && has.has('t'))
              ? 'v:'
              : has.has('b')
                ? 'b:'
                : 't:') + e.path,
          ],
      layers: parts.map((p) => ({
        order: e.order,
        kind: p.clip.kind,
        from: r3(t0 + (p.from || 0)),
        dur: r3(Math.max(0.05, p.dur ?? dur - (p.from || 0))),
        clip: p.clip,
        bb,
        ...(p.word && parts.length === 1
          ? { word: { ...p.word, path: e.path, t0 } }
          : {}),
        ...(p.line ? { line: { ...p.line, path: e.path } } : {}),
      })),
    };
  };
  // (Cut where nothing it does says why: again, about its window.)
  const build = (e) => {
    const got = make(e, false);
    return got === null && /^(cut while|what it is seen through)/.test(why)
      ? make(e, true)
      : got;
  };
  const built = new Map(els.map((e) => [e, build(e)]));
  // The scene's ground (a box as big as the frame that never changes,
  // under everything else it shows) stays in it, drawn under its layers,
  // rather than a box over the frame to take out by hand.
  const flat = (l) =>
    l.box &&
    !l.text &&
    !l.kind &&
    !l.win &&
    !l.via &&
    !l.inset &&
    !l.fx &&
    !l.rx &&
    !l.ry &&
    l.op > 0.999 &&
    l.bb &&
    l.bb[0] <= 1 &&
    l.bb[1] <= 1 &&
    l.bb[2] >= F.w - 1 &&
    l.bb[3] >= F.h - 1;
  const still = (e) => {
    const { order: _o, ...first } = e.at[0][1];
    const a = JSON.stringify(first);
    return e.at.every(([, { order: _x, ...l }]) => JSON.stringify(l) === a);
  };
  for (const e of els) {
    if (
      !(
        e.at.length === frames.length &&
        e.at.every(([, l]) => flat(l)) &&
        still(e)
      )
    ) {
      if (e.at.some(([, l]) => seen(l))) break;
      continue;
    }
    built.set(e, null);
    whys?.set(e.path, 'the ground');
  }
  // At most LAYERS_MAX layers: its words first, then the rest, each from
  // the last drawn (over the rest, as layers are drawn over the scene);
  // and, from the top down, what's drawn under something that stays stays
  // too.
  let n = 0;
  const worded = (e) => built.get(e).layers.some((l) => l.kind === 'text');
  const ranked = [...els].reverse().filter((e) => built.get(e));
  for (const e of [
    ...ranked.filter(worded),
    ...ranked.filter((e) => !worded(e)),
  ])
    if ((n += built.get(e).layers.length) > LAYERS_MAX)
      (built.set(e, null), whys?.set(e.path, 'past the most layers'));
  // (A box that's only a line round it, upright, covers only that line:
  // `ring`, how far in from its edges.)
  const ringOf = (l) =>
    l.box?.stroke &&
    !l.text &&
    !l.box.fill &&
    !l.box.shades &&
    !l.box.shadow &&
    !(Math.abs(l.rot || 0) > 0.1) &&
    !l.rx &&
    !l.ry
      ? (l.box.sw + (l.box.rad || 0) * 0.3) * (l.s || 1) + 1
      : 0;
  const hides = (k, b) =>
    over(b, k.bb) &&
    !(
      k.ring &&
      b[0] >= k.bb[0] + k.ring &&
      b[1] >= k.bb[1] + k.ring &&
      b[2] <= k.bb[2] - k.ring &&
      b[3] <= k.bb[3] - k.ring
    );
  for (const e of [...els].reverse()) {
    if (
      built.get(e) &&
      e.at.some(
        ([i, l]) =>
          seen(l) && stayAt[i].some((k) => k.order > e.order && hides(k, l.bb)),
      )
    )
      (built.set(e, null), whys?.set(e.path, 'under something that stays'));
    if (built.get(e) === null)
      for (const [i, l] of e.at)
        if (seen(l)) stayAt[i].push(ringOf(l) ? { ...l, ring: ringOf(l) } : l);
  }
  for (const e of els) {
    const got = built.get(e);
    const f = twins.get(e);
    if (f && !got) whys?.set(f.path, whys.get(e.path) || 'never seen');
    if (!got) continue;
    hide.push(
      ...got.hide,
      ...(f ? got.hide.map((h) => h.slice(0, 2) + f.path) : []),
    );
    layers.push(...got.layers);
  }
  // (The scene draws without its camera: the group moves them all.)
  if (cam && layers.length) hide.push('c:' + cam.path);
  const out = {
    layers: together(layers, F, WHOLE),
    hide,
    kept:
      keep.size +
      els.reduce(
        (n, e) => n + (built.get(e) === null ? (twins.has(e) ? 2 : 1) : 0),
        0,
      ),
  };
  if (cam && layers.length) {
    // (As keyframes, held far closer than a layer's: everything is drawn
    // through it, out to the frame's edges.)
    const tz = frames.map((f) => lt(f.t) - lt(frames[0].t));
    const fields = {},
      keys = {};
    for (const [prop, tol, rest] of [
      ['x', 0.3, 0],
      ['y', 0.3, 0],
      ['scale', 0.0003, 1],
      ['rot', 0.02, 0],
    ]) {
      const k = keysOf(tz, cam.series[prop], tol);
      if (Array.isArray(k)) keys[prop] = k;
      else if (Math.abs(k - rest) > tol) fields[prop] = k;
    }
    out.cam = { ...fields, ...(Object.keys(keys).length ? { keys } : {}) };
  }
  return out;
}

/* A scene's camera (sceneSampler.js fulls): the outermost wrapper as big as
   the frame that moves, turning and sizing alike both ways (at most 1.6
   times), never showing past its edges, with nothing but what's in it (or
   what it's in) on the frame. Its move as the frame
   middle's ({ x, y, scale, rot } a frame each), and `frames` with what's
   in it as it would be without it; or null. */
export function cameraOf(frames, F) {
  const paths = Object.keys(frames[0].fulls || {}).sort(
    (a, b) => a.split('.').length - b.split('.').length,
  );
  const I = [1, 0, 0, 1, 0, 0];
  const path = paths.find((p) =>
    frames.some((f) =>
      (f.fulls?.[p] || I).some(
        (v, k) =>
          Math.abs(v - (frames[0].fulls[p] || I)[k]) > (k < 4 ? 1e-4 : 0.05),
      ),
    ),
  );
  if (!path) return null;
  const ms = frames.map((f) => f.fulls?.[path] || I);
  // Sized alike both ways and not skewed, and never showing past its edges
  // (the scene's ground, drawn through it now, still fills the frame).
  if (
    ms.some(([a, b, c, d]) => Math.abs(a - d) > 1e-3 || Math.abs(b + c) > 1e-3)
  )
    return null;
  const covers = ([a, b, c, d, e, g]) => {
    const det = a * d - b * c;
    return [
      [0, 0],
      [F.w, 0],
      [0, F.h],
      [F.w, F.h],
    ].every(([x, y]) => {
      const u = (d * (x - e) - c * (y - g)) / det,
        v = (-b * (x - e) + a * (y - g)) / det;
      return u >= -0.5 && v >= -0.5 && u <= F.w + 0.5 && v <= F.h + 0.5;
    });
  };
  if (!ms.every(covers)) return null;
  // (A gentle one: a dive into the page, many times its size, stays in its
  // layers.)
  if (ms.some(([a, b]) => Math.hypot(a, b) > 1.6)) return null;
  const inside = (p) => p != null && p.startsWith(path + '.');
  const holds = (p) => p != null && (path === p || path.startsWith(p + '.'));
  // Only what's in it moves with it: anything else seen must be a box the
  // size of the frame (its stage) or hold it.
  const whole = (b) =>
    b && b[0] <= 1 && b[1] <= 1 && b[2] >= F.w - 1 && b[3] >= F.h - 1;
  for (const f of frames)
    for (const l of f.looks) {
      if (inside(l.path)) {
        if (l.rx || l.ry) return null;
        continue;
      }
      if (holds(l.path) || whole(l.bb) || (!l.keep && !(l.op > 0.002)))
        continue;
      return null;
    }
  const mid = [F.w / 2, F.h / 2];
  const series = { x: [], y: [], scale: [], rot: [] };
  const out = frames.map((f, i) => {
    const [a, b, c, d, e, g] = ms[i];
    const k = Math.hypot(a, b) || 1,
      th = (Math.atan2(b, a) * 180) / Math.PI;
    series.x.push(a * mid[0] + c * mid[1] + e - mid[0]);
    series.y.push(b * mid[0] + d * mid[1] + g - mid[1]);
    series.scale.push(k);
    series.rot.push(th);
    // Back through it: a point, a box (its corners), a look.
    const det = a * d - b * c;
    const back = (x, y) => [
      (d * (x - e) - c * (y - g)) / det,
      (-b * (x - e) + a * (y - g)) / det,
    ];
    const boxBack = (q) => {
      if (!q) return q;
      const ps = [
        back(q[0], q[1]),
        back(q[2], q[1]),
        back(q[0], q[3]),
        back(q[2], q[3]),
      ];
      return [
        Math.min(...ps.map((v) => v[0])),
        Math.min(...ps.map((v) => v[1])),
        Math.max(...ps.map((v) => v[0])),
        Math.max(...ps.map((v) => v[1])),
      ];
    };
    const looks = f.looks.map((l) => {
      if (!inside(l.path)) return l;
      const o = { ...l, bb: boxBack(l.bb) };
      if (l.keep) return o;
      [o.x, o.y] = back(l.x, l.y);
      o.s = (l.s ?? 1) / k;
      o.rot = (l.rot || 0) - th;
      o.blur = (l.blur || 0) / k;
      if (l.win) o.win = boxBack(l.win);
      if (l.via) o.via = boxBack(l.via);
      if (l.rect) o.rect = boxBack(l.rect);
      if (l.pts) o.pts = l.pts.map(([x, y]) => back(x, y));
      if (l.kind === 'line') o.sw = l.sw / k;
      if (l.dash) o.dash = l.dash.map((v) => v / k);
      return o;
    });
    return { ...f, looks };
  });
  series.rot = unwrap(series.rot);
  return { path, series, frames: out };
}

// Motion `series` ({ prop: [values] } at times `tz`, in a clip `len` long)
// as a clip's fields: its animations (sceneMotion.js, a move of 1 being
// `units`), keyframes for the rest; `plain`, only ever keyframes.
function fieldsOf(tz, series, len, units, plain = []) {
  const got = motionOf(tz, series, { units, len, plain });
  const out = { ...got.base },
    keys = {};
  for (const [prop, vs] of Object.entries(got.left)) {
    const k = keysOf(tz, vs, TOL[prop] ?? 0.5);
    if (Array.isArray(k)) keys[prop] = k;
    else out[prop] = k;
  }
  if (Object.keys(keys).length) out.keys = keys;
  if (got.anims.length) out.anims = got.anims.map(({ prop, ...a }) => a);
  return out;
}

// Whether shape clip `c` hides what's under all of its box.
const solid = (c) =>
  [
    c.fill,
    ...(c.shape === 'glow' || c.shape === 'grad'
      ? [c.fill2, ...(c.stops || []).map((x) => x[1])]
      : []),
  ].every((v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v));
// Which of its edges a clip-path cuts in from (top, right, bottom, left)
// say where a Wipe uncovers it from (anims.js WIPES).
const WIPE_SIDES = {
  '0100': 'left',
  '0001': 'right',
  '0010': 'top',
  1000: 'bottom',
  1111: 'middle',
};
// Clip fields `clip` with fields `mores` after its own (colourOf's, their
// keyframes beside its own).
const dyed = (clip, ...mores) =>
  mores.reduce((c, m) => {
    const { keys, ...rest } = m || {};
    return keys
      ? { ...c, ...rest, keys: { ...c.keys, ...keys } }
      : { ...c, ...rest };
  }, clip);
// Clip fields `clip` with animations `more` after its own.
const plus = (clip, more) =>
  more?.length ? { ...clip, anims: [...(clip.anims || []), ...more] } : clip;

/* Words played one after another: single words (or letters) side by side
   in one element's lines, set alike and moving alike, each a little after
   the one before, as one words clip animated by word (or letter), if
   drawn so (frame.js unitLooks) each lands where the page has it. */
const MOVES_X = ['left', 'right', 'shake'],
  MOVES_Y = ['rise', 'drop', 'float', 'bounce'],
  SAME_WHOLE = ['fade', 'blur', 'rise', 'drop', 'left', 'right'];
const parentOf = (path) => path.split('.').slice(0, -1).join('.');
const STYLE_KEYS = [
  'font',
  'size',
  'weight',
  'color',
  'align',
  'italic',
  'upper',
  'ls',
  'shadow',
];
// (Keyframes of its words' colour only.)
const dyedOnly = (l) =>
  !l.clip.keys || Object.keys(l.clip.keys).every((k) => k === 'color');
// Whether layers `a` and `b` have words of one colour at every moment
// they're both there.
function sameColours(a, b) {
  if (!a.clip.keys?.color && !b.clip.keys?.color) return true;
  const lo = Math.max(a.from, b.from),
    hi = Math.min(a.from + a.dur, b.from + b.dur);
  const gap = (x, y) => Math.max(...x.map((v, k) => Math.abs(v - y[k]))) * 255;
  for (let t = lo; t <= hi + 1e-6; t += 1 / 30)
    if (
      gap(
        rgbaOf(valueAt(a.clip, 'color', t - a.from)),
        rgbaOf(valueAt(b.clip, 'color', t - b.from)),
      ) > 3
    )
      return false;
  return true;
}
function alike(a, b) {
  if (!a.word || !b.word || !dyedOnly(a) || !dyedOnly(b) || !sameColours(a, b))
    return false;
  // (Side by side in one element, or each in a box of its own there: a
  // word behind its own line.)
  const pa = parentOf(a.word.path),
    pb = parentOf(b.word.path);
  if (
    pa !== pb &&
    (!a.clip.anims?.some((x) => x.mask != null) ||
      parentOf(pa) !== parentOf(pb))
  )
    return false;
  if (
    STYLE_KEYS.some(
      (k) =>
        JSON.stringify(a.word.T[k] ?? null) !==
        JSON.stringify(b.word.T[k] ?? null),
    )
  )
    return false;
  const A = a.clip.anims || [],
    B = b.clip.anims || [];
  if (
    !A.length ||
    A.length !== B.length ||
    A.some(
      (x, i) =>
        x.k !== B[i].k ||
        x.type !== B[i].type ||
        x.fade !== B[i].fade ||
        x.from !== B[i].from ||
        (x.mask == null) !== (B[i].mask == null) ||
        Math.abs((x.mask ?? 0) - (B[i].mask ?? 0)) > 0.1,
    )
  )
    return false;
  const flat = (c) =>
    Math.abs((c.scale ?? 1) - 1) < 0.004 &&
    Math.abs(c.rot || 0) < 0.25 &&
    Math.abs(c.blur || 0) < 0.4 &&
    !c.persp;
  return (
    flat(a.clip) &&
    flat(b.clip) &&
    Math.abs((a.clip.opacity ?? 1) - (b.clip.opacity ?? 1)) < 0.02
  );
}
function together(layers, F, WHOLE) {
  const out = [];
  for (let i = 0; i < layers.length; ) {
    let n = 1;
    const lines = !!layers[i].line;
    while (
      i + n < layers.length &&
      (lines
        ? sameLines(layers[i], layers[i + n])
        : alike(layers[i], layers[i + n]))
    )
      n++;
    const one =
      n > 1
        ? lines
          ? drawing(layers.slice(i, i + n), F, WHOLE)
          : joined(layers.slice(i, i + n), F, WHOLE)
        : null;
    out.push(...(one ? [one] : layers.slice(i, i + n)));
    i += n;
  }
  return out.map(({ word, line, ...l }) => l);
}

/* Lines drawn alike in one SVG, moving and sizing as one (an icon's
   strokes): one drawing of them all. */
function sameLines(a, b) {
  if (
    !a.line ||
    !b.line ||
    parentOf(a.line.path) !== parentOf(b.line.path) ||
    a.line.style !== b.line.style
  )
    return false;
  if (
    Math.abs(a.from - b.from) > 0.02 ||
    Math.abs(a.dur - b.dur) > 0.02 ||
    a.line.fits.length !== b.line.fits.length
  )
    return false;
  const A = a.line,
    B = b.line;
  // Seen alike, and where each is, as one: B's middle always as far from
  // A's as it is at their biggest, times how big they are then.
  const ca = [
    (Math.min(...A.pts.map((p) => p[0])) +
      Math.max(...A.pts.map((p) => p[0]))) /
      2,
    (Math.min(...A.pts.map((p) => p[1])) +
      Math.max(...A.pts.map((p) => p[1]))) /
      2,
  ];
  const cb = [
    (Math.min(...B.pts.map((p) => p[0])) +
      Math.max(...B.pts.map((p) => p[0]))) /
      2,
    (Math.min(...B.pts.map((p) => p[1])) +
      Math.max(...B.pts.map((p) => p[1]))) /
      2,
  ];
  return A.fits.every((f, j) => {
    const g = B.fits[j];
    if (
      Math.abs(A.op[j] - B.op[j]) > 0.012 ||
      Math.abs(A.blur[j] - B.blur[j]) > 0.4
    )
      return false;
    if (Math.abs(f.k - g.k) > 0.004 * Math.max(1, f.k)) return false;
    return (
      Math.abs(g.c[0] - f.c[0] - (cb[0] - ca[0]) * f.k) < 1 &&
      Math.abs(g.c[1] - f.c[1] - (cb[1] - ca[1]) * f.k) < 1
    );
  });
}
function drawing(run, F, WHOLE) {
  const A = run[0].line;
  const all = run.flatMap((r) => r.line.pts);
  const x0 = Math.min(...all.map((p) => p[0])),
    y0 = Math.min(...all.map((p) => p[1]));
  const w = Math.max(1, Math.max(...all.map((p) => p[0])) - x0),
    h = Math.max(1, Math.max(...all.map((p) => p[1])) - y0);
  // Its middle, as the first's moves and sizes it.
  const ca = [
    (Math.min(...A.pts.map((p) => p[0])) +
      Math.max(...A.pts.map((p) => p[0]))) /
      2,
    (Math.min(...A.pts.map((p) => p[1])) +
      Math.max(...A.pts.map((p) => p[1]))) /
      2,
  ];
  const dx = x0 + w / 2 - ca[0],
    dy = y0 + h / 2 - ca[1];
  const series = {
    x: A.fits.map((f) => f.c[0] + dx * f.k - F.w / 2),
    y: A.fits.map((f) => f.c[1] + dy * f.k - F.h / 2),
    scale: A.fits.map((f) => f.k),
    opacity: A.op,
    blur: A.blur,
  };
  const c0 = run[0].clip;
  const clip = {
    ...Object.fromEntries(
      Object.entries(c0).filter(
        ([k]) =>
          ![
            'x',
            'y',
            'scale',
            'opacity',
            'blur',
            'rot',
            'keys',
            'anims',
            'pts',
            'w',
            'h',
          ].includes(k),
      ),
    ),
    name: 'Drawing',
    w: r1(Math.max(4, w)),
    h: r1(Math.max(4, h)),
    pts: run.map((r) =>
      r.line.pts.flatMap(([x, y]) => [
        r3((x - x0) / w),
        r3(h > 1 ? (y - y0) / h : 0.5),
      ]),
    ),
    ...fieldsOf(A.ts, series, run[0].dur, WHOLE),
  };
  const bb = run.reduce(
    (u, r) =>
      r.bb
        ? u
          ? [
              Math.min(u[0], r.bb[0]),
              Math.min(u[1], r.bb[1]),
              Math.max(u[2], r.bb[2]),
              Math.max(u[3], r.bb[3]),
            ]
          : r.bb.slice()
        : u,
    null,
  );
  return {
    order: run[0].order,
    kind: 'shape',
    from: run[0].from,
    dur: run[0].dur,
    clip,
    bb,
  };
}
const median = (vs) => vs.slice().sort((a, b) => a - b)[vs.length >> 1];
const most = (vs) => {
  const n = new Map();
  for (const v of vs) n.set(v, (n.get(v) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0][0];
};
// The line t = a + b·j closest to times `ts` (j their places `at`, in
// order to start with), and how far the furthest is from it.
function lineOf(ts, at = ts.map((_, j) => j)) {
  const n = ts.length,
    mj = at.reduce((s, j) => s + j, 0) / n,
    mt = ts.reduce((s, t) => s + t, 0) / n;
  let num = 0,
    den = 0;
  ts.forEach((t, i) => {
    num += (at[i] - mj) * (t - mt);
    den += (at[i] - mj) ** 2;
  });
  const b = den ? num / den : 0;
  return [
    mt - b * mj,
    b,
    Math.max(...ts.map((t, i) => Math.abs(mt - b * mj + b * at[i] - t))),
  ];
}
function joined(run, F, WHOLE) {
  const n = run.length;
  const { T, pos, m } = run[0].word;
  const size = T.size;
  // Each where it settles: its middle and width.
  const ws = run.map((r) => {
    const c = r.clip;
    const cx =
      pos === 'l'
        ? c.x + m + r.word.T.w / 2
        : pos === 'r'
          ? c.x - m - r.word.T.w / 2 + F.w
          : c.x + F.w / 2;
    return { r, cx, cy: c.y + F.h / 2, w: r.word.T.w, text: r.word.T.text };
  });
  // In lines, going down; in each, a space apart (by word) or touching (by
  // letter, a space where a word ends).
  const lines = [];
  for (const w of ws) {
    const last = lines.at(-1);
    if (last && Math.abs(w.cy - last.cy) < size * 0.3) last.ws.push(w);
    else if (!last || w.cy > last.cy) lines.push({ cy: w.cy, ws: [w] });
    else return null;
  }
  let by = 'word';
  const near = Math.max(1.5, size * 0.04);
  // (Each one's place among every character, spaces and all.)
  let chars = 0;
  const places = [];
  const texts = lines.map((l) => {
    let s = l.ws[0].text;
    places.push(chars);
    for (let k = 1; k < l.ws.length; k++) {
      const gap =
        l.ws[k].cx - l.ws[k].w / 2 - (l.ws[k - 1].cx + l.ws[k - 1].w / 2);
      if (Math.abs(gap - T.sp) <= near) s += ' ' + l.ws[k].text;
      else if (Math.abs(gap) <= near) {
        s += l.ws[k].text;
        by = 'letter';
      } else return null;
      places.push(chars + [...s].length - [...l.ws[k].text].length);
    }
    chars += [...s].length;
    l.left = l.ws[0].cx - l.ws[0].w / 2;
    l.right = l.ws.at(-1).cx + l.ws.at(-1).w / 2;
    return s;
  });
  if (
    texts.includes(null) ||
    (by === 'letter' && ws.some((w) => [...w.text].length !== 1))
  )
    return null;
  // Its lines lined up as its words are, one line height apart.
  const edge = (l) =>
    T.align === 'left'
      ? l.left
      : T.align === 'right'
        ? l.right
        : (l.left + l.right) / 2;
  if (lines.some((l) => Math.abs(edge(l) - edge(lines[0])) > 1.5)) return null;
  let lh = run[0].clip.lh;
  if (lines.length > 1) {
    const pitch = (lines.at(-1).cy - lines[0].cy) / (lines.length - 1);
    if (lines.some((l, i) => Math.abs(l.cy - (lines[0].cy + i * pitch)) > 1))
      return null;
    lh = r3(pitch / size);
  }
  const left = Math.min(...lines.map((l) => l.left)),
    right = Math.max(...lines.map((l) => l.right));
  const from = Math.min(...run.map((r) => r.from)),
    end = Math.max(...run.map((r) => r.from + r.dur)),
    len = end - from;
  // Each animation: its time, strength and ease as most of them have it,
  // each word a gap after the one before (or before the one after).
  const move = size * 0.6;
  // Each one's turn: in order, or by letter, its place among every
  // character, as a page that staggers its letters, spaces and all, has it
  // (whichever its times follow more closely).
  const timesOf = (i) =>
    run.map((r) =>
      r.clip.anims[i].k === 'out'
        ? r.from + r.dur - (r.clip.anims[i].at || 0)
        : r.from + (r.clip.anims[i].at || 0),
    );
  const off = (at) =>
    run[0].clip.anims.reduce(
      (m, _, i) => Math.max(m, lineOf(timesOf(i), at)[2]),
      0,
    );
  const spaces =
    by === 'letter' && off(places) < off(ws.map((_, j) => j)) - 0.004;
  const turn = spaces ? places : ws.map((_, j) => j),
    count = spaces ? chars : n;
  const anims = run[0].clip.anims.map((a0, i) => {
    const all = run.map((r) => r.clip.anims[i]);
    const a = {
      k: a0.k,
      type: a0.type,
      dur: r3(median(all.map((x) => x.dur))),
      by,
      ...(a0.fade === false ? { fade: false } : {}),
      ...(a0.mask != null
        ? { mask: r3(median(all.map((x) => x.mask ?? 0))) }
        : {}),
      ...(a0.from ? { from: a0.from } : {}),
    };
    const ease = most(all.map((x) => x.ease || ''));
    if (ease) a.ease = ease;
    // (One their moves don't show, a Wipe: each as long, eased alike.)
    if (
      a0.type === 'wipe' &&
      all.some(
        (x) =>
          Math.abs(x.dur - a.dur) > Math.max(0.02, a.dur * 0.1) ||
          (x.ease || '') !== ease,
      )
    )
      return null;
    const k = MOVES_X.includes(a0.type)
      ? WHOLE.x / move
      : MOVES_Y.includes(a0.type)
        ? WHOLE.y / move
        : 1;
    const amt = median(all.map((x) => x.amt ?? 1)) * k;
    if (Math.abs(amt - 1) > 1e-3) a.amt = r3(amt);
    // (Past what an animation can be, anims.js: each on its own.)
    if (amt > 10) return null;
    const out = a0.k === 'out';
    const [t0, g] = lineOf(timesOf(i), turn);
    if (spaces) a.spaces = true;
    let at;
    if (g >= 0) at = out ? end - t0 - (count - 1) * g : t0 - from;
    else {
      a.order = 'last';
      at = out ? end - t0 : t0 + (count - 1) * g - from;
    }
    a.gap = r3(Math.abs(g));
    if (at > 0.001) a.at = r3(at);
    return a;
  });
  if (anims.includes(null)) return null;
  // Drawn so, each word must land where it was: their times, staggers
  // and lengths, as read one by one, nudged first to suit them all.
  const base = { opacity: run[0].clip.opacity ?? 1, scale: 1, rot: 0, blur: 0 };
  const errOf = (list) => {
    let e = 0;
    for (const [j, w] of ws.entries()) {
      const { ts, series } = w.r.word;
      const got = drawn(
        { ...base, x: w.cx, y: w.cy },
        list,
        ts.map((t) => t + w.r.from - from),
        len,
        { x: move, y: move },
        turn[j],
        count,
      );
      for (const p of Object.keys(series)) {
        const k = slack(p, series[p]);
        for (let i = 0; i < ts.length; i++)
          e += ((got[p][i] - series[p][i]) / k) ** 2;
      }
    }
    return e;
  };
  let best = errOf(anims);
  for (let step = 0.008; step > 0.0004; step /= 2)
    for (let round = 0; round < 3; round++)
      for (let i = 0; i < anims.length; i++)
        for (const key of ['at', 'gap', 'dur'])
          for (const dir of [1, -1]) {
            const v = (anims[i][key] || 0) + dir * step;
            if (v < 0 || (key === 'dur' && v < 0.03)) continue;
            const next = anims.map((a, k) =>
              k === i ? { ...a, [key]: r3(v) } : a,
            );
            const e = errOf(next);
            if (e < best - 1e-9) {
              best = e;
              anims.splice(0, anims.length, ...next);
            }
          }
  for (const a of anims) if (!(a.at > 0.001)) delete a.at;
  const fits = (list) =>
    ws.every((w, j) => {
      const { ts, series } = w.r.word;
      const got = drawn(
        { ...base, x: w.cx, y: w.cy },
        list,
        ts.map((t) => t + w.r.from - from),
        len,
        { x: move, y: move },
        turn[j],
        count,
      );
      return Object.keys(series).every(
        (p) => missOf(got[p], series[p]) <= slack(p, series[p]),
      );
    });
  // One they all do at once (a fade out on the whole line) is the whole
  // text's, when it's drawn the same (one that doesn't grow or turn, as
  // each word would about its own middle).
  const once = anims.map((a) => {
    // (Each from behind its own edge stays each.)
    if (!(a.gap < 5e-4) || !SAME_WHOLE.includes(a.type) || a.mask != null)
      return a;
    const { gap, order, spaces, ...rest } = a;
    return { ...rest, by: 'all' };
  });
  if (once.some((a, i) => a !== anims[i]) && fits(once))
    anims.splice(0, anims.length, ...once);
  else if (!fits(anims)) return null;
  const text = texts.join('\n');
  const c0 = run[0].clip;
  // (Its words' colour as the first word's, from the clip's start.)
  const dyes = c0.keys?.color
    ? {
        keys: {
          color: c0.keys.color.map(([t, v, ...e]) => [
            r3(t + run[0].from - from),
            v,
            ...e,
          ]),
        },
      }
    : {};
  const clip = {
    ...c0,
    ...dyes,
    name: text.replace(/\n/g, ' ').slice(0, 40),
    text,
    lh,
    x: r3(
      pos === 'l'
        ? left - m
        : pos === 'r'
          ? right + m - F.w
          : (left + right) / 2 - F.w / 2,
    ),
    y: r3((lines[0].cy + lines.at(-1).cy) / 2 - F.h / 2),
    anims,
  };
  const bb = run.reduce(
    (u, r) =>
      r.bb
        ? u
          ? [
              Math.min(u[0], r.bb[0]),
              Math.min(u[1], r.bb[1]),
              Math.max(u[2], r.bb[2]),
              Math.max(u[3], r.bb[3]),
            ]
          : r.bb.slice()
        : u,
    null,
  );
  return {
    order: run[0].order,
    kind: 'text',
    from: r3(from),
    dur: r3(len),
    clip,
    bb,
  };
}

/** Edit `edit` with scene clip `id` opened as `got` (layersFrom's): each
    layer a clip on lanes straight above the scene's, as few as keep them
    drawn in the page's order (one shares a lane of its kind when it's free
    then, and nothing on a lane above is there at the same time in the
    same place), the scene drawing the rest, all of them in a group named
    for the scene (carrying the scene's own place, size and animations,
    and its camera, got.cam) on a lane straight over them, tied to the
    scene so it collapses back into it (sceneFold.js). { edit, ids, group }
    (ids: the layers'). */
export function withLayers(edit, id, got) {
  const c = E.clipOf(edit, id);
  if (!c || !got?.layers?.length) return { edit, ids: [], group: null };
  const taken = new Set([
    ...edit.clips.map((x) => x.id),
    ...edit.tracks.map((t) => t.id),
  ]);
  const fresh = (size) => {
    const v = E.shortId(taken, size);
    taken.add(v);
    return v;
  };
  const ix = edit.tracks.findIndex((t) => t.id === c.track);
  // Lanes from the lowest, each with what's on it: [from, to, box].
  const lanes = [],
    clips = [];
  const meet = (a, b) =>
    !a ||
    !b ||
    (a[0] < b[2] - 0.5 &&
      b[0] < a[2] - 0.5 &&
      a[1] < b[3] - 0.5 &&
      b[1] < a[3] - 0.5);
  for (const l of got.layers) {
    const at = r3(c.at + l.from);
    const dur = r3(Math.min(l.dur, E.endOf(c) - at));
    const span = [at, at + dur, l.bb];
    const when = (o) => o[0] < span[1] - 1e-6 && span[0] < o[1] - 1e-6;
    let pick = null;
    for (let k = lanes.length - 1; k >= 0; k--) {
      const lane = lanes[k];
      if (lane.kind === l.kind && !lane.on.some(when)) pick = lane;
      if (lane.on.some((o) => when(o) && meet(o[2], l.bb))) break;
    }
    if (!pick)
      lanes.push(
        (pick = { id: l.kind[0] + fresh(4), kind: l.kind, on: [], names: [] }),
      );
    pick.on.push(span);
    pick.names.push(l.clip.name);
    clips.push({ ...l.clip, id: fresh(5), track: pick.id, at, dur });
  }
  // The first drawn just above the scene, the last at the top, each named
  // for what's on it when that's one thing (its words: "Every step of a
  // film.").
  const tracks = edit.tracks.slice();
  tracks.splice(
    Math.max(0, ix),
    0,
    ...lanes
      .map(({ id, kind, names }) => ({
        id,
        kind,
        ...(new Set(names).size === 1 && names[0]
          ? { name: String(names[0]).slice(0, 40) }
          : {}),
      }))
      .reverse(),
  );
  // The scene: what was split no longer drawn; its place, size and
  // animations go to the group, for all of them.
  const POSE = [
    'x',
    'y',
    'scale',
    'rot',
    'opacity',
    'blur',
    'rx',
    'ry',
    'keys',
    'anIn',
    'anInDur',
    'anOut',
    'anOutDur',
    'anims',
    'motion',
    'amount',
  ];
  const pose = Object.fromEntries(
    POSE.filter((k) => c[k] !== undefined).map((k) => [k, c[k]]),
  );
  const scene = Object.fromEntries(
    Object.entries(c).filter(([k]) => !POSE.includes(k)),
  );
  const h = [...new Set([...(c.html?.h || []), ...got.hide])];
  scene.html = { ...(c.html || {}), h };
  let e = {
    ...edit,
    tracks,
    clips: [...edit.clips.map((x) => (x.id === id ? scene : x)), ...clips],
  };
  const [g, gid] = E.groupClips(e, [id, ...clips.map((x) => x.id)]);
  if (!gid) return { edit: g, ids: clips.map((x) => x.id), group: null };
  // (Its camera, about the frame's middle, moves them all: got.cam.)
  const cam = got.cam
    ? {
        ...got.cam,
        ...(got.cam.keys || pose.keys
          ? { keys: { ...pose.keys, ...got.cam.keys } }
          : {}),
        px: undefined,
        py: undefined,
      }
    : {};
  e = E.patchClip(g, gid, {
    name: (c.name || 'Scene').slice(0, 54) + ' · layers',
    ...pose,
    ...cam,
  });
  // The group on a lane of its own straight over its layers', the head of
  // the scene expanded on the timeline, tied to its scene so it collapses
  // back into it (sceneFold.js).
  const lane =
    'g' +
    E.shortId(
      new Set([...e.tracks.map((t) => t.id), ...e.clips.map((x) => x.id)]),
      4,
    );
  const top = Math.min(
    ...lanes
      .map((l) => e.tracks.findIndex((t) => t.id === l.id))
      .filter((i) => i >= 0),
  );
  const over = e.tracks.slice();
  over.splice(Number.isFinite(top) ? top : 0, 0, {
    id: lane,
    kind: 'group',
    name: E.laneLabel(c.name || 'Scene'),
  });
  e = E.tidyLanes({
    ...e,
    tracks: over,
    clips: e.clips.map((x) => (x.id === gid ? { ...x, track: lane } : x)),
  });
  e = tie(e, gid, id, {
    ...(c.html?.h?.length ? { h: c.html.h } : {}),
    ...(Object.keys(pose).length ? { pose } : {}),
  });
  return { edit: e, ids: clips.map((x) => x.id), group: gid };
}

/* In the browser: the scene in a frame of its own (as sceneRender.js
   draws one), read at each frame. */
const SAMPLE_MS = 120_000;
let seq = 0;
/** Scene page `html` read at `times` (seconds into it), `w` × `h`, the
    library videos it plays given as files (`media`, media.js
    withPictures'): sceneSampler's frames. */
export function sampleScene(html, { w, h, times, media }) {
  return new Promise((ok, no) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    Object.assign(frame.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: w + 'px',
      height: h + 'px',
      border: '0',
      opacity: '0',
      pointerEvents: 'none',
      zIndex: '-1',
    });
    const id = ++seq;
    const done = (fn, v) => {
      clearTimeout(timer);
      removeEventListener('message', heard);
      frame.remove();
      fn(v);
    };
    const heard = (e) => {
      if (e.source !== frame.contentWindow || e.data?.fil !== 'layers') return;
      if (e.data.op === 'loaded')
        frame.contentWindow.postMessage(
          { fil: 'layers', id, times, media },
          '*',
        );
      else if (e.data.op === 'sampled' && e.data.id === id)
        done(ok, e.data.frames);
      else if (e.data.op === 'error')
        done(no, new Error(e.data.error || 'The scene couldn’t be read.'));
    };
    const timer = setTimeout(
      () => done(no, new Error('The scene took too long to read.')),
      SAMPLE_MS,
    );
    addEventListener('message', heard);
    document.body.appendChild(frame);
    void frame.offsetWidth;
    frame.srcdoc = withSceneRuntime(
      html,
      sceneRuntime('') +
        `<script data-fil-scene>(${sceneSampler.toString()})();</script>`,
    );
  });
}

// Its library pictures named, so a layer can show the same file.
const PICTURE =
  /<img\b([^>]*?)\ssrc=(["'])facet:asset\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\2/gi;
export const namePictures = (html) =>
  String(html).replace(
    PICTURE,
    (_, pre, q, idv) =>
      `<img${pre} data-fil-asset="${idv}" src=${q}facet:asset/${idv}${q}`,
  );

/** Scene clip `c` of edit `edit` read as layers (layersFrom's), its page
    from `store` (media.js): a frame each 1/fps of the clip. */
export async function sceneAsLayers(store, edit, c, { faces } = {}) {
  const F = E.frameOf(edit.ratio);
  const fps = Math.min(30, edit.fps || 30);
  const page = await store.blob(c.asset, true);
  const pics = await store.withPictures(
    namePictures(customize(await page.text(), c.html, undefined, faces)),
  );
  const sp = E.speedOf(c);
  const n = Math.max(1, Math.min(1800, Math.round(c.dur * fps)));
  const from = c.in || 0;
  const times = Array.from({ length: n }, (_, i) => r3(from + (i / fps) * sp));
  const frames = await sampleScene(pics.html, {
    w: F.w,
    h: F.h,
    times,
    media: pics.media,
  });
  // (Its camera goes to the group, unless the scene's been moved, sized or
  // turned itself; its ins and outs go to the group beside it.)
  const posed =
    ['x', 'y', 'rot', 'keys', 'motion', 'rx', 'ry'].some((k) => c[k]) ||
    (c.scale ?? 1) !== 1;
  return layersFrom(frames, { F, from, speed: sp, camera: !posed });
}
