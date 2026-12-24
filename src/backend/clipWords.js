/* Motion clips in words, for the full view's Animations (media.jsx) and
   the 3D editor's Motion tab (model3d/MotionPanel.jsx): a clip's name as
   words, its kind (the prototype's categories and icons), and finding
   and grouping a model's many motions. Pure: tests import it. */

// Motion clips by name. Tripo's presets and common exports name them
// "preset:walk", "Armature|Walk" or "Walking"; these read as Walk. Other
// names are spaced out ("WalkJump" reads as "Walk jump"), without Meshy's
// "_inplace" (the studio holds every motion in place).
const CLIP_WORDS = {
  idle: 'Idle',
  walk: 'Walk',
  walking: 'Walk',
  sit: 'Sit',
  sitting: 'Sit',
  run: 'Run',
  running: 'Run',
  jump: 'Jump',
  jumping: 'Jump',
  march: 'March',
  turn: 'Turn',
  climb: 'Climb',
  dive: 'Dive',
  slash: 'Slash',
  shoot: 'Shoot',
  hurt: 'Hurt',
  fall: 'Fall',
};
export const clipLabel = (name) => {
  const base = name.replace(/^.*[|:]/, '').replace(/[_ ]?in_?place$/i, '');
  return (
    CLIP_WORDS[base.toLowerCase()] ||
    base
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .toLowerCase()
      .replace(/^\w/, (c) => c.toUpperCase())
  );
};
// Each kind by a word anywhere in its name ("Walking a", "2h melee idle"),
// a pose before a move ("Lie idle" is lying down), the rest Action.
const KINDS = [
  ['Pose', /\b(sit|stand|lie|lying|kneel|pose)/],
  [
    'Gestures',
    /\b(wave|waving|yes|no|nod|thumbs?|head|cheer|clap|bow|salute)\b/,
  ],
  ['Dance', /danc/],
  [
    'Locomotion',
    /\b(idle|walk|run|jump|march|turn|climb|dive|jog|sprint|strafe|swim|dodge|roll)/,
  ],
];
export const clipCat = (name) => {
  const l = clipLabel(name).toLowerCase();
  return KINDS.find(([, re]) => re.test(l))?.[0] || 'Action';
};
export const clipIcon = (name) =>
  ({
    Locomotion: 'steps',
    Pose: 'body',
    Gestures: 'hand',
    Dance: 'music',
    Action: 'bolt',
  })[clipCat(name)];

// The kinds as a list shows them, in this order.
export const CLIP_KINDS = ['Locomotion', 'Pose', 'Gestures', 'Dance', 'Action'];

/** Whether clip `name` is one search `q` asks for: every word of it in
    the clip's words or its name. */
export function clipMatches(name, q) {
  const words = String(q || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return true;
  const hay =
    `${clipLabel(name)} ${name.replace(/[_|:-]+/g, ' ')}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Clips `names` as a list groups them: those Play uses (`first`, in
    their order) on top as 'Play', then each kind (CLIP_KINDS), each in the
    file's order, only those search `q` asks for, no empty group: [{ kind,
    names }]. */
export function clipGroups(names, { q = '', first = [] } = {}) {
  const shown = names.filter((n) => clipMatches(n, q));
  const lead = first.filter(
    (n, i) => shown.includes(n) && first.indexOf(n) === i,
  );
  const groups = lead.length ? [{ kind: 'Play', names: lead }] : [];
  for (const kind of CLIP_KINDS) {
    const of = shown.filter((n) => !lead.includes(n) && clipCat(n) === kind);
    if (of.length) groups.push({ kind, names: of });
  }
  return groups;
}
