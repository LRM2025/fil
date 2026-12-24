/* A skeleton's bones by what they are, whatever the rig calls them
   (Tripo's L_Thigh, Meshy's and Mixamo's LeftUpLeg, Blender's thigh.L…),
   so a motion made by code (proc.js) can say "leftThigh". */

export const ROLES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'leftShoulder',
  'leftUpperArm',
  'leftForearm',
  'leftHand',
  'rightShoulder',
  'rightUpperArm',
  'rightForearm',
  'rightHand',
  'leftThigh',
  'leftShin',
  'leftFoot',
  'rightThigh',
  'rightShin',
  'rightFoot',
];

// Bones no motion should drive directly: helpers, ends, fingers, twists.
const SKIP =
  /twist|roll|end$|_end|nub|index|middle|ring|pinky|thumb|finger|toe|eye|jaw|tongue|teeth|brow|lid|(^|_)ik(_|$)|ik[lr]?$|pole|target|ctrl|control|slot/;
const sideOf = (n) =>
  /left|(^|[^a-z])l([^a-z]|$)/.test(n)
    ? 'left'
    : /right|(^|[^a-z])r([^a-z]|$)/.test(n)
      ? 'right'
      : '';
// What a bone is, from its name with its prefix and side taken out.
const KINDS = [
  ['Thigh', /upleg|thigh|upperleg/],
  ['Shin', /calf|shin|lowerleg|knee|^leg/],
  ['Foot', /foot|ankle/],
  ['Shoulder', /shoulder|clavicle|collar/],
  ['Forearm', /forearm|lowerarm|elbow/],
  ['UpperArm', /upperarm|^arm/],
  ['Hand', /hand$|^hand|wrist/],
];

/** Where each role's bone is in the world, as the model stands now:
    { head: [x, y, z], … } (none without a skeleton). */
export function jointsOf(root) {
  const bones = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => o.isBone && bones.push(o));
  if (!bones.length) return {};
  const roles = boneRoles(
    bones.map((b) => b.name),
    bones,
  );
  const out = {};
  for (const [role, name] of Object.entries(roles)) {
    const b = bones.find((x) => x.name === name);
    if (!b) continue;
    const e = b.matrixWorld.elements;
    out[role] = [e[12], e[13], e[14]].map((v) => Math.round(v * 1000) / 1000);
  }
  return out;
}

/* A side glued on: a file loaded keeps Blender's thigh.L as thighL (three
   takes the dot out of a node's name), so a limb's word with l or r after
   it is that side's. */
function glued(c) {
  const m = /^(.*[a-z])([lr])$/.exec(c);
  if (!m) return null;
  const bare = m[1].replace(/_/g, '');
  return KINDS.some(([, re]) => re.test(bare))
    ? { side: m[2] === 'l' ? 'left' : 'right', bare }
    : null;
}

/** Each role's bone name (absent when the rig has none): `names` in the
    skeleton's order, `bones` the bones (for their depth). */
export function boneRoles(names, bones = []) {
  const depth = new Map();
  for (const b of bones) {
    let d = 0;
    for (let p = b.parent; p && p.isBone; p = p.parent) d++;
    depth.set(b.name, d);
  }
  const clean = (n) =>
    n
      .toLowerCase()
      .replace(
        /^mixamorig\d*[:_]?|^bip\d*[ _]?|^def[-_]|^cc_base_|^armature[|_]/,
        '',
      )
      .replace(/[ .:|-]+/g, '_');
  const roles = {};
  const byDepth = (list) =>
    [...list].sort((a, b) => (depth.get(a) ?? 0) - (depth.get(b) ?? 0));
  const usable = names.filter((n) => !SKIP.test(clean(n)));
  for (const n of usable) {
    const c = clean(n);
    let side = sideOf(c);
    let bare;
    if (side)
      bare = c
        .replace(/left|right/, '')
        .replace(/(^|_)[lr](_|$)/, '$1$2')
        .replace(/_/g, '');
    else {
      const g = glued(c);
      if (!g) continue;
      side = g.side;
      bare = g.bare;
    }
    for (const [kind, re] of KINDS)
      if (re.test(bare)) {
        const role = side + kind;
        if (!roles[role]) roles[role] = n;
        break;
      }
  }
  const middle = usable.filter((n) => !sideOf(clean(n)) && !glued(clean(n)));
  const first = (re) => byDepth(middle.filter((n) => re.test(clean(n))))[0];
  roles.hips = first(/^hips?$|pelvis|^hip_?$/) || first(/hip|root/);
  const spines = byDepth(
    middle.filter((n) => /spine|waist|chest|torso/.test(clean(n))),
  );
  if (spines.length) {
    roles.spine = spines[0];
    roles.chest =
      spines.find((n) => /chest/.test(clean(n))) || spines[spines.length - 1];
  }
  // A neck only as twist bones (Tripo's) is still the neck.
  roles.neck =
    first(/neck/) || byDepth(names.filter((n) => /neck/.test(clean(n))))[0];
  roles.head = first(/^head$|head(?!_?top)/);
  for (const k of Object.keys(roles)) if (!roles[k]) delete roles[k];
  return roles;
}

/** Each hand's and foot's chain, from the shoulder or hip, for reaching (pose.js). */
export const LIMBS = {
  leftHand: ['leftUpperArm', 'leftForearm', 'leftHand'],
  rightHand: ['rightUpperArm', 'rightForearm', 'rightHand'],
  leftFoot: ['leftThigh', 'leftShin', 'leftFoot'],
  rightFoot: ['rightThigh', 'rightShin', 'rightFoot'],
};

/* Pose presets (pose.js aims them): each role's direction (y up, +z its
   front, +x its left), the bones it names aimed in this order; the rest
   stay as they are. */
const both = (role, [x, y, z]) => [
  ['left' + role, [x, y, z]],
  ['right' + role, [-x, y, z]],
];
const arms = (upper, fore, hand = fore) => [
  ...both('UpperArm', upper),
  ...both('Forearm', fore),
  ...both('Hand', hand),
];
const legs = (thigh = [0, -1, 0], shin = [0, -1, 0]) => [
  ...both('Thigh', thigh),
  ...both('Shin', shin),
];
export const POSES = {
  tpose: { label: 'T-pose', aim: [...arms([1, 0, 0], [1, 0, 0]), ...legs()] },
  apose: {
    label: 'A-pose',
    aim: [...arms([0.72, -0.69, 0], [0.72, -0.69, 0]), ...legs()],
  },
  relaxed: {
    label: 'Relaxed',
    aim: [
      ...arms([0.17, -1, 0.02], [0.12, -1, 0.14], [0.08, -1, 0.12]),
      ...legs(),
    ],
  },
  hips: {
    label: 'Hands on hips',
    aim: [
      ...arms([0.62, -0.62, -0.35], [-0.5, -0.32, 0.75], [-0.6, -0.5, 0.4]),
      ...legs(),
    ],
  },
  wave: {
    label: 'Wave',
    aim: [
      ['leftUpperArm', [0.17, -1, 0.02]],
      ['leftForearm', [0.12, -1, 0.14]],
      ['leftHand', [0.08, -1, 0.12]],
      ['rightUpperArm', [-0.9, 0.22, 0.12]],
      ['rightForearm', [-0.12, 1, 0.12]],
      ['rightHand', [-0.06, 1, 0.1]],
      ...legs(),
    ],
  },
  victory: {
    label: 'Victory',
    aim: [...arms([0.52, 0.85, 0.05], [0.32, 0.95, 0.05]), ...legs()],
  },
  fight: {
    label: 'Fight',
    aim: [
      ...arms([0.32, -0.62, 0.7], [-0.28, 0.72, 0.62], [-0.12, 0.8, 0.55]),
      ['leftThigh', [0.14, -1, 0.3]],
      ['rightThigh', [-0.14, -1, -0.22]],
      ['leftShin', [0.06, -1, 0.04]],
      ['rightShin', [-0.06, -1, -0.18]],
    ],
  },
  run: {
    label: 'Run',
    aim: [
      ['leftThigh', [0.05, -0.75, 0.66]],
      ['leftShin', [0.02, -0.95, -0.3]],
      ['rightThigh', [-0.05, -0.85, -0.5]],
      ['rightShin', [-0.02, -0.45, -0.9]],
      ['rightUpperArm', [-0.12, -0.75, 0.65]],
      ['rightForearm', [-0.1, 0.4, 0.9]],
      ['rightHand', [-0.08, 0.4, 0.9]],
      ['leftUpperArm', [0.12, -0.85, -0.5]],
      ['leftForearm', [0.1, -0.6, 0.8]],
      ['leftHand', [0.08, -0.6, 0.8]],
    ],
  },
  sit: {
    label: 'Sit',
    aim: [
      ...arms([0.18, -1, 0.15], [0.08, -0.25, 1], [0.06, -0.3, 1]),
      ...legs([0.12, -0.05, 1], [0.04, -1, 0.05]),
    ],
  },
};
