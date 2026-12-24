import * as E from './edit.js';

/* How the timeline's lanes are seen (Timeline.jsx), in this browser only:
   their size (Small, Medium as they were, Large), runs of lanes of one
   kind folded into one short row, and where they were scrolled to. None of
   it is the edit's: it doesn't change what plays, what's kept or what
   agents read. */

/** A lane's height for each kind at each size, and a folded run's row. */
export const LANE_SIZES = {
  s: {
    group: 20,
    text: 22,
    shape: 22,
    image: 28,
    video: 30,
    audio: 32,
    fold: 20,
  },
  m: {
    group: 30,
    text: 36,
    shape: 36,
    image: 52,
    video: 60,
    audio: 48,
    fold: 26,
  },
  l: {
    group: 36,
    text: 44,
    shape: 44,
    image: 72,
    video: 84,
    audio: 88,
    fold: 30,
  },
};
export const SIZE_NAMES = { s: 'Small', m: 'Medium', l: 'Large' };

const read = (store, k, d) => {
  try {
    return JSON.parse(store.getItem(k)) ?? d;
  } catch {
    return d;
  }
};
const write = (store, k, v) => {
  try {
    store.setItem(k, JSON.stringify(v));
  } catch {
    /* private window, or no room */
  }
};
const local = () => (typeof localStorage === 'undefined' ? null : localStorage);
const session = () =>
  typeof sessionStorage === 'undefined' ? null : sessionStorage;

// Whoever draws what's here, told when it changes.
const subs = new Set();
const tell = () => subs.forEach((f) => f());
/** `f` called when the size or what's folded changes; returns a function
    that stops it (useSyncExternalStore's subscribe). */
export const hearLanes = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};

/* The size, the same in every edit, remembered in this browser. */
let size = null;
/** The lanes' size: 's', 'm' or 'l'. */
export function laneSize() {
  if (size == null) {
    const v = local() && read(local(), 'fil.ve.lanes', 'm');
    size = LANE_SIZES[v] ? v : 'm';
  }
  return size;
}
export function setLaneSize(v) {
  if (!LANE_SIZES[v] || v === laneSize()) return;
  size = v;
  if (local()) write(local(), 'fil.ve.lanes', v);
  tell();
}

/* What's folded, by edit (its node), remembered in this browser: the ids of
   the lanes folded, the newest edits kept. */
const KEEP_FOLDS = 40;
const NONE = [];
let folds = null;
const foldsNow = () =>
  (folds ??= (local() && read(local(), 'fil.ve.folds', {})) || {});
/** The lanes folded in edit `node` (the same list until it changes). */
export const foldedIn = (node) => foldsNow()[node]?.ids || NONE;
export function setFolded(node, ids) {
  const all = foldsNow();
  const list = [...new Set(ids)];
  const next = { ...all };
  delete next[node];
  if (list.length) next[node] = { ids: list, at: Date.now() };
  folds = Object.fromEntries(
    Object.entries(next)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, KEEP_FOLDS),
  );
  if (local()) write(local(), 'fil.ve.folds', folds);
  tell();
}

/* Lanes of one family, next to each other, fold together. */
// What a lane is to a person: a camera's or a screen's recordings, B-roll,
// or its kind.
const familyOf = (t, recs, broll) =>
  recs.get(t.id) ? 'rec:' + recs.get(t.id) : broll.has(t.id) ? 'broll' : t.kind;
const FAMILY = {
  'rec:cam': 'Cameras',
  'rec:screen': 'Screens',
  broll: 'B-roll',
  group: 'Groups',
  text: 'Text',
  shape: 'Shapes',
  image: 'Pictures',
  video: 'Videos',
  audio: 'Sound',
};
/** A folded row's name: "Cameras · 6". */
export const foldName = (fam, n) => `${FAMILY[fam] || 'Lanes'} · ${n}`;

/** Lanes `tracks` (those shown, in order) as rows: each `{ tracks, fam }`,
    one lane, or two or more of a run folded together (`fold`); the first
    row of a run of two or more lanes of one family, if it's a lane on its
    own, carries the run's ids (`run`): its head folds them. Lanes folded
    (`folded`, ids) but alone in their run show as they are. */
export function laneRows(edit, tracks, folded) {
  const shut = new Set(folded);
  const recs = E.recLanes(edit);
  const broll = E.brollLanes(edit);
  const fams = tracks.map((t) => familyOf(t, recs, broll));
  const rows = [];
  for (let i = 0; i < tracks.length; ) {
    let j = i + 1;
    while (j < tracks.length && fams[j] === fams[i]) j++;
    const fam = fams[i];
    const run = tracks.slice(i, j);
    const ids = run.length > 1 ? run.map((t) => t.id) : null;
    for (let k = 0; k < run.length; ) {
      let m = k;
      while (m < run.length && ids && shut.has(run[m].id)) m++;
      if (m - k > 1) {
        rows.push({ tracks: run.slice(k, m), fam, fold: true });
        k = m;
      } else {
        rows.push({ tracks: [run[k]], fam, run: k === 0 ? ids : null });
        k++;
      }
    }
    i = j;
  }
  return rows;
}

/** The ids of every lane in a run that could fold (⌘K's Fold lanes of a
    kind): worked out once an edit, as ⌘K's list is made on every draw. */
const canFold = new WeakMap();
export function foldable(edit) {
  if (!canFold.has(edit))
    canFold.set(
      edit,
      laneRows(edit, edit.tracks, []).flatMap((r) => r.run || []),
    );
  return canFold.get(edit);
}

/** Where lane `j` of `n` folded into a row `h` tall draws its clips: its
    slot's top and height (where a press picks them), and its bar's
    height, in the slot's middle. */
export function foldSlot(j, n, h) {
  const slot = Math.min(7, (h - 6) / Math.max(1, n));
  const top = (h - slot * n) / 2 + j * slot;
  return { top, h: slot, bar: Math.max(2, Math.min(5, slot - 1)) };
}

/** The clip a press on a folded row picks, `y` down it (`h` tall, its
    lanes `fold` in order) and `t` seconds in: of those playing then (or
    within `slack` seconds of it), the one on the lane whose slot `y` is
    in, else on the lane nearest it, so a slot of about a pixel needn't be
    hit; on that lane the one nearest `t`. `clips(id)` is a lane's clips;
    those in `skip` (ids) and on locked lanes aren't picked. Its id, or
    null. */
export function foldPick(fold, h, y, t, slack, clips, skip) {
  const n = fold.length;
  let best = null;
  fold.forEach((lane, j) => {
    if (lane.lock) return;
    const s = foldSlot(j, n, h);
    const off = Math.max(0, s.top - y, y - s.top - s.h);
    for (const c of clips(lane.id) || []) {
      if (skip?.has(c.id)) continue;
      const dt = Math.max(0, c.at - t, t - c.at - c.dur);
      if (dt > slack) continue;
      if (!best || off < best.off || (off === best.off && dt < best.dt))
        best = { id: c.id, off, dt };
    }
  });
  return best?.id ?? null;
}

/** The lane holding most of the story's scenes (E.isScene), or null. */
export function storyLane(edit) {
  const n = new Map();
  for (const c of edit.clips)
    if (E.isScene(c)) n.set(c.track, (n.get(c.track) || 0) + 1);
  let best = null;
  for (const [id, k] of n) if (!best || k > n.get(best)) best = id;
  return best;
}
/** Where to scroll lanes in a view `height` tall, under a ruler `ruler`
    tall that stays over them, so the story's lane (from `y`) and the sound
    under it (to `bottom`) show: all of it with what's above when it fits,
    else from the story's lane down. */
export const storyTop = (y, bottom, height, ruler) =>
  Math.max(0, Math.min(y - ruler, bottom - height));

/* Where the person scrolled each edit's lanes to, for the rest of this
   tab's session: kept rather than the story found again. */
/** The place kept for edit `node`, or null. */
export const placeOf = (node) =>
  node && session()
    ? (read(session(), 'fil.ve.place', {})[node] ?? null)
    : null;
export function keepPlace(node, top) {
  if (!node || !session()) return;
  const all = read(session(), 'fil.ve.place', {});
  all[node] = Math.round(top);
  write(session(), 'fil.ve.place', all);
}
