import {
  MOTION,
  formatKeys,
  formatMotion,
  motionAt,
  motionLabel,
  parseKeys,
  parseMotion,
  resolveMotion,
} from '../motion.js';
import { nameOf } from './designDoc.js';

/* The Design tab's motion timeline: every layer's motion on a page as rows
   on one clock, what each row's bar spans, and the values a dragged bar
   leaves. Time's rows run in seconds, each from the moment that starts it
   (the page opening, the layer coming into view, the pointer); Scroll's along
   a layer's pass, 0 coming in at the bottom, 1 leaving at the top, as
   the page itself plays them (motion.js). Pure. */

const ID = 'data-fil-id';
const ROUND = 100;
// A bar's shortest, and what a dragged time lands on.
export const MIN_SECONDS = 0.05;
export const GRID_SECONDS = 0.05;

const round = (n) => Math.round(n * ROUND) / ROUND;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

/** The groups rows sit in, in the order they're shown. */
export const TIME_GROUPS = [
  { key: 'load', label: 'As the page opens' },
  { key: 'view', label: 'As it comes into view' },
  { key: 'pointer', label: 'On hover and press' },
  { key: 'loop', label: 'Looping' },
];

// How many pieces a text's words move as: for `lines` a guess, as where its
// lines break is the page's.
function piecesOf(words, s) {
  const text = String(words || '').trim();
  if (s.by === 'words')
    return Math.max(1, text.split(/\s+/).filter(Boolean).length);
  if (s.by === 'lines') return Math.max(1, Math.ceil(text.length / 36));
  return Math.max(1, [...text].filter((c) => /\S/.test(c)).length);
}

/** What a row's bar spans, in seconds: `start`, `head` (one piece's move, or
    one round of a loop) and `end`, with its last piece's stagger. */
export function barOf(kind, s, pieces = 1) {
  if (kind === 'hover' || kind === 'press')
    return { start: 0, head: s.duration, end: s.duration };
  if (kind === 'loop')
    return { start: s.delay, head: s.duration, end: s.delay + s.duration };
  if (kind === 'words' && s.by === 'type')
    return { start: s.delay, head: 0, end: s.delay + pieces * s.stagger };
  if (kind === 'words' && (s.by === 'scramble' || s.by === 'count'))
    return { start: s.delay, head: s.duration, end: s.delay + s.duration };
  return {
    start: s.delay,
    head: s.duration,
    end: s.delay + s.duration + Math.max(0, pieces - 1) * (s.stagger || 0),
  };
}

/** What a bar's edges can change: a body that moves its delay, an edge for
    how long one piece takes, and one for the stagger between pieces. */
export function handlesOf(kind, s, pieces = 1) {
  const typed = kind === 'words' && s.by === 'type';
  const whole = kind === 'words' && (s.by === 'scramble' || s.by === 'count');
  return {
    delay: kind !== 'hover' && kind !== 'press',
    duration: !typed,
    stagger:
      typed ||
      (!whole &&
        kind !== 'hover' &&
        kind !== 'press' &&
        kind !== 'loop' &&
        pieces > 1 &&
        s.stagger > 0),
  };
}

// A row as `value` has it, where `place` is { kids, text }.
function rowOf(base, kind, value, place) {
  const s = resolveMotion(kind, value);
  const row = {
    ...base,
    key: `${base.id}:${kind}`,
    kind,
    value,
    label: motionLabel(kind, value),
    s,
    place,
  };
  // A text lit by the scroll follows it, as a scroll effect does.
  if (kind === 'scroll' || (kind === 'words' && s.by === 'read'))
    return { ...row, keys: s.mode === 'keys' ? parseKeys(s.keys) : null };
  row.pieces = Math.max(
    1,
    kind === 'appear'
      ? s.stagger > 0
        ? place.kids
        : 1
      : kind === 'words'
        ? piecesOf(place.text, s)
        : 1,
  );
  row.bar = barOf(kind, s, row.pieces);
  row.handles = handlesOf(kind, s, row.pieces);
  row.group =
    kind === 'loop'
      ? 'loop'
      : kind === 'hover' || kind === 'press'
        ? 'pointer'
        : s.trigger === 'load'
          ? 'load'
          : 'view';
  return row;
}

/** `row` with `value` in place of its own, while a drag hasn't been written. */
export const rowWith = (row, value) =>
  rowOf({ id: row.id, name: row.name }, row.kind, value, row.place);

/** The rows of `layers` ({ id, name, get(attribute), kids, text }) at `bp`:
    { time, scroll }, each row { key, id, kind, name, value, label, group, bar,
    handles, pieces, s, keys }. A layer has a row for each kind of its motion. */
export function rowsOfLayers(layers, bp = 'base') {
  const time = [],
    scroll = [];
  for (const l of layers || [])
    for (const kind of Object.keys(MOTION)) {
      const { value } = motionAt(l.get, kind, bp);
      if (value == null || value.trim().toLowerCase() === 'none') continue;
      const row = rowOf({ id: l.id, name: l.name }, kind, value, {
        kids: l.kids || 0,
        text: l.text || '',
      });
      (row.bar ? time : scroll).push(row);
    }
  return { time, scroll };
}

/** The rows of what's under `root`, a page's body. */
export function motionRows(root, bp = 'base') {
  if (!root?.querySelectorAll) return { time: [], scroll: [] };
  const layers = [...root.querySelectorAll('*')]
    .filter(
      (el) =>
        el.hasAttribute(ID) &&
        el.getAttributeNames().some((n) => n.startsWith('data-fil-')),
    )
    .map((el) => ({
      id: el.getAttribute(ID),
      name: nameOf(el),
      get: (n) => el.getAttribute(n),
      kids: el.children.length,
      text: el.textContent,
    }));
  return rowsOfLayers(layers, bp);
}

/** How long the ruler runs: past the last bar, and never under two seconds. */
export function rulerSeconds(rows) {
  const last = (rows || []).reduce((m, r) => Math.max(m, r.bar?.end || 0), 0);
  return Math.max(2, Math.ceil((last + 0.25) * 2) / 2);
}

/** `value` with `change` ({ delay, duration, stagger }, seconds) in it: its
    preset and the rest stay, and it's never turned off by the change. */
export function retimed(kind, value, change) {
  const { preset, own } = parseMotion(kind, value);
  const next = { ...own };
  for (const [key, v] of Object.entries(change))
    next[key] = round(Math.max(key === 'duration' ? MIN_SECONDS : 0, v));
  const out = formatMotion(kind, preset, next);
  return out === 'none' ? `delay: ${next.delay ?? 0}` : out;
}

/** `value`'s keyframe `i` moved to `at` (0–1), kept between its neighbours. */
export function movedKey(value, i, at) {
  const { preset, own } = parseMotion('scroll', value);
  const keys = parseKeys(own.keys);
  if (!keys[i]) return value;
  const low = i > 0 ? keys[i - 1].at + 0.01 : 0;
  const high = i < keys.length - 1 ? keys[i + 1].at - 0.01 : 1;
  keys[i] = { ...keys[i], at: round(clamp(at, low, high)) };
  return formatMotion('scroll', preset, { ...own, keys: formatKeys(keys) });
}

/** Where a dragged time lands: on one of `edges` within `near` seconds (it
    gets that edge too, for a guide), else on the grid. */
export function snapped(t, edges = [], near = 0) {
  let best = null;
  for (const e of edges)
    if (
      Math.abs(e - t) <= near &&
      (best == null || Math.abs(e - t) < Math.abs(best - t))
    )
      best = e;
  if (best != null) return { t: round(best), edge: best };
  return { t: round(Math.round(t / GRID_SECONDS) * GRID_SECONDS), edge: null };
}

/** Every other bar's edges, what a dragged time snaps to. */
export const edgesOf = (rows, key) => [
  0,
  ...(rows || [])
    .filter((r) => r.key !== key && r.bar)
    .flatMap((r) => [r.bar.start, r.bar.end]),
];

/** The ruler's marks over `seconds` at `width` px: a step whose labels fit,
    and a tick halfway between them. { at, label }, label null for a tick. */
export function rulerMarks(seconds, width) {
  const per = width > 0 ? width / seconds : 100;
  const step =
    [0.1, 0.25, 0.5, 1, 2, 5, 10, 30].find((x) => x * per >= 56) || 60;
  const marks = [];
  const n = Math.floor(seconds / (step / 2) + 1e-6);
  for (let i = 0; i <= n; i++) {
    const at = round((i * step) / 2);
    marks.push({ at, label: i % 2 === 0 ? secondsLabel(at) : null });
  }
  return marks;
}

/** A time as the ruler and the readout write it: 0 s, 0.25 s, 1.5 s. */
export const secondsLabel = (t) => `${round(t)} s`;
