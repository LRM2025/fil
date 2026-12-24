import { endOf, groupsOf } from './edit.js';
import { cssOf } from '../effects.js';
import { fxLuma } from '../fxRender.js';

/* Track mattes, as After Effects' (not matteCloud.js's finer edges): a
   clip shown only through what's on the lane just above its own (the
   nearest with anything on it: an empty or hidden lane between doesn't
   count), its matte, which isn't drawn itself; with nothing there while it
   plays, it's seen through nothing. Shape: where the matte is drawn (its
   alpha); Brightness: as much as it's bright (its luma over black);
   Inverted: the other way round. Pictures, videos, words, shapes and
   groups can each be either, and the matte's keyframes and animations
   move the window. A group seen through a matte, or with effects of its
   own, is drawn as one (its layers together, where its top layer is),
   then put on the frame through them. frame.js drawFrame draws it all, so
   the stage and the export are alike. A clip keeps its matte as `tm`
   ('shape' | 'brightness') and `tmInv`. */

/** The mattes a clip can be seen through, and their names. */
export const MATTES = [
  ['shape', 'Shape'],
  ['brightness', 'Brightness'],
];
/** Clip `c`'s matte: 'shape', 'brightness' or null. */
export const throughOf = (c) =>
  c && c.kind !== 'audio' && (c.tm === 'shape' || c.tm === 'brightness')
    ? c.tm
    : null;

// Whether clip `o`, on a lane over clip `c`'s, is there for it: seen, and
// neither a group `c` is in nor (when `c` is a group) in it, nor a group
// in a group (which draws nothing of its own: its layers are on their
// lanes, and the group it's in is a matte by the outermost's bar).
const counts = (edit, c, o) =>
  o.id !== c.id &&
  o.kind !== 'audio' &&
  !(o.kind === 'group' && o.grp) &&
  !groupsOf(edit, c).some((g) => g.id === o.id) &&
  !groupsOf(edit, o).some((g) => g.id === c.id);
// Whether clips `c` and `o` play at once.
const meets = (c, o) => o.at < endOf(c) - 1e-6 && endOf(o) > c.at + 1e-6;
// Edit `edit`'s clips by lane.
const byLane = (edit) => {
  const m = new Map();
  for (const c of edit.clips) m.get(c.track)?.push(c) ?? m.set(c.track, [c]);
  return m;
};
/** The lane clip `c` of edit `edit` is seen through: the nearest one over
    its own with anything on it (an empty lane between doesn't count, nor a
    hidden one: hidden, a lane is gone), when that has something playing
    while `c` does; else null (nothing to see it through). `lanes`: the
    clips by lane, when known. */
export function laneAbove(edit, c, lanes = byLane(edit)) {
  const i = edit.tracks.findIndex((t) => t.id === c?.track);
  for (let k = i - 1; k >= 0; k--) {
    const t = edit.tracks[k];
    if (t.kind === 'audio') return null;
    if (t.hide) continue;
    const on = (lanes.get(t.id) || []).filter((o) => counts(edit, c, o));
    if (on.length) return on.some((o) => meets(c, o)) ? t.id : null;
  }
  return null;
}
/** A hidden lane over clip `c`'s that would have been its matte's (with
    something playing while `c` does, nearer than the one it's seen
    through), or null. */
export function hiddenAbove(edit, c, lanes = byLane(edit)) {
  const i = edit.tracks.findIndex((t) => t.id === c?.track);
  for (let k = i - 1; k >= 0; k--) {
    const t = edit.tracks[k];
    if (t.kind === 'audio') return null;
    const on = (lanes.get(t.id) || []).filter((o) => counts(edit, c, o));
    if (!on.length) continue;
    if (!t.hide) return null;
    if (on.some((o) => meets(c, o))) return t.id;
  }
  return null;
}

/* Worked out once for each edit. */
const cache = new WeakMap();
/** Edit `edit`'s mattes: `through` (each clip seen through a matte, by id
    → `{ c, lane }`, the lane its matte is on, null for none: then it's seen
    through nothing, all of it inverted), `mattes` (each clip that's one, by
    id → the ids of those seen through it: a clip on that lane that plays
    at once with one of them is its matte all its length; a group there,
    all its layers), and `whole` (each group drawn as one, by id: seen
    through a matte, or with effects of its own). */
export function mattesOf(edit) {
  let m = cache.get(edit);
  if (m) return m;
  m = { through: new Map(), mattes: new Map(), whole: new Map() };
  const lanes = byLane(edit);
  for (const c of edit.clips) {
    if (
      c.kind === 'group' &&
      (throughOf(c) || (c.fx?.length && cssOf(c.fx, { pixels: false })))
    )
      m.whole.set(c.id, c);
    if (!throughOf(c)) continue;
    const lane = laneAbove(edit, c, lanes);
    m.through.set(c.id, { c, lane });
    if (!lane) continue;
    for (const o of lanes.get(lane))
      if (counts(edit, c, o) && meets(c, o))
        m.mattes.get(o.id)?.push(c.id) ?? m.mattes.set(o.id, [c.id]);
  }
  cache.set(edit, m);
  return m;
}
/** What's seen through clip `id` of edit `edit` (ids), or null when it
    isn't a matte. */
export const matteFor = (edit, id) => mattesOf(edit).mattes.get(id) || null;

/** What drawFrame does with shots `shots` (shotsAt's) of edit `edit`, or
    null when nothing is seen through a matte or drawn as one: `hide` (the
    shots that are mattes, not drawn), `whole` (mattesOf's) and `matte`
    (by clip or group id, what it's seen through now: `{ kind, inv, shots }`,
    the matte's shots drawn as they are). */
export function planOf(edit, shots) {
  const M = mattesOf(edit);
  if (!M.through.size && !M.whole.size) return null;
  // The mattes a shot is (its clip's, or a group's it's in).
  const ofIt = (s) =>
    [s.clip.id, ...(s.groups || []).map((g) => g.id)].filter((id) =>
      M.mattes.has(id),
    );
  const hide = new Set(shots.filter((s) => ofIt(s).length));
  const matte = new Map();
  for (const [id, { c }] of M.through) {
    const seen =
      c.kind === 'group'
        ? shots.some((s) => s.groups?.some((g) => g.id === id))
        : shots.some((s) => s.clip.id === id);
    if (seen)
      matte.set(id, {
        kind: c.tm,
        inv: !!c.tmInv,
        shots: shots.filter((s) =>
          ofIt(s).some((m) => M.mattes.get(m).includes(id)),
        ),
      });
  }
  return { hide, whole: M.whole, matte };
}

/** Canvas `canvas` as a brightness matte: as opaque as it's bright over
    black, on the graphics card where it can be (else by hand, on the
    canvas itself: on the editor's stage, `soon`, also while its pass is
    made ahead, so it never waits for it). Gives `{ img, sx, sy, sw, sh }`
    to draw from (good until the next). */
export function lumaOf(canvas, soon = false) {
  const got = fxLuma(canvas, { soon });
  if (got) return got;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const data = g.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    px[i + 3] =
      a &&
      ((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) * a) / 255;
    px[i] = px[i + 1] = px[i + 2] = 0;
  }
  g.putImageData(data, 0, 0);
  return { img: canvas, sx: 0, sy: 0, sw: canvas.width, sh: canvas.height };
}
