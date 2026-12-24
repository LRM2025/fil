import {
  AnimationClip,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
} from 'three';
import { poseOf, setPose, skeletonOf } from './pose.js';
import {
  bodyOf,
  depthsNow,
  fixOverlaps,
  OVERLAP_MOST,
  poser,
} from './overlaps.js';
import { settleClips } from './settle.js';

/* A character's motions made to hold together after Tripo's Animate: each shoe
   made one piece, then on every clip the legs keyed apart where one goes into
   the other and the overlap fix (overlaps.js) for the arms and the floor.

   Tripo's rig turns its foot and toe bones against each other (the toe
   bends 20° even in idle) and binds a shoe to both and to the calf, so a
   knight's sabatons fold and tear at the heel. The rest keeps its weights:
   rigid limb middles help a gauntlet but shear sleeves and shoulders, and
   taking capes, hair and robes off the thighs makes a sit stretch them more. */

// A point this much the foot's (it and its toe) is the shoe, easing back
// to the rig's weights below. (Tripo's foot bone sits at the sole, so
// where the ankle is can't be told by height.)
const SHOE = [0.35, 0.75];

const ease = (x, a, b) =>
  x <= a
    ? 0
    : x >= b
      ? 1
      : ((x - a) / (b - a)) ** 2 * (3 - 2 * ((x - a) / (b - a)));

/** Each shoe of a rigged character made one piece, in place: its foot's
    bones (the foot and its toe) folded into the one the rig gave the shoe
    most of, and as much of the shoe as is the foot's taken off the calf
    onto it. Each new weight comes from the point's own, never its
    neighbours', so the skin stays smooth and points on top of each other
    (a UV seam) stay together. A mesh done is marked (userData.shoesHeld,
    kept in the file) and left alone after. Returns how many points changed
    (none when the shoes are one piece already), or null without legs. */
export function holdFeet(root) {
  const sk = skeletonOf(root);
  if (!sk.roles.leftFoot || !sk.roles.rightFoot) return null;
  const byBone = new Map(Object.entries(sk.roles).map(([r, b]) => [b, r]));
  // Each bone's role: its own, or the nearest above it (a toe is its foot's,
  // a twist bone its limb's).
  const roleOfBone = (b) => {
    for (let x = b; x?.isBone; x = x.parent)
      if (byBone.has(x)) return byBone.get(x);
    return null;
  };
  const LEGS = {
    left: ['leftThigh', 'leftShin', 'leftFoot'],
    right: ['rightThigh', 'rightShin', 'rightFoot'],
  };
  let changed = 0;
  root.traverseVisible((m) => {
    if (
      !m.isSkinnedMesh ||
      !m.skeleton ||
      !m.geometry.attributes.skinIndex ||
      m.userData?.gear ||
      m.userData?.bends ||
      m.userData?.shoesHeld
    )
      return;
    m.userData.shoesHeld = true;
    const role = m.skeleton.bones.map(roleOfBone);
    const setOf = (pred) =>
      new Set(role.map((r, k) => (pred(r) ? k : -1)).filter((k) => k >= 0));
    const si = m.geometry.attributes.skinIndex;
    const sw = m.geometry.attributes.skinWeight;
    const N = si.count;
    // Each shoe's bone: of its foot's bones, the one the rig put most of the
    // mesh on (Tripo binds the shoe mostly to the toe, the shoe's true turn;
    // a rig that binds it to the foot keeps the foot).
    const total = new Map();
    for (let i = 0; i < N; i++)
      for (let k = 0; k < 4; k++)
        total.set(
          si.getComponent(i, k),
          (total.get(si.getComponent(i, k)) || 0) + sw.getComponent(i, k),
        );
    const sides = ['left', 'right'].map((side) => {
      const foot = setOf((r) => r === `${side}Foot`);
      const shoe = [...foot].sort(
        (a, b) => (total.get(b) || 0) - (total.get(a) || 0),
      )[0];
      return { foot, leg: setOf((r) => LEGS[side].includes(r)), shoe };
    });
    for (let i = 0; i < N; i++) {
      const w = new Map();
      for (let k = 0; k < 4; k++)
        if (sw.getComponent(i, k) > 0)
          w.set(
            si.getComponent(i, k),
            (w.get(si.getComponent(i, k)) || 0) + sw.getComponent(i, k),
          );
      const was = new Map(w);
      let touched = false;
      for (const { foot, leg, shoe } of sides) {
        if (shoe == null) continue;
        let own = 0;
        for (const [k, x] of w) if (foot.has(k)) own += x;
        if (own <= 0) continue;
        // The toe and the foot as one bone, then the calf's share by how much
        // the point is the shoe's.
        const k = ease(own, SHOE[0], SHOE[1]);
        let moved = 0;
        for (const [b, x] of w)
          if (foot.has(b) || (k > 0 && leg.has(b))) {
            const go = foot.has(b) ? x : x * k;
            w.set(b, x - go);
            moved += go;
          }
        w.set(shoe, (w.get(shoe) || 0) + moved);
        touched = true;
      }
      if (
        !touched ||
        [...w].every(([b, x]) => Math.abs(x - (was.get(b) || 0)) < 1e-4)
      )
        continue;
      changed++;
      const top = [...w]
        .filter(([, x]) => x > 1e-4)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
      const sum = top.reduce((s, [, x]) => s + x, 0) || 1;
      for (let k = 0; k < 4; k++) {
        si.setComponent(i, k, top[k]?.[0] ?? 0);
        sw.setComponent(i, k, top[k] ? top[k][1] / sum : 0);
      }
    }
    si.needsUpdate = true;
    sw.needsUpdate = true;
  });
  return changed;
}

/** holdFeet as one step to undo: { changed, undo, redo }, or null when the
    shoes were one piece already (or there are no feet). */
export function holdFeetStep(root) {
  const meshes = [];
  root.traverse(
    (o) => o.isSkinnedMesh && o.geometry.attributes.skinIndex && meshes.push(o),
  );
  const skin = () =>
    meshes.map((m) => [
      m.geometry.attributes.skinIndex.array.slice(),
      m.geometry.attributes.skinWeight.array.slice(),
      !!m.userData.shoesHeld,
    ]);
  const before = skin();
  const changed = holdFeet(root);
  const after = skin();
  const put = (s) =>
    meshes.forEach((m, k) => {
      const { skinIndex, skinWeight } = m.geometry.attributes;
      skinIndex.array.set(s[k][0]);
      skinWeight.array.set(s[k][1]);
      skinIndex.needsUpdate = skinWeight.needsUpdate = true;
      if (s[k][2]) m.userData.shoesHeld = true;
      else delete m.userData.shoesHeld;
    });
  if (!changed) {
    put(before);
    return null;
  }
  return { changed, undo: () => put(before), redo: () => put(after) };
}

/** Clip `clip` with the legs keyed apart where one goes into the other
    (crossed shins in an idle, a walk or a run, which the overlap fix
    leaves): at each frame each thigh turned out at the hip, the least that
    clears it. { clip, moved } (`moved`: frames it changed). Its rest pose
    is put back after. */
export function legsApart(root, clip, { body = bodyOf(root), fps = 15 } = {}) {
  if (!body) return { clip, moved: 0 };
  const { sk, H } = body;
  const legs = ['leftShin', 'rightShin', 'leftFoot', 'rightFoot'];
  const thighs = ['leftThigh', 'rightThigh'].map((r) => sk.roles[r]);
  const feet = ['leftFoot', 'rightFoot'].map((r) => sk.roles[r]);
  if (thighs.some((b) => !b) || feet.some((b) => !b)) return { clip, moved: 0 };
  const rest = poseOf(root);
  const base = depthsNow(body).depth;
  const crossed = () => {
    const { depth } = depthsNow(body, legs);
    let most = 0;
    for (const [k, d] of Object.entries(depth))
      if (/^(left|right)(Shin|Foot)>/.test(k))
        most = Math.max(most, d - Math.max(0, base[k] || 0));
    return most;
  };
  const L = clip.duration;
  const n = Math.max(2, Math.ceil(L * fps) + 1);
  const at = Array.from({ length: n }, (_, i) => Math.min(L, i / fps));
  const quats = [[], []];
  let moved = 0;
  const play = poser(root, clip);
  try {
    for (const t of at) {
      play.at(t);
      let changed = false;
      for (let k = 0; k < 4; k++) {
        const over = crossed();
        if (over <= OVERLAP_MOST / 2) break;
        changed = true;
        const hipL = thighs[0].getWorldPosition(new Vector3());
        const hipR = thighs[1].getWorldPosition(new Vector3());
        const out = hipL.clone().sub(hipR).setY(0).normalize();
        // Each foot out by half of what's past the limit, and a margin.
        const push = ((over - OVERLAP_MOST / 2) / 2 + 0.004) * H;
        thighs.forEach((thigh, s) => {
          const hip = thigh.getWorldPosition(new Vector3());
          const foot = feet[s].getWorldPosition(new Vector3());
          const dir = foot.clone().sub(hip);
          const to = dir.clone().addScaledVector(out, s === 0 ? push : -push);
          const turn = new Quaternion().setFromUnitVectors(
            dir.normalize(),
            to.normalize(),
          );
          const q = turn.multiply(thigh.getWorldQuaternion(new Quaternion()));
          thigh.quaternion.copy(
            thigh.parent
              .getWorldQuaternion(new Quaternion())
              .invert()
              .multiply(q),
          );
        });
        root.updateMatrixWorld(true);
      }
      if (changed) moved++;
      thighs.forEach((b, s) => quats[s].push(...b.quaternion.toArray()));
    }
  } finally {
    play.stop();
    setPose(root, rest);
  }
  if (!moved) return { clip, moved };
  const names = new Set(thighs.map((b) => b.name));
  const tracks = clip.tracks
    .filter(
      (tr) =>
        !(names.has(tr.name.split('.')[0]) && tr.name.endsWith('.quaternion')),
    )
    .map((tr) => tr.clone());
  thighs.forEach((b, s) =>
    tracks.push(
      new QuaternionKeyframeTrack(`${b.name}.quaternion`, at, quats[s]),
    ),
  );
  return { clip: new AnimationClip(clip.name, L, tracks), moved };
}

// Bent this far at the hip (degrees; the less bent thigh against the spine)
// a character is sitting, and its feet go down flat from SEATED[0] to
// SEATED[1].
const SEATED = [25, 45];

/** Clip `clip` with the feet planted where it sits: at each frame both
    thighs are bent, each foot (and its toe) is turned as it stood at rest,
    flat on the floor, then round to point where its thigh does. Tripo's sit
    curls the toes down, so a shoe made one piece stood on its tip, and
    turns a foot in until the shoe points at the other one. The legs stay
    where the clip has them. { clip, planted } (`planted`: frames it
    changed); the clip as it was where the character never sits. */
export function plantFeet(root, clip, { body = bodyOf(root), fps = 15 } = {}) {
  if (!body) return { clip, planted: 0 };
  const { sk } = body;
  const R = sk.roles;
  const sides = ['left', 'right'].map((s) => ({
    thigh: R[`${s}Thigh`],
    shin: R[`${s}Shin`],
    foot: R[`${s}Foot`],
  }));
  if (sides.some((x) => !x.thigh || !x.shin || !x.foot) || !R.hips)
    return { clip, planted: 0 };
  for (const x of sides) x.toes = x.foot.children.filter((c) => c.isBone);
  const rest = poseOf(root);
  root.updateMatrixWorld(true);
  const J = (b) => b.getWorldPosition(new Vector3());
  const W = (b) => b.getWorldQuaternion(new Quaternion());
  // At rest: the way the character faces, the hips' turn and each foot's.
  const left = J(R.leftUpperArm || R.leftThigh)
    .sub(J(R.rightUpperArm || R.rightThigh))
    .setY(0)
    .normalize();
  const fwd = left
    .clone()
    .cross(new Vector3(0, 1, 0))
    .normalize();
  const hipsRest = W(R.hips);
  for (const x of sides) {
    x.footRest = W(x.foot);
    x.toesRest = x.toes.map(W);
  }
  // How far a thigh is bent forward (degrees; one swung back is negative).
  const flexOf = (x, spine, facing) => {
    const d = J(x.shin).sub(J(x.thigh)).normalize();
    return (
      (Math.sign(d.dot(facing)) || 1) *
      (180 - (d.angleTo(spine) * 180) / Math.PI)
    );
  };
  const setWorld = (b, q) => {
    b.quaternion.copy(
      b.parent.getWorldQuaternion(new Quaternion()).invert().multiply(q),
    );
    b.updateMatrixWorld(true);
  };
  const L = clip.duration;
  const n = Math.max(2, Math.ceil(L * fps) + 1);
  const at = Array.from({ length: n }, (_, i) => Math.min(L, i / fps));
  const bones = sides.flatMap((x) => [x.foot, ...x.toes]);
  const quats = bones.map(() => []);
  let planted = 0;
  const play = poser(root, clip);
  try {
    for (const t of at) {
      play.at(t);
      const spine = (R.chest ? J(R.chest) : J(R.hips).add(new Vector3(0, 1, 0)))
        .sub(J(R.hips))
        .normalize();
      // Facing: the hips' turn since rest (a foot whose thigh hangs down
      // points this way; one bent forward points along its thigh).
      const facing = fwd
        .clone()
        .applyQuaternion(W(R.hips).multiply(hipsRest.clone().invert()))
        .setY(0)
        .normalize();
      const w = Math.min(...sides.map((x) => flexOf(x, spine, facing)));
      const k = Math.min(
        1,
        Math.max(0, (w - SEATED[0]) / (SEATED[1] - SEATED[0])),
      );
      if (k > 0) {
        planted++;
        for (const x of sides) {
          const along = J(x.shin).sub(J(x.thigh)).setY(0);
          const to =
            along.length() > 0.5 * J(x.shin).distanceTo(J(x.thigh))
              ? along.normalize()
              : facing;
          const yaw = new Quaternion().setFromUnitVectors(fwd, to);
          setWorld(
            x.foot,
            W(x.foot).slerp(yaw.clone().multiply(x.footRest), k),
          );
          x.toes.forEach((toe, i) =>
            setWorld(toe, W(toe).slerp(yaw.clone().multiply(x.toesRest[i]), k)),
          );
        }
      }
      bones.forEach((b, i) => quats[i].push(...b.quaternion.toArray()));
    }
  } finally {
    play.stop();
    setPose(root, rest);
  }
  if (!planted) return { clip, planted };
  const names = new Set(bones.map((b) => b.name));
  const tracks = clip.tracks
    .filter(
      (tr) =>
        !(names.has(tr.name.split('.')[0]) && tr.name.endsWith('.quaternion')),
    )
    .map((tr) => tr.clone());
  bones.forEach((b, i) =>
    tracks.push(
      new QuaternionKeyframeTrack(`${b.name}.quaternion`, at, quats[i]),
    ),
  );
  return { clip: new AnimationClip(clip.name, L, tracks), planted };
}

/** The whole pass on a rigged character and its clips: its shoes made one
    piece in place (holdFeet), then each clip with the legs apart and the
    overlap fix, and the cloth of a clip that sits settled (settle.js).
    { clips, feet, legs, shapes } (`feet`: points reweighted; `legs`: frames
    moved per clip; `shapes`: blend shapes the cloth added). */
export function motionPass(
  root,
  clips,
  { feet = true, legs = true, overlaps = true, cloth = true } = {},
) {
  const held = feet ? holdFeet(root) : null;
  const body = bodyOf(root);
  if (!body) return { clips, feet: held, legs: {}, shapes: 0 };
  const moved = {};
  const out = clips.map((c) => {
    let clip = c;
    if (legs) {
      const r = legsApart(root, clip, { body });
      clip = r.clip;
      moved[c.name] = r.moved;
    }
    if (feet) clip = plantFeet(root, clip, { body }).clip;
    if (overlaps) clip = fixOverlaps(root, clip, { body }).clip;
    return clip;
  });
  const settled = cloth ? settleClips(root, out) : { clips: out, shapes: 0 };
  return {
    clips: settled.clips,
    feet: held,
    legs: moved,
    shapes: settled.shapes,
  };
}
