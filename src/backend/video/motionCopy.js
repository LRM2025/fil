import { MOTIONS, keptValue, keyableFor, valueAt } from './keys.js';
import { animName, animsFor, animsOf, withAnims } from './anims.js';

/* A clip's motion, copied and pasted onto other clips (the clip menu's
   Copy motion and Paste motion, ⌥⌘C and ⌥⌘V; agents' {"op":"motion"}):
   its animations, the ins, loops and outs it plays (anims.js) with its
   slow move (`motion` by `amount`), and its keyframes (keys.js) with its
   turning along its path (`orient`). Never its volume, its file or its
   look. Pasted, they take the place of the clip's own; what its kind
   can't have is left out (a Typewriter or words' colour on a picture),
   and words played by line, word or letter, or a group's by layer, play
   as a whole on anything else. Keyframes keep their times from the
   clip's start; on a clip too short for them they're scaled to fit it,
   as much closer together as it's shorter than the one copied. Pure: the
   editor holds what's copied, which is only this, never a clip's media. */

const EPS = 1e-3;
const r3 = (n) => Math.round(n * 1000) / 1000;
// What's left out, as the editor says it.
const NAMES = {
  x: 'position',
  y: 'position',
  scale: 'size',
  rot: 'turn',
  opacity: 'opacity',
  blur: 'blur',
  rx: 'tilt',
  ry: 'tilt',
  focx: 'focus',
  focy: 'focus',
  color: 'colour',
  size: 'text size',
  ls: 'letter spacing',
  w: 'width',
  h: 'height',
  fill: 'fill',
  stroke: 'line colour',
  sw: 'line width',
  rad: 'corners',
};
// Keyframes that aren't motion: a sound's volume (mix.js) and a speed
// ramp (speedMap.js).
const SOUND = ['vol', 'speed'];

/** Whether clip `c` moves at all: anything but a sound. */
export const canMove = (c) => !!c && c.kind !== 'audio';
// Whether clip `c` can have a slow move (frame.js draws it on pictures
// and videos; a recording keeps its own framing).
const slows = (c) => (c.kind === 'video' || c.kind === 'image') && !c.rec;

// Clip `c`'s value of `prop` at `lt`, as a keyframe keeps it (never −0).
const kept = (c, prop, lt) => {
  const v = keptValue(valueAt(c, prop, lt));
  return v === 0 ? 0 : v;
};
// Clip `c`'s keyframes of `prop` as they play within its `dur` seconds:
// those past its ends left out, with the value it had at an end there
// instead, where it was moving through it (a split leaves them).
function within(c, prop) {
  const list = c.keys[prop];
  const out = list
    .filter(([t]) => t >= -EPS && t <= c.dur + EPS)
    .map((k) => [r3(Math.min(c.dur, Math.max(0, k[0]))), ...k.slice(1)]);
  if (list.some(([t]) => t < -EPS) && !out.some(([t]) => t <= EPS))
    out.unshift([0, kept(c, prop, 0)]);
  if (
    list.some(([t]) => t > c.dur + EPS) &&
    !out.some(([t]) => t >= c.dur - EPS)
  )
    out.push([r3(c.dur), kept(c, prop, c.dur)]);
  return out;
}

/** Clip `c`'s motion, copied: `{ kind, dur, anims, move, keys, orient }`
    (`move` its slow move, [motion, amount]; `keys` by property, its
    volume's left out), or null when it has none to copy. */
export function copyMotion(c) {
  if (!canMove(c)) return null;
  const anims = animsOf(c).map((a) => ({ ...a }));
  const move =
    slows(c) && MOTIONS.some(([v]) => v === c.motion)
      ? [c.motion, c.amount ?? null]
      : null;
  let keys = null;
  for (const p of Object.keys(c.keys || {})) {
    if (SOUND.includes(p) || !c.keys[p]?.length) continue;
    const list = within(c, p);
    if (list.length) (keys ||= {})[p] = list;
  }
  if (!anims.length && !move && !keys) return null;
  return {
    kind: c.kind,
    dur: c.dur,
    anims,
    move,
    keys,
    ...(keys && (keys.x || keys.y) && c.orient ? { orient: true } : {}),
  };
}

/** What copied motion `m` has: its animations (with a slow move) and its
    keyframes, so it can be pasted all, or one or the other. */
export const motionParts = (m) => ({
  anims: !!m && (m.anims.length > 0 || !!m.move),
  keys: !!m?.keys,
});

/** Copied motion `m` in a few words ("Rise, Float and 3 keyframes"). */
export function motionWords(m) {
  if (!m) return '';
  const names = m.anims.map(animName);
  if (m.move)
    names.push(MOTIONS.find(([v]) => v === m.move[0])?.[1] || m.move[0]);
  const n = m.keys
    ? new Set(Object.values(m.keys).flatMap((list) => list.map(([t]) => t)))
        .size
    : 0;
  if (n) names.push(n === 1 ? 'a keyframe' : `${n} keyframes`);
  return names.length > 1
    ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1)
    : names[0] || '';
}

/** Clip `c` with copied motion `m` pasted on it, `part` 'all', 'anims'
    or 'keys': `{ clip, left }`, `left` naming what its kind can't have,
    each once. */
export function pasteMotion(c, m, part = 'all') {
  const left = [];
  const leave = (name) => !left.includes(name) && left.push(name);
  if (!canMove(c) || !m) return { clip: c, left };
  let x = { ...c };
  if (part !== 'keys') {
    // Its animations: ins and outs its kind can have, played as a whole
    // unless it has what they were played by; an in or out no longer
    // than it is.
    const can = animsFor(c.kind).map(([v]) => v);
    const units =
      c.kind === 'text'
        ? ['line', 'word', 'letter']
        : c.kind === 'group'
          ? ['layer']
          : [];
    const list = [];
    for (const a of m.anims) {
      if (a.k !== 'loop' && !can.includes(a.type)) {
        leave(animName({ ...a, by: undefined }));
        continue;
      }
      const b = { ...a };
      if (b.by && !units.includes(b.by))
        for (const k of ['by', 'gap', 'order', 'spaces']) delete b[k];
      if (b.k !== 'loop' && c.dur > 0) b.dur = Math.min(b.dur, c.dur);
      list.push(b);
    }
    x = { ...x, ...withAnims(list) };
    // Its slow move, or none (a picture or video's own going).
    if (slows(c))
      x = {
        ...x,
        motion: m.move?.[0],
        amount: m.move?.[0] && m.move[1] != null ? m.move[1] : undefined,
      };
    else if (m.move)
      leave(
        MOTIONS.find(([v]) => v === m.move[0])?.[1].toLowerCase() ||
          'slow move',
      );
  }
  if (part !== 'anims') {
    // Its keyframes: its volume's and speed's kept, the rest replaced by those
    // copied that its kind can have; a property it had keyframes of that
    // aren't pasted goes back to its own value (as all its keyframes
    // taken off do: keys.js withoutKey).
    const can = keyableFor(c);
    const keys = {};
    for (const p of SOUND) if (c.keys?.[p]?.length) keys[p] = c.keys[p];
    const copied = [];
    for (const [p, list] of Object.entries(m.keys || {})) {
      if (can.includes(p)) copied.push([p, list]);
      else leave(NAMES[p] || p);
    }
    // Too short for them: scaled to fit.
    const last = Math.max(
      0,
      ...copied.flatMap(([, list]) => list.map(([t]) => t)),
    );
    const f = last > c.dur + EPS && m.dur > 0 ? c.dur / m.dur : 1;
    // (A position key's bends, its own copy on each clip.)
    for (const [p, list] of copied)
      keys[p] = list.map(([t, ...rest]) => [
        r3(Math.min(c.dur, t * f)),
        ...rest.map((v) => (Array.isArray(v) ? [...v] : v)),
      ]);
    x.keys = Object.keys(keys).length ? keys : undefined;
    x.orient = m.orient && (keys.x || keys.y) ? true : undefined;
  }
  return { clip: x, left };
}

/** Edit `edit` with copied motion `m` pasted on clips `ids` (those that
    move), as one change: `{ edit, ids, left }`, `ids` those it's on,
    `left` what any of them couldn't have. */
export function pasteMotionOn(edit, ids, m, part = 'all') {
  const left = [],
    made = new Map();
  for (const id of ids) {
    const c = edit.clips.find((o) => o.id === id);
    if (!canMove(c) || made.has(id)) continue;
    const r = pasteMotion(c, m, part);
    for (const n of r.left) if (!left.includes(n)) left.push(n);
    made.set(id, r.clip);
  }
  return {
    edit: made.size
      ? { ...edit, clips: edit.clips.map((c) => made.get(c.id) || c) }
      : edit,
    ids: [...made.keys()],
    left,
  };
}
