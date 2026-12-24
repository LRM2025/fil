/* Shapes on a video's frame (frame.js draws them, the stage moves and
   sizes them): boxes and circles, lines and arrows, hand-drawn rings,
   arrows, ticks and underlines, a pen's drawing, a highlighter, and boxes
   that blur, pixelate or spotlight what's under them, to hide a password
   or an email, or point at something. A shape clip (`kind: 'shape'`) is
   drawn in its own box, `w` × `h` frame pixels about its middle (moved,
   sized and turned like any clip), with `fill`, a line (`stroke`, `sw`
   wide), corners (`rad`) and, for the boxes that change what's under
   them, a strength (`amt`, 0–1). Lines are drawn on as far as `draw`
   (0–1), for the Draw on animation, and a light can run along them over
   and over (`pulse`, seconds a run); or they're dashed (`dash`: [dash,
   gap, how far along they start], frame pixels), their dashes travelling
   one dash and gap along every `pulse` seconds, with ends round, flat
   (`cap: 'butt'`) or square. A glow (a soft light from its middle)
   and a gradient (top to bottom) shade their box from `fill` to `fill2`:
   behind a title, they're a background that holds. Either can take more
   colours between (`stops`: [[0–1, colour], …], its ends `fill` and
   `fill2`, as CSS's gradients have them); a gradient its angle (`ang`,
   degrees as CSS turns one: 180 top to bottom, 90 left to right), a glow
   its middle and reach (`gc`, `gr`: [x, y] shares of its box; a circle's
   or an oval's edge where its box's is to start with). */
import {
  NO_CANVAS_FILTER,
  drawFiltered,
  layerCanvas,
} from '../canvasFilter.js';

// Each shape, and what it's called.
export const SHAPES = [
  ['rect', 'Box'],
  ['ellipse', 'Circle'],
  ['line', 'Line'],
  ['arrow', 'Arrow'],
  ['ring', 'Hand-drawn circle'],
  ['scrawl', 'Hand-drawn arrow'],
  ['tick', 'Tick'],
  ['under', 'Underline'],
  ['mark', 'Highlighter'],
  ['blur', 'Blur'],
  ['pixel', 'Pixelate'],
  ['spot', 'Spotlight'],
  ['pen', 'Drawing'],
  ['glow', 'Glow'],
  ['grad', 'Gradient'],
];
export const SHAPE_LABEL = Object.fromEntries(SHAPES);
// Drawn along their box from end to end: their ends are what's dragged.
export const LINE_SHAPES = ['line', 'arrow'];
// Boxes that change what's under them.
export const LENS_SHAPES = ['blur', 'pixel', 'spot'];
// Drawn as a line (no fill): the Draw on animation draws them.
export const STROKE_SHAPES = [
  'line',
  'arrow',
  'ring',
  'scrawl',
  'tick',
  'under',
  'pen',
];
// Shapes with corners to round.
export const ROUND_SHAPES = [
  'rect',
  'mark',
  'blur',
  'pixel',
  'spot',
  'grad',
  'glow',
];
// Shaded from one colour to another (`fill` to `fill2`), with no line.
export const SHADE_SHAPES = ['glow', 'grad'];
/** What shaded shape `kind` shades from and to when they're not set: a
    blue light fading out, a deep blue going to near black. */
export const SHADE_BASE = {
  glow: ['#2f55e6', null],
  grad: ['#16245e', '#03050d'],
};
/** How tall a line's box is: room to pick it. */
export const LINE_H = 60;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const kindOf = (c) => (SHAPE_LABEL[c.shape] ? c.shape : 'rect');
/** Whether shape clip `c` draws a line (stroke) rather than a fill. */
export const strokes = (c) =>
  STROKE_SHAPES.includes(kindOf(c)) ||
  (!!c.stroke && (c.sw ?? 0) > 0 && !LENS_SHAPES.includes(kindOf(c)));

/** Shape clip `c`'s box in frame pixels (before its pose). */
export function shapeSize(c) {
  const w = Math.max(4, c.w ?? 640);
  const h = LINE_SHAPES.includes(kindOf(c))
    ? Math.max(LINE_H, (c.sw ?? 10) * 4)
    : Math.max(4, c.h ?? 360);
  return { w, h };
}

/* Hand-drawn marks: the same wobble each time (a clip's `seed`, else its
   id), points across and down a box of 1 × 1 about its middle. */
function seeded(s) {
  let h = 2166136261;
  for (const ch of String(s ?? 'fil'))
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const handCache = new Map();
function handPoints(kind, seed) {
  const key = kind + ':' + seed;
  let got = handCache.get(key);
  if (got) return got;
  const rnd = seeded(seed);
  const pts = [];
  if (kind === 'ring') {
    // A little more than a turn, not quite closing on itself.
    const turns = 1.1 + rnd() * 0.08,
      a0 = -1.9 - rnd() * 0.3;
    const ph = rnd() * 6.28;
    const n = 72;
    for (let i = 0; i <= n; i++) {
      const q = i / n;
      const a = a0 + q * turns * Math.PI * 2;
      const r = 0.47 + 0.025 * Math.sin(a * 2 + ph) - 0.03 * q;
      pts.push([
        Math.cos(a) * r,
        Math.sin(a) * r * (0.98 + 0.02 * Math.sin(ph)),
      ]);
    }
  } else if (kind === 'scrawl') {
    // A curve up and over to the right, its head drawn after.
    const bend = -0.42 - rnd() * 0.08;
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const q = i / n;
      const x = -0.46 + q * 0.9;
      const y =
        0.32 -
        q * 0.42 +
        bend * 4 * q * (1 - q) * 0.55 +
        Math.sin(q * 9 + rnd() * 0.2) * 0.008;
      pts.push([x, y]);
    }
  } else if (kind === 'tick') {
    const n = 30;
    const a = [-0.42, -0.02],
      b = [-0.12, 0.34],
      c = [0.44, -0.36];
    for (let i = 0; i <= n; i++) {
      const q = i / n;
      const [p0, p1, k] =
        q < 0.32 ? [a, b, q / 0.32] : [b, c, (q - 0.32) / 0.68];
      pts.push([
        p0[0] + (p1[0] - p0[0]) * k + (rnd() - 0.5) * 0.006,
        p0[1] + (p1[1] - p0[1]) * k + (rnd() - 0.5) * 0.006,
      ]);
    }
  } else {
    // An underline: a marker's swoosh, rising a little to the right.
    const n = 28;
    const lift = 0.12 + rnd() * 0.08;
    for (let i = 0; i <= n; i++) {
      const q = i / n;
      pts.push([
        -0.5 + q,
        0.12 -
          q * lift -
          Math.sin(q * Math.PI) * 0.08 +
          Math.sin(q * 7 + rnd()) * 0.01,
      ]);
    }
  }
  got = pts;
  handCache.set(key, got);
  if (handCache.size > 200) handCache.delete(handCache.keys().next().value);
  return got;
}

/** A drawing's strokes (`pts`: a list of strokes, each across, down,
    across, down… 0–1 of its box; or one stroke as a single list), each as
    points [across, down]. */
export function penStrokes(c) {
  const raw = Array.isArray(c.pts) ? c.pts : [];
  const lists = raw.length && Array.isArray(raw[0]) ? raw : [raw];
  return lists
    .map((p) => {
      const out = [];
      for (let i = 0; i + 1 < p.length; i += 2)
        out.push([+p[i] || 0, +p[i + 1] || 0]);
      return out;
    })
    .filter((s) => s.length > 1);
}

/** Stroke `pts` ([x, y] frame pixels) with the points it can do without:
    none further than `tol` pixels from the line it keeps (Douglas–Peucker),
    so a long stroke is kept whole, and small. */
export function simplify(pts, tol = 0.6) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a],
      [bx, by] = pts[b];
    const dx = bx - ax,
      dy = by - ay,
      len = Math.hypot(dx, dy);
    let far = -1,
      most = tol;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const d = len
        ? Math.abs(dy * px - dx * py + bx * ay - by * ax) / len
        : Math.hypot(px - ax, py - ay);
      if (d > most) ((most = d), (far = i));
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** A drawing of strokes `strokes` (each a list of [x, y] frame pixels on
    frame `F`): its box's size (`w`, `h`), its strokes within it (`pts`)
    and where its middle is from the frame's (`x`, `y`). */
export function penBox(strokes, F) {
  const all = strokes.flat();
  const x0 = Math.min(...all.map((q) => q[0])),
    x1 = Math.max(...all.map((q) => q[0])),
    y0 = Math.min(...all.map((q) => q[1])),
    y1 = Math.max(...all.map((q) => q[1]));
  const w = Math.max(8, x1 - x0),
    h = Math.max(8, y1 - y0);
  return {
    w: Math.round(w),
    h: Math.round(h),
    pts: strokes.map((st) =>
      st.flatMap(([x, y]) => [(x - x0) / w, (y - y0) / h]),
    ),
    x: Math.round(x0 + w / 2 - F.w / 2),
    y: Math.round(y0 + h / 2 - F.h / 2),
  };
}

// A smooth line through points `pts` (frame pixels), its length.
function smoothPath(ctx, pts) {
  ctx.beginPath();
  if (!pts.length) return 0;
  ctx.moveTo(pts[0][0], pts[0][1]);
  let len = 0;
  for (let i = 1; i < pts.length; i++)
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (pts.length < 3) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    return len;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2,
      my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const last = pts.at(-1);
  ctx.lineTo(last[0], last[1]);
  return len;
}

// A line drawn on as far as `draw`, `len` long.
function strokeOn(ctx, len, draw, dash) {
  if (draw < 0.999) {
    if (draw <= 0.001) return;
    ctx.setLineDash([Math.max(0.01, len * draw), len + 10]);
  } else if (dash) {
    ctx.setLineDash([dash[0], dash[1]]);
    ctx.lineDashOffset = dash[2];
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
}

/** Line shape `c`'s dashes `lt` seconds in: [dash, gap, offset] (as a
    canvas sets them: how far into the pattern its start is), or null for
    a whole line. */
export function dashAt(c, lt) {
  const d = c?.dash;
  if (!Array.isArray(d) || !(d[0] > 0) || !(d[1] > 0)) return null;
  const run = d[0] + d[1],
    per = Number(c.pulse);
  const off =
    (Number(d[2]) || 0) -
    (per > 0 && Number.isFinite(lt) ? (lt / per) * run : 0);
  return [d[0], d[1], ((off % run) + run) % run];
}

/** How far along its line shape `c`'s light is `lt` seconds in (0 at its
    start, 1 at its end, a run every `pulse` seconds), or null with none
    (or dashes that travel instead). */
export function pulseAt(c, lt) {
  const per = Number(c?.pulse);
  if (!(per > 0) || !Number.isFinite(lt) || Array.isArray(c.dash)) return null;
  const q = (((lt / per) % 1) + 1) % 1;
  return q * q * (3 - 2 * q);
}
// The light along the line just drawn (the path still set), `len` long,
// at `q` of its way (pulseAt): a soft tail and a bright head, glowing in
// the line's colour.
function pulseOn(ctx, len, q, sw) {
  if (q == null || !(len > 0)) return;
  const tail = Math.max(sw * 6, len * 0.24),
    tip = Math.max(sw * 2, tail * 0.3);
  const end = q * (len + tail);
  const px = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) || 1;
  const colour = ctx.strokeStyle;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.shadowColor = colour;
  for (const [l, a, wide, blur] of [
    [tail, 0.45, 1.2, 4],
    [tip, 1, 1.6, 7],
  ]) {
    ctx.setLineDash([l, len + tail * 3]);
    ctx.lineDashOffset = l - end;
    ctx.globalAlpha *= a;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = sw * wide;
    ctx.shadowBlur = sw * blur * px;
    ctx.stroke();
    ctx.globalAlpha /= a;
  }
  ctx.restore();
}

/** Shaded shape `c`'s colours, from its middle or top to its edge or
    bottom: [[0–1, colour], …]. */
export function shadeStops(c, kind = kindOf(c)) {
  const [a, b] = SHADE_BASE[kind] || SHADE_BASE.grad;
  const from = c.fill || a,
    to = c.fill2 || b || clear(from);
  if (Array.isArray(c.stops))
    return [
      [0, from],
      ...c.stops.filter(
        (s) =>
          Array.isArray(s) && s[0] > 0 && s[0] < 1 && typeof s[1] === 'string',
      ),
      [1, to],
    ];
  return kind === 'glow'
    ? [
        [0, from],
        [0.42, mixOf(from, to)],
        [1, to],
      ]
    : [
        [0, from],
        [1, to],
      ];
}
// A glow or a gradient (SHADE_SHAPES) filling its box (its corners round
// as a path, not a clip, so its shadow or glow shows past them).
function shade(ctx, c, kind, w, h, rad) {
  const stops = shadeStops(c, kind);
  ctx.save();
  let g;
  if (kind === 'glow') {
    // An oval light from its middle (a circle's, squashed to its reach).
    const [gx, gy] = Array.isArray(c.gc) ? c.gc : [0.5, 0.5];
    const [rx, ry] = Array.isArray(c.gr) ? c.gr : [0.5, 0.5];
    const r = Math.max(1, rx * w),
      k = Math.max(1, ry * h) / r;
    ctx.translate((gx - 0.5) * w, (gy - 0.5) * h);
    ctx.scale(1, k);
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    stops.forEach(([p, col]) => g.addColorStop(p, col));
    ctx.fillStyle = g;
    // The whole box, as it is in here (its corners squashed with it).
    ctx.beginPath();
    ctx.roundRect(
      -w / 2 - (gx - 0.5) * w,
      (-h / 2 - (gy - 0.5) * h) / k,
      w,
      h / k,
      rad > 0 ? { x: rad, y: rad / k } : 0,
    );
    ctx.fill();
  } else {
    // Along its angle, as long as CSS makes it: corner to corner.
    const a = (((c.ang ?? 180) % 360) * Math.PI) / 180;
    const dx = Math.sin(a),
      dy = -Math.cos(a);
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
    g = ctx.createLinearGradient(-dx * half, -dy * half, dx * half, dy * half);
    stops.forEach(([p, col]) => g.addColorStop(p, col));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, rad);
    ctx.fill();
  }
  ctx.restore();
}
// Colour `c` (#rgb, #rrggbb or with alpha) see-through, and halfway
// between two (for a glow's soft middle).
const hexOf = (c) => {
  const m = /^#([0-9a-f]{3,8})$/i.exec(String(c || '').trim());
  if (!m) return null;
  let x = m[1];
  if (x.length <= 4) x = [...x].map((ch) => ch + ch).join('');
  return [0, 2, 4, 6].map((i) =>
    i < x.length ? parseInt(x.slice(i, i + 2), 16) : 255,
  );
};
const clear = (c) => {
  const v = hexOf(c);
  return v ? `rgba(${v[0]}, ${v[1]}, ${v[2]}, 0)` : 'rgba(0, 0, 0, 0)';
};
const mixOf = (a, b) => {
  const x = hexOf(a),
    y =
      hexOf(b) ||
      (/rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*0\s*\)/.exec(b)
        ? [...b.match(/\d+/g).slice(0, 3).map(Number), 0]
        : null);
  if (!x || !y) return a;
  const m = (i) => Math.round((x[i] + y[i]) / 2);
  return `rgba(${m(0)}, ${m(1)}, ${m(2)}, ${((x[3] + y[3]) / 2 / 255).toFixed(3)})`;
};

// An arrow's head at `tip`, pointing along `ang`, `size` long.
function head(ctx, tip, ang, size, filled) {
  const spread = filled ? 0.48 : 0.52;
  const a = [
    tip[0] - Math.cos(ang - spread) * size,
    tip[1] - Math.sin(ang - spread) * size,
  ];
  const b = [
    tip[0] - Math.cos(ang + spread) * size,
    tip[1] - Math.sin(ang + spread) * size,
  ];
  ctx.beginPath();
  if (filled) {
    ctx.moveTo(tip[0], tip[1]);
    ctx.lineTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(tip[0], tip[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
}

/** Draws shape clip `c` with `ctx` already placed at its box's middle
    (frame pixels, turned and sized by its pose `P`), on frame `F`, `lt`
    seconds into it (a light running along a line). */
export function drawShape(ctx, c, P, F, lt = 0) {
  const kind = kindOf(c);
  const { w, h } = shapeSize(c);
  const draw = clamp(P.draw ?? 1, 0, 1);
  const sw = Math.max(0.5, c.sw ?? 10);
  const rad = clamp(c.rad ?? 0, 0, Math.min(w, h) / 2);
  // Its light, once it's drawn on; or its dashes.
  const q = draw >= 0.999 ? pulseAt(c, lt) : null;
  const dash = dashAt(c, lt);
  ctx.lineCap = c.cap === 'butt' || c.cap === 'square' ? c.cap : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = c.stroke || '#ff453a';
  ctx.lineWidth = sw;
  if (LENS_SHAPES.includes(kind)) return lens(ctx, c, kind, w, h, rad, F, P);
  if (SHADE_SHAPES.includes(kind)) return shade(ctx, c, kind, w, h, rad);
  if (kind === 'line' || kind === 'arrow') {
    const hs = kind === 'arrow' ? Math.max(sw * 3.2, 26) : 0;
    const x1 = w / 2 - (kind === 'arrow' ? hs * 0.6 : 0);
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(Math.max(-w / 2, x1), 0);
    strokeOn(ctx, w, draw, dash);
    pulseOn(ctx, Math.max(0, x1 + w / 2), q, sw);
    if (kind === 'arrow' && draw > 0.85) {
      ctx.fillStyle = ctx.strokeStyle;
      ctx.globalAlpha *= clamp((draw - 0.85) / 0.15, 0, 1);
      head(ctx, [w / 2, 0], 0, hs, true);
    }
    return;
  }
  if (kind === 'pen') {
    // Its strokes drawn on one after another.
    const strokes = penStrokes(c).map((st) =>
      st.map(([u, v]) => [(u - 0.5) * w, (v - 0.5) * h]),
    );
    const lens = strokes.map((st) =>
      st.reduce(
        (n, q, i) =>
          i ? n + Math.hypot(q[0] - st[i - 1][0], q[1] - st[i - 1][1]) : 0,
        0,
      ),
    );
    let left = lens.reduce((a, b) => a + b, 0) * draw;
    strokes.forEach((st, i) => {
      if (left <= 0) return;
      const len = smoothPath(ctx, st);
      strokeOn(ctx, len, Math.min(1, left / Math.max(1e-3, lens[i])), dash);
      pulseOn(ctx, len, q, sw);
      left -= lens[i];
    });
    return;
  }
  if (
    kind === 'ring' ||
    kind === 'scrawl' ||
    kind === 'tick' ||
    kind === 'under'
  ) {
    const unit = handPoints(kind, c.seed ?? c.id);
    const pts = unit.map(([x, y]) => [x * w, y * h]);
    const len = smoothPath(ctx, pts);
    strokeOn(ctx, len, draw, dash);
    pulseOn(ctx, len, q, sw);
    if (kind === 'scrawl' && pts.length > 2 && draw > 0.9) {
      const a = pts.at(-4),
        b = pts.at(-1);
      ctx.globalAlpha *= clamp((draw - 0.9) / 0.1, 0, 1);
      head(
        ctx,
        b,
        Math.atan2(b[1] - a[1], b[0] - a[0]),
        Math.max(sw * 3, 30),
        false,
      );
    }
    return;
  }
  // A box, a circle or a highlighter: filled, then its line.
  const path = () => {
    ctx.beginPath();
    if (kind === 'ellipse') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
    else ctx.roundRect(-w / 2, -h / 2, w, h, rad);
  };
  const fill = kind === 'mark' ? c.fill || '#ffd60a66' : c.fill;
  if (fill) {
    if (draw < 1 && !(c.stroke && c.sw > 0)) {
      // Filled boxes come on from the left.
      ctx.save();
      ctx.beginPath();
      ctx.rect(-w / 2 - 1, -h / 2 - 1, (w + 2) * draw, h + 2);
      ctx.clip();
    }
    path();
    ctx.fillStyle = fill;
    ctx.fill();
    if (draw < 1 && !(c.stroke && c.sw > 0)) ctx.restore();
  }
  if (c.stroke && (c.sw ?? 0) > 0 && kind !== 'mark') {
    path();
    const per =
      kind === 'ellipse'
        ? Math.PI *
          ((3 * (w + h)) / 2 -
            Math.sqrt(((3 * w) / 2 + h / 2) * (w / 2 + (3 * h) / 2)))
        : 2 * (w + h);
    strokeOn(ctx, per, draw, dash);
  }
}

/* Boxes that change what's under them: what's drawn there so far is read
   back (in the canvas's own pixels) and drawn again blurred or in blocks,
   inside the box; a spotlight dims everything but the box. */
let scratch = null;
const scratchOf = (w, h) => {
  if (!scratch)
    scratch =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(w, h)
        : document.createElement('canvas');
  if (scratch.width < w) scratch.width = w;
  if (scratch.height < h) scratch.height = h;
  return scratch;
};
let small = null;
const smallOf = (w, h) => {
  if (!small)
    small =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(w, h)
        : document.createElement('canvas');
  small.width = Math.max(1, w);
  small.height = Math.max(1, h);
  return small;
};
function lens(ctx, c, kind, w, h, rad, F, P) {
  const amt = clamp(c.amt ?? (kind === 'spot' ? 0.6 : 0.5), 0, 1);
  const box = () => {
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, rad);
  };
  if (kind === 'spot') {
    // Everything but the box, dimmed (a soft edge where filters work).
    const big = (Math.max(F.w, F.h) * 4) / Math.max(0.05, P.s || 1);
    const m = ctx.getTransform();
    const dim = (g) => {
      g.beginPath();
      g.rect(-big, -big, big * 2, big * 2);
      g.roundRect(-w / 2, -h / 2, w, h, rad);
      g.fillStyle = `rgba(0, 0, 0, ${amt.toFixed(3)})`;
      g.fill('evenodd');
    };
    const soft = Math.min(w, h) * 0.04 * Math.hypot(m.a, m.b);
    if (NO_CANVAS_FILTER) {
      const steps = [{ blur: soft }];
      const alone = layerCanvas(ctx, null, 0, steps);
      dim(alone.ctx);
      drawFiltered(ctx, alone, steps);
    } else {
      ctx.filter = `blur(${soft.toFixed(2)}px)`;
      dim(ctx);
      ctx.filter = 'none';
    }
    if (c.stroke && (c.sw ?? 0) > 0) {
      box();
      ctx.stroke();
    }
    return;
  }
  const m = ctx.getTransform();
  const cv = ctx.canvas;
  const corners = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
  const xs = corners.map((p) => p[0]),
    ys = corners.map((p) => p[1]);
  // How many canvas pixels a frame pixel is, here.
  const px = Math.hypot(m.a, m.b) || 1;
  const reach = kind === 'blur' ? (6 + amt * 44) * px : 0;
  const x0 = Math.max(0, Math.floor(Math.min(...xs) - reach * 2)),
    y0 = Math.max(0, Math.floor(Math.min(...ys) - reach * 2)),
    x1 = Math.min(cv.width, Math.ceil(Math.max(...xs) + reach * 2)),
    y1 = Math.min(cv.height, Math.ceil(Math.max(...ys) + reach * 2));
  const rw = x1 - x0,
    rh = y1 - y0;
  if (rw < 2 || rh < 2) return;
  // What's under it, read once into the scratch canvas.
  const sc = scratchOf(rw, rh);
  const sx = sc.getContext('2d');
  sx.setTransform(1, 0, 0, 1, 0, 0);
  sx.clearRect(0, 0, rw, rh);
  sx.drawImage(cv, x0, y0, rw, rh, 0, 0, rw, rh);
  ctx.save();
  box();
  ctx.clip();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (kind === 'pixel') {
    const block = Math.max(2, (10 + amt * 70) * px);
    const sm = smallOf(Math.ceil(rw / block), Math.ceil(rh / block));
    const mx = sm.getContext('2d');
    mx.imageSmoothingEnabled = true;
    mx.drawImage(sc, 0, 0, rw, rh, 0, 0, sm.width, sm.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sm,
      0,
      0,
      sm.width,
      sm.height,
      x0,
      y0,
      sm.width * block,
      sm.height * block,
    );
    ctx.imageSmoothingEnabled = true;
  } else if (!NO_CANVAS_FILTER) {
    ctx.filter = `blur(${reach.toFixed(2)}px)`;
    ctx.drawImage(sc, 0, 0, rw, rh, x0, y0, rw, rh);
    // Twice: a strong blur leaves nothing to read.
    if (amt > 0.35) ctx.drawImage(sc, 0, 0, rw, rh, x0, y0, rw, rh);
    ctx.filter = 'none';
  } else {
    const d = Math.max(2, reach / 2.5);
    const sm = smallOf(Math.ceil(rw / d), Math.ceil(rh / d));
    const mx = sm.getContext('2d');
    mx.imageSmoothingEnabled = true;
    mx.imageSmoothingQuality = 'high';
    mx.drawImage(sc, 0, 0, rw, rh, 0, 0, sm.width, sm.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sm, 0, 0, sm.width, sm.height, x0, y0, rw, rh);
  }
  ctx.restore();
  if (c.stroke && (c.sw ?? 0) > 0) {
    box();
    ctx.stroke();
  }
}
