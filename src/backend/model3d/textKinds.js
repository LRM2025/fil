/* Text animations (pure: the server checks the agent's with it; textAnim.js
   plays them). A text part's letters come in one by one, a word or a line
   at a time: typed on, faded up, risen from under their line, popped,
   waved, out of a blur, scrambled through other letters, or (numbers)
   counted up. Each unit (a letter, word or line) starts `stagger` seconds
   after the one before it in its order (from the start, the end, the
   middle out, or at random), `delay` seconds in, and takes `duration`,
   eased. It plays when the scene opens (play 'start'), or waits, hidden,
   for an interaction's Animate text action or a block on a scene
   timeline (play 'wait'); out plays it backward.

   fil.texts: { <part id>: { style, by, order, duration, stagger, delay,
   ease, play, loop, from, data } }: `data` is the text's letters as its
   part was made (textData in shapes.js: where each letter sits, its word
   and line, and the outline of each glyph it uses), so the letters can be
   made again wherever it plays, without its font. */

import { normalCurve } from './curves.js';
import { easeAt, STATE_EASES } from './states.js';

export const TEXT_STYLES = {
  type: {
    label: 'Type on',
    by: 'letter',
    duration: 0.05,
    stagger: 0.06,
    ease: 'linear',
  },
  fade: {
    label: 'Fade up',
    by: 'letter',
    duration: 0.6,
    stagger: 0.035,
    ease: 'out',
  },
  rise: {
    label: 'Rise',
    by: 'word',
    duration: 0.7,
    stagger: 0.08,
    ease: 'out',
  },
  pop: {
    label: 'Pop',
    by: 'letter',
    duration: 0.45,
    stagger: 0.035,
    ease: 'back',
  },
  wave: {
    label: 'Wave',
    by: 'letter',
    duration: 0.7,
    stagger: 0.05,
    ease: 'ease',
    loop: true,
  },
  blur: {
    label: 'Blur in',
    by: 'word',
    duration: 0.8,
    stagger: 0.08,
    ease: 'out',
  },
  scramble: {
    label: 'Scramble',
    by: 'letter',
    duration: 0.5,
    stagger: 0.04,
    ease: 'linear',
  },
  count: {
    label: 'Count up',
    by: 'letter',
    duration: 1.6,
    stagger: 0,
    ease: 'out',
  },
};
export const TEXT_BY = { letter: 'Letter', word: 'Word', line: 'Line' };
export const TEXT_ORDERS = {
  start: 'From the start',
  end: 'From the end',
  middle: 'From the middle',
  random: 'At random',
};
export const TEXT_PLAYS = { start: 'At the start', wait: 'When asked' };
/** What an Animate text action (or a timeline block) does: in, or out (backward). */
export const TEXT_MODES = { in: 'In', out: 'Out' };
export const TEXT_EASES = STATE_EASES;
export const ANIMATED_TEXTS_MOST = 40;
// Glyphs a scramble flickers through beside the text's own.
export const SCRAMBLE_GLYPHS = '#%&*+?@$/<>=';
export const DIGITS = '0123456789';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi, d) =>
  finite(Number(v)) && v !== null && v !== ''
    ? Math.min(hi, Math.max(lo, Number(v)))
    : d;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** A text animation as kept (null when it isn't one), from what's given
    over what it had (`was`); a new style starts from that style's own
    settings unless they're given. `data` is kept as it is. */
export function normalTextAnim(raw, was = null) {
  if (!raw || typeof raw !== 'object') return null;
  const style = Object.hasOwn(TEXT_STYLES, raw.style) ? raw.style : was?.style;
  if (!style) return null;
  const own = TEXT_STYLES[style];
  // Another style: its own feel, unless what's asked says otherwise.
  const base =
    was && was.style === style
      ? was
      : {
          ...own,
          loop: !!own.loop,
          order: 'start',
          delay: 0,
          play: was?.play || 'start',
          from: 0,
          data: was?.data,
        };
  const pick = (k) => (Object.hasOwn(raw, k) ? raw[k] : base[k]);
  const ease = pick('ease');
  return {
    style,
    by: Object.hasOwn(TEXT_BY, pick('by')) ? pick('by') : own.by,
    order: Object.hasOwn(TEXT_ORDERS, pick('order')) ? pick('order') : 'start',
    duration: r3(clamp(pick('duration'), 0.01, 10, own.duration)),
    stagger: r3(clamp(pick('stagger'), 0, 2, own.stagger)),
    delay: r3(clamp(pick('delay'), 0, 10, 0)),
    ease: Object.hasOwn(STATE_EASES, ease)
      ? ease
      : normalCurve(ease) || own.ease,
    play: Object.hasOwn(TEXT_PLAYS, pick('play')) ? pick('play') : 'start',
    loop: !!pick('loop'),
    from: r3(clamp(pick('from'), -1e9, 1e9, 0)),
    ...(pick('data') && typeof pick('data') === 'object'
      ? { data: pick('data') }
      : {}),
  };
}

/** Model `root`'s text animations ({ part id: animation }), those right. */
export function textsOf(root) {
  const raw = root?.userData?.fil?.texts;
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [id, a] of Object.entries(raw)) {
    const n = normalTextAnim(a);
    if (n) out[id] = n;
  }
  return out;
}

/** Each letter's unit (its letter, word or line, numbered from 0) and how
    many units there are. `letters`: [[ch, x, y, word, line, ha], …]. */
export function unitsOf(letters, by) {
  const k = by === 'word' ? 3 : by === 'line' ? 4 : -1;
  const ids = letters.map((l, i) => (k < 0 ? i : l[k]));
  // Numbered in order, gaps closed (a line of spaces has no letters).
  const seen = new Map();
  for (const u of ids) if (!seen.has(u)) seen.set(u, seen.size);
  return { unit: ids.map((u) => seen.get(u)), count: seen.size };
}

/** A small, steady shuffle of 0…n-1 (the same every time it plays). */
function shuffled(n) {
  const out = Array.from({ length: n }, (_, i) => i);
  let s = 2654435761 % 4294967296;
  for (let i = n - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
/** Each unit's turn (0 first) in order `order`, of `n`. */
export function ranksOf(n, order) {
  if (order === 'end') return Array.from({ length: n }, (_, i) => n - 1 - i);
  if (order === 'middle')
    return Array.from({ length: n }, (_, i) =>
      Math.round(Math.abs(i - (n - 1) / 2) - (n % 2 ? 0 : 0.5)),
    );
  if (order === 'random') {
    const s = shuffled(n);
    const out = new Array(n);
    s.forEach((u, turn) => (out[u] = turn));
    return out;
  }
  return Array.from({ length: n }, (_, i) => i);
}

/** How long animation `a` takes over `units` units (a count, all at once). */
export function textLength(a, units = 1) {
  if (!a) return 0;
  if (a.style === 'count') return r3(a.delay + a.duration);
  const n = Math.max(1, units);
  const last = Math.max(...ranksOf(n, a.order));
  return r3(a.delay + a.stagger * last + a.duration);
}
/** Animation `a`'s length for its text (its data's letters). */
export function textAnimLength(a) {
  const letters = a?.data?.letters || [];
  return textLength(a, unitsOf(letters, a?.by).count || 1);
}

/** How far unit `rank` is through animation `a` at `t` seconds in:
    { p (0–1, as time goes), e (eased) }. */
export function unitAt(a, rank, t) {
  const start = a.delay + (a.style === 'count' ? 0 : a.stagger * rank);
  const p = Math.min(1, Math.max(0, (t - start) / Math.max(0.01, a.duration)));
  return { p, e: p >= 1 ? 1 : p <= 0 ? 0 : easeAt(a.ease, p) };
}

/* Numbers, for Count up: each run of digits (with the , and . between
   them) counts from `from` to what it says, as many decimals as it has,
   grouped as it is, the ones place staying put. */

/** The numbers in `chars` (a letter a character): [{ start, end (the
    letters it spans), value, decimals, group (',' or '') }]. */
export function numbersIn(chars) {
  const out = [];
  let i = 0;
  while (i < chars.length) {
    if (!/\d/.test(chars[i])) {
      i++;
      continue;
    }
    let j = i;
    while (
      j + 1 < chars.length &&
      (/\d/.test(chars[j + 1]) ||
        (/[,.]/.test(chars[j + 1]) && /\d/.test(chars[j + 2] || '')))
    )
      j++;
    const text = chars.slice(i, j + 1).join('');
    const dot = text.lastIndexOf('.');
    const decimals = dot >= 0 ? text.length - dot - 1 : 0;
    const value = Number(text.replace(/,/g, ''));
    out.push({
      start: i,
      end: j,
      value: finite(value) ? value : 0,
      decimals,
      group: text.includes(',') ? ',' : '',
    });
    i = j + 1;
  }
  return out;
}
/** Number `n` written as `like` (numbersIn's) writes its own. */
export function writeNumber(n, like) {
  const neg = n < 0;
  const fixed = Math.abs(n).toFixed(like.decimals);
  let [whole, part] = fixed.split('.');
  if (like.group) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, like.group);
  return (neg ? '-' : '') + whole + (part !== undefined ? '.' + part : '');
}

/** Animation `a` in words, for the agent and the Interactions panel. */
export function textAnimWords(a) {
  if (!a) return 'none';
  const style = TEXT_STYLES[a.style]?.label || a.style;
  const by =
    a.style === 'count'
      ? ''
      : ` by ${a.by}${a.order !== 'start' ? `, ${TEXT_ORDERS[a.order].toLowerCase()}` : ''}, ${a.stagger} s apart`;
  return `${style}${by}, ${a.duration} s each, ${a.ease}${a.delay ? `, after ${a.delay} s` : ''}${a.loop ? ', over and over' : ''}${a.style === 'count' ? `, from ${a.from}` : ''}; ${a.play === 'start' ? 'plays as the scene opens' : 'waits for an interaction or a timeline'}`;
}

/** What the agent is told text animations are (server/model3dChat.js). */
export function textAnimRules() {
  return `styles ${Object.entries(TEXT_STYLES)
    .map(([k, s]) => `${k} (${s.label})`)
    .join(
      ', ',
    )}; by ${Object.keys(TEXT_BY).join('|')}; order ${Object.keys(TEXT_ORDERS).join('|')}; duration 0.01–10 s a unit; stagger 0–2 s between units; delay 0–10 s; ease ${Object.keys(STATE_EASES).join('|')} or a cubic-bezier(); play start (as the scene opens) | wait (hidden till an Animate text action or a timeline block plays it); loop true plays it over and over; from (count only) the number it counts from`;
}
