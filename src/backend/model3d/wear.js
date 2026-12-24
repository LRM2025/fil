import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Matrix4,
  Quaternion,
  Ray,
  Vector3,
} from 'three';
import { bodySurface } from './bind.js';
import { browOf } from './gearKit.js';

/* Worn pieces fitted to a character's body (the agent's wear): hair or a hat on
   the head, a scarf at the neck, armour or a top on the chest, a belt or skirt
   at the waist, gloves on the hands, boots on the feet. A piece made apart
   (Tripo makes it standing up its +y, facing +x; a build faces +z) is turned to
   face the way the character does, sized to that part of its body and put
   there; what bends with the body then binds to it (bind.js), hair rides the
   head (and can swing, springs.js). A slot holds one piece: wearing another
   swaps it. The body's boxes come from scene.js bodyPartsOf, and the torso is
   measured on bind.js's surface. */

export const WEAR_SLOTS = {
  head: {
    label: 'Head',
    bone: 'head',
    bend: false,
    of: ['head'],
    words: 'on the head',
  },
  neck: {
    label: 'Neck',
    bone: 'neck',
    bend: true,
    of: ['head', 'chest'],
    words: 'at the neck',
  },
  chest: {
    label: 'Chest',
    bone: 'chest',
    bend: true,
    of: ['chest'],
    words: 'on the chest',
  },
  waist: {
    label: 'Waist',
    bone: 'hips',
    bend: true,
    of: ['hips'],
    words: 'at the waist',
  },
  hands: {
    label: 'Hands',
    bone: 'hips',
    bend: true,
    of: ['leftHand', 'rightHand'],
    words: 'on the hands',
  },
  feet: {
    label: 'Feet',
    bone: 'hips',
    bend: true,
    of: ['leftFoot', 'rightFoot'],
    words: 'on the feet',
  },
};
/** How much bigger than the body a piece goes, by slot: over what's worn. */
export const WEAR_FIT = {
  head: 1.12,
  neck: 1.25,
  chest: 1.12,
  waist: 1.12,
  hands: 1.15,
  feet: 1.12,
};

const toBox = (b) => new Box3(new Vector3(...b.min), new Vector3(...b.max));
/** How far box `b` reaches along unit `axis` (a box's size seen along it). */
const extent = (b, axis) => {
  const s = b.getSize(new Vector3());
  return (
    Math.abs(s.x * axis.x) + Math.abs(s.y * axis.y) + Math.abs(s.z * axis.z)
  );
};

/** Where slot `slot` is on the body (bodyPartsOf's `body`): a Box3 in the
    world, or null when the body has no such part. The neck is the gap
    between the head and the chest, as wide as a third of the head; the
    chest is the torso (the chest's and spine's own points, not the neck's
    or the collarbones'), when it was measured. */
export function slotBox(body, slot) {
  const s = WEAR_SLOTS[slot];
  if (!s) return null;
  if (slot === 'chest' && body.torso) return toBox(body.torso);
  if (slot === 'neck') {
    if (!body.head || !body.chest) return null;
    const head = toBox(body.head),
      chest = toBox(body.chest);
    const c = head.getCenter(new Vector3());
    const w = head.getSize(new Vector3()).multiplyScalar(0.36);
    const y0 = Math.min(head.min.y, chest.max.y) - w.y * 0.6,
      y1 = head.min.y + w.y * 0.4;
    return new Box3(
      new Vector3(c.x - w.x, y0, c.z - w.z),
      new Vector3(c.x + w.x, y1, c.z + w.z),
    );
  }
  const boxes = s.of.map((r) => body[r] && toBox(body[r])).filter(Boolean);
  if (boxes.length !== s.of.length) return null;
  return boxes.reduce((a, b) => a.union(b), new Box3());
}

/** The torso measured from inside it (bodyPartsOf's torso: rays from the
    chest bone, and a little below it, out to the body's surface to its
    left, right, front and back), so arms hanging close beside it aren't
    counted as they are by the points that move with the collarbones: a
    Box3 in the world, up to the torso's top, or null when it can't. */
function torsoAround(root, body, left, f) {
  const t = body.torso;
  if (!t?.at) return null;
  const surface = bodySurface(root);
  if (!surface) return null;
  const at = new Vector3(...t.at);
  const from = t.hips
    ? [at, at.clone().lerp(new Vector3(...t.hips), 0.3)]
    : [at];
  const hits = new Box3();
  const ray = new Ray();
  for (const o of from)
    for (const d of [left, left.clone().negate(), f, f.clone().negate()]) {
      const hit = surface.bvh.raycastFirst(ray.set(o, d), DoubleSide);
      if (!hit) return null;
      hits.expandByPoint(hit.point);
    }
  // Across and through it as the rays found it, its top as its points.
  return new Box3(
    new Vector3(hits.min.x, Math.min(t.min[1], hits.min.y), hits.min.z),
    new Vector3(hits.max.x, t.max[1], hits.max.z),
  );
}

/** Piece `obj`'s shape as it stands now (at the origin, turned, at scale 1;
    `piece` its box): how wide its middle band is along `left` (between a
    quarter and three quarters of its height: a breastplate without the
    pauldrons over it), and the ceiling of its inside over its middle (a
    helmet's dome, not the crest on it: the first surface up from its
    bottom, when that's in its upper half). Each null when it has none. */
function shapeOf(obj, piece, left) {
  const h = piece.max.y - piece.min.y;
  const lo = piece.min.y + h * 0.25,
    hi = piece.min.y + h * 0.75;
  const c = piece.getCenter(new Vector3());
  const ray = new Ray(
    new Vector3(c.x, piece.min.y - h * 0.01, c.z),
    new Vector3(0, 1, 0),
  );
  let a = Infinity,
    b = -Infinity,
    ceiling = Infinity;
  const p = new Vector3(),
    A = new Vector3(),
    B = new Vector3(),
    C = new Vector3(),
    hit = new Vector3();
  obj.traverse((m) => {
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    const pos = m.geometry.attributes.position;
    const at = (i, v) =>
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
    const index = m.geometry.index;
    const n = index ? index.count : pos.count;
    const corner = (k, v) => at(index ? index.getX(k) : k, v);
    // An edge's part inside the band, its ends across `left` (a box's side
    // has no points in its middle, only edges through it).
    const band = (u, w) => {
      const [y0, y1] = [u.y, w.y];
      if (Math.max(y0, y1) < lo || Math.min(y0, y1) > hi) return;
      for (const y of [
        Math.max(lo, Math.min(y0, y1)),
        Math.min(hi, Math.max(y0, y1)),
      ]) {
        p.copy(u).lerp(w, Math.abs(y1 - y0) > 1e-12 ? (y - y0) / (y1 - y0) : 0);
        const d = p.dot(left);
        a = Math.min(a, d);
        b = Math.max(b, d);
      }
    };
    for (let k = 0; k + 2 < n; k += 3) {
      corner(k, A);
      corner(k + 1, B);
      corner(k + 2, C);
      band(A, B);
      band(B, C);
      band(C, A);
      // (Only the triangles over its middle.)
      if (
        Math.min(A.x, B.x, C.x) > c.x ||
        Math.max(A.x, B.x, C.x) < c.x ||
        Math.min(A.z, B.z, C.z) > c.z ||
        Math.max(A.z, B.z, C.z) < c.z
      )
        continue;
      if (
        ray.intersectTriangle(A, B, C, false, hit) &&
        hit.y > piece.min.y + h * 0.5
      )
        ceiling = Math.min(ceiling, hit.y);
    }
  });
  return {
    band: b > a ? b - a : null,
    ceiling: Number.isFinite(ceiling) ? ceiling : null,
  };
}

/** Where piece `obj` goes worn in `slot` on the character whose body is
    `body` (bodyPartsOf's) facing `faces` ([x, z], its front on the ground):
    { position, quaternion, scale } in `root`'s own space, the bone it rides
    (a role), whether it bends with the body, and a line saying where it
    went. `front` is the way the piece itself faces ('+x' as Tripo makes
    it, '+z' as a build), `fit` how much bigger than the body it goes. */
export function wearFit(
  root,
  obj,
  {
    slot,
    body,
    faces = [0, 1],
    front = '+x',
    fit = WEAR_FIT[slot],
    name = 'It',
  },
) {
  const s = WEAR_SLOTS[slot];
  if (!s)
    throw new Error(
      `Worn pieces go on the ${Object.keys(WEAR_SLOTS).join(', ')}.`,
    );
  const up = new Vector3(0, 1, 0);
  const f = new Vector3(faces[0], 0, faces[1]).normalize();
  const left = new Vector3().crossVectors(up, f).normalize();
  const target =
    (slot === 'chest' && torsoAround(root, body, left, f)) ||
    slotBox(body, slot);
  if (!target)
    throw new Error(
      `${name} goes ${s.words}, and this character has no ${s.of.join(' or ')} to measure: rig it first.`,
    );
  // Its own front turned to the character's.
  const own =
    front === '+z'
      ? new Vector3(0, 0, 1)
      : front === '-x'
        ? new Vector3(-1, 0, 0)
        : front === '-z'
          ? new Vector3(0, 0, -1)
          : new Vector3(1, 0, 0);
  const q = new Quaternion().setFromUnitVectors(own, f);
  // Its box, turned, at scale 1, about its own origin.
  const was = {
    p: obj.position.clone(),
    q: obj.quaternion.clone(),
    s: obj.scale.clone(),
    parent: obj.parent,
  };
  obj.removeFromParent();
  obj.position.set(0, 0, 0);
  obj.quaternion.copy(q);
  obj.scale.set(1, 1, 1);
  obj.updateMatrixWorld(true);
  const piece = new Box3().setFromObject(obj);
  const shape =
    !piece.isEmpty() && (slot === 'head' || slot === 'chest')
      ? shapeOf(obj, piece, left)
      : {};
  obj.position.copy(was.p);
  obj.quaternion.copy(was.q);
  obj.scale.copy(was.s);
  if (was.parent) was.parent.add(obj);
  if (piece.isEmpty()) throw new Error(`${name} has nothing to wear.`);
  // As wide across the body as that part of it, and a little more (a chest
  // piece by its middle, so pauldrons over the shoulders stay wider).
  const across =
    slot === 'chest' && shape.band ? shape.band : extent(piece, left);
  const k =
    (fit * Math.max(extent(target, left), 1e-6)) / Math.max(across, 1e-6);
  const pc = piece.getCenter(new Vector3()).multiplyScalar(k);
  const tc = target.getCenter(new Vector3());
  const at = tc.clone().sub(pc);
  const tall = target.getSize(new Vector3()).y;
  if (slot === 'head') {
    // Its inside a little over the head's top (a helmet's dome, not the
    // crest on it), set back a touch (a face in front); a piece that knows
    // its rim (gearKit.js) with its rim at the brows, over hair and all.
    const brow = Number.isFinite(obj.userData?.rim) ? browOf(body?.head) : null;
    at.y =
      brow !== null
        ? brow - obj.userData.rim * k
        : target.max.y + tall * 0.04 - (shape.ceiling ?? piece.max.y) * k;
    at.addScaledVector(f, -extent(target, f) * 0.06);
  } else if (slot === 'chest')
    at.y = target.max.y + tall * 0.03 - piece.max.y * k;
  else if (slot === 'feet') at.y = target.min.y - piece.min.y * k;
  else if (slot === 'waist') at.y = target.max.y - piece.max.y * k;
  // In root's own space, where the model op keeps it.
  const world = new Matrix4().compose(at, q, new Vector3(k, k, k));
  root.updateMatrixWorld(true);
  const local = root.matrixWorld.clone().invert().multiply(world);
  const out = {
    position: new Vector3(),
    quaternion: new Quaternion(),
    scale: new Vector3(),
  };
  local.decompose(out.position, out.quaternion, out.scale);
  return {
    ...out,
    bone: s.bone,
    bend: s.bend,
    fact: `${name} ${s.words}, sized to it (${Math.round(fit * 100)}% of its width)${s.bend ? ', bending with the body' : ''}`,
  };
}

/** Small loose bits under piece `obj` taken out of its meshes: separate
    islands of under `most` of a mesh's triangles whose top is no higher
    than `below` of the way up the rest of it (a scrap left under a helmet's
    opening seats it too high and hangs before the face). Small bits higher up
    (gems, rivets) stay. The triangles taken out, or 0. */
export function dropStrays(obj, { most = 0.03, below = 0.15 } = {}) {
  obj.updateMatrixWorld(true);
  let dropped = 0;
  const v = new Vector3();
  obj.traverse((m) => {
    const g = m.isMesh && m.geometry;
    const pos = g?.attributes?.position;
    if (!pos) return;
    const idx = g.index ? g.index.array : null;
    const tris = (idx ? idx.length : pos.count) / 3;
    if (tris < 64) return;
    const corner = (t, k) => (idx ? idx[t * 3 + k] : t * 3 + k);
    // Its points welded by place (a model's mesh is split at its texture
    // seams), each one's height in the world.
    const at = new Map();
    const weld = new Int32Array(pos.count);
    const y = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const k = `${Math.round(pos.getX(i) * 1e5)}_${Math.round(pos.getY(i) * 1e5)}_${Math.round(pos.getZ(i) * 1e5)}`;
      let w = at.get(k);
      if (w === undefined) at.set(k, (w = at.size));
      weld[i] = w;
      y[i] = v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).y;
    }
    const up = new Int32Array(at.size).map((_, i) => i);
    const root = (x) => {
      while (up[x] !== x) x = up[x] = up[up[x]];
      return x;
    };
    for (let t = 0; t < tris; t++) {
      const a = root(weld[corner(t, 0)]);
      up[root(weld[corner(t, 1)])] = a;
      up[root(weld[corner(t, 2)])] = a;
    }
    const isle = new Map();
    const of = new Int32Array(tris);
    for (let t = 0; t < tris; t++) {
      const r = (of[t] = root(weld[corner(t, 0)]));
      let s = isle.get(r);
      if (!s) isle.set(r, (s = { tris: 0, lo: Infinity, hi: -Infinity }));
      s.tris++;
      for (let k = 0; k < 3; k++)
        ((s.lo = Math.min(s.lo, y[corner(t, k)])),
          (s.hi = Math.max(s.hi, y[corner(t, k)])));
    }
    if (isle.size < 2) return;
    const main = [...isle.values()].reduce((a, b) => (b.tris > a.tris ? b : a));
    const stray = new Set(
      [...isle]
        .filter(
          ([, s]) =>
            s !== main &&
            s.tris < most * tris &&
            s.hi <= main.lo + below * (main.hi - main.lo),
        )
        .map(([r]) => r),
    );
    if (!stray.size) return;
    const keep = [];
    for (let t = 0; t < tris; t++)
      if (!stray.has(of[t]))
        keep.push(corner(t, 0), corner(t, 1), corner(t, 2));
      else dropped++;
    // Only the points still used (its box, measured from all of them, would
    // still take in the scrap).
    const ng = new BufferGeometry();
    const to = new Int32Array(pos.count).fill(-1);
    const used = [];
    for (const i of keep) if (to[i] < 0) ((to[i] = used.length), used.push(i));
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
    ng.setIndex(keep.map((i) => to[i]));
    for (const group of g.groups)
      ng.addGroup(group.start, group.count, group.materialIndex);
    ng.computeBoundingBox();
    ng.computeBoundingSphere();
    m.geometry = ng;
  });
  return dropped;
}

/** The parts worn in `slot` in `root` now (to swap): their ids. */
export function wornIn(root, slot) {
  const out = [];
  root.traverse(
    (o) =>
      o.userData?.worn?.slot === slot &&
      o.userData.fid &&
      out.push(o.userData.fid),
  );
  return out;
}
