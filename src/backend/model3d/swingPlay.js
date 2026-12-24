import { PropertyBinding, Quaternion, Vector3 } from 'three';
import { boneRoles } from './bones.js';

/* Hair, a scarf or a cape that swings, played (Part › Swing, the agent's
   swing; springs.js makes the chain). Wherever the model plays: the 3D
   editor (viewport.js), its renders, Export › Code (filScene.js), and VRM
   export's spring bones (vrm.js) take the same chains and settings from here.
   Each frame a chain swings as VRM's spring bones do: it carries on as it was
   going, slowed by drag, pulled back toward its rest by stiffness and down by
   gravity, kept its length and pushed out of the head and body. Only three.js
   and the skeleton's roles (bones.js), so it goes wherever filScene.js goes.

   In the file: each chain's bones (userData.swing: their rest turn, the
   far end on the last, `of` the piece's id on the first) and the piece
   (userData.springs: its settings, the chain's first bone by name, and
   `balls`, the chest's and hips' balls as the editor measured them on the
   body). A file's bones come back from GLTFLoader with their spaces as
   underscores (PropertyBinding.sanitizeNodeName), so names are compared
   as it makes them. */

export const SWING_MOST = 6;
export const SWING_DEFAULT = {
  stiffness: 0.5,
  drag: 0.35,
  gravity: 0.4,
  bones: 4,
};
/** The settings a piece swings with, each 0 to 1 (bones 2 to SWING_MOST). */
export function swingSettings(o = {}, was = SWING_DEFAULT) {
  const n = (x, d) =>
    typeof x === 'number' && Number.isFinite(x)
      ? Math.min(1, Math.max(0, x))
      : d;
  return {
    stiffness: n(o.stiffness, was.stiffness),
    drag: n(o.drag, was.drag),
    gravity: n(o.gravity, was.gravity),
    bones: Math.round(
      Math.min(SWING_MOST, Math.max(2, Number(o.bones) || was.bones)),
    ),
  };
}

/** The skeleton under `root` by role ({ roles: { head: bone, … } }), as
    pose.js skeletonOf finds it. */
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

/** As GLTFLoader names a node. */
export const nodeName = (name) =>
  PropertyBinding.sanitizeNodeName(String(name || ''));
/** How big `o` is drawn: its world scale, the mean of its three. */
export const sizeOf = (o) => {
  const s = o.getWorldScale(new Vector3());
  return (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3 || 1;
};

/** Every piece in `root` that swings: [{ piece, s, bones, tip }], `bones`
    its chain from the first, `tip` the far end in the last bone's space (a
    wide piece, a cape, has three chains side by side: one each). Pieces
    turned off are left out unless `all`. */
export function swingChains(root, { all = false } = {}) {
  const starts = [];
  root.traverse(
    (b) =>
      b.isBone &&
      b.userData?.swing &&
      !b.parent?.userData?.swing &&
      starts.push(b),
  );
  const out = [];
  const taken = new Set();
  root.traverse((o) => {
    const sp = o.userData?.springs;
    if (!sp || (sp.off && !all)) return;
    // Its chains: those made for it (its id on each first bone), else those
    // named as its first and its sides, as a file names them.
    const fid = o.userData.fid;
    const firsts = starts.filter(
      (b) => !taken.has(b) && fid != null && b.userData.swing.of === fid,
    );
    if (!firsts.length)
      for (const name of [
        sp.first,
        ...(Array.isArray(sp.sides) ? sp.sides : []),
      ]) {
        const b = starts.find(
          (x) =>
            !taken.has(x) &&
            x.userData.swing.of == null &&
            nodeName(x.name) === nodeName(name),
        );
        if (b) (firsts.push(b), taken.add(b));
      }
    for (const first of firsts) {
      taken.add(first);
      const bones = [first];
      while (bones.length < SWING_MOST) {
        const next = bones
          .at(-1)
          .children.find((c) => c.isBone && c.userData?.swing);
        if (!next) break;
        bones.push(next);
      }
      const tip = bones.at(-1).userData.swing.tip;
      if (!Array.isArray(tip)) continue;
      out.push({
        piece: o,
        s: swingSettings(sp),
        bones,
        tip: new Vector3().fromArray(tip),
        ...(firsts.length > 1 ? { wide: true } : {}),
      });
    }
  });
  return out;
}

/** The chest's and hips' balls kept in the file ({ chest: [x, y, z, r] },
    each in its bone's own space and size), from the first piece that has them. */
export function keptBalls(root) {
  let kept = null;
  root.traverse((o) => (kept ||= o.userData?.springs?.balls || null));
  return kept && typeof kept === 'object' ? kept : null;
}

// The legs, each a capsule from its bone to the next (a cape kept out of a
// walking leg), and how thick, against the shoulders' span, when it isn't
// measured.
export const LEGS = [
  ['leftThigh', 'leftShin', 0.21],
  ['leftShin', 'leftFoot', 0.15],
  ['rightThigh', 'rightShin', 0.21],
  ['rightShin', 'rightFoot', 0.15],
];
// And the upper arms (a cape's sides kept out of an arm held forward).
export const ARMS = [
  ['leftUpperArm', 'leftForearm', 0.13],
  ['rightUpperArm', 'rightForearm', 0.13],
];
export const LIMBS = [...LEGS, ...ARMS];
/** What a chain stays out of: the head, the chest and the hips as balls,
    and the thighs, shins and upper arms as capsules, [{ role, bone, offset,
    radius, tail }], each in its bone's own space and size (VRM's colliders;
    `tail`, a capsule's far end, only on the limbs), worked out from the
    bones where they are now. The chest, hips and limbs as measured on the
    body (`kept`), else about as wide as the shoulders. */
export function swingColliders(
  root,
  sk = skeletonOf(root),
  kept = keptBalls(root),
) {
  root.updateMatrixWorld(true);
  const at = (r) => sk.roles[r]?.getWorldPosition(new Vector3());
  const head = at('head'),
    neck = at('neck'),
    l = at('leftUpperArm'),
    r = at('rightUpperArm');
  const out = [];
  const span = l && r ? l.distanceTo(r) : 0.3;
  if (head && neck) {
    const b = sk.roles.head;
    out.push({
      role: 'head',
      bone: b,
      offset: b.worldToLocal(head.clone().lerp(neck, -0.4)),
      radius: Math.max(0.05, head.distanceTo(neck) * 0.95) / sizeOf(b),
    });
  }
  for (const role of ['chest', 'hips']) {
    const b = sk.roles[role];
    if (!b) continue;
    const k = kept?.[role];
    if (Array.isArray(k) && k.length === 4 && k.every(Number.isFinite))
      out.push({
        role,
        bone: b,
        offset: new Vector3(k[0], k[1], k[2]),
        radius: k[3],
      });
    else
      out.push({
        role,
        bone: b,
        offset: new Vector3(),
        radius: (span * 0.42) / sizeOf(b),
      });
  }
  for (const [role, to, thick] of LIMBS) {
    const b = sk.roles[role],
      c = sk.roles[to];
    if (!b || !c) continue;
    const k = kept?.[role];
    const radius =
      Array.isArray(k) && k.length === 1 && Number.isFinite(k[0])
        ? k[0]
        : (span * thick) / sizeOf(b);
    out.push({
      role,
      bone: b,
      offset: new Vector3(),
      tail: b.worldToLocal(c.getWorldPosition(new Vector3())),
      radius,
    });
  }
  return out;
}

/* What's held upright (a staff or a spear in a hand, equip.js): as the hand
   swings, it turns back towards straight up about its grip, `strength` of
   the way, so it doesn't swing through the body with the arm. Kept as
   `userData.upright` { grip, axis (its length in its own space), strength, lean
   (radians from upright, its foot out away from the body on its `side`: clear
   of a robe's hem) }, its rest (where it sits on the hand) found as it opens,
   or as it's left after it's moved. */
const UP = new Vector3(0, 1, 0);
export function uprightPieces(root) {
  const out = [];
  root.traverse(
    (o) =>
      o.userData?.upright && !o.userData.upright.off && o.parent && out.push(o),
  );
  return out;
}

/** The nearest points of segments p1–p2 and q1–q2: [on the first, on the
    second, how far along the first, 0 to 1]. */
export function nearestOnSegments(p1, p2, q1, q2) {
  const d1 = p2.clone().sub(p1),
    d2 = q2.clone().sub(q1),
    r = p1.clone().sub(q1);
  const a = d1.dot(d1),
    e = d2.dot(d2),
    f = d2.dot(r);
  const clamp = (x) => Math.min(1, Math.max(0, x));
  let s = 0,
    t = 0;
  if (a <= 1e-12 && e <= 1e-12) return [p1.clone(), q1.clone(), 0];
  if (a <= 1e-12) t = clamp(f / e);
  else {
    const c = d1.dot(r);
    if (e <= 1e-12) s = clamp(-c / a);
    else {
      const b = d1.dot(d2),
        den = a * e - b * b;
      s = den > 1e-12 ? clamp((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) ((t = 0), (s = clamp(-c / a)));
      else if (t > 1) ((t = 1), (s = clamp((b - c) / a)));
    }
  }
  return [
    p1.clone().addScaledVector(d1, s),
    q1.clone().addScaledVector(d2, t),
    s,
  ];
}

/* The swing, played. */
const SIDE = / (left|right)$/;
const DOWN = new Vector3(0, -1, 0);
const STEP = 1 / 60;

/** Every piece in `root` that swings, played each frame: { count,
    tick(dt), reset() }. Its bones swing; the rest of the scene isn't
    touched. `measure(sk)`, when given (the editor's, on the body itself),
    gives the chest's and hips' balls as keptBalls has them, and is asked
    again on each reset; else they're those kept in the file. */
export function createSwing(root, { measure = null } = {}) {
  // Bones by name (as a file names them) set to the turns given ({ name:
  // [x, y, z, w] }): their own, or from bone `inside`'s as it is now.
  const setBones = (pose, inside = null) => {
    const by = new Map();
    root.traverse((b) => b.isBone && by.set(nodeName(b.name), b));
    const frame = inside ? by.get(nodeName(inside)) : null;
    if (inside && !frame) return;
    root.updateMatrixWorld(true);
    const fq = frame?.getWorldQuaternion(new Quaternion());
    for (const [name, q] of Object.entries(pose || {})) {
      const b = by.get(nodeName(name));
      if (!b || !Array.isArray(q) || q.length !== 4) continue;
      if (!fq) b.quaternion.fromArray(q);
      else {
        b.quaternion.copy(
          b.parent
            .getWorldQuaternion(new Quaternion())
            .invert()
            .multiply(fq.clone().multiply(new Quaternion().fromArray(q))),
        );
        b.updateMatrixWorld(true);
      }
    }
    root.updateMatrixWorld(true);
  };
  let chains = [];
  let kept = null;
  // What's held upright: each with its rest on its holder and what was last set.
  let held = [];
  const restOf = (o) => ({ p: o.position.clone(), q: o.quaternion.clone() });
  const scanHeld = () => {
    const was = new Map(held.map((h) => [h.o, h]));
    const now = new Set(uprightPieces(root));
    // A pole taken away gives its arm back.
    for (const h of held)
      if (!now.has(h.o) && h.o.userData.upright?.release)
        setBones(h.o.userData.upright.release);
    held = [...now].map((o) => {
      const h = was.get(o);
      // Moved by someone since it was last set: that's its rest now.
      const moved =
        !h ||
        !h.set ||
        !o.position.equals(h.set.p) ||
        !o.quaternion.equals(h.set.q);
      const rest = moved ? restOf(o) : h.rest;
      return {
        o,
        rest,
        set: null,
        ...(moved || h.below == null
          ? reachOf(o)
          : { below: h.below, above: h.above, thick: h.thick }),
      };
    });
  };
  const holdUp = () => {
    // The arm holding each pole, as equip bent it, over what a motion does.
    for (const h of held)
      if (h.o.userData.upright.hold)
        setBones(
          h.o.userData.upright.hold,
          h.o.userData.upright.holdIn || null,
        );
    // The body's left, flat, for a pole's lean away from it.
    let left = null;
    if (held.some((h) => h.o.userData.upright.lean)) {
      const sk = skeletonOf(root);
      const l = sk.roles.leftUpperArm?.getWorldPosition(new Vector3()),
        r = sk.roles.rightUpperArm?.getWorldPosition(new Vector3());
      if (l && r) {
        left = l.sub(r).setY(0);
        if (left.lengthSq() > 1e-10) left.normalize();
        else left = null;
      }
    }
    for (const h of held) {
      const { o, rest } = h;
      const u = o.userData.upright;
      o.position.copy(rest.p);
      o.quaternion.copy(rest.q);
      o.updateMatrixWorld(true);
      const axis = new Vector3()
        .fromArray(u.axis || [0, 1, 0])
        .transformDirection(o.matrixWorld);
      const lean = left && u.lean ? u.lean : 0;
      // (Its foot out from the body, its top in.)
      const target = lean
        ? UP.clone()
            .multiplyScalar(Math.cos(lean))
            .addScaledVector(
              u.side === 'left' ? left : left.clone().negate(),
              -Math.sin(lean),
            )
        : UP;
      const want = axis
        .clone()
        .lerp(target, Math.min(1, Math.max(0, u.strength ?? 0.85)))
        .normalize();
      if (axis.angleTo(want) > 1e-4) {
        const turn = new Quaternion().setFromUnitVectors(axis, want);
        const grip = o.localToWorld(
          new Vector3().fromArray(u.grip || [0, 0, 0]),
        );
        // Its world place turned about the grip, back into its holder's space.
        const wq = o.getWorldQuaternion(new Quaternion()).premultiply(turn);
        const wp = o
          .getWorldPosition(new Vector3())
          .sub(grip)
          .applyQuaternion(turn)
          .add(grip);
        o.parent.updateMatrixWorld(true);
        const pq = o.parent.getWorldQuaternion(new Quaternion()).invert();
        o.quaternion.copy(pq.multiply(wq));
        o.position.copy(o.parent.worldToLocal(wp));
        o.updateMatrixWorld(true);
      }
      if (h.below > 0) keepClear(h);
      h.set = restOf(o);
    }
  };
  /* A pole kept out of the body as it walks: turned about its grip, the
     part of it below the hand pushed out of each thigh and shin it would
     pass through and the part above out of the head, chest and arms, at
     most 35° from upright (held upright beside a walking robe, a staff cuts
     into the stepping leg's; pushed only at its foot, its top swings into the
     head). */
  const MOST_OFF = (35 * Math.PI) / 180;
  const keepClear = (h) => {
    const { o } = h;
    const u = o.userData.upright;
    const solid = balls();
    const roles = colliderRoles;
    const own = `${u.side === 'left' ? 'left' : 'right'}UpperArm`;
    for (let pass = 0; pass < 4; pass++) {
      o.updateMatrixWorld(true);
      const grip = o.localToWorld(new Vector3().fromArray(u.grip || [0, 0, 0]));
      const axis = new Vector3()
        .fromArray(u.axis || [0, 1, 0])
        .transformDirection(o.matrixWorld);
      const top = grip.clone().addScaledVector(axis, h.above),
        foot = grip.clone().addScaledVector(axis, -h.below);
      let worst = null;
      solid.forEach(([a, b, r], i) => {
        if (roles[i] === own) return;
        const [p, q] = nearestOnSegments(top, foot, a, b);
        const l = p.clone().sub(grip).dot(axis);
        // (Not right by the hand, which can't be turned clear.)
        if (Math.abs(l) < 0.12 * h.below) return;
        const need = r + h.thick + 0.004 * h.below - p.distanceTo(q);
        if (need <= 0) return;
        const away = p.clone().sub(q);
        away.addScaledVector(axis, -away.dot(axis));
        if (away.lengthSq() < 1e-12) return;
        const ang = Math.atan2(need, Math.abs(l));
        if (!worst || ang > worst.ang)
          worst = { ang, dir: away.normalize(), sign: Math.sign(l) };
      });
      if (!worst) break;
      // That part moved that way: its length turned about the grip.
      let want = axis
        .clone()
        .addScaledVector(worst.dir, worst.sign * Math.tan(worst.ang))
        .normalize();
      if (want.angleTo(UP) > MOST_OFF) {
        const flat = want.clone().setY(0).normalize();
        want = UP.clone()
          .multiplyScalar(Math.cos(MOST_OFF))
          .addScaledVector(flat, Math.sin(MOST_OFF));
      }
      if (axis.angleTo(want) < 1e-4) break;
      turnAbout(o, grip, new Quaternion().setFromUnitVectors(axis, want));
    }
  };
  // `o` turned by `turn` (in the world) about `grip`.
  const turnAbout = (o, grip, turn) => {
    const wq = o.getWorldQuaternion(new Quaternion()).premultiply(turn);
    const wp = o
      .getWorldPosition(new Vector3())
      .sub(grip)
      .applyQuaternion(turn)
      .add(grip);
    o.parent.updateMatrixWorld(true);
    o.quaternion.copy(
      o.parent.getWorldQuaternion(new Quaternion()).invert().multiply(wq),
    );
    o.position.copy(o.parent.worldToLocal(wp));
    o.updateMatrixWorld(true);
  };
  // How far below its grip a pole reaches, and how thick it is, at rest.
  const reachOf = (o) => {
    const u = o.userData.upright;
    o.updateMatrixWorld(true);
    const grip = o.localToWorld(new Vector3().fromArray(u.grip || [0, 0, 0]));
    const axis = new Vector3()
      .fromArray(u.axis || [0, 1, 0])
      .transformDirection(o.matrixWorld);
    let below = 0,
      above = 0,
      thick = 0;
    const v = new Vector3(),
      d = new Vector3();
    o.traverse((m) => {
      const pos = m.isMesh && m.geometry?.attributes?.position;
      if (!pos) return;
      const step = Math.max(1, Math.floor(pos.count / 400));
      for (let i = 0; i < pos.count; i += step) {
        d.copy(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)).sub(
          grip,
        );
        const along = d.dot(axis);
        below = Math.max(below, -along);
        above = Math.max(above, along);
        // (Its shaft's thickness, below the hand.)
        if (along < -0.2 * below)
          thick = Math.max(thick, d.addScaledVector(axis, -along).length());
      }
    });
    return { below, above, thick: Math.min(thick, 0.05 * below) };
  };
  const scan = () => {
    scanHeld();
    chains = swingChains(root).map((c) => ({
      ...c,
      cur: [],
      prev: [],
      lens: [],
    }));
    root.updateMatrixWorld(true);
    for (const c of chains) start(c);
    // A wide piece's side chains held at their distance from its middle
    // one, joint by joint, so the cloth between them stays one piece (three
    // chains swinging apart split a cape into ragged strips); its middle swings
    // first.
    for (const c of chains) {
      if (!c.wide || !SIDE.test(c.bones[0].name)) continue;
      const mid = chains.find(
        (x) => x.piece === c.piece && x !== c && !SIDE.test(x.bones[0].name),
      );
      if (mid && mid.cur.length === c.cur.length)
        c.couple = {
          to: mid,
          rest: c.cur.map((p, i) => p.distanceTo(mid.cur[i])),
        };
    }
    chains.sort((a, b) => !!a.couple - !!b.couple);
    kept =
      chains.length || held.length
        ? (measure ? measure(skeletonOf(root)) : null) || keptBalls(root)
        : null;
    // A character's own cloth (springs.cloth: a cape made with it) rests
    // where it was made: each joint, and the cloth after it, keeps the room
    // it has from the body at rest, and is only kept from going nearer.
    // (A cape can hang 12.5 cm from the thigh bones, inside legs measured robe
    // and all, 11 to 14 cm: pushed out, it would stand 19 cm off the back at
    // rest.)
    const solid = chains.some((c) => c.piece.userData.springs?.cloth)
      ? balls()
      : null;
    for (const c of chains) {
      c.room = null;
      if (!solid || !c.piece.userData.springs?.cloth) continue;
      const heads = c.bones.map((b) => b.getWorldPosition(new Vector3()));
      const toward = (p, a, b) => {
        const ab = b.clone().sub(a);
        const l = ab.lengthSq();
        return p.distanceTo(
          a
            .clone()
            .addScaledVector(
              ab,
              l > 1e-12
                ? Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / l))
                : 0,
            ),
        );
      };
      c.room = c.cur.map((p, i) =>
        solid.map(([a, b]) => [
          toward(p, a, b),
          toward(heads[i].clone().add(p).multiplyScalar(0.5), a, b),
        ]),
      );
    }
  };
  // Its tails where they rest now.
  function start(c) {
    c.cur = [];
    c.prev = [];
    c.lens = [];
    c.bones.forEach((b, i) => {
      b.quaternion.fromArray(b.userData.swing.rest);
      b.updateMatrixWorld(true);
      const tail = tailOf(c, i);
      c.cur.push(tail.clone());
      c.prev.push(tail.clone());
      c.lens.push(tail.distanceTo(b.getWorldPosition(new Vector3())));
    });
  }
  // Bone i's tail in the world as it rests from where it is: its child's
  // place, or the far end.
  function tailOf(c, i) {
    const b = c.bones[i];
    const local =
      i + 1 < c.bones.length ? c.bones[i + 1].position.clone() : c.tip.clone();
    return local.applyMatrix4(b.matrixWorld);
  }
  // The head and body in the world as they are this frame: [from, to,
  // radius], a ball's from and to the same point, a leg's its two ends.
  let colliderRoles = [];
  const balls = () => {
    const all = swingColliders(root, skeletonOf(root), kept);
    colliderRoles = all.map((c) => c.role);
    return all.map(({ bone, offset, tail, radius }) => {
      const a = bone.localToWorld(offset.clone());
      return [
        a,
        tail ? bone.localToWorld(tail.clone()) : a,
        radius * sizeOf(bone),
      ];
    });
  };
  const seg = new Vector3(),
    near = new Vector3(),
    mid = new Vector3();
  let left = 0;
  const q = new Quaternion(),
    pq = new Quaternion(),
    restDir = new Vector3(),
    head = new Vector3();
  function step(dt) {
    const solid = balls();
    for (const c of chains) {
      const { stiffness, drag, gravity } = c.s;
      // (A wide piece's kept a little further off than its joints: the cloth
      // between them and between its chains. Hair rests where it lies.)
      const pad = c.wide
        ? (c.reach ??= c.lens.reduce((x, l) => x + l, 0)) * 0.025
        : 0;
      c.bones.forEach((b, i) => {
        b.parent.updateMatrixWorld(true);
        b.parent.getWorldQuaternion(pq);
        head.copy(b.getWorldPosition(new Vector3()));
        // Its rest way, as its parent turns now.
        const rest = new Quaternion().fromArray(b.userData.swing.rest);
        const restWorld = pq.clone().multiply(rest);
        const local =
          i + 1 < c.bones.length
            ? c.bones[i + 1].position.clone()
            : c.tip.clone();
        restDir.copy(local).applyQuaternion(restWorld).normalize();
        const cur = c.cur[i],
          prev = c.prev[i];
        const next = cur
          .clone()
          .add(
            cur
              .clone()
              .sub(prev)
              .multiplyScalar(1 - drag),
          )
          .addScaledVector(restDir, stiffness * 4 * dt)
          .addScaledVector(DOWN, gravity * 2 * dt);
        next.sub(head).normalize().multiplyScalar(c.lens[i]).add(head);
        if (c.couple) {
          const m = c.couple.to.cur[i];
          const away = next.clone().sub(m);
          const d = away.length();
          if (d > 1e-6)
            next
              .copy(m)
              .addScaledVector(away, (d + (c.couple.rest[i] - d) * 0.85) / d)
              .sub(head)
              .normalize()
              .multiplyScalar(c.lens[i])
              .add(head);
        }
        solid.forEach(([a, b, r0], k) => {
          // (Round a leg, a wide piece keeps a fifth more room: a robe's hem
          // swings out behind a calf further than it rests.)
          let r = c.wide && a !== b ? r0 * 1.2 : r0;
          // (Cloth made with the body: no more room than it has at rest.)
          const room = c.room?.[i]?.[k];
          if (room) r = Math.min(r, room[0] - pad);
          // The nearest point of the ball's middle, or of the leg's line.
          seg.subVectors(b, a);
          const l = seg.lengthSq();
          near
            .copy(a)
            .addScaledVector(
              seg,
              l > 1e-12
                ? Math.min(1, Math.max(0, next.clone().sub(a).dot(seg) / l))
                : 0,
            );
          const d = next.distanceTo(near);
          if (d < r + pad && d > 1e-6)
            next
              .sub(near)
              .multiplyScalar((r + pad) / d)
              .add(near)
              .sub(head)
              .normalize()
              .multiplyScalar(c.lens[i])
              .add(head);
          // A wide piece's cloth between this joint and the next kept out
          // too: a cape's bones are a hand's length apart, and a walking calf
          // passes between them.
          if (!c.wide) return;
          const rm = room ? Math.min(r, room[1] - pad) : r;
          mid.copy(head).add(next).multiplyScalar(0.5);
          seg.subVectors(b, a);
          near
            .copy(a)
            .addScaledVector(
              seg,
              l > 1e-12
                ? Math.min(1, Math.max(0, mid.clone().sub(a).dot(seg) / l))
                : 0,
            );
          const dm = mid.distanceTo(near);
          if (dm < rm + pad && dm > 1e-6)
            next
              .addScaledVector(
                mid
                  .clone()
                  .sub(near)
                  .multiplyScalar((rm + pad) / dm - 1),
                2,
              )
              .sub(head)
              .normalize()
              .multiplyScalar(c.lens[i])
              .add(head);
        });
        prev.copy(cur);
        cur.copy(next);
        // Turned so its tail reaches it.
        q.setFromUnitVectors(restDir, next.clone().sub(head).normalize());
        const world = q.multiply(restWorld);
        b.quaternion.copy(pq.invert().multiply(world));
        b.updateMatrixWorld(true);
      });
    }
  }
  scan();
  return {
    get count() {
      return chains.length + held.length;
    },
    tick(dt) {
      if (held.length) holdUp();
      if (!chains.length) return;
      left = Math.min(left + dt, STEP * 6);
      while (left >= STEP) {
        step(STEP);
        left -= STEP;
      }
    },
    /** Found again (a piece made to swing or not), each at rest. */
    reset() {
      left = 0;
      scan();
    },
  };
}
