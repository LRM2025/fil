/* Several models in one scene (the 3D editor's Arrange, Copies, Scatter
   and Drop; scene.js makes them): the settings a scatter keeps in its
   part's extras, and where its copies go, from a seed, so the same
   settings always scatter the same way. Plain data and arithmetic, no
   three.js: the server checks the agent's commands with it. */

export const AXES = ['x', 'y', 'z'];
// Where parts line up on an axis: their lowest sides, middles or highest.
export const ALIGN_TO = { min: 'Lowest', center: 'Middle', max: 'Highest' };
// The most linked copies a step makes, instances a scatter has, and parts
// (and instances) one Drop lets fall.
export const COPIES_MOST = 60;
export const SCATTER_MOST = 2000;
export const DROP_MOST = 200;
export const AREAS = { circle: 'Round', square: 'Square' };

/* A scatter: `on` the floor (an area of it: `area` round or square,
   `spread` across and deep in the scene's units, null for about three
   times what's there, around `center` [x, z], null for the scene's
   middle) or a part's
   surface (its id); `count` copies, each `scale` times as large between
   two values, turned about its up by up to `turn` degrees and tipped by
   up to `tilt`, standing up from the surface it's on (`align`) or upright;
   `gap` the least room between them (0: as wide as one, so they don't
   overlap), `avoid` keeping off the parts on the floor, `seed` which of
   the ways it can go. */
export const SCATTER = {
  on: 'floor',
  count: 24,
  area: 'circle',
  spread: null,
  center: null,
  scale: [0.8, 1.2],
  turn: 360,
  tilt: 0,
  align: false,
  gap: 0,
  avoid: true,
  seed: 1,
};

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi, d) => (finite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const PART = /^[\w-]{1,24}$/;

/** A scatter's settings as kept: every field there and in range. */
export function normalScatter(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const two = (v, lo, hi, d) =>
    Array.isArray(v) && v.length === 2 && v.every(finite)
      ? v.map((x) => Math.min(hi, Math.max(lo, x)))
      : d;
  const scale = two(r.scale, 0.05, 20, SCATTER.scale).sort((a, b) => a - b);
  return {
    on:
      typeof r.on === 'string' && (r.on === 'floor' || PART.test(r.on))
        ? r.on
        : 'floor',
    count: Math.round(clamp(r.count, 1, SCATTER_MOST, SCATTER.count)),
    area: Object.hasOwn(AREAS, r.area) ? r.area : SCATTER.area,
    spread: two(r.spread, 0.01, 1e4, null),
    center: two(r.center, -1e4, 1e4, null),
    scale,
    turn: clamp(r.turn, 0, 360, SCATTER.turn),
    tilt: clamp(r.tilt, 0, 90, SCATTER.tilt),
    align: typeof r.align === 'boolean' ? r.align : SCATTER.align,
    gap: clamp(r.gap, 0, 1e3, SCATTER.gap),
    avoid: typeof r.avoid === 'boolean' ? r.avoid : SCATTER.avoid,
    seed: Math.round(clamp(r.seed, 0, 1e6, SCATTER.seed)),
    // Kept with it: what it scatters (a name to show), and whether Drop
    // has moved its copies since (scattering again starts them anew).
    ...(typeof r.of === 'string' && r.of.trim()
      ? { of: r.of.replace(/\s+/g, ' ').trim().slice(0, 60) }
      : {}),
    ...(r.dropped === true ? { dropped: true } : {}),
  };
}

/** A random number generator from `seed` (mulberry32): numbers 0 to 1. */
export function random(seed) {
  let a = (Math.floor(seed) + 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where scatter `s` (normalScatter's) puts its copies: each { p, n,
    scale, turn, tilt, tiltAround } (a point, the surface's normal there,
    and degrees). On the floor: `floor` its height, `area` { center [x, z],
    spread [w, d] } where `s` leaves them out, `avoid` boxes [x0, z0, x1, z1]
    to keep off. On a surface: `tris` its triangles in the world (9 numbers
    each). `radius` is a copy's footprint at scale 1, for its room. They
    keep `gap` apart where they can; where they can't (too many for the
    room), the gap is let go a little at a time, so there are always
    `count` of them. */
export function scatterPlaces(
  s,
  { floor = 0, area, avoid = [], tris = null, radius = 0.1 },
) {
  const rnd = random(s.seed);
  const out = [];
  const meanScale = (s.scale[0] + s.scale[1]) / 2;
  // Centre to centre: two copies side by side, and the gap between.
  let room = radius * 2 * meanScale + s.gap;
  const center = s.center || area?.center || [0, 0];
  const size = s.spread || area?.spread || [4, 4];
  // A surface's faces, by area, to pick from; upright copies only on
  // faces looking up.
  let pickTri = null;
  if (tris && tris.length >= 9) {
    const sums = [];
    const ids = [];
    let total = 0;
    for (let t = 0; t + 8 < tris.length; t += 9) {
      const ux = tris[t + 3] - tris[t],
        uy = tris[t + 4] - tris[t + 1],
        uz = tris[t + 5] - tris[t + 2];
      const vx = tris[t + 6] - tris[t],
        vy = tris[t + 7] - tris[t + 1],
        vz = tris[t + 8] - tris[t + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const a = Math.hypot(nx, ny, nz) / 2;
      if (a < 1e-12 || (!s.align && ny / (2 * a) < 0.3)) continue;
      total += a;
      sums.push(total);
      ids.push(t);
    }
    if (total > 0)
      pickTri = () => {
        const want = rnd() * total;
        let lo = 0,
          hi = sums.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (sums[mid] < want) lo = mid + 1;
          else hi = mid;
        }
        const t = ids[lo];
        let a = rnd(),
          b = rnd();
        if (a + b > 1) [a, b] = [1 - a, 1 - b];
        const p = [0, 1, 2].map(
          (k) =>
            tris[t + k] +
            (tris[t + 3 + k] - tris[t + k]) * a +
            (tris[t + 6 + k] - tris[t + k]) * b,
        );
        const ux = tris[t + 3] - tris[t],
          uy = tris[t + 4] - tris[t + 1],
          uz = tris[t + 5] - tris[t + 2];
        const vx = tris[t + 6] - tris[t],
          vy = tris[t + 7] - tris[t + 1],
          vz = tris[t + 8] - tris[t + 2];
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const l = Math.hypot(...n) || 1;
        return { p, n: n.map((x) => x / l) };
      };
  }
  const onFloor = () => {
    let x, z;
    do {
      x = rnd() * 2 - 1;
      z = rnd() * 2 - 1;
    } while (s.area === 'circle' && x * x + z * z > 1);
    return {
      p: [center[0] + (x * size[0]) / 2, floor, center[1] + (z * size[1]) / 2],
      n: [0, 1, 0],
    };
  };
  const where = pickTri || onFloor;
  const cell = () => Math.max(room, 1e-6);
  let grid = new Map();
  const key = (p) =>
    `${Math.floor(p[0] / cell())},${Math.floor(p[1] / cell())},${Math.floor(p[2] / cell())}`;
  const rebuild = () => {
    grid = new Map();
    for (const o of out) {
      const k = key(o.p);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(o);
    }
  };
  const roomy = (p, need) => {
    const [cx, cy, cz] = p.map((v) => Math.floor(v / cell()));
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++)
          for (const o of grid.get(`${cx + a},${cy + b},${cz + c}`) || [])
            if (Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) < need)
              return false;
    return true;
  };
  const clear = (p, r) =>
    !s.avoid ||
    pickTri ||
    !avoid.some(
      ([x0, z0, x1, z1]) =>
        p[0] > x0 - r && p[0] < x1 + r && p[2] > z0 - r && p[2] < z1 + r,
    );
  let misses = 0;
  let free = false;
  let guard = 0;
  while (out.length < s.count && guard++ < s.count * 400) {
    const at = where();
    const k = s.scale[0] + (s.scale[1] - s.scale[0]) * rnd();
    const turn = (rnd() - 0.5) * s.turn;
    const tilt = rnd() * s.tilt;
    const tiltAround = rnd() * 360;
    if (
      (!free && !clear(at.p, radius * k)) ||
      (room > 1e-6 && !roomy(at.p, room))
    ) {
      // Too crowded where they can go: less room each time, then none
      // (and, last, the parts to keep off let in).
      if (++misses > 40) {
        misses = 0;
        room *= 0.8;
        if (room < radius * 0.05) {
          room = 0;
          free = true;
        }
        rebuild();
      }
      continue;
    }
    misses = 0;
    const o = { p: at.p, n: at.n, scale: k, turn, tilt, tiltAround };
    out.push(o);
    if (room > 1e-6) {
      const kk = key(o.p);
      if (!grid.has(kk)) grid.set(kk, []);
      grid.get(kk).push(o);
    }
  }
  return out;
}

/** A part made earlier in the same reply, named for the agent's later
    changes in it ("@Bowl"): the editor finds it when it gets there. */
export const PART_REF = /^@[^@\s][^@]{0,59}$/;

/* A part's pivot's spots (pivot.js; Part › Transform, the agent's
   set_pivot): where in the part's own box, as shares across it from left
   to right, bottom to top and back to front. Named in words, any of them
   together ("bottom left", "left edge", "top back"): what isn't said is the
   middle of that way. */
const SPOT_WORDS = [
  [/\bleft\b/, 0, 0],
  [/\bright\b/, 0, 1],
  [/\b(bottom|base|foot|feet)\b/, 1, 0],
  [/\btop\b/, 1, 1],
  [/\bback\b/, 2, 0],
  [/\bfront\b/, 2, 1],
];
/** The shares [across, up, deep] a spot means (words, or the shares
    themselves), or null when it isn't one. */
export function pivotSpot(v) {
  if (Array.isArray(v))
    return v.length === 3 &&
      v.every((x) => typeof x === 'number' && x >= 0 && x <= 1)
      ? v.slice()
      : null;
  if (typeof v !== 'string') return null;
  const w = v.toLowerCase();
  const at = [0.5, 0.5, 0.5];
  let named = /\b(middle|cent(er|re))\b/.test(w);
  for (const [re, i, x] of SPOT_WORDS)
    if (re.test(w)) {
      at[i] = x;
      named = true;
    }
  return named ? at : null;
}
/** Spot `at`'s name ("Bottom left", "Middle"), or null when it's between
    the ones that have one. */
export function pivotSpotName([u, v, w]) {
  const word = (x, lo, hi) =>
    x === 0 ? lo : x === 1 ? hi : x === 0.5 ? '' : null;
  const said = [
    word(v, 'bottom', 'top'),
    word(u, 'left', 'right'),
    word(w, 'back', 'front'),
  ];
  if (said.includes(null)) return null;
  const s = said.filter(Boolean).join(' ') || 'middle';
  return s[0].toUpperCase() + s.slice(1);
}
