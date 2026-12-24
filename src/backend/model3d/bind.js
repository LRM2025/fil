import {
  BufferAttribute,
  BufferGeometry,
  Matrix4,
  Mesh,
  Skeleton,
  SkinnedMesh,
  Triangle,
  Vector3,
} from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { boneRoles } from './bones.js';

/* Clothes and soft gear that bend with the body (the Part tab's Bend with
   the body, the agent's bind_to_body, equip's capes): a part worn on a
   rigged character made a skinned mesh on the character's own skeleton,
   bound as it stands now, so it follows every motion as the body does.

   Its weights are the body's, moved over (Robust Skin Weights Transfer,
   Abdrashitov et al. 2023): each of its points takes the weights of the
   closest point on the body as drawn, where that's near and the two
   surfaces face the same way; the rest are filled in across the part's own
   surface (a harmonic fill, the matched points held), so cloth hanging
   free moves with what it hangs from. Its sheets and pieces that touch
   count as joined, so a cloak's two sides and its clasp move as one. Each
   point keeps its four strongest bones, adding up to one. The GLB keeps it
   as a skin like the body's (JOINTS_0/WEIGHTS_0), and the part knows it
   bends (`userData.bends`, in its extras) to be made stiff again: on the
   bone it rode before, or the one it follows most. */

/** Whether `o` is, or is in, a part that bends with the body. */
export function bendsWithBody(o) {
  for (let x = o; x; x = x.parent) if (x.userData?.bends) return true;
  return false;
}

/* The pure parts, on plain arrays: tested on their own. */

/** Points `pos` (x, y, z, …) at one place as one: { of (each point's
    welded id), count, at (each welded point's place, x, y, z, …) }. */
export function weldPoints(pos, tol = 1e-6) {
  const n = pos.length / 3;
  const of = new Int32Array(n);
  const keys = new Map();
  const at = [];
  const q = 1 / Math.max(tol, 1e-12);
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[3 * i] * q)},${Math.round(pos[3 * i + 1] * q)},${Math.round(pos[3 * i + 2] * q)}`;
    let id = keys.get(key);
    if (id === undefined) {
      id = keys.size;
      keys.set(key, id);
      at.push(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
    }
    of[i] = id;
  }
  return { of, count: keys.size, at: Float32Array.from(at) };
}

/** Each point's neighbours (`count` points; `tris` their triangles as
    point ids, three to a triangle; `links` more pairs [a, b] to count as
    joined): { start, list }, the neighbours of i at list[start[i]] up to
    list[start[i + 1]], each once. */
export function neighboursOf(tris, count, links = []) {
  const sets = Array.from({ length: count }, () => new Set());
  const join = (a, b) => {
    if (a === b) return;
    sets[a].add(b);
    sets[b].add(a);
  };
  for (let t = 0; t + 2 < tris.length; t += 3) {
    join(tris[t], tris[t + 1]);
    join(tris[t + 1], tris[t + 2]);
    join(tris[t + 2], tris[t]);
  }
  for (const [a, b] of links) join(a, b);
  const start = new Int32Array(count + 1);
  for (let i = 0; i < count; i++) start[i + 1] = start[i] + sets[i].size;
  const list = new Int32Array(start[count]);
  for (let i = 0; i < count; i++)
    list.set(
      [...sets[i]].sort((a, b) => a - b),
      start[i],
    );
  return { start, list };
}

/** Pairs of points (`at`, x, y, z, …) closer than `near` that aren't the
    same point: each point to at most `most` of its nearest. Sheets of a
    cloak a thickness apart, a clasp resting on it. */
export function closePairs(at, near, most = 3) {
  const n = at.length / 3;
  if (!(near > 0) || n < 2) return [];
  const cell = near;
  const grid = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  for (let i = 0; i < n; i++) {
    const k = key(
      Math.floor(at[3 * i] / cell),
      Math.floor(at[3 * i + 1] / cell),
      Math.floor(at[3 * i + 2] / cell),
    );
    (grid.get(k) || grid.set(k, []).get(k)).push(i);
  }
  const out = [];
  const near2 = near * near;
  for (let i = 0; i < n; i++) {
    const [cx, cy, cz] = [0, 1, 2].map((k) => Math.floor(at[3 * i + k] / cell));
    const found = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of grid.get(key(cx + dx, cy + dy, cz + dz)) || []) {
            if (j <= i) continue;
            const d2 =
              (at[3 * i] - at[3 * j]) ** 2 +
              (at[3 * i + 1] - at[3 * j + 1]) ** 2 +
              (at[3 * i + 2] - at[3 * j + 2]) ** 2;
            if (d2 < near2) found.push([d2, j]);
          }
    found.sort((a, b) => a[0] - b[0]);
    for (const [, j] of found.slice(0, most)) out.push([i, j]);
  }
  return out;
}

/** The pieces the points make, joined by `adj` (neighboursOf): each
    point's piece number, and how many there are. */
export function piecesOf(adj, count) {
  const of = new Int32Array(count).fill(-1);
  let pieces = 0;
  const stack = [];
  for (let s = 0; s < count; s++) {
    if (of[s] >= 0) continue;
    of[s] = pieces;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop();
      for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
        const j = adj.list[k];
        if (of[j] < 0) {
          of[j] = pieces;
          stack.push(j);
        }
      }
    }
    pieces++;
  }
  return { of, count: pieces };
}

/** Weights `W` (count rows of `B` bones) filled in where `known` is 0: the
    harmonic fill over `adj` (each point the average of its neighbours,
    the known points held), solved by conjugate gradients from each point's
    nearest known point's weights. A piece with no known point keeps its
    rows as they are. Changes W; returns the steps taken. */
export function inpaintWeights(
  W,
  B,
  adj,
  known,
  { most = 400, tol = 1e-5 } = {},
) {
  const count = known.length;
  // From the nearest known point, along the surface.
  const seen = Uint8Array.from(known);
  let front = [];
  for (let i = 0; i < count; i++) if (known[i]) front.push(i);
  while (front.length) {
    const next = [];
    for (const i of front)
      for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
        const j = adj.list[k];
        if (seen[j]) continue;
        seen[j] = 1;
        W.copyWithin(j * B, i * B, i * B + B);
        next.push(j);
      }
    front = next;
  }
  // The unknowns, numbered; only those reached by a known point.
  const slot = new Int32Array(count).fill(-1);
  const free = [];
  for (let i = 0; i < count; i++)
    if (!known[i] && seen[i]) ((slot[i] = free.length), free.push(i));
  const u = free.length;
  if (!u) return 0;
  // A x = b, A the Laplacian on the unknowns: deg x_i − Σ unknown x_j = Σ known x_j.
  const deg = new Float64Array(u);
  const b = new Float64Array(u * B);
  for (let s = 0; s < u; s++) {
    const i = free[s];
    deg[s] = adj.start[i + 1] - adj.start[i];
    for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
      const j = adj.list[k];
      if (slot[j] < 0) for (let c = 0; c < B; c++) b[s * B + c] += W[j * B + c];
    }
  }
  const x = new Float64Array(u * B);
  for (let s = 0; s < u; s++)
    for (let c = 0; c < B; c++) x[s * B + c] = W[free[s] * B + c];
  const times = (v, out) => {
    for (let s = 0; s < u; s++) {
      const i = free[s];
      for (let c = 0; c < B; c++) out[s * B + c] = deg[s] * v[s * B + c];
      for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
        const t = slot[adj.list[k]];
        if (t >= 0) for (let c = 0; c < B; c++) out[s * B + c] -= v[t * B + c];
      }
    }
  };
  // Preconditioned by each point's own degree, one solve per bone, together.
  const r = new Float64Array(u * B);
  const z = new Float64Array(u * B);
  const p = new Float64Array(u * B);
  const q = new Float64Array(u * B);
  times(x, q);
  for (let k = 0; k < u * B; k++) r[k] = b[k] - q[k];
  const pre = (from, to) => {
    for (let s = 0; s < u; s++)
      for (let c = 0; c < B; c++) to[s * B + c] = from[s * B + c] / deg[s];
  };
  pre(r, z);
  p.set(z);
  const dot = (a, c2, col) => {
    let sum = 0;
    for (let s = 0; s < u; s++) sum += a[s * B + col] * c2[s * B + col];
    return sum;
  };
  const rz = Array.from({ length: B }, (_, c) => dot(r, z, c));
  const bn = Array.from({ length: B }, (_, c) => Math.sqrt(dot(b, b, c)) || 1);
  let step = 0;
  const done = new Uint8Array(B);
  for (; step < most; step++) {
    times(p, q);
    let left = 0;
    for (let c = 0; c < B; c++) {
      if (done[c]) continue;
      const pq = dot(p, q, c);
      if (!(pq > 0)) {
        done[c] = 1;
        continue;
      }
      const a = rz[c] / pq;
      for (let s = 0; s < u; s++) {
        x[s * B + c] += a * p[s * B + c];
        r[s * B + c] -= a * q[s * B + c];
      }
      if (Math.sqrt(dot(r, r, c)) / bn[c] < tol) done[c] = 1;
      else left++;
    }
    if (!left) break;
    pre(r, z);
    for (let c = 0; c < B; c++) {
      if (done[c]) continue;
      const now = dot(r, z, c);
      const beta = now / (rz[c] || 1e-30);
      rz[c] = now;
      for (let s = 0; s < u; s++)
        p[s * B + c] = z[s * B + c] + beta * p[s * B + c];
    }
  }
  for (let s = 0; s < u; s++)
    for (let c = 0; c < B; c++) W[free[s] * B + c] = Math.max(0, x[s * B + c]);
  return step + 1;
}

/** The matched points (`known`) that agree with each other: across an
    edge of the part (`adj`), `apart(i, j)` says whether two matches part
    ways (their places on the body far further apart than the points are,
    or their weights unlike). Patches of matches that agree, joined; those
    much smaller than the largest (under `share` of it, or under `least`
    points) are let go: a cloak's edge matched to the arm beside the back
    it hangs from. Changes `known`; returns how many were let go. */
export function keepAgreeing(
  known,
  adj,
  apart,
  { share = 0.12, least = 6 } = {},
) {
  const count = known.length;
  const of = new Int32Array(count).fill(-1);
  const sizes = [];
  const stack = [];
  for (let s = 0; s < count; s++) {
    if (!known[s] || of[s] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    of[s] = id;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop();
      size++;
      for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
        const j = adj.list[k];
        if (!known[j] || of[j] >= 0 || apart(i, j)) continue;
        of[j] = id;
        stack.push(j);
      }
    }
    sizes.push(size);
  }
  const big = Math.max(0, ...sizes);
  let gone = 0;
  for (let i = 0; i < count; i++)
    if (known[i] && sizes[of[i]] < Math.max(least, share * big)) {
      known[i] = 0;
      gone++;
    }
  return gone;
}

/** How much of the way round a limb points `pts` ([x, y, z] each) go: the
    share of twelve slices round its line (`from` to `to`) they fall in. A
    sleeve goes all the way round its arm; a cloak lying against the arm's
    back a quarter of the way. */
export function wrapsAround(pts, from, to) {
  const a = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len = Math.hypot(...a);
  if (!pts.length || len < 1e-9) return 0;
  a.forEach((x, k) => (a[k] = x / len));
  // Two ways square to the line.
  const ref = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (u, v) => [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const e1 = cross(a, ref);
  const n1 = Math.hypot(...e1);
  e1.forEach((x, k) => (e1[k] = x / n1));
  const e2 = cross(a, e1);
  const slices = new Set();
  for (const p of pts) {
    const d = [p[0] - from[0], p[1] - from[1], p[2] - from[2]];
    const t = Math.min(
      len,
      Math.max(0, d[0] * a[0] + d[1] * a[1] + d[2] * a[2]),
    );
    const r = d.map((x, k) => x - a[k] * t);
    const ang = Math.atan2(
      r[0] * e2[0] + r[1] * e2[1] + r[2] * e2[2],
      r[0] * e1[0] + r[1] * e1[1] + r[2] * e1[2],
    );
    slices.add(
      Math.min(11, Math.floor(((ang + Math.PI) / (2 * Math.PI)) * 12)),
    );
  }
  return slices.size / 12;
}

/** Weights `W` (rows of `B`) evened out over `adj`, each point held to
    its own weights by `hold` (0: free, it takes its neighbours'; the more,
    the more it keeps its own): a point on the skin keeps the body's
    weights there, one hanging further off takes the average of a wider
    patch, so cloth bridging two bones moves smoothly between them. */
export function settleWeights(W, B, adj, hold, { passes = 60 } = {}) {
  const count = hold.length;
  const own = W.slice();
  const sum = new Float64Array(B);
  for (let p = 0; p < passes; p++)
    for (let i = 0; i < count; i++) {
      const n = adj.start[i + 1] - adj.start[i];
      if (!n) continue;
      sum.fill(0);
      for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
        const j = adj.list[k] * B;
        for (let c = 0; c < B; c++) sum[c] += W[j + c];
      }
      const a = hold[i];
      for (let c = 0; c < B; c++)
        W[i * B + c] = (a * own[i * B + c] + sum[c]) / (a + n);
    }
  return W;
}

/** Each row of `W` (rows of `B`) as its `most` strongest bones, adding up
    to one: { index (most a row, the bone's column), weight }. Each of them
    less the next strongest's weight, the one left out: so a bone coming
    fifth at one point and fourth at the next fades in, rather than jumping
    in at its full weight and tearing the cloth between the two. A row of
    nothing goes to column `fallback`. */
export function topWeights(W, B, { most = 4, fallback = 0 } = {}) {
  const count = W.length / B;
  const index = new Uint16Array(count * most);
  const weight = new Float32Array(count * most);
  const order = Array.from({ length: B }, (_, c) => c);
  for (let i = 0; i < count; i++) {
    const sorted = order
      .filter((c) => W[i * B + c] > 1e-6)
      .sort((a, b) => W[i * B + b] - W[i * B + a] || a - b);
    const next = sorted.length > most ? W[i * B + sorted[most]] : 0;
    const row = (c) => W[i * B + c] - next;
    const top = sorted.slice(0, most).filter((c) => row(c) > 1e-7);
    const sum = top.reduce((s, c) => s + row(c), 0);
    if (!top.length || !(sum > 0)) {
      index[i * most] = fallback;
      weight[i * most] = 1;
      continue;
    }
    // Normalised, the largest taking what float rounding leaves.
    let left = 1;
    top.forEach((c, k) => {
      index[i * most + k] = c;
      const w = k === 0 ? 0 : Math.fround(row(c) / sum);
      weight[i * most + k] = w;
      left -= w;
    });
    weight[i * most] = Math.fround(left);
  }
  return { index, weight };
}

/* Measured on the scene (three.js). */

const tri = new Triangle();
const bary = new Vector3();
const A = new Vector3(),
  Bv = new Vector3(),
  C = new Vector3();

/** The character's own body as it's drawn now, to take weights from: its
    skinned meshes (not what's worn on it, nor `skip`'s), as one surface in
    the world with each point's bones (in `bones`, the skeleton's, every
    body mesh's together), its height `H` and each mesh's own triangles
    (`parts`, their corners in `geometry`); null when there's none.
    `leaveSwing`: its own cloth that swings left out (a cape made with the
    character, springs.js clothOf: a triangle whose corners all go mostly
    with Swing's bones), so what's measured on the body is the body. */
export function bodySurface(root, skip = null, { leaveSwing = false } = {}) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverseVisible((o) => {
    if (
      !o.isSkinnedMesh ||
      !o.skeleton ||
      !o.geometry.attributes.skinIndex ||
      !o.geometry.attributes.skinWeight
    )
      return;
    if (bendsWithBody(o) || worn(o) || (skip && inside(o, skip))) return;
    meshes.push(o);
  });
  if (!meshes.length) return null;
  const bones = [];
  const boneAt = new Map();
  for (const m of meshes)
    for (const b of m.skeleton.bones)
      if (!boneAt.has(b)) {
        boneAt.set(b, bones.length);
        bones.push(b);
      }
  // A limb's twist bones count as the limb (Tripo's L_ThighTwist01 and 02 as
  // L_Thigh, which itself weighs nothing): cloth needn't twist with it, and
  // fewer bones a point keep its four from changing from one point to the next.
  const drive = bones.map((b, i) => {
    const own = limbOf(b.name);
    if (own === null) return i;
    for (let x = b.parent; x?.isBone; x = x.parent)
      if (x.name === own && boneAt.has(x)) return boneAt.get(x);
    return i;
  });
  const total = meshes.reduce(
    (n, m) => n + m.geometry.attributes.position.count,
    0,
  );
  const pos = new Float32Array(total * 3);
  const idx = new Uint16Array(total * 4);
  const wt = new Float32Array(total * 4);
  const tris = [];
  // Each mesh's triangles (from, to), to tell its parts apart.
  const parts = [];
  const v = new Vector3();
  let base = 0;
  let lo = Infinity,
    hi = -Infinity;
  for (const m of meshes) {
    const g = m.geometry;
    const n = g.attributes.position.count;
    const si = g.attributes.skinIndex;
    const sw = g.attributes.skinWeight;
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      v.toArray(pos, (base + i) * 3);
      lo = Math.min(lo, v.y);
      hi = Math.max(hi, v.y);
      for (let k = 0; k < 4; k++) {
        idx[(base + i) * 4 + k] =
          drive[boneAt.get(m.skeleton.bones[si.getComponent(i, k)]) ?? 0];
        wt[(base + i) * 4 + k] = sw.getComponent(i, k);
      }
    }
    const index = g.index;
    const groups = g.groups.length
      ? g.groups
      : [{ start: 0, count: index ? index.count : n }];
    const from = tris.length / 3;
    // (Each point's share of Swing's bones, when its cloth is left out.)
    let swung = null;
    if (leaveSwing && m.skeleton.bones.some((b) => b.userData?.swing)) {
      swung = new Float32Array(n);
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 4; k++)
          if (m.skeleton.bones[si.getComponent(i, k)]?.userData?.swing)
            swung[i] += sw.getComponent(i, k);
    }
    for (const gr of groups)
      for (
        let k = gr.start;
        k + 2 < gr.start + gr.count && k + 2 < (index ? index.count : n);
        k += 3
      ) {
        const a = index ? index.getX(k) : k,
          b = index ? index.getX(k + 1) : k + 1,
          c = index ? index.getX(k + 2) : k + 2;
        if (swung && swung[a] > 0.5 && swung[b] > 0.5 && swung[c] > 0.5)
          continue;
        tris.push(base + a, base + b, base + c);
      }
    parts.push({ from, to: tris.length / 3 });
    base += n;
  }
  // (Each mesh's own triangles, kept now: the BVH below reorders the index.)
  const own = parts.map(({ from, to }) => ({
    index: tris.slice(from * 3, to * 3),
  }));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(pos, 3));
  geometry.setIndex(
    new BufferAttribute(
      total > 65535 ? Uint32Array.from(tris) : Uint16Array.from(tris),
      1,
    ),
  );
  geometry.computeVertexNormals();
  const bvh = new MeshBVH(geometry);
  // Each arm: its bones (the upper arm and all below it) and its line, from
  // the shoulder to the hand.
  const roles = boneRoles(
    bones.map((b) => b.name),
    bones,
  );
  const arms = [];
  for (const side of ['left', 'right']) {
    const top = bones.find((b) => b.name === roles[side + 'UpperArm']);
    const end =
      bones.find((b) => b.name === roles[side + 'Hand']) ||
      bones.find((b) => b.name === roles[side + 'Forearm']);
    if (!top || !end) continue;
    const chain = new Set();
    bones.forEach((b, i) => {
      for (let x = b; x?.isBone; x = x.parent)
        if (x === top) return void chain.add(i);
    });
    arms.push({
      chain,
      from: top.getWorldPosition(new Vector3()).toArray(),
      to: end.getWorldPosition(new Vector3()).toArray(),
    });
  }
  // And the head with its hair: only a hood or a hat follows it, not a
  // cloak lying on the hair down the back (it would twist as she looks round).
  const head = bones.find((b) => b.name === roles.head);
  if (head) {
    const chain = new Set();
    bones.forEach((b, i) => {
      for (let x = b; x?.isBone; x = x.parent)
        if (x === head) return void chain.add(i);
    });
    const at = head.getWorldPosition(new Vector3());
    const below =
      (
        bones.find((b) => b.name === roles.neck) || head.parent
      )?.getWorldPosition?.(new Vector3()) ||
      at.clone().setY(at.y - 0.05 * (hi - lo));
    const up = at.clone().sub(below);
    if (up.lengthSq() < 1e-12) up.set(0, 1, 0);
    arms.push({
      chain,
      from: below.toArray(),
      to: at
        .clone()
        .addScaledVector(up.normalize(), 0.12 * (hi - lo))
        .toArray(),
    });
  }
  return {
    geometry,
    bvh,
    bones,
    idx,
    wt,
    H: Math.max(hi - lo, 1e-6),
    meshes,
    parts: own,
    arms,
  };
}
/** The limb a twist bone turns along (L_ThighTwist02: L_Thigh,
    upperarm_twist_01_l: upperarm_l), or null. */
export function limbOf(name) {
  const own = String(name || '').replace(
    /[_ .-]?(twist|roll)([_ .-]?\d+)?/i,
    '',
  );
  return own && own !== name ? own : null;
}
// Worn as a rigid piece or a prop beside: not the body.
const worn = (o) => {
  for (let x = o; x; x = x.parent)
    if (x.userData?.gear || x.userData?.placed === 'beside') return true;
  return false;
};
const inside = (o, outer) => {
  for (let x = o; x; x = x.parent) if (x === outer) return true;
  return false;
};

/** The weights at a point of the body's surface (`hit` from its BVH):
    its triangle's three points' bones, by how near each is, into `into`
    (a Map of bone → weight); and the surface's way out there into `n`. */
function weightsAt(body, hit, into, n) {
  const index = body.geometry.index;
  const pos = body.geometry.attributes.position;
  const nor = body.geometry.attributes.normal;
  const f = hit.faceIndex;
  const ids = [index.getX(3 * f), index.getX(3 * f + 1), index.getX(3 * f + 2)];
  A.fromBufferAttribute(pos, ids[0]);
  Bv.fromBufferAttribute(pos, ids[1]);
  C.fromBufferAttribute(pos, ids[2]);
  tri.set(A, Bv, C);
  if (!tri.getBarycoord(hit.point, bary)) bary.set(1 / 3, 1 / 3, 1 / 3);
  const share = [bary.x, bary.y, bary.z].map((s) => Math.max(0, s));
  const sum = share[0] + share[1] + share[2] || 1;
  n.set(0, 0, 0);
  ids.forEach((id, k) => {
    const s = share[k] / sum;
    n.x += nor.getX(id) * s;
    n.y += nor.getY(id) * s;
    n.z += nor.getZ(id) * s;
    for (let j = 0; j < 4; j++) {
      const w = body.wt[id * 4 + j] * s;
      if (w > 0)
        into.set(
          body.idx[id * 4 + j],
          (into.get(body.idx[id * 4 + j]) || 0) + w,
        );
    }
  });
  if (n.lengthSq() < 1e-12) tri.getNormal(n);
  return n.normalize();
}

// How near a point must be to the body to take its weights, and how far
// apart their surfaces may turn: shares of the character's height, degrees.
export const BIND = { near: 0.04, turn: 35, joined: 0.01, least: 0.02 };

/** The weights for points `at` (welded, x, y, z, … in the world) of a part
    with triangles `tris` (welded ids) and ways out `nor` (x, y, z, …),
    moved over from `body` (bodySurface): { bones (the body's bones they
    use), index, weight (four a point, into those bones), matched (how many
    took the body's own), pieces }. Throws when too little of it is on the body. */
export function transferWeights(
  body,
  at,
  tris,
  nor,
  {
    near = BIND.near,
    turn = BIND.turn,
    joined = BIND.joined,
    least = BIND.least,
  } = {},
) {
  const count = at.length / 3;
  const dMax = near * body.H;
  const cos = Math.cos((turn * Math.PI) / 180);
  // The part's own surface, and what touches or nearly touches.
  const own = neighboursOf(tris, count);
  const adj = neighboursOf(tris, count, closePairs(at, joined * body.H));
  const { of: pieceOf, count: pieces } = piecesOf(own, count);
  // Each point's match on the body, either way its surface faces (a cloak
  // made with its outside in faces the body the other way, as a whole).
  const p = new Vector3();
  const g = new Vector3();
  const n = new Vector3();
  const hit = {};
  const got = new Array(count);
  const votes = new Float64Array(pieces * 2);
  for (let i = 0; i < count; i++) {
    p.fromArray(at, 3 * i);
    if (!body.bvh.closestPointToPoint(p, hit, 0, dMax)) continue;
    const w = new Map();
    weightsAt(body, hit, w, n);
    g.fromArray(nor, 3 * i);
    const d = g.lengthSq() > 1e-12 ? n.dot(g.normalize()) : 0;
    got[i] = { w, d, q: hit.point.clone(), far: hit.distance };
    if (d >= cos) votes[pieceOf[i] * 2]++;
    else if (d <= -cos) votes[pieceOf[i] * 2 + 1]++;
  }
  const flip = (piece) => votes[piece * 2 + 1] > votes[piece * 2];
  const known = new Uint8Array(count);
  let matched = 0;
  for (let i = 0; i < count; i++) {
    const m = got[i];
    if (m && (flip(pieceOf[i]) ? -m.d : m.d) >= cos) {
      known[i] = 1;
      matched++;
    }
  }
  if (matched < Math.max(4, least * count)) {
    const err = new Error(
      'Too little of it is on the body to bend with it: put it on the body first.',
    );
    err.far = true;
    throw err;
  }
  // An arm's bones only for what goes round the arm (a sleeve, a bracer): a
  // cloak or a tabard lying against an arm's side follows the body, or it
  // stretches out under the arm as the arm swings. The head's the same.
  for (const arm of body.arms || []) {
    const on = [];
    for (let i = 0; i < count; i++) {
      if (!known[i]) continue;
      let w = 0;
      for (const [b, x] of got[i].w) if (arm.chain.has(b)) w += x;
      if (w > 0.5) on.push([at[3 * i], at[3 * i + 1], at[3 * i + 2]]);
    }
    const round = wrapsAround(on, arm.from, arm.to);
    if (!on.length || round >= 0.5) continue;
    const keep = (round / 0.5) ** 2;
    for (let i = 0; i < count; i++) {
      if (!known[i]) continue;
      let left = 0;
      for (const [b, x] of got[i].w) {
        if (arm.chain.has(b)) got[i].w.set(b, x * keep);
        left += got[i].w.get(b);
      }
      // Mostly the arm's: filled in from the body round it instead.
      if (left < 0.5) {
        known[i] = 0;
        matched--;
        continue;
      }
      for (const [b, x] of got[i].w) got[i].w.set(b, x / left);
    }
  }
  // Matches that jump: two points of the part side by side matched to
  // places on the body far apart (the back and the arm beside it), or to
  // unlike weights.
  const unlike = (a, b) => {
    let d = 0;
    for (const [k, x] of a) d += Math.abs(x - (b.get(k) || 0));
    for (const [k, x] of b) if (!a.has(k)) d += x;
    return d;
  };
  const apart = (i, j) => {
    const span = Math.hypot(
      at[3 * i] - at[3 * j],
      at[3 * i + 1] - at[3 * j + 1],
      at[3 * i + 2] - at[3 * j + 2],
    );
    return (
      got[i].q.distanceTo(got[j].q) > 2.5 * span + 0.004 * body.H ||
      unlike(got[i].w, got[j].w) > 0.6
    );
  };
  matched -= keepAgreeing(known, own, apart);
  // A piece (joined as above) with no point matched rides as one: on the
  // body where its nearest point is.
  const { of: joinedOf, count: groups } = piecesOf(adj, count);
  const has = new Uint8Array(groups);
  for (let i = 0; i < count; i++) if (known[i]) has[joinedOf[i]] = 1;
  const rigid = new Map();
  const lone = new Map();
  for (let i = 0; i < count; i++)
    if (!has[joinedOf[i]])
      (
        lone.get(joinedOf[i]) || lone.set(joinedOf[i], []).get(joinedOf[i])
      ).push(i);
  for (const [k, list] of lone) {
    // (Some of its points, evenly: enough to find its nearest.)
    const step = Math.max(1, Math.floor(list.length / 96));
    for (let j = 0; j < list.length; j += step) {
      p.fromArray(at, 3 * list[j]);
      const h = body.bvh.closestPointToPoint(
        p,
        {},
        0,
        rigid.get(k)?.d ?? Infinity,
      );
      if (h && (!rigid.has(k) || h.distance < rigid.get(k).d)) {
        const w = new Map();
        weightsAt(body, h, w, n);
        rigid.set(k, { d: h.distance, w });
      }
    }
  }
  // The bones in play, as columns.
  const cols = new Map();
  const use = (w) => {
    for (const [b, x] of w)
      if (x > 1e-4 && !cols.has(b)) cols.set(b, cols.size);
  };
  for (let i = 0; i < count; i++) if (known[i]) use(got[i].w);
  for (const r of rigid.values()) use(r.w);
  const B = cols.size;
  const W = new Float32Array(count * B);
  const put = (i, w) => {
    for (const [b, x] of w) if (cols.has(b)) W[i * B + cols.get(b)] = x;
  };
  for (let i = 0; i < count; i++) {
    if (known[i]) put(i, got[i].w);
    else if (rigid.has(joinedOf[i])) {
      put(i, rigid.get(joinedOf[i]).w);
      known[i] = 1;
    }
  }
  inpaintWeights(W, B, adj, known);
  // Evened out, each point held to its own by how near the body it is (a
  // sleeve on the skin keeps the arm's; a cloak's hem hanging off takes a
  // wider patch's), and by how far apart its points are (a fine mesh
  // smooths over as wide a patch as a coarse one).
  const hold = new Float32Array(count);
  const ref = 0.01 * body.H;
  for (let i = 0; i < count; i++) {
    if (!known[i] || !got[i]) continue;
    let len = 0;
    for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
      const j = adj.list[k];
      len += Math.hypot(
        at[3 * i] - at[3 * j],
        at[3 * i + 1] - at[3 * j + 1],
        at[3 * i + 2] - at[3 * j + 2],
      );
    }
    const h = len / Math.max(1, adj.start[i + 1] - adj.start[i]);
    hold[i] =
      8 *
      (1 - Math.min(1, got[i].far / dMax) ** 2) *
      Math.min(4, (h / ref) ** 2);
  }
  settleWeights(W, B, adj, hold);
  const top = topWeights(W, B);
  const bones = [...cols.keys()];
  return {
    bones,
    index: top.index.map((c) => bones[c]),
    weight: top.weight,
    matched,
    count,
    pieces,
  };
}

/** The meshes `part` draws with, each once (not instances). */
function meshesOf(part) {
  const out = [];
  part.traverse((o) => o.isMesh && !o.isInstancedMesh && out.push(o));
  return out;
}

/** Why part `part` can't bend with the body in `root`, or null. */
export function bindRefusal(root, part) {
  if (!part || part === root || part.isBone) return 'Pick a part to bend.';
  if (bendsWithBody(part))
    return `${part.name || 'It'} bends with the body already.`;
  const meshes = meshesOf(part);
  if (!meshes.length) return 'It draws nothing to bend.';
  if (meshes.some((m) => m.isSkinnedMesh))
    return 'It’s rigged already: it bends with its own bones.';
  let sk = false;
  root.traverse((o) => (sk ||= !!(o.isSkinnedMesh && !bendsWithBody(o))));
  if (!sk)
    return 'There’s no rigged body here to bend with: rig the character first.';
  return null;
}

/** The bone `o` rides, or null: the nearest above it. */
const boneAbove = (o) => {
  for (let x = o.parent; x; x = x.parent) if (x.isBone) return x;
  return null;
};
// Where `o` goes back to: as it was among its parent's children.
function putBack(parent, o, at) {
  parent.add(o);
  const list = parent.children;
  list.splice(list.indexOf(o), 1);
  list.splice(Math.min(at, list.length), 0, o);
}
const placeOf = (o) => [
  o.position.clone(),
  o.quaternion.clone(),
  o.scale.clone(),
];
const setPlace = (o, [p, q, s]) => (
  o.position.copy(p),
  o.quaternion.copy(q),
  o.scale.copy(s)
);

/** Part `part` made to bend with the body in `root`, as it stands now: its
    meshes skinned to the body's skeleton with weights moved over from the
    body, the part put beside the body's mesh (under the rig, as the body
    is), one step: { undo, redo, fact }. Throws when it can't. */
export function bindStep(root, part) {
  const why = bindRefusal(root, part);
  if (why) throw new Error(why);
  const body = bodySurface(root, part);
  if (!body)
    throw new Error(
      'There’s no rigged body here to bend with: rig the character first.',
    );
  part.updateWorldMatrix(true, true);
  const meshes = meshesOf(part);
  // Every mesh's points in the world, welded as one surface (points at one
  // place as one: a seam in a texture doesn't tear).
  const total = meshes.reduce(
    (k, m) => k + m.geometry.attributes.position.count,
    0,
  );
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const v = new Vector3();
  let base = 0;
  const firstOf = [];
  for (const m of meshes) {
    const g = m.geometry;
    let nor = g.attributes.normal;
    if (!nor) {
      const c = g.clone();
      c.computeVertexNormals();
      nor = c.attributes.normal;
    }
    const nm = new Matrix4().copy(m.matrixWorld).invert().transpose();
    for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position, i)
        .applyMatrix4(m.matrixWorld)
        .toArray(pos, (base + i) * 3);
      v.fromBufferAttribute(nor, i)
        .transformDirection(nm)
        .toArray(norm, (base + i) * 3);
    }
    firstOf.push(base);
    base += g.attributes.position.count;
  }
  const weld = weldPoints(pos, body.H * 1e-5);
  const wn = new Float32Array(weld.count * 3);
  for (let i = 0; i < total; i++)
    for (let k = 0; k < 3; k++) wn[weld.of[i] * 3 + k] += norm[i * 3 + k];
  const tris = [];
  meshes.forEach((m, j) => {
    const g = m.geometry;
    const index = g.index;
    const n = index ? index.count : g.attributes.position.count;
    for (let k = 0; k + 2 < n; k += 3)
      for (let t = 0; t < 3; t++)
        tris.push(weld.of[firstOf[j] + (index ? index.getX(k + t) : k + t)]);
  });
  const got = transferWeights(body, weld.at, tris, wn);

  // The skeleton, bound as it stands now.
  const skeleton = new Skeleton(body.bones);
  // Under the character itself: the one parent its body's meshes share (a
  // body built in code keeps each in a group of its own, its head's first).
  let holder = body.meshes[0].parent || root;
  while (
    holder !== root &&
    holder.parent &&
    !body.meshes.every((m) => inside(m, holder))
  )
    holder = holder.parent;
  const rode = boneAbove(part);
  const was = {
    parent: part.parent,
    at: part.parent.children.indexOf(part),
    place: placeOf(part),
  };
  const bends = { ...(rode ? { on: rode.name } : {}) };
  // Each mesh a skinned twin, drawing the same, in its place.
  const twins = meshes.map((m, j) => {
    const g = m.geometry.clone();
    const n = g.attributes.position.count;
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const w = weld.of[firstOf[j] + i];
      si.set(got.index.subarray(w * 4, w * 4 + 4), i * 4);
      sw.set(got.weight.subarray(w * 4, w * 4 + 4), i * 4);
    }
    g.setAttribute('skinIndex', new BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
    const t = new SkinnedMesh(g, m.material);
    t.name = m.name;
    t.visible = m.visible;
    t.castShadow = m.castShadow;
    t.receiveShadow = m.receiveShadow;
    t.renderOrder = m.renderOrder;
    t.layers.mask = m.layers.mask;
    t.frustumCulled = false;
    t.userData = { ...m.userData, bends: m === part ? bends : true };
    return t;
  });
  const swaps = meshes.map((m, j) => [m, twins[j]]);
  const top = part.isMesh ? twins[0] : part;
  const groupWas = part.isMesh ? null : part.userData.bends;
  const on = () => {
    // The part under the rig, where it is in the world.
    holder.attach(part);
    for (const [m, t] of swaps) {
      const parent = m.parent;
      const at = parent.children.indexOf(m);
      setPlace(t, placeOf(m));
      for (const c of [...m.children]) t.add(c);
      parent.remove(m);
      putBack(parent, t, at);
    }
    if (!part.isMesh) part.userData.bends = bends;
    root.updateMatrixWorld(true);
    for (const t of twins) if (!t.skeleton) t.bind(skeleton, t.matrixWorld);
  };
  const off = () => {
    for (const [m, t] of swaps) {
      const parent = t.parent;
      const at = parent.children.indexOf(t);
      for (const c of [...t.children]) m.add(c);
      parent.remove(t);
      putBack(parent, m, at);
    }
    if (!part.isMesh) part.userData.bends = groupWas;
    holder.remove(part);
    putBack(was.parent, part, was.at);
    setPlace(part, was.place);
    root.updateMatrixWorld(true);
  };
  on();
  // Which bones it now follows most, for the fact.
  const sums = new Map();
  for (let i = 0; i < got.index.length; i++)
    sums.set(got.index[i], (sums.get(got.index[i]) || 0) + got.weight[i]);
  const named = [...sums]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([b]) => body.bones[b].name);
  return {
    undo: off,
    redo: on,
    top,
    fact: `${part.name || 'The part'} bends with the body: ${got.matched.toLocaleString('en-US')} of its ${got.count.toLocaleString('en-US')} points took the body's weights where they lie on it, the rest filled in across it; it follows ${named.join(', ')} most`,
  };
}

/** Part `part` (one that bends with the body) made stiff again where it's
    drawn now, riding one bone: the one it rode before, or the one it
    follows most. One step: { undo, redo, fact }. */
export function unbindStep(root, part) {
  // (The part as it was bound: the highest that says it bends.)
  let top = null;
  for (let x = part; x && x !== root; x = x.parent)
    if (x.userData?.bends) top = x;
  if (!top)
    throw new Error(`${part?.name || 'It'} doesn’t bend with the body.`);
  root.updateMatrixWorld(true);
  const twins = [];
  top.traverse((o) => o.isSkinnedMesh && o.userData?.bends && twins.push(o));
  if (!twins.length)
    throw new Error(`${top.name || 'It'} has nothing bent to make stiff.`);
  const first = twins.reduce((a, b) =>
    b.geometry.attributes.position.count > a.geometry.attributes.position.count
      ? b
      : a,
  );
  const sk = first.skeleton;
  // The bone it rides: as before, else the one weighing most on it.
  const said = top.userData.bends?.on;
  let bone = said ? sk.bones.find((b) => b.name === said) : null;
  if (!bone) {
    const sum = new Float64Array(sk.bones.length);
    for (const t of twins) {
      const si = t.geometry.attributes.skinIndex;
      const sw = t.geometry.attributes.skinWeight;
      for (let i = 0; i < si.count; i++)
        for (let k = 0; k < 4; k++)
          if (si.getComponent(i, k) < sum.length)
            sum[si.getComponent(i, k)] += sw.getComponent(i, k);
    }
    bone = sk.bones[sum.indexOf(Math.max(...sum))];
  }
  const b = sk.bones.indexOf(bone);
  // From where it was bound to where that bone has it now.
  const K = bone.matrixWorld.clone().multiply(t0(sk, b));
  // Where the top was when bound: its first mesh's bind, back up the chain.
  const chain = top.matrixWorld.clone().invert().multiply(first.matrixWorld);
  const topThen = first.bindMatrix.clone().multiply(chain.clone().invert());
  const want = K.multiply(topThen);
  const was = {
    parent: top.parent,
    at: top.parent.children.indexOf(top),
    place: placeOf(top),
  };
  const plain = twins.map((t) => {
    const g = t.geometry.clone();
    g.deleteAttribute('skinIndex');
    g.deleteAttribute('skinWeight');
    const m = new Mesh(g, t.material);
    m.name = t.name;
    m.visible = t.visible;
    m.castShadow = t.castShadow;
    m.receiveShadow = t.receiveShadow;
    m.renderOrder = t.renderOrder;
    m.layers.mask = t.layers.mask;
    const { bends, ...rest } = t.userData;
    m.userData = rest;
    setPlace(m, placeOf(t));
    return m;
  });
  const swaps = twins.map((t, j) => [t, plain[j]]);
  const meshTop = top.isSkinnedMesh;
  const newTop = meshTop ? plain[twins.indexOf(top)] : top;
  const topBends = top.userData.bends;
  const on = () => {
    for (const [t, m] of swaps) {
      const parent = t.parent;
      const at = parent.children.indexOf(t);
      for (const c of [...t.children]) m.add(c);
      parent.remove(t);
      putBack(parent, m, at);
    }
    if (!meshTop) delete top.userData.bends;
    // Where the bone carries it, then on the bone.
    const parent = newTop.parent;
    parent.updateWorldMatrix(true, false);
    const local = parent.matrixWorld.clone().invert().multiply(want);
    local.decompose(newTop.position, newTop.quaternion, newTop.scale);
    newTop.updateMatrixWorld(true);
    bone.attach(newTop);
    root.updateMatrixWorld(true);
  };
  const off = () => {
    bone.remove(newTop);
    putBack(was.parent, newTop, was.at);
    for (const [t, m] of swaps) {
      const parent = m.parent;
      const at = parent.children.indexOf(m);
      for (const c of [...m.children]) t.add(c);
      parent.remove(m);
      putBack(parent, t, at);
    }
    setPlace(top, was.place);
    if (!meshTop) top.userData.bends = topBends;
    root.updateMatrixWorld(true);
  };
  on();
  return {
    undo: off,
    redo: on,
    top: newTop,
    fact: `${top.name || 'The part'} is stiff again, riding ${bone.name}`,
  };
}
// The bone's bind inverse in skeleton `sk`.
const t0 = (sk, b) => sk.boneInverses[b].clone();

/** Whether part `part` sits on or near the rigged body in `root`, to offer
    Bend with the body: its box within a little of the body's. */
export function nearBody(root, part) {
  if (bindRefusal(root, part)) return false;
  const box = (objs) => {
    const out = {
      min: new Vector3(Infinity, Infinity, Infinity),
      max: new Vector3(-Infinity, -Infinity, -Infinity),
    };
    for (const o of objs) {
      o.updateWorldMatrix(true, true);
      o.traverseVisible((m) => {
        if (!m.isMesh) return;
        if (m.isSkinnedMesh) {
          m.computeBoundingBox();
          const b = m.boundingBox.clone().applyMatrix4(m.matrixWorld);
          (out.min.min(b.min), out.max.max(b.max));
        } else {
          m.geometry.computeBoundingBox();
          const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
          (out.min.min(b.min), out.max.max(b.max));
        }
      });
    }
    return out;
  };
  const bodies = [];
  root.traverseVisible(
    (o) =>
      o.isSkinnedMesh &&
      !bendsWithBody(o) &&
      !worn(o) &&
      !inside(o, part) &&
      bodies.push(o),
  );
  if (!bodies.length) return false;
  const b = box(bodies);
  const p = box([part]);
  const pad = (b.max.y - b.min.y) * 0.05;
  return !(
    p.min.x > b.max.x + pad ||
    p.max.x < b.min.x - pad ||
    p.min.y > b.max.y + pad ||
    p.max.y < b.min.y - pad ||
    p.min.z > b.max.z + pad ||
    p.max.z < b.min.z - pad
  );
}
