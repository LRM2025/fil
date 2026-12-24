import { Box3, BufferGeometry, Matrix4, Triangle, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { bodySurface } from './bind.js';

/* A garment made apart pushed out of the body where it cuts in (wear's
   fit, the agent's fit_to_body): each point of the piece that's inside the
   body's surface, or nearer it than `offset`, moved out along the surface
   to `offset` from it, so armour or a top made by Tripo for another body
   sits on this one instead of through it. Before it bends with the body
   (its points then are its rest shape). The body is bind.js's surface: the
   rigged character as drawn, without what it wears. A body made of parts
   that overlap or touch (a person built in code: an arm against the torso,
   the top of the arm inside it) is taken a part at a time: a point is
   never pushed out of one part into another (it would show the body
   through the piece); it goes out of that one instead, or stays put. */

/** Point `p`'s distance outside the surface `geo` (its BVH `bvh`): negative
    inside, as the nearest face's outward side says (its normal turned to
    agree with the surface's own normals); and the nearest point, in `hit`. */
function signedTo(geo, bvh, p, hit, tri, n) {
  if (!bvh.closestPointToPoint(p, hit)) return Infinity;
  const at = geo.attributes.position,
    index = geo.index,
    nrm = geo.attributes.normal;
  const f = hit.faceIndex * 3;
  const c = (k) => (index ? index.getX(f + k) : f + k);
  tri.set(
    new Vector3().fromBufferAttribute(at, c(0)),
    new Vector3().fromBufferAttribute(at, c(1)),
    new Vector3().fromBufferAttribute(at, c(2)),
  );
  tri.getNormal(n);
  if (nrm) {
    const v = new Vector3();
    for (let k = 0; k < 3; k++)
      v.add(new Vector3().fromBufferAttribute(nrm, c(k)));
    if (v.dot(n) < 0) n.negate();
  }
  return p.clone().sub(hit.point).dot(n);
}
/** The body's meshes one by one (bind.js's parts), each its own surface. */
function partsOf(body) {
  const g = body.geometry;
  if (!body.parts || body.parts.length < 2) return [];
  return body.parts.map(({ index }) => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', g.attributes.position);
    if (g.attributes.normal) geo.setAttribute('normal', g.attributes.normal);
    geo.setIndex(index.slice());
    const bvh = new MeshBVH(geo);
    return { geo, bvh, box: bvh.getBoundingBox(new Box3()) };
  });
}

/** Part `part`'s plain meshes pushed out of the body in `root` to `offset`
    (default about a centimetre on a person): { moved, of, undo } — how many
    points moved of how many, and a way to put them back. Throws a reason
    it can't. */
export function pushOut(root, part, { offset = null } = {}) {
  const body = bodySurface(root, part);
  if (!body)
    throw new Error(
      'There’s no rigged body here to fit to: rig the character first.',
    );
  const meshes = [];
  let bent = false;
  part.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position)
      return;
    if (o.isSkinnedMesh) bent = true;
    else meshes.push(o);
  });
  if (!meshes.length)
    throw new Error(
      bent
        ? 'It bends with the body already: fit it before it does (undo the bend, fit, bend again).'
        : 'It draws nothing to fit.',
    );
  const off = offset ?? body.H * 0.006;
  const tri = new Triangle();
  const n = new Vector3();
  const hit = { point: new Vector3(), distance: 0, faceIndex: 0 };
  const p = new Vector3();
  const parts = partsOf(body);
  const hit2 = { point: new Vector3(), distance: 0, faceIndex: 0 },
    tri2 = new Triangle(),
    n2 = new Vector3();
  // How far inside the body's parts a place is (the deepest), and which.
  const inside = (q) => {
    let most = 0,
      which = -1;
    parts.forEach((pt, j) => {
      if (!pt.box.containsPoint(q)) return;
      const s = signedTo(pt.geo, pt.bvh, q, hit2, tri2, n2);
      if (s < -most) ((most = -s), (which = j));
    });
    return [most, which];
  };
  const saved = [];
  let moved = 0,
    of = 0;
  root.updateMatrixWorld(true);
  for (const m of meshes) {
    // Its own copy to move (a geometry may be shared).
    const original = m.geometry;
    m.geometry = original.clone();
    const pos = m.geometry.attributes.position;
    const toLocal = new Matrix4().copy(m.matrixWorld).invert();
    let any = false;
    for (let i = 0; i < pos.count; i++) {
      of++;
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      let to;
      const [deepP, inP] = parts.length ? inside(p) : [0, -1];
      if (deepP > 0) {
        // Inside one of the body's parts: out of that part.
        const pt = parts[inP];
        signedTo(pt.geo, pt.bvh, p, hit2, tri2, n2);
        to = hit2.point.clone().addScaledVector(n2, off);
      } else {
        // Out of (or off) the body's surface nearest it.
        const d = signedTo(body.geometry, body.bvh, p, hit, tri, n);
        if (d >= off) continue;
        to = hit.point.clone().addScaledVector(n, off);
      }
      if (parts.length) {
        const [deep, into] = inside(to);
        if (deep > off * 0.05) {
          // That would go into another part (an arm against the torso, the
          // top of an arm inside it): out of that part instead, or left
          // where it is, whichever is clearly least inside the body; as
          // deep either way, out of the part it covers (into an arm, which
          // hides it, rather than the torso showing through it).
          const pt = parts[into];
          signedTo(pt.geo, pt.bvh, p, hit2, tri2, n2);
          const out = hit2.point.clone().addScaledVector(n2, off);
          to = [
            [to, deep],
            [out, inside(out)[0]],
            [p.clone(), deepP],
          ].reduce((x, y) => (y[1] < x[1] - off * 0.25 ? y : x))[0];
          if (to.distanceToSquared(p) < 1e-14) continue;
        }
      }
      p.copy(to).applyMatrix4(toLocal);
      pos.setXYZ(i, p.x, p.y, p.z);
      moved++;
      any = true;
    }
    if (any) {
      pos.needsUpdate = true;
      m.geometry.computeVertexNormals();
      m.geometry.computeBoundingBox();
      m.geometry.computeBoundingSphere();
      saved.push([m, original, m.geometry]);
    } else {
      m.geometry.dispose();
      m.geometry = original;
    }
  }
  return {
    moved,
    of,
    offset: off,
    undo: () => saved.forEach(([m, original]) => (m.geometry = original)),
    redo: () => saved.forEach(([m, , fitted]) => (m.geometry = fitted)),
  };
}

/* A stiff piece on the head (a helmet) made a little bigger to clear the
   head and its hair, evenly about its rim, never dented point by point as
   cloth is pushed out (pushed out of a braided crown, a helmet comes out
   crumpled). */
/** Whether `part` is a stiff piece worn on the head: no skin of its own,
    riding the head bone or worn in the head slot. */
export function stiffOnHead(root, part) {
  let skinned = false;
  part.traverse((o) => (skinned ||= !!o.isSkinnedMesh));
  if (skinned) return false;
  if (part.userData?.worn?.slot === 'head') return true;
  for (let x = part.parent; x; x = x.parent)
    if (x.isBone) return /head/i.test(x.name) && !/end|top/i.test(x.name);
  return false;
}
/** `part` scaled up about its rim (userData.rim, else its lowest middle)
    until none of it is inside the body in `root`, `clear` past it, at most
    `most` times: { scale, undo, redo }, scale 1 when nothing cut in. */
export function growToClear(root, part, { clear = null, most = 1.4 } = {}) {
  const body = bodySurface(root, part);
  if (!body)
    throw new Error(
      'There\u2019s no rigged body here to fit to: rig the character first.',
    );
  const gap = clear ?? body.H * 0.006;
  const was = {
    p: part.position.clone(),
    q: part.quaternion.clone(),
    s: part.scale.clone(),
  };
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(part);
  const pivot = Number.isFinite(part.userData?.rim)
    ? part.localToWorld(new Vector3(0, part.userData.rim, 0))
    : new Vector3(
        (box.min.x + box.max.x) / 2,
        box.min.y,
        (box.min.z + box.max.z) / 2,
      );
  const pos = body.geometry.attributes.position;
  const index = body.geometry.index;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    n = new Vector3(),
    v = new Vector3();
  let total = 1;
  for (let round = 0; round < 3; round++) {
    part.updateMatrixWorld(true);
    let need = 1;
    part.traverse((m) => {
      if (!m.isMesh || !m.geometry?.attributes?.position) return;
      const g = m.geometry.attributes.position;
      const step = Math.max(1, Math.floor(g.count / 1500));
      for (let i = 0; i < g.count; i += step) {
        v.fromBufferAttribute(g, i).applyMatrix4(m.matrixWorld);
        const t = body.bvh.closestPointToPoint(v, {});
        if (!t) continue;
        const f = t.faceIndex * 3;
        const [ia, ib, ic] = index
          ? [index.getX(f), index.getX(f + 1), index.getX(f + 2)]
          : [f, f + 1, f + 2];
        a.fromBufferAttribute(pos, ia);
        b.fromBufferAttribute(pos, ib);
        c.fromBufferAttribute(pos, ic);
        n.subVectors(c, b).cross(new Vector3().subVectors(a, b)).normalize();
        const d = v.clone().sub(t.point).dot(n);
        if (d >= gap) continue;
        const r = v.distanceTo(pivot);
        if (r > 1e-6) need = Math.max(need, (r + gap - d) / r);
      }
    });
    if (need <= 1.0005) break;
    const k = Math.min(need, most / total);
    if (k <= 1.0005) break;
    // Scaled by k about the pivot, in the world, then back into its holder.
    const world = new Matrix4()
      .makeTranslation(pivot.x, pivot.y, pivot.z)
      .multiply(new Matrix4().makeScale(k, k, k))
      .multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z))
      .multiply(part.matrixWorld);
    const local = new Matrix4()
      .copy(part.parent.matrixWorld)
      .invert()
      .multiply(world);
    local.decompose(part.position, part.quaternion, part.scale);
    total *= k;
  }
  part.updateMatrixWorld(true);
  const now = {
    p: part.position.clone(),
    q: part.quaternion.clone(),
    s: part.scale.clone(),
  };
  const set = (x) => (
    part.position.copy(x.p),
    part.quaternion.copy(x.q),
    part.scale.copy(x.s),
    part.updateMatrixWorld(true)
  );
  return {
    scale: Math.round(total * 1000) / 1000,
    undo: () => set(was),
    redo: () => set(now),
  };
}
