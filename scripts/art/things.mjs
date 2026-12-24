/* Things: a ring, a pocket device, a phone, tea tins, toy shapes and pots,
   each a solid under a few softboxes. */

import * as K from './kit.mjs';
import { TAU, flat, then, moved, blockOf, dense, curveOf, thrown, mouth, sheet, mark, disc, oblong, ball, drum, arch, papered } from './solids.mjs';

const { add, mul, sub, dot, norm, mix, smooth, lin, times, blend, path, f1, range } = K;
/* ---------- the ring ---------- */

const RING = { r: 1, w: 0.19, t: 0.075 };
const ringRings = (n = 220) => range(n, (i) => { const a = (i / n) * TAU; return range(36, (j) => { const b = (j / 36) * TAU, c = Math.cos(b), s = Math.sin(b); const z = RING.w * Math.sign(c) * Math.abs(c) ** 0.55, d = RING.r + RING.t * Math.sign(s) * Math.abs(s) ** 0.62 * (s > 0 ? 1 - 0.12 * (z / RING.w) ** 2 : 1); return [d * Math.cos(a), d * Math.sin(a), z]; }); });
const ringSolids = (m, color) => range(44, (i) => { const a = (i / 44) * TAU, t = (e) => m(e), o = t([0, 0, 0]); return { id: 'ring', color, shine: 0.5, slab: [t([Math.cos(a) * RING.r, Math.sin(a) * RING.r, 0]), [[Math.cos(a), Math.sin(a), 0], [-Math.sin(a), Math.cos(a), 0], [0, 0, 1]].map((e) => sub(t(e), o)), [RING.t * 0.9, 0.078, RING.w * 0.92]] }; });
/** Satin copper outside, dark resin and three small sensors inside. */
function drawRing(pic, cam, light, solids, m) {
  // Metal needs a room to mirror: pale overhead, warm low down.
  const room = (d) => add(blend(lin('#41312a'), lin('#d8c9bb'), smooth(-0.15, 0.95, d[2])), mul(lin('#ffb98a'), 0.5 * smooth(0.35, 0, Math.abs(d[2] - 0.05)) * smooth(-0.2, 0.9, d[0])));
  const lit = K.scene({ ...light, sky: (d) => mul(room(d), 0.7), solids: solids.filter((q) => q.id !== 'ring'), rays: 12 });
  const o = m([0, 0, 0]),
    axis = sub(m([0, 0, 1]), o);
  const inside = (p) => { const e = sub(p, o), z = dot(e, axis); return Math.hypot(...sub(e, mul(axis, z))) < RING.r - RING.t * 0.45 && Math.abs(z) < RING.w * 0.93; };
  const copper = { color: '#eab48a', metal: 0.86, rough: 0.17, mirror: false },
    resin = { color: '#1b2230', gloss: 0.08, rough: 0.2, mirror: false };
  const faces = K.loft(moved(ringRings(), m), { closed: true });
  const dome = (a) => { const b = then(K.mover({ ry: -Math.PI / 2, at: [RING.r - RING.t * 0.8, 0, 0] }), K.mover({ rz: a }), m); return K.loft(moved(K.lathe([[0.085, 0], [0.083, 0.012], [0.07, 0.024], [0.045, 0.032], [0.002, 0.035]], [0, 0, 0], 26), b)).map((q) => ({ ...q, bump: true })); };
  const bumps = [-1.95, -1.57, -1.19].flatMap(dome);
  pic.put(K.paint(cam, [...faces, ...bumps], (q) => (q.bump ? lit.shade(q.c, q.n, cam.toEye(q.c), { color: '#2a3446', gloss: 0.16, rough: 0.12, mirror: false }) : lit.shade(q.c, q.n, cam.toEye(q.c), inside(q.c) ? resin : copper, 'ring'))));
}

/** The ring standing on dark blue, close. */
function ring() {
  const pic = K.picture('#0a1b30');
  const cam = K.camera({ eye: [0.3, -6.6, 1.75], at: [0.05, 0, 0.97], fov: 24 });
  const m = then(K.mover({ rx: Math.PI / 2 }), K.mover({ rz: 0.66, at: [0, 0, RING.r + RING.t] }));
  const light = {
    lights: [K.softbox([-0.35, 0.1, 1], 0.7, 0.2, '#fff0de', 1.35, { shine: 1.3, turn: 0.5, n: 30 }), K.softbox([-1, -0.5, 0.35], 0.16, 1.1, '#dfe9f8', 0.7, { shine: 1.6 }), K.softbox([0.85, 0.7, 0.35], 0.5, 0.4, '#ffb27a', 0.9, { shine: 1.4 }), K.softbox([0.75, -0.75, 0.25], 0.12, 1, '#ffe0c2', 0.25, { shine: 3 })],
    sky: flat('#33506e', '#0a1625'),
  };
  const solids = ringSolids(m, '#b87a52');
  const lit = K.scene({ ...light, solids, rays: 18 });
  K.ground(pic, cam, lit, {
    color: '#1d3956', wax: 0.16, rough: 0.12, cell: 6, soft: 4,
    dim: (p) => 0.24 + 0.76 * Math.exp(-(p[0] ** 2 + (p[1] - 0.4) ** 2) / 9),
    far: (x, y, t, c) => { const back = blend(lin('#081423'), lin('#24425f'), Math.exp(-(((x - 900) / 560) ** 2 + ((y - 330) / 330) ** 2))); return c ? blend(c, back, smooth(8.5, 17, t)) : back; },
  });
  drawRing(pic, cam, light, solids, m);
  pic.lens = () => ({ bloom: [14, 0.4], grain: 0.04, vignette: [0.5, 820, 440, '#030a14'] });
  return pic;
}
/** Set down for the day on its charger, light through a blind across it. */
function ringRest() {
  const pic = K.picture('#0a1b30');
  const cam = K.camera({ eye: [-2.9, -6.2, 4.3], at: [0.1, 0.05, 0.25], fov: 25.5 });
  const m = K.mover({ at: [0, 0, 0.27 + RING.w], rz: 0.4 });
  const from = norm([-0.66, 0.36, 0.46]);
  const light = {
    lights: [K.softbox(from, 0.035, 0.035, '#dbe6f7', 3.3, { shine: 0.7, n: 26 }), K.softbox([0.9, -0.25, 0.5], 0.5, 0.35, '#ffb380', 0.42, { shine: 2 }), K.softbox([-0.4, 0.8, 0.8], 0.8, 0.14, '#dbe8fb', 0.12, { shine: 6 })],
    sky: flat('#33506e', '#142538'),
  };
  // The blind, across the light: slats a hand apart.
  const [a, up] = [norm(K.cross([0, 0, 1], from)), norm(K.cross(from, norm(K.cross([0, 0, 1], from))))];
  const slats = range(15, (i) => ({ slab: [add(mul(from, 5.2), mul(up, (i - 7) * 0.62)), [a, up, from], [7, 0.19, 0.02]] }));
  const puck = { can: [[0, 0, 0], 1.5, 0.27], color: '#22466c', id: 'puck' };
  const ringOnly = ringSolids(m, '#b87a52');
  const solids = [...ringOnly, puck, { can: [[0, 0, 0.27], 0.8, 0.2], color: '#22466c' }, ...slats];
  const lit = K.scene({ ...light, solids, rays: 18, reach: 3 });
  K.ground(pic, cam, lit, { color: '#2a4560', wax: 0.02, rough: 0.35, cell: 5, soft: 2.4, dim: (p) => 0.3 + 0.7 * Math.exp(-(p[0] ** 2 + p[1] ** 2) / 16) });
  const satin = { color: '#36566f', gloss: 0.035, rough: 0.35, mirror: false };
  const base = K.scene({ ...light, solids: solids.filter((q) => q !== puck), rays: 18, reach: 3 });
  const draw = (prof, step) => K.paint(cam, K.loft(K.lathe(dense(prof, step), [0, 0, 0], 200)), (q) => base.shade(q.c, q.n, cam.toEye(q.c), satin));
  pic.put(draw([[1.44, 0], [1.5, 0.05], [1.5, 0.2], [1.488, 0.235], [1.46, 0.26], [1.42, 0.27], [0.78, 0.27]], 0.028));
  // A thin copper line in the charger's top: it's charging.
  const line = K.lathe([[1.27, 0.272], [1.29, 0.272]], [0, 0, 0], 120).map((l) => l.map(cam));
  pic.put(`<path d="${path(line[1])}${path(line[0])}" fill-rule="evenodd" fill="#f0a873"/>`);
  drawRing(pic, cam, light, [...ringOnly, ...slats], m);
  // The post it sits round, seen through the ring.
  const inner = K.lathe([[RING.r - RING.t, 0.27 + RING.w * 2 - 0.03]], [0, 0, 0], 120)[0].map(cam);
  pic.put(`<g ${pic.clip(path(inner))}>${draw([[0.8, 0.27], [0.8, 0.42], [0.79, 0.45], [0.765, 0.468], [0.72, 0.475], [0.002, 0.476]], 0.03)}</g>`);
  pic.lens = (p) => ({ bloom: [16, 0.3], tilt: [[2.6, p.grad(0, 230, 0, 70, [[0, '#fff', 0], [1, '#fff']])]], grain: 0.045, vignette: [0.5, 800, 450, '#030a14'] });
  return pic;
}

/* ---------- the pocket device ---------- */

const PEB = { w: 1.5, h: 2.36, t: 0.21 };
/** Pebble: a smooth shell, a round-cornered screen with a shelf of three
    shapes, and a dial. `m` puts it somewhere. */
function pebble(st, cam, m, { shell, dial = '#f5e66b', id, night = '#1b2648', marks = ['#f5e66b', '#f58e7c', '#a1c4f1', '#fffdf4'], fine = 1 }) {
  const { w, h, t } = PEB;
  const n = 14;
  const prof = [...range(2 * n + 1, (i) => { const a = (i / (2 * n) - 0.5) * Math.PI; return [t * (1 - Math.cos(a)) * 1.25, t * Math.sin(a)]; }), [t * 1.25 + 0.03, t]];
  const body = K.slab(w, h, 0.7, prof, 20 * fine, 8 * fine);
  const skin = { color: shell, gloss: 0.035, rough: 0.42, mirror: false };
  st.solid(blockOf(m, [0, 0, 0], [w / 2 - 0.12, h / 2 - 0.12, t * 0.97], id, shell), blockOf(m, [0, 0, 0], [w / 2 - 0.02, h / 2 - 0.5, t * 0.6], id, shell), blockOf(m, [0, 0, 0], [w / 2 - 0.42, h / 2 - 0.02, t * 0.7], id, shell));
  const D = { x: 0.34, y: -0.74, r: 0.27, h: 0.15 };
  // Four slabs, each turned a little more, are round enough for its shadow.
  st.solid(...range(4, (i) => blockOf(then(K.mover({ rz: (i * Math.PI) / 4, at: [D.x, D.y, t + D.h / 2] }), m), [0, 0, 0], [D.r * 0.98, D.r * 0.41, D.h / 2], id + 'dial')));
  st.rings(moved(body, m), skin, { id });
  st.also((pic, lit) => {
    const i = t * 1.25 + 0.025;
    sheet(pic, cam, K.rrect(w - 2 * i, h - 2 * i, 0.7 - i, 16), m, t, (p, nn) => lit.shade(p, nn, cam.toEye(p), skin, id), { n: 60, soft: 2 });
    if (dot(sub(m([0, 0, 1]), m([0, 0, 0])), cam.toEye(m([0, 0, 0]))) < 0) return;
    // The screen, sunk a hair into the shell.
    const S = oblong(0, 0.3, 1.1, 1.36, 0.42),
      o = mark(cam, m, S, t),
      a = cam(m([-0.5, 0.95, t])),
      b = cam(m([0.4, -0.4, t]));
    pic.put(`<path d="${mark(cam, m, oblong(0, 0.3, 1.13, 1.39, 0.435), t)}" fill="#000" opacity=".22"/>`, `<path d="${o}" fill="${pic.grad(a[0], a[1], b[0], b[1], [[0, K.tint(night, '#ffffff', 0.1)], [1, night]])}"/>`);
    const on = `<g ${pic.clip(o)}>`;
    pic.put(
      `${on}<path d="${mark(cam, m, disc(0, 0.3, 0.33), t)}" fill="${marks[0]}"/><path d="${mark(cam, m, oblong(0, 0.02, 1.2, 0.56, 0.01), t)}" fill="${night}"/>`,
      `<path d="${mark(cam, m, oblong(-0.29, -0.09, 0.21, 0.21, 0.07), t)}" fill="${marks[1]}"/><path d="${mark(cam, m, disc(0, -0.09, 0.105), t)}" fill="${marks[2]}"/><path d="${mark(cam, m, disc(0.29, -0.16, 0.13, 30, 0, Math.PI), t)}" fill="${marks[3]}"/>`,
      `<path d="${mark(cam, m, [[-0.6, 1.1], [0.02, 1.1], [-0.42, -0.5], [-0.6, -0.5]], t)}" fill="#ffffff" opacity=".07"/></g>`,
    );
    // Sound comes out of nine small holes.
    let holes = '';
    for (const x of [-0.48, -0.36, -0.24]) for (const y of [-0.62, -0.74, -0.86]) holes += mark(cam, m, disc(x, y, 0.026, 14), t);
    pic.put(`<path d="${holes}" fill="${K.tint(shell, '#1a1420', 0.72)}"/>`);
    // The dial, ribbed round its side.
    const dialAt = then(K.mover({ at: [D.x, D.y, t] }), m),
      ribs = 30,
      seg = ribs * 6;
    const wheel = [[1.02, 0], [1.02, 0.03], [1, 0.045], [1, 0.105], [0.985, 0.13], [0.94, D.h], [0.86, D.h + 0.004]].map(([k, z]) => range(seg, (j) => { const c = (j / seg) * TAU, rib = z > 0.03 && z < 0.12 ? 1 - 0.035 * smooth(-0.2, 0.5, Math.cos(c * ribs)) : 1; return [D.r * k * rib * Math.cos(c), D.r * k * rib * Math.sin(c), z]; }));
    const paint = { color: dial, gloss: 0.05, rough: 0.3, mirror: false };
    pic.put(K.paint(cam, K.loft(moved(wheel, dialAt)), (q) => lit.shade(q.c, q.n, cam.toEye(q.c), paint, id + 'dial')));
    const dish = [0.86, 0.8, 0.66, 0.5, 0.33, 0.16, 0.01].map((k) => range(60, (j) => [D.r * k * Math.cos((j / 60) * TAU), D.r * k * Math.sin((j / 60) * TAU), D.h + 0.004 - 0.05 * Math.max(0, 0.8 - k)]));
    pic.put(K.paint(cam, K.loft(moved(dish, dialAt)), (q) => lit.shade(q.c, q.n, cam.toEye(q.c), paint, id + 'dial'), { sort: false }));
    pic.put(`<path d="${mark(cam, dialAt, oblong(0, D.r * 0.62, 0.028, 0.1, 0.014), D.h)}" fill="${K.tint(dial, '#1a1420', 0.65)}"/>`);
  });
}
/** Bright, soft daylight for toy colours. */
const toyLight = (from = [-0.7, -0.55, 0.95], power = 1.5) => ({ lights: [K.softbox(from, 0.42, 0.42, '#fff4e4', power, { n: 44, shine: 0.8 }), K.softbox([0.8, -0.6, 0.4], 0.5, 0.5, '#dfe9ff', 0.16, { shine: 0.8 })], sky: flat('#a9adb8', '#8e8680'), rays: 22, reach: 4 });
/** Pebble on a drum, a ball behind it. */
function pebbleCover() {
  const pic = K.picture('#f29a86');
  const cam = K.camera({ eye: [-1.2, -9.2, 2.6], at: [0.16, 0, 1.5], fov: 25 });
  const light = toyLight([-0.75, -0.6, 0.9]);
  const st = K.stage(cam, light);
  ball(st, [1.42, 1.25, 1.02], 1.02, '#f5dc55');
  drum(st, [-1.95, 1.5, 0], 0.62, 1.9, '#fff3df', { edge: 0.62 * 0.98 });
  drum(st, [0, 0, 0], 1.5, 0.52, '#8fb8ee');
  drum(st, [2.35, -0.75, 0], 0.42, 0.24, '#3058ef');
  ball(st, [-1.75, -0.95, 0.27], 0.27, '#3058ef');
  pebble(st, cam, then(K.mover({ rx: Math.PI / 2 - 0.13 }), K.mover({ rz: 0.3, at: [-0.05, 0.1, 0.52 + PEB.h / 2 - 0.005] })), { shell: '#f1ece2', id: 'p', fine: 2 });
  papered(pic, cam, light, st, '#f0907c', { lift: '#f4a08d', from: 9, to: 15 });
  pic.lens = () => ({ grain: 0.03, vignette: [0.16, 760, 430, '#8a2f22'] });
  return pic;
}
/** The dial and the shelf, close. */
function pebbleClose() {
  const pic = K.picture('#f3d44f');
  const m = then(K.mover({ rx: Math.PI / 2 - 0.42 }), K.mover({ rz: 0.42, at: [0, 0, 1.2] }));
  const cam = K.camera({ eye: [-0.9, -5.6, 3.1], at: [0.16, 0, 0.98], fov: 21 });
  const light = toyLight([-0.8, -0.35, 0.8], 1.45);
  const st = K.stage(cam, light);
  pebble(st, cam, m, { shell: '#efeae1', dial: '#f27f6c', id: 'p', fine: 2 });
  papered(pic, cam, light, st, '#f2cf45', { lift: '#f7dc6a', from: 6, to: 12, z: 0.0 });
  pic.lens = (p) => ({ tilt: [[2.4, p.grad(0, 210, 0, 40, [[0, '#fff', 0], [1, '#fff']])]], grain: 0.03, vignette: [0.16, 820, 440, '#7a5200'] });
  return pic;
}
/** Three of them playing: one on the arch, one leaning, one standing. */
function pebblePlay() {
  const pic = K.picture('#a1c4f1');
  const cam = K.camera({ eye: [-0.9, -11.4, 3.1], at: [0.05, 0, 1.6], fov: 24.5 });
  const light = toyLight([-0.75, -0.5, 1]);
  const st = K.stage(cam, light);
  arch(st, [0.15, 0.55, 0], { r: 0.72, w: 0.52, leg: 0.95, d: 0.95, color: '#f5e066' });
  ball(st, [2.75, 1.0, 0.7], 0.7, '#3058ef');
  drum(st, [-2.7, 1.1, 0], 0.75, 0.55, '#fff3df');
  pebble(st, cam, then(K.mover({ rx: Math.PI / 2 - 0.06 }), K.mover({ rz: 0.34, at: [-2.02, -0.35, PEB.h / 2 - 0.02] })), { shell: '#f3eee5', id: 'a' });
  pebble(st, cam, then(K.mover({ rz: Math.PI / 2 + 0.16, rx: 0.42 }), K.mover({ rz: -0.12, at: [0.15, 0.36, 2.5] })), { shell: '#5f90e0', dial: '#fff3df', id: 'b' });
  ball(st, [-0.5, 0.72, 3.06], 0.27, '#f27f6c');
  pebble(st, cam, then(K.mover({ rz: 0.36 }), K.mover({ rx: Math.PI / 2 - 0.1 }), K.mover({ rz: -0.32, at: [2.02, -0.3, PEB.h / 2 + 0.02] })), { shell: '#e58d72', dial: '#f5e66b', id: 'c' });
  papered(pic, cam, light, st, '#97bdef', { lift: '#aecdf5', from: 11.5, to: 18 });
  pic.lens = () => ({ grain: 0.03, vignette: [0.14, 800, 450, '#1c3e7a'] });
  return pic;
}
/** Big plain shapes, set out like a small stage. */
function shapes() {
  const pic = K.picture('#f4eddc');
  const cam = K.camera({ eye: [-2.4, -12, 3.6], at: [0.05, 0, 1.36], fov: 25 });
  const light = toyLight([-0.8, -0.4, 0.85], 1.5);
  const st = K.stage(cam, light);
  arch(st, [-0.75, 0.9, 0], { r: 0.85, w: 0.72, leg: 1.35, d: 1.05, color: '#f27f6c' });
  // A half disc on its edge.
  const half = then(K.mover({ rx: Math.PI / 2 }), K.mover({ rz: -0.3, at: [2.35, 0.55, 0] }));
  const R = 1.42;
  const out = (q) => [...range(49, (i) => { const a = (i / 48) * Math.PI; return [q * Math.cos(a), q * Math.sin(a)]; }), ...range(11, (i) => [mix(-q, q, (i + 1) / 12), 0])];
  st.solid(...range(8, (i) => { const x = ((i + 0.5) / 8) * 2 * R - R, h = Math.sqrt(R * R - x * x); return blockOf(half, [x, h / 2, 0], [R / 8, h / 2 - 0.02, 0.33], 'half', '#f5dc55'); }));
  st.rings(moved([[R, -0.35], [R, -0.1], [R, 0.12], [R, 0.3], [R - 0.015, 0.335], [R - 0.05, 0.35], ...range(9, (i) => [(R - 0.05) * (1 - (i + 1) / 9.001), 0.35])].map(([q, z]) => out(q).map(([x, y]) => [x, y, z])), half), { color: '#f5dc55', gloss: 0.03, rough: 0.4, mirror: false }, { id: 'half' });
  // The cone, in rings from its foot.
  const tip = [-3.05, -0.35, 0];
  st.solid(...range(8, (i) => ({ can: [add(tip, [0, 0, i * 0.24]), 0.86 * (1 - (i + 0.7) / 8.2), 0.24], color: '#a1c4f1', id: 'cone' })));
  st.rings(K.lathe(dense([[0.85, 0], [0.87, 0.03], [0.85, 0.07], [0.05, 1.93], [0.02, 1.96], [0.002, 1.965]], 0.1), tip, 110), { color: '#8db7ee', gloss: 0.03, rough: 0.4, mirror: false }, { id: 'cone' });
  ball(st, [-0.75, 0.55, 0.62], 0.62, '#3058ef');
  drum(st, [0.95, -1.35, 0], 0.62, 0.42, '#fffaf0');
  ball(st, [0.95, -1.35, 0.42 + 0.36], 0.36, '#f27f6c');
  ball(st, [-1.75, -1.55, 0.24], 0.24, '#f5dc55');
  drum(st, [3.75, -0.9, 0], 0.4, 1.0, '#3058ef', { edge: 0.39 });
  papered(pic, cam, light, st, '#f1e9d6', { lift: '#f7f1e3', from: 12.5, to: 20 });
  pic.lens = () => ({ grain: 0.03, vignette: [0.12, 800, 450, '#7a5a30'] });
  return pic;
}

/* ---------- the phone ---------- */

const FORM = { w: 1.5, h: 3.12, t: 0.085, r: 0.24 };
/** Form 01 from behind: satin glass, a metal band, one lens. */
function form(st, cam, m, { id, front = false, fine = 1, glass = '#101112', band = '#8b8c8e' }) {
  const { w, h, t, r } = FORM;
  const n = 7;
  const prof = [...range(2 * n + 1, (i) => { const a = (i / (2 * n) - 0.5) * Math.PI; return [0.05 * (1 - Math.cos(a)), t * Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.8]; })];
  st.solid(blockOf(m, [0, 0, 0], [w / 2 - 0.03, h / 2 - 0.03, t * 0.96], id, glass));
  const metal = { color: band, metal: 0.95, rough: 0.2, mirror: false };
  st.rings(moved(K.slab(w, h, r, prof, 14 * fine, 30 * fine), m), metal, { id });
  st.also((pic, lit) => {
    const i = 0.045;
    const sheen = { color: glass, gloss: front ? 0.07 : 0.055, rough: front ? 0.05 : 0.17, mirror: false };
    if (dot(sub(m([0, 0, 1]), m([0, 0, 0])), cam.toEye(m([0, 0, t]))) < 0) return;
    sheet(pic, cam, K.rrect(w - 2 * i, h - 2 * i, r - i, 16), m, t, (p, nn) => lit.shade(p, nn, cam.toEye(p), sheen, id), { n: 40 * fine, soft: 1.6 });
    pic.put(`<path d="${mark(cam, m, K.rrect(w - 2 * i, h - 2 * i, r - i, 16), t)}" fill="none" stroke="#000" stroke-width="1.6" opacity=".55"/>`);
    // The button on its side: one press opens the camera.
    const side = (y0, y1, x, z) => [[x, y0, -z], [x, y1, -z], [x, y1, z], [x, y0, z]];
    const btn = side(0.2, 0.72, w / 2 + 0.004, 0.032).map((p) => cam(m(p)));
    if (dot(sub(m([1, 0, 0]), m([0, 0, 0])), cam.toEye(m([w / 2, 0, 0]))) > 0) pic.put(`<path d="${path(btn)}" fill="#3a3a3b" stroke="#0a0a0a" stroke-width="2.4" stroke-linejoin="round"/>`);
    if (front) return;
    lens(pic, cam, lit, then(K.mover({ at: [0, h / 2 - 0.52, t] }), m), fine);
    const flash = mark(cam, m, disc(0.46, h / 2 - 0.52, 0.045, 30), t);
    pic.put(`<path d="${flash}" fill="#d8d6cf" stroke="#4a4a49" stroke-width="${1.2 * fine}"/>`);
  });
}
/** The lens: a ribbed ring, a stepped barrel, glass over it. */
function lens(pic, cam, lit, m, fine = 1) {
  const seg = 90 * fine,
    draw = (prof, mat, o = {}) => pic.put(K.paint(cam, K.loft(moved(K.lathe(prof, [0, 0, 0], seg), m), o), (q) => lit.shade(q.c, q.n, cam.toEye(q.c), mat), { both: o.flip }));
  const dark = (c, rough = 0.3, gloss = 0.05) => ({ color: c, gloss, rough, mirror: false });
  // Its own small shadow on the back.
  const [cx, cy] = cam(m([0, 0, 0])),
    px = Math.hypot(...sub(cam(m([0.34, 0, 0])), cam(m([0, 0, 0]))).slice(0, 2), 0);
  pic.put(`<circle cx="${f1(cx + px * 0.1)}" cy="${f1(cy + px * 0.14)}" r="${f1(px * 1.02)}" fill="#000" opacity=".6" ${pic.blur(Math.round(px * 0.08) + 1)}/>`);
  draw(dense([[0.35, 0], [0.35, 0.045], [0.343, 0.06], [0.33, 0.066], [0.29, 0.066], [0.282, 0.06]], 0.02), { color: '#a6a7a9', metal: 0.95, rough: 0.16, mirror: false });
  const steps = [[0.282, 0.06], [0.28, 0.02], [0.245, 0.018], [0.24, 0], [0.205, -0.004], [0.2, -0.03], [0.165, -0.034], [0.16, -0.06], [0.125, -0.065], [0.12, -0.09]];
  for (let i = 0; i < steps.length - 1; i++) draw(dense([steps[i], steps[i + 1]], 0.012), dark(i % 2 ? '#1b1c1e' : '#0b0c0d', 0.25, 0.09), { flip: false });
  draw([[0.12, -0.09], [0.08, -0.092], [0.04, -0.093], [0.001, -0.093]], dark('#030405', 0.05, 0.1));
  // The glass, shown only by what it reflects.
  const dome = K.loft(moved(K.lathe(range(20 * fine + 1, (i) => { const q = 0.28 * (1 - i / (20 * fine + 0.2)); return [q, 0.058 + 0.075 * (1 - (q / 0.28) ** 2)]; }), [0, 0, 0], seg), m));
  pic.put(`<g style="mix-blend-mode:screen">${K.paint(cam, dome, (q) => { const c = lit.shade(q.c, q.n, cam.toEye(q.c), { color: '#000000', gloss: 0.085, rough: 0.03, mirror: false }); return mul(c, 1.25); })}</g>`);
}
/** Grey light for the phone: a tall panel each back can mirror the soft
    edge of, and strips for the metal. */
const greyStudio = (...panels) => ({
  lights: [...panels, K.softbox([-0.8, -0.35, 0.75], 0.2, 1, '#ffffff', 0.7, { shine: 1.9 }), K.softbox([0.95, 0.15, 0.35], 0.12, 1.2, '#ffffff', 0.8, { shine: 3 }), K.softbox([0, 0.9, 0.7], 0.9, 0.18, '#ffffff', 0.9, { shine: 2 })],
  sky: flat('#4a4a4a', '#161616'),
  rays: 14,
});
/** Two of them on black: the back, and the screen from the side. */
function formPhone() {
  const pic = K.picture('#080808');
  const cam = K.camera({ eye: [-1.4, -10.2, 2.1], at: [0.12, 0, 1.52], fov: 21.5 });
  const light = greyStudio(K.softbox([1, -0.44, 0.34], 0.3, 0.6, '#ffffff', 0.2, { shine: 17, turn: 0.3 }), K.softbox([-0.74, 0.66, 0.3], 0.26, 0.7, '#ffffff', 0.07, { shine: 17, turn: 0.5 }));
  const st = K.stage(cam, light);
  form(st, cam, then(K.mover({ rx: Math.PI / 2 }), K.mover({ rz: -0.95, at: [1.42, 0.85, FORM.h / 2 + 0.01] })), { id: 'b', front: true });
  form(st, cam, then(K.mover({ rx: Math.PI / 2 - 0.03 }), K.mover({ rz: 0.36, at: [-0.42, 0, FORM.h / 2 + 0.01] })), { id: 'a', fine: 2 });
  const lit = K.scene({ ...light, solids: st.solids, rays: 16 });
  K.ground(pic, cam, lit, { color: '#262626', wax: 0.2, rough: 0.12, soft: 5, cell: 7, dim: (p) => 0.2 + 0.8 * Math.exp(-((p[0] - 0.3) ** 2 + p[1] ** 2) / 12), far: (x, y, t, c) => { const back = blend(lin('#080808'), lin('#545452'), Math.exp(-(((x - 880) / 480) ** 2 + ((y - 400) / 360) ** 2))); return c ? blend(c, back, smooth(11, 20, t)) : back; } });
  st.draw(pic);
  pic.lens = () => ({ bloom: [14, 0.3], grain: 0.045, vignette: [0.5, 800, 440] });
  return pic;
}
/** The lens and the edge, very close. */
function formDetail() {
  const pic = K.picture('#080808');
  const m = then(K.mover({ rx: Math.PI / 2 - 0.5 }), K.mover({ rz: 0.5, at: [0, 0, 1.5] }));
  const eye = m([0.05, FORM.h / 2 - 0.5, 0]);
  const cam = K.camera({ eye: add(eye, [-0.35, -3.6, 1.35]), at: add(eye, [0.16, 0, 0]), fov: 23 });
  const light = greyStudio(K.softbox([-0.35, -0.72, 1.25], 0.3, 0.5, '#ffffff', 0.3, { shine: 9, turn: 0.4 }), K.softbox([-0.95, -0.4, 0.3], 0.1, 0.5, '#ffffff', 0.2, { shine: 12 }), K.softbox([1, -0.1, 0.8], 0.26, 0.6, '#ffffff', 0.15, { shine: 17, turn: 0.4 }));
  const st = K.stage(cam, light);
  form(st, cam, m, { id: 'a', fine: 3 });
  pic.all(pic.glow(1180, 240, 860, [[0, '#3a3a38'], [0.55, '#1f1f1e'], [1, '#0a0a0a']]));
  st.draw(pic);
  pic.lens = (p) => ({ bloom: [16, 0.34], tilt: [[3, p.grad(0, 640, 0, 880, [[0, '#fff', 0], [1, '#fff']])]], grain: 0.05, vignette: [0.5, 800, 420] });
  return pic;
}
/** On a pale desk with the drawing it came from, a pencil, a cup. */
function formDesk() {
  const pic = K.picture('#c9c8c4');
  const cam = K.camera({ eye: [-2.6, -8.6, 8.2], at: [0.2, 0.1, 0], fov: 28 });
  const light = { lights: [K.softbox([-0.72, 0.42, 0.62], 0.1, 0.1, '#fffaf2', 1.55, { n: 20, shine: 1.2 }), K.softbox([0.7, 0.5, 0.7], 0.5, 0.5, '#eef0f4', 0.16)], sky: flat('#a5a5a3', '#8c8b88'), rays: 22, reach: 4 };
  const st = K.stage(cam, light);
  const cup = [3.05, 2.3, 0];
  const m = K.mover({ rz: -0.24, at: [0.95, -0.1, FORM.t + 0.01] });
  // The sheet and its drawing: the phone in outline, with its measures.
  const sheetAt = K.mover({ rz: 0.16, at: [-1.75, 0.35, 0.012] });
  const page = [[-1.75, -2.35], [1.75, -2.35], [1.75, 2.35], [-1.75, 2.35]];
  st.also((p, lit) => {
    p.put(`<path d="${mark(cam, sheetAt, page.map(([x, y]) => [x + 0.04, y - 0.05]), 0)}" fill="#3c3a36" opacity=".34" ${p.blur(5)}/>`);
    sheet(p, cam, page, sheetAt, 0, (q, nn) => lit.shade(q, nn, cam.toEye(q), { color: '#f1efe9' }), { n: 46, soft: 3 });
    const L = (pts, w = 1.5, o = 0.75, close = true) => p.put(`<path d="${path(pts.map(([x, y]) => cam(sheetAt([x, y, 0]))), close)}" fill="none" stroke="#3a3a3a" stroke-width="${w}" opacity="${o}" stroke-linejoin="round"/>`);
    const s = 0.98;
    const at = (o, dx) => o.map(([x, y]) => [x * s + dx, y * s + 0.1]);
    L(at(K.rrect(1.5, 3.12, 0.24, 10), -0.45));
    L(at(K.rrect(1.42, 3.04, 0.2, 10), -0.45), 0.9, 0.5);
    for (const q of [0.35, 0.28, 0.2, 0.12]) L(at(disc(0, 1.04, q), -0.45), 1.1, 0.65);
    L(at(oblong(0, 0, 0.17, 3.12, 0.05), 1.0));
    L([[-1.35, -1.43], [-1.35, 1.63]], 1, 0.6, false);
    L([[-1.45, -1.43], [-1.25, -1.43]], 1, 0.6, false);
    L([[-1.45, 1.63], [-1.25, 1.63]], 1, 0.6, false);
    L([[-1.18, -1.78], [0.28, -1.78]], 1, 0.6, false);
    for (const x of [-1.18, 0.28]) L([[x, -1.86], [x, -1.7]], 1, 0.6, false);
    L([[-0.45, 1.95], [-0.45, -1.6]], 0.8, 0.45, false);
  });
  form(st, cam, m, { id: 'a', fine: 2, glass: '#151617', band: '#9b9c9e' });
  // A pencil: six flat sides, a cut point.
  const pen = then(K.mover({ ry: Math.PI / 2 }), K.mover({ rz: 1.16, at: [2.35, -2.5, 0.085] }));
  st.solid(blockOf(pen, [0, 0, 1.4], [0.07, 0.07, 1.4], 'pen'));
  const hexa = (r, z) => range(6, (i) => pen([r * Math.cos((i / 6) * TAU + 0.5), r * Math.sin((i / 6) * TAU + 0.5), z]));
  st.rings([hexa(0.09, 0), hexa(0.09, 0.8), hexa(0.09, 1.6), hexa(0.09, 2.4)], { color: '#34352f', gloss: 0.05, rough: 0.3 }, { id: 'pen' });
  st.rings([hexa(0.09, 2.4), hexa(0.055, 2.62), hexa(0.03, 2.76)], { color: '#d9c9ae' }, { id: 'pen' });
  st.rings([hexa(0.03, 2.76), hexa(0.004, 2.87)], { color: '#222222' }, { id: 'pen' });
  thrown(st, cup, [...curveOf([[0.4, 0], [0.47, 0.04], [0.6, 0.3], [0.69, 0.75], [0.72, 1.15]], 40), [0.7, 1.17], [0.67, 1.15]], '#e6e4de', { gloss: 0.04, rough: 0.3 });
  st.also((p) => p.put(K.paint(cam, K.loft(K.lathe(dense([[0.67, 1.15], [0.62, 0.85]], 0.03), cup, 120), { flip: true }), (q) => mul(lin('#bdbbb5'), 0.45 + 0.5 * Math.max(0, dot(q.n, norm([-0.72, 0.42, 0.62])))))));
  const [bx, by] = cam(add(cup, [0, 0, 0.98]));
  mouth(st, cup, 0.65, 0.98, (p) => p.grad(bx - 50, by - 20, bx + 60, by + 20, [[0, '#2a211b'], [1, '#54402f']]));
  const lit = K.scene({ ...light, solids: st.solids });
  K.ground(pic, cam, lit, { color: '#cfcdc8', wax: 0.02, soft: 4, cell: 6 });
  st.draw(pic);
  // Leaves outside the window.
  const r = K.random(12);
  let d = '';
  for (let i = 0; i < 46; i++) { const x = r(-60, 760), y = r(-40, 330) * (1 - x / 1100), a = r(0, 180); d += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(r(30, 62))}" ry="${f1(r(9, 17))}" transform="rotate(${f1(a)} ${f1(x)} ${f1(y)})"/>`; }
  pic.put(`<g fill="#37352f" opacity=".2" ${pic.soften(8)}>${d}</g>`);
  pic.lens = () => ({ grain: 0.04, vignette: [0.3, 850, 450, '#26241f'] });
  return pic;
}

/* ---------- tea ---------- */

/** A tea tin: painted metal, a deep lid, a paper label with a sun or a
    moon. `turn` faces the label somewhere else. */
function tin(st, cam, at, { r = 0.62, h = 1.5, lid = 0.4, color, cap = color, paper = '#f4ead5', ink, sign, turn = -1.5 }) {
  const id = `t${at}`;
  st.solid({ can: [at, r, h - 0.01], color, id });
  const paint = { color, gloss: 0.05, rough: 0.28, mirror: false },
    top = { color: cap, gloss: 0.05, rough: 0.28, mirror: false };
  st.rings(K.lathe(dense([[r - 0.025, 0], [r - 0.004, 0.012], [r, 0.03], [r, h - lid]], 0.07), at, 130), paint, { id });
  st.also((pic, lit) => {
    // Marks bent round the side, cut in upright strips so each is lit.
    const on = (a, z) => add(at, [(r + 0.003) * Math.cos(a), (r + 0.003) * Math.sin(a), z]);
    const strip = (half, lo, hi, c, n = 60, a0 = turn) => {
      const f = [];
      for (let i = 0; i < n; i++) {
        const u = mix(-half, half, i / n),
          v = mix(-half, half, (i + 1) / n),
          [l0, h0, l1, h1] = [lo(u), hi(u), lo(v), hi(v)];
        if (h0 - l0 < 1e-4 && h1 - l1 < 1e-4) continue;
        const k = Math.max(1, Math.round(Math.max(h0 - l0, h1 - l1) / 0.09));
        for (let j = 0; j < k; j++) { const p = [on(a0 + u / r, mix(l0, h0, j / k)), on(a0 + v / r, mix(l1, h1, j / k)), on(a0 + v / r, mix(l1, h1, (j + 1) / k)), on(a0 + u / r, mix(l0, h0, (j + 1) / k))]; const a = a0 + (u + v) / 2 / r; f.push({ p, n: [Math.cos(a), Math.sin(a), 0], c: mul(p.reduce(add), 0.25) }); }
      }
      pic.put(K.paint(cam, f, (q) => lit.shade(q.c, q.n, cam.toEye(q.c), { color: c, gloss: 0.01, rough: 0.5, mirror: false }, id), { sort: false, seam: 0.5 }));
    };
    const [z0, z1] = [0.14, h - lid - 0.13],
      half = 0.5,
      c = 0.05;
    const round = (u) => { const e = Math.max(0, Math.abs(u) - (half - c)); return c - Math.sqrt(Math.max(0, c * c - e * e)); };
    strip(half, (u) => z0 + round(u), (u) => z1 - round(u), paper, 80);
    const mid = z0 + (z1 - z0) * 0.6,
      R = 0.2,
      circle = (u, q = R) => Math.sqrt(Math.max(0, q * q - u * u));
    if (sign === 'rise') {
      strip(R, () => mid - 0.06, (u) => mid - 0.06 + circle(u), ink);
      strip(0.36, () => mid - 0.085, () => mid - 0.07, ink, 20);
      for (const a of [0.35, 0.96, 1.57, 2.18, 2.79]) { const [x, y] = [Math.cos(a), Math.sin(a)]; strip(0.012, () => mid - 0.06 + y * 0.25, () => mid - 0.06 + y * 0.33, ink, 2, turn + (x * 0.29) / r); }
    } else if (sign === 'noon') strip(R, (u) => mid - circle(u), (u) => mid + circle(u), ink);
    else {
      strip(R, (u) => mid - circle(u), (u) => mid + circle(u), ink);
      strip(R * 0.86, (u) => mid + 0.035 - circle(u, R * 0.86), (u) => mid + 0.035 + circle(u, R * 0.86), paper, 50, turn + 0.085 / r);
    }
    // Two rules where the words would go.
    strip(0.2, () => z0 + 0.13, () => z0 + 0.145, ink, 14);
    strip(0.11, () => z0 + 0.085, () => z0 + 0.097, ink, 10);
  });
  st.rings(K.lathe(dense([[r + 0.004, h - lid], [r + 0.018, h - lid + 0.008], [r + 0.018, h - 0.05], [r + 0.012, h - 0.02], [r - 0.012, h - 0.003], [r - 0.04, h], [r - 0.07, h - 0.006], [r - 0.085, h - 0.02], [0.01, h - 0.02]], 0.07), at, 130), top, { id });
}
/** The family: three tins, three times of day. */
function teaTins() {
  const pic = K.picture('#ecdfc6');
  const cam = K.camera({ eye: [-0.5, -10.4, 2.9], at: [0.02, 0, 1.08], fov: 23 });
  const light = { lights: [K.softbox([-0.85, -0.2, 0.62], 0.16, 0.2, '#fff0d8', 1.75, { n: 48, shine: 0.9 }), K.softbox([0.8, -0.5, 0.4], 0.4, 0.5, '#ffe9d2', 0.12)], sky: flat('#a89f94', '#a18c74'), rays: 24, reach: 4 };
  const st = K.stage(cam, light);
  st.block([0.72, -0.45, 0], [3.6, 1.6, 0.44], { color: '#d8bf9a' }, { step: 0.045, soft: 3 });
  st.block([-0.62, 0.65, 0], [0.72, 1.95, 0.9], { color: '#e3d0b0' }, { step: 0.045, soft: 3 });
  tin(st, cam, [0.04, 1.28, 0.9], { color: '#c2542c', ink: '#c2542c', sign: 'noon', turn: -1.54 });
  tin(st, cam, [1.62, 0.42, 0.44], { color: '#432a40', ink: '#432a40', sign: 'moon', turn: -1.72 });
  tin(st, cam, [-1.5, -0.1, 0], { color: '#dfae52', ink: '#b8732a', sign: 'rise', turn: -1.42 });
  // A cup, tea in it, and a scoop's worth of leaves.
  const cup = [0.02, -1.35, 0];
  thrown(st, cup, [...curveOf([[0.19, 0], [0.23, 0.03], [0.32, 0.16], [0.37, 0.32], [0.38, 0.42]], 36), [0.37, 0.427], [0.36, 0.42]], '#f0e6d2', { gloss: 0.05, rough: 0.28 });
  mouth(st, cup, 0.362, 0.418, '#c9b697');
  const [bx, by] = cam(add(cup, [0, 0, 0.37]));
  mouth(st, cup, 0.346, 0.37, (p) => p.grad(bx - 40, by, bx + 40, by, [[0, '#8a451c'], [0.6, '#b8652a'], [1, '#d58a45']]));
  papered(pic, cam, light, st, '#ebdcc0', { lift: '#f0e5cf', from: 11.5, to: 18, deep: 0.92 });
  pic.lens = () => ({ grain: 0.035, vignette: [0.2, 760, 430, '#5a3a22'] });
  return pic;
}
/** One of them in use, among cups on a kitchen shelf. */
function teaShelf() {
  const pic = K.picture('#dccab0');
  const cam = K.camera({ eye: [-0.9, -8.4, 2.05], at: [0.05, 0, 1.22], fov: 26 });
  const from = norm([-0.74, -0.5, 0.42]);
  const light = { lights: [K.softbox(from, 0.032, 0.032, '#ffe3b8', 2.2, { n: 40, shine: 0.9 }), K.softbox([0.3, -1, 0.5], 0.7, 0.6, '#f2ead9', 0.3, { n: 12 })], sky: flat('#a3988a', '#97836b'), rays: 24, reach: 3 };
  const st = K.stage(cam, light);
  // A window across the light: its frame and bars fall on the wall.
  const [wa, wu] = [norm(K.cross([0, 0, 1], from)), norm(K.cross(from, norm(K.cross([0, 0, 1], from))))];
  const middle = add([0.2, 1.1, 1.9], mul(from, 7));
  const bar = (x0, x1, y0, y1) => st.solid({ slab: [add(middle, add(mul(wa, (x0 + x1) / 2), mul(wu, (y0 + y1) / 2))), [wa, wu, from], [(x1 - x0) / 2, (y1 - y0) / 2, 0.04]] });
  bar(-12, -1.75, -9, 9);
  bar(1.75, 12, -9, 9);
  bar(-2, 2, 1.55, 9);
  bar(-2, 2, -9, -2.6);
  bar(-0.07, 0.07, -3, 2);
  for (const y of [-1.2, 0.18]) bar(-2, 2, y - 0.06, y + 0.06);
  const wall = { color: '#e2d1b7' };
  st.panel([-4.3, 1.1, -1.6], [8.9, 0, 0], [0, 0, 5.1], wall, { step: 0.027, soft: 4 });
  const oak = { color: (p) => K.tint('#a8774a', '#b98656', ((Math.floor(p[1] * 7) * 7919) % 11) / 11), gloss: 0.03, rough: 0.3 };
  for (const x of [-2.6, 2.6]) st.block([x - 0.05, 0.2, -0.75], [x + 0.05, 1.1, -0.16], { color: '#8e6440' }, { step: 0.08 });
  st.block([-4.4, -0.45, -0.16], [4.4, 1.1, 0], oak, { step: 0.035, soft: 1.8 });
  // Bowls, stacked.
  const bowl = (z, k = 1) => [...curveOf([[0.2 * k, z], [0.26 * k, z + 0.03], [0.44 * k, z + 0.15], [0.53 * k, z + 0.28], [0.55 * k, z + 0.34]], 30), [0.535 * k, z + 0.347], [0.52 * k, z + 0.34]];
  const at = [-1.95, 0.35, 0];
  thrown(st, at, bowl(0), '#cfc3ad', { slices: 8 });
  thrown(st, at, bowl(0.13, 0.97), '#8d7b8a', { slices: 8 });
  thrown(st, at, bowl(0.26, 0.94), '#e6dac3', { slices: 8 });
  mouth(st, at, 0.492, 0.6, '#a3937c');
  tin(st, cam, [-0.42, 0.3, 0], { color: '#c2542c', ink: '#c2542c', sign: 'noon', r: 0.62, h: 1.56, turn: -1.62 });
  // The pot: a round belly, a spout, a handle over the top.
  const T = [1.32, 0.34, 0];
  const tube = (pts, rad, color, id) => { const rings = pts.map((p, i) => { const d = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])), a = norm(K.cross(d, [0, 1, 0])), b = K.cross(d, a), q = typeof rad === 'function' ? rad(i / (pts.length - 1)) : rad; return range(20, (j) => add(p, add(mul(a, q * Math.cos((j / 20) * TAU)), mul(b, -q * Math.sin((j / 20) * TAU))))); }); st.rings(rings, { color, gloss: 0.045, rough: 0.3, mirror: false }, { id, both: false }); };
  const glaze = '#4a3046';
  tube(range(15, (i) => { const t = i / 14; return add(T, [-0.45 - 0.42 * t, 0, 0.3 + 0.42 * t ** 1.5]); }), (t) => mix(0.13, 0.055, t), glaze, 'vspout');
  thrown(st, T, [...curveOf([[0.32, 0], [0.42, 0.04], [0.57, 0.2], [0.62, 0.4], [0.55, 0.62], [0.36, 0.77]], 50), [0.33, 0.775], [0.325, 0.8], ...curveOf([[0.32, 0.805], [0.24, 0.85], [0.1, 0.885], [0.045, 0.91], [0.075, 0.97], [0.05, 1.01], [0.003, 1.018]], 40)], glaze, { gloss: 0.05, rough: 0.28 });
  tube(range(33, (i) => { const a = (i / 32) * Math.PI; return add(T, [0.5 * Math.cos(a), 0, 0.68 + 0.66 * Math.sin(a)]); }), 0.03, '#b98656', 'vh');
  // Two cups.
  for (const [x, y, c] of [[2.42, 0.12, '#efe4cf'], [2.98, 0.55, '#d9b27c']]) {
    thrown(st, [x, y, 0], [...curveOf([[0.16, 0], [0.2, 0.02], [0.25, 0.2], [0.265, 0.42]], 30), [0.258, 0.427], [0.25, 0.42]], c, { slices: 6 });
    mouth(st, [x, y, 0], 0.252, 0.418, K.tint(c, '#5a3a22', 0.45));
  }
  st.draw(pic);
  pic.lens = () => ({ bloom: [20, 0.16], grain: 0.035, vignette: [0.24, 760, 440, '#4a2f1c'] });
  return pic;
}

/* ---------- forms ---------- */

/** Pots and plain solids in one light: useful things, looked at as
    shapes. */
function stillLife() {
  const pic = K.picture('#d9c5aa');
  const cam = K.camera({ eye: [-1.0, -11, 2.7], at: [0.1, 0, 1.42], fov: 24 });
  const light = { lights: [K.softbox([-0.88, -0.32, 0.5], 0.13, 0.16, '#ffe9cb', 2, { n: 48, shine: 0.7 }), K.softbox([0.7, -0.7, 0.3], 0.5, 0.5, '#e6d4c6', 0.09)], sky: flat('#94897f', '#8a7460'), rays: 24, reach: 4 };
  const st = K.stage(cam, light);
  const clay = (at, prof, color) => thrown(st, at, prof, color, { gloss: 0.02, rough: 0.5 });
  st.block([-1.05, 0.5, 0], [1.05, 2.1, 0.7], { color: '#c9ad8a' }, { step: 0.04, soft: 3 });
  // The tall one, on the block.
  clay([0.05, 1.25, 0.7], curveOf([[0.3, 0], [0.52, 0.35], [0.62, 0.8], [0.46, 1.3], [0.2, 1.65], [0.17, 1.95], [0.27, 2.12]]), '#b5603c');
  mouth(st, [0.05, 1.25, 0.7], 0.25, 2.115, '#5e2c1a');
  arch(st, [1.95, 0.85, 0], { r: 0.42, w: 0.4, leg: 0.82, d: 0.7, color: '#e6d9c3', rz: -0.18 });
  // A wide bowl, a jar, a ball, a cone.
  clay([-1.95, 0.35, 0], curveOf([[0.42, 0], [0.55, 0.06], [0.92, 0.36], [1.06, 0.7], [1.07, 0.76]]), '#6d4a5c');
  st.also((p) => { const o = K.lathe([[1.05, 0.755]], [-1.95, 0.35, 0], 90)[0].map(cam), a = cam([-3, 0.35, 0.75]), b = cam([-0.9, 0.35, 0.75]); p.put(`<path d="${path(o)}" fill="${p.grad(a[0], 0, b[0], 0, [[0, '#33202b'], [0.55, '#5a3b4b'], [1, '#916a7c']])}"/>`); });
  clay([0.7, -0.75, 0], curveOf([[0.34, 0], [0.42, 0.08], [0.46, 0.4], [0.42, 0.72], [0.28, 0.86], [0.27, 0.95], [0.31, 1.0]]), '#e9dcc5');
  mouth(st, [0.7, -0.75, 0], 0.285, 0.995, '#8f7a60');
  ball(st, [-0.62, -0.7, 0.38], 0.38, '#d79a52', { gloss: 0.02, rough: 0.5 });
  clay([2.75, -0.55, 0], [...dense([[0.52, 0], [0.535, 0.02], [0.52, 0.05], [0.03, 1.12], [0.012, 1.14], [0.002, 1.142]], 0.07)], '#8c8f7c');
  papered(pic, cam, light, st, '#d8c1a2', { lift: '#e0cdb2', from: 12.5, to: 19 });
  pic.lens = () => ({ grain: 0.045, vignette: [0.26, 760, 430, '#432a1c'] });
  return pic;
}

export const pictures = {
  ring,
  'ring-rest': ringRest,
  pebble: pebbleCover,
  'pebble-close': pebbleClose,
  'pebble-play': pebblePlay,
  shapes,
  'form-phone': formPhone,
  'form-detail': formDetail,
  'form-desk': formDesk,
  'tea-tins': teaTins,
  'tea-shelf': teaShelf,
  'still-life': stillLife,
};
