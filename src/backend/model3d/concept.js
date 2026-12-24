/* A concept a model is matched against (Part › Concept, the agent's
   `reference`): a picture of what it should look like, most often a
   turnaround, its front, side and back side by side on a plain
   background. The editor finds each view in it, puts the model beside
   each from the same side (conceptReview.js) and says how alike they are
   and where they differ, so the agent checks its work against it at every
   step, as an artist pins the concept beside every review render.

   Plain arithmetic on pixels (RGBA arrays), without the page or three.js,
   so it's tested in Node. */

/** A picture is read at most this many pixels on its longer side. */
export const CONCEPT_MOST = 1600;
/** Its views are compared at this height, in pixels. */
export const SHAPE_HEIGHT = 160;
/** At most this many views: front, right, back, left. */
export const VIEW_ORDER = ['front', 'right', 'back', 'left'];
export const VIEW_LABELS = {
  front: 'front',
  right: 'right side',
  back: 'back',
  left: 'left side',
};

const near = (px, i, c, tol) =>
  Math.abs(px[i] - c[0]) +
    Math.abs(px[i + 1] - c[1]) +
    Math.abs(px[i + 2] - c[2]) <=
    tol && px[i + 3] > 8;

/** The plain background of picture `px` (RGBA, `w` × `h`): the middle
    colour of its border, when nearly all of the border is it ([r, g, b]),
    else null (a scene or a painting, with no background to cut away). A
    see-through border is a background of its own: [-1, -1, -1]. */
export function backgroundOf(px, w, h) {
  const at = [];
  const step = Math.max(1, Math.round(Math.max(w, h) / 400));
  for (let x = 0; x < w; x += step) at.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += step) at.push(y * w, y * w + w - 1);
  const clear = at.filter((i) => px[i * 4 + 3] <= 8).length;
  if (clear >= at.length * 0.8) return [-1, -1, -1];
  const mid = (k) => {
    const v = at.map((i) => px[i * 4 + k]).sort((a, b) => a - b);
    return v[v.length >> 1];
  };
  const bg = [mid(0), mid(1), mid(2)];
  const alike = at.filter((i) => near(px, i * 4, bg, 54)).length;
  return alike >= at.length * 0.8 ? bg : null;
}

/** Which pixels are the figures: the background flood-filled in from the
    picture's edges is left out, and so is what's see-through; the rest,
    even where it matches the background inside a figure (a white shirt on
    white), is figure. The fill goes on only in small steps (`step`, the
    three channels' differences added up, from the pixel it came from) and
    within `tol` of the background, so it follows a soft vignette but stops
    at a figure's edge, however pale the figure. A Uint8Array, 1 for
    figure. With no plain background, all of it. */
export function figureMask(px, w, h, bg, tol = 80, step = 24) {
  const mask = new Uint8Array(w * h).fill(1);
  if (!bg) return mask;
  const clearBg = bg[0] < 0;
  const clear = (p) => px[p * 4 + 3] <= 8;
  const isBg = (p) => clear(p) || (!clearBg && near(px, p * 4, bg, tol));
  const close = (p, q) =>
    (clear(p) && clear(q)) ||
    (!clear(p) &&
      !clear(q) &&
      near(px, q * 4, [px[p * 4], px[p * 4 + 1], px[p * 4 + 2]], step));
  const stack = [];
  const seed = (p) => {
    if (mask[p] && (clearBg ? clear(p) : near(px, p * 4, bg, 60) || clear(p))) {
      mask[p] = 0;
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) (seed(x), seed((h - 1) * w + x));
  for (let y = 0; y < h; y++) (seed(y * w), seed(y * w + w - 1));
  const go = (from, q) => {
    if (mask[q] && isBg(q) && close(from, q)) {
      mask[q] = 0;
      stack.push(q);
    }
  };
  while (stack.length) {
    const p = stack.pop();
    const x = p % w;
    if (x > 0) go(p, p - 1);
    if (x < w - 1) go(p, p + 1);
    if (p >= w) go(p, p - w);
    if (p < w * (h - 1)) go(p, p + w);
  }
  // What's see-through isn't figure, wherever it is.
  for (let p = 0; p < w * h; p++) if (clear(p)) mask[p] = 0;
  return mask;
}

/** The figures in `mask` (figureMask's), left to right: runs of columns
    holding enough of one, each cut to its tallest block of rows (a label
    under it left out), and those much smaller or shorter than the biggest
    dropped (labels, a face close-up beside the views). [{ x0, y0, x1, y1,
    area }], x1 and y1 one past the end. */
export function figuresOf(mask, w, h) {
  const cols = new Uint32Array(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) cols[x] += mask[y * w + x];
  const least = Math.max(2, Math.round(h * 0.004));
  const gap = Math.max(2, Math.round(w * 0.004));
  const runs = [];
  let start = -1,
    last = -1;
  for (let x = 0; x <= w; x++) {
    const on = x < w && cols[x] >= least;
    if (on) {
      if (start < 0) start = x;
      else if (x - last > gap) {
        runs.push([start, last + 1]);
        start = x;
      }
      last = x;
    }
  }
  if (start >= 0) runs.push([start, last + 1]);
  const out = [];
  for (const [x0, x1] of runs) {
    const rows = new Uint32Array(h);
    for (let y = 0; y < h; y++)
      for (let x = x0; x < x1; x++) rows[y] += mask[y * w + x];
    // Blocks of rows with something in them, joined over small gaps.
    const join = Math.max(2, Math.round(h * 0.02));
    let best = null,
      b0 = -1,
      bl = -1;
    const close = () => {
      if (b0 >= 0 && (!best || bl + 1 - b0 > best[1] - best[0]))
        best = [b0, bl + 1];
    };
    for (let y = 0; y < h; y++) {
      if (!rows[y]) continue;
      if (b0 >= 0 && y - bl > join) (close(), (b0 = y));
      else if (b0 < 0) b0 = y;
      bl = y;
    }
    close();
    if (!best) continue;
    let area = 0;
    let lo = x1,
      hi = x0;
    for (let y = best[0]; y < best[1]; y++)
      for (let x = x0; x < x1; x++)
        if (mask[y * w + x]) {
          area++;
          if (x < lo) lo = x;
          if (x >= hi) hi = x + 1;
        }
    out.push({ x0: lo, y0: best[0], x1: hi, y1: best[1], area });
  }
  const big = Math.max(0, ...out.map((f) => f.area));
  const tall = Math.max(0, ...out.map((f) => f.y1 - f.y0));
  return out.filter((f) => f.area >= big * 0.08 && f.y1 - f.y0 >= tall * 0.6);
}

/** The views `n` figures are, left to right, as a turnaround draws them
    (Fil's own: the front, the right side, the back, the left side): the
    profiles are checked against the model after (conceptReview.js). */
export function viewNames(n) {
  if (n <= 0) return [];
  if (n === 1) return ['front'];
  if (n === 2) return ['front', 'back'];
  if (n === 3) return ['front', 'right', 'back'];
  return VIEW_ORDER.slice();
}

/** Colours as kinds: twelve hues a 30° turn apart, then dark, grey and
    white for what has little colour. */
const HUES = [
  'red',
  'orange',
  'yellow',
  'lime',
  'green',
  'teal',
  'cyan',
  'sky blue',
  'blue',
  'violet',
  'purple',
  'pink',
];
export const COLOUR_KINDS = [...HUES, 'black', 'grey', 'white'];
/** Which of COLOUR_KINDS [r, g, b] is. */
export function colourKind(c) {
  const [h, , l] = hsl(c);
  const chroma = (Math.max(...c) - Math.min(...c)) / 255;
  // Little colour (a white robe tinted by its light) is no colour; a deep
  // shade of one (a maroon skirt in shadow) still is.
  if (l < 0.1 || (l < 0.22 && chroma < 0.12)) return 12;
  if (chroma < 0.12) return l > 0.75 ? 14 : 13;
  return Math.floor(((h + 15) % 360) / 30);
}

/** The figure in `box` ({ x0, y0, x1, y1 }) of `mask` (`w` wide), drawn
    `height` pixels tall, as wide as it is in proportion: { w, h, data }
    (1 for figure), and, from `px` (its RGBA, the same size), the colours
    of each tenth from the top: for each, how many of its pixels are each
    of COLOUR_KINDS and their middle colour ([n, r, g, b] sums). */
export function normalShape(mask, w, box, px = null, height = SHAPE_HEIGHT) {
  const bw = Math.max(1, box.x1 - box.x0),
    bh = Math.max(1, box.y1 - box.y0);
  const k = height / bh;
  const W = Math.max(1, Math.round(bw * k));
  const data = new Uint8Array(W * height);
  const bands = px
    ? Array.from({ length: 10 }, () => COLOUR_KINDS.map(() => [0, 0, 0, 0]))
    : null;
  for (let y = 0; y < height; y++) {
    const sy = Math.min(box.y1 - 1, box.y0 + Math.floor((y + 0.5) / k));
    for (let x = 0; x < W; x++) {
      const sx = Math.min(box.x1 - 1, box.x0 + Math.floor((x + 0.5) / k));
      const p = sy * w + sx;
      if (!mask[p]) continue;
      data[y * W + x] = 1;
      if (bands) {
        const c = [px[p * 4], px[p * 4 + 1], px[p * 4 + 2]];
        const s =
          bands[Math.min(9, Math.floor((y / height) * 10))][colourKind(c)];
        s[0]++;
        s[1] += c[0];
        s[2] += c[1];
        s[3] += c[2];
      }
    }
  }
  return { w: W, h: height, data, ...(bands ? { bands } : {}) };
}

/** Each tenth of a shape (normalShape's) from the top: how wide what's in
    it reaches, as a share of the shape's height. */
export function widthsOf(s) {
  const out = [];
  for (let b = 0; b < 10; b++) {
    let lo = s.w,
      hi = -1;
    const y0 = Math.floor((b * s.h) / 10),
      y1 = Math.floor(((b + 1) * s.h) / 10);
    for (let y = y0; y < y1; y++)
      for (let x = 0; x < s.w; x++)
        if (s.data[y * s.w + x]) {
          if (x < lo) lo = x;
          if (x > hi) hi = x;
        }
    out.push(hi < 0 ? 0 : (hi - lo + 1) / s.h);
  }
  return out;
}

/** How alike two shapes of one height are (normalShape's): what they
    share over what either covers, each centred across (0 to 1). */
export function alikeOf(a, b) {
  const W = Math.max(a.w, b.w);
  const oa = Math.floor((W - a.w) / 2),
    ob = Math.floor((W - b.w) / 2);
  let both = 0,
    either = 0;
  for (let y = 0; y < Math.min(a.h, b.h); y++)
    for (let x = 0; x < W; x++) {
      const ax = x - oa,
        bx = x - ob;
      const A = ax >= 0 && ax < a.w && a.data[y * a.w + ax];
      const B = bx >= 0 && bx < b.w && b.data[y * b.w + bx];
      if (A && B) both++;
      if (A || B) either++;
    }
  return either ? both / either : 0;
}

/** A character's tenths from the top, as they fall on a person standing. */
const BODY_TENTHS = [
  'the top of the head',
  'the face and neck',
  'the shoulders',
  'the chest',
  'the waist',
  'the hips',
  'the thighs',
  'the knees',
  'the shins',
  'the feet',
];
const where = (b, body) =>
  body
    ? `about ${BODY_TENTHS[b]}`
    : `${b * 10}–${b * 10 + 10}% down from its top`;
const hex = (c) =>
  '#' +
  c
    .map((x) => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0'))
    .join('');
const pct = (x) => `${Math.round(x * 100)}%`;
/** Hue (0–360), saturation and lightness (0–1) of [r, g, b]. */
function hsl([r, g, b]) {
  ((r /= 255), (g /= 255), (b /= 255));
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    l = (mx + mn) / 2,
    d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h =
    mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
/** How alike two shapes' outlines are, 0 to 1: what they share over what
    either covers, held down by the tenth whose widths differ most (an arm
    held out against one held in is a thin strip of the area, and plain
    to see). */
export function outlineAlike(a, b) {
  const wa = widthsOf(a),
    wb = widthsOf(b);
  let worst = 1;
  for (let i = 0; i < 10; i++)
    if (Math.max(wa[i], wb[i]) >= 0.05)
      worst = Math.min(worst, Math.min(wa[i], wb[i]) / Math.max(wa[i], wb[i]));
  return (alikeOf(a, b) + worst) / 2;
}

/** The colours one of two shapes' tenths has and the other hasn't: the
    biggest two, [{ b, kind, side, colour }] (side: which has it). */
function colourGaps(c, m) {
  const out = [];
  for (let b = 0; b < 10; b++) {
    const tc = c.bands[b].reduce((s, x) => s + x[0], 0),
      tm = m.bands[b].reduce((s, x) => s + x[0], 0);
    if (tc < 20 || tm < 20) continue;
    // A hue and the hues beside it, and grey with white: light and shade
    // move a colour that far.
    const near = (bands, total, k) =>
      (k >= 12
        ? k === 13
          ? [12, 13, 14]
          : [k, 13]
        : [k - 1, k, k + 1].map((j) => (j + 12) % 12)
      ).reduce((s, j) => s + bands[b][j][0], 0) / total;
    COLOUR_KINDS.forEach((name, k) => {
      const sc = c.bands[b][k][0] / tc,
        sm = m.bands[b][k][0] / tm;
      const nc = near(c.bands, tc, k),
        nm = near(m.bands, tm, k);
      // What has little colour needs more to count.
      const [most, least] = k >= 12 ? [0.25, 0.05] : [0.1, 0.03];
      const of = (x) => [x[1] / x[0], x[2] / x[0], x[3] / x[0]].map(Math.round);
      // A colour said is a strong one (grey only between black and white).
      const strong = (x) =>
        k >= 12 ? k !== 13 : (Math.max(...x) - Math.min(...x)) / 255 >= 0.2;
      if (sc >= most && nm < least && strong(of(c.bands[b][k])))
        out.push({
          b,
          kind: name,
          side: 'concept',
          colour: of(c.bands[b][k]),
          size: sc,
        });
      else if (sm >= most && nc < least && strong(of(m.bands[b][k])))
        out.push({
          b,
          kind: name,
          side: 'model',
          colour: of(m.bands[b][k]),
          size: sm,
        });
    });
  }
  out.sort((x, y) => y.size - x.size);
  // One line a colour: the tenth where most of it is.
  const seen = new Set();
  return out
    .filter((x) => !seen.has(x.side + x.kind) && seen.add(x.side + x.kind))
    .slice(0, 2);
}

/** The concept's view `c` and the model's `m` from the same side (both
    normalShape's): how alike, and the differences worth fixing, biggest
    first, in words (`body`: a character, so heights are named by where
    they fall on it). */
export function compareShapes(c, m, { body = false } = {}) {
  const alike = outlineAlike(c, m);
  const wc = widthsOf(c),
    wm = widthsOf(m);
  const differ = [];
  for (let b = 0; b < 10; b++) {
    const d = wm[b] - wc[b];
    if (Math.abs(d) >= 0.05 && Math.abs(d) >= 0.15 * Math.max(wc[b], wm[b]))
      differ.push({ b, d, size: Math.abs(d) });
  }
  differ.sort((x, y) => y.size - x.size);
  const words = differ
    .slice(0, 2)
    .map(({ b, d }) =>
      wc[b] === 0
        ? `the model reaches out ${pct(wm[b])} of its height ${where(b, body)}, where the concept has nothing`
        : wm[b] === 0
          ? `the model has nothing ${where(b, body)}, where the concept is ${pct(wc[b])} of its height across`
          : `the model is ${d > 0 ? 'wider' : 'narrower'} ${where(b, body)}: ${pct(wm[b])} of its height across, the concept ${pct(wc[b])}`,
    );
  const ac = c.w / c.h,
    am = m.w / m.h;
  if (Math.abs(am - ac) > 0.1 * Math.max(ac, am) && !differ.length)
    words.push(
      `it's ${am.toFixed(2)} as wide as it's tall, the concept ${ac.toFixed(2)}`,
    );
  if (c.bands && m.bands)
    for (const g of colourGaps(c, m))
      words.push(
        g.side === 'concept'
          ? `${where(g.b, body)} the concept has ${g.kind} (${hex(g.colour)}) and the model doesn't`
          : `${where(g.b, body)} the model has ${g.kind} (${hex(g.colour)}) and the concept doesn't`,
      );
  return { alike: Math.round(alike * 100) / 100, words };
}

/** One view's comparison in a line: "front, 84% alike: …". */
export function viewLine(name, v) {
  return `${VIEW_LABELS[name] || name}, ${pct(v.alike)} alike${v.words.length ? `: ${v.words.join('; ')}` : ', nothing to fix in its outline'}`;
}
