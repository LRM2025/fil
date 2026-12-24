/* Paper: a notebook with a map in it, a pencil sketch, a table in the
   middle of a workshop. The lines are drawn by a slightly unsteady hand;
   where words would be there are only strokes. */

import * as K from './kit.mjs';
import { TAU, flat, then, moved, blockOf, curveOf, thrown, mouth, sheet, mark, disc, oblong } from './solids.mjs';

const { add, mul, dot, norm, mix, smooth, lin, path, f1, range } = K;
const INK = '#14273f';
const BLUE = '#315e91';

/** A pen: lines between points, cut fine and pushed about a little by
    `shake`, put on the page by `at(x, y)`. */
function hand(at, seed = 1, shake = 0.012) {
  const n1 = K.noise(seed, 3),
    n2 = K.noise(seed + 50, 3);
  let run = seed * 13;
  const line = (pts, { close = false, step = 0.07 } = {}) => {
    const src = close ? [...pts, pts[0]] : pts,
      out = [];
    src.forEach((p, i) => {
      const q = src[i + 1];
      if (!q) return out.push(p);
      const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
      for (let k = 0; k < n; k++) out.push([mix(p[0], q[0], k / n), mix(p[1], q[1], k / n)]);
    });
    run += 7;
    return path(out.map(([x, y], i) => at(x + shake * n1(run + i * 0.16), y + shake * n2(run + i * 0.16))), false);
  };
  /** A bend from a to b, `lift` to one side. */
  const bend = (a, b, lift = 0.3, n = 26) => { const m = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * lift, (a[1] + b[1]) / 2 + (b[0] - a[0]) * lift]; return range(n + 1, (i) => { const t = i / n; return [0, 1].map((q) => (1 - t) ** 2 * a[q] + 2 * t * (1 - t) * m[q] + t * t * b[q]); }); };
  /** The two short strokes at the end of an arrow. */
  const head = (pts, s = 0.12) => { const [p, q] = [pts[Math.max(0, pts.length - 4)], pts[pts.length - 1]], a = Math.atan2(q[1] - p[1], q[0] - p[0]); return line([[q[0] - s * Math.cos(a - 0.5), q[1] - s * Math.sin(a - 0.5)], q, [q[0] - s * Math.cos(a + 0.5), q[1] - s * Math.sin(a + 0.5)]], { step: 0.05 }); };
  /** Writing, seen from too far to read: `rows` lines of small waves. */
  const scrawl = (x, y, w, rows = 2, gap = 0.12, r = K.random(seed + run)) => range(rows, (i) => { const end = w * (i === rows - 1 ? r(0.45, 0.8) : r(0.86, 1)), out = []; let t = 0; while (t < end) { const word = Math.min(end - t, r(0.12, 0.3)); const p = []; for (let u = 0; u <= word; u += 0.022) p.push([x + t + u, y - i * gap + 0.02 * Math.sin((t + u) * 95) * r(0.4, 1.2)]); if (p.length > 1) out.push(path(p.map((q) => at(...q)), false)); t += word + 0.06; } return out.join(''); }).join('');
  return { line, bend, head, scrawl };
}
const stroke = (d, color, w, o = 1, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" opacity="${o}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;

/** A pencil or a pen lying down: its foot at `at`, pointing along `rz`. */
function pencil(st, at, rz, { long = 3, r = 0.075, color = '#315e91', tip = '#1b1b1d', wood = '#dcc7a4', sides = 6 } = {}) {
  const m = then(K.mover({ ry: Math.PI / 2 }), K.mover({ rz, at })),
    id = `pen${at}`,
    g = r / 0.09;
  st.solid(blockOf(m, [0, 0, long * 0.45], [r * 0.8, r * 0.8, long * 0.45], id, color), blockOf(m, [0, 0, long * 0.94], [r * 0.35, r * 0.35, long * 0.05], id, color));
  const ring = (q, z) => range(sides, (i) => m([q * Math.cos((i / sides) * TAU + 0.5), q * Math.sin((i / sides) * TAU + 0.5), z]));
  const part = (list, c, gloss = 0.05) => st.rings(list.map(([q, z]) => ring(q, z)), { color: c, gloss, rough: 0.28, mirror: false }, { id });
  const cone = long - 0.42 * g;
  part([[0.001, 0], [r * 0.9, 0.001], [r, 0.02], ...range(12, (i) => [r, 0.02 + ((cone - 0.02) * (i + 1)) / 12])], color);
  part([[r, cone], [r * 0.66, cone + 0.13 * g], [r * 0.3, cone + 0.3 * g]], wood, 0.01);
  part([[r * 0.3, cone + 0.3 * g], [0.003, long]], tip);
}

/* ---------- the notebook ---------- */

/** An open notebook, a map of paths across both pages, one of them gone
    over in blue. White all round, as the slide is. */
function notebook() {
  const pic = K.picture('#ffffff');
  const cam = K.camera({ eye: [-1.5, -9.6, 10.6], at: [0.06, -0.12, 0], fov: 22.6 });
  const PW = 3.55,
    PH = 4.7;
  // A page rises out of the fold and lies down towards its edge.
  const rise = (x) => { const t = Math.abs(x) / PW; return 0.1 + 0.26 * (1 - Math.exp(-t * 9)) * (1 - t ** 1.6 * 0.72); };
  const at = (x, y) => cam([x, y, rise(x) + 0.004]);
  const light = { lights: [K.softbox([-0.62, 0.5, 0.85], 0.26, 0.26, '#fffaf0', 1.3, { n: 36 }), K.softbox([0.8, -0.2, 0.6], 0.5, 0.5, '#e8f0fb', 0.14)], sky: flat('#aeb4bd', '#9a9da3'), rays: 26, reach: 4 };
  const st = K.stage(cam, light);
  st.solid({ box: [[-PW - 0.1, -PH / 2 - 0.1, 0], [PW + 0.1, PH / 2 + 0.1, 0.08]], color: INK, id: 'book' }, { box: [[-PW, -PH / 2, 0.08], [-0.12, PH / 2, 0.2]], id: 'book' }, { box: [[0.12, -PH / 2, 0.08], [PW, PH / 2, 0.2]], id: 'book' });
  // The cover, a dark edge all round.
  st.rings(K.slab(2 * PW + 0.24, PH + 0.24, 0.14, [[0.01, 0], [0, 0.02], [0, 0.06], [0.015, 0.075], [0.2, 0.078]], 8, 20), { color: '#1d3a5e', gloss: 0.04, rough: 0.35, mirror: false }, { id: 'book', cap: true });
  st.also((p, lit) => {
    // The block of pages under the open ones, seen at the front and side.
    for (let i = 0; i < 7; i++) {
      const k = i / 7,
        edge = range(81, (j) => { const x = mix(-PW, PW, j / 80); return cam([x * (1 + (1 - k) * 0.004), -PH / 2 - (1 - k) * 0.02, mix(0.08, rise(x), k)]); });
      p.put(stroke(path(edge, false), i % 2 ? '#c9ccd0' : '#e4e5e6', 3.4));
    }
    const faces = [];
    const N = 150,
      M = 96;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < M; j++) {
        const [x0, x1, y0, y1] = [mix(-PW, PW, i / N), mix(-PW, PW, (i + 1) / N), mix(-PH / 2, PH / 2, j / M), mix(-PH / 2, PH / 2, (j + 1) / M)];
        const q = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [x, y, rise(x)]);
        const n = norm([-(rise(x1) - rise(x0)) / (x1 - x0), 0, 1]);
        faces.push({ p: q, n, c: mul(q.reduce(add), 0.25) });
      }
    const outline = [...range(41, (j) => cam([mix(-PW, PW, j / 40), -PH / 2, rise(mix(-PW, PW, j / 40))])), ...range(41, (j) => cam([mix(PW, -PW, j / 40), PH / 2, rise(mix(PW, -PW, j / 40))]))];
    const g = K.paint(cam, faces, (q) => lit.shade(q.c, q.n, cam.toEye(q.c), { color: '#f6f5f0' }, 'book'), { sort: false });
    p.put(g, `<g ${p.clip(path(outline))}><g ${p.blur(2.5)}>${g}</g>`);
    // The fold.
    const [f0, f1_] = [cam([0, -PH / 2, 0.1]), cam([0, PH / 2, 0.1])];
    p.put(stroke(path([f0, f1_], false), '#3c4656', 9, 0.3, p.blur(5)), stroke(path([f0, f1_], false), '#2c3440', 1.6, 0.6));
    // A dot grid.
    let dots = '';
    for (let x = -PW + 0.2; x < PW - 0.1; x += 0.2) for (let y = -PH / 2 + 0.2; y < PH / 2 - 0.1; y += 0.2) { if (Math.abs(x) < 0.12) continue; const [a, b] = at(x, y); dots += `M${f1(a - 0.8)} ${f1(b)}h1.6`; }
    p.put(stroke(dots, '#8fa3b8', 1.5, 0.55));
    drawMap(p, at);
    p.put('</g>');
  });
  // The pen that drew it, across the corner of the right page.
  pencil(st, [3.95, -2.42, 0.34], 2.98, { long: 3.1, r: 0.085, color: '#1d3a5e', tip: '#0f1520', wood: '#c9d2dc', sides: 28 });
  st.solid();
  K.sweep(pic, cam, light, st.solids, '#ffffff', { cell: 6, soft: 5, rays: 30, deep: 0.8, from: 1e3, to: 1e4, tone: K.plain });
  st.draw(pic);
  return pic;
}
/** The map: stops, the ways between them, the one that works. */
function drawMap(p, at) {
  const h = hand(at, 7, 0.022);
  const w = { ink: 2.1, thin: 1.5, blue: 5 };
  const stops = { a: [-2.95, 1.35], b: [-1.95, 0.55], c: [-0.85, 1.3], d: [-1.7, -0.75], e: [-2.95, -0.9], f: [0.85, 0.55], g: [1.75, 1.45], h: [2.95, 1.0], i: [1.85, -0.45], j: [0.8, -0.95], k: [2.95, -1.25] };
  const shapes = { a: 'dot', b: 'card', c: 'card', d: 'fork', e: 'round', f: 'card', g: 'round', h: 'round', i: 'fork', j: 'card', k: 'goal' };
  const way = (a, b, lift, { blue = false, dash = false, gap = 0.34 } = {}) => {
    const all = h.bend(stops[a], stops[b], lift, 60),
      far = (q, s) => Math.hypot(q[0] - stops[s][0], q[1] - stops[s][1]) > gap,
      pts = all.filter((q) => far(q, a) && far(q, b));
    if (blue) p.put(stroke(h.line(pts), '#9fc0dd', 15, 0.5), stroke(h.line(pts), BLUE, w.blue), stroke(h.head(pts, 0.17), BLUE, w.blue));
    else p.put(stroke(h.line(pts), INK, w.ink, 0.72, dash ? 'stroke-dasharray="7 8"' : ''), stroke(h.head(pts), INK, w.ink, 0.72));
  };
  // Below this line is what nobody outside sees.
  p.put(stroke(h.line([[-3.3, -0.12], [-0.25, -0.12]]), BLUE, 1.6, 0.7, 'stroke-dasharray="12 7 2 7"'), stroke(h.line([[0.25, -0.12], [3.3, -0.12]]), BLUE, 1.6, 0.7, 'stroke-dasharray="12 7 2 7"'));
  way('a', 'b', 0.12, { blue: true });
  way('b', 'c', -0.3);
  way('c', 'f', -0.12);
  way('b', 'd', 0.12, { blue: true });
  way('d', 'e', 0.2, { dash: true });
  way('e', 'b', 0.28, { dash: true });
  way('d', 'j', -0.16, { blue: true });
  way('j', 'i', 0.15, { blue: true });
  way('f', 'g', 0.2);
  way('g', 'h', 0.25, { dash: true });
  way('f', 'i', 0.18);
  way('i', 'h', -0.22);
  way('i', 'k', -0.15, { blue: true });
  for (const [k, [x, y]] of Object.entries(stops)) {
    const on = 'abdjik'.includes(k),
      c = on ? BLUE : INK,
      s = on ? 2.9 : 2;
    const box = (pts, fill) => p.put(`<path d="${path(pts.map((q) => at(...q)))}" fill="${fill}"/>`, stroke(h.line(pts, { close: true }), c, s));
    if (shapes[k] === 'dot') box(disc(x, y, 0.16, 24), BLUE);
    if (shapes[k] === 'round') box(disc(x, y, 0.23, 26), '#fbfaf6');
    if (shapes[k] === 'card') { box(oblong(x, y, 0.62, 0.42, 0.05), on ? '#dfeaf4' : '#fbfaf6'); p.put(stroke(h.scrawl(x - 0.2, y + 0.05, 0.42, 2, 0.12), c, 1.5, 0.85)); }
    if (shapes[k] === 'fork') { box([[x, y + 0.3], [x + 0.34, y], [x, y - 0.3], [x - 0.34, y]], on ? '#dfeaf4' : '#fbfaf6'); p.put(`<path d="${path(disc(x, y, 0.05, 14).map((q) => at(...q)))}" fill="${c}"/>`); }
    if (shapes[k] === 'goal') { box(disc(x, y, 0.27, 28), '#fbfaf6'); box(disc(x, y, 0.14, 22), BLUE); }
  }
  // Notes in the margins, and the one stop gone round twice.
  const note = (x, y, wd, rows) => p.put(stroke(h.scrawl(x, y, wd, rows, 0.15), INK, 1.5, 0.55));
  note(-3.25, 2.05, 1.5, 2);
  note(-1.45, -1.55, 1.1, 3);
  note(0.35, 2.0, 0.95, 2);
  note(-3.25, -1.6, 1.1, 2);
  for (const k of [0, 1]) p.put(stroke(h.line(range(50, (i) => { const a = (i / 47) * TAU + k; return [1.85 + (0.52 + k * 0.035) * Math.cos(a), -0.45 + (0.46 + k * 0.02) * Math.sin(a)]; })), '#c0504a', 2.2, 0.85));
}

/* ---------- the pencil sketch ---------- */

/** A sheet with a screen worked out in pencil: tasks in three columns, one
    drawn large with its next decision beside it. */
function pencilSketch() {
  const pic = K.picture('#ffffff');
  const cam = K.camera({ eye: [0.3, -4.6, 13.6], at: [0.02, 0.02, 0], fov: 26 });
  const light = { lights: [K.softbox([-0.6, 0.55, 0.8], 0.16, 0.16, '#fffaf2', 1.35, { n: 36 }), K.softbox([0.8, -0.2, 0.6], 0.5, 0.5, '#e8f0fb', 0.14)], sky: flat('#b2b6bd', '#9fa1a6'), rays: 26, reach: 3 };
  const st = K.stage(cam, light);
  const turn = K.mover({ rz: 0.035, at: [-0.12, 0, 0.012] });
  const at = (x, y) => cam(turn([x, y, 0]));
  const PW = 9,
    PH = 5.7;
  const page = [[-PW / 2, -PH / 2], [PW / 2, -PH / 2], [PW / 2, PH / 2], [-PW / 2, PH / 2]];
  st.also((p, lit) => {
    p.put(`<path d="${path(page.map(([x, y]) => at(x + 0.05, y - 0.07)))}" fill="#26364a" opacity=".32" ${p.blur(7)}/>`, `<path d="${path(page.map(([x, y]) => at(x + 0.015, y - 0.02)))}" fill="#26364a" opacity=".3" ${p.blur(1.5)}/>`);
    sheet(p, cam, page, turn, 0, (q, n) => lit.shade(q, n, cam.toEye(q), { color: '#f7f5ee' }), { n: 170, soft: 3 });
    drawBoard(p, at);
  });
  pencil(st, [2.55, -3.05, 0.1], 1.02, { long: 3.5, r: 0.105, color: '#315e91' });
  // A worn eraser.
  st.solid({ box: [[-4.15, -2.62, 0], [-3.35, -2.22, 0.24]], id: 'rub' });
  st.rings(K.place(K.slab(0.8, 0.42, 0.1, [[0.02, 0], [0, 0.03], ...K.round(0.07, 0.25, 6), [0.14, 0.255]], 6, 8), { at: [-3.75, -2.42, 0.01], rz: 0.03 }), { color: '#c9d6e2', gloss: 0.02, rough: 0.5 }, { id: 'rub', cap: true, smooth: 1.5 });
  K.sweep(pic, cam, light, st.solids, '#ffffff', { cell: 6, soft: 4, rays: 28, deep: 0.8, from: 1e3, to: 1e4, tone: K.plain });
  st.draw(pic);
  return pic;
}
function drawBoard(p, at) {
  const h = hand(at, 19, 0.014),
    r = K.random(8);
  const G = '#3d434c';
  /* Graphite: a line gone over two or three times, never quite in the same
     place, on paper with a tooth to it. */
  const tooth = p.filter('<feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="5" result="n"/><feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 2.6 0 0 0 -.62" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/>');
  const out = [];
  const lead = (pts, w = 2, o = 0.75, { close = false, over = 2 } = {}) => { for (let i = 0; i < over; i++) out.push(stroke(h.line(pts.map(([x, y]) => [x + r(-0.012, 0.012), y + r(-0.012, 0.012)]), { close }), G, w * r(0.75, 1.1), o * r(0.75, 1))); };
  // Corners that cross a little, as ruled boxes do.
  const box = (x, y, w, ht, wd = 2, o = 0.75, over = 2) => { const e = 0.045; lead([[x - e, y], [x + w + e, y]], wd, o, { over }); lead([[x + w, y + e], [x + w, y - ht - e]], wd, o, { over }); lead([[x + w + e, y - ht], [x - e, y - ht]], wd, o, { over }); lead([[x, y - ht - e], [x, y + e]], wd, o, { over }); };
  const hatch = (x, y, w, ht, gap = 0.07, wd = 1.5, o = 0.42) => { let d = ''; for (let t = gap; t < w + ht; t += gap * r(0.8, 1.2)) { const a = [x + Math.min(t, w), y - Math.max(0, t - w)], b = [x + Math.max(0, t - ht), y - Math.min(t, ht)]; d += h.line([a, b], { step: 0.12 }); } out.push(stroke(d, G, wd, o)); };
  const words = (x, y, w, rows = 2, gap = 0.13, o = 0.7) => out.push(stroke(h.scrawl(x, y, w, rows, gap), G, 1.7, o));
  // Small rings go round in one move.
  const still = hand(at, 40, 0.004);
  const spot = (x, y, q, wd, o) => { const a = r(0, 6); out.push(stroke(still.line(disc(x, y, q, 26, a, a + TAU * 1.12)), G, wd, o)); };
  // The window and its bar.
  box(-4.0, 2.4, 7.5, 4.45, 2.6, 0.85, 3);
  lead([[-4.0, 1.98], [3.5, 1.98]], 2, 0.7);
  for (const x of [-3.8, -3.6, -3.4]) spot(x, 2.19, 0.055, 1.6, 0.7);
  words(-0.9, 2.2, 1.1, 1);
  // Three columns of small cards.
  for (const [i, n] of [[0, 4], [1, 3], [2, 2]]) {
    const x = -3.75 + i * 1.32;
    words(x + 0.04, 1.72, 0.7, 1);
    lead([[x, 1.55], [x + 1.08, 1.55]], 1.5, 0.5);
    for (let k = 0; k < n; k++) {
      const y = 1.36 - k * 0.76;
      box(x, y, 1.08, 0.6, 1.7, 0.65);
      words(x + 0.1, y - 0.18, 0.72, 2, 0.14, 0.55);
      if ((i + k) % 3 === 0) hatch(x + 0.78, y - 0.36, 0.2, 0.16, 0.045);
      else spot(x + 0.9, y - 0.44, 0.07, 1.4, 0.6);
    }
  }
  // The card that matters, drawn large, shaded behind.
  hatch(0.62, 0.98, 2.62, 1.86, 0.075, 1.6, 0.36);
  p.put(`<path d="${path([[0.5, 1.12], [3.08, 1.12], [3.08, -0.68], [0.5, -0.68]].map((q) => at(...q)))}" fill="#f7f5ee"/>`);
  const back = out.splice(0);
  p.put(`<g ${tooth}>${back.join('')}</g>`, `<path d="${path([[0.5, 1.12], [3.08, 1.12], [3.08, -0.68], [0.5, -0.68]].map((q) => at(...q)))}" fill="#f6f4ed"/>`);
  box(0.5, 1.12, 2.58, 1.8, 2.8, 0.95, 3);
  words(0.72, 0.84, 1.5, 1, 0.15, 0.9);
  lead([[0.72, 0.62], [1.95, 0.62]], 1.6, 0.6);
  words(0.72, 0.38, 1.1, 3, 0.17, 0.7);
  box(0.72, -0.25, 0.62, 0.26, 1.8, 0.75);
  hatch(0.74, -0.27, 0.58, 0.22, 0.05, 1.5, 0.5);
  // The decision, in blue pencil: a fork, and whose it is.
  const blue = [];
  const B = '#2f6299';
  const b = (d, w = 3, o = 0.85) => blue.push(stroke(d, B, w, o), stroke(d, B, w * 0.6, o * 0.6, 'transform="translate(1 .8)"'));
  const fork = [[2.42, 0.36], [2.78, 0], [2.42, -0.36], [2.06, 0]];
  let shade = '';
  for (let t = -0.3; t <= 0.3; t += 0.06) shade += h.line([[2.42 + t - (0.34 - Math.abs(t)) * 0.5, (0.34 - Math.abs(t)) * 0.95], [2.42 + t + (0.34 - Math.abs(t)) * 0.5, -(0.34 - Math.abs(t)) * 0.95]].map((q) => q), { step: 0.1 });
  blue.push(stroke(shade, B, 1.6, 0.45));
  b(h.line(fork, { close: true }));
  b(h.line(range(60, (i) => { const a = (i / 54) * TAU + 1.2; return [2.42 + (0.62 + i * 0.0006) * Math.cos(a), 0.0 + 0.55 * Math.sin(a)]; })), 2.6, 0.8);
  const arrow = h.bend([-0.12, -1.42], [1.98, -0.42], -0.32, 40);
  b(h.line(arrow), 3.2, 0.9);
  b(h.head(arrow, 0.2), 3.2, 0.9);
  b(h.scrawl(0.62, -1.28, 1.7, 2, 0.2), 2, 0.75);
  p.put(`<g ${tooth}>${out.join('')}${blue.join('')}</g>`);
}

/* ---------- the workshop table ---------- */

/** A workshop from above: a long sheet with the route on it, notes stuck
    along the way, cups, pens and tape round the edge. */
function workshop() {
  const pic = K.picture('#caa77c');
  const cam = K.camera({ eye: [0.2, -6.4, 17], at: [0.05, 0.05, 0], fov: 27 });
  const light = { lights: [K.softbox([-0.66, 0.5, 0.72], 0.1, 0.1, '#fff3df', 1.5, { n: 36, shine: 0.7 }), K.softbox([0.8, 0.2, 0.7], 0.5, 0.5, '#e6eefb', 0.16)], sky: flat('#a6a4a2', '#93897c'), rays: 22, reach: 3 };
  const st = K.stage(cam, light);
  const turn = K.mover({ rz: -0.045, at: [-0.15, 0.1, 0.012] });
  const at = (x, y) => cam(turn([x, y, 0]));
  const PW = 9.4,
    PH = 5;
  const page = [[-PW / 2, -PH / 2], [PW / 2, -PH / 2], [PW / 2, PH / 2], [-PW / 2, PH / 2]];
  // Table boards: grain running left to right.
  const grain = (p) => { for (let i = -7; i <= 7; i++) { const y = i * 1.32; p.put(stroke(path([cam([-14, y, 0]), cam([14, y, 0])], false), '#6d4a28', 2, 0.5)); } const r = K.random(31); let d = ''; for (let i = 0; i < 230; i++) { const y = r(-7, 7.5), x = r(-12, 9), l = r(1, 6), n = K.noise(i, 2); d += path(range(9, (k) => cam([x + (l * k) / 8, y + 0.05 * n(k * 0.4), 0])), false); } p.put(stroke(d, '#7d5730', 1.2, 0.2)); };
  st.also(grain);
  st.also((p, lit) => {
    p.put(`<path d="${path(page.map(([x, y]) => at(x + 0.07, y - 0.08)))}" fill="#3a2614" opacity=".45" ${p.blur(7)}/>`);
    sheet(p, cam, page, turn, 0, (q, n) => lit.shade(q, n, cam.toEye(q), { color: '#f5f4ef' }), { n: 150, soft: 3 });
    const h = hand(at, 23, 0.03);
    // The route, in marker, above and below a dashed line.
    const route = [[-4.2, 1.2], [-3.0, 1.2], [-1.6, 1.15], [-0.6, 0.2], [0.1, -0.95], [1.5, -1.0], [2.6, -0.4], [3.15, 0.75], [4.2, 1.1]];
    const pts = route.flatMap((q, i) => { const n = route[i + 1]; if (!n) return [q]; const [a, z] = [route[Math.max(0, i - 1)], route[Math.min(route.length - 1, i + 2)]]; return range(14, (k) => { const u = k / 14; return [0, 1].map((e) => 0.5 * (2 * q[e] + (n[e] - a[e]) * u + (2 * a[e] - 5 * q[e] + 4 * n[e] - z[e]) * u * u + (3 * q[e] - a[e] - 3 * n[e] + z[e]) * u ** 3)); }); });
    p.put(stroke(h.line([[-4.45, 0.12], [4.45, 0.12]]), INK, 2, 0.55, 'stroke-dasharray="12 9"'));
    p.put(stroke(h.line(pts), BLUE, 6.5, 0.95), stroke(h.head(pts, 0.28), BLUE, 6.5, 0.95));
    const alt = h.bend([-1.6, 1.0], [2.9, 0.75], 0.2, 40);
    p.put(stroke(h.line(alt), INK, 2.6, 0.7, 'stroke-dasharray="9 9"'), stroke(h.head(alt, 0.2), INK, 2.6, 0.7));
    for (const [x, y] of [[-4.2, 1.2], [1.5, -1.0]]) p.put(`<path d="${path(disc(x, y, 0.15, 22).map((q) => at(...q)))}" fill="${INK}"/>`);
    p.put(stroke(h.line(range(56, (i) => { const a = (i / 50) * TAU; return [-0.42 + 0.78 * Math.cos(a), 0.05 + 0.62 * Math.sin(a)]; })), '#c0504a', 4, 0.9));
    p.put(stroke(h.scrawl(-4.35, 2.12, 2.3, 1, 0.2), INK, 3, 0.8), stroke(h.scrawl(-4.35, -1.75, 1.6, 3, 0.2), INK, 2, 0.6), stroke(h.scrawl(2.75, -1.65, 1.5, 3, 0.2), INK, 2, 0.6));
  });
  // Notes: squares of paper, their lower edge a little off the table.
  const note = (x, y, color, rz = 0, kind = 'words', s = 0.86) => {
    const m = then(K.mover({ rz, at: [x, y, 0.03] }), turn),
      sq = [[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]];
    const on = (a, b) => { const q = m([a, b, 0]); return cam([q[0], q[1], q[2] + 0.09 * smooth(s * 0.1, -s / 2, b) ** 2]); };
    const deep = lin(color)[1] < 0.2;
    st.also((p, lit) => {
      p.put(`<path d="${path([[-s / 2 + 0.03, -s / 2 - 0.1], [s / 2 + 0.09, -s / 2 - 0.1], [s / 2 + 0.05, s / 2], [-s / 2, s / 2]].map((q) => cam(m([q[0], q[1], -0.02]))))}" fill="#22262e" opacity=".4" ${p.blur(4)}/>`);
      const l = lit.shade(m([0, 0, 0.02]), [0, 0, 1], [0, 0, 1], { color }),
        [a, b] = [on(0, s / 2), on(0, -s / 2)],
        c = K.hex(l);
      p.put(`<path d="${path([...range(5, (i) => on(mix(-s / 2, s / 2, i / 4), s / 2)), ...range(6, (i) => on(s / 2, mix(s / 2, -s / 2, i / 5))), ...range(6, (i) => on(-s / 2, mix(-s / 2, s / 2, i / 5)))])}" fill="${p.grad(a[0], a[1], b[0], b[1], [[0, K.tint(c, '#1a2230', 0.05)], [0.55, c], [1, K.tint(c, '#ffffff', deep ? 0.08 : 0.35)]])}"/>`);
      const h = hand(on, Math.round(Math.abs(x * 31 + y * 17)) + 3, 0.012),
        dark = deep ? '#f0f4f9' : INK;
      if (kind === 'words') p.put(stroke(h.scrawl(-s * 0.36, s * 0.2, s * 0.68, 3, 0.17), dark, 2.1, 0.8));
      if (kind === 'arrow') { const q = [[-0.24, 0], [0.24, 0]]; p.put(stroke(h.line(q) + h.head([[-0.1, 0], [0, 0], [0.1, 0], [0.24, 0]], 0.16), dark, 3.4, 0.85)); }
      if (kind === 'ring') p.put(stroke(h.line(disc(0, 0, 0.2, 26)), dark, 3.2, 0.85));
      if (kind === 'fork') p.put(stroke(h.line([[0, 0.25], [0.25, 0], [0, -0.25], [-0.25, 0]], { close: true }), dark, 3.2, 0.85));
      if (kind === 'tick') p.put(stroke(h.line([[-0.2, 0.0], [-0.05, -0.17], [0.23, 0.2]]), dark, 3.6, 0.85));
    });
  };
  const [Y, P, S, N] = ['#f0d774', '#bcd4ea', '#f3efe4', '#31557f'];
  note(-3.0, 1.28, Y, 0.06);
  note(-1.6, 1.22, P, -0.05, 'arrow');
  note(-0.42, 0.06, Y, 0.09, 'fork', 0.8);
  note(0.22, -1.02, P, -0.07);
  note(2.72, -0.42, S, 0.08, 'ring');
  note(3.2, 1.02, N, -0.06, 'tick');
  note(-3.15, -0.72, S, -0.09);
  note(-2.12, -0.8, P, 0.04);
  note(1.35, 1.72, S, 0.03);
  // A block of spare notes, a notebook, tape, cups, pens.
  const pad = (x, y, c, rz, h = 0.3) => { const m = K.mover({ rz, at: [x, y, 0] }); st.solid(blockOf(m, [0, 0, h / 2], [0.48, 0.48, h / 2 - 0.005], `pad${x}`, c)); st.rings(moved(K.slab(0.98, 0.98, 0.015, [[0, 0], [0, h * 0.5], [0, h - 0.01], [0.01, h], [0.2, h]], 2, 10), m), { color: c }, { id: `pad${x}`, cap: true }); };
  pad(5.55, -2.62, Y, 0.3);
  pad(6.72, -2.1, P, -0.2, 0.2);
  const book = K.mover({ rz: 0.2, at: [-6.25, 2.5, 0] });
  st.solid(blockOf(book, [0, 0, 0.13], [1.12, 1.55, 0.125], 'book', N));
  st.rings(moved(K.slab(2.3, 3.16, 0.1, [[0.02, 0], [0, 0.02], [0, 0.2], [0.02, 0.25], [0.3, 0.255]], 8, 16), book), { color: '#23446b', gloss: 0.03, rough: 0.4, mirror: false }, { id: 'book', cap: true });
  st.also((p) => { const e = [[0.86, -1.57], [0.93, -1.57], [0.93, 1.57], [0.86, 1.57]]; p.put(`<path d="${mark(cam, book, e, 0.258)}" fill="#e9c767"/>`); });
  const cup = (x, y, c, drink = '#3a2417') => { const o = [x, y, 0]; thrown(st, o, [...curveOf([[0.34, 0], [0.42, 0.04], [0.56, 0.35], [0.6, 0.8]], 30), [0.585, 0.82], [0.56, 0.8]], c, { gloss: 0.05, rough: 0.28, slices: 8 }); mouth(st, o, 0.565, 0.8, K.tint(c, '#2a1c12', 0.35)); const [bx, by] = cam([x, y, 0.62]); mouth(st, o, 0.54, 0.64, (p) => p.grad(bx - 40, by - 20, bx + 40, by + 20, [[0, drink], [1, K.tint(drink, '#c08a55', 0.4)]])); };
  cup(6.0, 2.45, '#eceae4');
  cup(-6.35, -2.5, '#44688f');
  cup(0.75, 3.75, '#eceae4', '#8a4a20');
  const tape = [4.35, 3.55, 0];
  st.solid({ can: [tape, 0.62, 0.34], color: '#d9c391', id: 'tape' });
  st.rings(K.lathe([[0.4, 0], [0.62, 0], [0.63, 0.02], [0.63, 0.32], [0.61, 0.34], [0.52, 0.342], [0.44, 0.34], [0.4, 0.34]], tape, 90), { color: '#dcc793', gloss: 0.05, rough: 0.25, mirror: false }, { id: 'tape' });
  mouth(st, tape, 0.4, 0.34, (p) => { const [x, y] = cam(add(tape, [0, 0, 0.2])); return p.grad(x - 26, y - 20, x + 24, y + 18, [[0, '#6b4a28'], [1, '#b08a5c']]); });
  pencil(st, [-4.6, -3.25, 0.13], 0.12, { long: 2.5, r: 0.13, color: '#1d3a5e', tip: '#0f1b2c', wood: '#e6e8ea', sides: 28 });
  pencil(st, [-1.3, -3.72, 0.13], -0.16, { long: 2.5, r: 0.13, color: '#e9e6de', tip: '#c0504a', wood: '#c0504a', sides: 28 });
  pencil(st, [2.3, -3.5, 0.08], 0.32, { long: 2.4, r: 0.075, color: '#d9a93f' });
  pencil(st, [-2.9, 3.35, 0.08], -0.1, { long: 2.6, r: 0.075, color: '#315e91' });
  const lit = K.scene({ ...light, solids: st.solids, rays: 22, reach: 3 });
  const plank = (p) => K.tint('#c39a68', '#d3ad7c', ((Math.floor(p[1] / 1.32 + 20) * 7919) % 7) / 7);
  K.ground(pic, cam, lit, { color: plank, wax: 0.012, rough: 0.4, cell: 6, soft: 3 });
  st.draw(pic);
  pic.lens = () => ({ grain: 0.035, vignette: [0.26, 800, 450, '#2c1c10'] });
  return pic;
}

export const pictures = { notebook, 'pencil-sketch': pencilSketch, workshop };
