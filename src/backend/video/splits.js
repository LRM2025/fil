import { MIN_DUR, cutsOf, endOf, isFreeze, speedOf } from './edit.js';
import { fileAt, ramped, timeAt } from './speedMap.js';

/* J and L cuts (split edits): at a cut between two scenes the sound can
   change before the picture does, or after it, as Premiere's and Final
   Cut's do. A scene's `split` says where its cut's sound changes:

   - positive, a J cut: its sound starts that many seconds before its
     picture (from earlier in its file), and the scene before's sound
     stops there, so a voice is heard before its face is seen;
   - negative, an L cut: the scene before's sound carries on that many
     seconds over its picture (from further into that file), and its own
     comes in there, in step with its picture.

   It lives on the scene after the cut, as its transition does, so it
   moves with it. What's heard (soundEdit) is the edit with each scene's
   sound where its cuts put it: the preview, the export, the mix and the
   captions all take that, and the pictures stay as they are. */

const EPS = 1e-3;
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

/** The most a cut's sound goes before or after its picture, in seconds. */
export const SPLIT_MAX = 10;
/** How far a J or L cut goes when it's made from a menu (then dragged). */
export const SPLIT_DUR = 0.5;

// Whether clip `c` has a sound of its own (not a picture or an HTML scene,
// nor a placeholder still to be recorded, nor a freeze frame).
const sounds = (c) =>
  c.kind === 'video' && !!c.asset && !c.html && !isFreeze(c);

/** How far cut `cut` (cutsOf's) can split, in seconds: `j`, its scene's
    sound before its picture (as much of its file as comes before it, the
    scene before keeping some of its own), and `l`, the scene before's
    sound over it (as much of that file as comes after, while it's
    known). 0 where there's no sound to move. */
export function splitRoom(cut) {
  const { clip: b, from: a } = cut;
  // (At their speeds as they go, ramped: speedMap.js.)
  const before = ramped(b) ? -timeAt(b, 0) : (b.in || 0) / speedOf(b);
  const j = sounds(b) ? Math.min(before, a.dur - MIN_DUR, SPLIT_MAX) : 0;
  const left = !(a.len > 0)
    ? SPLIT_MAX
    : ramped(a)
      ? timeAt(a, a.len) - a.dur
      : (a.len - (a.in || 0) - a.dur * speedOf(a)) / speedOf(a);
  const l = sounds(a) ? Math.min(left, b.dur - MIN_DUR, SPLIT_MAX) : 0;
  return { j: Math.max(0, r3(j)), l: Math.max(0, r3(l)) };
}

/** Cut `cut`'s split as it plays: its scene's `split`, kept to the room
    there is (a scene trimmed since has less of its file before it). */
export function splitOf(cut) {
  const s = cut.clip.split;
  if (!s) return 0;
  const { j, l } = splitRoom(cut);
  return r3(clamp(s, -l, j));
}

/** The cut into scene `id` in edit `edit` (cutsOf's), or null. */
export const cutInto = (edit, id) =>
  cutsOf(edit).find((x) => x.clip.id === id) || null;

/** Edit `edit` with the cut into scene `id` split `s` seconds (kept to
    its room; 0 a straight cut). */
export function withSplit(edit, id, s) {
  const cut = cutInto(edit, id);
  if (!cut) return edit;
  const { j, l } = splitRoom(cut);
  const v = r3(clamp(+s || 0, -l, j));
  const clips = edit.clips.map((c) => {
    if (c.id !== id) return c;
    const x = { ...c, split: v || undefined };
    if (!x.split) delete x.split;
    return x;
  });
  return { ...edit, clips };
}

/** Edit `edit` as it's heard: each scene's sound where its J and L cuts put
    it (its `at`, `dur` and `in` its sound's, its volume and speed keyframes where
    they were on the timeline), without its splits (so it's heard the same
    read again). The edit itself when it has none. */
const heardCache = new WeakMap();
export function soundEdit(edit) {
  if (!edit?.clips?.some((c) => c.split)) return edit;
  const hit = heardCache.get(edit);
  if (hit) return hit;
  // Each scene's sound: how much earlier it starts, how much later it ends.
  const by = new Map();
  const put = (id, k, v) =>
    by.set(id, { lead: 0, tail: 0, ...by.get(id), [k]: v });
  for (const cut of cutsOf(edit)) {
    const s = splitOf(cut);
    if (!s) continue;
    put(cut.clip.id, 'lead', s);
    put(cut.from.id, 'tail', -s);
  }
  const out = !by.size
    ? {
        ...edit,
        clips: edit.clips.map((c) =>
          c.split ? { ...c, split: undefined } : c,
        ),
      }
    : {
        ...edit,
        clips: edit.clips.map((c) => {
          const m = by.get(c.id);
          // (Heard as it is now: read again, it's the same.)
          if (c.split) c = { ...c, split: undefined };
          if (!m || !sounds(c)) return c;
          const sp = speedOf(c);
          const dur = r3(c.dur + m.lead + m.tail);
          if (!(dur > EPS)) return { ...c, mute: true };
          const x = {
            ...c,
            at: r3(c.at - m.lead),
            dur,
            in: r3(
              Math.max(
                0,
                ramped(c) ? fileAt(c, -m.lead) : (c.in || 0) - m.lead * sp,
              ),
            ),
          };
          if (!x.in) delete x.in;
          // Its volume and speed keyframes where they were on the timeline.
          if (m.lead)
            for (const p of ['vol', 'speed'])
              if (c.keys?.[p]?.length)
                x.keys = {
                  ...x.keys,
                  [p]: c.keys[p].map(([t, ...rest]) => [
                    r3(t + m.lead),
                    ...rest,
                  ]),
                };
          return x;
        }),
      };
  heardCache.set(edit, out);
  return out;
}

/** Where each split cut's sound changes, for the timeline: `{ cut, at,
    s }`, `at` the sound's cut and `s` its split. */
export function splitsOf(edit) {
  if (!edit.clips.some((c) => c.split)) return [];
  const out = [];
  for (const cut of cutsOf(edit)) {
    const s = splitOf(cut);
    if (s) out.push({ cut, at: r3(cut.at - s), s });
  }
  return out;
}

/** Whether the scene `c` ends where another starts, there being sound to
    carry over the cut (an L cut), or starts where one ends with sound to
    bring in early (a J cut): [cut into it, cut out of it], each or null. */
export function cutsAround(edit, c) {
  const cuts = cutsOf(edit);
  return [
    cuts.find((x) => x.clip.id === c.id) || null,
    cuts.find((x) => x.from.id === c.id && Math.abs(x.at - endOf(c)) < EPS) ||
      null,
  ];
}
