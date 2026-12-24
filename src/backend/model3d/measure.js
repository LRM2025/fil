/* Where things stand against each other, measured on their triangles
   (scene.js worldTriangles: 9 numbers a triangle, in the world), for the
   3D agent: what each object rests on and how far off it is (floating
   above it or sunk into it), what it runs into, and where a part goes to
   sit on another or stand beside it. Pure: no three.js. */

/** Triangles seen from above, by cell: `top(x, z, below)` the highest
    surface at (x, z) no higher than `below` (null: none), `bottom(x, z)`
    the lowest. `box` [x0, y0, z0, x1, y1, z1] of all of them. */
export function surfaces(tris, cells = 96) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const x = tris[i],
      y = tris[i + 1],
      z = tris[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const box = [x0, y0, z0, x1, y1, z1];
  if (!Number.isFinite(x0))
    return { box, top: () => null, bottom: () => null, empty: true };
  const cell = Math.max((x1 - x0 + z1 - z0) / cells, 1e-4);
  const grid = new Map();
  const list = [];
  const key = (i, k) => i * 73856093 + k * 19349663;
  for (let t = 0; t + 8 < tris.length; t += 9) {
    const ax = tris[t],
      az = tris[t + 2],
      bx = tris[t + 3],
      bz = tris[t + 5],
      cx = tris[t + 6],
      cz = tris[t + 8];
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    // Edge-on from above (a wall): no surface to stand on.
    if (Math.abs(area) < 1e-14) continue;
    const id = list.length;
    list.push(t, area);
    const lx = Math.min(ax, bx, cx),
      hx = Math.max(ax, bx, cx),
      lz = Math.min(az, bz, cz),
      hz = Math.max(az, bz, cz);
    for (let i = Math.floor(lx / cell); i <= Math.floor(hx / cell); i++)
      for (let k = Math.floor(lz / cell); k <= Math.floor(hz / cell); k++) {
        const g = grid.get(key(i, k));
        if (g) g.push(id);
        else grid.set(key(i, k), [id]);
      }
  }
  /** Each surface's height at (x, z): fn(y). */
  const each = (x, z, fn) => {
    for (const id of grid.get(
      key(Math.floor(x / cell), Math.floor(z / cell)),
    ) || []) {
      const t = list[id],
        area = list[id + 1];
      const ax = tris[t],
        ay = tris[t + 1],
        az = tris[t + 2],
        bx = tris[t + 3],
        by = tris[t + 4],
        bz = tris[t + 5],
        cx = tris[t + 6],
        cy = tris[t + 7],
        cz = tris[t + 8];
      const u = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / area;
      const v = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / area;
      const w = 1 - u - v;
      if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
      fn(ay * u + by * v + cy * w);
    }
  };
  return {
    box,
    top(x, z, below = Infinity) {
      let best = null;
      each(x, z, (y) => {
        if (y <= below && (best === null || y > best)) best = y;
      });
      return best;
    },
    bottom(x, z) {
      let best = null;
      each(x, z, (y) => {
        if (best === null || y < best) best = y;
      });
      return best;
    },
  };
}

/** Points to test a body by: its triangles' corners and middles (at most
    `most`, evenly picked), those within `band` of its lowest point only
    when `band` is given. */
export function pointsOf(tris, { band = null, most = 1500 } = {}) {
  let lo = Infinity;
  for (let i = 1; i < tris.length; i += 3) lo = Math.min(lo, tris[i]);
  const pts = [];
  // A big body tested all over: every so many triangles.
  const every =
    band === null ? Math.max(1, Math.floor(tris.length / 9 / most)) * 9 : 9;
  for (let t = 0; t + 8 < tris.length; t += every) {
    const ys = [tris[t + 1], tris[t + 4], tris[t + 7]];
    if (band !== null && Math.min(...ys) > lo + band) continue;
    for (let j = 0; j < 9; j += 3)
      if (band === null || tris[t + j + 1] <= lo + band)
        pts.push(tris[t + j], tris[t + j + 1], tris[t + j + 2]);
    pts.push(
      (tris[t] + tris[t + 3] + tris[t + 6]) / 3,
      (ys[0] + ys[1] + ys[2]) / 3,
      (tris[t + 2] + tris[t + 5] + tris[t + 8]) / 3,
    );
  }
  const n = pts.length / 3;
  if (n <= most) return pts;
  const out = [];
  const step = n / most;
  for (let i = 0; i < most; i++) {
    const j = Math.floor(i * step) * 3;
    out.push(pts[j], pts[j + 1], pts[j + 2]);
  }
  return out;
}

const overXZ = (b, x, z, pad = 0) =>
  x >= b[0] - pad && x <= b[3] + pad && z >= b[2] - pad && z <= b[5] + pad;
const boxesMeet = (a, b, pad = 0) =>
  a[0] <= b[3] + pad &&
  b[0] <= a[3] + pad &&
  a[1] <= b[4] + pad &&
  b[1] <= a[4] + pad &&
  a[2] <= b[5] + pad &&
  b[2] <= a[5] + pad;

/** What each object rests on, and what it runs into. `objects`: [{ id,
    tris }] in the world, `floor` the floor's height. Each gets { on (an
    id, 'floor' or null: in the air over nothing), gap (metres: above 0 it
    floats that high over it, below 0 it's sunk that deep into it), into
    ([ids] it runs into) }. `touch` is how close counts as touching. */
export function relations(objects, { floor = 0, touch = 0.004 } = {}) {
  const solid = objects
    .map((o) => ({ ...o, s: surfaces(o.tris) }))
    .filter((o) => !o.s.empty);
  const out = {};
  for (const o of solid) {
    const [, lo, , , hi] = o.s.box;
    const h = Math.max(hi - lo, 1e-4);
    // Its lowest points: where it would touch what's under it.
    const pts = pointsOf(o.tris, { band: Math.max(0.003, h * 0.2), most: 600 });
    // The least gap to each thing under it: the floor and the others.
    const gaps = new Map();
    const consider = (on, gap) => {
      if (!gaps.has(on) || gap < gaps.get(on)) gaps.set(on, gap);
    };
    for (let i = 0; i < pts.length; i += 3) {
      const [x, y, z] = [pts[i], pts[i + 1], pts[i + 2]];
      if (Number.isFinite(floor)) consider('floor', y - floor);
      for (const b of solid) {
        if (b === o || !overXZ(b.s.box, x, z)) continue;
        // The surface under the point, or one it has sunk below (down to
        // half its own height).
        const s = b.s.top(x, z, y + h * 0.5);
        if (s === null) continue;
        // Under the other altogether (below its lowest there, by more than
        // a hair): not standing on it.
        const under = b.s.bottom(x, z);
        if (s > y && under !== null && under > y + 1e-4) continue;
        consider(b.id, y - s);
      }
    }
    // What it touches holds it (another thing before the floor); what it's
    // sunk into while touching another, it runs into; else what it's sunk
    // into, or the nearest under it.
    const list = [...gaps].sort(
      (p, q) => (p[0] === 'floor') - (q[0] === 'floor'),
    );
    const touching = list.find(([, g]) => Math.abs(g) <= touch);
    const sunk = list.filter(([, g]) => g < -touch).sort((p, q) => p[1] - q[1]);
    const near = list.filter(([, g]) => g > touch).sort((p, q) => p[1] - q[1]);
    const [on, gap] = touching
      ? [touching[0], 0]
      : sunk.length
        ? sunk[0]
        : near.length
          ? near[0]
          : [null, null];
    out[o.id] = {
      on,
      gap,
      into: touching
        ? sunk.map(([id]) => id).filter((id) => id !== 'floor')
        : [],
    };
    if (touching && sunk.some(([id]) => id === 'floor'))
      out[o.id].below = -sunk.find(([id]) => id === 'floor')[1];
  }
  // Running into each other: points of one inside the other's volume
  // (between its lowest and highest surface there), past `touch`.
  for (let a = 0; a < solid.length; a++)
    for (let b = a + 1; b < solid.length; b++) {
      const A = solid[a],
        B = solid[b];
      if (!boxesMeet(A.s.box, B.s.box, -touch)) continue;
      const inside = (P, Q) => {
        const pts = pointsOf(P.tris, { most: 1200 });
        let n = 0;
        for (let i = 0; i < pts.length; i += 3) {
          const [x, y, z] = [pts[i], pts[i + 1], pts[i + 2]];
          if (
            !overXZ(Q.s.box, x, z, -touch) ||
            y < Q.s.box[1] + touch ||
            y > Q.s.box[4] - touch
          )
            continue;
          const top = Q.s.top(x, z);
          const bot = Q.s.bottom(x, z);
          if (
            top !== null &&
            bot !== null &&
            y < top - touch &&
            y > bot + touch
          )
            n++;
        }
        return n;
      };
      // Resting on it (or sunk into it) is said by its gap.
      if (out[A.id]?.on === B.id || out[B.id]?.on === A.id) continue;
      const n = inside(A, B) + inside(B, A);
      if (n >= 3) {
        if (!out[A.id].into.includes(B.id)) out[A.id].into.push(B.id);
        if (!out[B.id].into.includes(A.id)) out[B.id].into.push(A.id);
      }
    }
  return out;
}

/** How far body `tris` comes down onto `under` (triangles it may land on)
    or the floor before touching, from where it is: the distance (below 0:
    it has to come up that much, being sunk), or null with nothing under
    it. */
export function dropOnto(tris, under, { floor = -Infinity } = {}) {
  const s = surfaces(under);
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 1; i < tris.length; i += 3)
    ((lo = Math.min(lo, tris[i])), (hi = Math.max(hi, tris[i])));
  const h = Math.max(hi - lo, 1e-4);
  const pts = pointsOf(tris, { band: Math.max(0.003, h * 0.35), most: 1500 });
  let gap = Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const [x, y, z] = [pts[i], pts[i + 1], pts[i + 2]];
    if (Number.isFinite(floor)) gap = Math.min(gap, y - floor);
    if (s.empty || !overXZ(s.box, x, z)) continue;
    // Anything under the point, even what it's sunk into (all the way
    // through the body's height).
    const top = s.top(x, z, y + h);
    if (top !== null) gap = Math.min(gap, y - top);
  }
  return Number.isFinite(gap) ? gap : null;
}
