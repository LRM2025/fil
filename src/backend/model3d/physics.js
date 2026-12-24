/* Physics for the 3D editor's Drop (scene.js's settle op): parts let fall
   onto the floor and each other until they rest, kept as one step to undo.
   No library: each moving part is a shell of particles over its surface,
   moved by gravity, pushed out of the floor, of the parts that stay (their
   triangles) and of each other's particles, then put back in its own
   shape by shape matching (Müller et al. 2005, as NVIDIA FleX makes rigid
   bodies), so it tips, rolls and stacks as a solid. Plain arrays, no
   three.js: the caller samples the parts and applies the moves. */

const P = 131072;
const K = 65536;
const cellKey = (x, y, z) => ((x + K) * P + (y + K)) * P + (z + K);
// A cell as a small integer (fast as a Map key), cells 1,024 apart alike:
// what's found in one is checked by distance anyway.
const hk = (x, y, z) => ((x & 1023) << 20) | ((y & 1023) << 10) | (z & 1023);

/** Points `h` apart or closer over triangles `tris` (9 numbers each, in
    the world), one to a cell of size `h`: a part's shell, and each point's
    outward normal (its cell's faces' as wound, averaged: shorter at an
    edge or a corner, where they disagree). At most `most` (the cells grow
    until they fit). Returns { points, normals, h }, flat arrays. */
export function shellOf(tris, h, most = 400) {
  let size = h;
  for (let tries = 0; tries < 12; tries++) {
    const cells = new Map();
    for (let t = 0; t + 8 < tris.length; t += 9) {
      const ax = tris[t],
        ay = tris[t + 1],
        az = tris[t + 2];
      const ux = tris[t + 3] - ax,
        uy = tris[t + 4] - ay,
        uz = tris[t + 5] - az;
      const vx = tris[t + 6] - ax,
        vy = tris[t + 7] - ay,
        vz = tris[t + 8] - az;
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const edge = Math.max(
        Math.hypot(ux, uy, uz),
        Math.hypot(vx, vy, vz),
        Math.hypot(ux - vx, uy - vy, uz - vz),
      );
      const n = Math.min(64, Math.max(1, Math.ceil(edge / (size * 0.7))));
      for (let i = 0; i <= n; i++)
        for (let j = 0; i + j <= n; j++) {
          const a = i / n,
            b = j / n;
          const x = ax + ux * a + vx * b,
            y = ay + uy * a + vy * b,
            z = az + uz * a + vz * b;
          const ix = Math.floor(x / size),
            iy = Math.floor(y / size),
            iz = Math.floor(z / size);
          const k = cellKey(ix, iy, iz);
          // The point kept is the one nearest the cell's middle, on the
          // surface (an average would sink a rim inward, and a base would
          // stand on less than it has).
          const d =
            (x / size - ix - 0.5) ** 2 +
            (y / size - iy - 0.5) ** 2 +
            (z / size - iz - 0.5) ** 2;
          const c = cells.get(k);
          if (c) {
            if (d < c[7]) {
              c[0] = x;
              c[1] = y;
              c[2] = z;
              c[7] = d;
            }
            c[3] += 1;
            c[4] += nx;
            c[5] += ny;
            c[6] += nz;
          } else cells.set(k, [x, y, z, 1, nx, ny, nz, d]);
        }
    }
    if (cells.size <= most || tries === 11) {
      const points = new Float64Array(cells.size * 3);
      const normals = new Float64Array(cells.size * 3);
      let i = 0;
      for (const [x, y, z, n, nx, ny, nz] of cells.values()) {
        points[i] = x;
        normals[i++] = nx / n;
        points[i] = y;
        normals[i++] = ny / n;
        points[i] = z;
        normals[i++] = nz / n;
      }
      return { points, normals, h: size };
    }
    size *= 1.4;
  }
  return { points: new Float64Array(0), normals: new Float64Array(0), h: size };
}

/* Rotations as quaternions [x, y, z, w]. */
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qnorm = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
/** Quaternion `q` as a 3×3 rotation, column by column. */
function qmat(q) {
  const [x, y, z, w] = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ];
}
/** The rotation in matrix `A` (three columns), from `q` on (Müller,
    Bender, Chentanez and Macklin 2016: robust where a polar decomposition
    flips). */
export function rotationOf(A, q, iterations = 12) {
  let out = q;
  for (let it = 0; it < iterations; it++) {
    const R = qmat(out);
    let ox = 0,
      oy = 0,
      oz = 0,
      d = 0;
    for (let k = 0; k < 3; k++) {
      const r = R[k],
        a = A[k];
      ox += r[1] * a[2] - r[2] * a[1];
      oy += r[2] * a[0] - r[0] * a[2];
      oz += r[0] * a[1] - r[1] * a[0];
      d += r[0] * a[0] + r[1] * a[1] + r[2] * a[2];
    }
    const k = 1 / (Math.abs(d) + 1e-9);
    ox *= k;
    oy *= k;
    oz *= k;
    const w = Math.hypot(ox, oy, oz);
    if (w < 1e-9) break;
    const s = Math.sin(w / 2) / w;
    out = qnorm(qmul([ox * s, oy * s, oz * s, Math.cos(w / 2)], out));
  }
  return out;
}

/* The parts that stay: their triangles in a grid of cells. */
function staticGrid(tris, cell, region) {
  const grid = new Map();
  const list = [];
  const [x0, y0, z0, x1, y1, z1] = region;
  for (let t = 0; t + 8 < tris.length; t += 9) {
    let lx = Infinity,
      ly = Infinity,
      lz = Infinity,
      hx = -Infinity,
      hy = -Infinity,
      hz = -Infinity;
    for (let k = 0; k < 9; k += 3) {
      lx = Math.min(lx, tris[t + k]);
      ly = Math.min(ly, tris[t + k + 1]);
      lz = Math.min(lz, tris[t + k + 2]);
      hx = Math.max(hx, tris[t + k]);
      hy = Math.max(hy, tris[t + k + 1]);
      hz = Math.max(hz, tris[t + k + 2]);
    }
    if (hx < x0 || lx > x1 || hy < y0 || ly > y1 || hz < z0 || lz > z1)
      continue;
    const ux = tris[t + 3] - tris[t],
      uy = tris[t + 4] - tris[t + 1],
      uz = tris[t + 5] - tris[t + 2];
    const vx = tris[t + 6] - tris[t],
      vy = tris[t + 7] - tris[t + 1],
      vz = tris[t + 8] - tris[t + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-12) continue;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const id = list.length;
    list.push({ t, n: [nx, ny, nz] });
    // Its cells, those inside the region only (a large floor has many).
    const at = (v, a, b) => Math.floor(Math.min(Math.max(v, a), b) / cell);
    const [ix0, iy0, iz0, ix1, iy1, iz1] = [
      at(lx, x0, x1),
      at(ly, y0, y1),
      at(lz, z0, z1),
      at(hx, x0, x1),
      at(hy, y0, y1),
      at(hz, z0, z1),
    ];
    for (let i = ix0; i <= ix1; i++)
      for (let j = iy0; j <= iy1; j++)
        for (let k = iz0; k <= iz1; k++) {
          const key = hk(i, j, k);
          const at = grid.get(key);
          if (at) at.push(id);
          else grid.set(key, [id]);
        }
  }
  return { grid, list, cell };
}

/** The point of triangle a, b, c nearest p (Ericson, Real-Time Collision
    Detection 5.1.5), into `out`; returns whether it's inside the face
    (not on an edge or a corner). */
function nearest(tris, t, px, py, pz, out) {
  const ax = tris[t],
    ay = tris[t + 1],
    az = tris[t + 2];
  const abx = tris[t + 3] - ax,
    aby = tris[t + 4] - ay,
    abz = tris[t + 5] - az;
  const acx = tris[t + 6] - ax,
    acy = tris[t + 7] - ay,
    acz = tris[t + 8] - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  const set = (u, v) => {
    out[0] = ax + abx * u + acx * v;
    out[1] = ay + aby * u + acy * v;
    out[2] = az + abz * u + acz * v;
  };
  if (d1 <= 0 && d2 <= 0) return (set(0, 0), false);
  const bpx = px - tris[t + 3],
    bpy = py - tris[t + 4],
    bpz = pz - tris[t + 5];
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return (set(1, 0), false);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return (set(d1 / (d1 - d3), 0), false);
  const cpx = px - tris[t + 6],
    cpy = py - tris[t + 7],
    cpz = pz - tris[t + 8];
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return (set(0, 1), false);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return (set(0, d2 / (d2 - d6)), false);
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    out[0] = tris[t + 3] + (tris[t + 6] - tris[t + 3]) * w;
    out[1] = tris[t + 4] + (tris[t + 7] - tris[t + 4]) * w;
    out[2] = tris[t + 5] + (tris[t + 8] - tris[t + 5]) * w;
    return false;
  }
  const den = 1 / (va + vb + vc);
  set(vb * den, vc * den);
  return true;
}

/** Bodies `bodies` ([{ points }], each a flat array of its shell in the
    world) let fall under gravity onto the floor (y = `floor`), the
    triangles of what stays (`statics`, 9 numbers each) and each other,
    until they rest or `seconds` pass. `scale` is how many units a metre
    is (gravity and speeds by it); `r` each particle's radius. Returns {
    moves: [{ from, to, q }] (a body's point p now at to + q·(p − from)),
    seconds, rested, frames } (frames: each body's [to, q] thirty times a
    second, when `record`). */
export function settle({
  bodies,
  statics = [],
  floor = 0,
  scale = 1,
  r = 0.02,
  seconds = 6,
  record = false,
}) {
  const fps = 60;
  const sub = 4;
  const dt = 1 / (fps * sub);
  const g = 9.81 * scale;
  // Each step moves a particle less than its radius, so nothing tunnels;
  // and nothing falls faster than a few metres a second (a settle, not a
  // crash: hard landings spin things off what they'd rest on).
  const vmax = Math.min((r * 0.9) / dt, 2.5 * scale);
  const n = bodies.reduce((s, b) => s + b.points.length / 3, 0);
  const x = new Float64Array(n * 3);
  const p = new Float64Array(n * 3);
  const v = new Float64Array(n * 3);
  const rest = new Float64Array(n * 3);
  // Each particle's outward normal, as it started and as it's turned now.
  const restN = new Float64Array(n * 3);
  const nrm = new Float64Array(n * 3);
  const owner = new Int32Array(n);
  const info = [];
  let at = 0;
  bodies.forEach((b, bi) => {
    const m = b.points.length / 3;
    let cx = 0,
      cy = 0,
      cz = 0;
    for (let i = 0; i < m; i++) {
      cx += b.points[i * 3];
      cy += b.points[i * 3 + 1];
      cz += b.points[i * 3 + 2];
    }
    cx /= m || 1;
    cy /= m || 1;
    cz /= m || 1;
    for (let i = 0; i < m; i++) {
      const j = (at + i) * 3;
      x[j] = b.points[i * 3];
      x[j + 1] = b.points[i * 3 + 1];
      x[j + 2] = b.points[i * 3 + 2];
      rest[j] = x[j] - cx;
      rest[j + 1] = x[j + 1] - cy;
      rest[j + 2] = x[j + 2] - cz;
      for (let k = 0; k < 3; k++)
        restN[j + k] = b.normals ? b.normals[i * 3 + k] : 0;
      owner[at + i] = bi;
    }
    info.push({
      start: at,
      count: m,
      from: [cx, cy, cz],
      c: [cx, cy, cz],
      q: [0, 0, 0, 1],
      still: 0,
      asleep: m === 0,
      touch: false,
    });
    at += m;
  });
  p.set(x);
  nrm.set(restN);

  // What stays, near where the bodies are and below their tops.
  let lo = [Infinity, Infinity, Infinity];
  let hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], x[i * 3 + k]);
      hi[k] = Math.max(hi[k], x[i * 3 + k]);
    }
  const reach = Math.max(hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1], r * 8);
  const region = [
    lo[0] - reach,
    Math.min(lo[1], floor) - r * 4,
    lo[2] - reach,
    hi[0] + reach,
    hi[1] + r * 4,
    hi[2] + reach,
  ];
  const st = staticGrid(statics, r * 6, region);
  const near = [0, 0, 0];

  /* The bodies' particles by cell, for their contacts (resting ones
     too: what lands on them stops there). */
  // Far enough to see a neighbour across a face (lateral up to 1.4r).
  const cell = r * 2.6;
  let hash = new Map();
  // Triangles already tried for a particle, by a stamp per particle.
  const tried = new Int32Array(st.list.length);
  let stamp = 0;
  const rehash = () => {
    hash = new Map();
    for (let i = 0; i < n; i++) {
      const key = hk(
        Math.floor(p[i * 3] / cell),
        Math.floor(p[i * 3 + 1] / cell),
        Math.floor(p[i * 3 + 2] / cell),
      );
      const list = hash.get(key);
      if (list) list.push(i);
      else hash.set(key, [i]);
    }
  };
  const asleep = (i) => info[owner[i]].asleep;
  const MU_S = 0.7;
  const MU_K = 0.45;
  /** Friction on particle i in contact along normal (nx, ny, nz), pressed
      `depth`: its slide since the step began cut, or stopped (static). */
  const rub = (i, nx, ny, nz, depth, ox = 0, oy = 0, oz = 0) => {
    const j = i * 3;
    let dx = p[j] - x[j] - ox,
      dy = p[j + 1] - x[j + 1] - oy,
      dz = p[j + 2] - x[j + 2] - oz;
    const dn = dx * nx + dy * ny + dz * nz;
    dx -= dn * nx;
    dy -= dn * ny;
    dz -= dn * nz;
    const slide = Math.hypot(dx, dy, dz);
    if (slide < 1e-12) return;
    const k = slide < MU_S * depth ? 1 : Math.min(1, (MU_K * depth) / slide);
    p[j] -= dx * k;
    p[j + 1] -= dy * k;
    p[j + 2] -= dz * k;
  };

  function collide() {
    for (let i = 0; i < n; i++) {
      if (asleep(i)) continue;
      const j = i * 3;
      const b = info[owner[i]];
      // The floor: particles lie on the surface, so their middles touch it.
      const depth = floor - p[j + 1];
      if (depth > 0) {
        p[j + 1] += depth;
        b.touch = true;
        rub(i, 0, 1, 0, depth);
      }
      // What stays: its triangles in the cells within a radius of it.
      if (!st.list.length) continue;
      const sc = st.cell;
      const [ax0, ax1] = [
        Math.floor((p[j] - r) / sc),
        Math.floor((p[j] + r) / sc),
      ];
      const [ay0, ay1] = [
        Math.floor((p[j + 1] - r) / sc),
        Math.floor((p[j + 1] + r) / sc),
      ];
      const [az0, az1] = [
        Math.floor((p[j + 2] - r) / sc),
        Math.floor((p[j + 2] + r) / sc),
      ];
      stamp += 1;
      for (let a = ax0; a <= ax1; a++)
        for (let bb = ay0; bb <= ay1; bb++)
          for (let c = az0; c <= az1; c++) {
            const ids = st.grid.get(hk(a, bb, c));
            if (!ids) continue;
            for (const id of ids) {
              if (tried[id] === stamp) continue;
              tried[id] = stamp;
              const tri = st.list[id];
              const inside = nearest(
                statics,
                tri.t,
                p[j],
                p[j + 1],
                p[j + 2],
                near,
              );
              let dx = p[j] - near[0],
                dy = p[j + 1] - near[1],
                dz = p[j + 2] - near[2];
              const d = Math.hypot(dx, dy, dz);
              if (d >= r) continue;
              const [fx, fy, fz] = tri.n;
              // Which side it came from (a thin surface has two).
              const was =
                (x[j] - statics[tri.t]) * fx +
                (x[j + 1] - statics[tri.t + 1]) * fy +
                (x[j + 2] - statics[tri.t + 2]) * fz;
              const side = was < 0 ? -1 : 1;
              let nx, ny, nz, s;
              if (!inside && d > 1e-9) {
                nx = dx / d;
                ny = dy / d;
                nz = dz / d;
                s = d;
              } else {
                nx = fx * side;
                ny = fy * side;
                nz = fz * side;
                s = dx * nx + dy * ny + dz * nz;
              }
              const push = r - s;
              if (push <= 0) continue;
              p[j] += nx * push;
              p[j + 1] += ny * push;
              p[j + 2] += nz * push;
              b.touch = true;
              rub(i, nx, ny, nz, push);
            }
          }
    }
    // Each other: particles of different bodies, in the cells within a
    // cell of each one.
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      const [ax0, ax1] = [
        Math.floor((p[j] - cell) / cell),
        Math.floor((p[j] + cell) / cell),
      ];
      const [ay0, ay1] = [
        Math.floor((p[j + 1] - cell) / cell),
        Math.floor((p[j + 1] + cell) / cell),
      ];
      const [az0, az1] = [
        Math.floor((p[j + 2] - cell) / cell),
        Math.floor((p[j + 2] + cell) / cell),
      ];
      for (let a = ax0; a <= ax1; a++)
        for (let bb = ay0; bb <= ay1; bb++)
          for (let c = az0; c <= az1; c++) {
            const list = hash.get(hk(a, bb, c));
            if (!list) continue;
            for (const o of list) {
              if (o <= i || owner[o] === owner[i]) continue;
              const k = o * 3;
              const dx = p[j] - p[k],
                dy = p[j + 1] - p[k + 1],
                dz = p[j + 2] - p[k + 2];
              const d2 = dx * dx + dy * dy + dz * dz;
              const want = 2 * r;
              if (d2 >= cell * cell || d2 < 1e-18) continue;
              const d = Math.sqrt(d2);
              const si = asleep(i),
                so = asleep(o);
              if (si && so) continue;
              // The one below gives way less (shock propagation): a stack
              // holds rather than sinking into itself.
              const below = info[owner[i]].c[1] < info[owner[o]].c[1];
              // Across a face (the flatter particle's normal: an edge's
              // leans, and would push what rests by it off; the lower one's
              // when they're alike), apart by their distance across it, so
              // two flat faces rest flat on each other rather than on the
              // bumps of their particles. Elsewhere, as two balls.
              const li = Math.hypot(nrm[j], nrm[j + 1], nrm[j + 2]);
              const lo = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]);
              const mine =
                li > lo + 0.05 || (Math.abs(li - lo) <= 0.05 && below);
              const ln = (mine ? li : lo) || 1;
              let nx = mine ? -nrm[j] / ln : nrm[k] / ln,
                ny = mine ? -nrm[j + 1] / ln : nrm[k + 1] / ln,
                nz = mine ? -nrm[j + 2] / ln : nrm[k + 2] / ln;
              const across = nx * dx + ny * dy + nz * dz;
              const side = Math.sqrt(Math.max(0, d2 - across * across));
              let push;
              if (Math.max(li, lo) >= 0.85 && across > 0 && side < 1.4 * r)
                push = want - across;
              else {
                if (d >= want) continue;
                push = want - d;
                nx = dx / d;
                ny = dy / d;
                nz = dz / d;
              }
              if (push <= 0) continue;
              const wi = si ? 0 : so ? 1 : below ? 0.2 : 0.8;
              const wo = so ? 0 : si ? 1 : 1 - wi;
              p[j] += nx * push * wi;
              p[j + 1] += ny * push * wi;
              p[j + 2] += nz * push * wi;
              p[k] -= nx * push * wo;
              p[k + 1] -= ny * push * wo;
              p[k + 2] -= nz * push * wo;
              info[owner[i]].touch = true;
              info[owner[o]].touch = true;
              // Friction between them: each one's slide against the other's.
              const ix = p[j] - x[j],
                iy = p[j + 1] - x[j + 1],
                iz = p[j + 2] - x[j + 2];
              const ox = p[k] - x[k],
                oy = p[k + 1] - x[k + 1],
                oz = p[k + 2] - x[k + 2];
              if (wi)
                rub(
                  i,
                  nx,
                  ny,
                  nz,
                  push,
                  ox * wi + ix * (1 - wi),
                  oy * wi + iy * (1 - wi),
                  oz * wi + iz * (1 - wi),
                );
              if (wo)
                rub(
                  o,
                  -nx,
                  -ny,
                  -nz,
                  push,
                  ix * wo + ox * (1 - wo),
                  iy * wo + oy * (1 - wo),
                  iz * wo + oz * (1 - wo),
                );
            }
          }
    }
  }
  /** Each awake body back in its shape: its particles' best rigid fit. */
  function match() {
    for (const b of info) {
      if (b.asleep || !b.count) continue;
      let cx = 0,
        cy = 0,
        cz = 0;
      for (let i = b.start; i < b.start + b.count; i++) {
        cx += p[i * 3];
        cy += p[i * 3 + 1];
        cz += p[i * 3 + 2];
      }
      cx /= b.count;
      cy /= b.count;
      cz /= b.count;
      const A = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ];
      for (let i = b.start; i < b.start + b.count; i++) {
        const j = i * 3;
        const dx = p[j] - cx,
          dy = p[j + 1] - cy,
          dz = p[j + 2] - cz;
        for (let k = 0; k < 3; k++) {
          const q = rest[j + k];
          A[k][0] += dx * q;
          A[k][1] += dy * q;
          A[k][2] += dz * q;
        }
      }
      b.q = rotationOf(A, b.q, 6);
      b.c = [cx, cy, cz];
      const R = qmat(b.q);
      for (let i = b.start; i < b.start + b.count; i++) {
        const j = i * 3;
        const [qx, qy, qz] = [rest[j], rest[j + 1], rest[j + 2]];
        p[j] = cx + R[0][0] * qx + R[1][0] * qy + R[2][0] * qz;
        p[j + 1] = cy + R[0][1] * qx + R[1][1] * qy + R[2][1] * qz;
        p[j + 2] = cz + R[0][2] * qx + R[1][2] * qy + R[2][2] * qz;
        const [ax, ay, az] = [restN[j], restN[j + 1], restN[j + 2]];
        nrm[j] = R[0][0] * ax + R[1][0] * ay + R[2][0] * az;
        nrm[j + 1] = R[0][1] * ax + R[1][1] * ay + R[2][1] * az;
        nrm[j + 2] = R[0][2] * ax + R[1][2] * ay + R[2][2] * az;
      }
    }
  }

  // First, out of each other and the floor where they start, unmoving.
  rehash();
  for (let it = 0; it < 8; it++) {
    collide();
    match();
  }
  x.set(p);

  // The fall's frames, from where they were.
  const frames = record
    ? [info.map((b) => [b.from.slice(), [0, 0, 0, 1]])]
    : [];
  const SLEEP_V = 0.02 * scale;
  let t = 0;
  let steps = 0;
  const most = Math.round(Math.min(20, Math.max(0.5, seconds)) * fps);
  for (; steps < most; steps++) {
    for (let s = 0; s < sub; s++) {
      for (const b of info) b.touch = false;
      for (let i = 0; i < n; i++) {
        if (asleep(i)) continue;
        const j = i * 3;
        v[j + 1] -= g * dt;
        const sp = Math.hypot(v[j], v[j + 1], v[j + 2]);
        const k = sp > vmax ? vmax / sp : 1;
        p[j] = x[j] + v[j] * k * dt;
        p[j + 1] = x[j + 1] + v[j + 1] * k * dt;
        p[j + 2] = x[j + 2] + v[j + 2] * k * dt;
      }
      rehash();
      for (let it = 0; it < 2; it++) {
        collide();
        match();
      }
      for (const b of info) {
        if (b.asleep) continue;
        // Touching something, it slows fast, its spin faster: a settle, not
        // a bounce.
        const keep = b.touch ? 1 - 2.2 * dt : 1;
        const spin = b.touch ? 1 - 6 * dt : 1;
        let mx = 0,
          my = 0,
          mz = 0;
        for (let i = b.start; i < b.start + b.count; i++) {
          const j = i * 3;
          for (let k = 0; k < 3; k++) v[j + k] = (p[j + k] - x[j + k]) / dt;
          mx += v[j];
          my += v[j + 1];
          mz += v[j + 2];
        }
        mx /= b.count;
        my /= b.count;
        mz /= b.count;
        let top = 0;
        for (let i = b.start; i < b.start + b.count; i++) {
          const j = i * 3;
          v[j] = mx * keep + (v[j] - mx) * spin;
          v[j + 1] = my * keep + (v[j + 1] - my) * spin;
          v[j + 2] = mz * keep + (v[j + 2] - mz) * spin;
          x[j] = p[j];
          x[j + 1] = p[j + 1];
          x[j + 2] = p[j + 2];
          top = Math.max(top, Math.hypot(v[j], v[j + 1], v[j + 2]));
        }
        b.speed = top;
      }
    }
    t += 1 / fps;
    let all = true;
    for (const b of info) {
      if (b.asleep) continue;
      b.still = b.speed < SLEEP_V && t > 0.25 ? b.still + 1 : 0;
      if (b.still >= 18) {
        b.asleep = true;
        for (let i = b.start; i < b.start + b.count; i++)
          v.fill(0, i * 3, i * 3 + 3);
      } else all = false;
    }
    if (record && steps % 2 === 0)
      frames.push(info.map((b) => [b.c.slice(), b.q.slice()]));
    if (all) break;
  }
  if (record) frames.push(info.map((b) => [b.c.slice(), b.q.slice()]));
  return {
    moves: info.map((b) => ({ from: b.from, to: b.c, q: b.q })),
    seconds: Math.round(t * 100) / 100,
    rested: info.every((b) => b.asleep),
    ...(record ? { frames } : {}),
  };
}

/** Points over triangles `tris`, about `step` apart (every corner too). */
function samples(tris, step, fn) {
  for (let t = 0; t + 8 < tris.length; t += 9) {
    const ax = tris[t],
      ay = tris[t + 1],
      az = tris[t + 2];
    const ux = tris[t + 3] - ax,
      uy = tris[t + 4] - ay,
      uz = tris[t + 5] - az;
    const vx = tris[t + 6] - ax,
      vy = tris[t + 7] - ay,
      vz = tris[t + 8] - az;
    const edge = Math.max(
      Math.hypot(ux, uy, uz),
      Math.hypot(vx, vy, vz),
      Math.hypot(ux - vx, uy - vy, uz - vz),
    );
    const n = Math.min(48, Math.max(1, Math.ceil(edge / step)));
    for (let i = 0; i <= n; i++)
      for (let j = 0; i + j <= n; j++)
        fn(
          ax + (ux * i + vx * j) / n,
          ay + (uy * i + vy * j) / n,
          az + (uz * i + vz * j) / n,
        );
  }
}

/** How far each body (`bodies`: its triangles where it rests, 9 numbers
    each) comes down onto what's under it, the air its shell of particles
    left (a particle's width) taken out: onto the floor, the triangles of
    what stays (`statics`) and the bodies already lowered, lowest first.
    No more than `reach`: one resting on its side against a wall, with air
    under it, stays. One sunk into the floor comes up (a negative drop). */
export function lowerOnto({ bodies, statics = [], floor = 0, reach = 0.05 }) {
  const lows = bodies.map((t) => {
    let lo = Infinity;
    for (let i = 1; i < t.length; i += 3) lo = Math.min(lo, t[i]);
    return lo;
  });
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (const t of bodies)
    for (let i = 0; i + 2 < t.length; i += 3) {
      x0 = Math.min(x0, t[i]);
      x1 = Math.max(x1, t[i]);
      z0 = Math.min(z0, t[i + 2]);
      z1 = Math.max(z1, t[i + 2]);
    }
  if (!Number.isFinite(x0)) return bodies.map(() => 0);
  const cell = Math.max((x1 - x0 + z1 - z0) / 160, reach);
  const grid = new Map();
  const tris = [];
  // A triangle seen from above: its corners (x, z) and heights, by cell.
  const add = (arr, dy = 0) => {
    for (let t = 0; t + 8 < arr.length; t += 9) {
      const ax = arr[t],
        az = arr[t + 2],
        bx = arr[t + 3],
        bz = arr[t + 5],
        cx = arr[t + 6],
        cz = arr[t + 8];
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-12) continue;
      const lx = Math.min(ax, bx, cx),
        hx = Math.max(ax, bx, cx),
        lz = Math.min(az, bz, cz),
        hz = Math.max(az, bz, cz);
      if (hx < x0 || lx > x1 || hz < z0 || lz > z1) continue;
      const id = tris.length;
      tris.push([
        ax,
        arr[t + 1] - dy,
        az,
        bx,
        arr[t + 4] - dy,
        bz,
        cx,
        arr[t + 7] - dy,
        cz,
        area,
      ]);
      for (
        let i = Math.floor(Math.max(lx, x0) / cell);
        i <= Math.floor(Math.min(hx, x1) / cell);
        i++
      )
        for (
          let k = Math.floor(Math.max(lz, z0) / cell);
          k <= Math.floor(Math.min(hz, z1) / cell);
          k++
        ) {
          const key = cellKey(i, 0, k);
          const list = grid.get(key);
          if (list) list.push(id);
          else grid.set(key, [id]);
        }
    }
  };
  /** The highest surface at (x, z) no higher than `top`, or the floor. */
  const under = (x, z, top) => {
    let best = floor <= top ? floor : -Infinity;
    for (const id of grid.get(
      cellKey(Math.floor(x / cell), 0, Math.floor(z / cell)),
    ) || []) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz, area] = tris[id];
      const u = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / area;
      const v = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / area;
      const w = 1 - u - v;
      if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
      const y = ay * u + by * v + cy * w;
      if (y <= top && y > best) best = y;
    }
    return best;
  };
  add(statics);
  const drops = bodies.map(() => 0);
  const order = bodies.map((_, i) => i).sort((a, b) => lows[a] - lows[b]);
  // What rests on a body lowered comes down by as much, and its own air.
  let most = 0;
  for (const bi of order) {
    let gap = Infinity;
    // A surface just above a point counts as under it: touching, not air.
    samples(bodies[bi], reach / 2, (x, y, z) => {
      gap = Math.min(gap, y - under(x, z, y + reach * 0.3));
    });
    drops[bi] = gap > 0 && gap <= reach + most ? gap : 0;
    // Into the floor (a round shell rests a little inside its curve): up.
    if (lows[bi] < floor) drops[bi] = lows[bi] - floor;
    most = Math.max(most, drops[bi]);
    add(bodies[bi], drops[bi]);
  }
  return drops;
}
