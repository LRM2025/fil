import {
  AnimationClip,
  AnimationMixer,
  LoopOnce,
  PropertyBinding,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { poseOf, reachWorld, setPose, skeletonOf } from './pose.js';
import { characterParts } from './scene.js';

/* Where a character's motion puts it through itself or the floor. A preset sit
   made for a slim body sinks a knight's gauntlets into his thighs; a walk can
   cross the shins or dip a foot under the floor. Each point of the body moves
   with its bone; the hands, forearms, gear and each leg's lower half are
   checked against the core of the torso, the thighs and the other leg (their
   own points' nearer third around the line between their joints), at frames
   across the clip, against how far they already were at rest. The fix lifts the
   hands out by reaching (pose.js), the gear they hold with them, and the body
   off the floor. */

// The volumes things mustn't go into: a part between two joints.
const VOLUMES = {
  torso: ['hips', 'neck'],
  leftThigh: ['leftThigh', 'leftShin'],
  rightThigh: ['rightThigh', 'rightShin'],
  leftShin: ['leftShin', 'leftFoot'],
  rightShin: ['rightShin', 'rightFoot'],
};
// What goes into what: each moving part and the volumes it's checked
// against (a hand on its own thigh is fine; in it isn't).
const INTO = {
  leftHand: ['torso', 'leftThigh', 'rightThigh'],
  rightHand: ['torso', 'leftThigh', 'rightThigh'],
  leftForearm: ['torso', 'leftThigh', 'rightThigh'],
  rightForearm: ['torso', 'leftThigh', 'rightThigh'],
  leftShin: ['rightThigh', 'rightShin'],
  rightShin: ['leftThigh', 'leftShin'],
  leftFoot: ['rightThigh', 'rightShin'],
  rightFoot: ['leftThigh', 'leftShin'],
};
// Roles a point can move with, each the nearest of these above its bone.
const OWN = [
  ...new Set([
    'hips',
    'spine',
    'chest',
    'neck',
    ...Object.keys(INTO),
    ...Object.values(VOLUMES).flat(),
  ]),
];
const TORSO = ['hips', 'spine', 'chest', 'neck'];
// Deeper than this, past where it was at rest, is an overlap: a share of
// the character's height (about 3.5 cm on a person; armour touching
// armour stays under it), and under the floor (about 2.5 cm).
export const OVERLAP_MOST = 0.02;
// The farthest the fix moves a hand or an elbow at one moment, a share of
// the height (about 14 cm on a person).
const LIFT_MOST = 0.08;
const FLOOR_MOST = 0.015;
// The widest a leg's volume is, a share of the height (plate armour's).
const LEG_MOST = {
  leftThigh: 0.052,
  rightThigh: 0.052,
  leftShin: 0.034,
  rightShin: 0.034,
};
// At most this many points a part, and frames a clip.
const POINTS = 400;
const FRAMES = 40;
const LABEL = {
  leftHand: 'left hand',
  rightHand: 'right hand',
  leftForearm: 'left forearm',
  rightForearm: 'right forearm',
  leftShin: 'left leg',
  rightShin: 'right leg',
  leftFoot: 'left foot',
  rightFoot: 'right foot',
  torso: 'body',
  leftThigh: 'left thigh',
  rightThigh: 'right thigh',
};

const parse = (track) => PropertyBinding.parseTrackName(track.name);
// The clip held at time t (a mixer per clip, kept while one check runs).
export const poser = (root, clip) => {
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  return {
    at(t) {
      mixer.setTime(Math.min(t, clip.duration));
      root.updateMatrixWorld(true);
    },
    stop() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
};
const closest = (p, a, b, out) => {
  const ab = b.clone().sub(a);
  const l = ab.lengthSq();
  const t =
    l > 1e-12 ? Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / l)) : 0;
  return out.copy(a).addScaledVector(ab, t);
};

/** The character in `root` as overlaps are checked: its points by the part
    they move with (a sample, as vertex indices of its skinned meshes), the
    gear worn on its hands, each volume's core radius and its height and
    floor, measured at rest. Null without a skeleton with legs. */
export function bodyOf(root) {
  const sk = skeletonOf(root);
  if (!sk.roles.leftThigh || !sk.roles.rightThigh || !sk.roles.hips)
    return null;
  root.updateMatrixWorld(true);
  const named = new Map(
    OWN.filter((r) => sk.roles[r]).map((r) => [
      sk.roles[r],
      TORSO.includes(r) ? 'torso' : r,
    ]),
  );
  const meshes = [];
  for (const part of characterParts(root))
    part.traverseVisible(
      (o) => o.isSkinnedMesh && o.skeleton && !worn(o) && meshes.push(o),
    );
  if (!meshes.length) return null;
  const all = new Map();
  const v = new Vector3();
  let lo = Infinity,
    hi = -Infinity;
  for (const m of meshes) {
    const si = m.geometry.attributes.skinIndex;
    const sw = m.geometry.attributes.skinWeight;
    const pos = m.geometry.attributes.position;
    if (!si || !sw) continue;
    const roleOf = new Map();
    const of = (b) => {
      if (roleOf.has(b)) return roleOf.get(b);
      let r = null;
      for (let x = b; x?.isBone; x = x.parent)
        if (named.has(x)) {
          r = named.get(x);
          break;
        }
      roleOf.set(b, r);
      return r;
    };
    const step = Math.max(1, Math.floor(pos.count / 60000));
    for (let i = 0; i < pos.count; i += step) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      lo = Math.min(lo, v.y);
      hi = Math.max(hi, v.y);
      let best = 0,
        w = -1;
      for (let k = 0; k < 4; k++)
        if (sw.getComponent(i, k) > w)
          ((w = sw.getComponent(i, k)), (best = si.getComponent(i, k)));
      const r = of(m.skeleton.bones[best]);
      if (!r) continue;
      if (!all.has(r)) all.set(r, []);
      all.get(r).push([m, i]);
    }
  }
  const H = Math.max(hi - lo, 1e-6);
  const parts = {};
  for (const [r, list] of all) {
    const keep = Math.max(1, Math.ceil(list.length / POINTS));
    parts[r] = list.filter((_, i) => i % keep === 0);
  }
  // Each volume's core: the nearer third of its own points around its line
  // (a leg's, the nearer quarter). A skirt or a robe is a leg's points too,
  // and a hand resting on it isn't in the leg: legs come in pairs, so both
  // take the slimmer side's, and none is wider than armour makes one
  // (LEG_MOST), so a robed character's hands rest on the robe rather than
  // hover over it.
  const joints = jointsOf(sk);
  const radius = {};
  for (const [name, [a, b]] of Object.entries(VOLUMES)) {
    const own = parts[name] || [];
    if (!joints[a] || !joints[b] || own.length < 8) continue;
    const c = new Vector3();
    const d = own
      .map(([m, i]) =>
        m
          .getVertexPosition(i, v)
          .applyMatrix4(m.matrixWorld)
          .distanceTo(closest(v, joints[a], joints[b], c)),
      )
      .sort((x, y) => x - y);
    radius[name] = d[Math.floor(d.length * (LEG_MOST[name] ? 0.25 : 1 / 3))];
  }
  for (const [l, r] of [
    ['leftThigh', 'rightThigh'],
    ['leftShin', 'rightShin'],
  ]) {
    const slim = Math.min(
      radius[l] ?? Infinity,
      radius[r] ?? Infinity,
      LEG_MOST[l] * H,
    );
    for (const k of [l, r]) if (radius[k]) radius[k] = slim;
  }
  const gear = [];
  root.traverse((o) => o.userData?.gear && gear.push(o));
  return { root, sk, parts, radius, H, floor: lo, gear };
}
const worn = (o) => {
  for (let x = o; x; x = x.parent)
    if (
      x.userData?.gear ||
      x.userData?.bends ||
      x.userData?.placed === 'beside'
    )
      return true;
  return false;
};
const jointsOf = (sk) =>
  Object.fromEntries(
    Object.entries(sk.roles).map(([r, b]) => [
      r,
      b.getWorldPosition(new Vector3()),
    ]),
  );

/** How deep each part goes into each volume as the character stands now,
    a share of its height: { 'rightHand>rightThigh': depth, … } with the
    floor's (how far its lowest point is under it) as 'floor', and each
    part's deepest point and the way out of it (`out`). */
export function depthsNow(body, only = null) {
  const { sk, parts, radius, H, floor } = body;
  const joints = jointsOf(sk);
  const v = new Vector3();
  const c = new Vector3();
  const depth = {};
  const out = {};
  let low = Infinity;
  const check = (name, points) => {
    for (const into of INTO[name] || []) {
      const [a, b] = VOLUMES[into];
      const r = radius[into];
      if (!r || !joints[a] || !joints[b]) continue;
      let best = 0,
        way = null;
      for (const p of points) {
        const d = r - p.distanceTo(closest(p, joints[a], joints[b], c));
        if (d > best)
          ((best = d), (way = p.clone().sub(c).normalize().multiplyScalar(d)));
      }
      const key = `${name}>${into}`;
      depth[key] = best / H;
      if (way) out[key] = way;
    }
  };
  for (const [name, list] of Object.entries(parts)) {
    if (only && !only.includes(name)) continue;
    const points = list.map(([m, i]) =>
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).clone(),
    );
    for (const p of points) low = Math.min(low, p.y);
    if (INTO[name]) check(name, points);
  }
  // Gear held in a hand goes where the hand goes: checked as the hand.
  for (const g of body.gear) {
    const hand =
      g.userData.gear.slot === 'right_hand'
        ? 'rightHand'
        : g.userData.gear.slot === 'left_hand'
          ? 'leftHand'
          : null;
    if (!hand || (only && !only.includes(hand))) continue;
    const points = [];
    g.updateMatrixWorld(true);
    g.traverseVisible((m) => {
      if (!m.isMesh) return;
      const n = m.geometry.attributes.position.count;
      const step = Math.max(1, Math.floor(n / 200));
      for (let i = 0; i < n; i += step)
        points.push(
          m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).clone(),
        );
    });
    check(hand, points);
  }
  if (!only) depth.floor = Math.max(0, floor - low) / H;
  return { depth, out };
}

/** The overlaps in clip `clip` on the character `root`, or the body bodyOf
    measured (`body`), checked every `every` seconds (at most 40 frames):
    [{ part, into, depth (past rest, a share of the height), at, from, to }]
    deepest first, `into` 'floor' for sinking under it. Its rest pose is
    put back after. */
export function clipOverlaps(
  root,
  clip,
  { body = bodyOf(root), every = 0.1 } = {},
) {
  if (!body || !clip) return [];
  const rest = poseOf(root);
  const base = depthsNow(body).depth;
  const play = poser(root, clip);
  const L = clip.duration;
  const n = Math.min(FRAMES, Math.max(2, Math.ceil(L / every) + 1));
  const found = {};
  try {
    for (let i = 0; i < n; i++) {
      const t = (L * i) / (n - 1);
      play.at(t);
      const { depth } = depthsNow(body);
      for (const [k, d] of Object.entries(depth)) {
        const over = d - Math.max(0, base[k] || 0);
        if (over <= (k === 'floor' ? FLOOR_MOST : OVERLAP_MOST)) continue;
        const f = (found[k] ||= { depth: 0, at: t, from: t, to: t });
        if (over > f.depth) Object.assign(f, { depth: over, at: t });
        f.to = t;
      }
    }
  } finally {
    play.stop();
    setPose(root, rest);
  }
  const r2 = (x) => Math.round(x * 100) / 100;
  return Object.entries(found)
    .map(([k, f]) => {
      const [part, into] = k === 'floor' ? ['body', 'floor'] : k.split('>');
      return {
        part,
        into,
        depth: Math.round(f.depth * 1000) / 1000,
        at: r2(f.at),
        from: r2(f.from),
        to: r2(f.to),
      };
    })
    .sort((a, b) => b.depth - a.depth);
}

/** Whether the fix moves overlap `o`: a hand, a forearm or what a hand
    holds, a leg in the other (keyed apart, motionPass.js), or the body in
    the floor. */
export const fixable = (o) =>
  o.into === 'floor' || /Hand$|Forearm$|Shin$|Foot$/.test(o.part);

/** An overlap in words: "the right hand goes 3% of its height into the right
    thigh, 1.2–3.4 s". */
export function overlapWords(o) {
  const how = `${Math.max(1, Math.round(o.depth * 100))}% of its height`;
  const when = o.from === o.to ? `at ${o.from} s` : `${o.from}–${o.to} s`;
  return o.into === 'floor'
    ? `it sinks ${how} into the floor, ${when}`
    : `the ${LABEL[o.part] || o.part} goes ${how} into the ${LABEL[o.into] || o.into}, ${when}`;
}

/** An overlap in a few words: "the right forearm 6% into the right thigh". */
export function overlapShort(o) {
  const pct = `${Math.max(1, Math.round(o.depth * 100))}%`;
  return o.into === 'floor'
    ? `${pct} into the floor`
    : `the ${LABEL[o.part] || o.part} ${pct} into the ${LABEL[o.into] || o.into}`;
}

/** Clip `clip` with its overlaps taken out, as a new clip of the same name:
    at each frame, a hand or forearm (or what the hand holds) in the body or
    the thighs is lifted out by reaching the hand clear of it, and the
    body raised where it sinks into the floor. { clip, fixed } (`fixed`:
    the overlaps it found before). Its rest pose is put back after. */
export function fixOverlaps(
  root,
  clip,
  { body = bodyOf(root), fps = 15 } = {},
) {
  if (!body)
    throw new Error(
      'Overlaps are checked on a character with a skeleton and legs.',
    );
  const fixed = clipOverlaps(root, clip, { body }).filter(fixable);
  if (!fixed.length) return { clip, fixed };
  const { sk, H } = body;
  const rest = poseOf(root);
  const base = depthsNow(body);
  const arms = {
    leftHand: ['leftUpperArm', 'leftForearm', 'leftHand'],
    rightHand: ['rightUpperArm', 'rightForearm', 'rightHand'],
  };
  const moved = new Set();
  const L = clip.duration;
  const n = Math.max(2, Math.ceil(L * fps) + 1);
  const at = Array.from({ length: n }, (_, i) => Math.min(L, i / fps));
  const quats = {};
  const hips = sk.roles.hips;
  const hipsAt = [];
  const play = poser(root, clip);
  try {
    for (const t of at) {
      play.at(t);
      // Lifted out of the floor: the whole body, by the hips.
      const { depth } = depthsNow(body);
      const sink = (depth.floor - Math.max(0, base.depth.floor || 0)) * H;
      if (sink > 0) {
        const p = hips.getWorldPosition(new Vector3());
        p.y += sink + 0.002 * H;
        hips.position.copy(hips.parent.worldToLocal(p));
        root.updateMatrixWorld(true);
      }
      hipsAt.push(hips.position.toArray());
      // Each arm out of what it's in, a few times over: the elbow lifted at
      // the shoulder by how deep the forearm is, the hand by how deep it is,
      // then reached there. Neither moves more than LIFT_MOST from where the
      // clip had it, so a seated character's hands come up onto their thighs
      // and rest there (lifted again and again, a hand went up to the chin).
      for (const [hand, chain] of Object.entries(arms)) {
        if (!chain.every((r) => sk.roles[r])) continue;
        const fore = hand.replace('Hand', 'Forearm');
        const [upper, elbowBone, handBone] = chain.map((r) => sk.roles[r]);
        const start = handBone.getWorldPosition(new Vector3());
        const elbowStart = elbowBone.getWorldPosition(new Vector3());
        // Where the hand goes: where the clip had it, moved only by its own
        // overlaps (the elbow lifting doesn't take the hand up with it).
        const goal = start.clone();
        for (let k = 0; k < 5; k++) {
          const now = depthsNow(body, [hand, fore]);
          const joints = jointsOf(sk);
          const pushOf = (part, legs) => {
            const push = new Vector3();
            for (const into of INTO[part]) {
              if ((into === 'torso') === legs) continue;
              const key = `${part}>${into}`;
              const over =
                (now.depth[key] || 0) - Math.max(0, base.depth[key] || 0);
              if (over <= OVERLAP_MOST / 2) continue;
              // Square to the volume's line, steady from one try to the next:
              // out of a leg towards the shoulder (up, off a seated thigh),
              // out of the body towards the elbow.
              const [a, b] = VOLUMES[into].map((r) => joints[r]);
              const from = (legs ? upper : elbowBone).getWorldPosition(
                new Vector3(),
              );
              const axis = b.clone().sub(a).normalize();
              const way = from.clone().sub(closest(from, a, b, new Vector3()));
              way.addScaledVector(axis, -way.dot(axis));
              if (way.lengthSq() < 1e-12) way.set(0, 1, 0);
              push.add(way.setLength((over + OVERLAP_MOST / 2) * H));
            }
            return push;
          };
          const pushHand = pushOf(hand, true).add(pushOf(hand, false));
          const foreLeg = pushOf(fore, true);
          const pushBody = pushOf(fore, false);
          if (
            pushHand.lengthSq() + foreLeg.lengthSq() + pushBody.lengthSq() <
            1e-12
          )
            break;
          // The elbow lifted at the shoulder, out of the body or off a thigh
          // (a forearm lying along it), never more than LIFT_MOST from where
          // the clip had it.
          const pushElbow = pushBody.clone().add(foreLeg);
          if (pushElbow.lengthSq() > 1e-12) {
            const shoulder = upper.getWorldPosition(new Vector3());
            const elbow = elbowBone.getWorldPosition(new Vector3());
            const to = elbow.clone().add(pushElbow);
            const went = to.clone().sub(elbowStart);
            if (went.length() > LIFT_MOST * H)
              to.copy(elbowStart).add(went.setLength(LIFT_MOST * H));
            const turn = new Quaternion().setFromUnitVectors(
              elbow.clone().sub(shoulder).normalize(),
              to.sub(shoulder).normalize(),
            );
            const q = turn.multiply(upper.getWorldQuaternion(new Quaternion()));
            upper.quaternion.copy(
              upper.parent
                .getWorldQuaternion(new Quaternion())
                .invert()
                .multiply(q),
            );
            root.updateMatrixWorld(true);
          }
          goal.add(pushHand);
          // However far the tries take it, the hand moves at most LIFT_MOST.
          const went = goal.clone().sub(start);
          if (went.length() > LIFT_MOST * H)
            goal.copy(start).add(went.setLength(LIFT_MOST * H));
          reachWorld(root, hand, goal);
          root.updateMatrixWorld(true);
          moved.add(hand);
        }
        for (const r of chain)
          (quats[sk.roles[r].name] ||= []).push(
            ...sk.roles[r].quaternion.toArray(),
          );
      }
    }
  } finally {
    play.stop();
    setPose(root, rest);
  }
  // The arms that moved, and the hips, as new tracks over the clip's.
  const mine = new Set(
    [...moved].flatMap((h) => arms[h].map((r) => sk.roles[r].name)),
  );
  const lifted =
    hipsAt.some((p, i) => i > 0 && p[1] !== hipsAt[0][1]) ||
    fixed.some((o) => o.into === 'floor');
  const tracks = clip.tracks
    .filter((tr) => {
      const { nodeName, propertyName } = parse(tr);
      return (
        !(mine.has(nodeName) && propertyName === 'quaternion') &&
        !(lifted && nodeName === hips.name && propertyName === 'position')
      );
    })
    .map((tr) => tr.clone());
  for (const name of mine)
    tracks.push(
      new QuaternionKeyframeTrack(`${name}.quaternion`, at, quats[name]),
    );
  if (lifted)
    tracks.push(
      new VectorKeyframeTrack(`${hips.name}.position`, at, hipsAt.flat()),
    );
  return { clip: new AnimationClip(clip.name, L, tracks), fixed };
}
