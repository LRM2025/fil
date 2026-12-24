/* A character's motions in the 3D editor (MotionPanel.jsx, play.js): which
   clip plays each of Play's four roles, read from the clips' names unless
   the model's file says (fil.roles, chosen in the Motion tab). */

import { curveFn } from './curves.js';

/** Play's roles, in the order clips are matched to them: a "Run and Jump"
    is a jump, a "Jump Run" too, before either counts as a run. */
export const ROLES = [
  { id: 'idle', label: 'Idle', test: /idle|breath|stand/i },
  { id: 'walk', label: 'Walk', test: /walk|stroll/i },
  { id: 'run', label: 'Run', test: /run|sprint|jog/i },
  { id: 'jump', label: 'Jump', test: /jump|hop|leap/i },
];
const MATCH_ORDER = ['jump', 'run', 'walk', 'idle'];
// Clips that aren't plain locomotion, though their names say walk or run.
const NOT_PLAIN =
  /backward|back|left|right|strafe|turn|stairs|injur|crouch|sneak|carry|fall|land|down|up\b/i;

/** Each role's clip name (or null): `chosen` where the clip's still there,
    else the plainest clip whose name says it (the shortest, a plain one
    before a sideways or backward one). */
export function rolesOf(names, chosen = {}) {
  const out = { idle: null, walk: null, run: null, jump: null };
  const taken = new Set();
  for (const r of ROLES)
    if (chosen?.[r.id] && names.includes(chosen[r.id])) {
      out[r.id] = chosen[r.id];
      taken.add(chosen[r.id]);
    }
  for (const id of MATCH_ORDER) {
    if (out[id]) continue;
    const role = ROLES.find((r) => r.id === id);
    const fits = names
      .filter(
        (n) =>
          !taken.has(n) &&
          role.test.test(n) &&
          (id === 'jump' || !/jump|hop|leap/i.test(n)) &&
          (id !== 'walk' || !/run|sprint|jog/i.test(n)),
      )
      .sort(
        (a, b) => NOT_PLAIN.test(a) - NOT_PLAIN.test(b) || a.length - b.length,
      );
    if (fits[0]) {
      out[id] = fits[0];
      taken.add(fits[0]);
    }
  }
  return out;
}

/** Whether a character with these roles can be played: it stands and walks. */
export const playable = (roles) => !!(roles.idle && roles.walk);

/** The clips a run brought, named: by the motions asked for, in their order
    (Meshy returns them so), when there are as many; a motion from words by
    its words. */
export function nameClips(clips, names) {
  if (names?.length === clips.length)
    clips.forEach((c, i) => (c.name = names[i]));
  return clips;
}

/** A motion's name from its words: up to their first comma or stop, at
    most five words, capitalised ("a tired walk, dragging…" → "A tired
    walk"). */
export function wordsName(words) {
  const first = String(words || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/[,.;:!?]/)[0];
  const w = first.split(' ').slice(0, 5).join(' ').trim();
  return (w.charAt(0).toUpperCase() + w.slice(1)).slice(0, 48) || 'Motion';
}

/** A clip's length, "2.4 s". */
export const clipLength = (clip) =>
  `${(Math.round((clip.duration || 0) * 10) / 10).toFixed(1)} s`;

/** How a key eases to the next (anim.js), and the bones a layer can take
    over (its masks): plain data the server checks the agent's with. */
export const EASES = {
  linear: 'Linear',
  inout: 'Ease in and out',
  in: 'Ease in',
  out: 'Ease out',
  step: 'Hold',
};
/** Each ease as a curve from 0 to 1 over 0 to 1 (Hold stays at the start). */
export const EASE_CURVES = {
  linear: (x) => x,
  in: (x) => x * x * x,
  out: (x) => 1 - (1 - x) ** 3,
  inout: (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2),
  step: () => 0,
};
/** Ease `e` (a name, or a curve of one's own: curves.js) as a curve, else null. */
export const easeFn = (e) =>
  Object.hasOwn(EASE_CURVES, e) ? EASE_CURVES[e] : curveFn(e);
export const MASKS = {
  upper: 'Upper body',
  lower: 'Lower body',
  arms: 'Arms',
  left_arm: 'Left arm',
  right_arm: 'Right arm',
  head: 'Head and neck',
  all: 'All of it',
};
