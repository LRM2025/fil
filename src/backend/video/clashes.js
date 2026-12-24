import * as E from './edit.js';

/* Two people changing one field of a video edit at once. The later save keeps
   its value (edit.js mergeEdits), and whoever's value it went over is told, once,
   with a way to put theirs back. Only the tab that puts the two together knows
   they were made without seeing each other, so its save says which fields, on the
   node beside the timeline (`clash`, a few receipts { id, to, paths }). Whoever
   it's for looks at each once, as the row comes in: it counts only if what's here
   was theirs, changed a moment ago, and what came in is something else. So it's
   not the same value set twice, not an agent they asked for (no receipt: same
   person), not something they changed long ago. */

// A receipt's fields, at most.
const MAX_PATHS = 24;
// Receipts kept on the node: a tab holding a drag takes in a few saves at once.
const KEPT = 3;
// A person's own change counts for this long.
export const MINE_MS = 2 * 60000;
// Saves in a row settle for this long before anything's said, at most HOLD_MS.
const SETTLE_MS = 1200;
const HOLD_MS = 5000;
// Said once for a field, for as long as its clashes keep coming this often.
const AGAIN_MS = 20000;
// How long it stays up to press.
export const SAY_MS = 10000;
// What's looked at in the undo steps for what went under them, at most; how many
// moves are made again in one step.
const LOOKS = 20000;
const MOVES = 32;

const same = (a, b) => E.keptKey(a) === E.keptKey(b);
const byId = (list, id) => (list || []).find((x) => x.id === id);
/** What `path` holds in packed edit `p`. */
export function valueAt(p, path) {
  if (!p) return undefined;
  const [top, id] = path;
  let v;
  let rest;
  if (
    top === 'clips' ||
    top === 'tracks' ||
    top === 'chapters' ||
    top === 'markers'
  ) {
    v = byId(p[top], id);
    rest = path.slice(2);
  } else {
    v = p[top];
    rest = path.slice(1);
  }
  for (const k of rest) v = v == null ? undefined : v[k];
  return v;
}
// `o` with `path` in it holding `v`.
function setIn(o, path, v) {
  if (!path.length) return v;
  const [k, ...rest] = path;
  const out = { ...(o || {}) };
  const next = setIn(out[k], rest, v);
  if (next === undefined) delete out[k];
  else out[k] = next;
  return out;
}
/** Edit `e` with what `path` holds put back to `value`, as a person would: a
    scene's length pulls the story with it, a clip goes in where there's room, and
    `value` undefined on a whole clip takes it out. */
export function putBack(e, path, value) {
  const [top, id] = path;
  if (top === 'clips') {
    const c = E.clipOf(e, id);
    if (path.length === 2) {
      if (value === undefined)
        return c ? E.removeClips(e, [id], { ripple: 'scenes' }) : e;
      if (c) {
        // (Where it is here, at the length it has there, the story following.)
        const out =
          value.dur > 0 && value.dur !== c.dur
            ? E.trimStory(e, id, 'end', c.at + value.dur)
            : e;
        const now = E.clipOf(out, id);
        return {
          ...out,
          clips: out.clips.map((x) =>
            x.id === id
              ? { ...value, at: now.at, dur: now.dur, track: now.track }
              : x,
          ),
        };
      }
      if (E.isScene(value))
        return E.insertScenes(
          { ...e, clips: [...e.clips, value] },
          [id],
          value.at,
          {},
          { fresh: true },
        );
      const [x, lane] = E.laneFor(
        e,
        value.kind,
        value.at,
        value.dur,
        value.track,
      );
      return { ...x, clips: [...x.clips, { ...value, track: lane }] };
    }
    if (!c) return e;
    if (path.length === 3 && path[2] === 'dur' && value > 0)
      return E.trimStory(e, id, 'end', c.at + value);
    if (path.length === 3 && path[2] === 'at' && Number.isFinite(value))
      return E.moveClips(e, [id], value - c.at);
    return {
      ...e,
      clips: e.clips.map((x) =>
        x.id === id ? setIn(x, path.slice(2), value) : x,
      ),
    };
  }
  if (top === 'tracks' || top === 'chapters' || top === 'markers') {
    if (!byId(e[top], id)) return e;
    return {
      ...e,
      [top]: e[top].map((x) =>
        x.id === id ? setIn(x, path.slice(2), value) : x,
      ),
    };
  }
  return setIn(e, path, value);
}
/** Edit `e` with `items` ({ path, mine }) put back. */
export const withMine = (e, items) =>
  [...items]
    .sort((a, b) => (a.path[2] === 'dur') - (b.path[2] === 'dur'))
    .reduce((x, { path, mine }) => putBack(x, path, mine), e);
// A clip's own field, set in a step as it is, or one that moves others.
const movesOthers = (path) =>
  path.length === 2 ||
  (path.length === 3 && (path[2] === 'dur' || path[2] === 'at'));
// A clip it took out stays with what's there.
const comesBack = ({ path, theirs }) =>
  !(path.length === 2 && path[0] === 'clips' && theirs === undefined);
// Whether edit `e` (its clips by id, `by`) holds at `path` what both started from.
function holdsWas(e, by, { path, was }) {
  if (path[0] !== 'clips') return E.sameKept(valueAt(E.packEdit(e), path), was);
  const c = by.get(path[1]);
  return !!c && E.sameKept(valueAt({ clips: [E.packClip(c)] }, path), was);
}
/** What takes `lost` (mergeEdits's) under edit `e`, one of this tab's undo
    steps: where it still holds what both started from, it holds what theirs
    made it, so taking back a change made here brings back what it went over. In
    one pass, however many there are; trims and moves pull others along one at a
    time, so only so many of those. */
export function underStep(e, lost) {
  const by = new Map(e.clips.map((c) => [c.id, c]));
  const here = lost.filter((x) => comesBack(x) && holdsWas(e, by, x));
  if (!here.length) return e;
  const plain = new Map();
  const others = [];
  for (const x of here) {
    if (x.path[0] !== 'clips' || movesOthers(x.path)) others.push(x);
    else
      (plain.get(x.path[1]) || plain.set(x.path[1], []).get(x.path[1])).push(x);
  }
  let out = e;
  if (plain.size)
    out = {
      ...out,
      clips: out.clips.map((c) => {
        const list = plain.get(c.id);
        return list
          ? list.reduce(
              (x, { path, theirs }) => setIn(x, path.slice(2), theirs),
              c,
            )
          : c;
      }),
    };
  for (const { path, theirs } of others.slice(0, MOVES))
    out = putBack(out, path, theirs);
  return out;
}
/** Undo stack `h` (VideoEditor.jsx's hist) with `lost` under it. Once anything has
    come in, undo goes by what each step changed (edit.js stepOver), so only the step
    that changed a field needs to know: the newest that still holds what both started
    from. It looks at so many before it stops: one person's bulk change over another's
    must not hold the page up. */
export function underSteps(h, lost) {
  h.came += 1;
  for (const stack of [h.past, h.future]) {
    let left = lost.filter(comesBack);
    let looks = LOOKS;
    for (let i = stack.length - 1; i >= 0 && left.length && looks > 0; i--) {
      const e = stack[i];
      const by = new Map(e.clips.map((c) => [c.id, c]));
      looks -= left.length;
      const here = new Set(left.filter((x) => holdsWas(e, by, x)));
      if (!here.size) continue;
      const out = underStep(e, [...here]);
      if (out !== e) {
        stack[i] = out;
        const m = h.mate.get(e);
        if (m) h.mate.set(out, m);
      }
      left = left.filter((x) => !here.has(x));
    }
  }
}

/** Receipt for what `lost` went over, for `to`; null when it's nobody to tell. */
export function receiptOf(lost, to) {
  if (!to || !lost.length) return null;
  return {
    id: E.shortId(new Set(), 8),
    to,
    paths: lost.slice(0, MAX_PATHS).map((x) => x.path),
  };
}
/** What a node keeps as `clash`: `list`, its newest few, with `one`. */
export const withReceipt = (list, one) => [
  ...(Array.isArray(list) ? list : []).slice(-(KEPT - 1)),
  one,
];

/** From receipts `list` (each looked at once: `seen`), the fields that were this
    person's (`me`, and `recent(path)`: they changed it a moment ago) and aren't
    what they were: [{ path, mine }], with what they held here (packed `here`)
    against what came in (packed `now`). */
export function lostHere(list, me, seen, here, now, recent) {
  const out = new Map();
  for (const r of Array.isArray(list) ? list : []) {
    if (!r?.id || seen.has(r.id)) continue;
    seen.add(r.id);
    if (!me || r.to !== me || !Array.isArray(r.paths)) continue;
    for (const path of r.paths) {
      if (!Array.isArray(path) || !recent(path)) continue;
      const mine = valueAt(here, path);
      if (!same(mine, valueAt(now, path)))
        out.set(path.join(' '), { path, mine });
    }
  }
  return [...out.values()];
}
/** Whether a change from edit `was` to edit `now` is this person's, noted in
    `at` by clip, or by what else it changed. */
export function noteMine(at, was, now, t = Date.now()) {
  if (!was || was === now) return;
  if (was.clips !== now.clips) {
    const before = new Map(was.clips.map((c) => [c.id, c]));
    for (const c of now.clips)
      if (before.get(c.id) !== c) at.set('clips ' + c.id, t);
    const here = new Set(now.clips.map((c) => c.id));
    for (const id of before.keys()) if (!here.has(id)) at.set('clips ' + id, t);
  }
  for (const k of [
    'tracks',
    'chapters',
    'markers',
    'cap',
    'ratio',
    'fps',
    'bg',
    'loud',
  ])
    if (was[k] !== now[k]) at.set(k, t);
}
/** Whether `path` is something this person changed within MINE_MS (`at`, noteMine's). */
export const isRecent = (at, path, t = Date.now()) =>
  t -
    (at.get(path[0] === 'clips' ? 'clips ' + path[1] : path[0]) ?? -Infinity) <
  MINE_MS;

// How a clip's fields read.
const WORDS = {
  vol: 'volume',
  at: 'place',
  dur: 'length',
  in: 'start',
  text: 'words',
  name: 'name',
  speed: 'speed',
  x: 'position',
  y: 'position',
  scale: 'size',
  w: 'size',
  h: 'size',
  size: 'size',
  rot: 'rotation',
  opacity: 'opacity',
  fit: 'fit',
  fx: 'effects',
  keys: 'keyframes',
  anims: 'animation',
  anIn: 'animation',
  anOut: 'animation',
  fadeIn: 'fade',
  fadeOut: 'fade',
  trans: 'transition',
  look: 'look',
};
const OTHER = {
  cap: 'the captions',
  ratio: 'the shape',
  chapters: 'a chapter',
  markers: 'a marker',
  tracks: 'a lane',
  bg: 'the background',
  loud: 'the loudness',
  fps: 'the frame rate',
};
const both = (xs) =>
  xs.length < 2
    ? xs.join('')
    : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;
/** What to say of `items` ({ path, mine }), lost to `who`: `name(id)` is a
    clip's name in the edit, or null once it's gone. */
export function clashWords(who, items, name) {
  const clips = [
    ...new Set(
      items.filter((x) => x.path[0] === 'clips').map((x) => x.path[1]),
    ),
  ];
  const others = [
    ...new Set(
      items
        .filter((x) => x.path[0] !== 'clips')
        .map((x) => OTHER[x.path[0]] || 'a setting'),
    ),
  ];
  const change =
    items.length > 1
      ? 'so your changes were replaced'
      : 'so your change was replaced';
  if (clips.length === 1 && !others.length) {
    const label = name(clips[0]) || 'that clip';
    const whole = items.find((x) => x.path.length === 2);
    if (whole)
      return whole.mine === undefined
        ? `${who} changed ${label} just as you removed it, so it’s back.`
        : `${who} removed ${label} just as you changed it, so your change is gone.`;
    const fields = [...new Set(items.map((x) => WORDS[x.path[2]]))];
    const known = fields.length <= 2 && fields.every(Boolean);
    return known
      ? `${who} changed the ${both(fields)} of ${label} just as you did, ${change}.`
      : `${who} changed ${label} just as you did, ${change}.`;
  }
  if (!clips.length && others.length <= 2)
    return `${who} changed ${both(others)} just as you did, ${change}.`;
  if (clips.length && !others.length)
    return `${who} changed ${clips.length} clips just as you did, ${change}.`;
  return `${who} changed the same things just as you did, ${change}.`;
}

/** What's lost in a row, said as one. `say(who, items)` once it's settled; `busy()`
    while someone's in the middle of something it would land on. */
export class ClashNotes {
  constructor({
    say,
    busy = () => false,
    now = () => Date.now(),
    later = (fn, ms) => setTimeout(fn, ms),
    stop = (t) => clearTimeout(t),
  }) {
    Object.assign(this, { say, busy, now, later, stop });
    this.waiting = null;
    this.told = new Map();
  }
  /** Fields `items` lost to `who` ({ id, name }). */
  add(who, items) {
    const t = this.now();
    const news = [];
    for (const it of items) {
      const key = who.id + ' ' + it.path.join(' ');
      const was = this.told.get(key);
      this.told.set(key, {
        at: t,
        item:
          was && t - was.at < AGAIN_MS
            ? Object.assign(was.item, { mine: it.mine })
            : it,
      });
      if (!was || t - was.at >= AGAIN_MS) news.push(this.told.get(key).item);
    }
    if (!news.length) return;
    // One from another tab goes after what's waiting.
    if (this.waiting && this.waiting.who.id !== who.id) this.show();
    if (!this.waiting) this.waiting = { who, items: [], from: t };
    this.waiting.items.push(...news);
    this.stop(this.timer);
    this.timer = this.later(
      () => this.show(),
      Math.min(SETTLE_MS, Math.max(0, this.waiting.from + HOLD_MS - t)),
    );
  }
  show() {
    this.stop(this.timer);
    const w = this.waiting;
    if (!w) return;
    // (Not under a drag: when it's let go.)
    if (this.busy()) {
      this.timer = this.later(() => this.show(), 300);
      return;
    }
    this.waiting = null;
    this.say(w.who, w.items);
  }
  /** Lets go. */
  end() {
    this.stop(this.timer);
    this.waiting = null;
  }
}
