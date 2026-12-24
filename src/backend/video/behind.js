import { endOf } from './edit.js';
import { isScreen } from './screenFx.js';

/* Behind the person: words, a shape, a picture or an HTML scene set to sit
   behind the person in a camera under it, as a title behind someone's head.
   A clip keeps it as `behind`: true for the camera under it (the top lane
   under its own with a person playing then), or the id of the lane whose
   camera it is. frame.js draws the lanes up to and including the topmost
   such clip showing, then that camera's person again over them, cut out
   (cutout.js: the same mask the camera's own cut-out makes, its finer edges
   when it has them), so the lanes above still draw over all of it. The
   camera is decoded once and keeps itself in step: its trims, splits,
   keyframes and eye-contact takes are the person's. */

/** Whether clip `c` can sit behind a person: words, shapes, pictures, HTML
    scenes and B-roll; not a recording, a screen, a sound or a group. */
export const canBehind = (c) =>
  !!c &&
  c.kind !== 'audio' &&
  c.kind !== 'group' &&
  !c.rec &&
  !c.lifted &&
  !isScreen(c);
/** Whether clip `c` is a person who can be drawn again over what's behind
    them: a video with its file, not an HTML scene or a screen recording. */
export const isPerson = (c) =>
  c?.kind === 'video' && !!c.asset && !c.html && !isScreen(c);

const meets = (o, from, to) => o.at < to - 1e-6 && endOf(o) > from + 1e-6;
/** The lanes under clip `c`'s with a person playing from `from` to `to`
    (while `c` does, to start with), the top one first: their ids. Not a
    hidden lane (it draws nothing). */
export function camerasUnder(edit, c, from = c.at, to = endOf(c)) {
  const i = edit.tracks.findIndex((t) => t.id === c?.track);
  if (i < 0) return [];
  const out = [];
  for (let k = i + 1; k < edit.tracks.length; k++) {
    const t = edit.tracks[k];
    if (t.kind === 'audio' || t.hide) continue;
    if (
      edit.clips.some(
        (o) => o.track === t.id && isPerson(o) && meets(o, from, to),
      )
    )
      out.push(t.id);
  }
  return out;
}
/** The lane clip `c` names for its person, when it's still under it; null
    for the camera under it. */
export function namedLane(edit, c) {
  if (typeof c?.behind !== 'string') return null;
  const i = edit.tracks.findIndex((t) => t.id === c.track),
    k = edit.tracks.findIndex((t) => t.id === c.behind);
  return i >= 0 && k > i ? c.behind : null;
}

/** What's drawn again over shots `shots` (shotsAt's, lowest lane first) of
    edit `edit`: by the shot after which, the person's shots then (their
    camera's on its lane, as they're drawn, cut out and drawn only as
    themselves); null when nothing sits behind anyone. Each person once,
    after the topmost shot behind them. */
export function personsOver(edit, shots) {
  if (!shots.some((s) => s.clip.behind && canBehind(s.clip))) return null;
  const n = edit.tracks.length;
  const rankOf = new Map(edit.tracks.map((t, i) => [t.id, n - 1 - i]));
  // The lanes with a person showing now, and their shots.
  const people = new Map();
  for (const s of shots)
    if (isPerson(s.clip))
      people.get(s.clip.track)?.push(s) ?? people.set(s.clip.track, [s]);
  if (!people.size) return null;
  // Each person's lane, by the topmost shot behind them.
  const last = new Map();
  for (const s of shots) {
    const c = s.clip;
    if (!c.behind || !canBehind(c)) continue;
    const named = namedLane(edit, c);
    let lane = named && people.has(named) ? named : null;
    if (!named)
      for (const [id] of people)
        if (
          (rankOf.get(id) ?? n) < s.rank &&
          (!lane || rankOf.get(id) > rankOf.get(lane))
        )
          lane = id;
    if (lane) last.set(lane, s);
  }
  if (!last.size) return null;
  const out = new Map();
  for (const [lane, s] of last) {
    const list = people.get(lane).map((p) => ({
      ...p,
      clip: personOf(p.clip),
      dip: undefined,
      streak: undefined,
    }));
    out.get(s)?.push(...list) ?? out.set(s, list);
  }
  return out;
}
/** Camera clip `c` as drawn again over what's behind its person: cut out,
    with no backdrop of its own, no shadow and no background (frame.js). */
export const personOf = (c) => ({
  ...c,
  cut: 'remove',
  cutBg: undefined,
  person: true,
});

/* Worked out once for each edit. */
const cache = new WeakMap();
/** The clips of edit `edit` that something sits behind (ids): their person
    may be drawn again, so their finer edges are read as a cut-out's are. */
export function personClips(edit) {
  let m = cache.get(edit);
  if (m) return m;
  m = new Set();
  for (const c of edit.clips) {
    if (!c.behind || !canBehind(c)) continue;
    const named = namedLane(edit, c);
    const lanes = new Set(named ? [named] : camerasUnder(edit, c));
    for (const o of edit.clips)
      if (lanes.has(o.track) && isPerson(o) && meets(o, c.at, endOf(c)))
        m.add(o.id);
  }
  cache.set(edit, m);
  return m;
}
/** Clip `c` as its finer edges are looked for (matteCloud.js matteClip):
    a person something sits behind is cut out. */
export const cutFor = (edit, c) =>
  c?.cut || !edit || !personClips(edit).has(c.id) ? c : { ...c, cut: 'remove' };
