/* Places: a lake house, rooms, an entrance, mountains, a city and a data
   hall. Metres, seen from standing height; the lamps and the sun do the
   work. */

import * as K from './kit.mjs';

const { W, H, add, mul, sub, norm, mix, clamp, smooth, lin, times, blend, path, f1, range } = K;

const flat = (up, down) => (d) => blend(lin(down), lin(up), smooth(-0.4, 0.9, d[2]));
/** Thin joints on a flat surface: lines from `o`, every `gap` along `u`,
    as long as `v`. */
const joints = (pic, cam, o, u, v, gap, color, a, w = 1) => {
  const n = Math.floor(Math.hypot(...u) / gap),
    e = mul(norm(u), gap);
  let d = '';
  for (let i = 1; i <= n; i++) {
    const s = K.nearClip(cam, [add(o, mul(e, i)), add(add(o, mul(e, i)), v)]);
    if (s.length > 1) d += path(s.slice(0, 2).map(cam), false);
  }
  pic.put(`<path d="${d}" stroke="${color}" stroke-width="${w}" opacity="${a}" fill="none"/>`);
};
/** A pillow leaning back, `w` by `h`, its middle at `at`. */
const pillow = (st, at, w, h, color, turn = 0) =>
  st.rings(K.place(K.slab(w, h, 0.07, [[0.09, -0.075], [0.03, -0.055], [0.006, -0.02], [0, 0], [0.006, 0.02], [0.03, 0.052], [0.07, 0.074], [0.11, 0.086], [0.15, 0.092], [0.185, 0.094]], 7, 12), { at, rx: 1.28, rz: turn }), { color }, { cap: true });
/** A fir as an outline, `x`, `y` its foot, `h` its height. */
function fir(r, x, y, h) {
  const w = h * r(0.16, 0.22),
    n = Math.round(clamp(h / 9, 7, 22)),
    left = [],
    right = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n,
      yy = y - h + t * h * 0.94;
    for (const [side, s] of [[left, -1], [right, 1]]) {
      const reach = w * t ** 0.85 * r(0.72, 1.12);
      side.push([x + s * reach * 0.42, yy - h * 0.022], [x + s * reach, yy + h * 0.012]);
    }
  }
  return path([[x, y - h], ...right, [x + w * 0.1, y], [x - w * 0.1, y], ...left.reverse()]);
}

/* ---------- by the water ---------- */

/** A long low house on the far shore at dusk, its windows lit, the lake
    giving it all back. */
function lakeHouse() {
  const pic = K.picture('#8d8791');
  const LINE = 566; // where the water starts
  const r = K.random(11);
  pic.all(pic.grad(0, 0, 0, LINE, [[0, '#4c5568'], [0.38, '#7d8190'], [0.68, '#c0a6a0'], [0.88, '#e8bf9c'], [1, '#f0cfa8']]));
  pic.put(`<ellipse cx="560" cy="${LINE - 30}" rx="760" ry="210" fill="${pic.glow(560, LINE - 30, 760, [[0, '#ffd9a8', 0.75], [0.5, '#f5b98c', 0.25], [1, '#f5b98c', 0]], 210)}"/>`);
  // Long thin clouds, lit from below.
  for (let i = 0; i < 16; i++) {
    const y = r(70, 380),
      x = r(-100, W),
      w = r(180, 520);
    pic.put(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(w)}" ry="${f1(r(3, 10))}" fill="${K.tint('#59607a', '#e9b79a', smooth(80, 380, y))}" opacity="${f1(r(0.14, 0.4) * 10) / 10}" ${pic.blur(7)}/>`);
  }
  const shore = [];
  // Hills, paler the further away.
  [[330, 90, 0.0022, '#9a92a0', 5], [400, 80, 0.0031, '#7b788b', 8], [470, 56, 0.0046, '#5d6075', 21]].forEach(([y, a, f, c, s]) => {
    const n = K.noise(s, 5);
    const pts = range(161, (i) => [i * 10, y + 40 - a * (n(i * 10 * f) + 0.35) * 1.4]);
    shore.push(`<path d="${path([...pts, [W, LINE], [0, LINE]])}" fill="${pic.grad(0, y - 60, 0, LINE, [[0, c], [1, K.tint(c, '#d9b7a4', 0.55)]])}"/>`);
  });
  shore.push(`<rect x="-50" y="${LINE - 74}" width="${W + 100}" height="70" fill="#e9c6aa" opacity=".42" ${pic.blur(16)}/>`);
  // Trees: a far row in haze, then the dark ones round the house.
  const trees = (n, x0, x1, h0, h1, color, y) => { let d = ''; for (let i = 0; i < n; i++) d += fir(r, mix(x0, x1, (i + r(0, 0.9)) / n), y + r(-2, 3), r(h0, h1)); shore.push(`<path d="${d}" fill="${color}"/>`); };
  trees(120, -20, W + 20, 34, 82, '#6d6b7b', LINE - 6);
  trees(46, -30, 520, 70, 170, '#454a5a', LINE - 3);
  trees(48, 1010, W + 40, 80, 200, '#3f4454', LINE - 3);
  trees(24, 470, 1240, 110, 215, '#363b4a', LINE - 5);
  trees(16, 1190, W + 60, 170, 330, '#23272f', LINE + 2);
  trees(8, -60, 190, 120, 260, '#262a34', LINE + 2);
  const cam = K.camera({ eye: [-15, -46, 2.7], at: [1.4, 0, 2.9], fov: 23, cx: 800, cy: 478 });
  const amber = '#ffbe78';
  const st = K.stage(cam, {
    lights: [K.lamp([-5, 4.6, 3.1], 0.5, amber, 15), K.lamp([0.2, 4.6, 3.1], 0.5, amber, 17), K.lamp([4.4, 4.6, 3.1], 0.4, amber, 10), K.softbox([-0.6, -0.3, 0.7], 0.8, 0.6, '#a9b2cc', 0.2)],
    sky: flat('#8d90a6', '#5a5460'),
    rays: 14,
  });
  const timber = { color: (p) => K.tint('#7a5236', '#94684a', ((Math.floor(p[0] * 4.6) * 7919) % 13) / 13) };
  const dark = { color: '#3c3a40', gloss: 0.04, rough: 0.4 };
  // Inside, from the back wall forward.
  st.panel([-8, 7.6, 0.9], [14, 0, 0], [0, 0, 2.9], timber, { step: 0.22, soft: 1 });
  st.panel([-8, 1.6, 0.9], [14, 0, 0], [0, 6, 0], { color: '#8a6546' }, { step: 0.25 });
  st.panel([-8, 7.6, 3.8], [14, 0, 0], [0, -6, 0], { color: '#b78f68' }, { step: 0.3 });
  st.block([-2.35, 5.4, 0.9], [-2.15, 7.6, 3.8], { color: '#c9a57e' });
  st.block([2.35, 4.6, 0.9], [2.5, 7.6, 3.8], { color: '#c9a57e' });
  st.block([-1.4, 4.2, 0.9], [1.5, 5, 1.72], { color: '#6b4630' });
  st.block([-7, 4.6, 0.9], [-4, 5.7, 1.45], { color: '#7f6a5a' });
  st.block([-7, 5.5, 0.9], [-4, 5.8, 1.95], { color: '#7f6a5a' });
  st.block([3.2, 5.2, 0.9], [5.4, 5.9, 2.7], { color: '#5a3c28' });
  for (const x of [-5.4, -0.5, 0.5]) st.also((p) => { const [x0, y0] = cam([x, 4.6, 3.7]), [x1, y1] = cam([x, 4.6, 2.95]); p.put(`<path d="M${f1(x0)} ${f1(y0)}L${f1(x1)} ${f1(y1)}" stroke="#4a2f1c" stroke-width="1"/><ellipse cx="${f1(x1)}" cy="${f1(y1)}" rx="7" ry="4.6" fill="#fff1d2"/>`); });
  st.also((p) => {
    // Warm air behind the glass, and its frames.
    const [a, b, c, d] = [[-8, 1.6, 0.9], [6, 1.6, 0.9], [6, 1.6, 3.8], [-8, 1.6, 3.8]].map(cam);
    p.put(`<path d="${path([a, b, c, d])}" fill="${p.grad(a[0], 0, b[0], 0, [[0, '#ffb868', 0.16], [0.5, '#ffc988', 0.28], [1, '#ffb868', 0.12]])}"/>`);
    for (let x = -8; x <= 6.01; x += 1.75) p.put(`<path d="${path([cam([x - 0.045, 1.6, 0.9]), cam([x + 0.045, 1.6, 0.9]), cam([x + 0.045, 1.6, 3.8]), cam([x - 0.045, 1.6, 3.8])])}" fill="#2b2523"/>`);
  });
  // The stone end, the roof, the deck on its posts.
  st.block([6, 1.4, 0.6], [10.4, 8, 3.8], { color: (p) => K.tint('#6f6a6c', '#8a8484', ((Math.floor(p[2] * 5) * 31 + Math.floor(p[0] * 2.2 + Math.floor(p[2] * 5) * 0.5) * 17) % 11) / 11) }, { step: 0.16, soft: 0.8 });
  st.block([7.4, 3.6, 4.1], [8.8, 5.2, 5.5], { color: '#6b6668' });
  st.block([-9.6, -0.4, 3.8], [11, 8.6, 4.14], dark, { step: 0.5 });
  st.block([-9.6, -1.4, 0.7], [6.3, 1.6, 0.9], { color: '#8d6a50' }, { step: 0.3 });
  for (let x = -9.4; x <= 6.2; x += 2.6) st.block([x, -1.3, -0.1], [x + 0.14, -1.15, 0.7], dark, { step: 0.4 });
  st.block([-14.5, -1.9, 0.42], [-9.6, -0.6, 0.56], { color: '#7d5f4a' }, { step: 0.3 });
  for (const x of [-14.3, -12, -9.9]) st.block([x, -1.8, -0.1], [x + 0.1, -1.7, 0.42], dark, { step: 0.4 });
  st.draw({ ...pic, put: (...s) => (shore.push(...s), pic) });
  const [gx, gy] = cam([-1, 1.6, 2.2]);
  shore.push(`<ellipse cx="${f1(gx)}" cy="${f1(gy)}" rx="430" ry="130" fill="${pic.glow(gx, gy, 430, [[0, '#ffb870', 0.3], [1, '#ffb870', 0]], 130)}"/>`);
  shore.push(`<path d="M0 ${LINE - 5}C300 ${LINE - 12} 500 ${LINE - 3} 760 ${LINE - 6}S1300 ${LINE - 14} ${W} ${LINE - 8}V${LINE + 1}H0z" fill="#26272f"/>`);
  const land = shore.join('');
  pic.put(`<g ${pic.clip(`M0 0H${W}V${LINE}H0z`)}>${land}</g>`);
  // The lake: sky and shore upside down, pulled about by ripples.
  const ripple = `<feTurbulence type="fractalNoise" baseFrequency=".006 .11" numOctaves="3" seed="8" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="1.6 3.4"/>`;
  pic.put(
    `<rect y="${LINE}" width="${W}" height="${H - LINE}" fill="${pic.grad(0, LINE, 0, H, [[0, '#e3bb9e'], [0.25, '#a99aa0'], [0.6, '#666b7e'], [1, '#343b4d']])}"/>`,
    `<g ${pic.clip(`M0 ${LINE}H${W}V${H}H0z`)}><g opacity=".9" ${pic.filter(ripple)}><g transform="translate(0 ${2 * LINE}) scale(1 -1)">${land}</g></g></g>`,
    `<rect y="${LINE}" width="${W}" height="${H - LINE}" fill="${pic.grad(0, LINE, 0, H, [[0, '#e9c4a4', 0.16], [0.3, '#6c7084', 0.24], [1, '#262d3e', 0.86]])}"/>`,
    `<rect y="${LINE - 1}" width="${W}" height="2.4" fill="#f6d6b2" opacity=".5" ${pic.blur(1)}/>`,
  );
  let glints = '';
  for (let i = 0; i < 260; i++) { const t = r() ** 1.7, y = LINE + 6 + t * 300, w = r(14, 70) * (0.5 + t * 2); glints += `M${f1(r(-20, W))} ${f1(y)}h${f1(w)}`; }
  pic.put(`<path d="${glints}" stroke="#f4d2b4" stroke-width="1.3" opacity=".2"/>`);
  // Reeds, close and dark.
  let reeds = '';
  for (let i = 0; i < 90; i++) { const s = i % 3 ? 1 : 0, x = s ? r(1240, 1640) : r(-30, 230), h = r(60, 210) * (s ? 1 : 0.7), b = r(-26, 30); reeds += `M${f1(x)} ${H + 10}q${f1(b * 0.2)} ${f1(-h * 0.6)} ${f1(b)} ${f1(-h)}`; }
  pic.put(`<path d="${reeds}" stroke="#1a1d27" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".92"/>`);
  pic.lens = () => ({ bloom: [16, 0.42], grain: 0.045, vignette: [0.34, 800, 480, '#141724'] });
  return pic;
}

/** Ridge behind ridge, the light going down behind them. */
function ridges() {
  const pic = K.picture('#5d6478');
  const SUN = [1010, 372];
  pic.all(pic.grad(0, 0, 0, 640, [[0, '#4a566c'], [0.3, '#7c8494'], [0.52, '#c3a89c'], [0.68, '#edc49a'], [1, '#f7dcb0']]));
  pic.put(`<ellipse cx="${SUN[0]}" cy="${SUN[1]}" rx="820" ry="330" fill="${pic.glow(SUN[0], SUN[1], 820, [[0, '#ffe2b0', 0.85], [0.35, '#ffc890', 0.36], [1, '#ffc890', 0]], 330)}"/>`, `<circle cx="${SUN[0]}" cy="${SUN[1]}" r="46" fill="#fff0cf"/>`);
  const r = K.random(5);
  for (let i = 0; i < 12; i++) { const y = r(90, 330); pic.put(`<ellipse cx="${f1(r(0, W))}" cy="${f1(y)}" rx="${f1(r(200, 560))}" ry="${f1(r(3, 9))}" fill="${K.tint('#66708a', '#f3c49c', smooth(90, 330, y))}" opacity=".32" ${pic.blur(8)}/>`); }
  // [height of the line, how jagged, how wide its peaks, colour, seed]
  const layers = [
    [392, 120, 0.0030, '#b79f9f', 3],
    [452, 150, 0.0026, '#96899a', 41],
    [520, 170, 0.0023, '#747489', 12],
    [598, 190, 0.0019, '#565e76', 77],
    [690, 200, 0.0016, '#3b465c', 29],
    [800, 190, 0.0014, '#242d3f', 58],
  ];
  layers.forEach(([y, a, f, c, seed], k) => {
    const n = K.noise(seed, 6);
    // Sharp crests, round valleys.
    const at = (x) => { const v = n(x * f + 3); return y + 46 - a * (0.62 - Math.sqrt(v * v + 0.004) * 1.25) * (0.75 + 0.5 * Math.sin(x * 0.0021 + seed)); };
    const line = range(401, (i) => [i * 4, at(i * 4)]);
    const foot = y + 210;
    const shape = path([...line, [W, H + 4], [0, H + 4]]);
    const mist = layers[k + 1] ? K.tint(c, '#f0cba6', 0.62 - k * 0.07) : '#131a28';
    pic.put(`<path d="${shape}" fill="${pic.grad(0, y - 90, 0, foot, [[0, c], [1, mist]])}"/>`);
    // Faces turned to the sun, and gullies running down from the crest.
    let lit = '',
      dim = '';
    const g = K.noise(seed + 100, 3);
    for (let x = -40; k < 4 && x < W + 40; x += 7) {
      const s = (at(x + 6) - at(x - 6)) / 12,
        to = Math.sign(SUN[0] - x),
        l = (26 + 90 * Math.abs(g(x * 0.02))) * (0.4 + k * 0.12),
        lean = (s * 26 + g(x * 0.05) * 24) * (0.6 + k * 0.1),
        y0 = at(x) - 1,
        blade = `M${f1(x)} ${f1(y0)}L${f1(x + 8)} ${f1(at(x + 8) - 1)}L${f1(x + 5 + lean)} ${f1(y0 + l)}z`;
      if (s * to > 0.08) lit += blade;
      else if (s * to < -0.12) dim += blade;
    }
    pic.put(`<g ${pic.clip(shape)}><path d="${lit}" fill="#ffd3a0" opacity="${0.2 - k * 0.03}" ${pic.blur(3)}/><path d="${dim}" fill="#1c2438" opacity="${0.1 + k * 0.02}" ${pic.blur(3)}/></g>`);
    pic.put(`<path d="${path(line, false)}" stroke="#ffe0b4" stroke-width="1.6" fill="none" opacity="${f1((0.62 - k * 0.09) * 10) / 10}" ${pic.mask(pic.glow(SUN[0], SUN[1] + k * 40, 760, [[0, '#fff'], [1, '#fff', 0]]))}/>`);
    if (k < 5) pic.put(`<ellipse cx="${f1(r(300, 1300))}" cy="${foot - 60}" rx="1050" ry="${46 - k * 3}" fill="#f6d3ae" opacity="${0.34 - k * 0.045}" ${pic.blur(26)}/>`);
    // Firs on the last two, small then large.
    if (k > 3) {
      let d = '';
      const big = k === 5;
      for (let i = 0; i < (big ? 170 : 210); i++) { const x = (i + r(0, 1)) * (W / (big ? 170 : 210)); d += fir(r, x, at(x) + r(4, big ? 46 : 22), big ? r(26, 74) : r(10, 26)); }
      pic.put(`<path d="${d}" fill="${big ? '#1a2231' : '#333d52'}"/>`);
    }
  });
  pic.lens = () => ({ bloom: [24, 0.24], grain: 0.045, vignette: [0.3, 860, 430, '#101626'] });
  return pic;
}

/* ---------- rooms ---------- */

/** The kitchen at night: lamps over the table, a window seat, the lake
    going blue outside. */
function roomEvening() {
  const pic = K.picture('#120c09');
  const cam = K.camera({ eye: [0.75, -1.9, 1.5], at: [-0.12, 6, 1.18], fov: 44 });
  const amber = '#ffc68c';
  const lamps = [[0.95, 3.3, 1.72], [2.15, 3.3, 1.72]];
  const read = [-3.0, 5.75, 1.62];
  const light = {
    lights: [...lamps.map((p) => K.lamp([p[0], p[1], p[2] - 0.06], 0.13, amber, 2.2, { n: 16 })), K.lamp(read, 0.1, '#ffca92', 0.8, { n: 14 }), K.lamp([3.3, 4.9, 1.5], 0.3, amber, 0.42, { n: 10 }), K.softbox([-0.35, 0.95, 0.12], 0.4, 0.3, '#6e8fc2', 0.05)],
    sky: flat('#4a3526', '#35261b'),
    rays: 20,
    reach: 3,
  };
  // The shades keep the light off the ceiling.
  const shades = lamps.map(([x, y, z]) => ({ can: [[x, y, z + 0.02], 0.2, 0.1] }));
  // Outside: the last blue over the water.
  const [wx0, wy0] = cam([-3.3, 6.5, 2.45]),
    [wx1, wy1] = cam([1.0, 6.5, 0.6]);
  const hor = cam([-1, 400, 1.5])[1];
  pic.put(`<rect x="${f1(wx0 - 90)}" y="${f1(wy0 - 60)}" width="${f1(wx1 - wx0 + 140)}" height="${f1(wy1 - wy0 + 90)}" fill="${pic.grad(0, wy0, 0, wy1, [[0, '#20304c'], [0.36, '#4d658a'], [0.47, '#a59aa0'], [0.5, '#c5a58f'], [0.52, '#7b8094'], [0.7, '#3a4c6b'], [1, '#1d2a42']])}"/>`);
  const n = K.noise(9, 5);
  pic.put(`<path d="${path([...range(100, (i) => [i * 10 - 100 + wx0, hor - 16 - 34 * Math.max(0, n(i * 0.09) + 0.35)]), [wx0 + 900, hor + 2], [wx0 - 100, hor + 2]])}" fill="#2a3650"/>`);
  let glints = '';
  const r = K.random(3);
  for (let i = 0; i < 60; i++) glints += `M${f1(r(wx0, wx1))} ${f1(hor + 6 + r() ** 1.5 * 150)}h${f1(r(10, 60))}`;
  pic.put(`<path d="${glints}" stroke="#d9b9a2" stroke-width="1.2" opacity=".28"/>`);
  const st = K.stage(cam, light).solid(...shades);
  const board = (k, a, b, axis = 0) => (p) => K.tint(a, b, ((Math.floor(p[axis] * k) * 7919 + 13) % 17) / 17);
  const timber = { color: board(7, '#8a5c3a', '#a06f48') };
  const oak = { color: board(6, '#8d6444', '#a27650') };
  // The back wall round its window, then the side walls, ceiling, floor.
  st.panel([1.0, 6.5, 0], [2.6, 0, 0], [0, 0, 2.8], timber, { step: 0.09, soft: 1.2 });
  st.panel([-3.6, 6.5, 0], [4.6, 0, 0], [0, 0, 0.6], timber, { step: 0.09, soft: 1.2 });
  st.panel([-3.6, 6.5, 2.45], [4.6, 0, 0], [0, 0, 0.35], timber, { step: 0.09, soft: 1.2 });
  st.panel([-3.6, 6.5, 0.6], [0.3, 0, 0], [0, 0, 1.85], timber, { step: 0.09, soft: 1.2 });
  st.also((p) => {
    // Window bars, and the lamps faint in the glass.
    const bar = (a, b, w) => p.put(`<path d="${path([cam(a), cam(b)], false)}" stroke="#2a1b12" stroke-width="${w}"/>`);
    for (const x of [-3.3, -1.87, -0.43, 1.0]) bar([x, 6.48, 0.6], [x, 6.48, 2.45], 7);
    bar([-3.3, 6.48, 0.6], [1, 6.48, 0.6], 8);
    bar([-3.3, 6.48, 2.45], [1, 6.48, 2.45], 7);
    for (const x of [-1.05, -0.2]) { const [gx, gy] = cam([x, 6.5, 1.72]); p.put(`<ellipse cx="${f1(gx)}" cy="${f1(gy)}" rx="22" ry="12" fill="#ffc27d" opacity=".4" ${p.blur(4)}/>`); }
  });
  st.panel([-3.6, -2, 0], [0, 8.5, 0], [0, 0, 2.8], { color: '#a48a70' }, { step: 0.16, soft: 4 });
  st.panel([3.6, 6.5, 0], [0, -8.5, 0], [0, 0, 2.8], { color: board(2.2, '#74492d', '#80532f', 1) }, { step: 0.14, soft: 2 });
  // The ceiling gets only what the table and the seat throw back up.
  const back = K.scene({ lights: [K.lamp([1.55, 3.3, 0.7], 0.9, '#ffb878', 1.7, { n: 16 }), K.lamp([-2.9, 5.7, 0.9], 0.5, '#ffb878', 0.5, { n: 10 })], sky: light.sky, rays: 8 });
  st.also((p) => K.panel(p, cam, [-3.6, 6.5, 2.8], [7.2, 0, 0], [0, -8.5, 0], (q, nn) => back.shade(q, nn, cam.toEye(q), { color: '#9a7350' }), { nu: 40, nv: 46, soft: 4 }));
  st.also((p) => { joints(p, cam, [-3.6, 6.5, 2.79], [7.2, 0, 0], [0, -8.5, 0], 0.3, '#2a180d', 0.55, 1.6); joints(p, cam, [1.0, 6.49, 0], [2.6, 0, 0], [0, 0, 2.8], 0.143, '#24140b', 0.5, 1.1); joints(p, cam, [3.59, 6.5, 0], [0, -8, 0], [0, 0, 2.8], 0.6, '#1d1009', 0.7, 1.6); });
  st.also((p, lit) => {
    // Oiled boards: they give back the window and the lamps.
    K.panel(p, cam, [-3.6, 6.5, 0], [0, -8.4, 0], [7.2, 0, 0], (q, nn) => {
      const v = cam.toEye(q);
      let c = lit.shade(q, nn, v, { ...oak, gloss: 0.05, rough: 0.16 });
      const d = [-v[0], -v[1], v[2]],
        t = (6.5 - q[1]) / d[1],
        at = add(q, mul(d, t));
      if (t > 0 && at[0] > -3.3 && at[0] < 1 && at[2] > 0.6 && at[2] < 2.45 && q[1] < 5.6) c = add(c, mul(lin('#7d93b8'), smooth(1.05, 0.5, at[0]) * smooth(-3.35, -2.7, at[0]) * smooth(2.5, 1.7, at[2]) * (0.07 + 0.42 * (1 - v[2]) ** 5)));
      return c;
    }, { nu: 84, nv: 70, soft: 3 });
    joints(p, cam, [-3.6, 6.5, 0.001], [7.2, 0, 0], [0, -8.4, 0], 0.167, '#1a0e07', 0.5, 1.1);
  });
  // The window seat, its cushion, the small lamp over it.
  st.block([-3.6, 5.7, 0], [1.0, 6.5, 0.44], { color: '#7d5233' }, { step: 0.1 });
  const cushion = (x0, x1, y0, y1, z, h, color, rz = 0, tilt = 0) => st.rings(K.place(K.slab(x1 - x0, y1 - y0, 0.09, [[0.05, 0], [0.012, 0.02], ...K.round(0.055, h, 6), [0.14, h + 0.012], [0.3, h + 0.016]], 6, 12), { at: [(x0 + x1) / 2, (y0 + y1) / 2, z], rz, rx: tilt }), { color }, { cap: true });
  cushion(-3.5, 0.92, 5.74, 6.42, 0.44, 0.12, '#b8a58c');
  pillow(st, [-3.0, 6.2, 0.78], 0.56, 0.44, '#9a573a', 0.1);
  pillow(st, [-2.5, 6.12, 0.75], 0.46, 0.38, '#cfc0a6', -0.12);
  pillow(st, [0.45, 6.2, 0.77], 0.54, 0.42, '#66757e', -0.08);
  st.also((p) => {
    const [x, y] = cam(read),
      [bx, by] = cam([-3.3, 6.45, 1.95]);
    p.put(`<path d="M${f1(bx)} ${f1(by)}Q${f1(x + 2)} ${f1(by - 14)} ${f1(x)} ${f1(y - 14)}" stroke="#2d1c12" stroke-width="3.4" fill="none"/><path d="M${f1(x - 9)} ${f1(y - 16)}h18l13 26h-44z" fill="${p.grad(0, y - 16, 0, y + 10, [[0, '#3a2114'], [1, '#b06a34']])}"/><ellipse cx="${f1(x)}" cy="${f1(y + 10)}" rx="22" ry="5" fill="#ffe6bd"/>`);
  });
  // Kitchen shelf on the right, a lit strip beneath.
  st.block([3.05, 3.2, 0], [3.6, 6.2, 0.92], { color: '#5e3b25' }, { step: 0.12 });
  st.block([3.0, 3.15, 0.92], [3.6, 6.25, 0.97], { color: '#b5aa9a', gloss: 0.05, rough: 0.2 }, { step: 0.12 });
  st.block([3.25, 3.2, 1.62], [3.6, 6.2, 1.67], { color: '#7d5233' }, { step: 0.12 });
  const pot = (x, y, z, prof, color) => st.rings(K.lathe(prof, [x, y, z], 30), { color, gloss: 0.04, rough: 0.3 }, { both: true });
  pot(3.42, 5.6, 1.67, [[0.07, 0], [0.1, 0.05], [0.1, 0.2], [0.06, 0.26], [0.05, 0.3]], '#c5b59d');
  pot(3.42, 5.15, 1.67, [[0.09, 0], [0.1, 0.02], [0.1, 0.15]], '#8f4f34');
  pot(3.42, 4.6, 1.67, [[0.05, 0], [0.12, 0.07], [0.14, 0.11]], '#d8c9ae');
  pot(3.42, 4.1, 1.67, [[0.07, 0], [0.09, 0.08], [0.08, 0.24], [0.04, 0.3], [0.045, 0.34]], '#6d7a78');
  // The table under the lamps, its stools.
  const stool = (x, y) => { for (const [a, b] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) st.rings(K.lathe([[0.02, 0], [0.018, 0.62]], [x + a, y + b, 0], 10), { color: '#6d452b' }); st.rings(K.lathe([[0.14, 0.6], [0.19, 0.62], [0.195, 0.65], [0.17, 0.67], [0.02, 0.665]], [x, y, 0], 36), { color: '#8d6040', gloss: 0.03, rough: 0.3 }); st.solid({ can: [[x, y, 0.6], 0.18, 0.06] }); };
  stool(1.05, 4.4);
  stool(2.05, 4.4);
  st.block([0.35, 2.75, 0], [0.45, 3.85, 0.86], { color: '#6b4429' }, { step: 0.1 });
  st.block([2.65, 2.75, 0], [2.75, 3.85, 0.86], { color: '#6b4429' }, { step: 0.1 });
  st.block([0.25, 2.65, 0.86], [2.85, 3.95, 0.92], { color: board(9, '#94643f', '#a8754b', 1), gloss: 0.045, rough: 0.2 }, { step: 0.06, soft: 1.4 });
  pot(1.62, 3.35, 0.92, [[0.08, 0], [0.17, 0.04], [0.25, 0.1], [0.27, 0.125], [0.255, 0.12], [0.16, 0.055]], '#cbb798');
  pot(0.82, 3.1, 0.92, [[0.035, 0], [0.045, 0.02], [0.046, 0.1], [0.041, 0.1]], '#d9cbb2');
  pot(2.3, 3.55, 0.92, [[0.05, 0], [0.085, 0.06], [0.09, 0.14], [0.04, 0.23], [0.035, 0.3], [0.045, 0.32]], '#8f4f34');
  stool(1.0, 2.15);
  stool(2.0, 2.15);
  // The lamps themselves.
  for (const [x, y, z] of lamps)
    st.also((p) => {
      const at = [x, y, z],
        [cx, cy] = cam([x, y, z - 0.02]),
        [tx, ty] = cam([x, y, 2.8]);
      p.put(`<path d="M${f1(tx)} ${f1(ty)}V${f1(cy - 20)}" stroke="#1c100a" stroke-width="2"/>`);
      const dome = K.lathe([[0.24, 0], [0.232, 0.05], [0.2, 0.11], [0.13, 0.17], [0.05, 0.195], [0.02, 0.24]], at, 56);
      p.put(K.paint(cam, K.loft(dome.slice(0, 2), { flip: true }), () => lin('#ffe2b4'), { both: true }));
      p.put(K.paint(cam, K.loft(dome), (q) => add(mul(lin('#8f5a40'), 0.2 + 0.12 * q.n[2]), mul(lin('#ff9c50'), 0.12 * smooth(0.12, 0, q.c[2] - z)))));
      p.put(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="210" fill="${p.glow(cx, cy, 210, [[0, '#ffbe78', 0.3], [0.35, '#ffa456', 0.1], [1, '#ffa456', 0]])}"/>`);
    });
  st.draw(pic);
  pic.lens = () => ({ bloom: [18, 0.42], grain: 0.045, vignette: [0.42, 800, 460] });
  return pic;
}

/** Morning: a window's worth of sun across a plaster wall, a bench, a
    branch in a jar and its shadow. */
function roomMorning() {
  const pic = K.picture('#d8c9b8');
  const cam = K.camera({ eye: [0.55, -3.3, 1.36], at: [0.16, 4, 1.12], fov: 35 });
  const toSun = norm([-0.72, -0.6, 0.235]);
  const light = {
    lights: [K.softbox(toSun, 0.022, 0.022, '#ffdcae', 4.4, { n: 16 }), K.lamp([-2.4, 1.2, 1.55], 0.8, '#fff0dc', 3.2, { n: 30 })],
    sky: flat('#a89f97', '#b7a08a'),
    rays: 44,
    reach: 3.5,
  };
  const st = K.stage(cam, light);
  // The wall with the window is on the left, mostly out of the picture;
  // its bars are what draw the light.
  const X = -3,
    [y0, y1, z0, z1] = [0.05, 2.35, 0.5, 2.5];
  const wall = (a, b) => st.solid({ box: [[X - 0.35, a[0], a[1]], [X, b[0], b[1]]] });
  wall([-6, -1], [y0, 4]);
  wall([y1, -1], [6, 4]);
  wall([y0, -1], [y1, z0]);
  wall([y0, z1], [y1, 4]);
  for (const y of [0.78, 1.55]) st.solid({ box: [[X - 0.09, y, z0], [X - 0.04, y + 0.055, z1]] });
  for (const z of [1.14, 1.8]) st.solid({ box: [[X - 0.09, y0, z], [X - 0.04, y1, z + 0.055]] });
  st.solid({ box: [[-3.4, -6, 2.9], [3.4, 6, 3.1]] });
  const plaster = { color: '#e4d6c5' };
  const oak = { color: (p) => K.tint('#b98f66', '#cba179', ((Math.floor((p[0] + 10) * 5.5) * 7919) % 17) / 17), gloss: 0.02, rough: 0.4, mirror: false };
  st.panel([X, 4, 0], [6.6, 0, 0], [0, 0, 2.9], plaster, { step: 0.09, soft: 3 });
  // Finer where the sun falls, to keep its edges.
  st.panel([-1.75, 3.999, 0], [2.7, 0, 0], [0, 0, 1.95], plaster, { step: 0.013, soft: 0.8 });
  st.panel([X, -3.2, 0], [0, 7.2, 0], [0, 0, 2.9], plaster, { step: 0.1, soft: 2 });
  st.also((p) => {
    // The window itself, bright, seen along the wall.
    const q = (y, z, x = X) => cam([x, y, z]);
    p.put(`<path d="${path([q(y0, z0), q(y1, z0), q(y1, z1), q(y0, z1)])}" fill="#fff6e2"/>`);
    for (const y of [0.78, 1.55]) p.put(`<path d="${path([q(y, z0), q(y, z1)], false)}" stroke="#a9937c" stroke-width="7"/>`);
    for (const z of [1.14, 1.8]) p.put(`<path d="${path([q(y0, z), q(y1, z)], false)}" stroke="#a9937c" stroke-width="7"/>`);
    p.put(`<path d="${path([q(y0, z0), q(y1, z0), q(y1, z1), q(y0, z1)])}" fill="none" stroke="#c4ad93" stroke-width="12"/>`);
  });
  st.panel([3.6, 4, 0], [0, -7.2, 0], [0, 0, 2.9], plaster, { step: 0.12, soft: 3 });
  st.panel([X, 4, 2.9], [6.6, 0, 0], [0, -7.2, 0], { color: '#e6dccf' }, { step: 0.16, soft: 3 });
  st.panel([X, 4, 0], [0, -7, 0], [6.6, 0, 0], oak, { step: 0.08, soft: 3 });
  st.panel([-2.6, 3.97, 0.001], [0, -2, 0], [3, 0, 0], oak, { step: 0.018, soft: 0.8 });
  st.also((p) => joints(p, cam, [X, 4, 0.001], [6.6, 0, 0], [0, -7, 0], 0.182, '#6a4526', 0.34, 1.1));
  st.block([X, 3.97, 0], [3.6, 4, 0.11], { color: '#ded0bf' }, { step: 0.1, shadow: false });
  // A low bench, a folded blanket, books, the jar.
  const wood = { color: '#a87a50', gloss: 0.04, rough: 0.25 };
  for (const x of [-0.95, 1.95]) st.block([x, 3.3, 0], [x + 0.07, 3.78, 0.4], wood, { step: 0.05 });
  st.block([-1.15, 3.26, 0.4], [2.25, 3.82, 0.47], wood, { step: 0.04, soft: 1.2 });
  const soft = (x, w, y, d, z, h, color, rz = 0) => { st.solid({ box: [[x - w / 2, y - d / 2, z], [x + w / 2, y + d / 2, z + h]] }); st.rings(K.place(K.slab(w, d, 0.05, [[0.03, 0], [0, 0.03], ...K.round(0.035, h, 5), [0.1, h + 0.006]], 5, 16), { at: [x, y, z], rz }), { color }, { cap: true }); };
  soft(1.5, 0.9, 3.54, 0.48, 0.47, 0.07, '#c67b56');
  soft(1.48, 0.86, 3.54, 0.46, 0.54, 0.06, '#d9bfa2');
  st.block([-0.35, 3.4, 0.47], [0.02, 3.68, 0.51], { color: '#5f6c78' }, { step: 0.04 });
  st.block([-0.32, 3.42, 0.51], [-0.02, 3.66, 0.545], { color: '#e3d5bd' }, { step: 0.04 });
  const jar = [0.55, 3.52, 0.47];
  st.solid({ can: [jar, 0.12, 0.26] }, { can: [add(jar, [0, 0, 0.26]), 0.055, 0.1] });
  // A branch: a stem and its twigs, each with leaves.
  const r = K.random(21);
  const twigs = [];
  const grow = (p, d, n, len) => {
    const pts = [p];
    for (let i = 0; i < n; i++) (d = norm(add(d, [r(-0.2, 0.2), r(-0.12, 0.12), r(-0.05, 0.14)])), (p = add(p, mul(d, len))), pts.push(p));
    twigs.push(pts);
    return pts;
  };
  const jarTop = add(jar, [0, 0, 0.34]);
  for (const [dx, n] of [[-0.55, 8], [0.12, 10], [0.62, 7]]) {
    const main = grow(jarTop, norm([dx, 0.05, 1]), n, 0.115);
    for (let i = 3; i < main.length; i += 2) grow(main[i], norm([dx + (i % 4 ? 0.9 : -0.9), r(-0.3, 0.2), 0.7]), 3, 0.08);
  }
  const leaves = twigs.flatMap((t) => t.slice(1).flatMap((p, i) => [-1, 1].map((s) => { const a = r(0.2, 1.1) * s + (t[1][0] - t[0][0]) * 3, l = r(0.075, 0.125); return { p, a, l, c: K.tint('#6e7a55', '#a3a273', r()) }; })));
  const sprig = (put, color) => {
    // The same branch, on the wall as shadow or in the room as itself.
    const w = cam([1, 3.5, 1])[0] - cam([0, 3.5, 1])[0];
    let d = '';
    for (const t of twigs) d += K.curve(t.map((p) => put(p)));
    const leaf = leaves.map(({ p, a, l, c }) => { const [x, y] = put(p), L = l * w; return `<path d="M0 0Q${f1(L * 0.5)} ${f1(-L * 0.24)} ${f1(L)} 0Q${f1(L * 0.5)} ${f1(L * 0.24)} 0 0z" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1((a * 180) / Math.PI - 90)})" fill="${color || c}"/>`; }).join('');
    return `<path d="${d}" stroke="${color || '#5d4a35'}" stroke-width="2.6" fill="none"/>${leaf}`;
  };
  st.also((p) => {
    const t = (q) => { const k = (4 - q[1]) / -toSun[1]; return cam(add(q, mul(toSun, -k))); };
    const sun = [[y0, z0], [y1, z0], [y1, z1], [y0, z1]].map(([y, z]) => t([X, y, z]));
    p.put(`<g ${p.clip(path(sun))}><g opacity=".4" ${p.soften(1.6)}>${sprig(t, '#6b4f3a')}</g></g>`);
  });
  st.rings(K.lathe([[0.075, 0], [0.105, 0.03], [0.125, 0.12], [0.115, 0.2], [0.06, 0.26], [0.05, 0.31], [0.062, 0.345], [0.05, 0.34]], jar, 56), { color: '#cfd0c8', gloss: 0.05, rough: 0.3 });
  st.also((p) => p.put(sprig(cam)));
  // A paper lantern, out of the sun.
  const lantern = [2.05, 2.9, 2.12];
  st.also((p) => { const [x, y] = cam(lantern), [, t] = cam([2.05, 2.9, 2.9]); p.put(`<path d="M${f1(x)} ${f1(t)}V${f1(y)}" stroke="#6b5642" stroke-width="1.6"/>`); });
  st.rings(K.lathe(range(41, (i) => { const a = (i / 40) * Math.PI * 0.94 - Math.PI * 0.47; return [0.33 * Math.cos(a) * (1 - 0.012 * (i % 2)), 0.29 * Math.sin(a)]; }), lantern, 64), { color: '#efe6d8', glow: '#33291f' });
  st.draw(pic);
  // Sun hanging in the air under the window.
  pic.put(`<rect width="${W}" height="${H}" fill="${pic.grad(0, 200, 900, 620, [[0, '#ffe2b8', 0.42], [0.55, '#ffd9a6', 0.1], [1, '#ffd9a6', 0]])}"/>`);
  pic.lens = () => ({ bloom: [22, 0.2], grain: 0.04, vignette: [0.26, 860, 450, '#4a3524'] });
  return pic;
}

/** An entrance hall: an arch lined in oak, warm light beyond it, a bench
    under the window. */
function entrance() {
  const pic = K.picture('#3a3338');
  const cam = K.camera({ eye: [0.75, -5.2, 1.5], at: [0.35, 2, 1.32], fov: 34 });
  const A = { x: -1.15, r: 0.82, z: 1.62, y0: 2, y1: 2.62 };
  const arch = (y, r = A.r, seg = 28) => [[A.x + r, y, 0], ...range(seg + 1, (i) => { const a = (i / seg) * Math.PI; return [A.x + r * Math.cos(a), y, A.z + r * Math.sin(a)]; }), [A.x - r, y, 0]];
  const light = {
    lights: [K.lamp([A.x + 0.05, 4.2, 2.05], 0.2, '#ffbf80', 7, { n: 40 }), K.softbox([0.55, -0.7, 0.75], 0.6, 0.5, '#c9c4d4', 0.5, { n: 14 }), K.softbox([0.25, 0.95, 0.25], 0.5, 0.4, '#8ba0c4', 0.12)],
    sky: flat('#75707e', '#57494a'),
    rays: 18,
    reach: 3.5,
  };
  const st = K.stage(cam, light);
  // The wall as blocks round the arch, so the light spills in its shape.
  const wallBox = (x0, x1, z0, z1) => st.solid({ id: 'wall', box: [[x0, A.y0, z0], [x1, A.y1, z1]] });
  wallBox(-6, A.x - A.r, -1, 4);
  wallBox(A.x + A.r, 1.05, -1, 4);
  wallBox(A.x - A.r, A.x + A.r, A.z + A.r, 4);
  range(9).forEach((i) => { const a = ((i + 0.5) / 18) * Math.PI, x = A.r * Math.cos(a), z = A.r * Math.sin(a), w = 0.075; wallBox(A.x + x, A.x + A.r, A.z + z, A.z + z + w * 2); wallBox(A.x - A.r, A.x - x, A.z + z, A.z + z + w * 2); });
  wallBox(1.05, 3.1, -1, 1.0);
  wallBox(1.05, 3.1, 2.25, 4);
  wallBox(3.1, 7, -1, 4);
  const plaster = { color: '#cdbfb2' };
  const oak = { color: (p) => K.tint('#93643f', '#a87449', ((Math.floor((p[0] + 9) * 6) * 7919) % 17) / 17), gloss: 0.04, rough: 0.2 };
  const joinery = { color: '#9c6a42', gloss: 0.04, rough: 0.28 };
  // Beyond the arch.
  st.panel([-4, 7, 0], [5, 0, 0], [0, 0, 3], { color: '#dcc6a8' }, { step: 0.12, soft: 4 });
  st.panel([-4, 7, 0.001], [0, -5, 0], [5, 0, 0], oak, { step: 0.11, soft: 3 });
  st.also((p) => joints(p, cam, [-5, 7, 0.002], [6, 0, 0], [0, -5, 0], 0.167, '#2a160c', 0.32, 1.1));
  st.block([-1.95, 6.3, 0], [-0.75, 6.8, 0.8], { color: '#7a5a44' }, { step: 0.08 });
  st.rings(K.lathe([[0.1, 0], [0.17, 0.08], [0.2, 0.24], [0.14, 0.4], [0.07, 0.48], [0.09, 0.54]], [-1.55, 6.5, 0.8], 36), { color: '#6f7d7c', gloss: 0.05, rough: 0.3 });
  st.also((p) => {
    // The hall's round lamp.
    const [x, y] = cam([A.x + 0.05, 4.2, 2.05]),
      [, t] = cam([A.x + 0.05, 4.2, 3.4]);
    p.put(`<path d="M${f1(x)} ${f1(t)}V${f1(y)}" stroke="#4a2f1d" stroke-width="2"/><circle cx="${f1(x)}" cy="${f1(y)}" r="27" fill="${p.glow(x - 4, y - 5, 32, [[0, '#fffaf0'], [0.6, '#ffe6bd'], [1, '#ffc583']])}"/>`);
  });
  // The front wall, cut by the arch and the window.
  const front = arch(A.y0).map(cam);
  const pane = [[1.05, 2, 1.0], [3.1, 2, 1.0], [3.1, 2, 2.25], [1.05, 2, 2.25]].map(cam);
  st.panel([-5, A.y0, 0], [11, 0, 0], [0, 0, 3.6], plaster, { step: 0.07, soft: 3, cut: path(front) + path(pane) });
  st.also((p) => {
    // Dusk through the window, its deep sill and bars.
    p.put(`<path d="${path(pane)}" fill="${p.grad(0, pane[2][1], 0, pane[0][1], [[0, '#4b5b7c'], [0.55, '#94909f'], [0.85, '#dab096'], [1, '#c9a08c']])}"/>`);
    const r = K.random(6);
    let d = '';
    for (let i = 0; i < 16; i++) d += fir(r, mix(pane[0][0], pane[1][0], (i + r()) / 16), pane[0][1] + 6, r(50, 125));
    p.put(`<g ${p.clip(path(pane))}><path d="${d}" fill="#3f4660" opacity=".85"/><path d="${path([pane[0], pane[3], add([...pane[3]], [26, 0, 0]), add([...pane[0]], [26, 0, 0])])}" fill="#7d5a42"/><path d="${path([pane[3], pane[2], add([...pane[2]], [0, 20, 0]), add([...pane[3]], [0, 20, 0])])}" fill="#54392a"/></g>`);
    const mid = (pane[0][0] + pane[1][0]) / 2 + 12;
    p.put(`<path d="M${f1(mid)} ${f1(pane[2][1])}V${f1(pane[0][1])}" stroke="#6d4a33" stroke-width="9"/>`, `<path d="${path(pane)}" fill="none" stroke="#8b5e3d" stroke-width="13" stroke-linejoin="round"/>`);
  });
  st.also((p, lit) => {
    // Oak lining the arch, and a slim frame round it.
    const a = arch(A.y0, A.r, 40),
      faces = [];
    for (let i = 0; i < a.length - 1; i++) {
      const long = i === 0 || i === a.length - 2 ? 24 : 1;
      for (let k = 0; k < long; k++) {
        const at = (s, t) => add(s, mul(sub(t, s), k / long)),
          at2 = (s, t) => add(s, mul(sub(t, s), (k + 1) / long));
        for (let j = 0; j < 5; j++) {
          const y = (q, v) => [q[0], mix(A.y0, A.y1, v), q[2]];
          const [q0, q1] = [at(a[i], a[i + 1]), at2(a[i], a[i + 1])];
          const P = [y(q0, j / 5), y(q1, j / 5), y(q1, (j + 1) / 5), y(q0, (j + 1) / 5)];
          const c = mul(P.reduce(add), 0.25);
          faces.push({ p: P, c, n: norm([A.x - c[0], 0, c[2] > A.z ? A.z - c[2] : 0]) });
        }
      }
    }
    p.put(K.paint(cam, faces, (q) => lit.shade(q.c, q.n, cam.toEye(q.c), { ...joinery, mirror: false }, 'wall')));
    const outer = arch(A.y0 - 0.02, A.r + 0.075, 40).map(cam),
      inner = arch(A.y0 - 0.02, A.r, 40).map(cam);
    p.put(`<path d="${path([...outer, ...inner.reverse()])}" fill="${p.grad(outer[0][0], 0, outer[outer.length - 1][0], 0, [[0, '#a8754b'], [1, '#7c5133']])}"/><path d="${path(outer, false)}" fill="none" stroke="#3a2417" stroke-width="1.5" opacity=".5"/>`);
  });
  st.panel([-3.6, 2, 0.001], [0, -3.8, 0], [8.4, 0, 0], oak, { step: 0.032, soft: 5 });
  st.also((p) => joints(p, cam, [-5, 2, 0.002], [11, 0, 0], [0, -7, 0], 0.167, '#2a160c', 0.32, 1.1));
  // The threshold belongs to the wall again.
  st.also((p) => { const [a, b] = [cam([-5, 2, 0]), cam([A.x - A.r - 0.075, 2, 0])], [c, d] = [cam([A.x + A.r + 0.075, 2, 0]), cam([6, 2, 0])]; for (const [q, s] of [[a, b], [c, d]]) p.put(`<path d="M${f1(q[0])} ${f1(q[1] - 9)}L${f1(s[0])} ${f1(s[1] - 9)}" stroke="#a5968a" stroke-width="18"/><path d="M${f1(q[0])} ${f1(q[1])}L${f1(s[0])} ${f1(s[1])}" stroke="#2b1a10" stroke-width="2.4" opacity=".6"/>`); });
  // The bench under the window, a cushion, a pair of baskets.
  st.block([0.95, 1.42, 0], [1.03, 1.98, 0.42], joinery, { step: 0.06 });
  st.block([3.12, 1.42, 0], [3.2, 1.98, 0.42], joinery, { step: 0.06 });
  const basket = (x) => { st.solid({ can: [[x, 1.72, 0], 0.2, 0.28] }); st.rings(K.lathe([[0.16, 0], [0.2, 0.1], [0.21, 0.22], [0.2, 0.28], [0.18, 0.28]], [x, 1.72, 0], 44), { color: (p) => (Math.floor(p[2] * 40) % 2 ? '#a1825b' : '#8b6d49') }); };
  basket(1.55);
  basket(2.15);
  st.block([0.88, 1.38, 0.42], [3.27, 2, 0.48], joinery, { step: 0.05, soft: 1.5 });
  const pad = (x, w, y, d, z, h, color) => st.rings(K.place(K.slab(w, d, 0.07, [[0.04, 0], [0.01, 0.02], ...K.round(0.045, h, 6), [0.14, h + 0.01]], 6, 14), { at: [x, y, z] }), { color }, { cap: true });
  pad(2.07, 2.3, 1.69, 0.56, 0.48, 0.09, '#a7a1ab');
  pillow(st, [1.32, 1.82, 0.78], 0.5, 0.42, '#b26a48', 0.12);
  pillow(st, [2.86, 1.84, 0.76], 0.46, 0.38, '#d8cbb7', -0.1);
  st.draw(pic);
  const [lx, ly] = cam([A.x + 0.05, 4.2, 2.05]);
  pic.put(`<circle cx="${f1(lx)}" cy="${f1(ly)}" r="430" fill="${pic.glow(lx, ly, 430, [[0, '#ffc07a', 0.3], [0.4, '#ffa85c', 0.1], [1, '#ffa85c', 0]])}"/>`);
  pic.lens = () => ({ bloom: [20, 0.3], grain: 0.045, vignette: [0.36, 780, 470, '#17111a'] });
  return pic;
}

/* ---------- systems ---------- */

/** An aisle of machines, small lights all the way down, a polished floor. */
function dataHall() {
  const pic = K.picture('#060f1d');
  const cam = K.camera({ eye: [0.32, -0.6, 1.5], at: [-0.1, 12, 1.32], fov: 50 });
  const X = 1.35,
    TOP = 2.55,
    FAR = 34;
  const strips = range(9, (i) => 1.4 + i * 3.6);
  const light = {
    lights: strips.map((y, i) => K.lamp([0, y, 3.1], 0.35, i % 4 === 2 ? '#e8b98a' : '#a9c6ee', 1.5, { n: 6 })),
    sky: flat('#0c1a2e', '#050b15'),
    rays: 6,
    reach: 2,
  };
  const haze = (c, y) => blend(c, lin('#1d3a5e'), 0.82 * smooth(3, FAR, y));
  const lit = K.scene(light);
  const metal = (p, n) => { const door = ((p[1] % 1.2) + 1.2) % 1.2; return haze(lit.shade(p, n, cam.toEye(p), { color: door < 0.05 ? '#0a1422' : '#24344b', gloss: 0.12, rough: 0.35 }), p[1]); };
  pic.all(pic.glow(W / 2 - 30, 430, 900, [[0, '#23436b'], [0.4, '#10233c'], [1, '#060f1d']], 620));
  K.panel(pic, cam, [-3.2, FAR, 3.4], [6.4, 0, 0], [0, -36, 0], (p, n) => haze(lit.shade(p, n, cam.toEye(p), { color: '#16243a' }), p[1]), { nu: 20, nv: 110, soft: 4 });
  // What stands above the floor, drawn twice: once as it is, once below it.
  const r = K.random(17);
  const dots = [];
  for (const s of [-1, 1])
    for (let c = 0; c < 28; c++) {
      const y0 = c * 1.2 + 0.06,
        busy = r(0.35, 1),
        warm = r() < 0.3;
      for (let u = 0; u < 22; u++) {
        const z = 0.18 + u * 0.105;
        if (r() > 0.92) continue;
        const n = Math.floor(r(2, 5) * busy + 1),
          y = y0 + (r() < 0.5 ? 0.09 : 0.62);
        for (let i = 0; i < n; i++) {
          const v = r();
          dots.push({ s, y: y + i * 0.062, z, w: 0.032, h: 0.017, c: v < (warm ? 0.55 : 0.16) ? '#ffb56b' : v < 0.72 ? '#a8cdf5' : '#e8f2ff', a: r(0.35, 1) });
        }
        // A drive's handle, a dull line.
        dots.push({ s, y: y0 + 0.07, z: z - 0.047, w: 0.98, h: 0.005, c: '#6d8db5', a: 0.24 });
      }
    }
  const lights = (flip) => {
    const by = {};
    for (const d of dots) {
      const x = d.s * X,
        z = flip ? -d.z : d.z,
        q = [[x, d.y, z], [x, d.y + d.w, z], [x, d.y + d.w, z + d.h], [x, d.y, z + d.h]].map(cam);
      if (q.some((p) => p[2] < 0.1)) continue;
      const far = smooth(2, FAR, d.y),
        k = `${d.c}|${(Math.round(d.a * (1 - far * 0.55) * 8) / 8).toFixed(3)}`;
      (by[k] ||= []).push(path(q));
    }
    return Object.entries(by).map(([k, v]) => { const [c, a] = k.split('|'); return `<path d="${v.join('')}" fill="${c}" opacity="${a}"/>`; }).join('');
  };
  for (const s of [-1, 1]) {
    K.panel(pic, cam, s < 0 ? [-X, 0, 0] : [X, FAR, 0], [0, s < 0 ? FAR : -FAR, 0], [0, 0, TOP], metal, { nu: 340, nv: 14, soft: 1 });
    K.panel(pic, cam, s < 0 ? [-3.2, 0, TOP] : [X, 0, TOP], [3.2 - X, 0, 0], [0, FAR, 0], (p) => haze(lin('#0c1828'), p[1]), { nu: 2, nv: 30, soft: 2 });
  }
  const bars = strips.map((y) => { const q = [[-0.16, y - 1.2, 3.38], [0.16, y - 1.2, 3.38], [0.16, y + 1.2, 3.38], [-0.16, y + 1.2, 3.38]]; return { y, q }; });
  bars.forEach(({ q }, i) => { const p = K.nearClip(cam, q).map(cam); if (p.length > 2) pic.put(`<path d="${path(p)}" fill="${i % 4 === 2 ? '#ffe2bd' : '#eaf3ff'}"/>`); });
  pic.put(lights(false));
  K.panel(pic, cam, [-X, 0, 0], [2 * X, 0, 0], [0, FAR, 0], (p) => {
    // The floor: dark, with each strip of light laid along it.
    const v = cam.toEye(p),
      f = 0.05 + 0.6 * (1 - v[2]) ** 4;
    let c = times(lin('#101d30'), lit.light(p, [0, 0, 1]));
    const d = [-v[0], -v[1], v[2]],
      t = 3.38 / d[2],
      x = p[0] + d[0] * t,
      y = p[1] + d[1] * t;
    const on = smooth(0.3, 0.08, Math.abs(x)) * Math.max(0, ...strips.map((s) => smooth(1.45, 1.05, Math.abs(y - s))));
    c = add(c, mul(lin('#dbe8fb'), on * f * 1.5));
    return haze(add(c, mul(lin('#1a3353'), f * 0.7)), p[1]);
  }, { nu: 26, nv: 260, soft: 2.5 });
  const edge = K.nearClip(cam, [[-X, 0, 0], [X, 0, 0], [X, FAR, 0], [-X, FAR, 0]]).map(cam);
  pic.put(`<g ${pic.clip(path(edge))}><g opacity=".5" ${pic.soften(3.4, 1.6)}>${lights(true)}</g></g>`);
  const [ex, ey] = cam([0, FAR, 1.4]);
  pic.put(`<ellipse cx="${f1(ex)}" cy="${f1(ey)}" rx="430" ry="300" fill="${pic.glow(ex, ey, 430, [[0, '#ffd9ad', 0.62], [0.12, '#c9b7a5', 0.4], [0.4, '#4d78ab', 0.16], [1, '#4d78ab', 0]], 300)}"/>`);
  pic.lens = () => ({ bloom: [12, 0.6], grain: 0.04, vignette: [0.5, 780, 430, '#02060d'] });
  return pic;
}

/** A city from above its roofs at dusk, one long street running at the
    light. */
function cityDusk() {
  const pic = K.picture('#59607a');
  const cam = K.camera({ eye: [2.2, -9, 11.5], at: [0.2, 40, 4.2], fov: 38, cy: 405 });
  const HOR = cam([0, 4000, 0])[1];
  pic.all(pic.grad(0, 0, 0, HOR + 40, [[0, '#2f4260'], [0.4, '#66758f'], [0.7, '#c49e8f'], [0.9, '#f0b57f'], [1, '#f9cf96']]));
  const [sx, sy] = cam([0.2, 4000, 60]);
  pic.put(`<ellipse cx="${f1(sx)}" cy="${f1(sy)}" rx="760" ry="260" fill="${pic.glow(sx, sy, 760, [[0, '#ffe0a8', 0.9], [0.3, '#ffc383', 0.4], [1, '#ffc383', 0]], 260)}"/>`);
  const r = K.random(33);
  for (let i = 0; i < 14; i++) { const y = r(30, 230); pic.put(`<ellipse cx="${f1(r(0, W))}" cy="${f1(y)}" rx="${f1(r(160, 520))}" ry="${f1(r(3, 9))}" fill="${K.tint('#41526f', '#f0b28a', smooth(20, 230, y))}" opacity=".4" ${pic.blur(7)}/>`); }
  const air = lin('#e2aa86'),
    dusk = lin('#5a6580');
  const fog = (c, y) => blend(c, blend(dusk, air, smooth(30, 130, y)), 0.96 * (1 - Math.exp(-Math.max(0, y - 6) / 62)));
  // The ground between the blocks, the street alight.
  K.floor(pic, cam, (p) => {
    const street = Math.exp(-((p[0] / 0.62) ** 2)),
      cross = Math.exp(-(((((p[1] + 400) % 9) - 4.5) / 0.4) ** 2)) * 0.35;
    return fog(add(lin('#1b2233'), mul(lin('#ffb468'), 0.36 * street + 0.4 * cross)), p[1]);
  }, { cell: 6, soft: 2, top: HOR - 6 });
  // Cars, both ways, thinning into the haze.
  for (const [lane, color] of [[-0.3, '#fff0cf'], [-0.12, '#ffe2ad'], [0.14, '#ff9a62'], [0.32, '#ff8a55']]) {
    let d = '';
    for (let y = -6; y < 130; y += r(0.25, 1.5)) { const [a, b] = [cam([lane, y, 0.08]), cam([lane + 0.09, y, 0.08])]; if (a[2] > 0.3) for (const q of [a, b]) { const w = clamp(26 / q[2], 0.5, 3.2); d += `M${f1(q[0] - w)} ${f1(q[1])}a${f1(w)} ${f1(w)} 0 1 0 ${f1(2 * w)} 0a${f1(w)} ${f1(w)} 0 1 0 ${f1(-2 * w)} 0`; } }
    pic.put(`<path d="${d}" fill="${color}" opacity=".85"/>`);
  }
  const blocks = [];
  for (let gy = 0; gy < 34; gy++)
    for (let gx = -30; gx <= 30; gx++) {
      const y = gy * 4.5 + (gy % 2 ? 0.2 : 0),
        x = gx * 3.1 + (gx < 0 ? -0.05 : 0.05) + Math.sign(gx || 1) * 0.0;
      if (gx === 0 || Math.abs(x) > 6 + y * 0.62) continue;
      const tall = r() < 0.16 ? r(6.5, 13.5) : r(1.6, 6.2),
        near = smooth(4, 24, y);
      const h = tall * (0.45 + 0.55 * near) * (Math.abs(gx) === 1 && y < 20 ? 0.62 : 1);
      blocks.push({ x0: x - 1.25 + r(0, 0.25), x1: x + 1.25 - r(0, 0.25), y0: y, y1: y + r(2.7, 3.7), h, tone: r(), lit: r(0.12, 0.55), seed: r(1, 1e6) | 0 });
    }
  blocks.sort((a, b) => b.y0 - a.y0 || Math.abs(b.x0) - Math.abs(a.x0));
  const stone = (t) => K.tint('#3b4259', '#6a6272', t);
  for (const b of blocks) {
    const q = K.random(b.seed);
    const quad = (pts, c) => { const s = pts.map(cam); if (s.some((p) => p[2] < 0.3)) return; pic.put(`<path d="${path(s)}" fill="${c}" stroke="${typeof c === 'string' && c[0] === '#' ? c : 'none'}" stroke-width=".6"/>`); };
    const base = lin(stone(b.tone)),
      side = b.x0 > 0.3 ? b.x0 : b.x1,
      towards = Math.abs(side) < 8;
    const mid = (b.y0 + b.y1) / 2;
    const wall = (pts, k, y) => {
      const s = pts.map(cam);
      if (s.some((p) => p[2] < 0.3)) return;
      // Darker towards the street, where the haze is thin.
      const top = Math.min(...s.map((p) => p[1])),
        foot = Math.max(...s.map((p) => p[1]));
      pic.put(`<path d="${path(s)}" fill="${pic.grad(0, top, 0, foot, [[0, K.hex(fog(mul(base, k), y))], [1, K.hex(fog(mul(base, k * 0.62), y))]])}"/>`);
    };
    wall([[b.x0, b.y0, 0], [b.x1, b.y0, 0], [b.x1, b.y0, b.h], [b.x0, b.y0, b.h]], 0.5, b.y0);
    // The side on the street takes the low sun.
    wall([[side, b.y0, 0], [side, b.y1, 0], [side, b.y1, b.h], [side, b.y0, b.h]], towards ? 1.5 : 1.05, mid);
    quad([[b.x0, b.y0, b.h], [b.x1, b.y0, b.h], [b.x1, b.y1, b.h], [b.x0, b.y1, b.h]], K.hex(fog(mul(blend(base, lin('#c99a80'), 0.35), 0.95), mid)));
    // Something on the roof.
    if (b.h > cam.eye[2] * 0.2 && q() < 0.75 && b.y0 < 60) {
      const w = q(0.3, 0.8),
        x = mix(b.x0 + 0.2, b.x1 - 1, q()),
        y = b.y0 + q(0.3, 1),
        z = b.h,
        t = z + q(0.18, 0.5);
      quad([[x, y, z], [x + w, y, z], [x + w, y, t], [x, y, t]], K.hex(fog(mul(base, 0.42), y)));
      quad([[x, y, t], [x + w, y, t], [x + w, y + w, t], [x, y + w, t]], K.hex(fog(mul(blend(base, lin('#c99a80'), 0.4), 1.05), y)));
    }
    if (b.h > 8 && b.y0 > 14) { const [mx, my] = cam([(b.x0 + b.x1) / 2, mid, b.h]), [, ty] = cam([(b.x0 + b.x1) / 2, mid, b.h + 1.5]); pic.put(`<path d="M${f1(mx)} ${f1(my)}V${f1(ty)}" stroke="${K.hex(fog(mul(base, 0.6), mid))}" stroke-width="1.6"/>`); }
    // Windows, floor by floor, some of them lit.
    if (b.y0 > 95) continue;
    const by = {};
    const cell = (pts, on) => { const s = pts.map(cam); if (s.some((p) => p[2] < 0.3 || p[0] < -20 || p[0] > W + 20 || p[1] > H + 20)) return; const c = on ? K.hex(fog(mul(lin(q() < 0.75 ? '#ffc47c' : '#ffe6bd'), q(0.45, 1.1)), b.y0 * 0.55)) : K.hex(fog(mul(base, 0.28), b.y0)); (by[c] ||= []).push(path(s)); };
    const fl = 0.3;
    for (let z = 0.3; z < b.h - 0.2; z += fl) {
      const row = q() < 0.18 ? 0.85 : b.lit;
      for (let x = b.x0 + 0.13; x < b.x1 - 0.2; x += 0.235) cell([[x, b.y0, z], [x + 0.13, b.y0, z], [x + 0.13, b.y0, z + 0.17], [x, b.y0, z + 0.17]], q() < row);
      if (b.y0 < 60) for (let y = b.y0 + 0.14; y < b.y1 - 0.22; y += 0.27) cell([[side, y, z], [side, y + 0.15, z], [side, y + 0.15, z + 0.17], [side, y, z + 0.17]], q() < row * 0.75);
    }
    pic.put(Object.entries(by).map(([c, d]) => `<path d="${d.join('')}" fill="${c}"/>`).join(''));
  }
  pic.put(`<ellipse cx="${f1(sx)}" cy="${f1(HOR + 24)}" rx="900" ry="90" fill="${pic.glow(sx, HOR + 24, 900, [[0, '#ffd6a0', 0.55], [1, '#ffd6a0', 0]], 90)}"/>`);
  pic.lens = () => ({ bloom: [12, 0.42], grain: 0.045, vignette: [0.42, 800, 380, '#0c1322'] });
  return pic;
}

export const pictures = {
  'lake-house': lakeHouse,
  ridges,
  'room-evening': roomEvening,
  'room-morning': roomMorning,
  entrance,
  'data-hall': dataHall,
  'city-dusk': cityDusk,
};
