import {
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  Matrix4,
  ShapeUtils,
  Vector2,
  Vector3,
} from 'three';
import { BEVEL_MOST, EDIT_MOST } from './editKinds.js';

/* A mesh's shape edited by hand (ModelEditor.jsx's Edit tool, the agent's
   extrude, inset, bevel and delete_faces): its points, edges and faces
   picked, moved, turned and sized, faces pushed out (extrude) or shrunk into
   a rim (inset), edges rounded off (bevel), faces taken out, points closer
   than a distance made one (merge), faces turned inside out (flip).

   A glTF mesh is triangles, so its faces are worked out: triangles side by
   side in one plane that share their corners (a box's side, a cylinder's
   cap, a quad on a sphere) are one face, and a face's edges are its rim.
   Once edited, the mesh keeps which triangles make each face in its
   geometry's extras (`filFaces`), so an inset's rim stays apart from the
   face inside it, and a face bent out of its plane stays one face.

   Every edit is worked out again from the mesh as it was and the plain
   numbers in its op (which faces, how far), so the same op gives the same
   shape on another screen. Points keep what they had (UVs, colours, skin
   weights, blend shapes); a new point copies the one it came from, so it
   moves with the same bones and the same blend shapes; new side faces take
   their edge's UVs, stretched. Normals are worked out again only where the
   shape changed, flat faces staying flat and smooth ones smooth. */

export { BEVEL_MOST, EDIT_MOST };
export const EDIT_MODES = { vert: 'Vertex', edge: 'Edge', face: 'Face' };

const fail = (message) => Object.assign(new Error(message), { op: true });
// Two triangles lie in one plane when their normals are this close (about half a degree).
const FLAT = 0.99996;
// Points' normals are one when they're this close (about two degrees); new
// side faces' and rounded bevels' (tag 1) when within about 35 degrees, so a
// round thing's new sides read round and a box's new corners stay sharp.
const SAME_NORMAL = 0.9995;
const SMOOTH_NEW = 0.82;

/* Lists of ids as ranges ("0-3,7,9-12"), short in an op. */
/** Ids `list` as ranges. */
export function toRanges(list) {
  const s = [...new Set(list)]
    .filter((n) => Number.isInteger(n) && n >= 0)
    .sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${s[i]}-${s[j]}` : `${s[i]}`);
    i = j + 1;
  }
  return out.join(',');
}
/** Ranges `v` (or a list of ids) as ids under `most`. */
export function fromRanges(v, most = Infinity) {
  const out = [];
  if (Array.isArray(v)) {
    for (const n of v)
      if (Number.isInteger(n) && n >= 0 && n < most) out.push(n);
  } else if (typeof v === 'string') {
    for (const bit of v.split(',')) {
      const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(bit);
      if (!m) continue;
      const a = Number(m[1]);
      const b = Math.min(m[2] ? Number(m[2]) : a, most - 1);
      for (let n = a; n <= b && out.length < 4e6; n++) out.push(n);
    }
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

/* What a geometry keeps of its faces once edited: how many triangles make
   each, in order, with the triangles' count and a hash of their corners so
   it's only read on the geometry it was written for. */
function hashOf(tri) {
  let h = 0x811c9dc5;
  for (let i = 0; i < tri.length; i++) h = Math.imul(h ^ tri[i], 16777619);
  return h >>> 0;
}
function keptFaces(sizes, tri) {
  const runs = [];
  for (let i = 0; i < sizes.length; ) {
    let j = i;
    while (j + 1 < sizes.length && sizes[j + 1] === sizes[i]) j++;
    runs.push(j > i ? `${sizes[i]}x${j - i + 1}` : `${sizes[i]}`);
    i = j + 1;
  }
  return { n: tri.length / 3, h: hashOf(tri), f: runs.join(',') };
}
function readFaces(g, nt, tri) {
  const k = g.userData?.filFaces;
  if (!k || k.n !== nt || typeof k.f !== 'string' || hashOf(tri) !== k.h)
    return null;
  const sizes = [];
  for (const bit of k.f.split(',')) {
    const [s, times = '1'] = bit.split('x');
    const n = Number(s);
    const t = Number(times);
    if (!Number.isInteger(n) || n < 1 || !Number.isInteger(t) || t < 1)
      return null;
    for (let i = 0; i < t; i++) sizes.push(n);
  }
  return sizes.reduce((a, b) => a + b, 0) === nt ? sizes : null;
}

const comp = (a, i, k) =>
  k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i);

/* The shape of a geometry as points, edges and faces. */
const tops = new WeakMap();
/** Geometry `g`'s points (each place a vertex is, once), faces and edges:
    { P, np, pointOf (vertex → point), tri (corners), nt, triMat, polys
    [{ tris, recs, pts }], polyOf, edges (point pairs), edgePolys,
    polyEdges }. Worked out once a geometry. */
export function topologyOf(g) {
  const ver = g.attributes.position?.version ?? 0;
  let t = tops.get(g);
  if (!t || t.ver !== ver) tops.set(g, (t = topology(g)));
  t.ver = ver;
  return t;
}
function topology(g) {
  const pos = g.attributes.position;
  const nv = pos.count;
  const idx = g.index;
  const nt = Math.floor((idx ? idx.count : nv) / 3);
  const tri = new Uint32Array(nt * 3);
  for (let i = 0; i < nt * 3; i++) tri[i] = idx ? idx.getX(i) : i;
  // Points: vertices within a millionth of the mesh's size of each other
  // (a seam's two sides, a cylinder's first and last column) are one.
  const pointOf = new Int32Array(nv);
  const P = [];
  const exact = new Map();
  const cells = new Map();
  if (!g.boundingBox) g.computeBoundingBox();
  const tol = Math.max(
    g.boundingBox.min.distanceTo(g.boundingBox.max) * 1e-6,
    1e-12,
  );
  const cell = tol * 2;
  for (let i = 0; i < nv; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = x + ',' + y + ',' + z;
    let p = exact.get(k);
    if (p === undefined) {
      const [cx, cy, cz] = [
        Math.floor(x / cell),
        Math.floor(y / cell),
        Math.floor(z / cell),
      ];
      for (let a = -1; a <= 1 && p === undefined; a++)
        for (let b = -1; b <= 1 && p === undefined; b++)
          for (let c = -1; c <= 1 && p === undefined; c++)
            for (const q of cells.get(`${cx + a},${cy + b},${cz + c}`) || [])
              if (
                Math.abs(P[q * 3] - x) <= tol &&
                Math.abs(P[q * 3 + 1] - y) <= tol &&
                Math.abs(P[q * 3 + 2] - z) <= tol
              ) {
                p = q;
                break;
              }
      if (p === undefined) {
        p = P.length / 3;
        P.push(x, y, z);
        const ck = `${cx},${cy},${cz}`;
        if (!cells.has(ck)) cells.set(ck, []);
        cells.get(ck).push(p);
      }
      exact.set(k, p);
    }
    pointOf[i] = p;
  }
  const np = P.length / 3;
  const triMat = new Int32Array(nt).fill(g.groups.length ? -1 : 0);
  for (const gr of g.groups) {
    const end = Math.min(
      nt,
      Math.floor((gr.start + Math.min(gr.count, nt * 3)) / 3),
    );
    for (let t = Math.floor(gr.start / 3); t < end; t++)
      triMat[t] = gr.materialIndex ?? 0;
  }
  const pt = (t, k) => pointOf[tri[t * 3 + k]];
  // Faces: kept ones, or triangles side by side in one plane sharing corners.
  let groups;
  const sizes = readFaces(g, nt, tri);
  if (sizes) {
    groups = [];
    let t = 0;
    for (const s of sizes) {
      const list = [];
      for (let i = 0; i < s; i++) list.push(t++);
      groups.push(list);
    }
  } else groups = flatGroups(g, nt, tri, pointOf, np, triMat, P);
  const polys = [];
  for (const list of groups) {
    const loop = list.length > 1 ? loopOf(list, tri, pointOf, np) : null;
    if (list.length === 1 || !loop)
      for (const t of list)
        polys.push({
          tris: [t],
          recs: [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]],
          pts: [pt(t, 0), pt(t, 1), pt(t, 2)],
        });
    else polys.push({ tris: list, ...loop });
  }
  const polyOf = new Int32Array(nt);
  polys.forEach((p, f) => p.tris.forEach((t) => (polyOf[t] = f)));
  // Edges: each face's rim, each pair of points once.
  const edgeAt = new Map();
  const edges = [];
  const edgePolys = [];
  const polyEdges = polys.map((p, f) =>
    p.pts.map((a, i) => {
      const b = p.pts[(i + 1) % p.pts.length];
      const key = Math.min(a, b) * np + Math.max(a, b);
      let e = edgeAt.get(key);
      if (e === undefined) {
        e = edges.length / 2;
        edgeAt.set(key, e);
        edges.push(Math.min(a, b), Math.max(a, b));
        edgePolys.push([]);
      }
      edgePolys[e].push(f);
      return e;
    }),
  );
  return {
    g,
    P: Float64Array.from(P),
    np,
    nv,
    pointOf,
    tri,
    nt,
    triMat,
    polys,
    polyOf,
    edges: Int32Array.from(edges),
    edgeAt,
    edgePolys,
    polyEdges,
  };
}

/** Triangles grouped into faces: side by side, in one plane, sharing their
    corners (the same vertices, or ones alike in everything). */
function flatGroups(g, nt, tri, pointOf, np, triMat, P) {
  const N = new Float64Array(nt * 3);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let t = 0; t < nt; t++) {
    const [i, j, k] = [0, 1, 2].map((m) => pointOf[tri[t * 3 + m]] * 3);
    a.set(P[i], P[i + 1], P[i + 2]);
    b.set(P[j], P[j + 1], P[j + 2]).sub(a);
    c.set(P[k], P[k + 1], P[k + 2]).sub(a);
    b.cross(c);
    const l = b.length();
    if (l > 1e-20) b.divideScalar(l);
    else b.set(0, 0, 0);
    N[t * 3] = b.x;
    N[t * 3 + 1] = b.y;
    N[t * 3 + 2] = b.z;
  }
  const names = Object.keys(g.attributes).filter((n) => n !== 'position');
  const alike = (u, v) => {
    if (u === v) return true;
    for (const n of names) {
      const at = g.attributes[n];
      for (let k = 0; k < at.itemSize; k++)
        if (comp(at, u, k) !== comp(at, v, k)) return false;
    }
    return true;
  };
  const edge = new Map();
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const key =
        pointOf[tri[t * 3 + k]] * np + pointOf[tri[t * 3 + ((k + 1) % 3)]];
      edge.set(key, edge.has(key) ? -1 : t * 3 + k);
    }
  const up = new Int32Array(nt);
  for (let t = 0; t < nt; t++) up[t] = t;
  const find = (x) => {
    while (up[x] !== x) x = up[x] = up[up[x]];
    return x;
  };
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const pa = pointOf[tri[t * 3 + k]];
      const pb = pointOf[tri[t * 3 + ((k + 1) % 3)]];
      const u = edge.get(pb * np + pa);
      if (u === undefined || u < 0 || edge.get(pa * np + pb) < 0) continue;
      const o = Math.floor(u / 3);
      if (o <= t || triMat[o] !== triMat[t]) continue;
      const ko = u % 3;
      const dot =
        N[t * 3] * N[o * 3] +
        N[t * 3 + 1] * N[o * 3 + 1] +
        N[t * 3 + 2] * N[o * 3 + 2];
      if (dot < FLAT) continue;
      if (
        !alike(tri[t * 3 + k], tri[o * 3 + ((ko + 1) % 3)]) ||
        !alike(tri[t * 3 + ((k + 1) % 3)], tri[o * 3 + ko])
      )
        continue;
      up[find(o)] = find(t);
    }
  const byRoot = new Map();
  const out = [];
  for (let t = 0; t < nt; t++) {
    const r = find(t);
    if (!byRoot.has(r)) byRoot.set(r, out.push([]) - 1);
    out[byRoot.get(r)].push(t);
  }
  return out;
}

/** The rim of triangles `list` as one loop of corners (recs) and points,
    or null when it isn't one simple loop. */
function loopOf(list, tri, pointOf, np) {
  const inside = new Set();
  for (const t of list)
    for (let k = 0; k < 3; k++)
      inside.add(
        pointOf[tri[t * 3 + k]] * np + pointOf[tri[t * 3 + ((k + 1) % 3)]],
      );
  const next = new Map();
  for (const t of list)
    for (let k = 0; k < 3; k++) {
      const a = pointOf[tri[t * 3 + k]];
      const b = pointOf[tri[t * 3 + ((k + 1) % 3)]];
      if (inside.has(b * np + a)) continue;
      if (next.has(a)) return null;
      next.set(a, [b, tri[t * 3 + k]]);
    }
  if (next.size < 3) return null;
  const start = next.keys().next().value;
  const pts = [];
  const recs = [];
  let p = start;
  do {
    const n = next.get(p);
    if (!n || pts.length > next.size) return null;
    pts.push(p);
    recs.push(n[1]);
    p = n[0];
  } while (p !== start);
  return pts.length === next.size ? { pts, recs } : null;
}

/* What's picked, as the Edit tool keeps it: one list of ids, of points,
   edges or faces by the mode. */
/** The points of `ids` (in `mode`) on topology `T`. */
export function pointsOf(T, mode, ids) {
  const out = new Set();
  for (const i of ids) {
    if (mode === 'vert') out.add(i);
    else if (mode === 'edge') out.add(T.edges[i * 2]).add(T.edges[i * 2 + 1]);
    else for (const p of T.polys[i]?.pts || []) out.add(p);
  }
  return [...out];
}
/** What's picked in `from` as the same picked in `to`: a face is picked
    with all its points (or edges), an edge with both its points. */
export function convertPick(T, from, ids, to) {
  if (from === to) return [...ids];
  if (to === 'vert') return pointsOf(T, from, ids);
  const pts = new Set(pointsOf(T, from, ids));
  if (to === 'edge') {
    if (from === 'face')
      return [...new Set([...ids].flatMap((f) => T.polyEdges[f] || []))];
    const out = [];
    for (let e = 0; e < T.edges.length / 2; e++)
      if (pts.has(T.edges[e * 2]) && pts.has(T.edges[e * 2 + 1])) out.push(e);
    return out;
  }
  const edges = from === 'edge' ? new Set(ids) : null;
  const out = [];
  T.polys.forEach((p, f) => {
    if (
      edges
        ? T.polyEdges[f].every((e) => edges.has(e))
        : p.pts.every((x) => pts.has(x))
    )
      out.push(f);
  });
  return out;
}
/** The edges round faces `faces` together (not those between two of them):
    what a bevel of picked faces rounds. */
export function rimEdges(T, faces) {
  const count = new Map();
  for (const f of faces)
    for (const e of T.polyEdges[f] || []) count.set(e, (count.get(e) || 0) + 1);
  return [...count].filter(([, n]) => n === 1).map(([e]) => e);
}
/** Everything joined to what's picked (Select linked), in `mode`. */
export function linkedPick(T, mode, ids) {
  const byPoint = pointPolys(T);
  const seen = new Set();
  const todo = [...pointsOf(T, mode, ids)];
  const faces = new Set();
  while (todo.length) {
    const p = todo.pop();
    if (seen.has(p)) continue;
    seen.add(p);
    for (const f of byPoint[p] || []) {
      if (faces.has(f)) continue;
      faces.add(f);
      for (const q of T.polys[f].pts) if (!seen.has(q)) todo.push(q);
    }
  }
  return convertPick(T, 'face', [...faces], mode);
}
/** Every id in `mode` (Select all). */
export function allPick(T, mode) {
  const n =
    mode === 'vert'
      ? T.np
      : mode === 'edge'
        ? T.edges.length / 2
        : T.polys.length;
  return Array.from({ length: n }, (_, i) => i);
}
function pointPolys(T) {
  if (T.byPoint) return T.byPoint;
  const out = Array.from({ length: T.np }, () => []);
  T.polys.forEach((p, f) => {
    for (const t of p.tris)
      for (let k = 0; k < 3; k++) {
        const list = out[T.pointOf[T.tri[t * 3 + k]]];
        if (list.at(-1) !== f) list.push(f);
      }
  });
  return (T.byPoint = out);
}

const v3 = (P, p, out = new Vector3()) =>
  out.set(P[p * 3], P[p * 3 + 1], P[p * 3 + 2]);
/** The normal of a loop of points (Newell's), not of unit length. */
function loopNormal(P, pts, out = new Vector3()) {
  out.set(0, 0, 0);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i] * 3;
    const b = pts[(i + 1) % pts.length] * 3;
    out.x += (P[a + 1] - P[b + 1]) * (P[a + 2] + P[b + 2]);
    out.y += (P[a + 2] - P[b + 2]) * (P[a] + P[b]);
    out.z += (P[a] - P[b]) * (P[a + 1] + P[b + 1]);
  }
  return out;
}
/** Face `f`'s middle and which way it faces, in its mesh's space. */
export function faceFrame(T, f) {
  const p = T.polys[f];
  const c = new Vector3();
  for (const x of p.pts) c.add(v3(T.P, x));
  c.divideScalar(p.pts.length);
  return { center: c, normal: loopNormal(T.P, p.pts).normalize() };
}

/** The faces of a mesh drawn by `matrixWorld` that face `facing` (a
    direction in the world) within `within` degrees, and/or whose middles
    are inside box `box` ([[x, y, z], [x, y, z]] in the world). */
export function facesPicked(
  T,
  matrixWorld,
  { facing = null, within = 20, box = null } = {},
) {
  const nm = new Matrix3().getNormalMatrix(matrixWorld);
  const dir = facing ? new Vector3(...facing).normalize() : null;
  const cos =
    Math.cos((Math.min(180, Math.max(0, within)) * Math.PI) / 180) - 1e-9;
  const lo = box ? box[0].map((v, i) => Math.min(v, box[1][i])) : null;
  const hi = box ? box[0].map((v, i) => Math.max(v, box[1][i])) : null;
  const out = [];
  T.polys.forEach((p, f) => {
    const { center, normal } = faceFrame(T, f);
    if (dir && normal.applyMatrix3(nm).normalize().dot(dir) < cos) return;
    if (box) {
      center.applyMatrix4(matrixWorld);
      const c = center.toArray();
      if (c.some((v, i) => v < lo[i] - 1e-6 || v > hi[i] + 1e-6)) return;
    }
    out.push(f);
  });
  return out;
}

/* The mesh while it's being edited: points where they are (P), corners
   (records: a vertex's attributes, at a point) and faces as loops of
   corners with their triangles (null: to be worked out again). */
function editable(T) {
  const g = T.g;
  const attrs = [];
  const read = (name, a, morph = null) => {
    const size = a.itemSize;
    const data = new Array(a.count * size);
    for (let i = 0; i < a.count; i++)
      for (let k = 0; k < size; k++) data[i * size + k] = comp(a, i, k);
    const arr = a.isInterleavedBufferAttribute ? a.data.array : a.array;
    const int =
      !a.normalized &&
      !(arr instanceof Float32Array || arr instanceof Float64Array);
    attrs.push({
      name,
      size,
      data,
      int,
      Type: int ? arr.constructor : Float32Array,
      morph,
      label: a.name || '',
    });
  };
  for (const [name, a] of Object.entries(g.attributes))
    if (name !== 'position' && name !== 'tangent') read(name, a);
  for (const [key, list] of Object.entries(g.morphAttributes || {}))
    list.forEach((a, k) => read(`morph:${key}:${k}`, a, { key, k }));
  const M = {
    P: Array.from(T.P),
    rp: Array.from(T.pointOf),
    attrs,
    normal: attrs.find((a) => a.name === 'normal') || null,
    morphNormals: attrs.filter((a) => a.morph?.key === 'normal'),
    tag: new Array(T.nv).fill(0),
    polys: T.polys.map((p) => ({
      loop: p.recs.slice(),
      tris: p.tris.map((t) => [
        T.tri[t * 3],
        T.tri[t * 3 + 1],
        T.tri[t * 3 + 2],
      ]),
      mat: T.triMat[p.tris[0]],
    })),
  };
  return M;
}
const addPoint = (M, x, y, z) => M.P.push(x, y, z) / 3 - 1;
/** A copy of corner `r` at point `p` (its own unless given), tagged `tag`
    (corners with another tag never share a normal). */
function copyRec(M, r, p = M.rp[r], tag = M.tag[r]) {
  const id = M.rp.length;
  M.rp.push(p);
  M.tag.push(tag);
  for (const a of M.attrs)
    for (let k = 0; k < a.size; k++) a.data.push(a.data[r * a.size + k]);
  return id;
}
const setNormal = (M, r, n) => {
  if (!M.normal) return;
  M.normal.data[r * 3] = n.x;
  M.normal.data[r * 3 + 1] = n.y;
  M.normal.data[r * 3 + 2] = n.z;
};
const normalAt = (M, r, out = new Vector3()) =>
  M.normal ? out.fromArray(M.normal.data, r * 3) : out.set(0, 0, 0);
const isSkin = (a) =>
  a.name === 'skinIndex' || a.name === 'skinWeight' || a.int;
/** Corner `r`'s attributes as they'd be at place `at` on face `poly` (its
    UVs and colours read off the face's triangles there), in a copy. */
function copyAt(M, poly, r, at, p, tag) {
  const id = copyRec(M, r, p, tag);
  if (!poly?.tris) return id;
  const A = new Vector3();
  const B = new Vector3();
  const C = new Vector3();
  let best = null;
  for (const t of poly.tris) {
    v3(M.P, M.rp[t[0]], A);
    v3(M.P, M.rp[t[1]], B);
    v3(M.P, M.rp[t[2]], C);
    const w = bary(at, A, B, C);
    if (!w) continue;
    const low = Math.min(...w);
    if (!best || low > best.low) best = { t, w, low };
  }
  if (!best || best.low < -0.25) return id;
  for (const a of M.attrs) {
    if (isSkin(a) || a === M.normal || a.morph?.key === 'normal') continue;
    for (let k = 0; k < a.size; k++)
      a.data[id * a.size + k] = best.t.reduce(
        (s, c, j) => s + best.w[j] * a.data[c * a.size + k],
        0,
      );
  }
  return id;
}
function bary(p, a, b, c) {
  const v0 = b.clone().sub(a);
  const v1 = c.clone().sub(a);
  const v2 = p.clone().sub(a);
  const d00 = v0.dot(v0);
  const d01 = v0.dot(v1);
  const d11 = v1.dot(v1);
  const d20 = v2.dot(v0);
  const d21 = v2.dot(v1);
  const den = d00 * d11 - d01 * d01;
  if (Math.abs(den) < 1e-30) return null;
  const v = (d11 * d20 - d01 * d21) / den;
  const w = (d00 * d21 - d01 * d20) / den;
  return [1 - v - w, v, w];
}

/** Triangles for a face's loop: in its own plane, ear by ear. */
function triangulate(M, loop) {
  if (loop.length === 3) return [loop.slice()];
  const pts = loop.map((r) => M.rp[r]);
  const n = loopNormal(M.P, pts);
  if (n.lengthSq() < 1e-30)
    return loop.slice(1, -1).map((r, i) => [loop[0], r, loop[i + 2]]);
  n.normalize();
  const u = Math.abs(n.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  u.sub(n.clone().multiplyScalar(u.dot(n))).normalize();
  const v = n.clone().cross(u);
  const p = new Vector3();
  const flat = pts.map((x) => (v3(M.P, x, p), new Vector2(p.dot(u), p.dot(v))));
  let faces;
  try {
    faces = ShapeUtils.triangulateShape(flat.slice(), []);
  } catch {
    faces = [];
  }
  if (!faces.length)
    return loop.slice(1, -1).map((r, i) => [loop[0], r, loop[i + 2]]);
  return faces.map(([i, j, k]) => {
    const area =
      (flat[j].x - flat[i].x) * (flat[k].y - flat[i].y) -
      (flat[k].x - flat[i].x) * (flat[j].y - flat[i].y);
    return area < 0 ? [loop[i], loop[k], loop[j]] : [loop[i], loop[j], loop[k]];
  });
}

/** Normals worked out again at points `pts` (and every corner in `recs`):
    a corner shares its normal with the corners at its point that had the
    same one (and the same tag), from the faces around them, so a flat face
    stays flat and a smooth one smooth. */
function relight(M, pts, recs = []) {
  if (!M.normal) return;
  const at = new Set(pts);
  const mine = new Set(recs);
  for (let r = 0; r < M.rp.length; r++) if (at.has(M.rp[r])) mine.add(r);
  if (!mine.size) return;
  const sum = new Map();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (const poly of M.polys) {
    if (!poly) continue;
    for (const t of poly.tris) {
      if (!mine.has(t[0]) && !mine.has(t[1]) && !mine.has(t[2])) continue;
      v3(M.P, M.rp[t[0]], a);
      b.subVectors(v3(M.P, M.rp[t[1]], b), a);
      c.subVectors(v3(M.P, M.rp[t[2]], c), a);
      b.cross(c);
      for (const r of t)
        if (mine.has(r)) {
          const s = sum.get(r) || sum.set(r, new Vector3()).get(r);
          s.add(b);
        }
    }
  }
  const byPoint = new Map();
  for (const r of mine) {
    const p = M.rp[r];
    if (!byPoint.has(p)) byPoint.set(p, []);
    byPoint.get(p).push(r);
  }
  const ref = new Vector3();
  for (const list of byPoint.values()) {
    const groups = [];
    for (const r of list) {
      normalAt(M, r, ref);
      const g = groups.find(
        (x) =>
          x.tag === M.tag[r] &&
          x.ref.dot(ref) > (x.tag === 1 ? SMOOTH_NEW : SAME_NORMAL),
      );
      if (g) g.recs.push(r);
      else groups.push({ tag: M.tag[r], ref: ref.clone(), recs: [r] });
    }
    for (const g of groups) {
      const n = new Vector3();
      for (const r of g.recs) if (sum.has(r)) n.add(sum.get(r));
      if (n.lengthSq() < 1e-30) continue;
      n.normalize();
      for (const r of g.recs) setNormal(M, r, n);
    }
  }
}

/** The points of faces touching points `pts`, with them. */
function around(M, pts) {
  const set = new Set(pts);
  const out = new Set(pts);
  for (const poly of M.polys) {
    if (!poly) continue;
    if (
      poly.loop.some((r) => set.has(M.rp[r])) ||
      poly.tris.some((t) => t.some((r) => set.has(M.rp[r])))
    ) {
      for (const r of poly.loop) out.add(M.rp[r]);
      for (const t of poly.tris) for (const r of t) out.add(M.rp[r]);
    }
  }
  return [...out];
}

/** The edited mesh as a geometry like `g0`: its faces by material, each
    face's triangles together, kept in its extras. Returns { geometry,
    recOut (corner → vertex), firstTri (face → its first triangle) }. */
function geometryOf(M, g0) {
  const order = [];
  M.polys.forEach((p, f) => p && p.tris.length && order.push(f));
  const matKey = (f) => (M.polys[f].mat < 0 ? Infinity : M.polys[f].mat);
  order.sort((a, b) => matKey(a) - matKey(b) || a - b);
  const nRec = M.rp.length;
  const recOut = new Int32Array(nRec).fill(-1);
  for (const f of order)
    for (const t of M.polys[f].tris) for (const r of t) recOut[r] = 0;
  let n = 0;
  for (let r = 0; r < nRec; r++) if (recOut[r] === 0) recOut[r] = n++;
  const g = new BufferGeometry();
  g.name = g0.name;
  const pos = new Float32Array(n * 3);
  for (let r = 0; r < nRec; r++) {
    const o = recOut[r];
    if (o < 0) continue;
    const p = M.rp[r] * 3;
    pos[o * 3] = M.P[p];
    pos[o * 3 + 1] = M.P[p + 1];
    pos[o * 3 + 2] = M.P[p + 2];
  }
  g.setAttribute('position', new BufferAttribute(pos, 3));
  const morphs = {};
  for (const a of M.attrs) {
    const out = new a.Type(n * a.size);
    for (let r = 0; r < nRec; r++) {
      const o = recOut[r];
      if (o >= 0)
        for (let k = 0; k < a.size; k++)
          out[o * a.size + k] = a.data[r * a.size + k];
    }
    const attr = new BufferAttribute(out, a.size);
    if (a.morph) {
      attr.name = a.label;
      (morphs[a.morph.key] ||= [])[a.morph.k] = attr;
    } else g.setAttribute(a.name, attr);
  }
  for (const [key, list] of Object.entries(morphs))
    g.morphAttributes[key] = list;
  g.morphTargetsRelative = g0.morphTargetsRelative;
  const count = order.reduce((s, f) => s + M.polys[f].tris.length, 0);
  const index = new (n > 65535 ? Uint32Array : Uint16Array)(count * 3);
  const sizes = [];
  const firstTri = new Map();
  let i = 0;
  let mat = null;
  let from = 0;
  for (const f of order) {
    const p = M.polys[f];
    if (g0.groups.length && p.mat !== mat) {
      if (mat !== null && mat >= 0) g.addGroup(from, i - from, mat);
      mat = p.mat;
      from = i;
    }
    firstTri.set(f, i / 3);
    sizes.push(p.tris.length);
    for (const t of p.tris) for (const r of t) index[i++] = recOut[r];
  }
  if (g0.groups.length && mat !== null && mat >= 0)
    g.addGroup(from, i - from, mat);
  g.setIndex(new BufferAttribute(index, 1));
  g.userData = { ...g0.userData, filFaces: keptFaces(sizes, index) };
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return { geometry: g, recOut, firstTri };
}

/* The edits, each on the mesh as it was (M), with what's picked after: faces
   (by M's faces) or points. */

/** Points `pts` moved by matrix `m` (16 numbers, in the mesh's space). */
function move(M, pts, m) {
  const e = m;
  const p = new Vector3();
  for (const x of pts) {
    v3(M.P, x, p);
    const w = e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15] || 1;
    M.P[x * 3] = (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) / w;
    M.P[x * 3 + 1] = (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) / w;
    M.P[x * 3 + 2] = (e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]) / w;
  }
  relight(M, around(M, pts));
  return { points: pts };
}

/** Each face's rim edges that aren't shared with another face of `region`:
    [{ f, i (corner), ra, rb, pa, pb }], a to b as the face goes round. */
function rimOf(M, region) {
  const count = new Map();
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (const f of region) {
    const L = M.polys[f].loop;
    for (let i = 0; i < L.length; i++) {
      const k = key(M.rp[L[i]], M.rp[L[(i + 1) % L.length]]);
      count.set(k, (count.get(k) || 0) + 1);
    }
  }
  const out = [];
  for (const f of region) {
    const L = M.polys[f].loop;
    for (let i = 0; i < L.length; i++) {
      const ra = L[i];
      const rb = L[(i + 1) % L.length];
      if (count.get(key(M.rp[ra], M.rp[rb])) === 1)
        out.push({ f, i, ra, rb, pa: M.rp[ra], pb: M.rp[rb] });
    }
  }
  return out;
}
/** The face across edge a → b from it (going b → a), and its corners there. */
function across(M, skip, pa, pb) {
  for (let f = 0; f < M.polys.length; f++) {
    const poly = M.polys[f];
    if (!poly || skip.has(f)) continue;
    const L = poly.loop;
    for (let i = 0; i < L.length; i++)
      if (M.rp[L[i]] === pb && M.rp[L[(i + 1) % L.length]] === pa)
        return { f, rb: L[i], ra: L[(i + 1) % L.length] };
  }
  return null;
}
const regionOf = (M, faces) => {
  const region = new Set(faces.filter((f) => M.polys[f]));
  if (!region.size) throw fail('Pick the faces first.');
  return region;
};
/** The way faces `region` face, together (by their areas), not of unit length. */
function facingOf(M, region) {
  const n = new Vector3();
  for (const f of region)
    n.add(
      loopNormal(
        M.P,
        M.polys[f].loop.map((r) => M.rp[r]),
      ),
    );
  return n;
}

/** Faces `faces` pushed out `d` along the way they face together, joined to
    where they were by new side faces. */
function extrude(M, faces, d, dir) {
  const region = regionOf(M, faces);
  const rim = rimOf(M, region);
  if (!rim.length)
    throw fail('These faces close all round: pick some of them, not all.');
  const n = dir.clone().normalize();
  const used = new Set();
  for (const f of region) {
    for (const r of M.polys[f].loop) used.add(M.rp[r]);
    for (const t of M.polys[f].tris) for (const r of t) used.add(M.rp[r]);
  }
  const outside = new Set();
  M.polys.forEach((p, f) => {
    if (!p || region.has(f)) return;
    for (const r of p.loop) outside.add(M.rp[r]);
    for (const t of p.tris) for (const r of t) outside.add(M.rp[r]);
  });
  const onRim = new Set(rim.flatMap((e) => [e.pa, e.pb]));
  const dup = new Map();
  const p = new Vector3();
  for (const x of used) {
    v3(M.P, x, p).addScaledVector(n, d);
    if (onRim.has(x) || outside.has(x)) dup.set(x, addPoint(M, p.x, p.y, p.z));
    else ((M.P[x * 3] = p.x), (M.P[x * 3 + 1] = p.y), (M.P[x * 3 + 2] = p.z));
  }
  const map = new Map();
  const moved = (r) => {
    if (!dup.has(M.rp[r])) return r;
    if (!map.has(r)) map.set(r, copyRec(M, r, dup.get(M.rp[r])));
    return map.get(r);
  };
  const fresh = [];
  const walls = [];
  const wallN = new Vector3();
  const tmp = new Vector3();
  for (const e of rim) {
    const nb = across(M, region, e.pa, e.pb);
    v3(M.P, e.pb, wallN)
      .sub(v3(M.P, e.pa, tmp))
      .cross(n);
    if (d < 0) wallN.negate();
    wallN.normalize();
    // Smooth on from the face it rises from (a cylinder's side), else flat.
    const from = (r) =>
      nb && Math.abs(normalAt(M, r, tmp).dot(wallN)) > 0.9
        ? normalAt(M, r)
        : wallN.clone();
    const na = nb ? from(nb.ra) : wallN.clone();
    const nbN = nb ? from(nb.rb) : wallN.clone();
    const a0 = copyRec(M, e.ra, e.pa, 1);
    const b0 = copyRec(M, e.rb, e.pb, 1);
    const b1 = copyRec(M, e.rb, dup.get(e.pb), 1);
    const a1 = copyRec(M, e.ra, dup.get(e.pa), 1);
    setNormal(M, a0, na);
    setNormal(M, a1, na);
    setNormal(M, b0, nbN);
    setNormal(M, b1, nbN);
    // (Pushed in, a side goes round the same way: it faces into the pocket.)
    const loop = [a0, b0, b1, a1];
    walls.push({
      loop,
      tris: [
        [loop[0], loop[1], loop[2]],
        [loop[0], loop[2], loop[3]],
      ],
      mat: M.polys[e.f].mat,
    });
    fresh.push(a0, b0, b1, a1);
  }
  for (const f of region) {
    const poly = M.polys[f];
    poly.loop = poly.loop.map(moved);
    poly.tris = poly.tris.map((t) => t.map(moved));
  }
  M.polys.push(...walls);
  relight(M, around(M, [...used, ...dup.values()]), fresh);
  return { faces: [...region], made: walls.length };
}

/** Faces `faces` shrunk by `t` within themselves, a rim of new faces
    around what's left (an inset). */
function inset(M, faces, t) {
  const region = regionOf(M, faces);
  const rim = rimOf(M, region);
  if (!rim.length)
    throw fail('These faces close all round: pick some of them, not all.');
  const out = new Map();
  const into = new Map();
  for (const e of rim) {
    if (out.has(e.pa) || into.has(e.pb))
      throw fail(
        'Inset works on faces that meet along their edges, not only at a corner: inset these one at a time.',
      );
    out.set(e.pa, e);
    into.set(e.pb, e);
  }
  const normals = new Map(
    [...region].map((f) => [
      f,
      loopNormal(
        M.P,
        M.polys[f].loop.map((r) => M.rp[r]),
      ).normalize(),
    ]),
  );
  const a = new Vector3();
  const b = new Vector3();
  const perp = (e) => {
    v3(M.P, e.pb, a).sub(v3(M.P, e.pa, b));
    return normals.get(e.f).clone().cross(a).normalize();
  };
  // How far in it may go: most of the way to each rim face's middle.
  let most = Infinity;
  for (const f of new Set(rim.map((e) => e.f))) {
    const pts = M.polys[f].loop.map((r) => M.rp[r]);
    const c = new Vector3();
    for (const x of pts) c.add(v3(M.P, x, a));
    c.divideScalar(pts.length);
    for (let i = 0; i < pts.length; i++) {
      v3(M.P, pts[i], a);
      v3(M.P, pts[(i + 1) % pts.length], b);
      const line = b.clone().sub(a);
      const l = line.length();
      if (l < 1e-12) continue;
      const off = c.clone().sub(a);
      most = Math.min(
        most,
        off.sub(line.multiplyScalar(off.dot(line) / (l * l))).length() * 0.95,
      );
    }
  }
  const kept = t > most;
  if (kept) t = most;
  const at = new Map();
  for (const [p, eOut] of out) {
    const eIn = into.get(p);
    if (!eIn)
      throw fail(
        'These faces’ rim doesn’t go round: inset them one at a time.',
      );
    const pIn = perp(eIn);
    const pOut = perp(eOut);
    const dir = pIn.clone().add(pOut);
    if (dir.lengthSq() < 1e-12) dir.copy(pIn);
    dir.normalize();
    const k = 1 / Math.max(0.25, dir.dot(pIn));
    const q = v3(M.P, p, a).addScaledVector(dir, t * k);
    at.set(p, addPoint(M, q.x, q.y, q.z));
  }
  const map = new Map();
  const inner = (f, r) => {
    const p = M.rp[r];
    if (!at.has(p)) return r;
    const key = `${f}:${r}`;
    if (!map.has(key)) {
      // (One copy for a corner two faces share, as the place is the same.)
      const same = [...map.entries()].find(([k]) => k.endsWith(`:${r}`));
      map.set(
        key,
        same
          ? same[1]
          : copyAt(M, M.polys[f], r, v3(M.P, at.get(p), a), at.get(p)),
      );
    }
    return map.get(key);
  };
  const before = new Map(
    [...region].map((f) => [
      f,
      {
        loop: M.polys[f].loop.slice(),
        tris: M.polys[f].tris.map((x) => x.slice()),
      },
    ]),
  );
  for (const f of region) {
    const poly = M.polys[f];
    poly.loop = poly.loop.map((r) => inner(f, r));
    poly.tris = poly.tris.map((x) => x.map((r) => inner(f, r)));
  }
  const fresh = [];
  for (const e of rim) {
    const old = before.get(e.f);
    const ia = inner(e.f, old.loop[e.i]);
    const ib = inner(e.f, old.loop[(e.i + 1) % old.loop.length]);
    const a0 = copyRec(M, e.ra, e.pa);
    const b0 = copyRec(M, e.rb, e.pb);
    const b1 = copyRec(M, ib);
    const a1 = copyRec(M, ia);
    M.polys.push({
      loop: [a0, b0, b1, a1],
      tris: [
        [a0, b0, b1],
        [a0, b1, a1],
      ],
      mat: M.polys[e.f].mat,
    });
    fresh.push(a0, b0, b1, a1);
  }
  relight(M, around(M, [...out.keys(), ...at.values()]), fresh);
  return { faces: [...region], made: rim.length, kept: kept ? t : null };
}

/** Faces `faces` taken out. */
function remove(M, faces) {
  const region = regionOf(M, faces);
  for (const f of region) M.polys[f] = null;
  if (!M.polys.some(Boolean))
    throw fail('That would take out every face: delete the part instead.');
  return { faces: [] };
}

/** Faces `faces` (all of them, with none) turned the other way round. */
function flip(M, faces) {
  const region = faces.length
    ? regionOf(M, faces)
    : new Set(M.polys.map((p, f) => (p ? f : -1)).filter((f) => f >= 0));
  const users = new Map();
  M.polys.forEach((p, f) => {
    if (!p) return;
    for (const r of new Set([...p.loop, ...p.tris.flat()]))
      users.set(r, (users.get(r) || 0) + (region.has(f) ? 1 : 1e6));
  });
  const done = new Map();
  const turn = (r) => {
    if (done.has(r)) return done.get(r);
    const own = users.get(r) < 1e6 ? r : copyRec(M, r);
    for (const a of [M.normal, ...M.morphNormals])
      if (a)
        for (let k = 0; k < 3; k++) a.data[own * 3 + k] = -a.data[own * 3 + k];
    done.set(r, own);
    return own;
  };
  for (const f of region) {
    const poly = M.polys[f];
    poly.loop = poly.loop.map(turn).reverse();
    poly.tris = poly.tris.map(([x, y, z]) => [turn(x), turn(z), turn(y)]);
  }
  return { faces: [...region] };
}

/** Points `pts` (all, with none) within `dist` of each other made one. */
function merge(M, pts, dist) {
  const live = new Set();
  for (const p of M.polys) if (p) for (const r of p.loop) live.add(M.rp[r]);
  const list = (pts.length ? pts : [...live]).filter((p) => live.has(p));
  const up = new Map(list.map((p) => [p, p]));
  const find = (x) => {
    while (up.get(x) !== x) x = up.get(x);
    return x;
  };
  const cell = Math.max(dist, 1e-9);
  const grid = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const d2 = dist * dist;
  for (const p of list) {
    const [x, y, z] = [M.P[p * 3], M.P[p * 3 + 1], M.P[p * 3 + 2]];
    const [cx, cy, cz] = [x, y, z].map((v) => Math.floor(v / cell));
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++)
          for (const q of grid.get(key(cx + i, cy + j, cz + k)) || []) {
            const dx = M.P[q * 3] - x;
            const dy = M.P[q * 3 + 1] - y;
            const dz = M.P[q * 3 + 2] - z;
            if (dx * dx + dy * dy + dz * dz <= d2) {
              const [ra, rb] = [find(p), find(q)];
              if (ra !== rb) up.set(Math.max(ra, rb), Math.min(ra, rb));
            }
          }
    const k0 = key(cx, cy, cz);
    if (!grid.has(k0)) grid.set(k0, []);
    grid.get(k0).push(p);
  }
  let gone = 0;
  const kept = new Set();
  for (const p of list) {
    const r = find(p);
    if (r !== p) gone++;
    kept.add(r);
  }
  for (let r = 0; r < M.rp.length; r++)
    if (up.has(M.rp[r])) M.rp[r] = find(M.rp[r]);
  // Corners now alike at one point made one.
  const same = new Map();
  const canon = new Map();
  const sig = (r) =>
    M.rp[r] +
    '|' +
    M.tag[r] +
    '|' +
    M.attrs
      .map((a) => a.data.slice(r * a.size, r * a.size + a.size).join(','))
      .join('|');
  const one = (r) => {
    if (canon.has(r)) return canon.get(r);
    let c = r;
    if (kept.has(M.rp[r])) {
      const s = sig(r);
      if (same.has(s)) c = same.get(s);
      else same.set(s, r);
    }
    canon.set(r, c);
    return c;
  };
  // Faces folded flat to a line or a point (two corners in one place) go,
  // whether points were merged now or were already in one place.
  let flat = 0;
  M.polys.forEach((poly, f) => {
    if (!poly) return;
    const loop = [];
    for (const r of poly.loop.map(one))
      if (!loop.length || M.rp[loop.at(-1)] !== M.rp[r]) loop.push(r);
    while (loop.length > 1 && M.rp[loop[0]] === M.rp[loop.at(-1)]) loop.pop();
    const tris = poly.tris
      .map((t) => t.map(one))
      .filter(
        ([a, b, c]) =>
          M.rp[a] !== M.rp[b] && M.rp[b] !== M.rp[c] && M.rp[a] !== M.rp[c],
      );
    if (loop.length < 3 || !tris.length) {
      M.polys[f] = null;
      flat++;
    } else Object.assign(poly, { loop, tris });
  });
  if (!gone && !flat) return { points: [], merged: 0 };
  relight(M, around(M, [...kept]));
  return { points: [...kept], merged: gone, flat };
}

/** A rounded corner where `k` rounds of `n` segments meet, filled with quads
    as Blender's patch corner is: a grid at each face's corner, the grids
    meeting at a middle point (`n` even) or round a middle face of `k` sides
    (`n` odd). `edge` is the k × n places round it in order, each round from
    one face's corner to the next's; `onRound(p)` puts a place on the round.
    Returns { inner (the new points' places), faces (lists of node numbers:
    under edge.length a point round it, else an inner one) }, each face next
    to one before it, so each can turn the way its neighbours do. A fan of
    thin triangles from one middle point pinched the shading there. */
function cornerPatch(edge, k, n, onRound) {
  const E = edge.length;
  const m = Math.floor(n / 2);
  const inner = [];
  const add = (p) => E + inner.push(p) - 1;
  const place = (id) => (id < E ? edge[id] : inner[id - E]);
  const on = (i) => ((i % E) + E) % E;
  const mid = edge.reduce((s, p) => s.add(p), new Vector3()).divideScalar(E);
  const faces = [];
  // From an inner point out to a point round the edge, in `count` steps.
  const rail = (from, to, count) => {
    const ids = [from];
    for (let t = 1; t < count; t++)
      ids.push(
        add(
          onRound(
            place(from)
              .clone()
              .lerp(place(to), t / count),
          ),
        ),
      );
    ids.push(to);
    return ids;
  };
  // Face corner i's grid, g[s][t]: g[s][0] along rail `down`, g[0][t] along
  // rail `across`, g[m][t] and g[s][m] round the edge either side of it.
  const grid = (i, down, across) => {
    const g = Array.from({ length: m + 1 }, () => new Array(m + 1));
    for (let s = 0; s <= m; s++)
      [g[s][0], g[s][m]] = [down[s], on(i * n + m - s)];
    for (let t = 0; t <= m; t++)
      [g[0][t], g[m][t]] = [across[t], on(i * n - m + t)];
    const P = (id) => place(id);
    for (let s = 1; s < m; s++)
      for (let t = 1; t < m; t++) {
        // (Blended from its four sides, as a Coons patch is.)
        const [u, v] = [s / m, t / m];
        const p = P(g[0][t])
          .clone()
          .multiplyScalar(1 - u)
          .addScaledVector(P(g[m][t]), u)
          .addScaledVector(P(g[s][0]), 1 - v)
          .addScaledVector(P(g[s][m]), v);
        p.addScaledVector(P(g[0][0]), -(1 - u) * (1 - v))
          .addScaledVector(P(g[m][0]), -u * (1 - v))
          .addScaledVector(P(g[0][m]), -(1 - u) * v)
          .addScaledVector(P(g[m][m]), -u * v);
        g[s][t] = add(onRound(p));
      }
    for (let s = 0; s < m; s++)
      for (let t = 0; t < m; t++)
        faces.push([g[s][t], g[s + 1][t], g[s + 1][t + 1], g[s][t + 1]]);
  };
  if (n % 2 === 0) {
    const C = add(onRound(mid.clone()));
    const spokes = Array.from({ length: k }, (_, j) =>
      rail(C, on(j * n + m), m),
    );
    for (let i = 0; i < k; i++) grid(i, spokes[(i + k - 1) % k], spokes[i]);
  } else {
    // A middle face of k sides, a strip from each side out to its round's middle segment.
    const Q = Array.from({ length: k }, (_, j) =>
      add(onRound(mid.clone().lerp(edge[on(j * n)], 1 / (n + 1)))),
    );
    const a = Q.map((q, j) => rail(q, on(j * n + m), m));
    const b = Q.map((_, j) => rail(Q[(j + 1) % k], on(j * n + m + 1), m));
    faces.push(Q.slice());
    for (let j = 0; j < k; j++)
      for (let t = 0; t < m; t++)
        faces.push([a[j][t], b[j][t], b[j][t + 1], a[j][t + 1]]);
    for (let i = 0; i < k; i++) grid(i, b[(i + k - 1) % k], a[i]);
  }
  // The inner points eased toward their neighbours' middle, on the round,
  // so the quads come out even.
  const near = inner.map(() => new Set());
  for (const f of faces)
    f.forEach((x, i) => {
      const y = f[(i + 1) % f.length];
      if (x >= E) near[x - E].add(y);
      if (y >= E) near[y - E].add(x);
    });
  for (let pass = 0; pass < 12; pass++)
    inner.forEach((p, i) => {
      const avg = [...near[i]]
        .reduce((s, x) => s.add(place(x)), new Vector3())
        .divideScalar(near[i].size);
      p.copy(onRound(p.lerp(avg, 0.5)));
    });
  // Each face after one it shares an edge with, starting from the edge's.
  const ekey = (x, y) => (x < y ? `${x},${y}` : `${y},${x}`);
  const known = new Set(edge.map((_, i) => ekey(i, on(i + 1))));
  const left = faces.slice();
  const ordered = [];
  while (left.length) {
    const i = Math.max(
      0,
      left.findIndex((f) =>
        f.some((x, j) => known.has(ekey(x, f[(j + 1) % f.length]))),
      ),
    );
    const [f] = left.splice(i, 1);
    f.forEach((x, j) => known.add(ekey(x, f[(j + 1) % f.length])));
    ordered.push(f);
  }
  return { inner, faces: ordered };
}

/** Edges `pairs` (point pairs, each between two faces) rounded off: each
    becomes a strip `w` wide in `segments` (one: cut flat), its faces drawn
    back from it, and where several meet, a corner filled in. */
function bevel(M, pairs, w, segments) {
  const n = Math.max(1, Math.min(BEVEL_MOST, Math.round(segments) || 1));
  // (Room for every point this makes too: a pair of points as one number.)
  const big = 2 ** 22;
  const dkey = (a, b) => a * big + b;
  const ukey = (a, b) => Math.min(a, b) * big + Math.max(a, b);
  const directed = new Map();
  const corners = new Map();
  M.polys.forEach((p, f) => {
    if (!p) return;
    const L = p.loop;
    L.forEach((r, i) => {
      const a = M.rp[r];
      const b = M.rp[L[(i + 1) % L.length]];
      directed.set(dkey(a, b), directed.has(dkey(a, b)) ? null : [f, i]);
      if (!corners.has(a)) corners.set(a, []);
      corners.get(a).push([f, i]);
    });
  });
  const bev = new Set();
  let skipped = 0;
  for (const [a, b] of pairs) {
    const x = directed.get(dkey(a, b));
    const y = directed.get(dkey(b, a));
    if (x && y && x[0] !== y[0]) bev.add(ukey(a, b));
    else skipped++;
  }
  const isBev = (a, b) => bev.has(ukey(a, b));
  const at = (f, i) => {
    const L = M.polys[f].loop;
    return L[(i + L.length) % L.length];
  };
  /* The faces round point v in order: each { f, i, p (the point before),
     q (after) }, the next one across edge v → q. */
  const fanOf = (v) => {
    const list = corners.get(v) || [];
    if (!list.length) return null;
    const item = ([f, i]) => {
      i %= M.polys[f].loop.length;
      return { f, i, p: M.rp[at(f, i - 1)], q: M.rp[at(f, i + 1)] };
    };
    const items = [item(list[0])];
    let closed = false;
    for (;;) {
      const last = items.at(-1);
      const nx = directed.get(dkey(last.q, v));
      if (!nx) break;
      if (nx[0] === items[0].f) {
        closed = true;
        break;
      }
      if (items.length > list.length) return null;
      items.push(item([nx[0], nx[1] + 1]));
    }
    if (!closed)
      for (;;) {
        const first = items[0];
        const pv = directed.get(dkey(v, first.p));
        if (!pv) break;
        if (items.length > list.length) return null;
        items.unshift(item([pv[0], pv[1]]));
      }
    return items.length === list.length ? { items, closed } : null;
  };
  const ends = new Set();
  for (const k of bev) {
    ends.add(Math.floor(k / big));
    ends.add(k % big);
  }
  const fans = new Map();
  for (const v of ends) {
    const fan = fanOf(v);
    if (fan) fans.set(v, fan);
  }
  for (const k of [...bev]) {
    if (fans.has(Math.floor(k / big)) && fans.has(k % big)) continue;
    bev.delete(k);
    skipped++;
  }
  if (!bev.size)
    throw fail('Pick edges between two faces to bevel (not on a border).');
  const A = new Vector3();
  const B = new Vector3();
  const V = new Vector3();
  // New points as a place plus `w` times a direction, placed once w is known.
  const made = [];
  const point = (v, D) => {
    const o = { v, D, id: -1 };
    made.push(o);
    return o;
  };
  const polyNormal = (f) =>
    loopNormal(
      M.P,
      M.polys[f].loop.map((r) => M.rp[r]),
    ).normalize();
  const reps = new Map();
  const profiles = new Map();
  const patches = [];
  const most = [];
  for (const [v, { items, closed }] of fans) {
    v3(M.P, v, V);
    const k = items.length;
    const slides = new Map();
    const slideOn = (q, D, len) => {
      const e = ukey(v, q);
      if (!slides.has(e)) slides.set(e, { Ds: [], len, q });
      slides.get(e).Ds.push(D);
    };
    const own = items.map((it) => {
      const bin = isBev(v, it.p);
      const bout = isBev(v, it.q);
      if (!bin && !bout) return null;
      const nf = polyNormal(it.f);
      v3(M.P, it.q, A).sub(V);
      v3(M.P, it.p, B).sub(V);
      const la = A.length();
      const lb = B.length();
      const a = A.clone().normalize();
      const b = B.clone().normalize();
      const sin = a.clone().cross(b).dot(nf);
      if (bin && bout) {
        const D =
          sin > 0.05
            ? a.clone().add(b).divideScalar(sin)
            : nf.clone().cross(a).normalize();
        most.push((0.45 * Math.min(la, lb)) / Math.max(D.length(), 1e-9));
        return { kind: 'both', D };
      }
      const s = 1 / Math.max(sin, 0.2);
      if (bin) slideOn(it.q, a.clone().multiplyScalar(s), la);
      else slideOn(it.p, b.clone().multiplyScalar(s), lb);
      return { kind: bin ? 'out' : 'in' };
    });
    const S = new Map();
    for (const [e, s] of slides) {
      const D = s.Ds.reduce((x, y) => x.add(y), new Vector3()).divideScalar(
        s.Ds.length,
      );
      most.push((0.45 * s.len) / Math.max(D.length(), 1e-9));
      S.set(e, point(v, D));
    }
    const boundOf = (i) => {
      const it = items[i];
      const o = own[i];
      if (!o) return null;
      if (o.kind === 'both') return (o.pt ||= point(v, o.D));
      return S.get(ukey(v, o.kind === 'out' ? it.q : it.p));
    };
    const edgesAt = items.map((it) => it.q);
    if (!closed) edgesAt.unshift(items[0].p);
    const survives = edgesAt.some((q) => !isBev(v, q) && !S.has(ukey(v, q)));
    items.forEach((it, i) => {
      const o = own[i];
      let list;
      if (o) list = [boundOf(i)];
      else {
        const sin = S.get(ukey(v, it.p));
        const sout = S.get(ukey(v, it.q));
        list = [
          ...(sin ? [sin] : []),
          ...(survives ? ['v'] : []),
          ...(sout ? [sout] : []),
        ];
      }
      reps.set(`${it.f}:${it.i}`, list);
    });
    // Each bevelled edge's profile here, from the face on its left to the one on its right.
    const cycle = [];
    const arcs = [];
    let prof = null;
    items.forEach((it, i) => {
      const j = (i + 1) % k;
      if (!closed && i === k - 1) {
        if (!isBev(v, it.q)) cycle.push(S.get(ukey(v, it.q)) || 'v');
        return;
      }
      if (!isBev(v, it.q)) {
        cycle.push(S.get(ukey(v, it.q)) || 'v');
        return;
      }
      const first = boundOf(i);
      const last = boundOf(j);
      const e = v3(M.P, it.q, A).sub(V).normalize();
      const mid = first.D.clone().add(last.D).multiplyScalar(0.5);
      const Vc = e.clone().multiplyScalar(mid.dot(e));
      const O = first.D.clone().add(last.D).sub(Vc);
      const pts = [first];
      for (let s = 1; s < n; s++) {
        const t = ((s / n) * Math.PI) / 2;
        const D = O.clone()
          .addScaledVector(first.D.clone().sub(O), Math.cos(t))
          .addScaledVector(last.D.clone().sub(O), Math.sin(t));
        pts.push(point(v, D));
      }
      pts.push(last);
      prof = pts;
      arcs.push(pts);
      // (Read from the left face's side: the face going v → q here is the left one when v < q.)
      const lFirst = it.q > v;
      profiles.set(`${v}:${it.q}`, {
        pts,
        rev: !lFirst,
        O,
        left: lFirst ? it.f : items[j].f,
        right: lFirst ? items[j].f : it.f,
        v,
      });
      cycle.push(...pts);
    });
    const bevAt =
      items.filter((it) => isBev(v, it.q)).length +
      (!closed && isBev(v, items[0].p) ? 1 : 0);
    // Two bevelled edges into a corner of three (a round rim's point): their
    // rounds meet, one round between them, and no corner to fill.
    const meet =
      closed &&
      bevAt === 2 &&
      k === 3 &&
      !survives &&
      arcs.length === 2 &&
      n > 1;
    if (meet) {
      const [a, b] = arcs;
      for (let s = 1; s < n; s++) {
        const x = a[s];
        x.D.add(b[n - s].D).multiplyScalar(0.5);
        b[n - s] = x;
      }
    }
    const loop = [];
    for (const x of cycle) if (loop.at(-1) !== x) loop.push(x);
    while (loop.length > 1 && loop[0] === loop.at(-1)) loop.pop();
    if (closed && loop.length >= 3 && !meet) {
      // One bevelled edge into a corner of three: the end face takes its curve.
      const onlyOne = bevAt === 1 && k === 3 && !survives;
      patches.push({
        v,
        loop: onlyOne ? prof : loop,
        fold: onlyOne,
        items,
        arcs: arcs.length,
        profileOs: [...profiles.values()]
          .filter((p) => p.v === v)
          .map((p) => p.O),
      });
    }
  }
  const wMax = Math.min(...most);
  if (!(wMax > 1e-7))
    throw fail(
      'These edges are too short beside the faces round them to bevel: pick longer ones, or merge points that are close first.',
    );
  let kept = null;
  if (w > wMax) {
    kept = wMax;
    w = wMax;
  }
  for (const o of made) {
    const q = v3(M.P, o.v, A).addScaledVector(o.D, w);
    o.id = addPoint(M, q.x, q.y, q.z);
  }
  const pid = (x, v) => (x === 'v' ? v : x.id);
  // The faces round each end, drawn back.
  const changed = new Map();
  const orig = new Map();
  for (const [key, list] of reps) {
    const [f, i] = key.split(':').map(Number);
    if (!changed.has(f)) {
      changed.set(f, new Map());
      orig.set(f, {
        loop: M.polys[f].loop.slice(),
        tris: M.polys[f].tris.map((t) => t.slice()),
      });
    }
    changed.get(f).set(i, list);
  }
  for (const [f, byCorner] of changed) {
    const was = orig.get(f);
    const loop = [];
    was.loop.forEach((r, i) => {
      const list = byCorner.get(i);
      if (!list) return void loop.push(r);
      for (const x of list)
        loop.push(
          x === 'v' ? r : copyAt(M, was, r, v3(M.P, x.id, A), x.id, M.tag[r]),
        );
    });
    M.polys[f].loop = loop;
    M.polys[f].tris = null;
  }
  // The strips, one a bevelled edge.
  const fresh = [];
  const strips = [];
  const cornerRec = (f, v) => {
    const was = orig.get(f) || M.polys[f];
    return was.loop.find((r) => M.rp[r] === v);
  };
  const radial = (o, O, v) =>
    v3(M.P, o.id, A)
      .sub(v3(M.P, v, B).addScaledVector(O, w))
      .normalize();
  for (const k of bev) {
    const a = Math.floor(k / big);
    const b = k % big;
    const pa = profiles.get(`${a}:${b}`);
    const pb = profiles.get(`${b}:${a}`);
    if (!pa || !pb) continue;
    // (Cut flat, each strip is a face of its own; rounded, they're one smooth round.)
    const tag = n > 1 ? 1 : 2 + strips.length;
    const recs = (pr, v) =>
      (pr.rev ? pr.pts.slice().reverse() : pr.pts).map((o, j) => {
        const src = cornerRec(j * 2 <= n ? pr.left : pr.right, v);
        const r = copyRec(M, src, o.id, tag);
        if (n > 1) setNormal(M, r, radial(o, pr.O, v));
        fresh.push(r);
        return r;
      });
    const ra = recs(pa, a);
    const rb = recs(pb, b);
    for (let j = 0; j < n; j++)
      strips.push({
        loop: [ra[j], ra[j + 1], rb[j + 1], rb[j]],
        tris: null,
        mat: M.polys[pa.left].mat,
      });
  }
  // The corners where bevelled edges meet.
  const fills = [];
  for (const pt of patches) {
    const v = pt.v;
    if (pt.fold) {
      // (The one face round v with no bevelled edge takes the curve.)
      const it = pt.items.find((x) => !isBev(v, x.p) && !isBev(v, x.q));
      const f = it.f;
      const loop = M.polys[f].loop;
      const ids = pt.loop.map((x) => pid(x, v));
      const s = loop.findIndex((r) => M.rp[r] === ids[0]);
      const e = loop.findIndex((r) => M.rp[r] === ids.at(-1));
      if (s < 0 || e < 0) continue;
      const mids = ids
        .slice(1, -1)
        .map((id) =>
          copyAt(M, orig.get(f), cornerRec(f, v), v3(M.P, id, A), id, 0),
        );
      const L = loop.length;
      if ((s + 1) % L === e)
        M.polys[f].loop = [
          ...loop.slice(0, s + 1),
          ...mids,
          ...loop.slice(s + 1),
        ];
      else if ((e + 1) % L === s)
        M.polys[f].loop = [
          ...loop.slice(0, e + 1),
          ...mids.slice().reverse(),
          ...loop.slice(e + 1),
        ];
      continue;
    }
    const src = cornerRec(pt.items[0].f, v);
    const tag = n > 1 ? 1 : 2 + strips.length + fills.length;
    const O = pt.profileOs.length
      ? pt.profileOs
          .reduce((x, y) => x.add(y), new Vector3())
          .divideScalar(pt.profileOs.length)
      : null;
    const recs = pt.loop.map((x) => {
      const id = pid(x, v);
      const r = copyRec(M, src, id, tag);
      if (n > 1 && O && x !== 'v') setNormal(M, r, radial({ id }, O, v));
      fresh.push(r);
      return r;
    });
    if (n > 1 && O && recs.length >= 4 && !pt.loop.includes('v')) {
      // A rounded corner: rings drawn in toward a middle on the same round.
      const centre = v3(M.P, v, new Vector3()).addScaledVector(O, w);
      const radius =
        recs.reduce((s, r) => s + v3(M.P, M.rp[r], B).distanceTo(centre), 0) /
        recs.length;
      const onRound = (p) =>
        p.sub(centre).normalize().multiplyScalar(radius).add(centre);
      // Only rounds meeting here (three or more): a patch of quads.
      if (pt.arcs >= 3 && recs.length === pt.arcs * n) {
        const patch = cornerPatch(
          recs.map((r) => v3(M.P, M.rp[r])),
          pt.arcs,
          n,
          onRound,
        );
        const inner = patch.inner.map((p) => {
          const r = copyRec(M, src, addPoint(M, p.x, p.y, p.z), 1);
          setNormal(M, r, p.clone().sub(centre).normalize());
          fresh.push(r);
          return r;
        });
        for (const f of patch.faces)
          fills.push({
            loop: f.map((x) =>
              x < recs.length ? recs[x] : inner[x - recs.length],
            ),
            tris: null,
            mat: M.polys[pt.items[0].f].mat,
          });
        continue;
      }
      const mid = recs
        .reduce((s, r) => s.add(v3(M.P, M.rp[r], B)), new Vector3())
        .divideScalar(recs.length);
      const c = onRound(mid.clone());
      const cid = addPoint(M, c.x, c.y, c.z);
      const rc = copyRec(M, src, cid, 1);
      setNormal(M, rc, c.clone().sub(centre).normalize());
      fresh.push(rc);
      const rings = Math.max(1, Math.floor(n / 2));
      let ring = recs;
      for (let s = 1; s < rings; s++) {
        const next = recs.map((r) => {
          const p = onRound(v3(M.P, M.rp[r], B).lerp(c, s / rings));
          const id = addPoint(M, p.x, p.y, p.z);
          const q = copyRec(M, src, id, 1);
          setNormal(M, q, p.clone().sub(centre).normalize());
          fresh.push(q);
          return q;
        });
        ring.forEach((r, j) =>
          fills.push({
            loop: [
              r,
              ring[(j + 1) % ring.length],
              next[(j + 1) % ring.length],
              next[j],
            ],
            tris: null,
            mat: M.polys[pt.items[0].f].mat,
          }),
        );
        ring = next;
      }
      ring.forEach((r, j) =>
        fills.push({
          loop: [r, ring[(j + 1) % ring.length], rc],
          tris: null,
          mat: M.polys[pt.items[0].f].mat,
          fan: true,
        }),
      );
    } else
      fills.push({ loop: recs, tris: null, mat: M.polys[pt.items[0].f].mat });
  }
  // Each new face goes round the way its neighbours do.
  const ways = new Set();
  const note = (loop) =>
    loop.forEach((r, i) =>
      ways.add(dkey(M.rp[r], M.rp[loop[(i + 1) % loop.length]])),
    );
  M.polys.forEach((p) => p && note(p.loop));
  const orient = (list) => {
    for (const p of list) {
      const L = p.loop;
      let flipIt = false;
      for (let i = 0; i < L.length; i++)
        if (ways.has(dkey(M.rp[L[i]], M.rp[L[(i + 1) % L.length]]))) {
          flipIt = true;
          break;
        }
      if (flipIt) p.loop = L.slice().reverse();
      note(p.loop);
    }
  };
  orient(strips);
  orient(fills);
  const first = M.polys.length;
  M.polys.push(...strips, ...fills);
  for (const p of M.polys)
    if (p && !p.tris)
      p.tris =
        p.loop.length === 3 || p.fan
          ? [p.loop.slice()]
          : triangulate(M, p.loop);
  for (const p of M.polys) if (p) delete p.fan;
  const touched = new Set(made.map((o) => o.id));
  for (const f of changed.keys())
    for (const r of M.polys[f].loop) touched.add(M.rp[r]);
  relight(M, [...touched], fresh);
  return {
    faces: Array.from(
      { length: strips.length + fills.length },
      (_, i) => first + i,
    ),
    made: strips.length + fills.length,
    kept,
    skipped,
  };
}

/* The edit, as an op asks it, on a geometry. */
/** Geometry `g` edited by `args` ({ do, faces, edges, points (ids on its
    topology), d, t, w, segments, dist, m, dir }): { geometry, pick
    ({ faces } or { points } on the new geometry's topology), fact bits }. */
export function editGeometry(g, args) {
  const T = topologyOf(g);
  const M = editable(T);
  const faces = (args.faces || []).filter((f) => f < T.polys.length);
  let out;
  switch (args.do) {
    case 'move':
      out = move(
        M,
        (args.points || []).filter((p) => p < T.np),
        args.m,
      );
      break;
    case 'extrude': {
      const dir = args.dir
        ? new Vector3(...args.dir)
        : facingOf(M, regionOf(M, faces));
      if (dir.lengthSq() < 1e-20)
        throw fail(
          'These faces face every way at once: extrude fewer of them.',
        );
      out = extrude(M, faces, args.d, dir);
      break;
    }
    case 'inset':
      out = inset(M, faces, Math.max(0, args.t));
      break;
    case 'bevel': {
      const pairs = (args.edges || [])
        .filter((e) => e < T.edges.length / 2)
        .map((e) => [T.edges[e * 2], T.edges[e * 2 + 1]]);
      if (!pairs.length) throw fail('Pick the edges to bevel.');
      out = bevel(M, pairs, Math.max(0, args.w), args.segments);
      break;
    }
    case 'delete':
      out = remove(M, faces);
      break;
    case 'flip':
      out = flip(M, faces);
      break;
    case 'merge':
      out = merge(
        M,
        (args.points || []).filter((p) => p < T.np),
        Math.max(0, args.dist),
      );
      break;
    default:
      throw fail(
        `Edit can move, extrude, inset, bevel, delete, merge or flip, not ${args.do}.`,
      );
  }
  const made = geometryOf(M, g);
  const nt = made.geometry.index.count / 3;
  if (nt > EDIT_MOST)
    throw fail(
      `That would make ${nt.toLocaleString('en-US')} triangles, more than the ${EDIT_MOST.toLocaleString('en-US')} a part can have to edit by hand.`,
    );
  const T2 = topologyOf(made.geometry);
  let pick;
  if (out.points) {
    const byPoint = new Map();
    M.rp.forEach(
      (p, r) =>
        !byPoint.has(p) &&
        made.recOut[r] >= 0 &&
        byPoint.set(p, made.recOut[r]),
    );
    pick = {
      mode: 'vert',
      ids: [
        ...new Set(
          out.points
            .filter((p) => byPoint.has(p))
            .map((p) => T2.pointOf[byPoint.get(p)]),
        ),
      ],
    };
  } else
    pick = {
      mode: 'face',
      ids: [
        ...new Set(
          out.faces
            .filter((f) => made.firstTri.has(f))
            .map((f) => T2.polyOf[made.firstTri.get(f)]),
        ),
      ],
    };
  return {
    geometry: made.geometry,
    pick,
    made: out.made || 0,
    kept: out.kept ?? null,
    merged: out.merged ?? null,
    flat: out.flat || 0,
    skipped: out.skipped || 0,
    triangles: nt,
  };
}

/* The edit as a scene op: { t: 'mesh', id, do, faces | edges | points
   (ranges), pick ({ facing, within, box } in the world), d (extrude), w
   (inset, bevel), segments, dist (merge; metres in the world), m (move: 16
   numbers, in the mesh's own space) }. */

/** Why part `o` can't be edited by hand, or ''. */
export function editRefusal(o, root) {
  if (!o) return 'Pick a part to edit.';
  if (o.userData?.emitter)
    return 'An emitter has no shape to edit: it’s where particles come from.';
  if (o.userData?.scatter || o.isInstancedMesh)
    return 'A scatter’s copies are one shape many times: edit the shape it scatters instead.';
  if (!o.isMesh || !o.geometry?.attributes?.position)
    return 'Edit works on one mesh at a time: pick a mesh inside this group.';
  if (
    o.userData?.shape === 'text' &&
    root?.userData?.fil?.texts?.[o.userData.fid]
  )
    return 'This text moves letter by letter: take its animation off to edit its shape.';
  const nt = Math.floor(
    (o.geometry.index
      ? o.geometry.index.count
      : o.geometry.attributes.position.count) / 3,
  );
  if (nt > EDIT_MOST)
    return `${nt.toLocaleString('en-US')} triangles is more than the ${EDIT_MOST.toLocaleString('en-US')} a part can have to edit by hand: simplify it first (Part › Detail), or paint the bit you want into a part of its own.`;
  return '';
}
/** What editing part `o` changes, before it's edited: words for the panel. */
export function editNotes(o, root) {
  const out = [];
  if (o?.userData?.shape)
    out.push(
      'A shape: editing it by hand makes it a plain mesh, and its shape settings go.',
    );
  if (o?.isSkinnedMesh)
    out.push(
      'Rigged: it’s edited as it stands, and new points move with the bones of the points they came from.',
    );
  if (Object.keys(o?.geometry?.morphAttributes || {}).length)
    out.push(
      'Its blend shapes come along: new points move with the points they came from.',
    );
  let linked = 0;
  root?.traverse(
    (x) => x !== o && x.isMesh && x.geometry === o?.geometry && linked++,
  );
  if (linked)
    out.push(
      `Linked with ${linked} cop${linked === 1 ? 'y' : 'ies'}: ${linked === 1 ? 'it changes' : 'they change'} too.`,
    );
  return out;
}
/** How rigged mesh `o` bends vertex `i` as it stands (its bones' blend, in
    its own space), or null for a mesh that isn't rigged. */
export function skinMatrix(o, i) {
  const g = o?.geometry;
  const si = g?.attributes.skinIndex;
  const sw = g?.attributes.skinWeight;
  if (
    !o?.isSkinnedMesh ||
    !o.skeleton ||
    !si ||
    !sw ||
    !(i >= 0 && i < si.count)
  )
    return null;
  const blend = new Matrix4().set(
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
  );
  const bm = new Matrix4();
  for (let k = 0; k < 4; k++) {
    const w = comp(sw, i, k);
    const bone = o.skeleton.bones[comp(si, i, k)];
    if (!w || !bone) continue;
    bm.multiplyMatrices(
      bone.matrixWorld,
      o.skeleton.boneInverses[comp(si, i, k)],
    );
    for (let j = 0; j < 16; j++) blend.elements[j] += w * bm.elements[j];
  }
  return new Matrix4()
    .copy(o.bindMatrixInverse)
    .multiply(blend)
    .multiply(o.bindMatrix);
}
/** Where mesh `o`'s own space is in the world near vertex `i`: its world
    matrix, and a rigged one's bones there. */
export function worldAt(o, i = 0) {
  const s = skinMatrix(o, i);
  return s ? o.matrixWorld.clone().multiply(s) : o.matrixWorld;
}
/** How far a metre in the world is in mesh `o`'s own space (`m`: where that
    space is, worldAt's), along `dir` (its own) or on average. */
function metre(o, dir = null, m = o.matrixWorld) {
  const e = m.elements;
  const cols = [0, 4, 8].map((i) => new Vector3(e[i], e[i + 1], e[i + 2]));
  if (dir) {
    const d = new Vector3(...dir).normalize();
    const w = cols[0]
      .clone()
      .multiplyScalar(d.x)
      .add(cols[1].clone().multiplyScalar(d.y))
      .add(cols[2].clone().multiplyScalar(d.z))
      .length();
    return w > 1e-12 ? 1 / w : 1;
  }
  const s = Math.cbrt(Math.abs(cols[0].clone().cross(cols[1]).dot(cols[2])));
  return s > 1e-12 ? 1 / s : 1;
}
/** Op `op`'s edit on mesh `o` as editGeometry takes it: its picks as ids on
    the mesh's topology, its lengths in the mesh's own space. */
export function editArgs(o, op) {
  const T = topologyOf(o.geometry);
  const ids = (v, most) => fromRanges(v, most);
  let faces = ids(op.faces, T.polys.length);
  const edges = ids(op.edges, T.edges.length / 2);
  const points = ids(op.points, T.np);
  // Where its space is: a rigged part's as its bones bend it where it's edited.
  const first = faces.length
    ? T.polys[faces[0]]?.recs[0]
    : edges.length
      ? T.pointOf.indexOf(T.edges[edges[0] * 2])
      : points.length
        ? T.pointOf.indexOf(points[0])
        : 0;
  let W = worldAt(o, first);
  if (op.pick && (op.pick.facing || op.pick.box)) {
    faces = facesPicked(T, W, op.pick);
    if (faces.length) W = worldAt(o, T.polys[faces[0]].recs[0]);
  }
  const metre_ = (dir) => metre(o, dir, W);
  const args = { do: op.do, faces, edges, points, segments: op.segments };
  if (op.do === 'bevel' && !args.edges.length && faces.length)
    args.edges = rimEdges(T, faces);
  if (
    (op.do === 'merge' || op.do === 'move') &&
    !args.points.length &&
    faces.length
  )
    args.points = pointsOf(T, 'face', faces);
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  if (op.do === 'extrude') {
    const region = faces.filter((f) => T.polys[f]);
    const dir = new Vector3();
    for (const f of region) dir.add(loopNormal(T.P, T.polys[f].pts));
    args.dir = dir.lengthSq() > 1e-20 ? dir.normalize().toArray() : null;
    args.d = num(op.d) * metre_(args.dir);
  }
  if (op.do === 'inset') args.t = Math.max(0, num(op.w)) * metre_();
  if (op.do === 'bevel') args.w = Math.max(0, num(op.w)) * metre_();
  if (op.do === 'merge')
    args.dist = Math.max(0, op.dist == null ? 0.0001 : num(op.dist)) * metre_();
  args.world = W;
  if (op.do === 'move') {
    if (
      !Array.isArray(op.m) ||
      op.m.length !== 16 ||
      !op.m.every(Number.isFinite)
    )
      throw fail('That move has no matrix in it.');
    args.m = op.m;
  }
  return args;
}
const plural = (n, one, many = one + 's') =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const m3 = (v) => `${Math.round(v * 1000) / 1000} m`;

/** Op `op` ({ t: 'mesh' }) on the scene: the part's geometry (and its linked
    copies') swapped for the edited one, a shape made a plain mesh, as one
    step with its undo; `meshPick`: what's picked after, for the Edit tool. */
export function editStep(ctx, op, { need, displayName }) {
  const { root } = ctx;
  const o = need(root, op.id);
  const why = editRefusal(o, root);
  if (why) throw fail(why);
  root.updateMatrixWorld(true);
  const args = editArgs(o, op);
  if (['extrude', 'inset', 'delete'].includes(op.do) && !args.faces.length)
    throw fail(
      op.pick
        ? `No face of ${displayName(o)} is ${op.pick.facing ? `facing that way within ${op.pick.within ?? 20}°` : 'in that box'}.`
        : 'Pick the faces first.',
    );
  const was = o.geometry;
  const out = editGeometry(was, args);
  const g = out.geometry;
  const meshes = [];
  root.traverse((x) => x.isMesh && x.geometry === was && meshes.push(x));
  const shape = o.userData.shape
    ? { shape: o.userData.shape, shapeParams: o.userData.shapeParams }
    : null;
  const edited = o.userData.edited || 0;
  const put = (on) => {
    for (const m of meshes) m.geometry = on ? g : was;
    if (shape) {
      if (on) {
        delete o.userData.shape;
        delete o.userData.shapeParams;
      } else Object.assign(o.userData, shape);
    }
    if (on) o.userData.edited = edited + 1;
    else if (edited) o.userData.edited = edited;
    else delete o.userData.edited;
  };
  put(true);
  const name = displayName(o);
  const what = {
    move: () => `moved ${plural(args.points.length, 'point')} of ${name}`,
    extrude: () =>
      `${name}: ${plural(args.faces.length, 'face')} pushed ${args.d >= 0 ? 'out' : 'in'} ${m3(Math.abs(op.d || 0))}, ${plural(out.made, 'side face')} made`,
    inset: () =>
      `${name}: ${plural(args.faces.length, 'face')} inset ${m3(op.w || 0)}${out.kept != null ? ` (kept to ${m3(out.kept / metre(o, null, args.world))} so the faces don’t cross)` : ''}`,
    bevel: () =>
      `${name}: ${plural(args.edges.length - out.skipped, 'edge')} bevelled ${m3(op.w || 0)} in ${plural(Math.max(1, Math.round(op.segments) || 1), 'segment')}${out.kept != null ? ` (kept to ${m3(out.kept / metre(o, null, args.world))} so the faces don’t cross)` : ''}${out.skipped ? `, ${plural(out.skipped, 'edge')} on a border left as ${out.skipped === 1 ? 'it was' : 'they were'}` : ''}`,
    delete: () => `${name}: ${plural(args.faces.length, 'face')} taken out`,
    flip: () =>
      `${name}: ${args.faces.length ? plural(args.faces.length, 'face') : 'every face'} turned the other way`,
    merge: () =>
      out.merged || out.flat
        ? `${name}: ${out.merged ? `${plural(out.merged, 'point')} merged` : 'no points merged'}${out.flat ? `, ${plural(out.flat, 'face')} folded flat taken out` : ''}`
        : `${name}: no points closer than ${m3(op.dist ?? 0.0001)}, nothing merged`,
  }[op.do]();
  return {
    undo: () => put(false),
    redo: () => put(true),
    ids: [op.id],
    fact: `${what}; ${plural(out.triangles, 'triangle')} now${shape ? ', a plain mesh now (its shape settings are gone)' : ''}`,
    meshPick: { id: op.id, ...out.pick },
  };
}
