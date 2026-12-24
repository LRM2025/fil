import {
  Bone,
  Box3,
  BufferAttribute,
  DoubleSide,
  Matrix4,
  Ray,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three';
import { bodySurface } from './bind.js';
import { facingFlat, skeletonOf } from './pose.js';
import {
  createSwing as playSwing,
  LEGS,
  LIMBS,
  SWING_DEFAULT,
  sizeOf,
  swingSettings,
} from './swingPlay.js';

/* Hair, a scarf or a cape that swings (Part › Swing, the agent's swing):
   physics as a game character's soft parts have it, beside the rigid bodies
   Preview already plays. A chain of bones is put down the piece, from where it
   hangs on the body to its far end, the piece skinned to it (a piece that bends
   with the body keeps the body's weights where it's fastened), and each frame
   the chain swings as VRM's spring bones do (swingPlay.js, which plays it
   wherever the model plays). Kept in the file (the bones, and userData.springs
   on the piece), so it plays again when the model opens, in its code copies,
   its renders and VRM.

   A character's own cloth swings too (clothOf): a cape or a long coat made
   as one model with it, as Gear up does (Tripo weights it to the thighs and
   calves it hangs behind, so it scissors with them in a walk). What hangs clear
   behind the legs swings from the hips; the rest stays as rigged. */

export { SWING_MOST, swingSettings } from './swingPlay.js';

const meshesOf = (part) => {
  const out = [];
  part.traverse(
    (o) =>
      o.isMesh &&
      !o.isInstancedMesh &&
      o.geometry?.attributes?.position &&
      out.push(o),
  );
  return out;
};

/** The bone a piece hangs from: the one it's on, else (a piece bending
    with the body) the one moving its points nearest that bone's own place
    most, else the head. */
function anchorOf(root, part) {
  for (let x = part.parent; x; x = x.parent) if (x.isBone) return x;
  const sk = skeletonOf(root);
  const tally = new Map();
  for (const m of meshesOf(part)) {
    if (!m.isSkinnedMesh) continue;
    const si = m.geometry.attributes.skinIndex,
      sw = m.geometry.attributes.skinWeight;
    for (let i = 0; i < si.count; i += 7)
      for (let k = 0; k < 4; k++) {
        const b = m.skeleton.bones[si.getComponent(i, k)];
        if (b) tally.set(b, (tally.get(b) || 0) + sw.getComponent(i, k));
      }
  }
  // The most-weighted bone that's highest up the body (a cape hangs from
  // the chest, not the thighs it brushes).
  const ranked = [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (ranked.length)
    return ranked.sort(
      (a, b) =>
        b[0].getWorldPosition(new Vector3()).y -
        a[0].getWorldPosition(new Vector3()).y,
    )[0][0];
  return sk.roles.head || null;
}

/** Points of `part` in the world, sampled. */
function pointsOf(part, most = 6000) {
  const out = [];
  const meshes = meshesOf(part);
  const total = meshes.reduce(
    (n, m) => n + m.geometry.attributes.position.count,
    0,
  );
  const step = Math.max(1, Math.floor(total / most));
  const v = new Vector3();
  for (const m of meshes)
    for (let i = 0; i < m.geometry.attributes.position.count; i += step)
      out.push(
        (m.isSkinnedMesh
          ? m.getVertexPosition(i, v)
          : v.fromBufferAttribute(m.geometry.attributes.position, i)
        )
          .clone()
          .applyMatrix4(m.matrixWorld),
      );
  return out;
}

/** Where a chain goes down `part` hanging from `anchor`: from the tenth of
    its points nearest the anchor to the tenth farthest from those. */
export function chainLine(points, anchorAt) {
  const by = points
    .map((p) => [p, p.distanceTo(anchorAt)])
    .sort((a, b) => a[1] - b[1]);
  const k = Math.max(1, Math.floor(by.length / 10));
  const root = by
    .slice(0, k)
    .reduce((s, [p]) => s.add(p), new Vector3())
    .divideScalar(k);
  const far = points
    .map((p) => [p, p.distanceTo(root)])
    .sort((a, b) => b[1] - a[1]);
  const tip = far
    .slice(0, k)
    .reduce((s, [p]) => s.add(p), new Vector3())
    .divideScalar(k);
  return { root, tip };
}

/** Where the anchor's own part of the body is (the head, for hair on it):
    the box of the body's points it and the bones under it move most, or
    null. What's worn there stays fastened (a hair cap round the head);
    only what hangs past it swings. */
function anchorRegion(root, anchor, part) {
  const body = bodySurface(root, part);
  if (!body) return null;
  const own = new Set();
  body.bones.forEach((b, i) => {
    for (let x = b; x?.isBone; x = x.parent)
      if (x === anchor) return void own.add(i);
  });
  if (!own.size) return null;
  const box = new Box3(),
    v = new Vector3();
  const pos = body.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let best = -1,
      w = -1;
    for (let k = 0; k < 4; k++)
      if (body.wt[i * 4 + k] > w)
        ((w = body.wt[i * 4 + k]), (best = body.idx[i * 4 + k]));
    if (own.has(best)) box.expandByPoint(v.fromBufferAttribute(pos, i));
  }
  return box.isEmpty() ? null : box;
}

/** A wide piece's three lines down it, side by side (a cape, a sheet of
    hair: more than 30% as wide as it's long), or null: { lat (across it), mid,
    half (where it is across, and half how wide), cols: [{ root, tip, at }] },
    `at` each line's place across it, -1 to 1. One chain down its middle keeps
    only that out of the body: its sides cut into the walking legs and an
    arm. */
const SIDES = [-0.62, 0, 0.62];
function columnsOf(points, anchorAt, from, axis, len) {
  // Across it: the way its points spread most, square to its length.
  const e1 = new Vector3(1, 0, 0);
  if (Math.abs(e1.dot(axis)) > 0.9) e1.set(0, 0, 1);
  e1.addScaledVector(axis, -e1.dot(axis)).normalize();
  const e2 = axis.clone().cross(e1);
  const d = new Vector3();
  const xy = points.map((p) => (d.subVectors(p, from), [d.dot(e1), d.dot(e2)]));
  const mx = xy.reduce((q, [x]) => q + x, 0) / xy.length,
    my = xy.reduce((q, [, y]) => q + y, 0) / xy.length;
  let sxx = 0,
    syy = 0,
    sxy = 0;
  for (const [x, y] of xy)
    ((sxx += (x - mx) ** 2),
      (syy += (y - my) ** 2),
      (sxy += (x - mx) * (y - my)));
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const lat = e1
    .clone()
    .multiplyScalar(Math.cos(th))
    .addScaledVector(e2, Math.sin(th));
  const across = points
    .map((p) => d.subVectors(p, from).dot(lat))
    .sort((a, b) => a - b);
  const lo = across[Math.floor(across.length * 0.03)],
    hi = across[Math.floor(across.length * 0.97)];
  if (!(hi - lo > 0.3 * len)) return null;
  const mid = (lo + hi) / 2,
    half = (hi - lo) / 2;
  const cols = SIDES.map((at) => {
    const band = points.filter(
      (p) => Math.abs((d.subVectors(p, from).dot(lat) - mid) / half - at) < 0.2,
    );
    return band.length < 8 ? null : { ...chainLine(band, anchorAt), at };
  });
  return cols.every((c) => c && c.root.distanceTo(c.tip) > 0.5 * len)
    ? { lat, mid, half, cols }
    : null;
}
/** How much of a point `at` across a wide piece goes with each of its three lines. */
const sideShares = (at) => {
  const [l, , r] = SIDES;
  if (at <= l) return [1, 0, 0];
  if (at >= r) return [0, 0, 1];
  if (at < 0) return [1 - (at - l) / -l, (at - l) / -l, 0];
  return [0, 1 - at / r, at / r];
};

/** How far along root → tip point `p` is, 0 to 1. */
const along = (p, root, axis, len) =>
  Math.min(1, Math.max(0, p.clone().sub(root).dot(axis) / len));

/* A character's own cloth. */
// (Gear worn or held: not the body.)
const gearOf = (o) => {
  for (let x = o; x; x = x.parent)
    if (
      x.userData?.bends ||
      x.userData?.gear ||
      x.userData?.worn ||
      x.userData?.placed === 'beside'
    )
      return true;
  return false;
};
/** The body's own skinned meshes in `part` (or `part` itself), on the
    skeleton with these hips: not gear worn on it, nor a piece that swings. */
function bodyMeshesIn(part, hips) {
  const out = [];
  part.traverse((o) => {
    if (
      !o.isSkinnedMesh ||
      !o.skeleton ||
      !o.geometry?.attributes?.skinIndex ||
      !o.skeleton.bones.includes(hips)
    )
      return;
    if (gearOf(o) || (o.userData?.springs && !o.userData.springs.cloth)) return;
    out.push(o);
  });
  return out;
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The nearest point of segment a–b to `p`, and how far along, 0 to 1. */
const onSegment = (p, a, b, into) => {
  const ab = into.subVectors(b, a);
  const l = ab.lengthSq();
  const t =
    l > 1e-12
      ? Math.min(
          1,
          Math.max(
            0,
            (p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z,
          ) / l,
        )
      : 0;
  return [into.copy(a).addScaledVector(ab, t), t];
};
// How far behind the legs' own back cloth begins, and is all cloth, against
// the character's height: on a robed game character the legs and robe lie 0 to
// 6% behind the leg bones, the cape 8.5 to 12%; the legs' own backs about 4%.
const CLOTH_FROM = 0.02,
  CLOTH_ALL = 0.045;
/** What of a rigged character's own mesh hangs clear behind its legs below
    its hips, to swing as cloth: { anchor (the hips bone), meshes: [{ mesh,
    share }], points (the world, sampled), count }, each point's `share` of
    it 0 to 1, or null when nothing does. The share changes smoothly with
    how far behind the legs' own backs a point is, so the cloth doesn't
    tear from the body where it joins it (a cape's sides into a robe). Read
    as the character stands now: at rest. */
export function clothOf(root, part) {
  root.updateMatrixWorld(true);
  const sk = skeletonOf(root);
  const hips = sk.roles.hips;
  const legs = LEGS.map(([a, b]) => [sk.roles[a], sk.roles[b]]);
  if (!hips || legs.some(([a, b]) => !a || !b)) return null;
  const meshes = bodyMeshesIn(part, hips);
  if (!meshes.length) return null;
  const [fx, fz] = facingFlat(root, sk);
  const back = new Vector3(-fx, 0, -fz)
    .transformDirection(root.matrixWorld)
    .setY(0);
  if (back.lengthSq() < 1e-10) return null;
  back.normalize();
  const segs = legs.map(([a, b]) => [
    a.getWorldPosition(new Vector3()),
    b.getWorldPosition(new Vector3()),
  ]);
  const hipY = hips.getWorldPosition(new Vector3()).y;
  // Each foot, from the ankle to the toes: a shoe's heel is behind the
  // ankle (Tripo's at the floor) and stays a foot (else the heels are pulled
  // along the floor behind the stepping feet).
  const feet = ['leftFoot', 'rightFoot'].map((r) => {
    const f = sk.roles[r];
    const toe = f.children.find((c) => c.isBone);
    const a = f.getWorldPosition(new Vector3());
    return [a, toe ? toe.getWorldPosition(new Vector3()) : a.clone()];
  });
  // Its points, as drawn now.
  const at = meshes.map((m) => {
    const n = m.geometry.attributes.position.count;
    const pos = new Float32Array(n * 3);
    const v = new Vector3();
    for (let i = 0; i < n; i++)
      m.getVertexPosition(i, v)
        .applyMatrix4(m.matrixWorld)
        .toArray(pos, i * 3);
    return pos;
  });
  let lo = Infinity,
    hi = -Infinity;
  for (const pos of at)
    for (let i = 1; i < pos.length; i += 3)
      ((lo = Math.min(lo, pos[i])), (hi = Math.max(hi, pos[i])));
  const tall = hi - lo;
  if (!(tall > 1e-4)) return null;
  // Each leg's own back: how far behind its bone the body's surface is, at
  // seven places down each thigh and shin (the first surface a ray back
  // from the bone meets: the leg's skin, inside a robe and a cape).
  const surface = bodySurface(root, null, { leaveSwing: true });
  if (!surface) return null;
  const ray = new Ray();
  const ALONG = [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1];
  const backs = segs.map(([a, b]) =>
    ALONG.map((t) => {
      const hit = surface.bvh.raycastFirst(
        ray.set(a.clone().lerp(b, t), back),
        DoubleSide,
      );
      return hit && hit.distance < 0.2 * tall ? hit.distance : null;
    }),
  );
  const known = backs
    .flat()
    .filter((d) => d != null)
    .sort((x, y) => x - y);
  if (!known.length) return null;
  const typical = known[Math.floor(known.length / 2)];
  // (A ray that met something well past a leg's usual back met what's
  // behind it, the cape itself or the seat above the thigh: the leg's
  // usual back there.)
  const most = Math.max(typical * 1.6, typical + 0.02 * tall);
  const backAt = (s, t) => {
    const row = backs[s];
    const x = t * (ALONG.length - 1);
    const j = Math.min(ALONG.length - 2, Math.floor(x));
    const p = row[j] != null && row[j] <= most ? row[j] : typical,
      q = row[j + 1] != null && row[j + 1] <= most ? row[j + 1] : typical;
    return p + (q - p) * (x - j);
  };
  // Each point's share: none above the hips, all where it's well behind
  // the leg it's nearest and a little below them.
  const v = new Vector3(),
    q = new Vector3(),
    best = new Vector3();
  const out = [];
  let count = 0;
  let top = -Infinity,
    bottom = Infinity;
  meshes.forEach((m, k) => {
    const pos = at[k];
    const n = pos.length / 3;
    const share = new Float32Array(n);
    let any = 0;
    for (let i = 0; i < n; i++) {
      v.fromArray(pos, i * 3);
      if (v.y >= hipY) continue;
      let d = Infinity,
        s = 0,
        st = 0;
      segs.forEach(([a, b], j) => {
        const [p, t] = onSegment(v, a, b, q);
        const e = p.distanceToSquared(v);
        if (e < d) ((d = e), (s = j), (st = t), best.copy(p));
      });
      const behind = v.clone().sub(best).dot(back) - backAt(s, st);
      // (Fading in below the hips: the seat isn't cloth; nor round the feet.)
      let foot = Infinity;
      for (const [a, b] of feet)
        foot = Math.min(foot, onSegment(v, a, b, q)[0].distanceTo(v));
      const x =
        smooth(CLOTH_FROM * tall, CLOTH_ALL * tall, behind) *
        smooth(0, 0.04 * tall, hipY - v.y) *
        smooth(0.07 * tall, 0.1 * tall, foot);
      // (A trace of it left out: a mesh it barely touches stays as it was.)
      if (x <= 0.02) continue;
      share[i] = x;
      any++;
      if (x > 0.5) {
        count++;
        top = Math.max(top, v.y);
        bottom = Math.min(bottom, v.y);
      }
    }
    if (any) out.push({ mesh: m, share, pos });
  });
  // Enough of it, hanging a good way down.
  if (count < 40 || !(top - bottom > 0.12 * tall)) return null;
  // Its points (the world) for the chains, sampled.
  const step = Math.max(1, Math.floor(count / 6000));
  const points = [];
  let seen = 0;
  for (const { share, pos } of out)
    for (let i = 0; i < share.length; i++)
      if (share[i] > 0.5 && seen++ % step === 0)
        points.push(new Vector3().fromArray(pos, i * 3));
  // The mesh with most of it first: it holds the settings.
  out.sort(
    (a, b) =>
      b.share.reduce((x, y) => x + y, 0) - a.share.reduce((x, y) => x + y, 0),
  );
  return {
    anchor: hips,
    meshes: out.map(({ mesh, share }) => ({ mesh, share })),
    points,
    count,
  };
}
/** What keeps a part's swing settings: the part, or (a character whose
    own cloth swings) its body mesh that does. */
export function swingHolder(o) {
  if (!o || o.userData?.springs) return o;
  let h = null;
  o.traverse((x) => (h ||= x.userData?.springs?.cloth ? x : null));
  return h || o;
}

/** `part` (worn on a rigged character in `root`) made to swing: a chain of
    `bones` bones from where it hangs to its far end, the piece skinned to
    it. { chain, made: [[old, new]], anchor, moved } to undo. Throws a
    reason it can't. With `cloth` (clothOf: the character's own cloth),
    the chains hang from its hips down what hangs behind its legs, and its
    body's meshes are skinned to them where they are, each point by its
    share of the cloth ({ inPlace } to undo). */
export function addSwing(root, part, settings = SWING_DEFAULT, cloth = null) {
  const s = swingSettings(settings);
  root.updateMatrixWorld(true);
  const anchor = cloth ? cloth.anchor : anchorOf(root, part);
  if (!anchor)
    throw new Error(
      'It isn’t worn on a skeleton: put it on the character first (on a bone, or Bend with the body).',
    );
  const pts = cloth ? cloth.points : pointsOf(part);
  if (pts.length < 8) throw new Error('It has too few points to swing.');
  const { root: from, tip } = chainLine(
    pts,
    anchor.getWorldPosition(new Vector3()),
  );
  const len = from.distanceTo(tip);
  if (len < 1e-4) throw new Error('It has no length to swing along.');
  const axis = tip.clone().sub(from).normalize();
  // Its lines: one down its middle, or three side by side when it's wide.
  const wide = columnsOf(
    pts,
    anchor.getWorldPosition(new Vector3()),
    from,
    axis,
    len,
  );
  const lines = wide
    ? wide.cols.map((c) => ({ from: c.root, tip: c.tip }))
    : [{ from, tip }];
  // Which side is the body's left (for the side chains' names).
  const sk = skeletonOf(root);
  const lArm = sk.roles.leftUpperArm?.getWorldPosition(new Vector3()),
    rArm = sk.roles.rightUpperArm?.getWorldPosition(new Vector3());
  const leftWay =
    wide && lArm && rArm ? Math.sign(lArm.sub(rArm).dot(wide.lat)) || 1 : 1;
  // (A character's cloth named by the character: the part under the scene.)
  let owner = part;
  while (cloth && owner.parent && owner.parent !== root) owner = owner.parent;
  const label = cloth ? `${owner.name || 'Body'} cloth` : part.name || 'Piece';
  // Each chain, in the anchor's space: joints evenly from its `from` to its `tip`.
  const chains = lines.map((line, k) => {
    line.len = line.from.distanceTo(line.tip);
    line.axis = line.tip.clone().sub(line.from).normalize();
    const side =
      wide && k !== 1
        ? (k === 0 ? -1 : 1) * leftWay > 0
          ? ' left'
          : ' right'
        : '';
    const bones = [];
    let parent = anchor;
    for (let i = 0; i < s.bones; i++) {
      const b = new Bone();
      b.name = `${label} swing ${i + 1}${side}`;
      parent.add(b);
      parent.updateMatrixWorld(true);
      b.position.copy(
        parent.worldToLocal(
          line.from
            .clone()
            .addScaledVector(line.axis, (line.len * i) / s.bones),
        ),
      );
      b.updateMatrixWorld(true);
      b.userData.swing = { rest: b.quaternion.toArray() };
      bones.push(b);
      parent = b;
    }
    // The far end, in the last bone's space.
    bones.at(-1).userData.swing.tip = bones
      .at(-1)
      .worldToLocal(line.tip.clone())
      .toArray();
    return bones;
  });
  const chain = wide ? chains[1] : chains[0];
  const all = chains.flat();
  // Each mesh skinned to the anchor and the chain, by how far along it is
  // and how far past the anchor's part of the body (a hair cap stays on the
  // head as the ponytail swings); a piece bending with the body keeps its
  // own weights where it's fastened.
  const region = cloth ? null : anchorRegion(root, anchor, part);
  const clothShare = cloth
    ? new Map(cloth.meshes.map(({ mesh, share }) => [mesh, share]))
    : null;
  // (A cap lies up to a few centimetres off the skull: 8% of the part's size.)
  const span = region ? region.getSize(new Vector3()).length() : 0;
  const pad = span * 0.08,
    ramp = span * 0.12 + 1e-6;
  const made = [];
  const moved = [];
  const inPlace = [];
  for (const m of cloth
    ? cloth.meshes.map(({ mesh }) => mesh)
    : meshesOf(part)) {
    const own = clothShare?.get(m);
    const g = m.geometry.clone();
    const n = g.attributes.position.count;
    const was = m.isSkinnedMesh ? m.skeleton.bones : null;
    const bones = was ? [...was, ...all] : [anchor, ...all];
    const base = was ? was.length : 1;
    const si = new Uint16Array(n * 4),
      sw = new Float32Array(n * 4);
    const p = new Vector3();
    for (let i = 0; i < n; i++) {
      (m.isSkinnedMesh
        ? m.getVertexPosition(i, p)
        : p.fromBufferAttribute(g.attributes.position, i)
      ).applyMatrix4(m.matrixWorld);
      const t = along(p, from, axis, len);
      // Its share of the chain: none where it's fastened, all past a fifth
      // of the way and clear of the anchor's part of the body.
      const share =
        Math.min(1, Math.max(0, (t - 0.06) / 0.16)) *
        (region
          ? Math.min(1, Math.max(0, region.distanceToPoint(p) - pad) / ramp)
          : 1) *
        (own ? own[i] : 1);
      const w = [];
      if (was)
        for (let k = 0; k < 4; k++)
          w.push([
            m.geometry.attributes.skinIndex.getComponent(i, k),
            m.geometry.attributes.skinWeight.getComponent(i, k) * (1 - share),
          ]);
      else w.push([0, 1 - share]);
      // Its share of each chain (a wide piece's by where it is across it),
      // by how far along that chain it is.
      const by = wide
        ? sideShares(
            Math.min(
              1,
              Math.max(
                -1,
                (p.clone().sub(from).dot(wide.lat) - wide.mid) / wide.half,
              ),
            ),
          )
        : [1];
      by.forEach((c, k) => {
        if (c <= 0) return;
        const x =
          along(p, lines[k].from, lines[k].axis, lines[k].len) * s.bones;
        const j = Math.min(s.bones - 1, Math.floor(x));
        const f = Math.min(1, x - j);
        const at = base + k * s.bones;
        w.push([at + j, share * c * (j + 1 < s.bones ? 1 - f : 1)]);
        if (j + 1 < s.bones) w.push([at + j + 1, share * c * f]);
      });
      // (The same bone twice, as one.)
      for (let a = 0; a < w.length; a++)
        for (let b = w.length - 1; b > a; b--)
          if (w[b][0] === w[a][0]) ((w[a][1] += w[b][1]), w.splice(b, 1));
      w.sort((a, b) => b[1] - a[1]);
      const top = w.filter(([, v]) => v > 1e-4).slice(0, 4);
      const sum = top.reduce((q, [, v]) => q + v, 0) || 1;
      top.forEach(([b, v], k) => {
        si[i * 4 + k] = b;
        sw[i * 4 + k] = v / sum;
      });
    }
    g.setAttribute('skinIndex', new BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
    // A character's own mesh stays itself: its skin and skeleton changed
    // where it is (it's the body: what's selected, posed and grips stays it).
    if (cloth) {
      const ai = was.indexOf(anchor);
      const inverses = [
        ...m.skeleton.boneInverses.map((x) => x.clone()),
        ...all.map((b) =>
          new Matrix4()
            .copy(anchor.matrixWorld)
            .invert()
            .multiply(b.matrixWorld)
            .invert()
            .multiply(m.skeleton.boneInverses[ai]),
        ),
      ];
      inPlace.push({
        mesh: m,
        geometry: m.geometry,
        skeleton: m.skeleton,
        bindMatrix: m.bindMatrix.clone(),
      });
      m.geometry = g;
      m.bind(new Skeleton(bones, inverses), m.bindMatrix.clone());
      continue;
    }
    const out = new SkinnedMesh(g, m.material);
    out.name = m.name;
    out.userData = { ...m.userData };
    out.castShadow = m.castShadow;
    out.receiveShadow = m.receiveShadow;
    // A piece riding on a bone comes off it (its bones move it now), where
    // it is; a skinned one stays where it was.
    const host = m.isSkinnedMesh ? m.parent : root;
    const inHost = new Matrix4()
      .copy(host.matrixWorld)
      .invert()
      .multiply(m.matrixWorld);
    inHost.decompose(out.position, out.quaternion, out.scale);
    const at = m.parent.children.indexOf(m);
    if (host === m.parent)
      (m.parent.children.splice(at, 1, out),
        (out.parent = host),
        (m.parent = null));
    else {
      moved.push([m, m.parent, at]);
      m.removeFromParent();
      host.add(out);
    }
    out.updateMatrixWorld(true);
    // Its old bones keep how they were bound; the chain's are bound as they are now.
    // A chain bone bound as its anchor was (its place on the anchor is
    // fixed), so a body posed now doesn't skew it; else as it is now.
    const ai = was ? was.indexOf(anchor) : -1;
    const chainInverse = (b) =>
      ai >= 0
        ? new Matrix4()
            .copy(anchor.matrixWorld)
            .invert()
            .multiply(b.matrixWorld)
            .invert()
            .multiply(m.skeleton.boneInverses[ai])
        : new Matrix4().copy(b.matrixWorld).invert();
    const inverses = was
      ? [
          ...m.skeleton.boneInverses.map((x) => x.clone()),
          ...all.map(chainInverse),
        ]
      : bones.map((b) => new Matrix4().copy(b.matrixWorld).invert());
    if (was) {
      // (Bound where the old one was: its bind matrix kept.)
      out.bind(new Skeleton(bones, inverses), m.bindMatrix.clone());
    } else out.bind(new Skeleton(bones, inverses), out.matrixWorld.clone());
    made.push([m, out]);
  }
  // Kept on what holds the piece now (a single mesh is its skinned copy;
  // a character's cloth, the body mesh with most of it).
  const holder = cloth
    ? cloth.meshes[0].mesh
    : made.find(([m]) => m === part)?.[1] || part;
  holder.userData.springs = {
    ...s,
    anchor: anchor.name,
    first: chain[0].name,
    ...(wide ? { sides: [chains[0][0].name, chains[2][0].name] } : {}),
    ...(cloth ? { cloth: true } : {}),
  };
  // (Found by it again when a file renames its bones.)
  if (holder.userData.fid != null)
    for (const c of chains) c[0].userData.swing.of = holder.userData.fid;
  return { chain, chains, made, moved, inPlace, anchor, holder };
}

/** addSwing taken back: the old meshes where they were, the chain gone. */
export function removeSwing(
  part,
  { chain, chains = [chain], made, moved, inPlace = [], holder },
) {
  for (const { mesh, geometry, skeleton, bindMatrix } of inPlace) {
    mesh.geometry = geometry;
    mesh.bind(skeleton, bindMatrix);
  }
  for (const [m, out] of made) {
    const back = moved.find(([x]) => x === m);
    if (back) {
      out.removeFromParent();
      back[1].children.splice(Math.min(back[2], back[1].children.length), 0, m);
      m.parent = back[1];
    } else if (out.parent) {
      out.parent.children.splice(out.parent.children.indexOf(out), 1, m);
      m.parent = out.parent;
      out.parent = null;
    }
  }
  for (const c of chains) c[0].removeFromParent();
  delete (holder || part).userData.springs;
}

/* The body measured for the swing. */
/** The chest's and the hips' balls measured on the body: rays from each
    bone to the body's surface in front and behind, a ball halfway between
    as wide as the body is deep there, kept in the bone's own space so it
    moves with it ({ chest, hips }: [centre, radius]). Hair or a cape lies
    on a back: a ball as wide as the shoulders stood it centimetres off it,
    and lifted a ponytail resting on the back. What swings isn't the body. */
function measuredBalls(root, sk) {
  const out = {};
  const hidden = [];
  root.traverse((o) => {
    // (A character's own cloth isn't hidden: the body is in the same mesh.
    // Its triangles that swing are left out of the surface instead.)
    if (o.userData?.springs && !o.userData.springs.cloth && o.visible) {
      o.visible = false;
      hidden.push(o);
    }
  });
  try {
    const surface = bodySurface(root, null, { leaveSwing: true });
    if (!surface) return out;
    const [fx, fz] = facingFlat(root, sk);
    const f = new Vector3(fx, 0, fz).transformDirection(root.matrixWorld);
    const ray = new Ray();
    for (const role of ['chest', 'hips']) {
      const b = sk.roles[role];
      if (!b) continue;
      const at = b.getWorldPosition(new Vector3());
      const front = surface.bvh.raycastFirst(ray.set(at, f), DoubleSide);
      const back = surface.bvh.raycastFirst(
        ray.set(at, f.clone().negate()),
        DoubleSide,
      );
      if (!front || !back) continue;
      out[role] = [
        b.worldToLocal(front.point.clone().add(back.point).multiplyScalar(0.5)),
        front.point.distanceTo(back.point) / 2,
      ];
    }
    // Each leg as thick as the body is deep down it (a robe's skirt and
    // all, so what hangs behind stays behind it), each upper arm (its sleeve
    // and all): its radius, the most of five places down it, from near its
    // top to near its end (a robe flaring to the knee; its hem at the ankle,
    // behind a calf swinging back).
    for (const [role, to] of LIMBS) {
      const b = sk.roles[role],
        c = sk.roles[to];
      if (!b || !c) continue;
      let r = 0;
      for (const t of [0.15, 0.35, 0.55, 0.75, 0.95]) {
        const mid = b
          .getWorldPosition(new Vector3())
          .lerp(c.getWorldPosition(new Vector3()), t);
        const front = surface.bvh.raycastFirst(ray.set(mid, f), DoubleSide);
        const back = surface.bvh.raycastFirst(
          ray.set(mid, f.clone().negate()),
          DoubleSide,
        );
        if (front && back)
          r = Math.max(
            r,
            front.point.distanceTo(mid),
            back.point.distanceTo(mid),
          );
      }
      if (r > 0) out[role] = [null, r];
    }
  } finally {
    hidden.forEach((o) => (o.visible = true));
  }
  return out;
}

/** Every piece in `root` that swings, played each frame (swingPlay.js
    createSwing): { count, tick(dt), reset() }. The chest's and hips' balls
    measured on the body at each reset and kept with each piece
    (userData.springs.balls, in the bone's own space and size), so its code
    copies, renders and VRM stay as far off the body as here. */
export function createSwing(root) {
  return playSwing(root, {
    measure: (sk) => {
      const m = measuredBalls(root, sk);
      const balls = {};
      for (const [role, [at, r]] of Object.entries(m)) {
        const size = Math.round((r / sizeOf(sk.roles[role])) * 1e5) / 1e5;
        // (A leg keeps only its radius: its ends are its bones.)
        balls[role] = at
          ? [...at.toArray().map((x) => Math.round(x * 1e5) / 1e5), size]
          : [size];
      }
      if (!Object.keys(balls).length) return null;
      root.traverse(
        (o) => o.userData?.springs && (o.userData.springs.balls = balls),
      );
      return balls;
    },
  });
}
