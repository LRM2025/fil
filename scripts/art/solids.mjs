/* What things.mjs and paper.mjs build with: solids that stand in a set
   (kit.mjs stage) and block its light, and flat marks laid on them. */

import * as K from './kit.mjs';

const { add, sub, dot, mix, clamp, smooth, lin, blend, path, range } = K;
export const TAU = Math.PI * 2;

export const flat = (up, down) => (d) => blend(lin(down), lin(up), smooth(-0.4, 0.9, d[2]));
/** One move after another. */
export const then = (...m) => (p) => m.reduce((q, f) => f(q), p);
export const moved = (rings, m) => rings.map((r) => r.map(m));
/** A solid block for light, turned as `m` turns things. */
export const blockOf = (m, c, half, id, color) => {
  const o = m([0, 0, 0]);
  return { id, color, slab: [m(c), [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => sub(m(e), o)), half] };
};
/** Points added along a profile so light can change on its long parts. */
export const dense = (prof, step) => prof.flatMap((p, i) => { const q = prof[i + 1]; if (!q) return [p]; const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step)); return range(n, (k) => [mix(p[0], q[0], k / n), mix(p[1], q[1], k / n)]); });
/** A profile drawn through a few points as one smooth curve. */
export const curveOf = (pts, n = 72) => { const at = (i) => pts[clamp(i, 0, pts.length - 1)]; return range(n + 1, (k) => { const t = (k / n) * (pts.length - 1), i = Math.min(Math.floor(t), pts.length - 2), u = t - i, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; return [0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * u ** 3)); }); };
/** Something turned on a wheel: its `prof` in the light and as a stack of
    discs for its shadow. */
export function thrown(st, at, prof, color, { gloss = 0.03, rough = 0.42, seg = 140, slices = 14 } = {}) {
  const id = `v${at}`,
    top = Math.max(...prof.map((p) => p[1])),
    low = prof[0][1];
  for (let i = 0; i < slices; i++) {
    const z = mix(low, top, i / slices),
      zz = z + (top - low) / slices / 2;
    let q = 0;
    prof.forEach((a, j) => { const b = prof[j + 1]; if (b && Math.min(a[1], b[1]) <= zz && Math.max(a[1], b[1]) >= zz) q = Math.max(q, mix(a[0], b[0], (zz - a[1]) / (b[1] - a[1] || 1))); });
    if (q) st.solid({ can: [add(at, [0, 0, z]), q * 0.975, (top - low) / slices], color, id });
  }
  st.rings(K.lathe(prof, at, seg), { color, gloss, rough, mirror: false }, { id });
}
/** The round mouth of a pot, or what's in it. */
export const mouth = (st, at, r, z, fill) => st.also((p) => p.put(`<path d="${path(K.lathe([[r, z]], at, 90)[0].map(st.cam))}" fill="${typeof fill === 'function' ? fill(p) : fill}"/>`));
/** A flat face with any outline, lit cell by cell: `outline` in the flat,
    `m` standing it up at height `z`. */
export function sheet(pic, cam, outline, m, z, color, { n = 26, soft = 2 } = {}) {
  const xs = outline.map((p) => p[0]),
    ys = outline.map((p) => p[1]),
    [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const at = (i, j) => m([mix(x0, x1, i / n), mix(y0, y1, j / n), z]);
  const o = m([0, 0, 0]),
    nn = sub(m([0, 0, 1]), o);
  if (dot(nn, cam.toEye(m([0, 0, z]))) < 0) return;
  let out = '';
  for (let j = -1; j <= n; j++)
    for (let i = -1; i <= n; i++) {
      const c = K.hex(color(at(clamp(i + 0.5, 0, n), clamp(j + 0.5, 0, n)), nn));
      out += `<path d="${path([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)].map(cam))}" fill="${c}" stroke="${c}"/>`;
    }
  pic.put(`<g ${pic.clip(path(outline.map((p) => cam(m([p[0], p[1], z])))))}><g ${pic.blur(soft)}>${out}</g></g>`);
}
/** Flat marks on a face: an outline moved and projected. */
export const mark = (cam, m, pts, z) => path(pts.map((p) => cam(m([p[0], p[1], z]))));
export const disc = (x, y, r, n = 48, a0 = 0, a1 = TAU) => range(n + 1, (i) => { const a = mix(a0, a1, i / n); return [x + r * Math.cos(a), y + r * Math.sin(a)]; });
export const oblong = (x, y, w, h, r) => K.rrect(w, h, r, 10).map((p) => [p[0] + x, p[1] + y]);

/** A ball resting at `at`, its middle. */
export const ball = (st, at, r, color, more = {}) => { st.solid({ ball: [at, r * 0.985], color, id: `b${at}` }); st.rings(K.lathe(range(81, (i) => { const a = (i / 80 - 0.5) * Math.PI * 0.998; return [r * Math.cos(a), r * Math.sin(a)]; }), at, 150), { color, gloss: 0.035, rough: 0.35, mirror: false, ...more }, { id: `b${at}`, smooth: 2 }); };
/** A drum standing at `at`; a big `edge` rounds its top right over. */
export const drum = (st, at, r, h, color, { edge = 0.05, ...more } = {}) => {
  const id = `c${at}`;
  st.solid({ can: [at, r - 0.01, h - edge], color, id }, ...range(6, (i) => { const q = (i + 0.5) / 6; return { can: [add(at, [0, 0, h - edge]), r - edge * (1 - Math.sqrt(1 - q * q)) - 0.01, edge * q], color, id }; }));
  st.rings(K.lathe(dense([[r - 0.02, 0], [r, 0.02], ...K.round(edge, h, edge > 0.2 ? 24 : 6).map(([i, z]) => [r - i, z]), [0.01, h]], 0.05), at, 170), { color, gloss: 0.03, rough: 0.4, mirror: false, ...more }, { id, smooth: 1.5 });
};
/** An arch as a solid: legs `w` wide, a round head, `d` deep. */
export function arch(st, at, { r = 1, w = 0.5, leg = 1, d = 0.7, color, rz = 0 }) {
  const id = `a${at}`,
    m = then(K.mover({ rx: Math.PI / 2 }), K.mover({ rz, at }));
  const line = (q) => [...range(26, (i) => [q, (leg * i) / 26]), ...range(65, (i) => { const a = (i / 64) * Math.PI; return [q * Math.cos(a), leg + q * Math.sin(a)]; }), ...range(26, (i) => [-q, leg * (1 - (i + 1) / 26)])];
  const e = 0.045,
    out = r + w;
  const loops = [[out - e, d / 2], [out - e * 0.3, d / 2 - e * 0.3], [out, d / 2 - e], ...range(4, (i) => [out, mix(d / 2 - e, -d / 2 + e, (i + 1) / 4)]), [out - e, -d / 2], [r + e, -d / 2], [r, -d / 2 + e], ...range(4, (i) => [r, mix(-d / 2 + e, d / 2 - e, (i + 1) / 4)]), [r + e * 0.3, d / 2 - e * 0.3], [r + e, d / 2], ...range(8, (i) => [mix(r + e, out - e, (i + 1) / 9), d / 2])];
  // Front to back round the section; the feet end on the floor.
  const rings = [...loops, loops[0]].map(([q, y]) => line(q).map(([x, z]) => m([x, z, y])));
  st.solid(blockOf(m, [r + w / 2, leg / 2, 0], [w / 2 - 0.01, leg / 2, d / 2 - 0.01], id, color), blockOf(m, [-r - w / 2, leg / 2, 0], [w / 2 - 0.01, leg / 2, d / 2 - 0.01], id, color));
  const inner = [];
  for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI; inner.push(blockOf(then(K.mover({ rz: a, at: [0, leg, 0] }), m), [r + w / 2, 0, 0], [w / 2 - 0.02, ((r + w) * Math.PI) / 32, d / 2 - 0.02], id, color)); }
  st.solid(...inner);
  st.also((pic, lit) => {
    const faces = K.loft(rings, { flip: true }).filter((q) => q.c[2] > 0.001 && Math.max(...q.p.map((p) => Math.hypot(...sub(p, q.p[0])))) < (r + w) * 1.2);
    const g = K.paint(st.cam, faces, (q) => lit.shade(q.c, q.n, st.cam.toEye(q.c), { color, gloss: 0.03, rough: 0.4, mirror: false }, id));
    // Softened inside its own outline, the opening left open.
    const seen = faces.filter((q) => dot(q.n, st.cam.toEye(q.c)) > 0).map((q) => path(q.p.map(st.cam))).join('');
    pic.put(g, `<g ${pic.clip(seen, 'nonzero')}><g ${pic.blur(2.6)}>${g}</g></g>`);
  });
}

/** A sheet of coloured paper, then what stands on it. */
export function papered(pic, cam, light, st, paper, more) {
  K.sweep(pic, cam, light, st.solids, paper, { cell: 7, soft: 4, rays: 28, ...more });
  st.draw(pic);
}
