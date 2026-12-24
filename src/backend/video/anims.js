import { easeOf } from '../layerMotion.js';
import { easeFn, normalEase } from './eases.js';

/* A clip's animations, stacked: any number of ways it comes in, moves
   while it shows and goes out, each from its own moment for its own
   time, in order (Figma Motion's animation styles). Words can play one
   by line, word or letter, and a group by layer, each a set time after
   the one before (stagger), in an order. A clip keeps one simple in and
   out as `anIn`/`anInDur` and `anOut`/`anOutDur` (what most have), the
   rest as `anims`: [{ k, type, dur, at, by, gap, order, ease, amt, n }]
   (normAnims). frame.js draws them; the inspector and ops.js set them.

   `k`: 'in', 'loop' (while it shows) or 'out'. `at`: an in's or a loop's
   delay from the clip's start, an out's from its end (it ends that long
   before). `dur`: how long an in or out takes, or a loop's one round.
   `by`: 'all' (the whole clip), 'line', 'word' or 'letter' (words), or
   'layer' (a group's). `gap`: seconds between one and the next. `order`:
   'first' (reading order), 'last', 'middle' (out from the middle) or
   'random'. `ease`: a name, a curve or a spring (eases.js), else each
   style's own. `amt`: its strength (1 as it's made): how far an in or an
   out moves, sizes, turns or blurs it, how far a loop does. `fade`: false
   for an in or out that doesn't fade it too (a rise while it's seen).
   `ph`: where in its round a loop starts (0–1: a Float from its lowest at
   0.75), held there before it starts and after its last round. `n`: a
   loop's rounds (none: until the clip ends). `spaces`: by letter, a space
   takes its turn too (as a page's letters, each a step after the one
   before it in the line, spaces and all). `caret`: a Typewriter's bar
   after its letters, blinking once they're typed. `mask`: a move in or
   out from behind its own edge (a line, word or letter's when played by
   them), seen only where it settles, that much more room all round as a
   share of its line height (or of its box's shorter side). `from`: the
   side a Wipe uncovers it from (WIPES; the left when left out), or where
   it goes out to. */

// How a clip comes in or goes out: [type, in, out].
export const ANIMS = [
  ['fade', 'Fade', 'Fade'],
  ['rise', 'Rise', 'Rise away'],
  ['drop', 'Drop in', 'Fall away'],
  ['left', 'From the left', 'To the left'],
  ['right', 'From the right', 'To the right'],
  ['pop', 'Pop', 'Shrink'],
  ['zoom', 'Zoom', 'Zoom'],
  ['spin', 'Spin in', 'Spin out'],
  ['blur', 'Blur', 'Blur'],
  ['wipe', 'Wipe', 'Wipe'],
  ['type', 'Typewriter', 'Untype'],
  ['count', 'Count up', 'Count down'],
  ['draw', 'Draw on', 'Undraw'],
];
/** The ins and outs clip kind `kind` can have. */
export const animsFor = (kind) =>
  ANIMS.filter(
    ([v]) =>
      ((v !== 'type' && v !== 'count') || kind === 'text') &&
      (v !== 'draw' || kind === 'shape' || kind === 'group'),
  );
// While it shows, round and round: [type, name, one round (s)].
export const LOOPS = [
  ['pulse', 'Pulse', 1],
  ['float', 'Float', 2.4],
  ['wiggle', 'Wiggle', 0.6],
  ['bounce', 'Bounce', 0.8],
  ['spin', 'Spin', 2],
  ['blink', 'Blink', 0.9],
  ['shake', 'Shake', 0.16],
];
// The sides a Wipe uncovers it from (`from`): [value, in, out].
export const WIPES = [
  ['left', 'From the left', 'To the left'],
  ['right', 'From the right', 'To the right'],
  ['top', 'From the top', 'To the top'],
  ['bottom', 'From the bottom', 'To the bottom'],
  ['middle', 'From the middle', 'To the middle'],
];
// What plays one after another: words' lines, words or letters; a
// group's layers.
export const TEXT_UNITS = [
  ['all', 'All at once'],
  ['line', 'By line'],
  ['word', 'By word'],
  ['letter', 'By letter'],
];
export const GROUP_UNITS = [
  ['all', 'Together'],
  ['layer', 'By layer'],
];
export const ORDERS = [
  ['first', 'First to last'],
  ['last', 'Last to first'],
  ['middle', 'From the middle'],
  ['random', 'Random'],
];
const BY = ['all', 'line', 'word', 'letter', 'layer'];
export const ANIMS_MAX = 12;
// An in's or out's ease when it's left out (as they've always moved).
const IN_EASE = {
  pop: 'spring',
  type: 'linear',
  wipe: 'inOut',
  draw: 'inOut',
  spin: 'spring',
  count: 'out',
};
const OUT_EASE = { type: 'linear', wipe: 'inOut', draw: 'inOut', count: 'in' };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r3 = (n) => Math.round(n * 1000) / 1000;
const num = (v, a, b, d) =>
  Number.isFinite(+v) && v !== null && v !== '' ? clamp(+v, a, b) : d;

/** Animation `a` as it's kept: a known style, its numbers in range, what's
    as it would be anyway left out; or null. */
export function normAnim(a) {
  if (!a || typeof a !== 'object') return null;
  const k = ['in', 'loop', 'out'].includes(a.k) ? a.k : 'in';
  const known =
    k === 'loop'
      ? LOOPS.some(([v]) => v === a.type)
      : ANIMS.some(([v]) => v === a.type);
  if (!known) return null;
  const out = {
    k,
    type: a.type,
    dur: r3(num(a.dur, 0.05, 60, k === 'loop' ? loopDur(a.type) : 0.5)),
  };
  const at = num(a.at, 0, 3600, 0);
  if (at > 0) out.at = r3(at);
  if (BY.includes(a.by) && a.by !== 'all') {
    out.by = a.by;
    out.gap = r3(
      num(
        a.gap,
        0,
        10,
        a.by === 'letter' ? 0.03 : a.by === 'word' ? 0.08 : 0.15,
      ),
    );
    if (['last', 'middle', 'random'].includes(a.order)) out.order = a.order;
    if (a.by === 'letter' && a.spaces) out.spaces = true;
  }
  if (a.type === 'type' && a.k !== 'out' && a.caret) out.caret = true;
  const e = a.ease && normalEase(a.ease);
  if (e) out.ease = e;
  const amt = num(a.amt, 0, 10, 1);
  if (amt !== 1) out.amt = r3(amt);
  if (k === 'loop') {
    const n = Math.round(num(a.n, 0, 1000, 0));
    if (n > 0) out.n = n;
    const ph = num(a.ph, 0, 0.999, 0);
    if (ph > 0) out.ph = r3(ph);
  } else {
    if (a.fade === false && FADES.includes(a.type)) out.fade = false;
    if (MASKS.includes(a.type) && a.mask != null && a.mask !== false)
      out.mask = r3(num(a.mask === true ? 0 : a.mask, 0, 2, 0));
    if (
      a.type === 'wipe' &&
      a.from !== 'left' &&
      WIPES.some(([v]) => v === a.from)
    )
      out.from = a.from;
  }
  return out;
}
export const loopDur = (type) => LOOPS.find(([v]) => v === type)?.[2] ?? 1;
/** Animations `list` as a clip keeps them: known ones, ins first, then
    loops, then outs, each in the order given. */
export function normAnims(list) {
  if (!Array.isArray(list)) return [];
  const all = list.map(normAnim).filter(Boolean).slice(0, ANIMS_MAX);
  return [
    ...all.filter((a) => a.k === 'in'),
    ...all.filter((a) => a.k === 'loop'),
    ...all.filter((a) => a.k === 'out'),
  ];
}

/** Every animation clip `c` has, in order: its simple in and out
    (`anIn`, `anOut`) with its `anims`. */
export function animsOf(c) {
  const list = normAnims(c?.anims);
  if (c?.anIn && ANIMS.some(([v]) => v === c.anIn)) {
    const i = list.findIndex((a) => a.k === 'in');
    const a = { k: 'in', type: c.anIn, dur: c.anInDur ?? 0.5 };
    if (i >= 0) list[i] = { ...list[i], ...a };
    else list.unshift(a);
  }
  if (c?.anOut && ANIMS.some(([v]) => v === c.anOut)) {
    const i = list.findLastIndex((a) => a.k === 'out');
    const a = { k: 'out', type: c.anOut, dur: c.anOutDur ?? 0.5 };
    if (i >= 0) list[i] = { ...list[i], ...a };
    else list.push(a);
  }
  return list;
}
// Whether animation `a` is only a style and a length (an `anIn` can hold it).
const plain = (a) =>
  Object.keys(a).every((k) => k === 'k' || k === 'type' || k === 'dur');
// Styles that fade it as they move, size or blur it (`fade` false: they don't).
export const FADES = [
  'rise',
  'drop',
  'left',
  'right',
  'pop',
  'zoom',
  'spin',
  'blur',
];
// Styles a strength changes.
export const STRONG = [
  'rise',
  'drop',
  'left',
  'right',
  'pop',
  'zoom',
  'spin',
  'blur',
];
// Moves that can come from behind its own edge (`mask`).
export const MASKS = ['rise', 'drop', 'left', 'right'];

/** The fields that give clip `c` animations `list`: one plain in and one
    plain out as `anIn`/`anOut` (as clips have always kept them), more
    than that as `anims`. */
export function withAnims(list) {
  const all = normAnims(list);
  const ins = all.filter((a) => a.k === 'in'),
    outs = all.filter((a) => a.k === 'out');
  const simple =
    all.length === ins.length + outs.length &&
    ins.length <= 1 &&
    outs.length <= 1 &&
    all.every(plain);
  const none = {
    anIn: undefined,
    anInDur: undefined,
    anOut: undefined,
    anOutDur: undefined,
    anims: undefined,
  };
  if (!simple) return { ...none, anims: all };
  return {
    ...none,
    ...(ins[0] ? { anIn: ins[0].type, anInDur: ins[0].dur } : {}),
    ...(outs[0] ? { anOut: outs[0].type, anOutDur: outs[0].dur } : {}),
  };
}

/** How far into clip `c` (seconds) its last in has finished, the whole
    of it when it's played one by one in `n` parts. */
export function inEnd(c, n = 1) {
  let end = 0;
  for (const a of animsOf(c))
    if (a.k === 'in')
      end = Math.max(
        end,
        (a.at || 0) + a.dur + (a.by ? (n - 1) * (a.gap || 0) : 0),
      );
  return end;
}
/** How long before clip `c`'s end its first out starts. */
export function outStart(c, n = 1) {
  let most = 0;
  for (const a of animsOf(c))
    if (a.k === 'out')
      most = Math.max(
        most,
        (a.at || 0) + a.dur + (a.by ? (n - 1) * (a.gap || 0) : 0),
      );
  return most;
}

// A style's look a share `q` of the way shown (0 gone, 1 as it is), going
// out (`out`), `k` strong (1 as made), fading or not (`fade`): opacity, a
// move (`dx`, `dy`: 1 is the style's whole way), size, turn, blur (frame
// pixels), how much is uncovered (from its side, `masked` below), and of
// words, how many letters and how far their numbers have counted; of a
// shape, how much is drawn.
function look(type, q, out, k = 1, fade = true) {
  const r = 1 - q;
  const op = (v) => (fade ? v : 1);
  switch (type) {
    case 'fade':
      return { op: q };
    case 'rise':
      return { op: op(q), dy: (out ? -r : r) * k };
    case 'drop':
      return { op: op(q), dy: (out ? r : -r) * k };
    case 'left':
      return { op: op(q), dx: -r * k };
    case 'right':
      return { op: op(q), dx: r * k };
    case 'pop':
      return { op: op(clamp(q * 2, 0, 1)), s: 1 - 0.4 * r * k };
    case 'zoom':
      return { op: op(q), s: 1 + 0.25 * r * k };
    case 'spin':
      return {
        op: op(clamp(q * 1.5, 0, 1)),
        s: 1 - 0.5 * r * k,
        rot: (out ? r : -r) * 120 * k,
      };
    case 'blur':
      return { op: op(q), blur: r * 36 * k };
    case 'wipe':
      return { reveal: q };
    case 'type':
      return { chars: q };
    case 'count':
      return { count: q };
    case 'draw':
      return { draw: q };
    default:
      return null;
  }
}
// A loop's look `ph` rounds in, `amt` strong.
function loopLook(type, ph, amt) {
  const w = Math.PI * 2 * ph;
  switch (type) {
    case 'pulse':
      return { s: 1 + 0.08 * amt * (1 - Math.cos(w)) * 0.5 };
    case 'float':
      return { dy: -Math.sin(w) * 0.35 * amt };
    case 'wiggle':
      return { rot: Math.sin(w) * 6 * amt };
    case 'bounce':
      return { dy: -Math.abs(Math.sin(Math.PI * ph)) * 0.6 * amt };
    case 'spin':
      return { rot: 360 * ph * (amt || 1) };
    case 'blink':
      return { op: 1 - Math.min(1, 0.8 * amt) * (1 - Math.cos(w)) * 0.5 };
    case 'shake':
      return { dx: Math.sin(w) * 0.12 * amt };
    default:
      return null;
  }
}

/** Unit `i`'s place in order `order` of `n` (0 plays first). */
export function orderOf(i, n, order, seed = 0) {
  if (order === 'last') return n - 1 - i;
  if (order === 'middle') return Math.round(Math.abs(i - (n - 1) / 2) * 2) >> 1;
  if (order === 'random') return shuffled(n, seed)[i];
  return i;
}
// A shuffle of 0…n−1 that's the same each time (`seed`).
const shuffles = new Map();
function shuffled(n, seed) {
  const id = n + ':' + seed;
  let s = shuffles.get(id);
  if (s) return s;
  s = Array.from({ length: n }, (_, i) => i);
  let h = (seed * 2654435761 + n * 40503) >>> 0 || 1;
  for (let i = n - 1; i > 0; i--) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    h >>>= 0;
    const j = h % (i + 1);
    [s[i], s[j]] = [s[j], s[i]];
  }
  if (shuffles.size > 200) shuffles.clear();
  shuffles.set(id, s);
  return s;
}

/** How animation `a` looks `lt` seconds into a clip `dur` long, for part
    `j` (its place in order) of `n`: a look (as look()'s), or null when it
    changes nothing then. */
export function animLook(a, lt, dur, j = 0, n = 1) {
  const gap = a.by ? a.gap || 0 : 0;
  if (a.k === 'loop') {
    const start = (a.at || 0) + j * gap;
    const ph = (lt - start) / Math.max(a.dur, 0.01);
    if (lt < start || (a.n && ph >= a.n))
      return a.ph ? loopLook(a.type, a.ph, a.amt ?? 1) : null;
    return loopLook(a.type, ph + (a.ph || 0), a.amt ?? 1);
  }
  if (a.k === 'in') {
    const start = (a.at || 0) + j * gap;
    const raw = clamp((lt - start) / Math.max(a.dur, 1e-3), 0, 1);
    if (raw >= 1) return null;
    const e = a.ease ? easeFn(a.ease) : easeOf(IN_EASE[a.type] || 'out');
    return masked(a, look(a.type, e(raw), false, a.amt ?? 1, a.fade !== false));
  }
  // Out: the last part ends `at` before the clip does.
  const end = dur - (a.at || 0) - (n - 1 - j) * gap;
  const start = end - a.dur;
  if (lt <= start) return null;
  const raw = clamp((lt - start) / Math.max(a.dur, 1e-3), 0, 1);
  const e = a.ease ? easeFn(a.ease) : easeOf(OUT_EASE[a.type] || 'in');
  return masked(
    a,
    look(a.type, 1 - e(raw), true, a.amt ?? 1, a.fade !== false),
  );
}
// Look `m` of a move from behind its own edge, or of a Wipe from another
// side, saying so.
const masked = (a, m) =>
  !m
    ? m
    : a.mask != null && MASKS.includes(a.type)
      ? { ...m, mask: a.mask }
      : a.from && a.type === 'wipe'
        ? { ...m, from: a.from }
        : m;

/** What a Wipe from side `from` (WIPES) has uncovered a share `q` of the
    way: [x0, y0, x1, y1], shares of its box's width and height. */
export function wipeBox(from, q) {
  const v = clamp(q, 0, 1);
  if (from === 'right') return [1 - v, 0, 1, 1];
  if (from === 'top') return [0, 0, 1, v];
  if (from === 'bottom') return [0, 1 - v, 1, 1];
  if (from === 'middle')
    return [0.5 - v / 2, 0.5 - v / 2, 0.5 + v / 2, 0.5 + v / 2];
  return [0, 0, v, 1];
}
/** What two wipes leave uncovered between them (either may be none). */
export const wipesBoth = (a, b) =>
  !a
    ? b
    : !b
      ? a
      : [
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          Math.min(a[2], b[2]),
          Math.min(a[3], b[3]),
        ];
/** The part of box `x`, `y`, `w`, `h` pose `p`'s wipes leave uncovered
    (its `wipe`, else as far as it's `reveal`ed from the left), as the
    same. */
export function wipeRect(p, x, y, w, h) {
  const [a, b, c, d] = p.wipe || [0, 0, p.reveal ?? 1, 1];
  return [x + w * a, y + h * b, w * Math.max(0, c - a), h * Math.max(0, d - b)];
}

/** Looks `m` added onto pose `p` (`{ op, x, y, s, rot, blur, reveal,
    wipe, chars, count, draw }`), a move of 1 being `wx`, `wy` frame pixels; a
    move from behind its edge as `mask` (its room) and `mx`, `my` (how far
    it's moved from where it settles). */
export function addLook(p, m, wx, wy) {
  if (!m) return p;
  if (m.op != null) p.op *= m.op;
  if (m.dx) p.x += m.dx * wx;
  if (m.dy) p.y += m.dy * wy;
  if (m.mask != null) {
    p.mask = Math.max(p.mask ?? 0, m.mask);
    p.mx = (p.mx || 0) + (m.dx || 0) * wx;
    p.my = (p.my || 0) + (m.dy || 0) * wy;
  }
  if (m.s != null) p.s *= m.s;
  if (m.rot) p.rot += m.rot;
  if (m.blur) p.blur += m.blur;
  if (m.reveal != null) {
    p.reveal = Math.min(p.reveal, m.reveal);
    p.wipe = wipesBoth(p.wipe, wipeBox(m.from, m.reveal));
  }
  if (m.chars != null) p.chars = Math.min(p.chars, m.chars);
  if (m.count != null) p.count = Math.min(p.count ?? 1, m.count);
  if (m.draw != null) p.draw = Math.min(p.draw, m.draw);
  return p;
}

// A number in words: digits with their thousands marks and decimals.
const NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
/** Words `text` with each number in them a share `q` of the way up from
    0 (a count up): its thousands marks and decimals as it writes them, so
    "7,000+" is "3,500+" halfway. */
export function countText(text, q) {
  const s = String(text ?? '');
  if (!(q < 1)) return s;
  const k = Math.max(0, q);
  return s.replace(NUMBER, (n) => {
    const marks = n.includes(',');
    const dec = (n.split('.')[1] || '').length;
    const v = parseFloat(n.replace(/,/g, '')) * k;
    const fixed = v.toFixed(dec);
    if (!marks) return fixed;
    const [int, frac] = fixed.split('.');
    return int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac : '');
  });
}

/** A short name for animation `a` ("Rise by word"). */
export function animName(a) {
  const name =
    a.k === 'loop'
      ? LOOPS.find(([v]) => v === a.type)?.[1]
      : ANIMS.find(([v]) => v === a.type)?.[a.k === 'out' ? 2 : 1];
  const by =
    a.by && a.by !== 'all'
      ? ' ' +
        [...TEXT_UNITS, ...GROUP_UNITS]
          .find(([v]) => v === a.by)?.[1]
          .toLowerCase()
      : '';
  const side =
    a.type === 'wipe' && a.from && a.k !== 'loop'
      ? ' ' +
        (
          WIPES.find(([v]) => v === a.from)?.[a.k === 'out' ? 2 : 1] || ''
        ).toLowerCase()
      : '';
  return (name || a.type) + side + by;
}
