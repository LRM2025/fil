import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Matrix4,
  Ray,
  Vector3,
} from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { PRINTERS } from './formats.js';

/* Is it ready to print? (Part › Printing, the Export menu's For 3D
   printing › Check it first, the agent's print_check.) The model as a
   slicer would get it, all its parts as one, at the height it's printed:

   - holes: edges only one face has (an open mesh leaks: a slicer guesses
     what's inside), and edges three or more faces share;
   - faces facing inward: a face wound against its neighbours, or a whole
     closed part inside out (its volume comes out below nothing);
   - walls too thin: from each face, straight in, how far to the part's
     other side, against the thinnest wall the printer makes well
     (PRINTERS); a part that's one surface with nothing behind it (a plane,
     a leaf, a cape) has no thickness at all;
   - floating parts: what touches neither the bed nor anything that does,
     nearer than PRINT_GAP, so it would print in the air and fall.

   Points closer than a millionth of the model's size are one (a mesh
   keeps a point once per UV seam, and split parts share their cut). It
   works on plain arrays (printInput makes them from a model), so it runs
   anywhere, and gives back what it found with where each problem is, in
   the scene's own space, to mark on the model (viewport.setPrintMarks). */

// Nearer than this (mm) is touching.
export const PRINT_GAP = 0.3;
// How the marks show, and what each is called.
export const PRINT_KINDS = {
  holes: { label: 'Holes', color: '#ff4d4f' },
  flipped: { label: 'Faces facing inward', color: '#d946ef' },
  thin: { label: 'Walls too thin', color: '#ff9f1a' },
  floating: { label: 'Floating parts', color: '#38bdf8' },
};
// Points this close (a share of the model's size) are one: a hundred-
// thousandth, well above a skinned seam's float noise, well below a detail.
const WELD = 1e-5;
// The most faces a thin-wall check casts from; past it, every nth.
const THIN_MOST = 200000;
// Past these, parts are said to touch where their boxes do.
const SHELLS_MOST = 4000;
const PAIRS_MOST = 20000;
// An open part this much of whose faces see nothing behind them is a surface.
const SHEET = 0.8;

/** The model's meshes as printCheck takes them: [{ name, position (its
    points in the scene's space, x y z each), index (three a triangle) }],
    every visible mesh as it's posed now (skinned too), a scatter's copies
    each where it stands. `skip(mesh)` leaves one out (physics areas,
    particle emitters); `nameOf(mesh)` names it (its part's name). */
export function printInput(
  root,
  { skip = () => false, nameOf = (m) => m.name || '' } = {},
) {
  const out = [];
  if (!root) return out;
  root.updateWorldMatrix(true, true);
  const v = new Vector3();
  const at = new Matrix4();
  root.traverseVisible((m) => {
    if (!m.isMesh || m.userData?.helper || skip(m)) return;
    const pos = m.geometry?.attributes?.position;
    if (!pos?.count) return;
    const idx = m.geometry.index;
    const copies = m.isInstancedMesh ? m.count : 1;
    for (let c = 0; c < copies; c++) {
      if (m.isInstancedMesh) {
        m.getMatrixAt(c, at);
        at.premultiply(m.matrixWorld);
      } else at.copy(m.matrixWorld);
      const position = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++)
        (m.isInstancedMesh
          ? v.fromBufferAttribute(pos, i)
          : m.getVertexPosition(i, v)
        )
          .applyMatrix4(at)
          .toArray(position, i * 3);
      const count = idx ? idx.count : pos.count;
      const index = new Uint32Array(count - (count % 3));
      for (let i = 0; i < index.length; i++) index[i] = idx ? idx.getX(i) : i;
      // Mirrored, its triangles face the other way in the scene.
      if (at.determinant() < 0)
        for (let i = 0; i + 2 < index.length; i += 3)
          [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
      out.push({ name: nameOf(m), position, index });
    }
  });
  return out;
}

// Union-find over n things.
function sets(n) {
  const up = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = i;
  const find = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  return {
    find,
    join(a, b) {
      a = find(a);
      b = find(b);
      if (a !== b) up[a < b ? b : a] = a < b ? a : b;
    },
  };
}

const nextTick = () => new Promise((ok) => setTimeout(ok, 0));

/** The check (see above) of `meshes` (printInput's) printed `height` mm
    tall on `printer` (PRINTERS' key): { empty, ok, height, printer, wall,
    size [width, depth, height] mm, volume cm³ (null unless every part is
    closed), triangles, parts, holes { count, edges, tangled, names, lines },
    flipped { count, inside, names, tris }, thin { count, least, at, sheets,
    names, tris }, floating { count, names, tris } }, each problem's `lines`
    or `tris` its edges or triangles in the scene's space (x y z each).
    `tick()` is awaited now and then, so a page stays alive. */
export async function printCheck(
  meshes,
  { height = 100, printer = 'filament', tick = nextTick } = {},
) {
  const spec = PRINTERS[printer] || PRINTERS.filament;
  printer = PRINTERS[printer] ? printer : 'filament';
  height = Math.min(2000, Math.max(5, Number(height) || 100));
  let points = 0;
  let faces = 0;
  for (const m of meshes) {
    points += m.position.length / 3;
    faces += Math.floor(m.index.length / 3);
  }
  const none = { count: 0, names: [] };
  if (!faces)
    return {
      empty: true,
      ok: false,
      height,
      printer,
      wall: spec.wall,
      triangles: 0,
      parts: 0,
      holes: { ...none, edges: 0, tangled: 0 },
      flipped: { ...none, inside: [] },
      thin: { ...none, least: null, at: null, sheets: [] },
      floating: none,
    };

  // Its box, its size, and millimetres a unit: `height` tall, standing as
  // the print export stands it (its up the printer's up).
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes)
    for (let i = 0; i < m.position.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const x = m.position[i + k];
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
  const span = hi.map((x, k) => x - lo[k]);
  const diag = Math.hypot(...span) || 1;
  const mm = height / Math.max(span[1], diag * 1e-3);
  const wallU = spec.wall / mm;
  const gapU = PRINT_GAP / mm;

  // Its points welded: one id a place. A point near its cell's side looks
  // in the cell next to it too, so twins either side of a side are one.
  const q = diag * WELD;
  const ids = new Map();
  const P = [];
  const cellsOf = (x) => {
    const f = x / q;
    const c = Math.round(f);
    const d = f - c;
    return d > 0.25 ? [c, c + 1] : d < -0.25 ? [c, c - 1] : [c];
  };
  const weld = (x, y, z) => {
    const cx = Math.round(x / q);
    const cy = Math.round(y / q);
    const cz = Math.round(z / q);
    const key = `${cx},${cy},${cz}`;
    let id = ids.get(key);
    if (id !== undefined) return id;
    const xs = cellsOf(x);
    const ys = cellsOf(y);
    const zs = cellsOf(z);
    if (xs.length + ys.length + zs.length > 3)
      for (const a of xs)
        for (const b of ys)
          for (const c of zs) {
            if (a === cx && b === cy && c === cz) continue;
            const j = ids.get(`${a},${b},${c}`);
            if (
              j !== undefined &&
              Math.abs(P[j * 3] - x) <= q &&
              Math.abs(P[j * 3 + 1] - y) <= q &&
              Math.abs(P[j * 3 + 2] - z) <= q
            )
              return j;
          }
    id = P.length / 3;
    ids.set(key, id);
    P.push(x, y, z);
    return id;
  };
  const tri = new Uint32Array(faces * 3);
  const meshOf = new Uint32Array(faces);
  let T = 0;
  for (let mi = 0; mi < meshes.length; mi++) {
    const { position, index } = meshes[mi];
    const own = new Uint32Array(position.length / 3);
    for (let i = 0; i < own.length; i++)
      own[i] = weld(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]);
    for (let f = 0; f + 2 < index.length; f += 3) {
      const a = own[index[f]];
      const b = own[index[f + 1]];
      const c = own[index[f + 2]];
      // (A triangle squashed to a line or a point has no side.)
      if (a === b || b === c || a === c) continue;
      tri[T * 3] = a;
      tri[T * 3 + 1] = b;
      tri[T * 3 + 2] = c;
      meshOf[T++] = mi;
    }
  }
  const V = P.length / 3;
  const at = (i, k) => P[i * 3 + k];
  await tick();

  // Its edges: how many faces each has, which two, and which way round.
  const slots = new Map();
  const E = T * 3;
  const count = new Uint8Array(E);
  const f1 = new Int32Array(E);
  const l1 = new Uint8Array(E);
  const d1 = new Uint8Array(E);
  const f2 = new Int32Array(E);
  const l2 = new Uint8Array(E);
  const d2 = new Uint8Array(E);
  let edges = 0;
  for (let t = 0; t < T; t++)
    for (let l = 0; l < 3; l++) {
      const a = tri[t * 3 + l];
      const b = tri[t * 3 + ((l + 1) % 3)];
      const key = a < b ? a * V + b : b * V + a;
      let s = slots.get(key);
      if (s === undefined) {
        s = edges++;
        slots.set(key, s);
        f1[s] = t;
        l1[s] = l;
        d1[s] = a < b ? 1 : 0;
        count[s] = 1;
      } else {
        if (count[s] === 1) {
          f2[s] = t;
          l2[s] = l;
          d2[s] = a < b ? 1 : 0;
        }
        if (count[s] < 255) count[s]++;
      }
    }
  await tick();

  // Its parts as printed: faces joined across their shared edges.
  const faceSets = sets(T);
  const next = new Int32Array(T * 3).fill(-1);
  const same = new Uint8Array(T * 3);
  for (let s = 0; s < edges; s++) {
    if (count[s] < 2) continue;
    faceSets.join(f1[s], f2[s]);
    if (count[s] !== 2) continue;
    next[f1[s] * 3 + l1[s]] = f2[s];
    next[f2[s] * 3 + l2[s]] = f1[s];
    same[f1[s] * 3 + l1[s]] = same[f2[s] * 3 + l2[s]] = d1[s] === d2[s] ? 1 : 0;
  }
  const shellOf = new Int32Array(T);
  const shellIds = new Map();
  for (let t = 0; t < T; t++) {
    const r = faceSets.find(t);
    let s = shellIds.get(r);
    if (s === undefined) shellIds.set(r, (s = shellIds.size));
    shellOf[t] = s;
  }
  const S = shellIds.size;
  const shells = Array.from({ length: S }, () => ({
    faces: 0,
    lo: [Infinity, Infinity, Infinity],
    hi: [-Infinity, -Infinity, -Infinity],
    meshes: new Map(),
    open: false,
    geometry: null,
    bvh: null,
  }));
  for (let t = 0; t < T; t++) {
    const sh = shells[shellOf[t]];
    sh.faces++;
    sh.meshes.set(meshOf[t], (sh.meshes.get(meshOf[t]) || 0) + 1);
    for (let k = 0; k < 3; k++) {
      const i = tri[t * 3 + k];
      for (let j = 0; j < 3; j++) {
        const x = at(i, j);
        if (x < sh.lo[j]) sh.lo[j] = x;
        if (x > sh.hi[j]) sh.hi[j] = x;
      }
    }
  }
  for (let s = 0; s < edges; s++)
    if (count[s] !== 2) shells[shellOf[f1[s]]].open = true;
  const nameOf = (counts) => {
    let best = -1;
    let most = 0;
    for (const [mi, n] of counts) if (n > most) ((most = n), (best = mi));
    return best < 0 ? '' : meshes[best].name || '';
  };
  for (const sh of shells) sh.name = nameOf(sh.meshes);

  // Which way each face faces: turned to agree with its neighbours across
  // a patch, then the patch the way its volume says is out (a closed one),
  // or the way most of its faces face (an open one).
  const flip = new Uint8Array(T);
  const patchOf = new Int32Array(T).fill(-1);
  const patches = [];
  const stack = new Int32Array(T);
  const cx = (lo[0] + hi[0]) / 2;
  const cy = (lo[1] + hi[1]) / 2;
  const cz = (lo[2] + hi[2]) / 2;
  const signedOf = (t) => {
    const a = tri[t * 3];
    const b = tri[t * 3 + 1];
    const c = tri[t * 3 + 2];
    const ax = at(a, 0) - cx,
      ay = at(a, 1) - cy,
      az = at(a, 2) - cz;
    const bx = at(b, 0) - cx,
      by = at(b, 1) - cy,
      bz = at(b, 2) - cz;
    const qx = at(c, 0) - cx,
      qy = at(c, 1) - cy,
      qz = at(c, 2) - cz;
    return (
      (ax * (by * qz - bz * qy) -
        ay * (bx * qz - bz * qx) +
        az * (bx * qy - by * qx)) /
      6
    );
  };
  for (let t0 = 0; t0 < T; t0++) {
    if (patchOf[t0] >= 0) continue;
    const p = patches.length;
    const patch = {
      faces: 0,
      ones: 0,
      volume: 0,
      open: false,
      shell: shellOf[t0],
    };
    patches.push(patch);
    let top = 0;
    stack[top++] = t0;
    patchOf[t0] = p;
    while (top) {
      const f = stack[--top];
      patch.faces++;
      patch.ones += flip[f];
      patch.volume += (flip[f] ? -1 : 1) * signedOf(f);
      for (let l = 0; l < 3; l++) {
        const g = next[f * 3 + l];
        if (g < 0) {
          patch.open = true;
          continue;
        }
        if (patchOf[g] >= 0) continue;
        patchOf[g] = p;
        flip[g] = flip[f] ^ same[f * 3 + l];
        stack[top++] = g;
      }
    }
    // Which faces are right: out (its volume above nothing) when closed,
    // else as most face; and which way out is, for the walls.
    patch.right = patch.open
      ? patch.ones * 2 > patch.faces
        ? 1
        : 0
      : patch.volume >= 0
        ? 0
        : 1;
    const v = patch.right ? -patch.volume : patch.volume;
    patch.out = v >= 0 ? 1 : -1;
    patch.volume = Math.abs(v);
  }
  const wrong = (t) => flip[t] !== patches[patchOf[t]].right;
  await tick();

  // Each face's triangle, for the marks.
  const trisOf = (list) => {
    const out = new Float32Array(list.length * 9);
    list.forEach((t, n) => {
      for (let k = 0; k < 3; k++)
        for (let j = 0; j < 3; j++)
          out[n * 9 + k * 3 + j] = at(tri[t * 3 + k], j);
    });
    return out;
  };
  const namesOf = (list, most = 4) => {
    const by = new Map();
    for (const t of list) {
      const n = meshes[meshOf[t]].name || '';
      if (n) by.set(n, (by.get(n) || 0) + 1);
    }
    return [...by.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, most)
      .map(([n]) => n);
  };

  // Holes: the open edges, in loops; and edges three or more faces share.
  const openEdges = [];
  const tangledEdges = [];
  for (let s = 0; s < edges; s++) {
    if (count[s] === 1) openEdges.push(s);
    else if (count[s] > 2) tangledEdges.push(s);
  }
  const ends = (s) => [
    tri[f1[s] * 3 + l1[s]],
    tri[f1[s] * 3 + ((l1[s] + 1) % 3)],
  ];
  const loops = sets(V);
  for (const s of openEdges) {
    const [a, b] = ends(s);
    loops.join(a, b);
  }
  const holeRoots = new Set(openEdges.map((s) => loops.find(ends(s)[0])));
  const lines = new Float32Array((openEdges.length + tangledEdges.length) * 6);
  [...openEdges, ...tangledEdges].forEach((s, n) => {
    const [a, b] = ends(s);
    for (let j = 0; j < 3; j++) {
      lines[n * 6 + j] = at(a, j);
      lines[n * 6 + 3 + j] = at(b, j);
    }
  });
  const holes = {
    count: holeRoots.size,
    edges: openEdges.length,
    tangled: tangledEdges.length,
    names: namesOf([...openEdges, ...tangledEdges].map((s) => f1[s])),
    lines,
  };

  // Faces facing inward; a closed part with every face so is inside out.
  const flippedList = [];
  for (let t = 0; t < T; t++) if (wrong(t)) flippedList.push(t);
  const inside = [];
  for (const p of patches)
    if (
      !p.open &&
      p.right === 1 &&
      p.ones === 0 &&
      shells[p.shell].name &&
      !inside.includes(shells[p.shell].name)
    )
      inside.push(shells[p.shell].name);
  const flipped = {
    count: flippedList.length,
    inside: inside.slice(0, 4),
    names: namesOf(flippedList),
    tris: trisOf(flippedList),
  };

  // Each part's faces, and its own copy, searched by rays and its neighbours.
  const facesOf = Array.from({ length: S }, () => []);
  for (let t = 0; t < T; t++) facesOf[shellOf[t]].push(t);
  const bvhFor = (s) => {
    const sh = shells[s];
    if (sh.bvh) return sh.bvh;
    const own = new Map();
    const pos = [];
    const index = new Uint32Array(facesOf[s].length * 3);
    facesOf[s].forEach((t, n) => {
      for (let k = 0; k < 3; k++) {
        const i = tri[t * 3 + k];
        let j = own.get(i);
        if (j === undefined) {
          j = pos.length / 3;
          own.set(i, j);
          pos.push(at(i, 0), at(i, 1), at(i, 2));
        }
        index[n * 3 + k] = j;
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(new BufferAttribute(index, 1));
    sh.geometry = g;
    sh.bvh = new MeshBVH(g);
    g.boundsTree = sh.bvh;
    return sh.bvh;
  };

  // Walls: from each face's middle, straight in, how far to the other side.
  const step = Math.max(1, Math.ceil(T / THIN_MOST));
  const thinList = [];
  let least = Infinity;
  let leastAt = '';
  const ray = new Ray();
  const e1 = new Vector3();
  const e2 = new Vector3();
  const n = new Vector3();
  const nudge = Math.min(wallU * 0.02, diag * 1e-6);
  const sheets = [];
  let sheetFaces = 0;
  let cast = 0;
  for (let s = 0; s < S; s++) {
    const sh = shells[s];
    const list = facesOf[s];
    const bvh = bvhFor(s);
    const far = sh.open ? diag * 2 : wallU;
    let tried = 0;
    let missed = 0;
    let hereLeast = Infinity;
    const thinHere = [];
    for (let i = 0; i < list.length; i += step) {
      const t = list[i];
      const a = tri[t * 3];
      const b = tri[t * 3 + 1];
      const c = tri[t * 3 + 2];
      e1.set(at(b, 0) - at(a, 0), at(b, 1) - at(a, 1), at(b, 2) - at(a, 2));
      e2.set(at(c, 0) - at(a, 0), at(c, 1) - at(a, 1), at(c, 2) - at(a, 2));
      n.crossVectors(e1, e2);
      const len = n.length();
      if (!(len > 0)) continue;
      // Out, as the face is meant to face.
      n.multiplyScalar(((wrong(t) ? -1 : 1) * patches[patchOf[t]].out) / len);
      ray.origin
        .set(
          (at(a, 0) + at(b, 0) + at(c, 0)) / 3,
          (at(a, 1) + at(b, 1) + at(c, 1)) / 3,
          (at(a, 2) + at(b, 2) + at(c, 2)) / 3,
        )
        .addScaledVector(n, -nudge);
      ray.direction.copy(n).negate();
      tried++;
      let hit = bvh.raycastFirst(ray, DoubleSide, 0, far);
      // An open part's in is a guess: nothing that way, the other way.
      if (!hit && sh.open) {
        ray.origin.addScaledVector(n, 2 * nudge);
        ray.direction.copy(n);
        hit = bvh.raycastFirst(ray, DoubleSide, 0, far);
      }
      if (!hit) {
        missed++;
        continue;
      }
      const d = hit.distance + nudge;
      if (d < wallU) {
        thinHere.push(t);
        if (d < hereLeast) hereLeast = d;
      }
      if (++cast % 20000 === 0) await tick();
    }
    // One surface with nothing behind it: no thickness at all.
    if (sh.open && tried && missed >= tried * SHEET) {
      sheets.push(sh.name);
      for (const t of list) thinList.push(t);
      sheetFaces += list.length;
    } else {
      thinList.push(...thinHere);
      if (thinHere.length && hereLeast < least)
        ((least = hereLeast), (leastAt = sh.name));
    }
  }
  // Walls under the printer's (the thinnest, where), and surfaces with none.
  const walls = thinList.length - sheetFaces;
  const thin = {
    count: thinList.length,
    walls,
    least: walls ? Math.round(least * mm * 100) / 100 : null,
    at: walls ? leastAt : null,
    sheets: [...new Set(sheets.filter(Boolean))].slice(0, 4),
    names: namesOf(thinList),
    tris: trisOf(thinList),
  };
  await tick();

  // Floating: parts joined to the bed through what they touch.
  const bed = S;
  const held = sets(S + 1);
  const floor = lo[1] + gapU;
  for (let s = 0; s < S; s++) if (shells[s].lo[1] <= floor) held.join(s, bed);
  const order = [...shells.keys()].sort(
    (a, b) => shells[a].lo[0] - shells[b].lo[0],
  );
  const near = (a, b) =>
    [0, 1, 2].every(
      (k) =>
        shells[a].lo[k] <= shells[b].hi[k] + gapU &&
        shells[b].lo[k] <= shells[a].hi[k] + gapU,
    );
  const within = (a, b) =>
    [0, 1, 2].every(
      (k) =>
        shells[a].lo[k] >= shells[b].lo[k] &&
        shells[a].hi[k] <= shells[b].hi[k],
    );
  const eye = new Matrix4();
  const firstPoint = (s) => {
    const i = tri[facesOf[s][0] * 3];
    return new Vector3(at(i, 0), at(i, 1), at(i, 2));
  };
  // Inside a closed part: a ray from the point crosses its surface an odd
  // number of times.
  const skew = new Vector3(1, 0.0013, 0.0007).normalize();
  const insideOf = (s, p) => {
    if (shells[s].open) return false;
    const hits = bvhFor(s).raycast(new Ray(p, skew), DoubleSide);
    return hits.length % 2 === 1;
  };
  let pairs = 0;
  const exact = S <= SHELLS_MOST;
  for (let i = 0; i < order.length; i++) {
    const a = order[i];
    for (let j = i + 1; j < order.length; j++) {
      const b = order[j];
      if (shells[b].lo[0] > shells[a].hi[0] + gapU) break;
      if (!near(a, b) || held.find(a) === held.find(b)) continue;
      let touch = true;
      if (exact && ++pairs <= PAIRS_MOST) {
        const A = bvhFor(a);
        bvhFor(b);
        touch =
          A.intersectsGeometry(shells[b].geometry, eye) ||
          !!A.closestPointToGeometry(
            shells[b].geometry,
            eye,
            {},
            {},
            0,
            gapU,
          ) ||
          (within(a, b) && insideOf(b, firstPoint(a))) ||
          (within(b, a) && insideOf(a, firstPoint(b)));
        if (pairs % 500 === 0) await tick();
      }
      if (touch) held.join(a, b);
    }
  }
  const groups = new Map();
  for (let s = 0; s < S; s++) {
    const r = held.find(s);
    if (r === held.find(bed)) continue;
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(s);
  }
  const floatingList = [];
  const floatingNames = [];
  for (const list of groups.values()) {
    const counts = new Map();
    for (const s of list) {
      for (const [mi, k] of shells[s].meshes)
        counts.set(mi, (counts.get(mi) || 0) + k);
      floatingList.push(...facesOf[s]);
    }
    const name = nameOf(counts);
    if (name && !floatingNames.includes(name)) floatingNames.push(name);
  }
  const floating = {
    count: groups.size,
    names: floatingNames.slice(0, 4),
    tris: trisOf(floatingList),
  };

  for (const sh of shells) sh.geometry?.dispose();
  const closed = patches.every((p) => !p.open);
  const volume = closed
    ? Math.round(
        (patches.reduce((sum, p) => sum + p.volume, 0) * mm ** 3) / 100,
      ) / 10
    : null;
  const size = [span[0], span[2], span[1]].map(
    (x) => Math.round(x * mm * 10) / 10,
  );
  return {
    empty: false,
    ok:
      !holes.count &&
      !holes.tangled &&
      !flipped.count &&
      !thin.count &&
      !floating.count,
    height,
    printer,
    wall: spec.wall,
    size,
    volume,
    triangles: T,
    parts: S,
    holes,
    flipped,
    thin,
    floating,
  };
}

const plural = (n, one, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const listOf = (names) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const onNames = (names) => (names.length ? ` (${listOf(names)})` : '');

/** What a check found, a line each kind: { kind, label, color, count (0:
    none), words }. */
export function printLines(r) {
  if (!r || r.empty) return [];
  const { holes, flipped, thin, floating } = r;
  return [
    {
      kind: 'holes',
      count: holes.count + holes.tangled,
      words:
        holes.count || holes.tangled
          ? [
              holes.count &&
                `${plural(holes.count, 'hole')}, ${plural(holes.edges, 'open edge')}`,
              holes.tangled &&
                `${plural(holes.tangled, 'edge')} shared by three or more faces`,
            ]
              .filter(Boolean)
              .join('; ') + onNames(holes.names)
          : 'Closed all round',
    },
    {
      kind: 'flipped',
      count: flipped.count,
      words: flipped.count
        ? flipped.inside.length
          ? `${listOf(flipped.inside)} ${flipped.inside.length === 1 ? 'is' : 'are'} inside out`
          : `${plural(flipped.count, 'face')} facing in${onNames(flipped.names)}`
        : 'Every face faces out',
    },
    {
      kind: 'thin',
      count: thin.count,
      words: thin.count
        ? [
            thin.sheets.length &&
              `${listOf(thin.sheets)} ${thin.sheets.length === 1 ? 'is a surface' : 'are surfaces'} with no thickness`,
            thin.walls &&
              `${plural(thin.walls, 'face')} on walls under ${r.wall} mm, the thinnest ${thin.least} mm${thin.at ? ` on ${thin.at}` : ''}`,
          ]
            .filter(Boolean)
            .join('; ')
        : `Every wall ${r.wall} mm or more`,
    },
    {
      kind: 'floating',
      count: floating.count,
      words: floating.count
        ? `${plural(floating.count, 'part')} touching nothing that reaches the bed${onNames(floating.names)}`
        : 'Every part reaches the bed',
    },
  ].map((x) => ({ ...x, ...PRINT_KINDS[x.kind] }));
}

/** A check in a sentence, for the agent and a toast. */
export function printWords(r) {
  if (!r || r.empty) return 'there’s nothing to print: no part shows';
  const [w, d, h] = r.size;
  const head = `${w} × ${d} × ${h} mm${r.volume != null ? `, about ${r.volume} cm³ of material` : ''}`;
  if (r.ok)
    return `${head}: ready to print (closed, facing out, walls ${r.wall} mm or more, every part reaching the bed)`;
  const found = printLines(r)
    .filter((x) => x.count)
    .map((x) => x.words);
  return `${head}: ${found.join('; ')}`;
}
