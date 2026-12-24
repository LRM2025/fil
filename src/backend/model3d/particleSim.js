/* Particles moving (pure, no Three.js: particlePlay.js draws what this works
   out, particleThumbs.js too). A fixed step, each particle's own numbers from
   its seed and the order it was born in: the same settings and times give the
   same picture, whatever the frame rate, so a render is the same twice and a
   time can be worked out from the last few seconds alone. */

import {
  defaultPicture,
  particleCount,
  particleLongest,
  pictureCells,
  unitOf,
} from './particleKinds.js';

export const STEP = 1 / 60;
const TAU = Math.PI * 2;

/** A number from two (a particle's start, from the seed and its place in line). */
const hash = (a, b) => {
  let h =
    Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(b + 0x165667b1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2d2f6e6d);
  return (h ^ (h >>> 13)) >>> 0;
};

/** A hex colour as linear [r, g, b] (as materials work in). */
export function linearOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
}

/* What particles that hit parts (hit) hit: the parts' solid spans, column by
   column over the scene, worked out from above. Each of `cells` columns a
   side holds where it's solid, low to high ([y0, y1, y2, y3…]): a closed
   part's top and bottom pair up, and a surface alone (a canopy, a sheet
   lying down) is a thin slab under it. An upright sheet with no thickness
   covers no column, so they pass it. */
const COLUMNS = 96;
// A top whose face is steeper than 60° (its way up under half up) isn't stood on.
const STEEP = 0.5;
/** The columns of triangles `tris` (x y z of each corner, nine a triangle,
    in the particles' space): { x0, z0, cell, n, starts, ys }, or null. */
export function columnsOf(tris, { cells = COLUMNS } = {}) {
  const T = Math.floor(tris.length / 9);
  if (!T) return null;
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (let i = 0; i < T * 9; i += 3) {
    x0 = Math.min(x0, tris[i]);
    x1 = Math.max(x1, tris[i]);
    z0 = Math.min(z0, tris[i + 2]);
    z1 = Math.max(z1, tris[i + 2]);
  }
  const cell = Math.max(x1 - x0, z1 - z0, 1e-6) / cells;
  x0 -= cell;
  z0 -= cell;
  const n = cells + 2;
  const hits = Array.from({ length: n * n }, () => null);
  for (let t = 0; t < T; t++) {
    const o = t * 9;
    const ax = tris[o],
      ay = tris[o + 1],
      az = tris[o + 2];
    const bx = tris[o + 3],
      by = tris[o + 4],
      bz = tris[o + 5];
    const cx = tris[o + 6],
      cy = tris[o + 7],
      cz = tris[o + 8];
    // Its shadow from above, and the columns whose middles it covers.
    const d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(d) < cell * cell * 1e-6) continue;
    // Which way it faces, turned up: how steep it is, and which way is down it.
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const nl = Math.hypot(nx, ny, nz) || 1;
    const up = ny < 0 ? -1 / nl : 1 / nl;
    nx *= up;
    ny *= up;
    nz *= up;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / cell - 0.5));
    const i1 = Math.min(
      n - 1,
      Math.floor((Math.max(ax, bx, cx) - x0) / cell - 0.5),
    );
    const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / cell - 0.5));
    const k1 = Math.min(
      n - 1,
      Math.floor((Math.max(az, bz, cz) - z0) / cell - 0.5),
    );
    for (let i = i0; i <= i1; i++)
      for (let k = k0; k <= k1; k++) {
        const px = x0 + (i + 0.5) * cell;
        const pz = z0 + (k + 0.5) * cell;
        const u = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) / d;
        const v = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) / d;
        if (u < 0 || v < 0 || u + v > 1) continue;
        (hits[k * n + i] ||= []).push([
          ay + (by - ay) * u + (cy - ay) * v,
          nx,
          ny,
          nz,
        ]);
      }
  }
  const starts = new Int32Array(n * n + 1);
  const ys = [];
  // Each span's top: its face's way up (x, y, z), y how flat it is.
  const tops = [];
  const thin = cell * 0.5;
  for (let c = 0; c < n * n; c++) {
    starts[c] = ys.length;
    const h = hits[c];
    if (!h) continue;
    h.sort((a, b) => a[0] - b[0]);
    // (Two triangles meeting over a column's middle give it once.)
    const one = [];
    for (const y of h)
      if (!one.length || y[0] - one[one.length - 1][0] > thin * 0.02)
        one.push(y);
    let j = 0;
    for (; j + 1 < one.length; j += 2)
      (ys.push(one[j][0], one[j + 1][0]),
        tops.push(one[j + 1][1], one[j + 1][2], one[j + 1][3]));
    if (j < one.length)
      (ys.push(one[j][0] - thin, one[j][0]),
        tops.push(one[j][1], one[j][2], one[j][3]));
  }
  starts[n * n] = ys.length;
  return {
    x0,
    z0,
    cell,
    n,
    starts,
    ys: Float32Array.from(ys),
    tops: Float32Array.from(tops),
  };
}

/** Particles `spec` (particleKinds.js) moving. `host`, each optional:
    matrix() the emitter's 16 elements as the scene has it (null: it's hidden,
    none leave), sample(k, out) where the `k`th leaves its surface ({ x, y, z,
    nx, ny, nz } in the scene; false: it has none), force(i, out) where force
    `i`'s part is ({ x, y, z }), floor() the floor's height. */
export function createSim(spec, host = {}, { scale = 1 } = {}) {
  let p = spec;
  let colors = [];
  let cap = 0;
  let x,
    y,
    z,
    vx,
    vy,
    vz,
    age,
    life,
    size,
    rot,
    spin,
    phase,
    pick,
    hx,
    hy,
    hz,
    src,
    held;
  // Its picture's points (from a picture), and their colours as materials work in.
  let pic = null;
  let picRgb = null;
  let all = [];
  let live = 0;
  let n = 0; // Steps since it began.
  let on = false;
  let paused = false;
  let startedAt = 0; // The step it started on.
  let lastCycle = -1;
  let bank = 0;
  let born = 0;
  let done = false;
  let applied = 0;
  let cueKey = '';
  // Whether it's where at() last left it.
  let timed = false;
  const out = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, src: -1 };
  const force = { x: 0, y: 0, z: 0 };
  const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

  const allocate = (next) => {
    const had = cap && {
      x,
      y,
      z,
      vx,
      vy,
      vz,
      age,
      life,
      size,
      rot,
      spin,
      phase,
      pick,
      hx,
      hy,
      hz,
      src,
      held,
    };
    cap = next;
    const make = (a) => {
      const f = new Float32Array(cap);
      if (a) f.set(a.subarray(0, Math.min(cap, a.length)));
      return f;
    };
    x = make(had?.x);
    y = make(had?.y);
    z = make(had?.z);
    vx = make(had?.vx);
    vy = make(had?.vy);
    vz = make(had?.vz);
    age = make(had?.age);
    life = make(had?.life);
    size = make(had?.size);
    rot = make(had?.rot);
    spin = make(had?.spin);
    phase = make(had?.phase);
    pick = make(had?.pick);
    hx = make(had?.hx);
    hy = make(had?.hy);
    hz = make(had?.hz);
    src = make(had?.src);
    held = make(had?.held);
    all = [
      x,
      y,
      z,
      vx,
      vy,
      vz,
      age,
      life,
      size,
      rot,
      spin,
      phase,
      pick,
      hx,
      hy,
      hz,
      src,
      held,
    ];
    live = Math.min(live, cap);
  };
  const setSpec = (next) => {
    p = next;
    colors = next.colors.map(linearOf);
    pic =
      next.from === 'picture'
        ? pictureCells(next.picture) || pictureCells(defaultPicture())
        : null;
    picRgb =
      pic &&
      Float32Array.from(pic.rgb, (c) =>
        c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
      );
    const want = particleCount(next, scale);
    if (want !== cap) allocate(want);
  };
  setSpec(spec);

  /** Where a new one leaves from, in the emitter's own lengths, and which
      way is out from there. */
  const shape = (r) => {
    const u = unitOf(p);
    const [ax, ay, az] = p.area;
    let lx = 0,
      ly = 0,
      lz = 0,
      nx = 0,
      ny = 1,
      nz = 0;
    out.src = -1;
    if (p.from === 'picture' && pic?.n) {
      // Upright, facing its front: one of its pixels, anywhere in it.
      const W = ax * u;
      const H = W / (p.picture?.aspect || 1);
      const j = Math.min(pic.n - 1, Math.floor(r() * pic.n));
      lx = (pic.x[j] + (r() - 0.5) / 256 - 0.5) * W;
      ly = (0.5 - pic.y[j] + (r() - 0.5) / 256) * H;
      nx = ny = 0;
      nz = 1;
      out.src = j;
    } else if (p.from === 'box') {
      lx = (r() - 0.5) * ax * u;
      ly = (r() - 0.5) * ay * u;
      lz = (r() - 0.5) * az * u;
      const l = Math.hypot(lx, ly, lz) || 1;
      nx = lx / l;
      ny = ly / l;
      nz = lz / l;
    } else if (p.from === 'plane') {
      lx = (r() - 0.5) * ax * u;
      lz = (r() - 0.5) * az * u;
    } else if (p.from === 'ring' || p.from === 'sphere') {
      const a = r() * TAU;
      if (p.from === 'ring') {
        nx = Math.cos(a);
        ny = 0;
        nz = Math.sin(a);
        lx = (nx * ax * u) / 2;
        lz = (nz * az * u) / 2;
      } else {
        const c = r() * 2 - 1;
        const s = Math.sqrt(1 - c * c);
        nx = s * Math.cos(a);
        ny = c;
        nz = s * Math.sin(a);
        const k = Math.cbrt(r());
        lx = (nx * k * ax * u) / 2;
        ly = (ny * k * ay * u) / 2;
        lz = (nz * k * az * u) / 2;
      }
    }
    out.x = lx;
    out.y = ly;
    out.z = lz;
    out.nx = nx;
    out.ny = ny;
    out.nz = nz;
  };

  const birth = (m) => {
    if (live >= cap) return;
    const k = born++;
    let s = hash(p.seed, k);
    const r = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let wx, wy, wz, nx, ny, nz;
    const u = unitOf(p);
    out.src = -1;
    if (p.from === 'surface' && host.sample?.(k, out, r())) {
      wx = out.x;
      wy = out.y;
      wz = out.z;
      nx = out.nx;
      ny = out.ny;
      nz = out.nz;
    } else {
      shape(r);
      wx = m[0] * out.x + m[4] * out.y + m[8] * out.z + m[12];
      wy = m[1] * out.x + m[5] * out.y + m[9] * out.z + m[13];
      wz = m[2] * out.x + m[6] * out.y + m[10] * out.z + m[14];
      nx = m[0] * out.nx + m[4] * out.ny + m[8] * out.nz;
      ny = m[1] * out.nx + m[5] * out.ny + m[9] * out.nz;
      nz = m[2] * out.nx + m[6] * out.ny + m[10] * out.nz;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
    }
    // Which way: the emitter's own axes (turning it aims them), or out.
    let ax = 0,
      ay = 1,
      az = 0;
    if (p.aim === 'up' || p.aim === 'down' || p.aim === 'forward') {
      const c = p.aim === 'forward' ? 8 : 4;
      const f = p.aim === 'down' ? -1 : 1;
      const l = Math.hypot(m[c], m[c + 1], m[c + 2]) || 1;
      ax = (m[c] / l) * f;
      ay = (m[c + 1] / l) * f;
      az = (m[c + 2] / l) * f;
    } else if (p.aim === 'out') {
      ax = nx;
      ay = ny;
      az = nz;
    }
    // Within `spread` of that (every way for 'any').
    const wide = p.aim === 'any' ? Math.PI : (p.spread * Math.PI) / 180;
    const cz = 1 - r() * (1 - Math.cos(wide));
    const sz = Math.sqrt(Math.max(0, 1 - cz * cz));
    const a = r() * TAU;
    // Two directions across the aim.
    let bx = Math.abs(ax) < 0.9 ? 1 : 0;
    let by = bx ? 0 : 1;
    let bz = 0;
    const d = bx * ax + by * ay + bz * az;
    bx -= d * ax;
    by -= d * ay;
    bz -= d * az;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    const tx = ay * bz - az * by;
    const ty = az * bx - ax * bz;
    const tz = ax * by - ay * bx;
    const ca = Math.cos(a) * sz;
    const sa = Math.sin(a) * sz;
    const dx = ax * cz + bx * ca + tx * sa;
    const dy = ay * cz + by * ca + ty * sa;
    const dz = az * cz + bz * ca + tz * sa;
    const v = p.speed * u * (1 - p.speedVary * r());
    const i = live++;
    x[i] = wx;
    y[i] = wy;
    z[i] = wz;
    vx[i] = dx * v;
    vy[i] = dy * v;
    vz[i] = dz * v;
    age[i] = 0;
    life[i] = Math.max(STEP, p.life * (1 + p.lifeVary * (r() * 2 - 1)));
    size[i] = p.size * u * (1 - p.sizeVary * r());
    rot[i] = r() * TAU;
    spin[i] = p.spin * TAU * (r() * 2 - 1);
    phase[i] = r() * TAU;
    pick[i] = r();
    hx[i] = wx;
    hy[i] = wy;
    hz[i] = wz;
    src[i] = out.src;
    held[i] = 0;
  };

  const emit = () => {
    if (!on) return;
    const m = host.matrix ? host.matrix() : IDENTITY;
    if (!m) return;
    const e = (n - startedAt) * STEP;
    let burst = 0;
    let rate = 0;
    if (p.run === 'loop') {
      const C = Math.max(STEP, p.duration + p.gap);
      const cycle = Math.floor(e / C);
      if (cycle !== lastCycle) {
        lastCycle = cycle;
        burst = p.burst;
      }
      if (e - cycle * C < p.duration) rate = p.rate;
    } else {
      if (lastCycle < 0) {
        lastCycle = 0;
        burst = p.burst;
      }
      if (p.run === 'always' || e < p.duration) rate = p.rate;
      else if (p.run === 'once') {
        on = false;
        done = true;
      }
    }
    for (let i = Math.ceil(burst * scale); i > 0; i--) birth(m);
    bank += rate * scale * STEP;
    while (bank >= 1) {
      bank -= 1;
      birth(m);
    }
  };

  /** Particle `i`, from (ox, oy, oz), meeting what's solid where it is
      now: landing on a top, back off an underside or a side. One that
      was inside already (born in a part) goes on through. */
  const hitParts = (C, i, ox, oy, oz, u) => {
    const ci = Math.floor((x[i] - C.x0) / C.cell);
    const ck = Math.floor((z[i] - C.z0) / C.cell);
    if (ci < 0 || ck < 0 || ci >= C.n || ck >= C.n) return;
    const c = ck * C.n + ci;
    const end = C.starts[c + 1];
    const oi = Math.floor((ox - C.x0) / C.cell);
    const ok = Math.floor((oz - C.z0) / C.cell);
    const tiny = C.cell * 0.01;
    for (let j = C.starts[c]; j < end; j += 2) {
      const lo = C.ys[j];
      const hi = C.ys[j + 1];
      if (y[i] <= lo || y[i] >= hi) continue;
      const moved = oi !== ci || ok !== ck;
      // (Its top, how steep: a side as good as upright isn't stood on.)
      const t = (j >> 1) * 3;
      if (oy >= hi - tiny && C.tops[t + 1] < STEEP) {
        // Too steep to rest on: off it, downhill, still falling.
        const h = Math.hypot(C.tops[t], C.tops[t + 2]) || 1;
        x[i] += (C.tops[t] / h) * C.cell;
        z[i] += (C.tops[t + 2] / h) * C.cell;
        y[i] = hi;
        if (vy[i] < 0) vy[i] *= 0.5;
      } else if (oy >= hi - tiny) {
        // On its top: it lands, as on the floor.
        y[i] = hi;
        if (vy[i] < 0) {
          vy[i] = -vy[i] * p.bounce;
          vx[i] *= 0.7;
          vz[i] *= 0.7;
          // Settled: it stays there while that part does.
          if (p.bounce === 0 || Math.abs(vy[i]) < u * 0.02) {
            vx[i] = vy[i] = vz[i] = 0;
            held[i] = 1;
          }
        }
        spin[i] *= 0.5;
      } else if (oy <= lo + tiny) {
        // Its underside: back down.
        y[i] = lo;
        if (vy[i] > 0) vy[i] = -vy[i] * p.bounce;
      } else if (moved) {
        // Its side: back the way it came.
        x[i] = ox;
        z[i] = oz;
        if (oi !== ci) vx[i] = -vx[i] * p.bounce;
        if (ok !== ck) vz[i] = -vz[i] * p.bounce;
      }
      return;
    }
  };

  /** Whether what particle `i` settled on is still under it. */
  const resting = (C, i) => {
    const ci = Math.floor((x[i] - C.x0) / C.cell);
    const ck = Math.floor((z[i] - C.z0) / C.cell);
    if (ci < 0 || ck < 0 || ci >= C.n || ck >= C.n) return false;
    const c = ck * C.n + ci;
    for (let j = C.starts[c]; j < C.starts[c + 1]; j += 2)
      if (Math.abs(C.ys[j + 1] - y[i]) <= C.cell * 0.05) return true;
    return false;
  };

  const step = () => {
    if (paused) {
      n++;
      return;
    }
    emit();
    const u = unitOf(p);
    const g = p.gravity * u;
    const wx = p.wind[0] * u;
    const wy = p.wind[1] * u;
    const wz = p.wind[2] * u;
    const k = Math.max(0, 1 - p.drag * STEP);
    const sw = p.swirl * u;
    const sc = p.swirlScale / u;
    const time = n * STEP;
    const floorY = p.floor && host.floor ? host.floor() : null;
    const cols = p.hit && host.solids ? host.solids() : null;
    // Pulled back to where each left: a spring, a little damped.
    const home = p.home || 0;
    const home2 = home * home;
    // Its forces, where their parts are now.
    const forces = [];
    for (let f = 0; f < p.forces.length; f++) {
      if (host.force?.(f, force) === false) continue;
      const F = p.forces[f];
      forces.push({
        kind: F.kind,
        x: force.x,
        y: force.y,
        z: force.z,
        s: F.strength * u,
        r: F.reach * u,
      });
    }
    let i = 0;
    while (i < live) {
      age[i] += STEP;
      if (age[i] >= life[i]) {
        // Its place to the last one.
        live--;
        for (const a of all) a[i] = a[live];
        continue;
      }
      if (held[i]) {
        if (cols && resting(cols, i)) {
          i++;
          continue;
        }
        held[i] = 0;
      }
      let ax = wx;
      let ay = wy - g;
      let az = wz;
      if (sw) {
        // A swirling flow (an ABC flow, two sizes of it), each one on a wave
        // of its own: together they push no way at all, so a swirl stirs them
        // where they are and never carries them all off like a wind.
        const a = phase[i];
        const b = a * 2;
        const c = a * 3;
        const px = x[i] * sc + time * 0.31;
        const py = y[i] * sc - time * 0.23;
        const pz = z[i] * sc + time * 0.17;
        const fx =
          Math.sin(pz + a) +
          Math.cos(py + b) +
          0.5 * (Math.sin(pz * 2.3 + b) + Math.cos(py * 2.3 + a * 4));
        const fy =
          Math.sin(px + c) +
          Math.cos(pz + a) +
          0.5 * (Math.sin(px * 2.3 + a * 6) + Math.cos(pz * 2.3 + b));
        const fz =
          Math.sin(py + b) +
          Math.cos(px + c) +
          0.5 * (Math.sin(py * 2.3 + a * 4) + Math.cos(px * 2.3 + a * 6));
        ax += fx * sw;
        ay += fy * sw;
        az += fz * sw;
      }
      for (const F of forces) {
        const dx = F.x - x[i];
        const dy = F.y - y[i];
        const dz = F.z - z[i];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        if (F.r > 0 && d > F.r) continue;
        const s = F.s * (F.r > 0 ? 1 - d / F.r : 1);
        if (F.kind === 'whirl') {
          // Around its up axis, and a little in, to keep them orbiting.
          const across = Math.hypot(dx, dz) || 1e-6;
          ax += (-dz / across) * s + (dx / across) * s * 0.3;
          az += (dx / across) * s + (dz / across) * s * 0.3;
        } else {
          const w = F.kind === 'pull' ? s : -s;
          ax += (dx / d) * w;
          ay += (dy / d) * w;
          az += (dz / d) * w;
        }
      }
      if (home) {
        ax += (hx[i] - x[i]) * home2 - vx[i] * home;
        ay += (hy[i] - y[i]) * home2 - vy[i] * home;
        az += (hz[i] - z[i]) * home2 - vz[i] * home;
      }
      vx[i] = (vx[i] + ax * STEP) * k;
      vy[i] = (vy[i] + ay * STEP) * k;
      vz[i] = (vz[i] + az * STEP) * k;
      const ox = x[i];
      const oy = y[i];
      const oz = z[i];
      x[i] += vx[i] * STEP;
      y[i] += vy[i] * STEP;
      z[i] += vz[i] * STEP;
      if (cols) hitParts(cols, i, ox, oy, oz, u);
      if (floorY !== null && y[i] < floorY) {
        y[i] = floorY;
        if (vy[i] < 0) {
          vy[i] = -vy[i] * p.bounce;
          vx[i] *= 0.7;
          vz[i] *= 0.7;
          // Landed for good: it stays where it fell, and fades.
          if (p.bounce === 0 || Math.abs(vy[i]) < u * 0.02)
            vx[i] = vy[i] = vz[i] = 0;
        }
        spin[i] *= 0.5;
      }
      rot[i] += spin[i] * STEP;
      i++;
    }
    n++;
  };

  const apply = (mode, at = n) => {
    if (mode === 'play') {
      const wasPaused = paused;
      paused = false;
      // Going on from a pause; else from its start again.
      if (wasPaused && (on || done)) return;
      on = true;
      done = false;
      startedAt = at;
      lastCycle = -1;
      bank = 0;
    } else if (mode === 'stop') {
      on = false;
      paused = false;
    } else if (mode === 'pause') paused = true;
    else if (mode === 'clear') {
      on = false;
      paused = false;
      done = false;
      live = 0;
    }
  };
  const reset = (at) => {
    live = 0;
    on = false;
    paused = false;
    done = false;
    lastCycle = -1;
    bank = 0;
    born = 0;
    n = at;
    applied = 0;
  };
  const stepsTo = (s) => {
    while (n < s) step();
  };

  return {
    setSpec,
    /** Moves it on `count` steps. */
    steps(count) {
      timed = false;
      for (let i = 0; i < count; i++) step();
    },
    /** From nothing, started now; `warm`: as if it had been flowing already. */
    begin(warm = false) {
      timed = false;
      reset(0);
      if (warm) {
        reset(-Math.ceil(particleLongest(p) / STEP));
        apply('play');
        stepsTo(0);
      } else apply('play');
    },
    /** Nothing moving, nothing started. */
    reset() {
      timed = false;
      reset(0);
    },
    /** Asked to `mode` now (play, stop, pause, clear). */
    ask(mode) {
      timed = false;
      apply(mode);
    },
    /** As it is `t` seconds in, from what's asked of it by then: `cues` ([[at,
        mode], …] in time order). Worked out from its last moments alone when
        `t` is behind it or far ahead. */
    at(t, cues = []) {
      const key = cues.map((c) => `${c[0]}:${c[1]}`).join();
      const to = Math.round(t / STEP);
      const back = Math.ceil(particleLongest(p) / STEP) + 1;
      if (
        !timed ||
        to < n ||
        to - n > back ||
        key.slice(0, cueKey.length) !== cueKey
      ) {
        // (A cue before 0: already flowing as it opens.)
        const from = Math.max(
          cues.length ? Math.min(0, Math.round(cues[0][0] / STEP)) : 0,
          to - back,
        );
        reset(from);
        // What's been asked of it by then.
        while (
          applied < cues.length &&
          Math.round(cues[applied][0] / STEP) <= from
        ) {
          apply(cues[applied][1], Math.round(cues[applied][0] / STEP));
          applied++;
        }
        // Flowing since then: as many gone by as if it had been watched.
        if (on && p.run === 'always') {
          const made = (n - startedAt) * STEP * p.rate * scale;
          born = Math.ceil(p.burst * scale) + Math.floor(made);
          bank = made - Math.floor(made);
          lastCycle = 0;
        }
      }
      timed = true;
      cueKey = key;
      while (n < to) {
        while (
          applied < cues.length &&
          Math.round(cues[applied][0] / STEP) <= n
        ) {
          apply(cues[applied][1], Math.round(cues[applied][0] / STEP));
          applied++;
        }
        step();
      }
    },
    get live() {
      return live;
    },
    get on() {
      return on;
    },
    get paused() {
      return paused;
    },
    /** Alive or still to come. */
    get busy() {
      return on || live > 0;
    },
    /** Its particles as they should be drawn `ahead` seconds on from its last
        step. Calls write(i, x, y, z, vx, vy, vz, size, rotation, r, g, b,
        alpha, seed) for each. */
    each(write, ahead = 0) {
      const last = colors.length - 1;
      const fi = p.fadeIn;
      const fo = p.fadeOut;
      const go = paused ? 0 : ahead;
      for (let i = 0; i < live; i++) {
        const k = Math.min(1, age[i] / life[i]);
        let r, g, b;
        if (picRgb && p.colorBy === 'picture' && src[i] >= 0) {
          // Its pixel's own.
          const j = src[i] * 3;
          r = picRgb[j];
          g = picRgb[j + 1];
          b = picRgb[j + 2];
        } else if (p.colorBy === 'random' || !last) {
          const c = colors[Math.min(last, Math.floor(pick[i] * (last + 1)))];
          r = c[0];
          g = c[1];
          b = c[2];
        } else {
          const at = k * last;
          const a = Math.min(last - 1, Math.floor(at));
          const f = at - a;
          r = colors[a][0] + (colors[a + 1][0] - colors[a][0]) * f;
          g = colors[a][1] + (colors[a + 1][1] - colors[a][1]) * f;
          b = colors[a][2] + (colors[a + 1][2] - colors[a][2]) * f;
        }
        let alpha = p.opacity;
        if (fi > 0 && k < fi) alpha *= k / fi;
        if (fo > 0 && k > 1 - fo) alpha *= (1 - k) / fo;
        const s = size[i] * (1 + (p.sizeEnd - 1) * k);
        write(
          i,
          x[i] + vx[i] * go,
          y[i] + vy[i] * go,
          z[i] + vz[i] * go,
          vx[i],
          vy[i],
          vz[i],
          s,
          rot[i] + spin[i] * go,
          r * p.glow,
          g * p.glow,
          b * p.glow,
          alpha,
          phase[i],
        );
      }
    },
  };
}
