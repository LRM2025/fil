import { Matrix4, Vector3 } from 'three';
import { boneRoles } from './bones.js';
import { curlFingers, handFrame, handReach, heldRadius } from './hands.js';

/* A hand with no finger bones (most game characters, Tripo's among them) closed
   round what it's given by bending its mesh, as the agent's curl() does
   (hands.js, through proc.js's shape), so a staff isn't held by fingers lying
   straight along it. A hand with finger bones is shaped by them instead
   (fingers.js, scene.js gripIn). */

/** Each point's own transform as drawn: its bones' blend, then the mesh's
    (as SkinnedMesh.applyBoneTransform makes it). */
function pointMatrices(mesh) {
  const sk = mesh.skeleton;
  const g = mesh.geometry;
  const bones = sk.bones.map((b, i) =>
    new Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i]),
  );
  const si = g.attributes.skinIndex,
    sw = g.attributes.skinWeight;
  const blend = new Matrix4();
  const e = blend.elements;
  return (i, out) => {
    e.fill(0);
    for (let j = 0; j < 4; j++) {
      const w = sw.getComponent(i, j);
      if (!w) continue;
      const b = bones[si.getComponent(i, j)].elements;
      for (let k = 0; k < 16; k++) e[k] += w * b[k];
    }
    return out
      .copy(mesh.matrixWorld)
      .multiply(mesh.bindMatrixInverse)
      .multiply(blend)
      .multiply(mesh.bindMatrix);
  };
}

/** Points of `held` in the world within `r` of `at` (a flat x, y, z list),
    along its triangles' edges too, since a shaft's sides have points only
    at its rings. */
function heldNear(held, at, r) {
  const out = [];
  const [a, b, c, p] = [
    new Vector3(),
    new Vector3(),
    new Vector3(),
    new Vector3(),
  ];
  const centre = new Vector3(...at);
  held.updateMatrixWorld(true);
  held.traverse((o) => {
    const pos =
      o.isMesh &&
      !o.isSkinnedMesh &&
      o.visible !== false &&
      o.geometry?.attributes?.position;
    if (!pos) return;
    const ix = o.geometry.index;
    const n = (ix ? ix.count : pos.count) / 3;
    const corner = (k, v) =>
      v
        .fromBufferAttribute(pos, ix ? ix.getX(k) : k)
        .applyMatrix4(o.matrixWorld);
    for (let f = 0; f < n && out.length < 300000; f++) {
      corner(f * 3, a);
      corner(f * 3 + 1, b);
      corner(f * 3 + 2, c);
      if (
        Math.min(
          a.distanceTo(centre),
          b.distanceTo(centre),
          c.distanceTo(centre),
        ) > r
      )
        continue;
      for (const [x, y] of [
        [a, b],
        [b, c],
        [c, a],
      ])
        for (let s = 0; s < 6; s++) {
          p.lerpVectors(x, y, s / 6);
          if (p.distanceTo(centre) <= r) out.push(p.x, p.y, p.z);
        }
    }
  });
  return out;
}

/** The `side` hand's points in each of the body's own skinned meshes (not
    gear, nor `skip`), as drawn, with its frame (hands.js handFrame): [{ m,
    list, pos (the world, at `list`'s points), frame, at }]. */
function handsIn(root, side, skip = null, faces = null) {
  root.updateMatrixWorld(true);
  const role = `${side}Hand`;
  const gear = (o) => {
    // (A character whose own cape swings is still the body: springs.cloth.)
    for (let x = o; x; x = x.parent)
      if (
        (skip && x === skip) ||
        x.userData?.bends ||
        x.userData?.worn ||
        x.userData?.gear ||
        (x.userData?.springs && !x.userData.springs.cloth)
      )
        return true;
    return false;
  };
  const out = [];
  root.traverseVisible((m) => {
    if (
      !m.isSkinnedMesh ||
      !m.skeleton ||
      !m.geometry.attributes.skinIndex ||
      !m.geometry.attributes.skinWeight ||
      gear(m)
    )
      return;
    const bones = m.skeleton.bones;
    const roles = boneRoles(
      bones.map((b) => b.name),
      bones,
    );
    const hand = bones.find((b) => b.name === roles[role]);
    if (!hand) return;
    const own = new Set();
    hand.traverse((b) => b.isBone && own.add(b));
    const g = m.geometry;
    const si = g.attributes.skinIndex,
      sw = g.attributes.skinWeight;
    let list = [];
    for (let i = 0; i < si.count; i++) {
      let best = 0,
        w = -1;
      for (let j = 0; j < 4; j++)
        if (sw.getComponent(i, j) > w)
          ((w = sw.getComponent(i, j)), (best = si.getComponent(i, j)));
      if (own.has(bones[best])) list.push(i);
    }
    if (list.length < 12) return;
    const at = pointMatrices(m);
    const M = new Matrix4(),
      v = new Vector3();
    const pos = new Float32Array(si.count * 3);
    let pts = new Float32Array(list.length * 3);
    list.forEach((i, k) => {
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(at(i, M));
      v.toArray(pos, i * 3);
      v.toArray(pts, k * 3);
    });
    // Only the hand's own points: cloth a rig weighted to it, past a gap,
    // is neither measured nor bent (hands.js handReach).
    const wristAt = hand.getWorldPosition(new Vector3());
    const reach = handReach(pts, wristAt.toArray());
    if (reach !== Infinity) {
      list = list.filter(
        (i) => wristAt.distanceTo(v.fromArray(pos, i * 3)) <= reach,
      );
      pts = new Float32Array(list.length * 3);
      list.forEach((i, k) => pts.set(pos.subarray(i * 3, i * 3 + 3), k * 3));
    }
    const hips =
      bones
        .find((b) => b.name === roles.hips)
        ?.getWorldPosition(new Vector3())
        .toArray() || null;
    const frame = handFrame(
      pts,
      hand.getWorldPosition(new Vector3()).toArray(),
      hips,
      faces,
    );
    if (frame) out.push({ m, list, pos, frame, at });
  });
  return out;
}

/** The frame of the `side` hand as its mesh is drawn now (the body's
    biggest hand), or null: for turning a hand with no finger bones. */
export function handFrameOf(root, side, faces = null) {
  const all = handsIn(root, side, null, faces);
  return all.length
    ? all.reduce((a, b) => (b.list.length > a.list.length ? b : a)).frame
    : null;
}

/** The `side` hand of the rigged body in `root` closed round `held` (a
    piece on that hand) by bending the fingers in its mesh, around the
    held piece's own line where it passes the palm, at its thickness:
    { undo, redo, moved }, or null when there's no hand mesh to bend or it
    holds nothing there. Only the body's own skinned meshes, not gear. */
export function curlHandMesh(
  root,
  side,
  held,
  { faces = null, amount = 1 } = {},
) {
  const steps = [];
  let moved = 0;
  for (const { m, list, pos, frame, at } of handsIn(root, side, held, faces)) {
    const g = m.geometry;
    const M = new Matrix4(),
      v = new Vector3();
    // What it holds there: its thickness, and its own middle line, which
    // the fingers close round rather than where an empty hand's would be.
    const near = heldNear(held, frame.grip, frame.length * 0.6);
    if (near.length < 24) continue;
    const fit = heldRadius(near, frame);
    let around = null;
    {
      const band = [];
      for (let k = 0; k + 2 < near.length; k += 3) {
        const d = [
          near[k] - frame.grip[0],
          near[k + 1] - frame.grip[1],
          near[k + 2] - frame.grip[2],
        ];
        if (
          Math.abs(
            d[0] * frame.across[0] +
              d[1] * frame.across[1] +
              d[2] * frame.across[2],
          ) <
          frame.handle * 4
        )
          band.push(near[k], near[k + 1], near[k + 2]);
      }
      if (band.length >= 24) {
        around = [0, 0, 0];
        for (let k = 0; k < band.length; k += 3)
          for (let a = 0; a < 3; a++)
            around[a] += band[k + a] / (band.length / 3);
      }
    }
    if (!around) continue;
    const was = pos.slice();
    const n = curlFingers(pos, list, frame, {
      around,
      amount,
      ...(fit ? { fit } : {}),
    });
    if (!n) continue;
    const ng = g.clone();
    const a = ng.attributes.position;
    for (const i of list) {
      if (
        pos[i * 3] === was[i * 3] &&
        pos[i * 3 + 1] === was[i * 3 + 1] &&
        pos[i * 3 + 2] === was[i * 3 + 2]
      )
        continue;
      v.fromArray(pos, i * 3).applyMatrix4(at(i, M).invert());
      a.setXYZ(i, v.x, v.y, v.z);
    }
    a.needsUpdate = true;
    // New normals for the points bent only: the rest keep theirs (a whole
    // body's made again would show its seams).
    if (ng.attributes.normal) {
      const fresh = ng.clone();
      fresh.computeVertexNormals();
      const nn = ng.attributes.normal;
      for (const i of list)
        nn.setXYZ(
          i,
          fresh.attributes.normal.getX(i),
          fresh.attributes.normal.getY(i),
          fresh.attributes.normal.getZ(i),
        );
      nn.needsUpdate = true;
    } else ng.computeVertexNormals();
    ng.computeBoundingBox();
    ng.computeBoundingSphere();
    steps.push([m, g, ng]);
    moved += n;
  }
  if (!steps.length) return null;
  const set = (k) => steps.forEach((s) => (s[0].geometry = s[k]));
  set(2);
  return { undo: () => set(1), redo: () => set(2), moved };
}
