/* What a canvas's `filter` does, by hand, where it has none (Safari, up to 27
   at least: setting one does nothing). A layer is drawn by itself on a canvas
   of its own (layerCanvas), then its CSS filter (effects.js's cssOf) is made
   one function at a time, in order: a blur by blurCanvas, a shadow by the
   canvas's own, colours on its pixels. */
import { blurCanvas } from './imageTools.js';
import { fxBlur } from './fxRender.js';

/** Whether a canvas here has `filter`. */
export const CANVAS_FILTER =
  typeof CanvasRenderingContext2D !== 'undefined' &&
  'filter' in CanvasRenderingContext2D.prototype;
/** Whether this is a browser whose canvas has none, so it's made by hand. */
export const NO_CANVAS_FILTER =
  typeof CanvasRenderingContext2D !== 'undefined' && !CANVAS_FILTER;

// Canvases kept to draw on again: a video needs them every frame, and Safari
// stops drawing on new ones when too many are waiting to be let go of.
const spare = [];
const MOST_SPARE = 4;
// Larger ones aren't kept (a 4K frame's a good size to keep, a still's isn't).
const MOST_KEPT = 3840 * 2160 * 1.5;
/** A clear canvas `w` × `h`, its drawing state as new, to give back. */
export function takeCanvas(w, h) {
  // (One that size first: a matte's two frame-size canvases and an effect's
  // smaller ones, taken by turns, were each sized again every frame.)
  const i = spare.findIndex((x) => x.width === w && x.height === h);
  const c =
    (i >= 0 ? spare.splice(i, 1)[0] : spare.pop()) ||
    document.createElement('canvas');
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  } else {
    const g = c.getContext('2d');
    if (g.reset) g.reset();
    else c.width = w;
  }
  return c;
}
/** Canvas `c` back from takeCanvas, its memory let go of if it isn't kept. */
export function giveCanvas(c) {
  if (spare.length < MOST_SPARE && c.width * c.height <= MOST_KEPT)
    spare.push(c);
  else c.width = c.height = 0;
}

// Colours as CSS works them out, each a row of [r, g, b, plus] for red, green
// and blue, in shares of 1. `a` is the function's amount (1 is 100%).
const diagonal = (m, plus = 0) => [m, 0, 0, plus, 0, m, 0, plus, 0, 0, m, plus];
const COLOURS = {
  brightness: (a) => diagonal(a),
  contrast: (a) => diagonal(a, 0.5 - 0.5 * a),
  invert: (a) => diagonal(1 - 2 * Math.min(1, a), Math.min(1, a)),
  saturate: (a) => [
    0.213 + 0.787 * a,
    0.715 - 0.715 * a,
    0.072 - 0.072 * a,
    0,
    0.213 - 0.213 * a,
    0.715 + 0.285 * a,
    0.072 - 0.072 * a,
    0,
    0.213 - 0.213 * a,
    0.715 - 0.715 * a,
    0.072 + 0.928 * a,
    0,
  ],
  grayscale: (v) => {
    const a = 1 - Math.min(1, v);
    return [
      0.2126 + 0.7874 * a,
      0.7152 - 0.7152 * a,
      0.0722 - 0.0722 * a,
      0,
      0.2126 - 0.2126 * a,
      0.7152 + 0.2848 * a,
      0.0722 - 0.0722 * a,
      0,
      0.2126 - 0.2126 * a,
      0.7152 - 0.7152 * a,
      0.0722 + 0.9278 * a,
      0,
    ];
  },
  sepia: (v) => {
    const a = 1 - Math.min(1, v);
    return [
      0.393 + 0.607 * a,
      0.769 - 0.769 * a,
      0.189 - 0.189 * a,
      0,
      0.349 - 0.349 * a,
      0.686 + 0.314 * a,
      0.168 - 0.168 * a,
      0,
      0.272 - 0.272 * a,
      0.534 - 0.534 * a,
      0.131 + 0.869 * a,
      0,
    ];
  },
  'hue-rotate': (deg) => {
    const c = Math.cos((deg * Math.PI) / 180),
      s = Math.sin((deg * Math.PI) / 180);
    return [
      0.213 + c * 0.787 - s * 0.213,
      0.715 - c * 0.715 - s * 0.715,
      0.072 - c * 0.072 + s * 0.928,
      0,
      0.213 - c * 0.213 + s * 0.143,
      0.715 + c * 0.285 + s * 0.14,
      0.072 - c * 0.072 - s * 0.283,
      0,
      0.213 - c * 0.213 - s * 0.787,
      0.715 - c * 0.715 + s * 0.715,
      0.072 + c * 0.928 + s * 0.072,
      0,
    ];
  },
};

/** CSS filter `css` as steps, in order: { blur }, { x, y, blur, colour } for a
    shadow under what's made so far, or { matrix } for colours. Lengths are
    the canvas's pixels. */
export function filterSteps(css) {
  const steps = [];
  for (const [, name, args] of String(css || '').matchAll(
    /([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/g,
  )) {
    if (name === 'blur') steps.push({ blur: parseFloat(args) });
    else if (name === 'drop-shadow') {
      const [x, y, blur] = args.split(' ').map(parseFloat);
      steps.push({ x, y, blur, colour: args.slice(args.indexOf('rgba(')) });
    } else if (COLOURS[name])
      steps.push({
        matrix: COLOURS[name](
          args.trim().endsWith('%') ? parseFloat(args) / 100 : parseFloat(args),
        ),
      });
  }
  return steps;
}

/** How far past what's drawn `steps` reach, in the canvas's pixels: a blur is
    gone by three times its size. */
export const stepsReach = (steps) =>
  steps.reduce(
    (r, st) =>
      r +
      (st.matrix ? 0 : (st.colour ? Math.hypot(st.x, st.y) : 0) + st.blur * 3),
    0,
  );

// A canvas larger than this stays blank on an iPhone (the most a flattened
// picture is, 4096 a side).
const MOST_AREA = 4096 * 4096;
/** The part of a `w` × `h` canvas to give a layer whose bounds on it are `box`,
    its effects reaching `reach` further: all it can show, and what's past the
    canvas only as far as it can reach back in. null when none of it shows. */
export function layerRegion(box, reach, w, h) {
  // (A glow as wide as the picture needs nothing that far out to fade to.)
  reach = Math.min(reach, Math.max(w, h) / 4);
  const edge = (from, to, most) => [
    Math.floor(Math.max(from - reach, -reach)),
    Math.ceil(Math.min(to + reach, most + reach)),
  ];
  const [x0, x1] = edge(box.x, box.x + box.w, w),
    [y0, y1] = edge(box.y, box.y + box.h, h);
  if (x1 <= 0 || y1 <= 0 || x0 >= w || y0 >= h) return null;
  if ((x1 - x0) * (y1 - y0) > MOST_AREA) {
    const x = Math.max(0, x0),
      y = Math.max(0, y0);
    return { x, y, w: Math.min(w, x1) - x, h: Math.min(h, y1) - y };
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Box `box` give or take `margin`, in coordinates matrix `m` puts on a
    canvas, as the upright box around it there. */
export function boxOnCanvas(box, margin, m) {
  const xs = [box.x - margin, box.x + box.w + margin],
    ys = [box.y - margin, box.y + box.h + margin];
  const px = xs.flatMap((x) => ys.map((y) => m.a * x + m.c * y + m.e)),
    py = xs.flatMap((x) => ys.map((y) => m.b * x + m.d * y + m.f));
  const x = Math.min(...px),
    y = Math.min(...py);
  return { x, y, w: Math.max(...px) - x, h: Math.max(...py) - y };
}

/** A canvas for a layer to be drawn on by itself, then put on `ctx` by
    drawFiltered: { canvas, ctx, x, y }, `ctx` drawing in the same coordinates
    as the one given. `box` is the layer's bounds in those coordinates, give or
    take `margin` (none: it could be anywhere on the canvas). null when none
    of it would show. */
export function layerCanvas(ctx, box, margin, steps) {
  const m = ctx.getTransform();
  const W = ctx.canvas.width,
    H = ctx.canvas.height;
  const r = layerRegion(
    box ? boxOnCanvas(box, margin, m) : { x: 0, y: 0, w: W, h: H },
    stepsReach(steps),
    W,
    H,
  );
  if (!r) return null;
  const canvas = takeCanvas(r.w, r.h);
  const g = canvas.getContext('2d');
  g.setTransform(m.a, m.b, m.c, m.d, m.e - r.x, m.f - r.y);
  return { canvas, ctx: g, x: r.x, y: r.y };
}

/** Colours `matrix` on `canvas`'s pixels. */
function colourCanvas(canvas, m) {
  const g = canvas.getContext('2d');
  const data = g.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const r = px[i],
      gr = px[i + 1],
      b = px[i + 2];
    // (A Uint8ClampedArray keeps them in range and rounds them.)
    px[i] = m[0] * r + m[1] * gr + m[2] * b + m[3] * 255;
    px[i + 1] = m[4] * r + m[5] * gr + m[6] * b + m[7] * 255;
    px[i + 2] = m[8] * r + m[9] * gr + m[10] * b + m[11] * 255;
  }
  g.putImageData(data, 0, 0);
}

// Below this a blur is quick by hand, and a word's letters needn't each go
// through the graphics card.
const SMALL_BLUR = 200 * 200;
/** `canvas` blurred by `spread` of its pixels, on the graphics card where a
    video needs it, drawn over itself. */
function blurOn(canvas, spread) {
  if (!(spread > 0)) return;
  const got =
    canvas.width * canvas.height > SMALL_BLUR ? fxBlur(canvas, spread) : null;
  if (got) {
    const g = canvas.getContext('2d');
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'copy';
    g.drawImage(
      got.img,
      got.sx,
      got.sy,
      got.sw,
      got.sh,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    g.restore();
    return;
  }
  const small = takeCanvas(1, 1);
  blurCanvas(canvas, spread, small);
  giveCanvas(small);
}

/** `canvas` with `steps` made on it: a canvas (not always the same one, and
    any other came from takeCanvas). */
export function filterCanvas(canvas, steps) {
  let out = canvas;
  for (const st of steps) {
    if (st.matrix) colourCanvas(out, st.matrix);
    else if (!st.colour) blurOn(out, st.blur);
    else {
      const under = takeCanvas(out.width, out.height);
      const g = under.getContext('2d');
      g.shadowOffsetX = st.x;
      g.shadowOffsetY = st.y;
      // A canvas's shadow spreads half its blur, a filter's all of it.
      g.shadowBlur = st.blur * 2;
      g.shadowColor = st.colour;
      g.drawImage(out, 0, 0);
      // Off again: a blur after this draws on this canvas, and would shadow it twice.
      g.shadowColor = 'transparent';
      if (out !== canvas) giveCanvas(out);
      out = under;
    }
  }
  return out;
}

/** What layerCanvas gave, `steps` made on it, put on `ctx` with its opacity
    and blend, inside what it's clipped to. Its canvases go back. */
export function drawFiltered(ctx, alone, steps) {
  const out = filterCanvas(alone.canvas, steps);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.shadowColor = 'transparent';
  ctx.drawImage(out, alone.x, alone.y);
  ctx.restore();
  if (out !== alone.canvas) giveCanvas(out);
  giveCanvas(alone.canvas);
}

/** `src` drawn on `ctx` in box `x`, `y`, `w`, `h` blurred by `spread` canvas
    pixels. Worked out small where it's by hand: a wide blur looks the same,
    and this runs every frame. */
export function drawBlurred(ctx, src, x, y, w, h, spread) {
  if (!NO_CANVAS_FILTER) {
    ctx.save();
    ctx.filter = `blur(${spread}px)`;
    ctx.drawImage(src, x, y, w, h);
    ctx.restore();
    return;
  }
  const k = Math.min(1, 4 / spread);
  const c = takeCanvas(
    Math.max(1, Math.round(w * k)),
    Math.max(1, Math.round(h * k)),
  );
  const small = takeCanvas(1, 1);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  blurCanvas(c, spread * k, small);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, x, y, w, h);
  ctx.restore();
  giveCanvas(small);
  giveCanvas(c);
}
