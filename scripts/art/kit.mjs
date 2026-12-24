/* The drawing kit behind the pictures in public/art: vectors, colour, a
   camera, a small ray caster for light and shadow, and solids built from
   rings of points. Everything ends as SVG: a solid is a few thousand small
   flat faces, each in the colour the light gives it.

   Space is x to the right, y away from the viewer, z up. Colours are worked
   out in linear light and turned to sRGB only when written. */

export const W = 1600;
export const H = 900;
/** Drawn past every edge and cut off, so nothing soft fades at the sides. */
export const BLEED = 32;
const AREA = `x="${-BLEED}" y="${-BLEED}" width="${W + 2 * BLEED}" height="${H + 2 * BLEED}"`;

/* ---------- numbers and vectors ---------- */

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
export const range = (n, f = (i) => i) => Array.from({ length: n }, (_, i) => f(i));

/** Numbers that look random and come out the same every time. */
export function random(seed = 1) {
  let s = seed >>> 0;
  return (a = 0, b = 1) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return a + (b - a) * (((t ^ (t >>> 14)) >>> 0) / 4294967296);
  };
}
/** Smooth noise along a line, -1 to 1, in `oct` layers. */
export function noise(seed, oct = 4) {
  const at = (i, o) => random((i * 374761393 + o * 668265263 + seed * 69069) >>> 0)(-1, 1);
  return (x) => {
    let v = 0,
      a = 0.5;
    for (let o = 0; o < oct; o++, a /= 2, x *= 2) v += a * mix(at(Math.floor(x), o), at(Math.floor(x) + 1, o), smooth(0, 1, x - Math.floor(x)));
    return v;
  };
}

/* ---------- colour ---------- */

const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toS = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** '#rrggbb' as linear light. */
export const lin = (hex) => (Array.isArray(hex) ? hex : [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255)));
// Bright light rolls off instead of clipping: half channel by channel, as
// film does, half all together, which keeps an orange orange.
const over = (v) => (v < 0.6 ? v : 0.6 + 0.4 * (1 - Math.exp((0.6 - v) / 0.4)));
const roll = (c) => {
  const m = Math.max(...c);
  return m <= 0.6 ? c : c.map((v) => 0.55 * over(v) + 0.45 * v * (over(m) / m));
};
/** Linear light as '#rrggbb'. */
export const hex = (c) => '#' + roll(c).map((v) => Math.round(255 * clamp(toS(Math.max(0, v)))).toString(16).padStart(2, '0')).join('');
/** The same without the roll-off, for white paper that has to stay white. */
export const plain = (c) => '#' + c.map((v) => Math.round(255 * clamp(toS(Math.max(0, v)))).toString(16).padStart(2, '0')).join('');
export const times = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/** '#rrggbb' between two others. */
export const tint = (a, b, t) => hex(blend(lin(a), lin(b), t));

/* ---------- the camera ---------- */

/** A camera at `eye` looking at `at`: call it with a point for [x, y,
    depth]. `ortho` (pixels a unit) draws without perspective. */
export function camera({ eye, at, fov = 30, up = [0, 0, 1], ortho = 0, cx = W / 2, cy = H / 2 }) {
  const f = norm(sub(at, eye)),
    r = norm(cross(f, up)),
    u = cross(r, f),
    k = H / 2 / Math.tan((fov * Math.PI) / 360);
  const cam = (p) => {
    const d = sub(p, eye),
      z = dot(d, f),
      s = ortho || k / Math.max(z, 1e-3);
    return [cx + dot(d, r) * s, cy - dot(d, u) * s, z];
  };
  cam.eye = eye;
  cam.toEye = (p) => (ortho ? mul(f, -1) : norm(sub(eye, p)));
  // The ray through pixel x, y: where it starts and which way it goes.
  cam.ray = (x, y) => {
    const a = (x - cx) / (ortho || k),
      b = (cy - y) / (ortho || k);
    if (ortho) return [add(eye, add(mul(r, a), mul(u, b))), f];
    return [eye, norm(add(f, add(mul(r, a), mul(u, b))))];
  };
  return cam;
}

/* ---------- light ---------- */

// Points spread evenly over a square, and over a half sphere (more of them
// upright, as light on a flat surface counts).
const golden = Math.PI * (3 - Math.sqrt(5));
const squarePts = (n) => range(n, (i) => [2 * ((i + 0.5) / n) - 1, 2 * ((i * 0.6180339887 + 0.31) % 1) - 1]);
const domePts = (n) => range(n, (i) => { const r = Math.sqrt((i + 0.5) / n), a = i * golden; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]; });
const frame = (n) => {
  const a = norm(cross(Math.abs(n[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], n));
  return [a, cross(n, a)];
};

/** A softbox far away towards `from`, `w` by `h` (half sizes, in tangents):
    it lights, casts a shadow as soft as it is big, and shows in gloss. */
export const softbox = (from, w, h, color, power = 1, { shine = 1, turn = 0, n = 16 } = {}) => {
  const c = norm(from);
  let [a, b] = frame(c);
  if (turn) [a, b] = [add(mul(a, Math.cos(turn)), mul(b, Math.sin(turn))), add(mul(a, -Math.sin(turn)), mul(b, Math.cos(turn)))];
  const rgb = mul(lin(color), power);
  return { c, a, b, w, h, rgb, gloss: mul(rgb, shine), dirs: squarePts(n).map(([x, y]) => norm(add(c, add(mul(a, x * w), mul(b, y * h))))) };
};
/** A lamp at a place, round, `r` across: its light falls off with distance. */
export const lamp = (at, r, color, power = 1, { n = 12 } = {}) => ({ at, r, rgb: mul(lin(color), power), pts: domePts(n).map((d, i) => add(at, mul(i % 2 ? d : mul(d, -1), r))) });

/* Things that block light: { box: [min, max] }, { ball: [centre, r] },
   { can: [foot, r, h] } (upright) or { slab: [centre, axes, halves] }. */
const SPAN = [0, 0];
// One pair of sides: narrows SPAN to where the ray is between them.
const between = (o, d, lo, hi) => {
  if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
  let a = (lo - o) / d,
    b = (hi - o) / d;
  if (a > b) [a, b] = [b, a];
  if (a > SPAN[0]) SPAN[0] = a;
  if (b < SPAN[1]) SPAN[1] = b;
  return SPAN[0] <= SPAN[1];
};
function hitAt(q, o, d) {
  if (q.box) {
    const [lo, hi] = q.box;
    SPAN[0] = 1e-4;
    SPAN[1] = Infinity;
    return between(o[0], d[0], lo[0], hi[0]) && between(o[1], d[1], lo[1], hi[1]) && between(o[2], d[2], lo[2], hi[2]) && SPAN[0] > 1e-3 ? SPAN[0] : 0;
  }
  if (q.ball) {
    const e = sub(o, q.ball[0]),
      b = dot(e, d),
      c = dot(e, e) - q.ball[1] ** 2,
      s = b * b - c;
    if (s < 0) return 0;
    const t = -b - Math.sqrt(s);
    return t > 1e-3 ? t : 0;
  }
  if (q.can) {
    const [f, r, h] = q.can,
      ex = o[0] - f[0],
      ey = o[1] - f[1],
      a = d[0] ** 2 + d[1] ** 2;
    let best = 0;
    if (a > 1e-9) {
      const b = ex * d[0] + ey * d[1],
        s = b * b - a * (ex * ex + ey * ey - r * r);
      if (s < 0) return 0;
      const t = (-b - Math.sqrt(s)) / a,
        z = o[2] + d[2] * t;
      if (t > 1e-3 && z >= f[2] && z <= f[2] + h) best = t;
    }
    for (const z of [f[2], f[2] + h]) {
      const t = (z - o[2]) / d[2];
      if (t > 1e-3 && (!best || t < best) && (ex + d[0] * t) ** 2 + (ey + d[1] * t) ** 2 <= r * r) best = t;
    }
    return best;
  }
  const [c, ax, half] = q.slab,
    x = o[0] - c[0],
    y = o[1] - c[1],
    z = o[2] - c[2];
  SPAN[0] = 1e-4;
  SPAN[1] = Infinity;
  for (let i = 0; i < 3; i++) {
    const v = ax[i];
    if (!between(x * v[0] + y * v[1] + z * v[2], dot(d, v), -half[i], half[i])) return 0;
  }
  return SPAN[0] > 1e-3 ? SPAN[0] : 0;
}

// A ball round each thing, to rule it out quickly.
const around = (q) => {
  if (q.box) return { q, c: mul(add(q.box[0], q.box[1]), 0.5), r: Math.hypot(...sub(q.box[1], q.box[0])) / 2 };
  if (q.ball) return { q, c: q.ball[0], r: q.ball[1] };
  if (q.can) return { q, c: add(q.can[0], [0, 0, q.can[2] / 2]), r: Math.hypot(q.can[1], q.can[2] / 2) };
  return { q, c: q.slab[0], r: Math.hypot(...q.slab[2]) };
};
const misses = ({ c, r }, o, d) => {
  const x = c[0] - o[0],
    y = c[1] - o[1],
    z = c[2] - o[2],
    t = x * d[0] + y * d[1] + z * d[2];
  return t < -r || x * x + y * y + z * z - t * t > r * r;
};

/** A lit scene. `lights` are softboxes and lamps, `sky(dir)` the light from
    everywhere else, `solids` what blocks light, each able to carry a
    `color` for its mirror image and an `id`, so a thing doesn't shade
    itself. `fall(point)` dims the softboxes away from where they stand. */
export function scene({ lights = [], sky = () => [0.1, 0.1, 0.1], solids = [], rays = 16, reach = 6, fall = null }) {
  const dome = domePts(rays),
    things = solids.map(around);
  const blocked = (o, d, far, skip) => {
    for (const g of things) {
      if ((skip && g.q.id === skip) || misses(g, o, d)) continue;
      const t = hitAt(g.q, o, d);
      if (t && t < far) return true;
    }
    return false;
  };
  const nearest = (o, d, skip) => {
    let best = null;
    for (const g of things) {
      if ((skip && g.q.id === skip) || misses(g, o, d)) continue;
      const t = hitAt(g.q, o, d);
      if (t && (!best || t < best.t)) best = { t, q: g.q };
    }
    return best;
  };
  // What a mirror sees looking along `d`; `rough` smears it.
  const seen = (d, rough = 0, from = null) => {
    let c = sky(d);
    for (const l of lights) {
      if (!l.dirs) {
        if (!from) continue;
        // A lamp shows as a soft spot, wider on a rougher surface.
        const e = sub(l.at, from),
          far = dot(e, e) + l.r * l.r,
          k = dot(d, norm(e)),
          n = Math.min(900, 3 / (rough * rough + 0.002));
        if (k > 0) c = add(c, mul(l.rgb, ((n + 1) / 6.28 / far) * k ** n));
        continue;
      }
      const z = dot(d, l.c);
      if (z <= 0) continue;
      // Satin metal also catches the light round a softbox, faintly.
      if (rough > 0.15) c = add(c, mul(l.gloss, 0.16 * z ** 9));
      const s = 0.02 + rough,
        v = smooth(-s, s, l.w - Math.abs(dot(d, l.a) / z)) * smooth(-s, s, l.h - Math.abs(dot(d, l.b) / z));
      if (v > 0) c = add(c, mul(l.gloss, v * Math.min(1, (l.w * l.h) / ((l.w + s * 0.6) * (l.h + s * 0.6)))));
    }
    return c;
  };
  // The light that lands at `p` on a surface facing `n`.
  const light = (p, n, skip) => {
    const o = add(p, mul(n, 0.004));
    let c = [0, 0, 0];
    for (const l of lights) {
      let v = 0;
      if (l.dirs) {
        if (dot(l.c, n) < -0.8) continue;
        for (const d of l.dirs) {
          const k = dot(d, n);
          if (k > 0 && !blocked(o, d, Infinity, skip)) v += k;
        }
        v *= (fall ? fall(p) : 1) / l.dirs.length;
      } else {
        for (const q of l.pts) {
          const e = sub(q, o),
            far = Math.hypot(...e),
            d = mul(e, 1 / far),
            k = dot(d, n);
          if (k > 0 && !blocked(o, d, far, skip)) v += k / (far * far + l.r * l.r);
        }
        v /= l.pts.length;
      }
      if (v) c = add(c, mul(l.rgb, v));
    }
    const [a, b] = frame(n);
    let s = [0, 0, 0];
    for (const d of dome) {
      const w = add(add(mul(a, d[0]), mul(b, d[1])), mul(n, d[2]));
      if (!blocked(o, w, reach, skip)) s = add(s, sky(w));
    }
    return add(c, mul(s, 1 / rays));
  };
  /* The colour of a surface at `p` facing `n`, seen from `v`. `m` is its
     material: `color`, `gloss` (how much it mirrors, head on), `rough`,
     `metal`, `glow` (light of its own). */
  const shade = (p, n, v, m, skip) => {
    const color = typeof m.color === 'function' ? lin(m.color(p, n)) : lin(m.color),
      k = Math.max(0, dot(n, v)),
      r = sub(mul(n, 2 * dot(n, v)), v),
      f = (1 - k) ** 5;
    let c = m.metal ? [0, 0, 0] : times(color, light(p, n, skip));
    if (m.metal && m.metal < 1) c = add(c, mul(times(color, light(p, n, skip)), 1 - m.metal));
    if (m.gloss || m.metal) {
      const hit = m.mirror === false ? null : nearest(add(p, mul(n, 0.01)), r, skip);
      const s = hit ? mul(hit.q.color ? lin(hit.q.color) : [0.02, 0.02, 0.02], hit.q.shine ?? 0.35) : seen(r, m.rough ?? 0.2, p);
      const g = m.metal ? blend(mul(color, m.metal), [1, 1, 1], f * 0.6) : range(3, () => mix(m.gloss, 1, f * (1 - (m.rough ?? 0.2) * 0.7)));
      c = add(c, times(s, g));
    }
    if (m.glow) c = add(c, lin(m.glow));
    return c;
  };
  return { light, shade, seen, blocked, nearest, solids };
}

/* ---------- solids ---------- */

/** A rounded rectangle `w` by `d` as points, anticlockwise from above:
    `seg` a corner, `side` along each side. */
export function rrect(w, d, r, seg = 5, side = 1) {
  r = Math.max(1e-4, Math.min(r, w / 2, d / 2));
  const out = [];
  const corners = [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 1], [-w / 2 + r, -d / 2 + r, 2], [w / 2 - r, -d / 2 + r, 3]];
  corners.forEach(([x, y, q], i) => {
    for (let j = 0; j <= seg; j++) {
      const a = (q + j / seg) * (Math.PI / 2);
      out.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
    const a = out[out.length - 1],
      [nx, ny, nq] = corners[(i + 1) % 4],
      b = [nx + r * Math.cos((nq * Math.PI) / 2), ny + r * Math.sin((nq * Math.PI) / 2)];
    for (let j = 1; j < side; j++) out.push([mix(a[0], b[0], j / side), mix(a[1], b[1], j / side)]);
  });
  return out;
}
/** A solid's faces from `rings` of points, each ring as long as the next.
    `closed` joins the last ring to the first; `cap` closes the last one. */
export function loft(rings, { closed = false, cap = false, flip = false } = {}) {
  const out = [];
  const face = (p) => {
    let n = [0, 0, 0];
    for (let i = 0; i < p.length; i++) n = add(n, cross(sub(p[i], p[0]), sub(p[(i + 1) % p.length], p[0])));
    if (Math.hypot(...n) < 1e-10) return;
    n = norm(n);
    out.push({ p, n: flip ? mul(n, -1) : n, c: mul(p.reduce(add), 1 / p.length) });
  };
  const m = rings.length;
  for (let i = 0; i < (closed ? m : m - 1); i++) {
    const a = rings[i],
      b = rings[(i + 1) % m],
      n = a.length;
    for (let j = 0; j < n; j++) face([a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]]);
  }
  if (cap) face(rings[m - 1]);
  return out;
}
/** Rings turned round an upright axis: `profile` is [radius, height] up
    the outside. */
export const lathe = (profile, [x, y, z] = [0, 0, 0], seg = 64) =>
  profile.map(([r, h]) => range(seg, (j) => [x + r * Math.cos((j / seg) * 2 * Math.PI), y + r * Math.sin((j / seg) * 2 * Math.PI), z + h]));
/** Rings of a rounded slab: `profile` is [inset, height] up its edge. */
export const slab = (w, d, r, profile, seg = 8, side = 1) =>
  profile.map(([i, h]) => rrect(w - 2 * i, d - 2 * i, Math.max(r - i, 0.001), seg, side).map(([x, y]) => [x, y, h]));
/** An edge rounded by `r` at height `h`: profile points going up and in. */
export const round = (r, h, n = 5, inset = 0) => range(n + 1, (i) => { const a = (i / n) * (Math.PI / 2); return [inset + r - r * Math.cos(a), h - r + r * Math.sin(a)]; });
/** Rings moved: turned by `rz`, then tilted by `rx`, `ry`, then shifted. */
export function place(rings, { at = [0, 0, 0], rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
  const t = mover({ at, rx, ry, rz, s });
  return rings.map((r) => r.map(t));
}
export function mover({ at = [0, 0, 0], rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  return ([x, y, z]) => {
    [x, y, z] = [x * s, y * s, z * s];
    [x, y] = [x * cz - y * sz, x * sz + y * cz];
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    return [x + at[0], y + at[1], z + at[2]];
  };
}

/* ---------- SVG ---------- */

export const f1 = (v) => String(Math.round(v * 10) / 10);
export const path = (pts, close = true) => 'M' + pts.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L') + (close ? 'z' : '');
/** A curve through `pts`. */
export function curve(pts, close = false) {
  const n = pts.length,
    at = (i) => (close ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 0; i < (close ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${f1(b[0] + (c[0] - a[0]) / 6)} ${f1(b[1] + (c[1] - a[1]) / 6)} ${f1(c[0] - (e[0] - b[0]) / 6)} ${f1(c[1] - (e[1] - b[1]) / 6)} ${f1(c[0])} ${f1(c[1])}`;
  }
  return d + (close ? 'z' : '');
}
/** The outline round a set of points. */
export function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}
/** Faces as paths, far ones first, those turned away left out. `color`
    gives each its colour (linear). */
export function paint(cam, faces, color, { seam = 0.8, sort = true, both = false } = {}) {
  let list = faces.filter((q) => both || dot(q.n, cam.toEye(q.c)) > 0).map((q) => ({ q, s: q.p.map(cam) }));
  list = list.filter(({ s }) => s.every((v) => v[2] > 0.02) && s.some((v) => v[0] > -60 && v[0] < W + 60) && s.some((v) => v[1] > -60 && v[1] < H + 60));
  if (sort) list.sort((a, b) => b.s.reduce((t, v) => t + v[2], 0) / b.s.length - a.s.reduce((t, v) => t + v[2], 0) / a.s.length);
  let out = '',
    last = '',
    d = '';
  const flush = () => d && (out += `<path d="${d}" fill="${last}" stroke="${last}"/>`);
  for (const { q, s } of list) {
    const c = hex(color(q));
    if (c !== last) (flush(), (d = ''), (last = c));
    d += path(s);
  }
  flush();
  return `<g stroke-width="${seam}" stroke-linejoin="round">${out}</g>`;
}

/** A picture being drawn: put SVG in, take the whole file out. Gradients
    and filters are made as they're asked for. */
export function picture(bg = '#000000') {
  const defs = [],
    body = [`<rect ${AREA} fill="${bg}"/>`],
    made = new Map();
  const def = (key, make) => {
    if (!made.has(key)) (made.set(key, `d${made.size}`), defs.push(make(made.get(key))));
    return made.get(key);
  };
  const stops = (list) => list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}"${a < 1 ? ` stop-opacity="${a}"` : ''}/>`).join('');
  const pic = {
    put: (...s) => (body.push(...s), pic),
    /** A straight gradient between two points; stops are [at, colour, alpha]. */
    grad: (x1, y1, x2, y2, list) => `url(#${def('l' + [x1, y1, x2, y2, JSON.stringify(list)], (id) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}">${stops(list)}</linearGradient>`)})`,
    /** A round one, `ry` squashing it. */
    glow: (x, y, r, list, ry = r) => `url(#${def('r' + [x, y, r, ry, JSON.stringify(list)], (id) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${f1(x)} ${f1(y)}) scale(${f1(r)} ${f1(ry)})">${stops(list)}</radialGradient>`)})`,
    blur: (s, sy = s) => `filter="url(#${def(`b${s},${sy}`, (id) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${s} ${sy}"/></filter>`)})"`,
    /** The same, for something as big as the slide. */
    soften: (s, sy = s) => `filter="url(#${def(`s${s},${sy}`, (id) => `<filter id="${id}" filterUnits="userSpaceOnUse" ${AREA} color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${s} ${sy}"/></filter>`)})"`,
    clip: (d, rule = 'evenodd') => `clip-path="url(#${def('c' + rule + d, (id) => `<clipPath id="${id}"><path clip-rule="${rule}" d="${d}"/></clipPath>`)})"`,
    /** Shows a thing only where `fill` (a gradient of white) is. */
    mask: (fill) => `mask="url(#${def('m' + fill, (id) => `<mask id="${id}" maskUnits="userSpaceOnUse" ${AREA}><rect ${AREA} fill="${fill}"/></mask>`)})"`,
    /** Your own filter, by its inside. */
    filter: (inside, region = `filterUnits="userSpaceOnUse" ${AREA}`) => `filter="url(#${def('f' + inside + region, (id) => `<filter id="${id}" ${region} color-interpolation-filters="sRGB">${inside}</filter>`)})"`,
    all: (fill, extra = '') => pic.put(`<rect ${AREA} fill="${fill}" ${extra}/>`),
    /** Fine grain, light and dark specks alike. */
    grain: (a = 0.1, size = 0.9, seed = 4) =>
      pic.put(`<rect ${AREA} ${pic.filter(`<feTurbulence type="fractalNoise" baseFrequency="${size}" numOctaves="1" seed="${seed}"/><feColorMatrix values="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0"/><feComponentTransfer><feFuncR type="discrete" tableValues="0 1"/><feFuncG type="discrete" tableValues="0 1"/><feFuncB type="discrete" tableValues="0 1"/><feFuncA type="table" tableValues="${a * 2} 0 ${a * 2}"/></feComponentTransfer>`)}/>`),
    /** Darker towards the corners. */
    vignette: (a = 0.4, x = W / 2, y = H / 2, color = '#000000') => pic.all(pic.glow(x, y, W * 0.72, [[0.45, color, 0.001], [1, color, a]], H * 0.86)),
    svg: () => `<svg xmlns="http://www.w3.org/2000/svg" width="${W + 2 * BLEED}" height="${H + 2 * BLEED}" viewBox="${-BLEED} ${-BLEED} ${W + 2 * BLEED} ${H + 2 * BLEED}"><defs>${defs.join('')}</defs>${body.join('')}</svg>`,
  };
  return pic;
}

/** A flat surface lit cell by cell and softened: `color(point)` gives its
    colour where the ray through a cell lands at height `z`, `far(x, y,
    distance, colour)` can fade it into what's behind. */
export function floor(pic, cam, color, { z = 0, cell = 8, soft = 5, top = 0, far, tone = hex } = {}) {
  let out = '';
  for (let y = top ? Math.floor(top / cell) * cell - cell : -5 * cell; y < H + 5 * cell; y += cell) {
    let run = null;
    const flush = () => run && (out += `<path d="M${run.x} ${y}h${run.w + 1}v${cell + 1}h-${run.w + 1}z" fill="${run.c}"/>`);
    for (let x = -5 * cell; x < W + 5 * cell; x += cell) {
      const [o, d] = cam.ray(x + cell / 2, y + cell / 2),
        t = (z - o[2]) / d[2],
        hit = t > 0 && t < 1e4;
      const p = hit ? add(o, mul(d, t)) : null;
      let c = hit ? color(p, d) : null;
      if (far) c = far(x, y, hit ? t : 1e4, c);
      const h = c && tone(c);
      if (run && run.c === h) run.w += cell;
      else (flush(), (run = h ? { x, w: cell, c: h } : null));
    }
    flush();
  }
  pic.put(`<g ${pic.soften(soft)}>${out}</g>`);
}
/** A desk or a floor under things, from a lit scene: `color(point)` its
    own colour, `wax` how much it mirrors, `dim(point)` the light dying
    away over it. */
export function ground(pic, cam, lit, { color, wax = 0.05, rough = 0.3, dim, z = 0, ...more }) {
  const up = [0, 0, 1];
  floor(
    pic,
    cam,
    (p, d) => {
      let c = times(lin(typeof color === 'function' ? color(p) : color), lit.light(p, up));
      if (wax) {
        const r = [d[0], d[1], -d[2]],
          hit = lit.nearest(add(p, [0, 0, 0.01]), r);
        c = add(c, mul(hit ? mul(lin(hit.q.color || '#222222'), hit.q.shine ?? 0.1) : lit.seen(r, rough, p), wax + (0.5 - wax) * (1 - r[2]) ** 5));
      }
      return dim ? mul(c, dim(p)) : c;
    },
    { z, ...more },
  );
}
/** One sheet of coloured paper, under things and up behind them: only the
    shadows change it. `lift` is its colour far back. */
export function sweep(pic, cam, light, solids, paper, { z = 0, lift = paper, from = 8, to = 20, rays = 24, deep = 1, ...more } = {}) {
  const up = [0, 0, 1],
    lit = scene({ ...light, solids, rays, reach: 4 }),
    open = scene({ ...light, rays }).light([0, 0, z], up),
    [a, b] = [lin(paper), lin(lift)];
  floor(pic, cam, (p) => { const l = lit.light(p, up); return range(3, (i) => a[i] * Math.min(1, l[i] / open[i]) ** deep); }, { z, far: (x, y, t, c) => (c ? blend(c, b, smooth(from, to, t)) : b), ...more });
}
/** A flat panel from `o` along `u` and `v`, lit in `nu` by `nv` cells,
    softened inside its own edges. `cut` is a path left open in it. */
export function panel(pic, cam, o, u, v, color, { nu = 40, nv = 24, soft = 4, cut = '' } = {}) {
  const at = (a, b) => add(o, add(mul(u, a), mul(v, b)));
  const n = norm(cross(u, v));
  let out = '';
  for (let j = -1; j <= nv; j++)
    for (let i = -1; i <= nu; i++) {
      const q = [at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)].map(cam);
      if (q.some((p) => p[2] < 0.05)) continue;
      const c = hex(color(at(clamp((i + 0.5) / nu, 0.002, 0.998), clamp((j + 0.5) / nv, 0.002, 0.998)), n));
      out += `<path d="${path(q)}" fill="${c}" stroke="${c}"/>`;
    }
  const edge = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
  pic.put(`<g ${pic.clip(path(nearClip(cam, edge).map(cam)) + cut)}><g stroke-width="1" ${soft ? pic.blur(soft) : ''}>${out}</g></g>`);
  return at;
}
/** `pts` cut off where they pass behind the camera. */
export function nearClip(cam, pts, near = 0.06) {
  const out = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length],
      za = cam(a)[2] - near,
      zb = cam(b)[2] - near;
    if (za >= 0) out.push(a);
    if (za >= 0 !== zb >= 0) out.push(add(a, mul(sub(b, a), za / (za - zb))));
  });
  return out;
}

/** A set lit as one: add its parts from the far side to the near, then
    `draw` them. What's added also blocks the light, unless `shadow` is
    off. A material is what scene().shade takes. */
export function stage(cam, light) {
  const solids = [],
    jobs = [];
  const st = {
    cam,
    solids,
    /** Something that only blocks light. */
    solid: (...q) => (solids.push(...q), st),
    /** Anything else, drawn in its turn. */
    also: (f) => (jobs.push(f), st),
    panel(o, u, v, m, { step = 0.14, soft = 3, cut = '' } = {}) {
      const nu = Math.ceil(Math.hypot(...u) / step),
        nv = Math.ceil(Math.hypot(...v) / step);
      return st.also((pic, lit) => panel(pic, cam, o, u, v, (p, n) => lit.shade(p, n, cam.toEye(p), m), { nu, nv, soft, cut }));
    },
    block(lo, hi, m, { step = 0.14, soft = 2, shadow = true } = {}) {
      if (shadow) solids.push({ box: [lo, hi], color: typeof m.color === 'string' ? m.color : null });
      const [x0, y0, z0] = lo,
        [x1, y1, z1] = hi,
        [dx, dy, dz] = sub(hi, lo);
      for (const [o, u, v] of [
        [[x0, y0, z0], [dx, 0, 0], [0, 0, dz]],
        [[x1, y1, z0], [-dx, 0, 0], [0, 0, dz]],
        [[x1, y0, z0], [0, dy, 0], [0, 0, dz]],
        [[x0, y1, z0], [0, -dy, 0], [0, 0, dz]],
        [[x0, y0, z1], [dx, 0, 0], [0, dy, 0]],
        [[x0, y1, z0], [dx, 0, 0], [0, -dy, 0]],
      ])
        if (dot(norm(cross(u, v)), sub(cam.eye, o)) > 0) st.panel(o, u, v, m, { step, soft });
      return st;
    },
    /** A solid from rings. `smooth` (pixels) softens the light on it,
        inside its outline: for things with no hollows. */
    rings(rings, m, { both = false, flip = false, cap = false, id, smooth: s = 0 } = {}) {
      return st.also((pic, lit) => {
        const g = paint(cam, loft(rings, { flip, cap }), (q) => lit.shade(q.c, q.n, cam.toEye(q.c), m, id), { both });
        pic.put(g);
        if (s) pic.put(`<g ${pic.clip(path(hull(rings.flat().map(cam))))}><g ${pic.blur(s)}>${g}</g></g>`);
      });
    },
    draw(pic) {
      const lit = scene({ ...light, solids });
      for (const f of jobs) f(pic, lit);
      return lit;
    },
  };
  return st;
}
