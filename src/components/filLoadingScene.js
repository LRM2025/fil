/* The drawing behind FilLoading.jsx, kept apart from React so tests can
   draw it on a stand-in canvas. */

export const GOLD = [232, 180, 106],
  PINK = [229, 143, 174],
  BLUE = [169, 180, 240],
  CREAM = [243, 226, 200],
  HOT = [255, 227, 176];
// Amber and cream, as the splash reads, with rose and lavender among them,
// more of those the further out a thread lies.
const colorOf = (r, out) =>
  r < (out ? 0.3 : 0.48)
    ? GOLD
    : r < (out ? 0.58 : 0.82)
      ? CREAM
      : r < (out ? 0.82 : 0.93)
        ? PINK
        : BLUE;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a.toFixed(3)})`;
// When the threads have grown in, and how often a pull arrives after.
const ARRIVE = 0.6,
  BEAT = 1.6;

/** The splash's strands: `cords` of three plies, `loose` single ones and a
    few `strays` out wide, from a seeded random, so every opening looks the
    same. Each side of the mark is its own draw. */
export function strandsOf(cords, loose, strays) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sign = () => (rnd() < 0.5 ? -1 : 1);
  const out = [];
  for (let c = 0; c < cords + loose + strays; c++) {
    const cord = c < cords,
      stray = c >= cords + loose;
    const near = !stray && rnd() < 0.12;
    // Packed near the horizon, thinning outward; strays far out and faint.
    const y = () =>
      sign() *
      (stray ? 0.6 + 0.4 * rnd() : 0.02 + 0.75 * Math.pow(rnd(), 1.6)) *
      (near ? 1.1 : 1);
    const base = {
      y: [y(), y()],
      // Some end before the edge of the window, and the right side is a
      // little sparser.
      end: [0.8 + 0.12 * rnd(), rnd() < 0.15 ? 0 : 0.8 + 0.12 * rnd()],
      bow: [rnd() * 2 - 1, rnd() * 2 - 1],
      phase: rnd() * Math.PI * 2,
      speed: 0.3 + rnd() * 0.5,
      amp: 0.004 + rnd() * 0.02,
      freq: 1 + rnd() * 2.2,
      twist: (8 + rnd() * 10) * sign(),
      radius: 0.006 + rnd() * 0.01,
      color: rnd(),
      near,
    };
    const n = cord && !near ? 3 : 1;
    for (let k = 0; k < n; k++) {
      const g = rnd();
      out.push({
        ...base,
        angle: (k / n) * Math.PI * 2,
        radius: n > 1 ? base.radius : 0,
        // Nearer the eye they're out of focus: wide and faint, for depth.
        width: near
          ? 2.4 + rnd() * 2.4
          : (0.55 + rnd() * 0.5) * (cord ? 1 : 0.8),
        color: colorOf(
          rnd() < 0.8 ? base.color : rnd(),
          Math.abs(base.y[0]) + Math.abs(base.y[1]) > 0.6,
        ),
        // Most are faint and a few bright, so they read in layers; the
        // outer ones dimmest.
        bright: near ? 0.1 : 0.25 + 0.75 * Math.pow((g * 13.73) % 1, 3),
        // A glint on each side runs in toward the mark, each at its own
        // pace and with its own rest between.
        glint: [g, (g * 7.31) % 1],
        pace: 0.75 + 0.75 * ((g * 3.17) % 1),
        rest: 0.8 + 2 * ((g * 5.03) % 1),
      });
    }
  }
  return out;
}
// Dimmer the further a thread leans from the horizon, so the fan has no
// hard edge.
const weight = (y) => 0.08 + 0.92 * (1 - Math.min(1, Math.abs(y)));

// Embers, orange and small, rising slowly round the threads, and motes of
// dust caught in the smoke's light, twinkling.
const EMBERS = Array.from({ length: 22 }, (_, i) => {
  const r = (n) =>
    (((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1;
  return {
    x: (r(1) * 2 - 1) * 0.92,
    y: r(2) * 2 - 1,
    s: 0.7 + r(3) * 0.5,
    v: 0.03 + r(4) * 0.05,
    p: r(5),
    f: r(6) * 6.28,
    peak: 0.5 + 0.35 * r(8),
  };
});
const MOTES = Array.from({ length: 36 }, (_, i) => {
  const r = (n) =>
    (((Math.sin(i * 39.346 + n * 11.135) * 24634.6345) % 1) + 1) % 1;
  return {
    x: (0.4 + 0.55 * r(1)) * (r(2) < 0.5 ? -1 : 1),
    y: (r(3) * 2 - 1) * 0.9,
    s: 0.35 + r(4) * 0.35,
    f: r(5) * 6.28,
    peak: 0.25 + 0.25 * r(6),
  };
});

// The brighter glints: seven of them, alternating sides, each taking about
// a second and a half to glide in (some 500 px a second), with long tails.
const GLINTS = Array.from({ length: 7 }, (_, i) => {
  const dur = 1.3 + 0.4 * ((i * 0.37) % 1),
    run = (t) => t / dur + i / 7;
  return {
    side: i & 1,
    tail: 110 + 50 * ((i * 0.61) % 1),
    at: (t) => run(t) % 1,
    pick: (t) =>
      Math.abs(Math.sin(Math.floor(run(t)) * 91.7 + i * 37.3) * 43758.5453) % 1,
  };
});
// How much the glints arriving at the mark just now light it.
const arriving = (t) =>
  GLINTS.reduce((sum, g) => sum + Math.exp(-(((1 - g.at(t)) / 0.05) ** 2)), 0);

/** A soft round glow in `color`, drawn once and stamped where light gathers. */
export function glowOf([r, g, b], core = [255, 246, 230]) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, rgba(core, 1));
  grad.addColorStop(0.16, rgba([r, g, b], 0.55));
  grad.addColorStop(0.5, rgba([r, g, b], 0.12));
  grad.addColorStop(1, rgba([r, g, b], 0));
  x.fillStyle = grad;
  x.fillRect(0, 0, 64, 64);
  return c;
}

/** Smoke: noise warped by itself twice, so it billows and curls, with finer
    wisps torn off it, denser low down. The splash's is lit by the hall behind
    it; here two soft lights stand in, strong to the right and faint to the
    left, and none behind the mark. Drawn once, small, and stretched where it
    drifts. */
export function smokeOf() {
  const W = 128,
    H = 80,
    G = 64;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lattice = Array.from({ length: G * G }, rnd);
  const at = (i, j) => lattice[(i & (G - 1)) + (j & (G - 1)) * G];
  const noise = (u, v) => {
    const i = Math.floor(u),
      j = Math.floor(v),
      fu = u - i,
      fv = v - j,
      su = fu * fu * (3 - 2 * fu),
      sv = fv * fv * (3 - 2 * fv);
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * su;
    const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
    return top + (bottom - top) * sv;
  };
  // Octaves turned against each other, so no grid shows.
  const fbm = (u, v) => {
    let n = 0,
      a = 0.5;
    for (let o = 0; o < 4; o++, a /= 2) {
      n += a * noise(u, v);
      const nu = 1.6 * u - 1.2 * v + 3.1;
      v = 1.2 * u + 1.6 * v + 3.1;
      u = nu;
    }
    return n / 0.94;
  };
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const img = x.createImageData(W, H);
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const u = px / W,
        v = py / H,
        pu = u * 4.2,
        pv = v * 2;
      const qu = fbm(pu, pv),
        qv = fbm(pu + 5.2, pv + 1.3);
      const ru = fbm(pu + 3.5 * qu + 1.7, pv + 3.5 * qv + 9.2),
        rv = fbm(pu + 3.5 * qu + 8.3, pv + 3.5 * qv + 2.8);
      let dens = smooth(0.32, 0.78, fbm(pu + 3.2 * ru, pv + 3.2 * rv));
      dens *=
        smooth(0.25, 0.75, fbm(pu * 4 + 2.8 * ru, pv * 4 + 2.8 * rv)) * 0.9 +
        0.35;
      dens *= 0.5 + 0.7 * smooth(0, 1.05, v);
      const light =
        0.85 * Math.exp(-(((u - 0.73) / 0.2) ** 2) - ((v - 0.5) / 0.3) ** 2) +
        0.7 * Math.exp(-(((u - 0.27) / 0.2) ** 2) - ((v - 0.53) / 0.3) ** 2);
      // A low band behind the threads, thinning toward the mark and away
      // from the horizon, and none at its own edges, so it never shows
      // where it ends.
      const shown =
        dens *
        (0.1 + light) *
        smooth(0.07, 0.24, Math.abs(u - 0.5)) *
        (0.3 + 0.7 * Math.exp(-(((v - 0.5) / 0.24) ** 2))) *
        smooth(0, 0.2, v) *
        smooth(1, 0.8, v) *
        smooth(0, 0.08, u) *
        smooth(1, 0.92, u);
      const k = (py * W + px) * 4;
      img.data[k] = 124 + 24 * light;
      img.data[k + 1] = 128 + 26 * light;
      img.data[k + 2] = 196 + 26 * light;
      img.data[k + 3] = 255 * Math.min(1, shown);
    }
  x.putImageData(img, 0, 0);
  return c;
}

/** Fine noise over everything, so the glows' gradients don't band. */
export function grainOf() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const img = x.createImageData(128, 128);
  for (let k = 0; k < img.data.length; k += 4) {
    const v = Math.random() * 5;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
    img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c.toDataURL();
}

/** Where everything sits for a window `w` × `h` with the mark's radius
    `R`: the fans' reach and spread, and each thread's path (`yAt`), which
    holds still so the threads can be drawn once. */
export function geometryOf(w, h, R) {
  // None while the window has no size (a hidden browser pane opening the
  // studio): every reach and fade below is measured against it.
  if (!(w > 0 && h > 0)) return null;
  const cx = w / 2,
    cy = h / 2;
  // A little wider than the window, so the threads come in from beyond it.
  const span = w * 0.54;
  // About ±22° at the window's edge, never taller than the window; on a
  // phone held upright, a fifth of its height each way.
  const spread = h > w ? h * 0.18 : Math.min(h * 0.42, span * 0.4);
  // The fans aren't twins: the left a little wider, each with its own sweep.
  const wide = [1, 0.78],
    sweep = [0.05, -0.035];
  // The threads run in behind the mark; they're dimmer where they crowd
  // together beside it, so the mark stays the brightest thing there.
  const core = (R * 0.5) / span,
    solid = (R * 1.05) / span,
    crowd = (ax) => 0.55 + 0.45 * smooth(R * 0.9, R * 2.4, ax * span);
  // Where they land: spread over the mark's side faces, not at one point.
  const land = Math.min(0.35, (R * 0.85) / spread);
  // Fewer turns and waves on a narrow window, where the threads are short.
  const calm = Math.min(1, Math.max(0.35, w / 1200));
  const yAt = (s, ax, side) => {
    const u = ax * (side ? 1 : -1) * calm;
    let y =
      s.y[side] * wide[side] * (land + (1 - land) * ax * (0.6 + 0.4 * ax)) +
      s.bow[side] * 0.14 * ax * (1 - ax) +
      sweep[side] * ax * ax;
    y +=
      s.amp *
      calm *
      (0.15 + 0.85 * ax) *
      (Math.sin(u * s.freq * 3 + s.phase) +
        0.45 * Math.sin(u * s.freq * 7 - s.phase * 1.7));
    y += s.radius * (0.3 + ax) * Math.cos(s.angle + u * s.twist);
    return cy + y * spread;
  };
  // How much of a thread shows at `ax` (0 at the mark, 1 at the edge).
  const shown = (s, side, ax, y) => {
    const end = s.end[side];
    return (
      smooth(core, solid, ax) *
      crowd(ax) *
      (1 - 0.3 * smooth(0.66, 1, ax)) *
      smooth(end, end - 0.24, ax) *
      smooth(h * 0.5, h * 0.4, Math.abs(y - cy))
    );
  };
  return { cx, cy, span, spread, core, yAt, shown };
}

/** The threads, drawn once into their own canvas (`lctx`, already scaled
    for the screen), which every frame then stamps: drawing them afresh
    each frame kept a fifth of a fast computer's time, and half a phone's,
    from the studio loading behind. */
export function paintThreads(lctx, w, h, scene, geo) {
  lctx.clearRect(0, 0, w, h);
  if (!geo) return;
  const { strands } = scene;
  const { cx, span, core, yAt, shown } = geo;
  const solid = core * 2.1;
  lctx.globalCompositeOperation = 'lighter';
  lctx.lineCap = 'round';
  // Up to the edge only: in a window hardly wider than the mark, the mark
  // reaches past it, where a gradient takes no stops.
  const stops = [
    core,
    (core + solid) / 2,
    solid,
    0.3,
    0.45,
    0.6,
    0.75,
    0.88,
    1,
  ].filter((ax) => ax <= 1);
  const seg = Math.max(28, Math.min(72, Math.round(w / 20)));
  for (const s of strands) {
    const grad = lctx.createLinearGradient(cx - span, 0, cx + span, 0);
    for (let side = 0; side < 2; side++) {
      const fade = s.bright * 0.6 * weight(s.y[side]);
      for (const ax of stops) {
        // White-gold and brighter toward the mark, the thread's own colour
        // toward its tips.
        const k = smooth(0.06, 0.5, ax),
          col = [
            HOT[0] + (s.color[0] - HOT[0]) * k,
            HOT[1] + (s.color[1] - HOT[1]) * k,
            HOT[2] + (s.color[2] - HOT[2]) * k,
          ].map(Math.round);
        grad.addColorStop(
          (1 + (side ? 1 : -1) * ax) / 2,
          rgba(
            col,
            Math.min(
              1,
              fade *
                (1 + 0.45 * (1 - smooth(0.05, 0.35, ax))) *
                shown(s, side, ax, yAt(s, ax, side)),
            ),
          ),
        );
      }
    }
    lctx.beginPath();
    for (let side = 0; side < 2; side++)
      for (let j = 0; j <= seg; j++) {
        const ax = core + (1 - core) * (j / seg);
        const x = cx + (side ? 1 : -1) * ax * span,
          y = yAt(s, ax, side);
        if (j) lctx.lineTo(x, y);
        else lctx.moveTo(x, y);
      }
    lctx.strokeStyle = grad;
    lctx.lineWidth = s.width;
    lctx.stroke();
  }
  lctx.globalCompositeOperation = 'source-over';
}

/** One frame at `t` seconds. Returns the mark's breath and flare, and how
    long since the last pull arrived. */
export function draw(ctx, w, h, t, scene) {
  const { strands, still, smoke, glow, ember, R } = scene;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, h);
  const big = Math.max(w, h);
  // The mark's light is up at once.
  const lit = still ? 1 : smooth(0, 0.15, t);
  const breath = still ? 0 : Math.sin(t * 1.35);
  const { cx, cy } = scene.geo;
  const hb = still ? 1 : 0.85 + 0.15 * Math.sin((t * Math.PI * 2) / 2.4);
  // Pulls arrive at the mark as the threads finish growing in, then every
  // BEAT seconds; each runs in from the edges over the second before.
  const since = still ? -1 : t - ARRIVE,
    local = since < 0 ? -1 : since % BEAT;
  const pull =
    local >= BEAT - 0.95 ? Math.pow((local - (BEAT - 0.95)) / 0.95, 1.6) : -1;
  const flare =
    local < 0
      ? 0
      : local >= BEAT - 0.12
        ? Math.exp(-(((BEAT - local) / 0.08) ** 2))
        : Math.exp(-local / 0.45);

  // Smoke, drifting (a slow round every twenty seconds or so), in two
  // layers that pass each other; there faintly from the first frame.
  if (smoke) {
    const k = still ? 1 : 0.4 + 0.6 * smooth(0, 0.8, t),
      a = (t * Math.PI * 2) / 20,
      // No taller than its own shape allows, so a phone gets a band of it
      // round the threads rather than stretched curtains.
      sh = Math.min(Math.max(h, w * 0.7) * 1.25, w * 1.05);
    // Half as strong on a phone, where it sits nearer the threads.
    const amt = w < 640 ? 0.5 : 1;
    ctx.globalAlpha = 0.6 * k * amt;
    ctx.drawImage(
      smoke,
      -w * 0.1 + Math.sin(a) * w * 0.04,
      cy - sh / 2 + Math.cos(a) * h * 0.02,
      w * 1.2,
      sh,
    );
    ctx.globalAlpha = 0.25 * k * amt;
    ctx.drawImage(
      smoke,
      -w * 0.25 - Math.sin(a * 0.7) * w * 0.05,
      cy - sh * 0.62,
      w * 1.5,
      sh * 1.24,
    );
    ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = 'lighter';
  // A warm amber haze behind the left-hand threads, as on the splash.
  ctx.save();
  ctx.translate(cx - w * 0.28, cy + h * 0.04);
  ctx.scale(1, 0.55);
  const hr = w * 0.32;
  let g = ctx.createRadialGradient(0, 0, 0, 0, 0, hr);
  g.addColorStop(0, `rgba(120,70,30,${(0.06 * lit).toFixed(3)})`);
  g.addColorStop(1, 'rgba(120,70,30,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-hr, -hr, hr * 2, hr * 2);
  ctx.restore();
  // The mark's halo, and a long low flare through it, as a lens would.
  const haloR = R * (2.6 + 0.08 * breath + 0.15 * flare);
  const ha =
    (0.3 * hb +
      0.06 * flare +
      (still || t < 0.4 ? 0 : 0.04 * Math.min(1, arriving(t)))) *
    lit;
  g = ctx.createRadialGradient(cx, cy, 0, cx, cy, haloR);
  // Falling away like a gaussian, so it never shows an edge.
  g.addColorStop(0, `rgba(255,232,196,${ha.toFixed(3)})`);
  g.addColorStop(0.25, `rgba(255,226,176,${(ha * 0.6).toFixed(3)})`);
  g.addColorStop(0.5, `rgba(255,214,150,${(ha * 0.22).toFixed(3)})`);
  g.addColorStop(0.75, `rgba(255,205,140,${(ha * 0.05).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,205,140,0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - haloR, cy - haloR, haloR * 2, haloR * 2);
  // A wide, faint warmth round it.
  g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.38);
  g.addColorStop(0, `rgba(42,29,20,${(0.38 * lit).toFixed(3)})`);
  g.addColorStop(1, 'rgba(42,29,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Faint rays round it, turning slowly, as in the splash's window.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.04);
  ctx.lineWidth = 1;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + (i % 3) * 0.13,
      r0 = R * 1.05,
      r1 = R * (1.9 + (i % 4) * 0.2);
    g = ctx.createLinearGradient(
      Math.cos(a) * r0,
      Math.sin(a) * r0,
      Math.cos(a) * r1,
      Math.sin(a) * r1,
    );
    g.addColorStop(0, `rgba(255,214,160,${(0.09 * lit * hb).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,214,160,0)');
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, 0.045);
  const fr = w * 0.34;
  g = ctx.createRadialGradient(0, 0, 0, 0, 0, fr);
  g.addColorStop(
    0,
    `rgba(255,226,186,${((0.09 + 0.03 * flare) * lit).toFixed(3)})`,
  );
  g.addColorStop(1, 'rgba(255,226,186,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-fr, -fr, fr * 2, fr * 2);
  ctx.restore();

  const { span, spread, core, yAt, shown: lie } = scene.geo;
  const come = still ? 1 : 0.6 + 0.4 * smooth(0, 0.35, t);
  const shown = (s, side, ax, y) => come * lie(s, side, ax, y);
  // The threads, stamped from their own canvas, breathing a little; then
  // every BEAT seconds a wave of light runs in along them: a strip of them
  // copied into a small canvas, faded at its edges, and laid on again.
  ctx.globalAlpha = come * (still ? 1 : 0.9 + 0.1 * Math.sin(t * 1.3));
  ctx.drawImage(scene.layer, 0, 0, w, h);
  ctx.globalAlpha = 1;
  if (pull >= 0) {
    const { wave, dpr } = scene,
      wctx = wave.getContext('2d'),
      pa = 1.05 - pull * (1.05 - core),
      bw = 0.3 * span;
    for (let side = 0; side < 2; side++) {
      // From just inside the front to well behind it, toward the edge.
      const x0 = side ? cx + (pa - 0.06) * span : cx - (pa + 0.24) * span;
      wctx.setTransform(1, 0, 0, 1, 0, 0);
      wctx.globalCompositeOperation = 'copy';
      wctx.drawImage(
        scene.layer,
        x0 * dpr,
        0,
        bw * dpr,
        h * dpr,
        0,
        0,
        wave.width,
        wave.height,
      );
      wctx.globalCompositeOperation = 'destination-in';
      const fg = wctx.createLinearGradient(0, 0, wave.width, 0),
        f = 0.06 / 0.3;
      // Brightest at its front, trailing back toward the edge it came from.
      const edge = side
        ? [
            [0, 0],
            [f * 0.5, 0.6],
            [f, 1],
            [f + 0.25, 0.35],
            [1, 0],
          ]
        : [
            [0, 0],
            [1 - f - 0.25, 0.35],
            [1 - f, 1],
            [1 - f * 0.5, 0.6],
            [1, 0],
          ];
      for (const [o, a] of edge) fg.addColorStop(o, `rgba(0,0,0,${a})`);
      wctx.fillStyle = fg;
      wctx.fillRect(0, 0, wave.width, wave.height);
      ctx.globalAlpha = come * 1.6;
      ctx.drawImage(wave, x0, 0, bw, h);
      ctx.globalAlpha = 1;
    }
  }

  // A streak of light along a thread, from its tail at `at` to its head at
  // `ah`, with a soft bloom at the head.
  const streak = (s, side, ah, at, a, bloom, hot, wide = 0.5) => {
    const yh = yAt(s, ah, side);
    // The brighter glints keep their own light along the whole thread.
    const v = hot
      ? a *
        come *
        smooth(0.98, 0.8, ah) *
        smooth(h * 0.5, h * 0.4, Math.abs(yh - cy))
      : a * weight(s.y[side]) * shown(s, side, ah, yh);
    if (v < 0.015) return;
    const dir = side ? 1 : -1,
      xh = cx + dir * ah * span,
      xt = cx + dir * at * span,
      yt = yAt(s, at, side);
    const tg = ctx.createLinearGradient(xt, yt, xh, yh);
    tg.addColorStop(0, rgba(s.color, 0));
    tg.addColorStop(0.7, rgba(s.color, v * 0.45));
    tg.addColorStop(
      1,
      hot
        ? `rgba(255,226,176,${Math.min(0.7, v).toFixed(3)})`
        : `rgba(255,217,160,${Math.min(0.6, v).toFixed(3)})`,
    );
    ctx.strokeStyle = tg;
    ctx.lineWidth = s.width + wide;
    // Along the thread, closely enough that a long tail follows its curve.
    const steps = hot ? 8 : 3;
    ctx.beginPath();
    ctx.moveTo(xt, yt);
    for (let k = 1; k <= steps; k++) {
      const ak = at + ((ah - at) * k) / steps;
      ctx.lineTo(cx + dir * ak * span, yAt(s, ak, side));
    }
    ctx.stroke();
    if (bloom) {
      const r = hot ? 3 + 3 * v : 3 + 2 * v;
      ctx.globalAlpha = hot ? Math.min(0.4, v * 0.4) : Math.min(0.3, v * 0.3);
      ctx.drawImage(glow, xh - r, yh - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    }
  };
  if (!still && t > 0.35)
    for (const s of strands) {
      if (s.near || s.bright < 0.3) continue;
      const a = 0.35 + 0.65 * s.bright;
      for (let side = 0; side < 2; side++) {
        // Glints running in along the brighter threads.
        const cycle = s.pace * (1 + s.rest);
        const p = ((t + s.glint[side] * cycle) % cycle) / s.pace;
        if (p < 1) {
          const ah = 1 - p * (1 - core);
          streak(
            s,
            side,
            ah,
            Math.min(1.02, ah + 0.14 + 0.14 * s.bright),
            a * 0.5,
            false,
          );
        }
      }
    }

  // And a few brighter glints gliding in at any moment, three or four a
  // side, each along a thread picked at random, fading into the mark as
  // it gets there.
  if (!still && t > 0.4)
    for (const g of GLINTS) {
      const s = strands[Math.floor(g.pick(t) * strands.length)];
      if (s.near || !s.end[g.side] || Math.abs(s.y[g.side]) > 0.65) continue;
      const p = g.at(t),
        ah = 1 - p * (1 - core);
      streak(
        s,
        g.side,
        ah,
        Math.min(1.02, ah + g.tail / span),
        0.9 * smooth(0, 0.12, p) * smooth(core, core + 0.14, ah),
        true,
        true,
        1.1,
      );
    }

  // Where the threads enter the mark, a small soft light each side.
  ctx.globalAlpha = 0.28 * lit * come * (1 + 0.5 * flare);
  for (const dir of [-1, 1])
    ctx.drawImage(glow, cx + dir * R * 0.85 - 12, cy - 12, 24, 24);
  ctx.globalAlpha = 1;

  // Embers rising, each with a little glow.
  EMBERS.forEach((e, i) => {
    if (w < 640 && i % 2) return;
    const life = still ? 0.5 : (e.p + t * e.v) % 1;
    const x = cx + e.x * (1 - 0.15 * life) * span,
      y = cy + (e.y - life * 0.8 + 0.4) * spread * 1.3;
    const a =
      Math.sin(life * Math.PI) *
      e.peak *
      (0.8 + 0.2 * Math.sin(t * 2.6 + e.f)) *
      lit;
    if (a <= 0.02) return;
    ctx.globalAlpha = a * 0.5;
    ctx.drawImage(ember, x - 7, y - 7, 14, 14);
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(255,154,74,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, e.s, 0, Math.PI * 2);
    ctx.fill();
  });
  // Motes in the smoke.
  for (const m of MOTES) {
    const a = m.peak * (0.55 + 0.45 * Math.sin(t * 1.6 + m.f)) * lit;
    ctx.fillStyle = `rgba(236,232,255,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(
      cx + m.x * span + Math.sin(t * 0.3 + m.f) * 4,
      cy + m.y * spread * 1.4 - ((t * 6 + m.f * 20) % 30),
      m.s,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  // And the edges kept dark.
  ctx.globalCompositeOperation = 'source-over';
  g = ctx.createRadialGradient(cx, cy, big * 0.3, cx, cy, big * 0.78);
  g.addColorStop(0, 'rgba(4,4,5,0)');
  g.addColorStop(1, 'rgba(4,4,5,0.6)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  return { breath, flare, local };
}
