import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';

/* A mesh's detail (the Part tab's Detail, the agent's simplify and
   subdivide), changed without breaking what the model carries: every
   attribute it has (UVs, normals, colours, tangents, skin weights, blend
   shapes) goes with each kept or new point, its material groups stay, and
   the result is a plain indexed geometry the GLB saves as it saves any.

   Simplify keeps the points it doesn't need to move and drops triangles
   (meshoptimizer collapses edges, keeping UV seams and borders where they
   are), then packs the points still used. Subdivide splits each triangle
   in four; smooth moves the points as Loop subdivision does, over the
   surface welded by position, so a UV seam doesn't open. */

let ready = false;
/** Resolves once simplifying can run (meshoptimizer's WebAssembly). */
export const detailReady = () =>
  MeshoptSimplifier.ready.then(() => (ready = true));

// Most triangles a subdivided mesh may have: a browser tab holds that.
export const MAX_TRIANGLES = 2_000_000;

/** The attribute's numbers as stored (normalized integers stay integers),
    one point after another. */
function packed(a) {
  const n = a.count;
  const k = a.itemSize;
  if (!a.isInterleavedBufferAttribute)
    return a.array.length === n * k ? a.array : a.array.slice(0, n * k);
  const src = a.data.array;
  const out = new src.constructor(n * k);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < k; c++)
      out[i * k + c] = src[i * a.data.stride + a.offset + c];
  return out;
}
const attr = (array, a) => {
  const out = new BufferAttribute(array, a.itemSize, a.normalized);
  out.name = a.name;
  return out;
};
const floats = (a) => {
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) {
    out[i * 3] = a.getX(i);
    out[i * 3 + 1] = a.getY(i);
    out[i * 3 + 2] = a.getZ(i);
  }
  return out;
};
const indexOf = (g) => {
  if (!g.index)
    return Uint32Array.from(
      { length: g.attributes.position.count },
      (_, i) => i,
    );
  const out = new Uint32Array(g.index.count);
  for (let i = 0; i < out.length; i++) out[i] = g.index.getX(i);
  return out;
};
/** Its material groups, or one group of everything. */
const groupsOf = (g, n) =>
  g.groups.length
    ? g.groups.map((x) => ({
        start: x.start,
        count: Math.min(x.count, n - x.start),
        materialIndex: x.materialIndex,
      }))
    : [{ start: 0, count: n, materialIndex: 0 }];

/** A geometry like `g` drawing triangles `index` of its points, with only
    the points used, in `groups`. */
function rebuild(g, index, groups) {
  const remap = new Int32Array(g.attributes.position.count).fill(-1);
  const order = [];
  for (const v of index) if (remap[v] < 0) remap[v] = order.push(v) - 1;
  const gather = (a) => {
    const src = packed(a);
    const k = a.itemSize;
    const out = new src.constructor(order.length * k);
    for (let i = 0; i < order.length; i++)
      for (let c = 0; c < k; c++) out[i * k + c] = src[order[i] * k + c];
    return attr(out, a);
  };
  const out = new BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes))
    out.setAttribute(name, gather(a));
  for (const [name, list] of Object.entries(g.morphAttributes))
    out.morphAttributes[name] = list.map(gather);
  out.morphTargetsRelative = g.morphTargetsRelative;
  const idx =
    order.length > 65535
      ? new Uint32Array(index.length)
      : new Uint16Array(index.length);
  for (let i = 0; i < index.length; i++) idx[i] = remap[index[i]];
  out.setIndex(new BufferAttribute(idx, 1));
  if (g.groups.length)
    for (const x of groups) out.addGroup(x.start, x.count, x.materialIndex);
  out.name = g.name;
  out.userData = { ...g.userData };
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** How many times as far out focus `f` moves a point `d` from its middle:
    `scale` within its radius, beyond it by as much as the radius grew. */
const stretchAt = (d, { radius, scale }) =>
  d <= radius ? scale : d > 0 ? 1 + ((scale - 1) * radius) / d : 1;

/** Positions `pos` as the simplifier measures them with `focus` ({ center,
    radius, scale }, or a list, each inside the ones before it: a head, then
    its face) made `scale` times larger: within `radius` of its centre
    everything grows, beyond it everything moves out by as much, so the
    space stays whole. A collapse there changes the shape `scale` times as
    much, so a face keeps more of its triangles. Points are only ever kept
    or dropped, never moved, so what's drawn is where it was. */
function focused(pos, focus) {
  let out = pos;
  const before = [];
  for (const f of [].concat(focus)) {
    // (Its middle and size where the ones before it moved them.)
    let [cx, cy, cz] = f.center;
    let radius = f.radius;
    for (const b of before) {
      const k = stretchAt(
        Math.hypot(cx - b.center[0], cy - b.center[1], cz - b.center[2]),
        b,
      );
      [cx, cy, cz] = [
        b.center[0] + (cx - b.center[0]) * k,
        b.center[1] + (cy - b.center[1]) * k,
        b.center[2] + (cz - b.center[2]) * k,
      ];
      radius *= k;
    }
    const at = { center: [cx, cy, cz], radius, scale: f.scale };
    const next = new Float32Array(out.length);
    for (let i = 0; i < out.length; i += 3) {
      const dx = out[i] - cx;
      const dy = out[i + 1] - cy;
      const dz = out[i + 2] - cz;
      const k = stretchAt(Math.hypot(dx, dy, dz), at);
      next[i] = cx + dx * k;
      next[i + 1] = cy + dy * k;
      next[i + 2] = cz + dz * k;
    }
    out = next;
    before.push(at);
  }
  return out;
}

/** Geometry `g`'s normals and UVs as the simplifier weighs them (`w`
    each), or null when it has neither. */
function attributesOf(g, w) {
  const n = g.attributes.normal;
  const uv = g.attributes.uv;
  if (!n && !uv) return null;
  const stride = (n ? 3 : 0) + (uv ? 2 : 0);
  const count = g.attributes.position.count;
  const values = new Float32Array(count * stride);
  for (let i = 0; i < count; i++) {
    let o = i * stride;
    if (n) {
      values[o++] = n.getX(i);
      values[o++] = n.getY(i);
      values[o++] = n.getZ(i);
    }
    if (uv) {
      values[o++] = uv.getX(i);
      values[o++] = uv.getY(i);
    }
  }
  return {
    values,
    stride,
    weights: [...(n ? [w * 0.5, w * 0.5, w * 0.5] : []), ...(uv ? [w, w] : [])],
  };
}

/** Geometry `g` with fewer triangles: `keep` of them (0 to 1), or about
    `target` in all. Each material group keeps its share. `focus` ({ center,
    radius, scale }, in the geometry's space, or a list of them, focused)
    keeps more of the triangles near a place (a head, its face) than elsewhere. */
export function simplifyGeometry(
  geometry,
  { keep = 0.5, target = 0, focus = null, shading = 0 } = {},
) {
  if (!ready)
    throw new Error('Simplifying isn’t ready yet. Try again in a moment.');
  // Points shared by triangles, so edges can collapse.
  const g = geometry.index ? geometry : mergeVertices(geometry);
  const index = indexOf(g);
  const total = index.length / 3;
  const share = Math.min(
    1,
    Math.max(0.001, target > 0 ? target / total : keep),
  );
  const pos = focus
    ? focused(floats(g.attributes.position), focus)
    : floats(g.attributes.position);
  const parts = [];
  const groups = [];
  let at = 0;
  // `shading` weighs how a collapse bends its normals and stretches its UVs
  // against how it moves the surface, so shading and textures hold too.
  const extra = shading > 0 ? attributesOf(g, shading) : null;
  for (const x of groupsOf(g, index.length)) {
    const slice = index.slice(x.start, x.start + x.count);
    const want = Math.max(3, Math.floor((slice.length / 3) * share) * 3);
    const [out] =
      want >= slice.length
        ? [slice]
        : extra
          ? MeshoptSimplifier.simplifyWithAttributes(
              slice,
              pos,
              3,
              extra.values,
              extra.stride,
              extra.weights,
              null,
              want,
              1,
            )
          : MeshoptSimplifier.simplify(slice, pos, 3, want, 1);
    parts.push(out);
    groups.push({
      start: at,
      count: out.length,
      materialIndex: x.materialIndex,
    });
    at += out.length;
  }
  const merged = new Uint32Array(at);
  let o = 0;
  for (const p of parts) merged.set(p, (o += p.length) - p.length);
  return rebuild(g, merged, groups);
}

/* Subdividing. */
const isInt = (array) =>
  !(array instanceof Float32Array || array instanceof Float64Array);
const maxOf = (array) =>
  array instanceof Uint8Array || array instanceof Uint8ClampedArray
    ? 255
    : array instanceof Uint16Array
      ? 65535
      : array instanceof Int8Array
        ? 127
        : array instanceof Int16Array
          ? 32767
          : array instanceof Uint32Array
            ? 4294967295
            : 1;

/** Geometry `g` with each triangle split in four; `smooth` rounds it as
    Loop subdivision does. */
export function subdivideGeometry(g, { smooth = true } = {}) {
  const index = indexOf(g);
  const T = index.length / 3;
  if (T * 4 > MAX_TRIANGLES)
    throw new Error(
      `That would be ${(T * 4).toLocaleString('en-US')} triangles, more than ${MAX_TRIANGLES.toLocaleString('en-US')}. Simplify it first, or subdivide one part.`,
    );
  const V = g.attributes.position.count;
  // A new point in the middle of each edge (of points as stored, so a UV
  // seam's two sides each get theirs).
  const mids = new Map();
  const ends = [];
  const mid = (a, b) => {
    const key = a < b ? a * V + b : b * V + a;
    let m = mids.get(key);
    if (m === undefined) {
      m = V + ends.length / 2;
      ends.push(a, b);
      mids.set(key, m);
    }
    return m;
  };
  const out = new Uint32Array(index.length * 4);
  const groups = [];
  let w = 0;
  for (const x of groupsOf(g, index.length)) {
    const start = w;
    for (let i = x.start; i < x.start + x.count; i += 3) {
      const a = index[i];
      const b = index[i + 1];
      const c = index[i + 2];
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      out.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], w);
      w += 12;
    }
    groups.push({ start, count: w - start, materialIndex: x.materialIndex });
  }
  const E = ends.length / 2;
  const N = V + E;
  // Every attribute: its points kept, each new one halfway between its edge's.
  const halfway = (a) => {
    const src = packed(a);
    const k = a.itemSize;
    const dst = new src.constructor(N * k);
    dst.set(src);
    const int = isInt(src);
    for (let e = 0; e < E; e++) {
      const p = ends[e * 2];
      const q = ends[e * 2 + 1];
      for (let c = 0; c < k; c++) {
        const v = (src[p * k + c] + src[q * k + c]) / 2;
        dst[(V + e) * k + c] = int ? Math.round(v) : v;
      }
    }
    return attr(dst, a);
  };
  const res = new BufferGeometry();
  const at = g.attributes;
  for (const [name, a] of Object.entries(at)) {
    if (name === 'skinIndex' || name === 'skinWeight') continue;
    res.setAttribute(name, halfway(a));
  }
  for (const [name, list] of Object.entries(g.morphAttributes))
    res.morphAttributes[name] = list.map(halfway);
  res.morphTargetsRelative = g.morphTargetsRelative;
  if (at.skinIndex && at.skinWeight) {
    const [si, sw] = blendSkin(at.skinIndex, at.skinWeight, ends, V);
    res.setAttribute('skinIndex', si);
    res.setAttribute('skinWeight', sw);
  }
  // Normals: halfway, then unit length.
  if (at.normal) res.setAttribute('normal', unitNormals(res.attributes.normal));
  if (smooth) loop(g, res, index, out, ends, V);
  const idx = N > 65535 ? out : Uint16Array.from(out);
  res.setIndex(new BufferAttribute(idx, 1));
  if (g.groups.length)
    for (const x of groups) res.addGroup(x.start, x.count, x.materialIndex);
  res.name = g.name;
  res.userData = { ...g.userData };
  res.computeBoundingBox();
  res.computeBoundingSphere();
  return res;
}

/** Normals as floats of unit length (halfway ones are shorter). */
function unitNormals(a) {
  const out = new Float32Array(a.count * 3);
  const v = new Vector3();
  for (let i = 0; i < a.count; i++) {
    v.set(a.getX(i), a.getY(i), a.getZ(i));
    if (v.lengthSq() > 0) v.normalize();
    out[i * 3] = v.x;
    out[i * 3 + 1] = v.y;
    out[i * 3 + 2] = v.z;
  }
  return new BufferAttribute(out, 3);
}

/** Skin weights for the new points: both ends' bones, halved and summed,
    the four that weigh most kept and summing to one. */
function blendSkin(si, sw, ends, V) {
  const I = packed(si);
  const W = packed(sw);
  const k = si.itemSize;
  const E = ends.length / 2;
  const scale = sw.normalized ? maxOf(W) : 1;
  const outI = new I.constructor((V + E) * k);
  const outW = new W.constructor((V + E) * k);
  outI.set(I);
  outW.set(W);
  const sum = new Map();
  for (let e = 0; e < E; e++) {
    sum.clear();
    for (const p of [ends[e * 2], ends[e * 2 + 1]])
      for (let c = 0; c < k; c++) {
        const wt = W[p * k + c] / scale;
        if (wt > 0)
          sum.set(I[p * k + c], (sum.get(I[p * k + c]) || 0) + wt / 2);
      }
    const top = [...sum].sort((x, y) => y[1] - x[1]).slice(0, k);
    const total = top.reduce((s, x) => s + x[1], 0) || 1;
    top.forEach(([bone, wt], c) => {
      outI[(V + e) * k + c] = bone;
      const v = (wt / total) * scale;
      outW[(V + e) * k + c] = isInt(outW) ? Math.round(v) : v;
    });
  }
  return [attr(outI, si), attr(outW, sw)];
}

/** Loop subdivision's new places, written into `res`'s positions (as
    floats) and its normals smoothed across seams: points welded by
    position, so both sides of a UV seam move as one. */
function loop(g, res, index, out, ends, V) {
  const P = floats(g.attributes.position);
  // Welded points.
  const weld = new Int32Array(V);
  const key = new Map();
  let W = 0;
  for (let v = 0; v < V; v++) {
    const k = `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`;
    let id = key.get(k);
    if (id === undefined) key.set(k, (id = W++));
    weld[v] = id;
  }
  const WP = new Float64Array(W * 3);
  for (let v = 0; v < V; v++)
    for (let c = 0; c < 3; c++) WP[weld[v] * 3 + c] = P[v * 3 + c];
  // Welded edges: their two ends, the points facing them, how many faces.
  const edges = new Map();
  const ekey = (a, b) => (a < b ? a * W + b : b * W + a);
  const nbr = Array.from({ length: W }, () => new Set());
  for (let i = 0; i < index.length; i += 3) {
    const t = [weld[index[i]], weld[index[i + 1]], weld[index[i + 2]]];
    if (t[0] === t[1] || t[1] === t[2] || t[2] === t[0]) continue;
    for (let j = 0; j < 3; j++) {
      const a = t[j];
      const b = t[(j + 1) % 3];
      const o = t[(j + 2) % 3];
      const k = ekey(a, b);
      const e = edges.get(k) || {
        a: Math.min(a, b),
        b: Math.max(a, b),
        opp: [],
      };
      e.opp.push(o);
      edges.set(k, e);
      nbr[a].add(b);
      nbr[b].add(a);
    }
  }
  // Points on an open or shared-by-three edge follow the edge's line.
  const rim = Array.from({ length: W }, () => []);
  for (const e of edges.values())
    if (e.opp.length !== 2) {
      rim[e.a].push(e.b);
      rim[e.b].push(e.a);
    }
  const moved = new Float64Array(W * 3);
  for (let p = 0; p < W; p++) {
    const r = rim[p];
    if (r.length === 2) {
      for (let c = 0; c < 3; c++)
        moved[p * 3 + c] =
          0.75 * WP[p * 3 + c] + 0.125 * (WP[r[0] * 3 + c] + WP[r[1] * 3 + c]);
    } else if (r.length || !nbr[p].size) {
      for (let c = 0; c < 3; c++) moved[p * 3 + c] = WP[p * 3 + c];
    } else {
      const n = nbr[p].size;
      const beta = n === 3 ? 3 / 16 : 3 / (8 * n);
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (const q of nbr[p]) s += WP[q * 3 + c];
        moved[p * 3 + c] = (1 - n * beta) * WP[p * 3 + c] + beta * s;
      }
    }
  }
  const E = ends.length / 2;
  const N = V + E;
  const pos = new Float32Array(N * 3);
  for (let v = 0; v < V; v++)
    for (let c = 0; c < 3; c++) pos[v * 3 + c] = moved[weld[v] * 3 + c];
  // The new point on each edge: three eighths of each end, an eighth of each facing point.
  const welded = new Int32Array(N);
  welded.set(weld);
  const midId = new Map();
  for (let e = 0; e < E; e++) {
    const a = weld[ends[e * 2]];
    const b = weld[ends[e * 2 + 1]];
    const edge = a === b ? null : edges.get(ekey(a, b));
    for (let c = 0; c < 3; c++) {
      pos[(V + e) * 3 + c] =
        edge && edge.opp.length === 2
          ? 0.375 * (WP[a * 3 + c] + WP[b * 3 + c]) +
            0.125 * (WP[edge.opp[0] * 3 + c] + WP[edge.opp[1] * 3 + c])
          : 0.5 * (WP[a * 3 + c] + WP[b * 3 + c]);
    }
    const k = a === b ? `p${a}` : `e${ekey(a, b)}`;
    if (!midId.has(k)) midId.set(k, a === b ? a : W + midId.size);
    welded[V + e] = midId.get(k);
  }
  res.setAttribute('position', new BufferAttribute(pos, 3));
  if (!res.attributes.normal) return;
  // Normals from the faces around each welded point, the same on both sides of a seam.
  const acc = new Float64Array((W + midId.size + 1) * 3);
  const p0 = new Vector3();
  const p1 = new Vector3();
  const p2 = new Vector3();
  const n = new Vector3();
  for (let i = 0; i < out.length; i += 3) {
    p0.fromArray(pos, out[i] * 3);
    p1.fromArray(pos, out[i + 1] * 3);
    p2.fromArray(pos, out[i + 2] * 3);
    n.subVectors(p2, p1).cross(p0.clone().sub(p1));
    for (let j = 0; j < 3; j++)
      for (let c = 0; c < 3; c++)
        acc[welded[out[i + j]] * 3 + c] += n.getComponent(c);
  }
  const nor = new Float32Array(N * 3);
  for (let v = 0; v < N; v++) {
    n.set(acc[welded[v] * 3], acc[welded[v] * 3 + 1], acc[welded[v] * 3 + 2]);
    if (n.lengthSq() > 0) n.normalize();
    else n.fromArray(res.attributes.normal.array, v * 3);
    nor[v * 3] = n.x;
    nor[v * 3 + 1] = n.y;
    nor[v * 3 + 2] = n.z;
  }
  res.setAttribute('normal', new BufferAttribute(nor, 3));
}
