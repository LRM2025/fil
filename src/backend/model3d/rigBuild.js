import {
  Bone,
  Box3,
  BufferAttribute,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three';
import { fingerJoints, FINGERS } from './fingers.js';

/* A person built in code, rigged (the agent's rig_humanoid, Part › Rig as
   a person): the way rewind02's hero was made, its blockout and outfit
   built part by part, then rigged so it poses and moves. Joints given in
   the world (else a standing person's proportions in the part's box,
   facing +z), a skeleton with Mixamo's names put in the part (so pose
   presets, Make 4 motions by code, the clip review and VRM export know
   every bone), and each mesh in it skinned to it: each point to the bone
   nearest it, blended with that bone's parent and children by how near
   they are (never with another limb: a hand hanging by a thigh stays the
   hand's). Each hand has a thumb and four fingers (fingers.js), placed
   from its wrist and fingertip, so it makes a fist or holds a grip with
   its bones. Free, in the page, one step to undo. */

/** The joints a person's skeleton is put through, in order. */
export const JOINTS = [
  'hips',
  'chest',
  'neck',
  'head',
  'headTop',
  'leftShoulder',
  'leftElbow',
  'leftWrist',
  'leftHandTip',
  'rightShoulder',
  'rightElbow',
  'rightWrist',
  'rightHandTip',
  'leftHip',
  'leftKnee',
  'leftAnkle',
  'leftToe',
  'rightHip',
  'rightKnee',
  'rightAnkle',
  'rightToe',
];

/** A standing person's joints in box `box` ({ min, max } arrays or
    Vector3s), facing +z, its left at +x: its arms out (a T-pose) when the
    box is as wide as it's tall, else down and a little out (an A-pose). */
export function humanoidJoints(box) {
  const min = Array.isArray(box.min) ? new Vector3(...box.min) : box.min;
  const max = Array.isArray(box.max) ? new Vector3(...box.max) : box.max;
  const H = max.y - min.y;
  const cx = (min.x + max.x) / 2,
    cz = (min.z + max.z) / 2;
  const t = max.x - min.x > H * 0.75;
  const p = (x, y, z = 0) => [cx + x * H, min.y + y * H, cz + z * H];
  const side = (s) => ({
    shoulder: p(0.11 * s, 0.82),
    elbow: t ? p(0.27 * s, 0.82) : p(0.17 * s, 0.66),
    wrist: t ? p(0.42 * s, 0.82) : p(0.22 * s, 0.5),
    tip: t ? p(0.5 * s, 0.82) : p(0.24 * s, 0.42),
    hip: p(0.055 * s, 0.5),
    knee: p(0.06 * s, 0.28),
    ankle: p(0.065 * s, 0.045),
    toe: p(0.065 * s, 0.01, 0.07),
  });
  const L = side(1),
    R = side(-1);
  return {
    hips: p(0, 0.53),
    chest: p(0, 0.74),
    neck: p(0, 0.86),
    head: p(0, 0.92),
    headTop: p(0, 1),
    leftShoulder: L.shoulder,
    leftElbow: L.elbow,
    leftWrist: L.wrist,
    leftHandTip: L.tip,
    rightShoulder: R.shoulder,
    rightElbow: R.elbow,
    rightWrist: R.wrist,
    rightHandTip: R.tip,
    leftHip: L.hip,
    leftKnee: L.knee,
    leftAnkle: L.ankle,
    leftToe: L.toe,
    rightHip: R.hip,
    rightKnee: R.knee,
    rightAnkle: R.ankle,
    rightToe: R.toe,
  };
}

/** Joints `given` (any of JOINTS, [x, y, z] in the world) over the
    defaults for `box`: a full set, or a reason it can't be one. */
export function jointsFor(box, given = {}) {
  const j = humanoidJoints(box);
  for (const k of JOINTS) {
    const v = given?.[k];
    if (v == null) continue;
    if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite))
      return { why: `${k} isn't a point [x, y, z]` };
    j[k] = v.slice();
  }
  if (
    !(
      j.head[1] > j.hips[1] &&
      j.hips[1] > j.leftKnee[1] &&
      j.leftKnee[1] > j.leftAnkle[1]
    )
  )
    return {
      why: 'the joints don’t stand as a person does (head over hips over knees over ankles)',
    };
  return { joints: j };
}

// The skeleton: each bone's name (Mixamo's), the joint it starts at, its
// parent, and the joint it reaches toward (its length and way).
const SPINE = [
  ['Hips', 'hips', null],
  ['Spine', (j) => mix(j.hips, j.chest, 0.33), 'Hips'],
  ['Spine1', (j) => mix(j.hips, j.chest, 0.66), 'Spine'],
  ['Spine2', 'chest', 'Spine1'],
  ['Neck', 'neck', 'Spine2'],
  ['Head', 'head', 'Neck'],
  ['HeadTop_End', 'headTop', 'Head'],
];
const LIMB = (S, s) => [
  [
    `${S}Shoulder`,
    (j) => mix(j.neck, j[`${s}Shoulder`], 0.35, j.chest, 0.5),
    'Spine2',
  ],
  [`${S}Arm`, `${s}Shoulder`, `${S}Shoulder`],
  [`${S}ForeArm`, `${s}Elbow`, `${S}Arm`],
  [`${S}Hand`, `${s}Wrist`, `${S}ForeArm`],
  // A thumb and four fingers, three joints and an end each (fingers.js).
  ...FINGERS.flatMap((f) =>
    [1, 2, 3, 4].map((k) => [
      `${S}Hand${f}${k}`,
      (j) => handOf(j, s)[f][k - 1].toArray(),
      k === 1 ? `${S}Hand` : `${S}Hand${f}${k - 1}`,
    ]),
  ),
  [`${S}UpLeg`, `${s}Hip`, 'Hips'],
  [`${S}Leg`, `${s}Knee`, `${S}UpLeg`],
  [`${S}Foot`, `${s}Ankle`, `${S}Leg`],
  [`${S}ToeBase`, `${s}Toe`, `${S}Foot`],
];
// The bones nothing is bound to: ends of chains.
const ENDS = new Set([
  'HeadTop_End',
  'LeftToeBase',
  'RightToeBase',
  ...['Left', 'Right'].flatMap((S) => FINGERS.map((f) => `${S}Hand${f}4`)),
]);
// Each hand's finger joints (fingers.js), worked out once for a set of joints.
const hands = new WeakMap();
function handOf(j, side) {
  if (!hands.has(j)) {
    const sub = (a, b) => a.map((x, i) => x - b[i]);
    const body = {
      left: sub(j.leftShoulder, j.rightShoulder),
      up: sub(j.neck, j.hips),
    };
    hands.set(j, {
      left: fingerJoints(j.leftWrist, j.leftHandTip, { ...body, side: 'left' }),
      right: fingerJoints(j.rightWrist, j.rightHandTip, {
        ...body,
        side: 'right',
      }),
    });
  }
  return hands.get(j)[side];
}
function mix(a, b, t, c = null, u = 0) {
  const p = a.map((x, i) => x + (b[i] - x) * t);
  return c ? p.map((x, i) => x + (c[i] - x) * u) : p;
}
export const BONES = [
  ...SPINE,
  ...LIMB('Left', 'left'),
  ...LIMB('Right', 'right'),
];

/** The skeleton for `joints` in the world, put in `into` (an Object3D):
    { bones (by name), list, at (each bone's world start) }. */
export function skeletonFor(joints, into) {
  into.updateMatrixWorld(true);
  const at = {};
  for (const [name, j] of BONES)
    at[name] = new Vector3(
      ...(typeof j === 'function' ? j(joints) : joints[j]),
    );
  const bones = {};
  const list = [];
  for (const [name, , parent] of BONES) {
    const b = new Bone();
    b.name = name;
    bones[name] = b;
    list.push(b);
    (parent ? bones[parent] : into).add(b);
    // Where it starts, seen from its parent (turned or scaled as it is).
    b.parent.updateMatrixWorld(true);
    b.position.copy(b.parent.worldToLocal(at[name].clone()));
    b.updateMatrixWorld(true);
  }
  return { bones, list, at };
}

// Each bone reaches toward the next one down its chain.
const TO = {
  Hips: 'Spine',
  Spine: 'Spine1',
  Spine1: 'Spine2',
  Spine2: 'Neck',
  Neck: 'Head',
  Head: 'HeadTop_End',
};
for (const S of ['Left', 'Right'])
  Object.assign(
    TO,
    Object.fromEntries(
      FINGERS.flatMap((f) =>
        [1, 2, 3].map((k) => [`${S}Hand${f}${k}`, `${S}Hand${f}${k + 1}`]),
      ),
    ),
    {
      [`${S}Shoulder`]: `${S}Arm`,
      [`${S}Arm`]: `${S}ForeArm`,
      [`${S}ForeArm`]: `${S}Hand`,
      [`${S}Hand`]: `${S}HandMiddle1`,
      [`${S}UpLeg`]: `${S}Leg`,
      [`${S}Leg`]: `${S}Foot`,
      [`${S}Foot`]: `${S}ToeBase`,
    },
  );
/** Each bone's segment in the world, from its start to the next bone's. */
const segments = (sk) =>
  new Map(Object.entries(TO).map(([n, to]) => [n, [sk.at[n], sk.at[to]]]));
/** How far point `p` is from segment [a, b]; `past` (a finger's bone):
    Infinity well behind its start, so a palm behind the knuckles stays
    the hand's and doesn't fold as the fingers close. */
const toSegment = (p, [a, b], tmp, past = false) => {
  const ab = tmp.copy(b).sub(a);
  const l = ab.lengthSq();
  const along = l > 1e-12 ? p.clone().sub(a).dot(ab) / l : 0;
  // (A little behind it, a finger's own base, is still its.)
  if (past && along < -0.12) return Infinity;
  const t = Math.min(1, Math.max(0, along));
  return p.distanceTo(a.clone().addScaledVector(ab, t));
};

/** Nine points along a bone's segment, from its start to its end. */
const alongSegment = ([a, b]) =>
  Array.from({ length: 9 }, (_, k) => a.clone().lerp(b, k / 8));

/** The weights of point `p` (world): the nearest bone of those `allowed`
    (a Set of indexes, or all), blended with its parent and children by
    inverse distance to the fourth: up to four [index, weight], summing to 1. */
function weightsAt(p, names, segs, family, tmp, allowed = null, past = null) {
  let best = -1,
    bd = Infinity;
  const measure = (strict) =>
    names.map((n, i) => {
      if (allowed && !allowed.has(i)) return Infinity;
      const x = toSegment(p, segs.get(n), tmp, strict && past?.has(i));
      if (x < bd) ((bd = x), (best = i));
      return x;
    });
  let d = measure(true);
  // (Behind every finger it may go to, as a fingertip's cap is: as near as it is.)
  if (best < 0) d = measure(false);
  const near = family[best]
    .filter((i) => !allowed || allowed.has(i))
    .map((i) => [i, 1 / Math.pow(d[i] + bd * 0.15 + 1e-5, 4)]);
  near.sort((a, b) => b[1] - a[1]);
  const top = near.slice(0, 4);
  const sum = top.reduce((s, [, w]) => s + w, 0);
  // The faint ones dropped first, then the rest summing to 1 (weights that
  // sum to less draw the point nearer the world's origin: a hero standing
  // a metre from it came apart by centimetres).
  const kept = top.filter(([, w]) => w / sum > 0.02);
  const all = kept.reduce((s, [, w]) => s + w, 0);
  return kept.map(([i, w]) => [i, w / all]);
}

/** The meshes in `part` skinned to a person's skeleton through `joints`
    (jointsFor's): the skeleton put in the part, each plain mesh made a
    SkinnedMesh with its name, material, place and id. { skeleton, made:
    [[old, new]], bones } to undo by putting the old ones back. */
export function rigHumanoid(part, joints) {
  part.updateMatrixWorld(true);
  const sk = skeletonFor(joints, part);
  const names = BONES.map(([n]) => n).filter((n) => !ENDS.has(n));
  const segs = segments(sk);
  const index = new Map(names.map((n, i) => [n, i]));
  // The fingers' bones, which take only what's past their knuckles.
  const past = new Set(
    names
      .map((n, i) => [n, i])
      .filter(([n]) => /Hand(Thumb|Index|Middle|Ring|Pinky)[123]$/.test(n))
      .map(([, i]) => i),
  );
  // Each bone with its parent and children, as indexes into `names`.
  const family = names.map((n) => {
    const own = BONES.find(([m]) => m === n);
    const kin = [
      n,
      own[2],
      ...BONES.filter(([, , p]) => p === n).map(([m]) => m),
    ].filter((m) => index.has(m));
    return [...new Set(kin)].map((m) => index.get(m));
  });
  const skeleton = new Skeleton(names.map((n) => sk.bones[n]));
  const meshes = [];
  part.traverse(
    (o) =>
      o.isMesh &&
      !o.isSkinnedMesh &&
      o.geometry?.attributes?.position &&
      meshes.push(o),
  );
  const made = [];
  const tmp = new Vector3();
  const tall = new Box3().setFromObject(part).getSize(new Vector3()).y;
  for (const m of meshes) {
    const g = m.geometry.clone();
    const pos = g.attributes.position;
    const si = new Uint16Array(pos.count * 4),
      sw = new Float32Array(pos.count * 4);
    const p = new Vector3();
    // Only the bones that run through this piece (a torso's spine, not
    // the arm hanging beside it, so its sides don't follow the arm); all
    // of them for a piece no bone reaches (a hat over the head).
    const box = new Box3().setFromObject(m).expandByScalar(tall * 0.01);
    const through = new Set(
      names
        .map((n, i) => [n, i])
        .filter(([n]) =>
          alongSegment(segs.get(n)).some((x) => box.containsPoint(x)),
        )
        .map(([, i]) => i),
    );
    const allowed = through.size ? through : null;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      weightsAt(p, names, segs, family, tmp, allowed, past).forEach(
        ([b, w], k) => {
          si[i * 4 + k] = b;
          sw[i * 4 + k] = w;
        },
      );
    }
    g.setAttribute('skinIndex', new BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
    const s = new SkinnedMesh(g, m.material);
    s.name = m.name;
    s.userData = { ...m.userData };
    s.position.copy(m.position);
    s.quaternion.copy(m.quaternion);
    s.scale.copy(m.scale);
    s.castShadow = m.castShadow;
    s.receiveShadow = m.receiveShadow;
    s.visible = m.visible;
    const parent = m.parent;
    parent.children.splice(parent.children.indexOf(m), 1, s);
    s.parent = parent;
    m.parent = null;
    // Its children (a sword built on it) go with it.
    for (const c of [...m.children]) s.add(c);
    s.updateMatrixWorld(true);
    s.bind(skeleton, s.matrixWorld);
    made.push([m, s]);
  }
  return { skeleton, made, bones: sk.list, root: sk.bones.Hips };
}

/** rigHumanoid taken back: the old meshes in place, the skeleton gone. */
export function unrigHumanoid({ made, root }) {
  for (const [m, s] of made) {
    const parent = s.parent;
    if (!parent) continue;
    for (const c of [...s.children]) m.add(c);
    parent.children.splice(parent.children.indexOf(s), 1, m);
    m.parent = parent;
    s.parent = null;
  }
  root.removeFromParent();
}
