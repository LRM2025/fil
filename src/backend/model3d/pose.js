import { MathUtils, Quaternion, Vector3 } from 'three';
import { boneRoles, LIMBS, POSES } from './bones.js';

export { LIMBS, POSES } from './bones.js';

/* A rigged model's pose (the Motion tab's Pose, the viewport's Pose tool,
   the agent's pose commands): its bones' rotations, changed by aiming a
   bone along a direction, reaching a hand or foot to a point (two-bone
   IK), turning a bone, mirroring one side onto the other, presets, and
   poses kept in the file (root.userData.fil.poses). Directions and points
   are in the scene's space: y up, the model facing +z, its left at +x.
   The pose is the model's own: it stands that way when saved, and its
   motions still play from it. */

const worldPos = (o) => o.getWorldPosition(new Vector3());
const worldQuat = (o) => o.getWorldQuaternion(new Quaternion());
/** Bone `b` turned to world rotation `q`, its parent's kept. */
function setWorldQuat(b, q) {
  const parent = b.parent ? worldQuat(b.parent) : new Quaternion();
  b.quaternion.copy(parent.invert().multiply(q));
  b.updateMatrixWorld(true);
}

/** The skeleton under `root`: its bones, by name, by role ({ role: bone }),
    deepest last. */
export function skeletonOf(root) {
  const list = [];
  root?.traverse((o) => o.isBone && list.push(o));
  const depth = (b) => {
    let d = 0;
    for (let p = b.parent; p?.isBone; p = p.parent) d++;
    return d;
  };
  list.sort((a, b) => depth(a) - depth(b));
  const byName = new Map(list.map((b) => [b.name, b]));
  const roles = {};
  for (const [role, name] of Object.entries(
    boneRoles(
      list.map((b) => b.name),
      list,
    ),
  ))
    if (byName.get(name)) roles[role] = byName.get(name);
  return { list, byName, roles };
}
/** A bone by its role (leftHand) or its name. */
export const boneOf = (sk, name) =>
  sk.roles[name] || sk.byName.get(name) || null;

/** Every bone's rotation: { name: [x, y, z, w] }. */
export function poseOf(root) {
  const out = {};
  for (const b of skeletonOf(root).list)
    out[b.name] = b.quaternion.toArray().map((v) => Math.round(v * 1e6) / 1e6);
  return out;
}
/** Bones named in `pose` turned as it says. */
export function setPose(root, pose) {
  const { byName } = skeletonOf(root);
  for (const [name, q] of Object.entries(pose || {})) {
    const b = byName.get(name);
    if (b && Array.isArray(q) && q.length === 4 && q.every(Number.isFinite))
      b.quaternion.fromArray(q).normalize();
  }
  root.updateMatrixWorld(true);
}

/* The pose a model had when it was opened, to go back to. */
const opened = new WeakMap();
export const rememberPose = (root) => opened.set(root, poseOf(root));
export const openedPose = (root) => opened.get(root) || null;

// The joint each role points at: where its bone's direction is taken to.
const NEXT = {
  leftShoulder: 'leftUpperArm',
  leftUpperArm: 'leftForearm',
  leftForearm: 'leftHand',
  rightShoulder: 'rightUpperArm',
  rightUpperArm: 'rightForearm',
  rightForearm: 'rightHand',
  leftThigh: 'leftShin',
  leftShin: 'leftFoot',
  rightThigh: 'rightShin',
  rightShin: 'rightFoot',
  hips: 'spine',
  spine: 'chest',
  chest: 'neck',
  neck: 'head',
};
/** Where bone `b` points to: its next joint by role, else its first child bone. */
function tipOf(sk, b) {
  const role = Object.keys(sk.roles).find((r) => sk.roles[r] === b);
  const next = role && NEXT[role] && sk.roles[NEXT[role]];
  if (next) return worldPos(next);
  const child = b.children.find((c) => c.isBone);
  return child ? worldPos(child) : null;
}
const inRoot = (root, v) => v.clone().transformDirection(root.matrixWorld);

/** Bone `name` turned (the least it takes) to point along `dir`. */
export function aimBone(root, name, dir) {
  const sk = skeletonOf(root);
  const b = boneOf(sk, name);
  if (!b) throw new Error(`There's no bone ${name}.`);
  root.updateMatrixWorld(true);
  const tip = tipOf(sk, b);
  const to = new Vector3(...dir);
  if (!tip || to.lengthSq() < 1e-9) return;
  const from = tip.sub(worldPos(b));
  if (from.lengthSq() < 1e-12) return;
  const turn = new Quaternion().setFromUnitVectors(
    from.normalize(),
    inRoot(root, to).normalize(),
  );
  setWorldQuat(b, turn.multiply(worldQuat(b)));
}

/** Bone `name` back as it was when the model was opened. */
export function resetBone(root, name) {
  const b = boneOf(skeletonOf(root), name);
  if (!b) throw new Error(`There's no bone ${name}.`);
  const q = openedPose(root)?.[b.name];
  if (q) setPose(root, { [b.name]: q });
}

/** Bone `name` turned `deg` degrees about the scene's `axis` (x, y or z). */
export function turnBone(root, name, axis, deg) {
  const b = boneOf(skeletonOf(root), name);
  if (!b) throw new Error(`There's no bone ${name}.`);
  root.updateMatrixWorld(true);
  const ax = inRoot(
    root,
    new Vector3(
      axis === 'x' ? 1 : 0,
      axis === 'y' ? 1 : 0,
      axis === 'z' ? 1 : 0,
    ),
  );
  setWorldQuat(
    b,
    new Quaternion()
      .setFromAxisAngle(ax, MathUtils.degToRad(deg))
      .multiply(worldQuat(b)),
  );
}

/* Reaching: a limb's two bones bent so its end lands on a point. */
/** Limb `limb`'s end moved to `to` (world), its hand or foot keeping how
    it's turned: first the elbow or knee bent to the angle that makes the
    limb that long, then the shoulder or hip turned (the least it takes)
    to point it there. A straight limb bends as a body does: an arm back
    at the elbow, a leg forward at the knee. */
export function reachWorld(root, limb, to) {
  const sk = skeletonOf(root);
  const chain = (LIMBS[limb] || []).map((r) => sk.roles[r]);
  if (chain.length !== 3 || chain.some((b) => !b))
    throw new Error(
      `This rig has no ${String(limb)
        .replace(/([A-Z])/g, ' $1')
        .toLowerCase()} to move.`,
    );
  const [a, b, c] = chain;
  root.updateMatrixWorld(true);
  const keep = worldQuat(c);
  const pa = worldPos(a);
  const pb = worldPos(b);
  const pc = worldPos(c);
  const lab = pa.distanceTo(pb);
  const lcb = pb.distanceTo(pc);
  const eps = 1e-4 * (lab + lcb);
  const lat = MathUtils.clamp(
    to.distanceTo(pa),
    Math.abs(lab - lcb) + eps,
    lab + lcb - eps,
  );
  // The bend: the angle at the elbow for that length, about the limb's plane.
  const ba = pa.clone().sub(pb);
  const bc = pc.clone().sub(pb);
  const now = ba.angleTo(bc);
  const want = Math.acos(
    MathUtils.clamp(
      (lab * lab + lcb * lcb - lat * lat) / (2 * lab * lcb),
      -1,
      1,
    ),
  );
  let axis = bc.clone().cross(ba);
  if (axis.lengthSq() < 1e-12 * (lab + lcb) ** 4) {
    // Straight: the hand swings forward (the elbow goes back once aimed),
    // the foot back (the knee forward).
    axis = bc
      .clone()
      .cross(inRoot(root, new Vector3(0, 0, limb.endsWith('Foot') ? -1 : 1)));
    if (axis.lengthSq() < 1e-12) axis = bc.clone().cross(new Vector3(1, 0, 0));
  }
  axis.normalize();
  // Opening the angle turns c about b away from a.
  setWorldQuat(
    b,
    new Quaternion().setFromAxisAngle(axis, now - want).multiply(worldQuat(b)),
  );
  // The aim: the limb turned at the shoulder so its end points at the target.
  const from = worldPos(c).sub(pa);
  const toward = to.clone().sub(pa);
  if (from.lengthSq() > 1e-12 && toward.lengthSq() > 1e-12)
    setWorldQuat(
      a,
      new Quaternion()
        .setFromUnitVectors(from.normalize(), toward.normalize())
        .multiply(worldQuat(a)),
    );
  setWorldQuat(c, keep);
}
/** Limb `limb`'s end moved to `to`, in the scene's space. */
export const reach = (root, limb, to) => {
  root.updateMatrixWorld(true);
  reachWorld(root, limb, new Vector3(...to).applyMatrix4(root.matrixWorld));
};

/* Mirroring: a bone's turn from the pose it was opened in, seen in a
   mirror at the model's middle (x to -x), put on its other side's bone. */
const SIDES = [
  [/left/i, (m) => (m === 'left' ? 'right' : m === 'Left' ? 'Right' : 'RIGHT')],
  [/right/i, (m) => (m === 'right' ? 'left' : m === 'Right' ? 'Left' : 'LEFT')],
];
/** The bone on the other side of bone `name` (Left↔Right, L_↔R_, .L↔.R). */
export function otherSide(sk, b) {
  const n = b.name;
  for (const [re, swap] of SIDES)
    if (re.test(n)) return sk.byName.get(n.replace(re, swap)) || null;
  const tokens = [
    [/(^|[^a-z])L([^a-z]|$)/, '$1R$2'],
    [/(^|[^a-z])R([^a-z]|$)/, '$1L$2'],
    [/(^|[^a-zA-Z])l([^a-zA-Z]|$)/, '$1r$2'],
    [/(^|[^a-zA-Z])r([^a-zA-Z]|$)/, '$1l$2'],
  ];
  for (const [re, to] of tokens)
    if (re.test(n)) return sk.byName.get(n.replace(re, to)) || null;
  return b;
}
const sideOfBone = (sk, b) => {
  const role = Object.keys(sk.roles).find((r) => sk.roles[r] === b);
  if (role)
    return role.startsWith('left')
      ? 'left'
      : role.startsWith('right')
        ? 'right'
        : '';
  return /left|(^|[^a-z])l([^a-z]|$)/i.test(b.name) && !/right/i.test(b.name)
    ? 'left'
    : /right|(^|[^a-z])r([^a-z]|$)/i.test(b.name)
      ? 'right'
      : '';
};
/** The pose mirrored: 'left_to_right' (the left side's onto the right),
    'right_to_left', or 'flip' (both sides swapped, the middle mirrored). */
export function mirrorPose(root, mode = 'flip') {
  const sk = skeletonOf(root);
  const rest = openedPose(root) || poseOf(root);
  const now = poseOf(root);
  // World rotations at rest and now.
  const worldAt = (pose) => {
    setPose(root, pose);
    return new Map(sk.list.map((b) => [b, worldQuat(b)]));
  };
  const restW = worldAt(rest);
  const nowW = worldAt(now);
  const delta = (b) =>
    nowW.get(b).clone().multiply(restW.get(b).clone().invert());
  const mirror = (q) => new Quaternion(q.x, -q.y, -q.z, q.w);
  const wanted = new Map();
  for (const b of sk.list) {
    const side = sideOfBone(sk, b);
    const other = otherSide(sk, b) || b;
    const copy =
      mode === 'flip' ||
      (mode === 'left_to_right' && side === 'right') ||
      (mode === 'right_to_left' && side === 'left');
    if (!copy) continue;
    if (other === b && mode !== 'flip') continue;
    wanted.set(b, mirror(delta(other)).multiply(restW.get(b).clone()));
  }
  // Parents first, each against its parent's new place.
  for (const b of sk.list) if (wanted.has(b)) setWorldQuat(b, wanted.get(b));
}

/** The way a skeleton faces, flat, in its root's own axes: a quarter turn
    from its right shoulder to its left (else its upper arms, else its
    hips), [x, z], an axis when it's within 15° of one; [0, 1] (+z) when
    it can't be told. A character Tripo makes faces +x. */
export function facingFlat(root, sk = skeletonOf(root)) {
  root.updateMatrixWorld(true);
  const at = (r) => sk.roles[r] && root.worldToLocal(worldPos(sk.roles[r]));
  const pair = (l, r) => {
    const a = at(l),
      b = at(r);
    if (!a || !b) return null;
    const d = a.sub(b);
    return Math.hypot(d.x, d.z) > 1e-6 ? d : null;
  };
  const left =
    pair('leftUpperArm', 'rightUpperArm') ||
    pair('leftShoulder', 'rightShoulder') ||
    pair('leftThigh', 'rightThigh');
  if (!left) return [0, 1];
  const n = Math.hypot(left.x, left.z);
  const f = [-left.z / n, left.x / n];
  const axis =
    Math.abs(f[0]) > Math.abs(f[1])
      ? [Math.sign(f[0]), 0]
      : [0, Math.sign(f[1])];
  return f[0] * axis[0] + f[1] * axis[1] > Math.cos((15 * Math.PI) / 180)
    ? axis
    : f;
}

/** Preset `name` (POSES, or 'rest': the pose it was opened in) on the
    model, its directions (written for a character facing +z, its left at
    +x) turned to the way it faces. */
export function posePreset(root, name) {
  if (name === 'rest') {
    const rest = openedPose(root);
    if (rest) setPose(root, rest);
    return;
  }
  const p = POSES[name];
  if (!p) throw new Error(`There's no pose ${name}.`);
  const sk = skeletonOf(root);
  if (!sk.list.length) throw new Error('This model has no skeleton to pose.');
  const [fx, fz] = facingFlat(root, sk);
  // Its front f, its left (fz, 0, -fx), up y.
  const turn = ([x, y, z]) => [x * fz + z * fx, y, -x * fx + z * fz];
  for (const [role, dir] of p.aim)
    if (sk.roles[role]) aimBone(root, role, turn(dir));
}

/* Blend shapes (morph targets): each by name, on every mesh that has it. */
/** { name: value } of every blend shape under `root`. */
export function blendShapesOf(root) {
  const out = {};
  root?.traverse((o) => {
    if (!o.isMesh || !o.morphTargetDictionary) return;
    // (The cloth a sit settles, settle.js, plays with its clip, not set by hand.)
    for (const [name, i] of Object.entries(o.morphTargetDictionary))
      if (!(name in out) && !name.startsWith('fil:settle '))
        out[name] =
          Math.round((o.morphTargetInfluences?.[i] || 0) * 1000) / 1000;
  });
  return out;
}
/** Blend shape `name` set to `value` (0 to 1) on every mesh that has it;
    the meshes and values before, to undo. */
export function setBlendShape(root, name, value) {
  const was = [];
  root.traverse((o) => {
    const i = o.isMesh ? o.morphTargetDictionary?.[name] : undefined;
    if (i === undefined) return;
    was.push([o, i, o.morphTargetInfluences[i]]);
    o.morphTargetInfluences[i] = MathUtils.clamp(value, 0, 1);
  });
  if (!was.length) throw new Error(`There's no blend shape ${name}.`);
  return was;
}
