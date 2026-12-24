import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import { GEAR_SLOTS, isPoleName } from '../../../server/gearPlan.js';
import { aimBone, poseOf, reachWorld, skeletonOf, boneOf } from './pose.js';
import { bodySurface } from './bind.js';
import { handFrameOf } from './meshGrip.js';
import { characterParts } from './scene.js';

/* Gear made apart from its character (server/gearPlan.js) put on the
   character's bones as it stands at rest: a sword closed in the hand's
   grip, a shield on the outer side of the forearm, a cape hanging from the
   shoulders, a scabbard at the hip. Each piece is measured as Tripo makes
   it, standing up its +y, the side drawn facing the viewer towards +x. The
   character's own frame comes from its joints: its left across its
   shoulders, up as the scene's, its front from the two (the editor's +z).
   Its surfaces are measured where a piece rests on them. The model op
   (scene.js, `on`) then has the piece move with its bone. */

const UP = new Vector3(0, 1, 0);
// A pole held in the hand (a staff, a spear, gearPlan.js POLE): about its
// holder's height, upright, its foot on the ground, not a sword's 40% held out.
export const isPole = (gear) =>
  (gear?.kind === 'weapon' || !gear?.kind) && isPoleName(gear?.name);
// `v` without its part along unit `axis`.
const across = (v, axis) =>
  v.clone().sub(axis.clone().multiplyScalar(v.dot(axis)));
const unit = (v, or) => (v.lengthSq() > 1e-12 ? v.normalize() : or.clone());

// Whether `o` is in a piece already worn (on a bone, or bending with the
// body) or a prop put beside (moving with a bone, it's under the
// character's parts).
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
/** A sample of the points of `objects`' meshes as they're drawn now: in the
    world, or in `frame`'s own space (an object's inverse world matrix);
    `body`, the character's own, without what it wears. */
function pointsOf(objects, { most = 40000, frame = null, body = false } = {}) {
  const meshes = [];
  for (const o of objects) {
    o.updateWorldMatrix(true, true);
    o.traverseVisible(
      (m) =>
        m.isMesh && !m.isInstancedMesh && !(body && worn(m)) && meshes.push(m),
    );
  }
  const total = meshes.reduce(
    (n, m) => n + m.geometry.attributes.position.count,
    0,
  );
  const step = Math.max(1, Math.floor(total / most));
  const out = [];
  const v = new Vector3();
  const to = new Matrix4();
  for (const m of meshes) {
    to.copy(m.matrixWorld);
    if (frame) to.premultiply(frame);
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += step)
      out.push(m.getVertexPosition(i, v).applyMatrix4(to).clone());
  }
  return out;
}

/** How piece `obj` is shaped in its own space, along its own axes: its
    face `f` (the side drawn facing the viewer: +x as Tripo makes a piece,
    +z for one thinner front to back along z, made three's way), up its
    length `u` (+y) and across it `s`. `lo`/`hi`/`mid` are its extent along
    each, [f, u, s]; `at(a, b, c)` is the point that far along each; its
    middle line at a height is the centre of its points across a band there
    (the handle's, at the grip); `lean` which way along `s` its heavier top
    leans from the handle (an axe's head), if it clearly does; `backAt(y)`
    the middle of its back at a height, where it rests on what wears it
    (behind a curved shield's middle, not its rim). */
function pieceOf(obj) {
  obj.updateMatrixWorld(true);
  const pts = pointsOf([obj], { frame: obj.matrixWorld.clone().invert() });
  if (!pts.length) throw new Error('That model has nothing to wear.');
  const box = {
    min: new Vector3(Infinity, Infinity, Infinity),
    max: new Vector3(-Infinity, -Infinity, -Infinity),
  };
  for (const p of pts) (box.min.min(p), box.max.max(p));
  const thin = box.max.z - box.min.z < 0.8 * (box.max.x - box.min.x);
  const f = new Vector3(thin ? 0 : 1, 0, thin ? 1 : 0);
  const u = UP.clone();
  const s = f.clone().cross(u);
  const P = pts.map((p) => [p.dot(f), p.y, p.dot(s)]);
  const lo = [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k])));
  const hi = [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k])));
  const mid = lo.map((v, k) => (v + hi[k]) / 2);
  const len = Math.max(hi[1] - lo[1], 1e-6);
  const at = (a, b, c) =>
    f.clone().multiplyScalar(a).addScaledVector(u, b).addScaledVector(s, c);
  const centreAt = (y) => {
    for (const band of [0.02, 0.05, 0.1]) {
      const near = P.filter((p) => Math.abs(p[1] - y) <= band * len);
      if (near.length >= 8) {
        const span = (k) =>
          (Math.min(...near.map((p) => p[k])) +
            Math.max(...near.map((p) => p[k]))) /
          2;
        return [span(0), span(2)];
      }
    }
    return [mid[0], mid[2]];
  };
  const lineAt = (y) => {
    const [a, c] = centreAt(y);
    return at(a, y, c);
  };
  // The top half's points against the handle's line low down: an axe's or
  // a pick's head to one side of it.
  const top = P.filter((p) => p[1] > mid[1]);
  const side =
    top.reduce((sum, p) => sum + p[2], 0) / Math.max(top.length, 1) -
    centreAt(lo[1] + 0.1 * len)[1];
  const lean = Math.abs(side) > 0.04 * len ? Math.sign(side) : 0;
  const backAt = (y) => {
    const wide = 0.15 * (hi[2] - lo[2]);
    const near = P.filter(
      (p) =>
        Math.abs(p[1] - y) <= 0.08 * len && Math.abs(p[2] - mid[2]) <= wide,
    );
    return at(
      near.length ? Math.min(...near.map((p) => p[0])) : lo[0],
      y,
      mid[2],
    );
  };
  // Which way it opens: down its middle, below a collar, a cloak drawn from
  // the front (as Tripo makes one) has cloth only at its back, the front a
  // gap (1: it opens towards +x); a cape drawn from behind has cloth only at
  // its outer face (-1: it opens towards -x, round the body); 0 when it's
  // flat or both (a closed robe). (By how its top wraps, a cloak's front panels
  // near the middle read as flat.)
  const w = hi[2] - lo[2];
  const strip = P.filter(
    (p) =>
      p[1] < hi[1] - 0.1 * len &&
      p[1] > hi[1] - 0.6 * len &&
      Math.abs(p[2] - mid[2]) < 0.04 * w,
  );
  const ahead = strip.filter((p) => p[0] > mid[0]).length,
    back = strip.length - ahead;
  const opens =
    strip.length < 8 || hi[0] - lo[0] < 0.3 * w
      ? 0
      : ahead < back * 0.15
        ? 1
        : back < ahead * 0.15
          ? -1
          : 0;
  // The inside of its back at a height (a cloak's, where it rests on a
  // back): its back half's only, not a collar closing round the neck.
  const innerBackAt = (y) => {
    const near = P.filter(
      (p) =>
        Math.abs(p[1] - y) <= 0.08 * len &&
        Math.abs(p[2] - mid[2]) <= 0.12 * w &&
        p[0] < mid[0],
    );
    return at(
      near.length ? Math.max(...near.map((p) => p[0])) : hi[0],
      y,
      mid[2],
    );
  };
  return {
    f,
    u,
    s,
    lo,
    hi,
    mid,
    len,
    at,
    lineAt,
    lean,
    backAt,
    opens,
    innerBackAt,
  };
}

/** Where piece `obj` goes on the character in `root` to be worn as `gear`
    says ({ name, kind, slot, size, grip, aim }), the character at rest:
    { position, quaternion, scale } in root's own space, the bone it moves
    with (a role, bones.js) and a line saying where it went. Throws when the
    character has no bone for it. */
export function equipFit(root, obj, gear) {
  const slot = GEAR_SLOTS[gear.slot];
  if (!slot)
    throw new Error(
      `Gear goes on ${Object.values(GEAR_SLOTS)
        .map((s) => s.label.toLowerCase())
        .join(', ')}.`,
    );
  const name = gear.name || 'Gear';
  root.updateMatrixWorld(true);
  const sk = skeletonOf(root);
  const at = (role) =>
    boneOf(sk, role)?.getWorldPosition(new Vector3()) || null;
  // The bone it moves with: the slot's, or the nearest the rig has.
  const role = [
    slot.bone,
    ...(slot.bone === 'chest' ? ['spine', 'hips'] : []),
  ].find((r) => boneOf(sk, r));
  if (!role)
    throw new Error(
      `${name} goes on the ${slot.label.toLowerCase()}, and this character has no bone there: rig it first.`,
    );
  const side = gear.slot.startsWith('left')
    ? 'left'
    : gear.slot.startsWith('right')
      ? 'right'
      : null;

  // The character's frame and size.
  const up = UP.clone().transformDirection(root.matrixWorld);
  const ownLeft = new Vector3(1, 0, 0).transformDirection(root.matrixWorld);
  const lS = at('leftUpperArm') || at('leftShoulder'),
    rS = at('rightUpperArm') || at('rightShoulder');
  const left =
    lS && rS ? unit(across(lS.clone().sub(rS), up), ownLeft) : ownLeft;
  const front = left.clone().cross(up).normalize();
  const body = pointsOf(characterParts(root), { body: true });
  if (!body.length) throw new Error('There’s no character here to equip.');
  let lo = Infinity,
    hi = -Infinity;
  for (const p of body)
    ((lo = Math.min(lo, p.dot(up))), (hi = Math.max(hi, p.dot(up))));
  const H = Math.max(hi - lo, 1e-6);
  const spine = at('chest') || at('spine') || at('hips');
  // The furthest the body reaches along `dir` from `from`, among its points
  // within `r` of the line through `from` along `dir` (or of the plane at
  // its height, `flat`).
  const reach = (from, dir, r, { flat = false } = {}) => {
    let best = 0;
    for (const p of body) {
      const d = p.clone().sub(from);
      const t = d.dot(dir);
      const off = flat ? Math.abs(d.dot(up)) : across(d, dir).length();
      if (off <= r && t > best) best = t;
    }
    return best;
  };

  const piece = pieceOf(obj);
  const pole = isPole(gear) && gear.slot.endsWith('hand');
  // (A cape from the shoulders to the lower shin, unless its size says.)
  const size =
    gear.size ||
    (pole ? 1 : gear.kind === 'cape' && gear.slot === 'back' ? 0.7 : 0.4);
  const k = (size * H) / piece.len;
  // Its +x (the side drawn facing the viewer) and +y (its length) in the
  // world; `anchor`, a point of it in its own space, goes to `to`.
  let face, length, anchor, to, where;
  // How far a pole leans out from upright (radians), and which way.
  let lean = 0,
    leanOut = null;
  const arm = () => {
    const elbow = at(side + 'Forearm'),
      wrist = at(side + 'Hand');
    if (!elbow || !wrist)
      throw new Error(
        `${name} needs the character’s ${side} arm, and its rig has none: rig it first.`,
      );
    const out = side === 'left' ? left : left.clone().negate();
    const a = unit(wrist.clone().sub(elbow), out);
    // At rest the thumb points forward, square to the arm, and the back of
    // the hand is square to both, up or out: palms down in a T-pose, to
    // the thighs with the arms down.
    const thumb = unit(across(front, a), front);
    const back = a.clone().cross(thumb);
    if (back.dot(up.clone().add(out)) < 0) back.negate();
    return { elbow, wrist, a, back, thumb };
  };
  if (side && gear.slot.endsWith('hand')) {
    const { wrist, a, back, thumb } = arm();
    // (Where the hand's mesh closes, when the hold found it; else from the forearm's line.)
    const palm =
      gear.gripAt?.isVector3 && pole
        ? gear.gripAt.clone()
        : wrist
            .clone()
            .addScaledVector(a, 0.045 * H)
            .addScaledVector(back, -0.012 * H);
    if (gear.kind === 'shield') {
      // Held by a grip behind its middle: facing along the arm.
      face = a;
      length = unit(across(up, a), up);
      anchor = piece.backAt(piece.mid[1]);
      to = palm.clone().addScaledVector(a, 0.02 * H);
    } else if (pole) {
      // Upright through the hand, its top up, held where its foot meets
      // the ground (or where `grip` says), leaned out only as far as it
      // must to clear the body down to the ground (a robe's flared hem), at
      // most 20°. Away from the body, flat: from its middle out through the
      // hand.
      const mid = (at('hips') || spine).clone();
      const away = across(palm.clone().sub(mid), up);
      const out =
        away.lengthSq() > 1e-10
          ? away.normalize()
          : side === 'left'
            ? left
            : left.clone().negate();
      const handUp = palm.dot(up);
      const thick = size * H * 0.02;
      const along = out.clone().cross(up).normalize();
      lean = 0;
      for (const p of body) {
        const below = handUp - p.dot(up);
        // (Not the hand holding it, which hangs a little below its grip.)
        if (below < 0.12 * H) continue;
        const rel = p.clone().sub(palm);
        if (Math.abs(rel.dot(along)) > 0.07 * H) continue;
        const need = rel.dot(out) + thick + 0.02 * H;
        if (need > 0) lean = Math.max(lean, Math.atan2(need, below));
      }
      lean = Math.min(lean, (20 * Math.PI) / 180);
      leanOut = out;
      // (Its foot out, its top in.)
      length = up
        .clone()
        .multiplyScalar(Math.cos(lean))
        .addScaledVector(out, -Math.sin(lean));
      face = thumb.clone();
      const hold = (palm.dot(up) - lo) / (size * H);
      anchor = piece.lineAt(
        piece.lo[1] +
          (gear.grip ?? Math.min(0.62, Math.max(0.2, hold - 0.01))) * piece.len,
      );
      to = palm;
    } else {
      // Closed in the fist: out of the thumb's side (or the little
      // finger's, a reverse grip), its flat to the side, an axe's head
      // towards the knuckles.
      length = gear.aim === 'reverse' ? thumb.clone().negate() : thumb;
      face = back.clone();
      if (piece.lean && face.clone().cross(length).dot(a) * piece.lean < 0)
        face.negate();
      anchor = piece.lineAt(piece.lo[1] + (gear.grip ?? 0.1) * piece.len);
      to = palm;
    }
    where = `in the ${side} hand${pole ? ', upright, its foot on the ground' : ''}`;
  } else if (side && gear.slot.endsWith('forearm')) {
    const { elbow, wrist, a, back } = arm();
    const mid = elbow.clone().lerp(wrist, 0.55);
    // On the outside of the forearm, its top up the arm towards the elbow:
    // upright at the side as the arm hangs.
    face = back;
    length = a.clone().negate();
    anchor = piece.backAt(piece.mid[1]);
    to = mid.addScaledVector(back, reach(mid, back, 0.05 * H) + 0.008 * H);
    where = `on the ${side} forearm`;
  } else if (gear.slot === 'back') {
    const behind = front.clone().negate();
    const chestY =
      (lS && rS ? lS.clone().add(rS).multiplyScalar(0.5) : spine).dot(up) -
      0.06 * H;
    const from = spine.clone().addScaledVector(up, chestY - spine.dot(up));
    const depth = reach(from, behind, 0.06 * H, { flat: true });
    face = behind;
    if (gear.kind === 'cape' && (gear.cloak || piece.opens > 0)) {
      // A cloak, open down its front (as Tripo makes one from a front
      // view): round the shoulders, its opening in front, the inside of its
      // back on the back at the shoulders' line (hung behind as a back
      // panel, it stands off the body like a block).
      face = front;
      length = up.clone();
      anchor = piece
        .innerBackAt(piece.hi[1] - 0.12 * piece.len)
        .addScaledVector(piece.u, 0.12 * piece.len);
      to = from
        .addScaledVector(behind, depth + 0.006 * H)
        .addScaledVector(up, 0.07 * H);
    } else if (gear.kind === 'cape') {
      // Hanging from the shoulders, its top at their line.
      length = up.clone();
      anchor = piece
        .backAt(piece.hi[1] - 0.04 * piece.len)
        .addScaledVector(piece.u, 0.04 * piece.len);
      to = from
        .addScaledVector(behind, depth + 0.006 * H)
        .addScaledVector(up, 0.07 * H);
    } else {
      // Across the back: a sword's tip low on the left (its hilt over the
      // right shoulder), a quiver's top over it.
      length =
        gear.kind === 'weapon'
          ? unit(
              up.clone().multiplyScalar(-0.85).addScaledVector(left, 0.5),
              up,
            )
          : unit(
              up.clone().multiplyScalar(0.9).addScaledVector(left, -0.35),
              up,
            );
      anchor = piece.backAt(piece.mid[1]);
      to = from.addScaledVector(behind, depth + 0.01 * H);
    }
    where =
      gear.kind === 'cape' && piece.opens > 0
        ? 'round the shoulders, open in front'
        : 'on the back';
  } else {
    const hips = at('hips');
    const out = side === 'left' ? left : left.clone().negate();
    const width = reach(hips, out, 0.05 * H, { flat: true });
    face = out;
    if (gear.kind === 'weapon') {
      // Hanging from the belt: the hilt up in front, the tip low behind.
      length = unit(
        up.clone().multiplyScalar(-0.8).addScaledVector(front, -0.55),
        up.clone().negate(),
      );
      anchor = piece.lineAt(piece.lo[1] + 0.25 * piece.len);
      to = hips
        .clone()
        .addScaledVector(out, width + 0.03 * H)
        .addScaledVector(front, 0.02 * H);
    } else {
      length = up.clone();
      anchor = piece.backAt(piece.mid[1]);
      to = hips
        .clone()
        .addScaledVector(out, width + 0.006 * H)
        .addScaledVector(up, -0.05 * H);
    }
    where = `at the ${side} hip`;
  }
  // Its own axes to the world's: its face to `face` (made square to its
  // length), up its length along `length`.
  const y = unit(length.clone(), up);
  const x = unit(across(face, y), front);
  const z = x.clone().cross(y);
  const own = new Matrix4().makeBasis(piece.f, piece.u, piece.s);
  const q = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(x, y, z).multiply(own.transpose()),
  );
  const position = to
    .clone()
    .sub(anchor.clone().multiplyScalar(k).applyQuaternion(q));
  // In root's own space, where the model op keeps it.
  const world = new Matrix4().compose(position, q, new Vector3(k, k, k));
  const local = root.matrixWorld.clone().invert().multiply(world);
  const out = {
    position: new Vector3(),
    quaternion: new Quaternion(),
    scale: new Vector3(),
  };
  local.decompose(out.position, out.quaternion, out.scale);
  return {
    ...out,
    bone: role,
    // A pole stays upright as the hand swings (swingPlay.js): about its grip, along its length.
    ...(pole
      ? {
          upright: {
            grip: anchor.toArray(),
            axis: piece.u.toArray(),
            strength: 0.85,
            lean: Math.round(lean * 1000) / 1000,
            side,
          },
        }
      : {}),
    ...(pole && leanOut ? { leanOut: leanOut.toArray() } : {}),
    fact: `${name} ${where}, ${Math.round(((k * piece.len) / H) * 100)}% of the character’s height`,
  };
}

/** Piece `obj` set where `equipFit` puts it, in root's own space (the
    model op adds it there with `keep`, then has it move with `bone`). */
/* A pole is held as a game character carries a staff: the arm bent, the
   forearm forward from the elbow, the hand at the waist, so the pole stands
   beside it rather than up along a hanging forearm and through the sleeve. The
   arm stays so against the chest while motions play (swingPlay.js holds it:
   kept as each bone's turn from the chest's, `holdIn`, since a walk's own
   shoulder and spine turns carried an arm kept as its joints' turns to the
   middle of the body, the staff into the stepping legs), and is given back when
   the pole goes. */
const HOLD_ROLES = (side) => [
  `${side}UpperArm`,
  `${side}Forearm`,
  `${side}Hand`,
];
function holdPose(root, side) {
  const sk = skeletonOf(root);
  const roles = HOLD_ROLES(side);
  if (!roles.every((r) => boneOf(sk, r))) return null;
  root.updateMatrixWorld(true);
  const pos = (r) => boneOf(sk, r).getWorldPosition(new Vector3());
  const l = pos('leftUpperArm'),
    r = pos('rightUpperArm');
  const up = UP.clone();
  const left = across(l.clone().sub(r), up).normalize();
  const front = left.clone().cross(up).normalize();
  const out = side === 'left' ? left : left.clone().negate();
  const release = Object.fromEntries(
    roles.map((x) => [boneOf(sk, x).name, boneOf(sk, x).quaternion.toArray()]),
  );
  const toRoot = (v) =>
    v.transformDirection(root.matrixWorld.clone().invert()).toArray();
  // (Out to the side catches a robe's wide sleeve.)
  aimBone(
    root,
    `${side}UpperArm`,
    toRoot(
      up
        .clone()
        .multiplyScalar(-0.93)
        .addScaledVector(front, 0.22)
        .addScaledVector(out, 0.12),
    ),
  );
  aimBone(
    root,
    `${side}Forearm`,
    toRoot(
      front
        .clone()
        .multiplyScalar(0.8)
        .addScaledVector(up, -0.45)
        .addScaledVector(out, 0.1),
    ),
  );
  aimBone(
    root,
    `${side}Hand`,
    toRoot(
      front
        .clone()
        .multiplyScalar(0.85)
        .addScaledVector(up, -0.35)
        .addScaledVector(out, 0.12),
    ),
  );
  root.updateMatrixWorld(true);
  // Out to the side as far as it must be for the pole to stand clear of
  // the body below the hand: legs and a robe's hem swing forwards and back
  // in a walk, not out (held 10% of the height out, a staff stands inside a
  // walking robe's reach, 18%).
  const surf = bodySurface(root);
  const mid = (boneOf(sk, 'hips') || boneOf(sk, 'spine'))?.getWorldPosition(
    new Vector3(),
  );
  if (surf && mid) {
    const arm = new Set();
    boneOf(sk, `${side}UpperArm`).traverse((b) => b.isBone && arm.add(b));
    const hand = pos(`${side}Hand`);
    const H = surf.H;
    const p = new Vector3();
    const at = surf.geometry.attributes.position;
    let reach = -Infinity;
    for (let i = 0; i < at.count; i++) {
      let best = -1,
        w = -1;
      for (let k = 0; k < 4; k++)
        if (surf.wt[i * 4 + k] > w)
          ((w = surf.wt[i * 4 + k]), (best = surf.idx[i * 4 + k]));
      if (arm.has(surf.bones[best])) continue;
      p.fromBufferAttribute(at, i);
      if (p.dot(up) > hand.dot(up) - 0.06 * H) continue;
      reach = Math.max(reach, p.sub(mid).dot(out));
    }
    const now = hand.clone().sub(mid).dot(out);
    const want = reach + 0.035 * H;
    if (Number.isFinite(reach) && want > now) {
      reachWorld(root, `${side}Hand`, hand.addScaledVector(out, want - now));
      root.updateMatrixWorld(true);
    }
  }
  // The hand turned about its length so its palm faces in, towards the
  // body, its thumb up, as a staff is held, and the pole put through that
  // palm (`gripAt`), not where a hand hanging palm down would hold it: a
  // palm-down hand's fingers close over the shaft.
  let gripAt = null;
  const handBone = boneOf(sk, `${side}Hand`);
  const was = handFrameOf(root, side);
  if (was && mid) {
    const way = new Vector3(...was.way);
    const palm = new Vector3(...was.palm);
    const inward = mid
      .clone()
      .sub(new Vector3(...was.wrist))
      .setY(0);
    inward.addScaledVector(way, -inward.dot(way));
    palm.addScaledVector(way, -palm.dot(way));
    if (inward.lengthSq() > 1e-10 && palm.lengthSq() > 1e-10) {
      inward.normalize();
      palm.normalize();
      const angle = Math.atan2(
        palm.clone().cross(inward).dot(way),
        palm.dot(inward),
      );
      const turn = new Quaternion().setFromAxisAngle(way, angle);
      const wq = handBone
        .getWorldQuaternion(new Quaternion())
        .premultiply(turn);
      handBone.quaternion.copy(
        handBone.parent
          .getWorldQuaternion(new Quaternion())
          .invert()
          .multiply(wq),
      );
      root.updateMatrixWorld(true);
    }
    // (In the palm by the knuckles, where a grip sits, clear of a cuff at the wrist.)
    const now = handFrameOf(root, side);
    if (now)
      gripAt = new Vector3(...now.grip).addScaledVector(
        new Vector3(...now.way),
        now.length * 0.12,
      );
  }
  const frame = sk.roles.chest || sk.roles.spine || sk.roles.hips;
  if (!frame) {
    const pose = poseOf(root);
    return {
      hold: Object.fromEntries(Object.keys(release).map((n) => [n, pose[n]])),
      release,
    };
  }
  const inFrame = frame.getWorldQuaternion(new Quaternion()).invert();
  const round = (q) => q.toArray().map((x) => Math.round(x * 1e6) / 1e6);
  return {
    hold: Object.fromEntries(
      roles.map((x) => [
        boneOf(sk, x).name,
        round(
          inFrame
            .clone()
            .multiply(boneOf(sk, x).getWorldQuaternion(new Quaternion())),
        ),
      ]),
    ),
    holdIn: frame.name,
    release,
    ...(gripAt ? { gripAt } : {}),
  };
}

export function placeGear(root, obj, gear) {
  const pole = isPole(gear) && String(gear.slot).endsWith('hand');
  const side = String(gear.slot).startsWith('left') ? 'left' : 'right';
  // (The arm bent to hold it first: the fit is measured on it.)
  const held = pole ? holdPose(root, side) : null;
  // A cloak equipped as a cape: its front panels cut away, so it hangs from
  // the shoulders down the back and a robe, an arm or what's held in front
  // doesn't push through it (worn whole over a robe and a staff arm, a cloak
  // cuts well into both).
  let cut = 0;
  if (gear.kind === 'cape' && gear.slot === 'back') {
    const piece = pieceOf(obj);
    if (piece.opens > 0) cut = cutFront(obj, piece);
  }
  const fit = equipFit(root, obj, {
    ...gear,
    ...(held?.gripAt ? { gripAt: held.gripAt } : {}),
    ...(cut ? { cloak: true } : {}),
  });
  obj.position.copy(fit.position);
  obj.quaternion.copy(fit.quaternion);
  obj.scale.copy(fit.scale);
  obj.userData.gear = {
    slot: gear.slot,
    ...(gear.asset ? { asset: gear.asset } : {}),
  };
  const { gripAt, ...kept } = held || {};
  if (fit.upright) obj.userData.upright = { ...fit.upright, ...kept };
  else delete obj.userData.upright;
  if (cut)
    return {
      ...fit,
      fact: `${fit.fact}, its front panels cut away so it hangs as a cape (${cut.toLocaleString('en-US')} triangles)`,
    };
  return held
    ? { ...fit, fact: `${fit.fact}, the ${side} arm bent to hold it` }
    : fit;
}

/** Piece `obj`'s front cut away (`piece`, pieceOf's, its front its +x):
    every triangle with a corner further forward than `keep` of the way
    from its back to its front taken out of its meshes, their unused points
    with them. The triangles taken out. */
function cutFront(obj, piece, keep = 0.5) {
  obj.updateMatrixWorld(true);
  const inv = obj.matrixWorld.clone().invert();
  const limit = piece.lo[0] + keep * (piece.hi[0] - piece.lo[0]);
  const v = new Vector3();
  let cut = 0;
  obj.traverse((m) => {
    const g = m.isMesh && m.geometry;
    const pos = g?.attributes?.position;
    if (!pos) return;
    const toObj = inv.clone().multiply(m.matrixWorld);
    const ahead = new Uint8Array(pos.count);
    for (let i = 0; i < pos.count; i++)
      ahead[i] =
        v.fromBufferAttribute(pos, i).applyMatrix4(toObj).dot(piece.f) > limit
          ? 1
          : 0;
    const idx = g.index ? g.index.array : null;
    const tris = (idx ? idx.length : pos.count) / 3;
    const corner = (t, k) => (idx ? idx[t * 3 + k] : t * 3 + k);
    const keepIdx = [];
    for (let t = 0; t < tris; t++) {
      if (ahead[corner(t, 0)] || ahead[corner(t, 1)] || ahead[corner(t, 2)])
        cut++;
      else keepIdx.push(corner(t, 0), corner(t, 1), corner(t, 2));
    }
    if (keepIdx.length === tris * 3) return;
    const to = new Int32Array(pos.count).fill(-1);
    const used = [];
    for (const i of keepIdx)
      if (to[i] < 0) ((to[i] = used.length), used.push(i));
    const ng = new BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) {
      const out = new attr.array.constructor(used.length * attr.itemSize);
      used.forEach((i, j) => {
        for (let c = 0; c < attr.itemSize; c++)
          out[j * attr.itemSize + c] = attr.getComponent(i, c);
      });
      ng.setAttribute(
        name,
        new BufferAttribute(out, attr.itemSize, attr.normalized),
      );
    }
    ng.setIndex(keepIdx.map((i) => to[i]));
    ng.computeBoundingBox();
    ng.computeBoundingSphere();
    m.geometry = ng;
    // (Both sides drawn: its inside shows now.)
    for (const mat of [m.material].flat()) if (mat) mat.side = DoubleSide;
  });
  return cut;
}
