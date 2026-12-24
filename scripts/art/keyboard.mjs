/* The Halden 75, a made-up keyboard: 84 keys on a 75% layout, three of
   them copper, in a case cut from one block. One model, drawn nine ways by
   camera, light and colour. A key is one unit wide; the board lies flat
   with its middle at 0, 0. */

import * as K from './kit.mjs';

const { W, H, add, mul, sub, dot, norm, mix, clamp, smooth, lin, blend, path, f1, range } = K;

const UP = [0, 0, 1];

/* ---------- the layout ---------- */

const ones = (n) => Array(n).fill(1);
// From the front row to the back: widths, and how high the caps stand.
const ROWS = [
  { w: [1.25, 1.25, 1.25, 6.25, ...ones(6)], h: 0.5 },
  { w: [2.25, ...ones(10), 1.75, 1, 1], h: 0.48 },
  { w: [1.75, ...ones(11), 2.25, 1], h: 0.48 },
  { w: [1.5, ...ones(12), 1.5, 1], h: 0.51 },
  { w: [...ones(13), 2, 1], h: 0.57 },
  { w: ones(16), h: 0.6, gap: 0.25 },
];
const DEPTH = 6.25;
const COPPER = { '5:0': 1, '2:12': 1, '1:12': 1 }; // Esc, Enter, the up arrow
export const KEYS = ROWS.flatMap((r, row) => {
  let x = -8;
  return r.w.map((w, i) => {
    const k = { id: `${row}:${i}`, row, x: x + w / 2, y: row + 0.5 - DEPTH / 2 + (r.gap || 0), w, h: r.h, copper: !!COPPER[`${row}:${i}`], space: w > 6 };
    x += w;
    return k;
  });
});
const RIM = 0.34; // case metal round the keys
const TOP = 0.2; // its top, the plate being at 0
const FOOT = -1.05;

/* ---------- the solids ---------- */

/** One keycap: `rings` up its walls and over the lip, and `dish(x, y)`,
    the height of its top. `d` is how finely it's cut. */
function cap(k, { d = 1, down = 0 } = {}) {
  const seg = d > 1 ? 7 : 3,
    side = Math.round([0, 4, 10, 18][d] * Math.min(k.w, 2.4) ** 0.7),
    w = k.w - 0.07,
    tw = k.w - 0.3,
    td = 0.73,
    hw = tw / 2;
  const dish = (x, y) => (k.space ? 0.035 * (1 - (y / (td / 2)) ** 2) : -0.055 * (1 - clamp(Math.abs(x) / hw) ** 2)) + (k.row - 2) * 0.012 * y;
  const ring = (t, inset, z, bend) => K.rrect(mix(w, tw, t) - 2 * inset, mix(0.93, td, t) - 2 * inset, mix(0.09, 0.17, t) - inset * 0.6, seg, side).map(([x, y]) => [x, y + 0.03 * t, z + bend * dish(x, y)]);
  const wall = d > 1 ? range(12, (i) => i / 11.6) : [0, 0.3, 0.62, 0.9];
  const rings = wall.map((t) => ring(t ** 0.92, 0, t * (k.h - 0.03), t ** 3));
  const lip = d > 1 ? [[0, 0], [0.006, 0.016], [0.018, 0.026], [0.036, 0.03], [0.055, 0.028]] : [[0, 0.004], [0.02, 0.026], [0.05, 0.03]];
  for (const [i, z] of lip) rings.push(ring(1, i, k.h - 0.03 + z, 1));
  const put = ([x, y, z]) => [x + k.x, y + k.y, z - down];
  return { rings: rings.map((r) => r.map(put)), lip: wall.length, w: tw - 0.1, d: td - 0.1, top: (x, y) => put([x, y + 0.03, k.h - 0.002 + dish(x, y)]) };
}
/** The cap drawn: `color` gives a face its colour, `move` stands it
    somewhere else, turned. */
function drawCap(pic, cam, c, color, d, move = (p) => p) {
  const rings = c.rings.map((r) => r.map(move));
  const n = [0, 5, 12, 22][d],
    nx = Math.round((n * c.w) / c.d);
  const at = (i, j) => move(c.top((i / nx - 0.5) * c.w, (j / n - 0.5) * c.d));
  const cells = [];
  for (let j = -1; j <= n; j++)
    for (let i = -1; i <= nx; i++) {
      const p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const u = clamp(i, 0, nx - 1),
        v = clamp(j, 0, n - 1),
        q = [at(u, v), at(u + 1, v), at(u + 1, v + 1), at(u, v + 1)];
      cells.push({ p, n: norm(K.cross(sub(q[1], q[0]), sub(q[3], q[0]))), c: mul(q.reduce(add), 0.25) });
    }
  const top = K.paint(cam, cells, color, { sort: false });
  const px = Math.hypot(...sub(cam(at(1, 0)), cam(at(0, 0))));
  return K.paint(cam, K.loft(rings), color) + `<g ${pic.clip(path(rings[rings.length - 1].map(cam)))}>${d > 1 ? `<g ${pic.blur(Math.round(clamp(px * 0.55, 0.6, 4) * 2) / 2)}>${top}</g>` : top}</g>`;
}
/** The case: up its sides, over the bright chamfer, across the rim and
    down into the well. */
function shell(side = 44, seg = 9) {
  const w = 16 + 2 * RIM,
    d = DEPTH + 2 * RIM;
  const p = [[0.3, FOOT + 0.02], [0.06, FOOT + 0.1], [0, FOOT + 0.24], [0, -0.6], [0, -0.44], [0.035, -0.425], [0.035, -0.385], [0, -0.37], [0, -0.16], [0, TOP - 0.1], [0.018, TOP - 0.06], [0.05, TOP - 0.018], [0.075, TOP], [0.16, TOP], [RIM - 0.06, TOP], [RIM - 0.04, TOP - 0.02], [RIM - 0.03, -0.05]];
  return p.map(([i, z]) => K.rrect(w - 2 * i, d - 2 * i, Math.max(0.5 - i, 0.14), seg, side).map(([x, y]) => [x, y, z]));
}
const keyBox = (k, down = 0) => ({ id: k.id, color: k.copper ? '#8a4a22' : null, box: [[k.x - k.w / 2 + 0.09, k.y - 0.4, -0.05], [k.x + k.w / 2 - 0.09, k.y + 0.42, k.h - 0.05 - down]] });
const rims = [
  [[-8 - RIM, -DEPTH / 2 - RIM, FOOT], [8 + RIM, -DEPTH / 2 - 0.04, TOP]],
  [[-8 - RIM, DEPTH / 2 + 0.04, FOOT], [8 + RIM, DEPTH / 2 + RIM, TOP]],
  [[-8 - RIM, -DEPTH / 2 - RIM, FOOT], [-8.04, DEPTH / 2 + RIM, TOP]],
  [[8.04, -DEPTH / 2 - RIM, FOOT], [8 + RIM, DEPTH / 2 + RIM, TOP]],
].map((box) => ({ box }));
/** The whole board as two blocks, for its shadow on a desk. */
export const BLOCKS = [
  { box: [[-8 - RIM + 0.05, -DEPTH / 2 - RIM + 0.05, FOOT + 0.05], [8 + RIM - 0.05, DEPTH / 2 + RIM - 0.05, TOP]], color: '#2a2928', shine: 0.5 },
  { box: [[-7.95, -DEPTH / 2 + 0.05, 0], [7.95, DEPTH / 2 - 0.05, 0.5]], color: '#cbbd9f', shine: 0.4 },
];

export const GRAPHITE = {
  key: { color: '#e4d7bd', gloss: 0.035, rough: 0.42 },
  copper: { color: '#d98a55', metal: 0.62, rough: 0.3, mirror: false },
  case: { color: '#7b7671', metal: 0.75, rough: 0.34, mirror: false },
  well: '#0b0a09',
};
export const SILVER = {
  key: { color: '#e9e5da', gloss: 0.04, rough: 0.4 },
  copper: { color: '#d08048', metal: 0.6, rough: 0.34 },
  case: { color: '#cfcfce', metal: 0.7, rough: 0.34, mirror: false },
  well: '#3b3d42',
};

/** The board as SVG, back to front. `down` is how far each key named in it
    is pressed; `fine(key)` says which are close enough to cut finely. */
export function board(pic, cam, { lights, sky, look = GRAPHITE, down = {}, fine = () => 1, rays = 14, side = 44, seg = 9, fall = null }) {
  const front = cam.eye[1] < 0 ? -1 : 1;
  const at = (k) => cam([k.x, k.y, k.h / 2]);
  const seen = KEYS.filter((k) => {
    const p = at(k),
      r = (cam([k.x + k.w / 2 + 0.6, k.y, 0])[0] - p[0]) * 1.2 + 120;
    return p[2] > 0.4 && p[0] > -Math.abs(r) && p[0] < W + Math.abs(r) && p[1] > -260 && p[1] < H + 260;
  }).sort((a, b) => (b.y - a.y) * -front || Math.abs(b.x - cam.eye[0]) - Math.abs(a.x - cam.eye[0]));
  const boxes = KEYS.map((k) => ({ k, q: keyBox(k, down[k.id] || 0) }));
  const all = K.scene({ lights, sky, solids: [...boxes.map((b) => b.q), ...rims], rays: 10, fall });
  const metal = (q) => all.shade(q.c, q.n, cam.toEye(q.c), look.case, 'case');
  const caseFaces = K.loft(shell(side, seg));
  // The rim nearest the camera covers the feet of the keys behind it.
  const near = (q) => q.c[2] > 0 && (q.c[1] * front > DEPTH / 2 || (cam.eye[0] > 8 && q.c[0] > 8) || (cam.eye[0] < -8 && q.c[0] < -8));
  const rimScene = K.scene({ lights, sky, solids: boxes.filter((b) => b.k.row === (front < 0 ? 0 : 5)).map((b) => b.q), rays: 10, fall });
  const out = [];
  out.push(K.paint(cam, caseFaces.filter((q) => !near(q)), metal));
  const well = K.rrect(16.05, DEPTH + 0.05, 0.12, 3, 12).map(([x, y]) => [x, y, -0.05]);
  out.push(`<path d="${path(K.nearClip(cam, well).map(cam))}" fill="${look.well}"/>`);
  for (const k of seen) {
    const solids = [...boxes.filter((b) => Math.abs(b.k.x - k.x) < (b.k.w + k.w) / 2 + 4.2 && Math.abs(b.k.y - k.y) < 3.4).map((b) => b.q), ...rims];
    const lit = K.scene({ lights, sky, solids, rays, reach: 3, fall });
    const m = k.copper ? look.copper : look.key;
    const d = fine(k);
    out.push(drawCap(pic, cam, cap(k, { d, down: down[k.id] || 0 }), (q) => lit.shade(q.c, q.n, cam.toEye(q.c), m, k.id), d));
  }
  out.push(K.paint(cam, caseFaces.filter(near), (q) => rimScene.shade(q.c, q.n, cam.toEye(q.c), look.case)));
  return out.join('');
}

/** The board as a line drawing: every edge a pen would draw, each part
    filled with the paper so it hides what's behind it. */
export function lines(cam, { ink, paper, light = ink, w = 1.6 }) {
  const out = [],
    P = (pts) => pts.map(cam);
  const pen = (d, sw, c = ink, fill = 'none') => out.push(`<path d="${d}" fill="${fill}" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`);
  const s = shell(4);
  pen(path(K.hull(s.flat().map(cam))), w * 1.5, ink, paper);
  pen(path(P(s[9])), w * 0.8, light);
  pen(path(P(s[12])), w, ink);
  pen(path(P(s[14])), w, ink, paper);
  // The groove round its side, where it can be seen.
  const groove = s[6].filter((p, i) => dot(norm(sub(s[6][(i + 1) % s[6].length], p)), norm(K.cross(UP, cam.toEye(p)))) > 0.08 && p[1] < DEPTH / 2);
  groove.sort((a, b) => a[0] - a[1] * 9 - (b[0] - b[1] * 9));
  pen(path(P(groove), false), w * 0.7, light);
  const front = cam.eye[1] < 0 ? 1 : -1;
  for (const k of [...KEYS].sort((a, b) => (b.y - a.y) * front || Math.abs(b.x - cam.eye[0]) - Math.abs(a.x - cam.eye[0]))) {
    const { rings: r, lip: l } = cap(k, { d: 2 }),
      foot = r[0],
      lip = r[l],
      dish = r[l + 4];
    pen(path(K.hull([...foot, ...lip].map(cam))), w, ink, paper);
    // The four upright edges, those on the near side.
    const n = foot.length / 4;
    for (let q = 0; q < 4; q++) {
      const i = Math.round(q * n + 3);
      const dir = [foot[i][0] - k.x, foot[i][1] - k.y, 0.2];
      if (dot(norm(dir), cam.toEye(foot[i])) > 0.12) pen(path([foot[i], lip[i]].map(cam), false), w * 0.7, light);
    }
    pen(path(P(lip)), w * 0.9, ink, k.copper ? tintOf(ink, paper) : paper);
    pen(path(P(dish)), w * 0.55, light);
  }
  return out.join('');
}
const tintOf = (ink, paper) => K.tint(paper, ink, 0.16);

/* ---------- the pictures ---------- */

const skyOf = (up, down) => (d) => blend(lin(down), lin(up), smooth(-0.3, 1, d[2]));

/** The desk under a board. */
const desk = (pic, cam, { lights, sky, fall, solids = BLOCKS, ...more }) => K.ground(pic, cam, K.scene({ lights, sky, solids, rays: 14, reach: 9, fall }), { z: FOOT, soft: 7, ...more });
const hump = (x, y, r) => (p) => Math.exp(-((p[0] - x) ** 2 + (p[1] - y) ** 2) / (r * r));

/** After dark: the board low and wide on the right, lit from behind by a
    lamp out of sight, the top left dark for words. */
function film() {
  const pic = K.picture('#0a0705');
  const cam = K.camera({ eye: [-11.5, -15, 7.4], at: [-2.4, 0.2, -0.9], fov: 31, cx: 930, cy: 480 });
  const pool = hump(6, 4, 13);
  const fall = (p) => 0.2 + 1.05 * pool(p);
  const lights = [
    K.softbox([0.75, 0.9, 0.4], 0.5, 0.14, '#ffab5c', 3.6, { shine: 1.7 }),
    K.softbox([-0.9, 0.7, 0.45], 0.3, 0.14, '#e08a48', 0.3, { shine: 1.6 }),
    K.softbox([-0.7, -0.9, 0.35], 0.7, 0.5, '#9fb0c8', 0.045, { shine: 1 }),
  ];
  const sky = skyOf('#20160f', '#0b0806');
  desk(pic, cam, {
    lights, sky, fall, color: () => '#2a1d14',
    far: (x, y, t, c) => {
      const back = blend(lin('#0a0705'), lin('#40240f'), Math.exp(-(((x - 1400) / 560) ** 2 + ((y - 130) / 320) ** 2)));
      return c ? blend(c, back, smooth(17, 34, t)) : back;
    },
  });
  pic.put(board(pic, cam, { lights, sky, fall }));
  pic.lens = (p) => ({ bloom: [14, 0.32], tilt: [[2.4, p.grad(0, 290, 0, 420, [[0, '#fff'], [1, '#fff', 0]])]], grain: 0.05, vignette: [0.5, 1000, 470] });
  return pic;
}

/** Close on a few keys, the copper one going down. */
function press() {
  const pic = K.picture('#0a0705');
  const e = KEYS.find((k) => k.id === '2:12');
  const cam = K.camera({ eye: [e.x - 3.3, e.y - 5.6, 4.1], at: [e.x - 0.15, e.y - 0.05, 0.2], fov: 25, cy: 460 });
  const fall = (p) => 0.22 + 0.9 * hump(e.x + 0.6, e.y + 0.6, 4.2)(p);
  const lights = [K.softbox([0.75, 0.62, 0.52], 0.4, 0.26, '#ffb873', 2.7, { shine: 1.5, n: 60 }), K.softbox([-0.9, 0.3, 0.5], 0.4, 0.3, '#c98a5c', 0.28, { shine: 1 }), K.softbox([-0.3, -0.9, 0.6], 0.6, 0.4, '#93a3ba', 0.09)];
  const sky = skyOf('#2b1f17', '#0d0907');
  pic.put(board(pic, cam, { lights, sky, fall, down: { '2:12': 0.27 }, fine: () => 3, rays: 20 }));
  pic.lens = (p) => ({
    bloom: [16, 0.26],
    tilt: [
      [3, p.grad(0, 330, 0, 170, [[0, '#fff', 0], [1, '#fff']])],
      [7, p.grad(0, 190, 0, 20, [[0, '#fff', 0], [1, '#fff']])],
      [4, p.grad(0, 640, 0, 860, [[0, '#fff', 0], [1, '#fff']])],
    ],
    grain: 0.05,
    vignette: [0.62, 800, 450],
  });
  return pic;
}

/** Along the machined edge: the bright chamfer runs from corner to
    distance, the keys soft behind it. */
function ridge() {
  const pic = K.picture('#090706');
  const cam = K.camera({ eye: [-11.6, -7.1, 1.3], at: [-6.2, -3, -0.2], fov: 30, cx: 800, cy: 440 });
  const fall = (p) => 0.12 + 0.55 * hump(-2, 1, 9)(p);
  const lights = [
    K.softbox([0.45, 0.95, 0.3], 1.1, 0.1, '#ffae62', 2.3, { shine: 5, n: 24 }),
    K.softbox([-0.9, 0.35, 0.32], 0.7, 0.07, '#ffd2a4', 0.35, { shine: 7 }),
    K.softbox([0.35, -0.95, 0.12], 1.4, 0.1, '#ffb67a', 0.2, { shine: 1.7 }),
  ];
  // The long side mirrors the lit desk further along.
  const base = skyOf('#1b130d', '#0a0706'),
    sheen = norm([0.86, -0.46, -0.12]);
  const sky = (d) => add(base(d), mul(lin('#d08a4c'), 0.34 * Math.max(0, dot(d, sheen)) ** 14));
  desk(pic, cam, { lights, sky, fall, color: () => '#241912', wax: 0.1, rough: 0.12, dim: (p) => (p[1] < -3.4 ? 0.25 : 1) * smooth(4, -10, p[0]), far: (x, y, t, c) => { const back = blend(lin('#0b0806'), lin('#3a210f'), Math.exp(-(((x - 1250) / 520) ** 2 + ((y - 190) / 240) ** 2))); return c ? blend(c, back, smooth(9, 24, t)) : back; } });
  pic.put(board(pic, cam, { lights, sky, fall, fine: (k) => (k.x < -5 ? 3 : k.x < 1 ? 2 : 1), rays: 16, side: 130, seg: 48 }));
  pic.lens = (p) => ({
    bloom: [12, 0.34],
    tilt: [[2.5, p.grad(860, 470, 1120, 400, [[0, '#fff', 0], [1, '#fff']])], [6, p.grad(1080, 400, 1450, 300, [[0, '#fff', 0], [1, '#fff']])]],
    grain: 0.05,
    vignette: [0.5, 760, 500],
  });
  return pic;
}

/** Low amber light from the side, long shadows, the copper keys glowing. */
function raking() {
  const pic = K.picture('#080504');
  const cam = K.camera({ eye: [2.3, -8.6, 9.4], at: [4.4, -0.7, 0], fov: 33, cx: 850, cy: 480 });
  const pool = hump(6.2, -0.9, 5.4);
  const fall = (p) => 0.06 + 1.1 * pool(p);
  const lights = [K.softbox([0.93, 0.1, 0.27], 0.16, 0.12, '#ffa04e', 4.4, { shine: 1.5, n: 30 }), K.softbox([0.2, 0.9, 0.55], 0.5, 0.2, '#b06a3a', 0.16, { shine: 1.2 }), K.softbox([-0.8, -0.2, 0.7], 0.5, 0.5, '#7487a3', 0.045)];
  const sky = skyOf('#1a110b', '#080504');
  const look = { ...GRAPHITE, copper: { color: '#f3b590', metal: 0.4, rough: 0.34, glow: '#33170c' } };
  desk(pic, cam, { lights, sky, fall, color: () => '#1d130d', wax: 0.06, dim: (p) => 0.25 + 0.75 * pool(p) });
  pic.put(board(pic, cam, { lights, sky, fall, look, fine: () => 2, rays: 14 }));
  pic.lens = (p) => ({ bloom: [18, 0.42], tilt: [[2.6, p.grad(0, 280, 0, 90, [[0, '#fff', 0], [1, '#fff']])], [2, p.grad(0, 700, 0, 900, [[0, '#fff', 0], [1, '#fff']])]], grain: 0.05, vignette: [0.5, 950, 470] });
  return pic;
}

/* A drawing's square: the same board from the same corner, without
   perspective, so a line and what it became sit on each other. */
const isoCam = (px, cx, cy) => K.camera({ eye: [-22, -30, 27], at: [0, 0, -0.3], ortho: px, cx, cy });
const COBALT = '#2f54eb';
const gridOn = (pic, x0, x1, step, color, a) => {
  let d = '';
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) d += `M${x} 0V${H}`;
  for (let y = 0; y <= H; y += step) d += `M${x0} ${y}H${x1}`;
  pic.put(`<path d="${d}" stroke="${color}" stroke-width="1" opacity="${a}" fill="none"/>`);
};
/** Light for the silver board: a white room, one window to the left. */
const day = (power = 1) => ({
  lights: [K.softbox([-0.75, 0.35, 0.95], 0.55, 0.45, '#fff6ea', 1.25 * power, { shine: 0.8, n: 24 }), K.softbox([0.9, -0.5, 0.35], 0.5, 0.4, '#e6ecf8', 0.1 * power, { shine: 3 })],
  // Bright above, a grey floor below: what gives the metal its two tones.
  sky: (d) => blend(lin('#6b6a69'), lin('#b9bdc6'), smooth(-0.25, 0.75, d[2])),
});
/** The drawing turning real: lines left of the cut, metal right of it, and
    clear paper on the far left for words. The slide's captions sit either
    side of the cut, 1340 of 1920 across. */
function blueprint() {
  const CUT = Math.round((1340 / 1920) * W);
  const pic = K.picture('#ffffff');
  const cam = isoCam(50, CUT - 8, 440);
  gridOn(pic, 0, CUT, 40, COBALT, 0.07);
  gridOn(pic, 0, CUT, 200, COBALT, 0.09);
  // Construction lines run on past the board, as they do on a sheet.
  const c = (x, y, z = -0.6) => cam([x, y, z]);
  const w = 8 + RIM,
    d = DEPTH / 2 + RIM;
  const left = pic.clip(`M0 0H${CUT}V${H}H0z`);
  let rules = '';
  for (const y of [-d, d]) rules += path([c(-w - 2.6, y), c(w, y)], false);
  for (const x of [-w, -w / 2, 0]) rules += path([c(x, -d - 2.4), c(x, d + 2.4)], false);
  pic.put(`<g ${left}><path d="${rules}" stroke="${COBALT}" stroke-width="1" stroke-dasharray="14 5 2 5" opacity=".45" fill="none"/>${lines(cam, { ink: COBALT, paper: '#ffffff', light: '#8da3f5', w: 1.5 })}</g>`);
  const real = K.picture('#e6e9f0');
  const light = day();
  K.sweep(real, cam, light, BLOCKS, '#e4e8ef', { z: FOOT, soft: 7, from: 1e3, to: 1e4 });
  real.put(board(real, cam, { ...light, look: SILVER, rays: 20 }));
  pic.half = { from: real, x: CUT };
  pic.after = (p) => p.put(`<path d="M${CUT} 0V${H}" stroke="${COBALT}" stroke-width="2.5"/>`);
  return pic;
}

/** The whole board as a sheet: thin lines, and dimension lines round it. */
function drawing() {
  const pic = K.picture('#ffffff');
  const cam = isoCam(62, 800, 432);
  gridOn(pic, 0, W, 40, COBALT, 0.06);
  gridOn(pic, 0, W, 200, COBALT, 0.09);
  const w = 8 + RIM,
    d = DEPTH / 2 + RIM,
    z = FOOT;
  const c = (x, y, h = z) => cam([x, y, h]);
  const thin = (s, sw = 1.3, o = 1) => pic.put(`<path d="${s}" stroke="${COBALT}" stroke-width="${sw}" opacity="${o}" fill="none" stroke-linecap="round"/>`);
  // The board's shadow, hatched.
  const shade = [c(-w, -d), c(w, -d), c(w, d), c(w + 0.9, d - 0.5), c(w + 0.9, -d - 0.9), c(-w + 0.9, -d - 0.9)];
  let hatch = '';
  for (let x = -200; x < W + 400; x += 9) hatch += `M${x} 0l-${H * 0.6} ${H}`;
  pic.put(`<path d="${hatch}" stroke="${COBALT}" stroke-width=".9" opacity=".4" ${pic.clip(path(shade))}/>`);
  pic.put(lines(cam, { ink: COBALT, paper: '#ffffff', light: '#7f97f3', w: 1.5 }));
  /* A dimension line from a to b, `off` away from the edge it measures: two
     thin lines out, the long one with its arrows, a tick for each part. */
  const measure = (a, b, off, ticks = []) => {
    const A = add(a, off),
      B = add(b, off),
      out = mul(off, 1.16);
    thin(path([cam(add(a, mul(off, 0.12))), cam(add(a, out))], false) + path([cam(add(b, mul(off, 0.12))), cam(add(b, out))], false), 1.1, 0.7);
    thin(path([cam(A), cam(B)], false), 1.4);
    const along = norm(sub(B, A)),
      side = norm(off);
    for (const [q, s] of [[A, 1], [B, -1]]) pic.put(`<path d="${path([q, add(q, add(mul(along, 0.36 * s), mul(side, 0.075))), add(q, add(mul(along, 0.36 * s), mul(side, -0.075)))].map(cam))}" fill="${COBALT}"/>`);
    let t = '';
    for (const v of ticks) t += path([cam(add(add(a, mul(along, v)), mul(off, 0.93))), cam(add(add(a, mul(along, v)), mul(off, 1.07)))], false);
    thin(t, 1.1, 0.8);
  };
  measure([-w, -d, z], [w, -d, z], [0, -1.7, 0], range(17, (i) => i + RIM));
  measure([w, -d, z], [w, d, z], [1.6, 0, 0], range(7, (i) => i + RIM));
  measure([-w, -d, z], [-w, -d, TOP], [-1.1, 0, 0]);
  // Centre lines, dash and dot.
  pic.put(`<path d="${path([c(-w - 1.5, 0, 0.6), c(w + 1.5, 0, 0.6)], false)}${path([c(0, -d - 1, 0.6), c(0, d + 1.5, 0.6)], false)}" stroke="#ef3e4a" stroke-width="1.3" stroke-dasharray="18 6 3 6" fill="none" opacity=".75"/>`);
  // Two callout circles, on a key and on the corner.
  const ringAt = (p, r, dx, dy) => { const [x, y] = cam(p); thin(`M${x + r} ${y}a${r} ${r} 0 1 0 ${-2 * r} 0a${r} ${r} 0 1 0 ${2 * r} 0M${x + dx * r} ${y + dy * r}l${dx * 78} ${dy * 78}h${dx > 0 ? 70 : -70}`, 1.4); };
  ringAt([-7.5, 2.9, 0.6], 40, -0.6, -0.8);
  ringAt([6.9, -0.6, 0.5], 58, 0.76, -0.65);
  return pic;
}

/** Silver, in daylight, the top left clear. */
function studio() {
  const pic = K.picture('#eceef2');
  const light = day(1);
  const cam = K.camera({ eye: [-9.5, -19, 13.5], at: [0.2, 0, -0.6], fov: 30.5, cx: 945, cy: 515 });
  K.sweep(pic, cam, light, BLOCKS, '#e2e5ea', { z: FOOT, soft: 7, lift: '#f3f4f7', from: 21, to: 42 });
  pic.put(board(pic, cam, { ...light, look: SILVER, rays: 24 }));
  pic.lens = (p) => ({ tilt: [[1.8, p.grad(0, 360, 0, 260, [[0, '#fff', 0], [1, '#fff']])]], grain: 0.03, vignette: [0.1, 800, 520, '#3a4560'] });
  return pic;
}

/** On a warm black desk from above, a few caps off, its cable coiled. */
function onDesk() {
  const pic = K.picture('#0f0b09');
  const a = 0.3;
  const cam = K.camera({ eye: [0.6, -5.2, 22], at: [0.6, 0, 0], up: [Math.sin(a), Math.cos(a), 0], fov: 33 });
  const fall = (p) => 0.2 + 0.95 * hump(3, 3, 12)(p);
  const lights = [K.softbox([0.62, 0.75, 0.62], 0.4, 0.25, '#ffc387', 2.1, { shine: 1.1 }), K.softbox([-0.8, -0.3, 0.8], 0.5, 0.5, '#8d9bb0', 0.1)];
  const sky = skyOf('#2b211a', '#0e0a08');
  const spare = [{ x: 4.3, y: -5.3, w: 1, rz: 0.5, copper: true }, { x: 5.9, y: -4.9, w: 1, rz: -0.35 }, { x: 5.4, y: -6.4, w: 1.5, rz: 0.95 }];
  const spareBox = spare.map((s) => ({ can: [[s.x, s.y, FOOT], 0.42 * s.w, 0.42], color: '#a08a68' }));
  desk(pic, cam, { lights, sky, fall, color: () => '#221813', wax: 0.035, rough: 0.35, cell: 7, soft: 5, solids: [...BLOCKS, ...spareBox] });
  // The cable: out of the back, one loose loop, away.
  const wire = [[-1.2, 3.3], [-1.3, 4.4], [-2.6, 5.4], [-4.6, 5.5], [-5.6, 6.4], [-4.8, 7.3], [-3.6, 6.8], [-3.9, 5.6], [-6, 4.8], [-9, 5.4], [-14, 5]].map(([x, y]) => cam([x, y, FOOT + 0.14]));
  const d = K.curve(wire);
  pic.put(`<path d="${d}" transform="translate(-9 9)" stroke="#000" stroke-width="13" opacity=".5" fill="none" ${pic.blur(6)}/>`, `<path d="${d}" stroke="#15100d" stroke-width="10" fill="none"/><path d="${d}" stroke="#8b6240" stroke-width="7" fill="none"/><path d="${d}" stroke="#d99a62" stroke-width="7" stroke-dasharray="1.6 3.4" opacity=".45" fill="none"/><path d="${d}" transform="translate(1.6 -1.8)" stroke="#ffc995" stroke-width="1.6" opacity=".55" fill="none"/>`);
  pic.put(board(pic, cam, { lights, sky, fall, rays: 16, fine: () => 2 }));
  for (const s of spare) {
    const solo = K.scene({ lights, sky, rays: 16, fall, solids: spareBox.filter((q) => q.can[0][0] !== s.x) });
    pic.put(drawCap(pic, cam, cap({ x: 0, y: 0, w: s.w, h: 0.5, row: 2 }, { d: 2 }), (q) => solo.shade(q.c, q.n, cam.toEye(q.c), s.copper ? GRAPHITE.copper : GRAPHITE.key), 2, K.mover({ rz: s.rz, at: [s.x, s.y, FOOT] })));
  }
  pic.lens = () => ({ bloom: [16, 0.22], grain: 0.05, vignette: [0.6, 860, 420] });
  return pic;
}

/** A desk late at night: the lamp's pool of light, a mug, the board. The
    foot of the picture on the left stays dark for words. */
function night() {
  const pic = K.picture('#07060a');
  const cam = K.camera({ eye: [-7, -23, 11.5], at: [0.6, 0.5, 0.3], fov: 33, cx: 850, cy: 530 });
  const bulb = [8.4, 7.4, 6];
  const lights = [K.lamp(bulb, 1.3, '#ffbc7a', 215, { n: 20 }), K.softbox([-0.9, 0.8, 0.4], 0.5, 0.35, '#8ba2c8', 0.4, { shine: 1.2 })];
  const sky = skyOf('#141822', '#080709');
  const mug = { can: [[-6.6, 6.3, FOOT], 1.12, 2.35], color: '#7a5a3f', id: 'mug' };
  const foot = { can: [[9.8, 7.6, FOOT], 1.5, 0.22], color: '#1a1512', id: 'lamp' };
  desk(pic, cam, {
    lights, sky, color: () => '#3a2618', wax: 0.012, rough: 0.4, solids: [...BLOCKS, mug, foot], soft: 6, dim: (p) => 0.35 + 0.65 * smooth(-11, 1, p[0] + p[1] * 0.8),
    far: (x, y, t, c) => { const back = blend(lin('#07070b'), lin('#1a1a22'), Math.exp(-(((x - 420) / 420) ** 2 + ((y - 60) / 260) ** 2))); return c ? blend(c, back, smooth(33, 46, t)) : add(back, mul(lin('#5a2f12'), 0.75 * Math.exp(-(((x - 1330) / 330) ** 2 + ((y - 110) / 230) ** 2)))); },
  });
  const lit = K.scene({ lights, sky, solids: [...BLOCKS, foot], rays: 20 });
  // The mug: outside, lip, inside, coffee.
  const m = [[0.9, 0], [1.02, 0.06], [1.1, 0.3], [1.12, 1.2], [1.12, 2.2], [1.1, 2.32], [1.04, 2.35], [0.99, 2.3]];
  const at = mug.can[0];
  const glaze = { color: '#b9a58a', gloss: 0.05, rough: 0.25 };
  const handle = range(29, (i) => { const t = -1.45 + (i / 28) * 2.9; const c = [1.06 + 0.72 * Math.cos(t), 0, 1.22 + 0.72 * Math.sin(t)]; return range(14, (j) => { const b = (j / 14) * 2 * Math.PI; const p = [c[0] + 0.15 * Math.cos(b) * Math.cos(t), 0.19 * Math.sin(b), c[2] + 0.15 * Math.cos(b) * Math.sin(t)]; return add(at, [p[0] * -0.94, p[0] * -0.34 + p[1], p[2]]); }); });
  pic.put(K.paint(cam, K.loft(handle), (q) => lit.shade(q.c, q.n, cam.toEye(q.c), glaze), { both: true }));
  const inside = K.lathe([[0.99, 2.3], [0.98, 1.9]], at, 72);
  pic.put(K.paint(cam, K.loft(inside, { flip: true }), (q) => mul(lin('#5a4836'), 0.25 + 0.5 * Math.max(0, dot(q.n, norm(sub(bulb, q.c)))))));
  const brew = K.lathe([[0.985, 1.95]], at, 60)[0].map(cam);
  const [bx, by] = cam(add(at, [0, 0, 1.95]));
  pic.put(`<path d="${path(brew)}" fill="${pic.grad(bx - 40, by, bx + 50, by, [[0, '#120a06'], [0.7, '#2c170b'], [1, '#8a5026']])}"/>`);
  pic.put(K.paint(cam, K.loft(K.lathe(m, at, 84)), (q) => lit.shade(q.c, q.n, cam.toEye(q.c), glaze, 'mug')));
  // The lamp: a round foot, a thin arm, a shade lit from inside.
  const steel = { color: '#6a6460', metal: 0.8, rough: 0.25 };
  const plain = K.scene({ lights, sky, rays: 10 });
  const solid = (rings, mat, o) => pic.put(K.paint(cam, K.loft(rings, o), (q) => plain.shade(q.c, q.n, cam.toEye(q.c), mat)));
  solid(K.lathe([[1.5, 0], [1.5, 0.16], [1.42, 0.22], [0.8, 0.25], [0.1, 0.27]], foot.can[0], 72), steel);
  solid(K.lathe([[0.09, 0.2], [0.09, 8]], foot.can[0], 16), steel);
  const s = [bulb[0], bulb[1], bulb[2] - 0.4];
  const [gx, gy] = cam(s);
  pic.put(`<circle cx="${f1(gx)}" cy="${f1(gy)}" r="330" fill="${pic.glow(gx, gy, 330, [[0, '#ffb166', 0.34], [0.4, '#ff9b4a', 0.12], [1, '#ff9b4a', 0]])}"/>`);
  const edge = [[2.15, 0], [1.72, 1.15], [1.2, 2.1], [0.75, 2.55], [0.2, 2.72]];
  const cone = K.lathe(range(37, (i) => { const j = Math.min(3, Math.floor(i / 9)), t = (i - j * 9) / 9; return [mix(edge[j][0], edge[j + 1][0], t), mix(edge[j][1], edge[j + 1][1], t)]; }), s, 96);
  pic.put(K.paint(cam, K.loft(cone.slice(0, 8), { flip: true }), () => lin('#ffdcab'), { both: true }));
  pic.put(K.paint(cam, K.loft(cone), (q) => add(mul(lin('#c08a5c'), 0.05 + 0.1 * Math.max(0, q.n[2])), mul(lin('#ff9d50'), 0.42 * smooth(s[2] + 2.4, s[2] - 0.2, q.c[2])))));
  pic.put(board(pic, cam, { lights, sky, rays: 14 }));
  pic.lens = (p) => ({ bloom: [26, 0.5], tilt: [[2.4, p.grad(0, 330, 0, 210, [[0, '#fff', 0], [1, '#fff']])]], grain: 0.05, vignette: [0.5, 980, 400] });
  return pic;
}

export const pictures = {
  'halden-film': film,
  'halden-press': press,
  'halden-ridge': ridge,
  'halden-raking': raking,
  'halden-blueprint': blueprint,
  'halden-drawing': drawing,
  'halden-studio': studio,
  'halden-desk': onDesk,
  'halden-night': night,
};
