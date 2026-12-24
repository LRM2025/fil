import { lookRate } from './lookRender.js';
import { whenFree } from './recBusy.js';

/* Your own eyes on NVIDIA's eye contact (server/eyeContact.js), made in
   this browser once NVIDIA's video is back. NVIDIA decides where each iris
   looks, but it redraws the iris bigger, darker and flatter than an eye
   and loses its catchlights (the window in it), which reads as glassy. So
   in every frame, where NVIDIA put each iris, the speaker's own one is
   moved there from the take as it was (its texture, colour and
   catchlights), kept inside both frames' lids; everything else is
   NVIDIA's. Where NVIDIA moved an iris further than its own size or it's
   half under the lids (a far look, glasses), only its colour and its
   catchlight go onto NVIDIA's. Blinks stay as NVIDIA drew them, and every
   place is averaged over the frames round it as a place on the face, so
   nothing flickers and an iris stays in its eye when the head moves. It tells
   most on a far look in glasses; on near looks the two come out much the same.

   MediaPipe's face landmarker (with the irises) finds the eyes in both
   videos, its code and WebAssembly from jsDelivr (pinned, as
   faces.js's), its model (3.7 MB) from Fil; Mediabunny reads both
   videos and makes the new one, its sound copied as it is. Nothing leaves
   the browser, and it's free. */

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1';
const MODEL = '/models/face_landmarker.task';

// MediaPipe's 478-point face: each eye's opening (its outer corner, along
// the lower lid to the inner one, back along the upper) and its iris (the
// middle, then four on its edge).
export const EYE_RINGS = [
  [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  [
    362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384,
    398,
  ],
];
export const IRISES = [
  [468, 469, 470, 471, 472],
  [473, 474, 475, 476, 477],
];
// An eye open less than this (its height over its width) is blinking: left
// as NVIDIA drew it.
const OPEN = 0.18;
// NVIDIA's iris may be this much smaller or larger than the speaker's.
const SCALE = [0.92, 1.12];
// The iris moved in is this much wider than NVIDIA's, so its rim is the
// speaker's too.
const RING = 1.06;
// Frames each side a place is averaged over, and a weight.
const STEADY = 2,
  WEIGHT_SPAN = 6;
// How far an averaged place may sit from the frame's own, of the iris's
// radius.
const NEAR = 0.06;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/* Where the eyes are. */
/** A face's eyes in a frame `W` × `h` (MediaPipe's landmarks, as shares of
    it): for each, its opening (`ring`, x, y, … in pixels), its iris's
    middle `c` and radius `r`, and how open it is (its height over its
    width); null without a face. */
export function eyesOf(points, W, H) {
  if (!points || points.length < 478) return null;
  const at = (i) => [points[i].x * W, points[i].y * H];
  return EYE_RINGS.map((ring, e) => {
    const iris = IRISES[e].map(at);
    const c = iris[0];
    const r = iris.slice(1).reduce((s, p) => s + dist(p, c), 0) / 4;
    const w = dist(at(ring[0]), at(ring[8])),
      h = dist(at(ring[4]), at(ring[12]));
    return { ring: ring.flatMap(at), c, r, open: h / Math.max(w, 1) };
  });
}

/** A frame's eyes' four corners (x, y each): what holds still on a face
    as it moves, to carry a place from one frame to another. */
const cornersOf = (f) =>
  f.flatMap((eye) => [
    [eye.ring[0], eye.ring[1]],
    [eye.ring[16], eye.ring[17]],
  ]);
/** The move, turn and scale that takes points `from` onto points `to`
    (as many of each) as nearly as it can: `at(p)` a point moved by it,
    `k` its scale. */
export function carry(from, to) {
  const n = from.length;
  let ax = 0,
    ay = 0,
    bx = 0,
    by = 0;
  for (let i = 0; i < n; i++) {
    ax += from[i][0] / n;
    ay += from[i][1] / n;
    bx += to[i][0] / n;
    by += to[i][1] / n;
  }
  let re = 0,
    im = 0,
    den = 0;
  for (let i = 0; i < n; i++) {
    const [ux, uy] = [from[i][0] - ax, from[i][1] - ay],
      [vx, vy] = [to[i][0] - bx, to[i][1] - by];
    re += vx * ux + vy * uy;
    im += vy * ux - vx * uy;
    den += ux * ux + uy * uy;
  }
  if (!(den > 1e-9))
    return { k: 1, at: (p) => [p[0] - ax + bx, p[1] - ay + by] };
  re /= den;
  im /= den;
  return {
    k: Math.hypot(re, im),
    at: (p) => [
      re * (p[0] - ax) - im * (p[1] - ay) + bx,
      im * (p[0] - ax) + re * (p[1] - ay) + by,
    ],
  };
}

/** Each frame's irises (middle `c`, radius `r`, for each eye) averaged over
    the frames `k` each side of it that found a face, each of those carried
    onto this frame's face first (by its eyes' corners): an iris keeps its
    place in its eye however fast the head moves, where an average of its
    places in the picture trailed the eye by up to its own width (a quick turn).
    Null where a frame found no face. */
export function steadied(frames, k = STEADY) {
  const corners = frames.map((f) => (f ? cornersOf(f) : null));
  return frames.map((f, i) => {
    if (!f) return null;
    const sum = [0, 1].map(() => ({ c: [0, 0], r: 0 }));
    let n = 0;
    for (
      let j = Math.max(0, i - k);
      j <= Math.min(frames.length - 1, i + k);
      j++
    ) {
      if (!frames[j]) continue;
      const to = j === i ? null : carry(corners[j], corners[i]);
      for (const e of [0, 1]) {
        const c = to ? to.at(frames[j][e].c) : frames[j][e].c;
        sum[e].c[0] += c[0];
        sum[e].c[1] += c[1];
        sum[e].r += frames[j][e].r * (to ? to.k : 1);
      }
      n++;
    }
    return sum.map((s, e) => {
      // No further than NEAR of its size from where this frame found it:
      // the average takes out a measure's shake, not a real move (a glance
      // as the head turns), which left the take's iris off NVIDIA's with
      // NVIDIA's dark one showing beside it.
      const raw = f[e].c,
        r = s.r / n;
      const [dx, dy] = [s.c[0] / n - raw[0], s.c[1] / n - raw[1]];
      const k = Math.min(1, (NEAR * r) / Math.max(Math.hypot(dx, dy), 1e-9));
      return { c: [raw[0] + dx * k, raw[1] + dy * k], r };
    });
  });
}

/** Each frame's pair of weights averaged over the frames `k` each side of
    it that have them; null where it has none. */
function spread(rows, k = WEIGHT_SPAN) {
  return rows.map((row, i) => {
    if (!row) return null;
    return [0, 1].map((e) => {
      let n = 0,
        sum = 0;
      for (
        let j = Math.max(0, i - k);
        j <= Math.min(rows.length - 1, i + k);
        j++
      )
        if (rows[j]?.[e] != null) {
          sum += rows[j][e];
          n++;
        }
      return n ? sum / n : null;
    });
  });
}

/** Whether point `x`, `y` is inside polygon `pts` (x, y, …). */
function inside(pts, x, y) {
  let yes = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const [ax, ay, bx, by] = [pts[i], pts[i + 1], pts[j], pts[j + 1]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
      yes = !yes;
  }
  return yes;
}

/** How much of an iris (middle `c`, radius `r`) shows between the lids
    (`ring`, the eye's opening): 0–1. */
export function visibleShare(ring, c, r) {
  if (!(r > 0)) return 0;
  let disk = 0,
    both = 0;
  const step = r / 8;
  for (let y = c[1] - r + step / 2; y < c[1] + r; y += step)
    for (let x = c[0] - r + step / 2; x < c[0] + r; x += step) {
      if ((x - c[0]) ** 2 + (y - c[1]) ** 2 > r * r) continue;
      disk++;
      if (inside(ring, x, y)) both++;
    }
  return disk ? both / disk : 0;
}

/** Where every frame's irises go, from the take's eyes (`own`) and
    NVIDIA's (`made`), each frame's eyesOf: their places and sizes
    averaged on the face (steadied: oc, orad, mc, mrad), and how much of each eye is the
    speaker's whole iris rather than only its colour (`whole`, 0–1: all
    of it where NVIDIA moved it less than ~0.6 of its size and it shows,
    none past its whole size or half under the lids). `same` is
    sameWeights's, from how bright the irises are. */
export function planEyes(own, made) {
  const n = Math.min(own.length, made.length);
  own = own.slice(0, n);
  made = made.slice(0, n);
  const so = steadied(own),
    sm = steadied(made);
  const pick = (rows, key) => rows.map((f) => f && f.map((eye) => eye[key]));
  const oc = pick(so, 'c'),
    orad = pick(so, 'r'),
    mc = pick(sm, 'c'),
    mrad = pick(sm, 'r');
  const raw = own.map((o, i) =>
    o && made[i]
      ? [0, 1].map((e) => {
          const move = dist(mc[i][e], oc[i][e]) / Math.max(orad[i][e], 1e-3);
          const shows = visibleShare(o[e].ring, oc[i][e], orad[i][e]);
          return (
            clamp((1 - move) / 0.4, 0, 1) * clamp((shows - 0.55) / 0.2, 0, 1)
          );
        })
      : null,
  );
  return { n, own, made, oc, orad, mc, mrad, whole: spread(raw), same: null };
}

/** From each frame's brightness gap (`gaps`, gapOf's for each eye, null
    where it wasn't measured): how much the speaker's whole iris belongs
    where NVIDIA's is (0–1), averaged over the frames round it. A gap
    past 10 levels (of 255) is lid skin or glare on glasses moved in
    where an iris should be: none of it past 25. */
export function sameWeights(gaps) {
  return spread(gaps.map((g) => g || [null, null])).map((row) =>
    row.map((g) =>
      g == null ? null : clamp(1 - (Math.abs(g) - 10) / 15, 0, 1),
    ),
  );
}

/** Frame `i`'s eye `e`, by plan `p` (planEyes's, its `same` set), in
    frames `W` × `H`: where it goes (placeOf's), or null where it's left
    as NVIDIA drew it (no face, or a blink). */
export function eyeAt(p, i, e, W, H) {
  const o = p.own[i]?.[e],
    m = p.made[i]?.[e];
  if (!o || !m || o.open < OPEN || m.open < OPEN) return null;
  const whole = (p.whole[i]?.[e] ?? 0) * (p.same?.[i]?.[e] ?? 0);
  return placeOf(
    {
      M: p.mc[i][e],
      R: p.mrad[i][e],
      O: p.oc[i][e],
      Or: p.orad[i][e],
      ringM: m.ring,
      ringO: o.ring,
      whole,
    },
    W,
    H,
  );
}

/** An eye's move (`at`: NVIDIA's iris middle `M` and radius `R`, the
    take's `O` and `Or`, each frame's opening `ringM` and `ringO`, `whole`
    eyeAt's) in frames `W` × `H`, with how much it's scaled (`s`), the
    box of NVIDIA's frame it changes (`box`) and the part of the take's
    frame it's moved from (`from`), each { x, y, w, h }; null when too
    small to change. */
export function placeOf(at, W, H) {
  const { M, R, O, Or } = at;
  const s = clamp(R / Math.max(Or, 1e-3), SCALE[0], SCALE[1]);
  const x0 = Math.max(0, Math.trunc(M[0] - 4 * R)),
    y0 = Math.max(0, Math.trunc(M[1] - 4 * R));
  const x1 = Math.min(W, x0 + Math.trunc(8 * R) + 2),
    y1 = Math.min(H, y0 + Math.trunc(8 * R) + 2);
  if (x1 - x0 < 4 || y1 - y0 < 4) return null;
  // The take's pixels: what the box is drawn from (and a little round it
  // for the curve between them), and round its iris, for its colour.
  const px = Math.trunc(O[0] - 2.2 * Or),
    py = Math.trunc(O[1] - 2.2 * Or),
    size = Math.trunc(4.4 * Or) + 2;
  const fx0 = Math.max(0, Math.floor(Math.min(O[0] + (x0 - M[0]) / s - 3, px))),
    fy0 = Math.max(0, Math.floor(Math.min(O[1] + (y0 - M[1]) / s - 3, py)));
  const fx1 = Math.min(
      W,
      Math.ceil(Math.max(O[0] + (x1 - M[0]) / s + 3, px + size)),
    ),
    fy1 = Math.min(
      H,
      Math.ceil(Math.max(O[1] + (y1 - M[1]) / s + 3, py + size)),
    );
  if (fx1 - fx0 < 4 || fy1 - fy0 < 4) return null;
  return {
    ...at,
    s,
    patch: { x: px, y: py, size },
    box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    from: { x: fx0, y: fy0, w: fx1 - fx0, h: fy1 - fy0 },
  };
}

/* Masks, each a share (0–1) a pixel of a box `w` × `h`, drawn four times
   finer and averaged down. */
/** Polygon `pts` (x, y, … in the box's pixels) filled. */
function polygonMask(pts, w, h) {
  const P = pts.map((v) => Math.round(v * 4));
  const out = new Float32Array(w * h);
  const xs = [];
  for (let v = 0; v < h * 4; v++) {
    xs.length = 0;
    for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
      const [ax, ay, bx, by] = [P[i], P[i + 1], P[j], P[j + 1]];
      if (ay <= v !== by <= v) xs.push(ax + ((v - ay) * (bx - ax)) / (by - ay));
    }
    xs.sort((a, b) => a - b);
    const row = (v >> 2) * w;
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (
        let u = Math.max(0, Math.ceil(xs[k])),
          end = Math.min(w * 4 - 1, Math.floor(xs[k + 1]));
        u <= end;
        u++
      )
        out[row + (u >> 2)] += 1 / 16;
  }
  return out;
}
/** A disc, its middle `c` (in the box's pixels) and radius `r`. */
function discMask(c, r, w, h) {
  const cx = Math.round(c[0] * 4),
    cy = Math.round(c[1] * 4),
    R = Math.round(r * 4);
  const out = new Float32Array(w * h);
  for (let v = Math.max(0, cy - R); v <= Math.min(h * 4 - 1, cy + R); v++)
    for (let u = Math.max(0, cx - R); u <= Math.min(w * 4 - 1, cx + R); u++)
      if ((u - cx) ** 2 + (v - cy) ** 2 <= R * R)
        out[(v >> 2) * w + (u >> 2)] += 1 / 16;
  return out;
}
/** Mask `m` drawn in by a pixel, up and left. */
function shrink(m, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = m[y * w + x];
      if (x > 0) v = Math.min(v, m[y * w + x - 1]);
      if (y > 0)
        v = Math.min(v, m[(y - 1) * w + x], x > 0 ? m[(y - 1) * w + x - 1] : v);
      out[y * w + x] = v;
    }
  return out;
}
/** Mask `m` drawn in by `n` pixels all round. */
function drawnIn(m, w, h, n) {
  const row = new Float32Array(w * h),
    out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 1;
      for (let k = Math.max(0, x - n); k <= Math.min(w - 1, x + n); k++)
        v = Math.min(v, m[y * w + k]);
      row[y * w + x] = v;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 1;
      for (let k = Math.max(0, y - n); k <= Math.min(h - 1, y + n); k++)
        v = Math.min(v, row[k * w + x]);
      out[y * w + x] = v;
    }
  return out;
}
/** Plane `m` (`w` × `h`, `ch` values a pixel) blurred by `sigma` pixels. */
function blur(m, w, h, sigma, ch = 1) {
  const n = Math.round(sigma * 8 + 1) | 1,
    half = n >> 1;
  const k = Array.from({ length: n }, (_, i) =>
    Math.exp(-((i - half) ** 2) / (2 * sigma * sigma)),
  );
  const total = k.reduce((a, b) => a + b, 0);
  for (let i = 0; i < n; i++) k[i] /= total;
  // The edge mirrored, not repeated (as OpenCV's default).
  const edge = (i, len) =>
    len < 2
      ? 0
      : i < 0
        ? Math.min(len - 1, -i)
        : i >= len
          ? Math.max(0, 2 * len - 2 - i)
          : i;
  const tmp = new Float32Array(m.length),
    out = new Float32Array(m.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < ch; c++) {
        let v = 0;
        for (let i = 0; i < n; i++)
          v += k[i] * m[(y * w + edge(x + i - half, w)) * ch + c];
        tmp[(y * w + x) * ch + c] = v;
      }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < ch; c++) {
        let v = 0;
        for (let i = 0; i < n; i++)
          v += k[i] * tmp[(edge(y + i - half, h) * w + x) * ch + c];
        out[(y * w + x) * ch + c] = v;
      }
  return out;
}

/* Pixels: a part of a frame as getImageData gives it ({ data (RGBA), x, y,
   w, h }, in the frame's pixels). */
/** The curve's weights between four pixels (OpenCV's cubic). */
function cubic(t, out) {
  const a = -0.75;
  for (let i = 0; i < 4; i++) {
    const x = Math.abs(i - 1 - t);
    out[i] =
      x <= 1
        ? (a + 2) * x ** 3 - (a + 3) * x ** 2 + 1
        : x < 2
          ? a * x ** 3 - 5 * a * x ** 2 + 8 * a * x - 4 * a
          : 0;
  }
}
/** Part `px` sampled at frame point `x`, `y` on a curve, into `out` at
    `o` (RGB); beyond its edge, its edge. */
function sampleCubic(px, x, y, out, o, wx, wy) {
  const lx = x - px.x,
    ly = y - px.y;
  const ix = Math.floor(lx),
    iy = Math.floor(ly);
  cubic(lx - ix, wx);
  cubic(ly - iy, wy);
  let r = 0,
    g = 0,
    b = 0;
  for (let j = 0; j < 4; j++) {
    const yy = clamp(iy - 1 + j, 0, px.h - 1);
    for (let i = 0; i < 4; i++) {
      const k = wx[i] * wy[j],
        q = (yy * px.w + clamp(ix - 1 + i, 0, px.w - 1)) * 4;
      r += k * px.data[q];
      g += k * px.data[q + 1];
      b += k * px.data[q + 2];
    }
  }
  out[o] = r;
  out[o + 1] = g;
  out[o + 2] = b;
}

// Lab as OpenCV keeps it in bytes: L 0–255, a and b about 128.
const toLinear = (v) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const toGamma = (v) =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
const fLab = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const fBack = (f) => (f ** 3 > 0.008856 ? f ** 3 : (f - 16 / 116) / 7.787);
/** RGB `rgb` (0–255, 3 a pixel) as Lab. */
function labOf(rgb) {
  const out = new Float32Array(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    const R = toLinear(clamp(rgb[i], 0, 255) / 255),
      G = toLinear(clamp(rgb[i + 1], 0, 255) / 255),
      B = toLinear(clamp(rgb[i + 2], 0, 255) / 255);
    const X = (0.412453 * R + 0.35758 * G + 0.180423 * B) / 0.950456,
      Y = 0.212671 * R + 0.71516 * G + 0.072169 * B,
      Z = (0.019334 * R + 0.119193 * G + 0.950227 * B) / 1.088754;
    const fy = fLab(Y);
    out[i] = (Y > 0.008856 ? 116 * fy - 16 : 903.3 * Y) * 2.55;
    out[i + 1] = 500 * (fLab(X) - fy) + 128;
    out[i + 2] = 200 * (fy - fLab(Z)) + 128;
  }
  return out;
}
/** Lab `lab` (labOf's) as RGB, 0–255. */
function rgbOf(lab) {
  const out = new Float32Array(lab.length);
  for (let i = 0; i < lab.length; i += 3) {
    const L = clamp(lab[i], 0, 255) / 2.55,
      fy = (L + 16) / 116;
    const fx = fy + (clamp(lab[i + 1], 0, 255) - 128) / 500,
      fz = fy - (clamp(lab[i + 2], 0, 255) - 128) / 200;
    const Y = L > 7.9996 ? fy ** 3 : L / 903.3,
      X = 0.950456 * fBack(fx),
      Z = 1.088754 * fBack(fz);
    const rgb = [
      3.240479 * X - 1.53715 * Y - 0.498535 * Z,
      -0.969256 * X + 1.875991 * Y + 0.041556 * Z,
      0.055648 * X - 0.204043 * Y + 1.057311 * Z,
    ];
    for (let c = 0; c < 3; c++)
      out[i + c] = clamp(toGamma(clamp(rgb[c], 0, 1)) * 255, 0, 255);
  }
  return out;
}
/** Values `vs`' `p`th percentile (between the two nearest, as NumPy's). */
function percentile(vs, p) {
  const s = Float64Array.from(vs).sort();
  const at = (p / 100) * (s.length - 1),
    lo = Math.floor(at);
  return lo + 1 < s.length ? s[lo] + (s[lo + 1] - s[lo]) * (at - lo) : s[lo];
}
const median = (vs) => percentile(vs, 50);

/** Region `px`'s RGB as numbers, 3 a pixel. */
function rgbIn(px) {
  const out = new Float32Array(px.w * px.h * 3);
  for (let i = 0, q = 0; i < out.length; i += 3, q += 4) {
    out[i] = px.data[q];
    out[i + 1] = px.data[q + 1];
    out[i + 2] = px.data[q + 2];
  }
  return out;
}
/** The take's iris moved onto NVIDIA's (placeOf's `at`), in `at.box`:
    its RGB, 3 a pixel. */
function movedIris(own, at) {
  const { box, M, O, s } = at;
  const out = new Float32Array(box.w * box.h * 3);
  const wx = new Float64Array(4),
    wy = new Float64Array(4);
  for (let y = 0; y < box.h; y++)
    for (let x = 0; x < box.w; x++)
      sampleCubic(
        own,
        O[0] + (box.x + x - M[0]) / s,
        O[1] + (box.y + y - M[1]) / s,
        out,
        (y * box.w + x) * 3,
        wx,
        wy,
      );
  return out;
}
/** NVIDIA's frame's opening for `at`, as a mask of its box. */
const madeOpening = (at) => {
  const { box } = at;
  const pts = at.ringM.map((v, i) => v - (i % 2 ? box.y : box.x));
  return blur(
    shrink(polygonMask(pts, box.w, box.h), box.w, box.h),
    box.w,
    box.h,
    0.7,
  );
};

/** How much brighter the take's iris moved in is than NVIDIA's where it
    goes (`made` and `own`: parts of each frame, placeOf's `at`): the gap
    between their middle brightness (of 255), or null when too little
    shows. A catchlight doesn't move the middle. */
export function gapOf(made, own, at) {
  const { box } = at;
  const mOpen = madeOpening(at);
  const core = discMask(
    [at.M[0] - box.x, at.M[1] - box.y],
    at.R * 0.8,
    box.w,
    box.h,
  );
  const moved = labOf(movedIris(own, at)),
    there = labOf(rgbIn(made));
  const a = [],
    b = [];
  for (let i = 0; i < box.w * box.h; i++)
    if (core[i] * mOpen[i] > 0.5) {
      a.push(moved[i * 3]);
      b.push(there[i * 3]);
    }
  return a.length < 6 ? null : median(a) - median(b);
}

/** NVIDIA's iris given the take's colour and catchlight (`region`, its
    box's RGB; `own`, the take's part; `at`; the box's masks): its RGB. */
function colourOnly(region, own, at, mOpen, disc) {
  const { box, O, Or, M, s, patch } = at;
  // The take's iris: inside its disc and its lids.
  const x0 = Math.max(0, patch.x),
    y0 = Math.max(0, patch.y);
  const pw = Math.min(patch.x + patch.size, own.x + own.w) - x0,
    ph = Math.min(patch.y + patch.size, own.y + own.h) - y0;
  if (pw < 3 || ph < 3) return region;
  const rgb = new Float32Array(pw * ph * 3);
  for (let y = 0; y < ph; y++)
    for (let x = 0; x < pw; x++) {
      const q = ((y0 + y - own.y) * own.w + (x0 + x - own.x)) * 4;
      rgb.set(
        [own.data[q], own.data[q + 1], own.data[q + 2]],
        (y * pw + x) * 3,
      );
    }
  const ring = at.ringO.map((v, i) => Math.round(v - (i % 2 ? y0 : x0)));
  const cx = Math.round(O[0] - x0),
    cy = Math.round(O[1] - y0),
    cr = Math.max(1, Math.trunc(Or * 0.9));
  const ownSel = new Uint8Array(pw * ph);
  let nOwn = 0;
  for (let y = 0; y < ph; y++)
    for (let x = 0; x < pw; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= cr * cr && inside(ring, x, y)) {
        ownSel[y * pw + x] = 1;
        nOwn++;
      }
  const n = box.w * box.h;
  const madeSel = new Uint8Array(n);
  let nMade = 0;
  for (let i = 0; i < n; i++)
    if (disc[i] * mOpen[i] > 0.5) {
      madeSel[i] = 1;
      nMade++;
    }
  if (nOwn < 6 || nMade < 6) return region;
  const labO = labOf(rgb),
    labM = labOf(region);
  // Each iris's colour and spread, its brightest part (highlights) left out.
  const stats = (lab, sel) => {
    const L = [];
    for (let i = 0; i < sel.length; i++) if (sel[i]) L.push(lab[i * 3]);
    const top = percentile(L, 85);
    const mu = [0, 0, 0];
    let k = 0,
      sq = 0;
    for (let i = 0; i < sel.length; i++)
      if (sel[i] && lab[i * 3] <= top) {
        for (let c = 0; c < 3; c++) mu[c] += lab[i * 3 + c];
        sq += lab[i * 3] ** 2;
        k++;
      }
    for (let c = 0; c < 3; c++) mu[c] /= k;
    return { mu, sd: Math.sqrt(Math.max(0, sq / k - mu[0] ** 2)) + 1e-3 };
  };
  const so = stats(labO, ownSel),
    sm = stats(labM, madeSel);
  const spreadK = clamp(so.sd / sm.sd, 0.8, 1.4),
    lift = clamp(so.mu[0] - sm.mu[0], -12, 12);
  const lab = new Float32Array(labM.length);
  for (let i = 0; i < n; i++) {
    lab[i * 3] = clamp(
      (labM[i * 3] - sm.mu[0]) * spreadK + sm.mu[0] + lift,
      0,
      255,
    );
    lab[i * 3 + 1] = labM[i * 3 + 1] + so.mu[1] - sm.mu[1];
    lab[i * 3 + 2] = labM[i * 3 + 2] + so.mu[2] - sm.mu[2];
  }
  const recoloured = rgbOf(lab);
  const out = new Float32Array(region.length);
  for (let i = 0; i < n; i++) {
    const al = disc[i] * mOpen[i] * 0.9;
    for (let c = 0; c < 3; c++)
      out[i * 3 + c] =
        region[i * 3 + c] * (1 - al) + recoloured[i * 3 + c] * al;
  }
  // Its catchlight: a small, compact bright spot on the take's iris, put
  // at the same place on NVIDIA's.
  const L = new Float32Array(pw * ph);
  for (let i = 0; i < L.length; i++) L[i] = labO[i * 3];
  const vals = [];
  for (let i = 0; i < L.length; i++) if (ownSel[i]) vals.push(L[i]);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(
    vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length,
  );
  const bright = Math.max(percentile(vals, 97), mean + 2.2 * sd);
  const spot = spotOf(L, ownSel, bright, pw, ph, Math.PI * Or * Or);
  if (!spot) return out;
  const near = medianOf(L, pw, ph);
  const excess = new Float32Array(pw * ph);
  for (let y = 0; y < ph; y++)
    for (let x = 0; x < pw; x++) {
      let on = 0;
      for (let dy = -1; dy <= 1 && !on; dy++)
        for (let dx = -1; dx <= 1 && !on; dx++) {
          const xx = x + dx,
            yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < pw && yy < ph && spot[yy * pw + xx])
            on = 1;
        }
      if (on)
        excess[y * pw + x] = Math.max(0, L[y * pw + x] - near[y * pw + x]);
    }
  // Onto NVIDIA's iris: the take's iris middle to NVIDIA's, scaled.
  const tx = M[0] - s * O[0] + x0 * s - box.x,
    ty = M[1] - s * O[1] + y0 * s - box.y;
  let moved = new Float32Array(n);
  for (let y = 0; y < box.h; y++)
    for (let x = 0; x < box.w; x++) {
      const u = (x - tx) / s,
        v = (y - ty) / s;
      const iu = Math.floor(u),
        iv = Math.floor(v),
        fu = u - iu,
        fv = v - iv;
      let acc = 0;
      for (const [du, dv, k] of [
        [0, 0, (1 - fu) * (1 - fv)],
        [1, 0, fu * (1 - fv)],
        [0, 1, (1 - fu) * fv],
        [1, 1, fu * fv],
      ]) {
        const uu = iu + du,
          vv = iv + dv;
        if (uu >= 0 && vv >= 0 && uu < pw && vv < ph)
          acc += k * excess[vv * pw + uu];
      }
      moved[y * box.w + x] = acc;
    }
  moved = blur(moved, box.w, box.h, 0.5);
  for (let i = 0; i < n; i++) {
    const add = moved[i] * disc[i] * mOpen[i] * 0.9;
    for (let c = 0; c < 3; c++) out[i * 3 + c] += add;
  }
  return out;
}
/** The catchlight among `L`'s pixels brighter than `bright` inside `sel`
    (`w` × `h`): the largest spot touching corners counts as one, no
    larger than an eighth of the iris's `area` and not a streak; a mask,
    or null. */
function spotOf(L, sel, bright, w, h, area) {
  const label = new Int32Array(w * h).fill(-1);
  let best = null;
  for (let start = 0; start < w * h; start++) {
    if (label[start] !== -1 || !sel[start] || !(L[start] > bright)) continue;
    const id = start,
      todo = [start],
      px = [];
    label[start] = id;
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    while (todo.length) {
      const q = todo.pop();
      px.push(q);
      const x = q % w,
        y = (q / w) | 0;
      [x0, y0, x1, y1] = [
        Math.min(x0, x),
        Math.min(y0, y),
        Math.max(x1, x),
        Math.max(y1, y),
      ];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx,
            yy = y + dy,
            k = yy * w + xx;
          if (
            xx >= 0 &&
            yy >= 0 &&
            xx < w &&
            yy < h &&
            label[k] === -1 &&
            sel[k] &&
            L[k] > bright
          ) {
            label[k] = id;
            todo.push(k);
          }
        }
    }
    const bw = x1 - x0 + 1,
      bh = y1 - y0 + 1;
    if (
      px.length > 0.12 * area ||
      Math.max(bw, bh) > 2.5 * Math.max(1, Math.min(bw, bh)) + 1
    )
      continue;
    if (!best || px.length > best.length) best = px;
  }
  if (!best) return null;
  const mask = new Uint8Array(w * h);
  for (const q of best) mask[q] = 1;
  return mask;
}
/** Each of `L`'s pixels (`w` × `h`, as bytes) the middle of the 5 × 5 round
    it, its edge repeated. */
function medianOf(L, w, h) {
  const out = new Float32Array(w * h),
    win = new Float32Array(25);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let k = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          win[k++] = Math.trunc(
            clamp(
              L[clamp(y + dy, 0, h - 1) * w + clamp(x + dx, 0, w - 1)],
              0,
              255,
            ),
          );
      out[y * w + x] = win.sort()[12];
    }
  return out;
}

/** An eye put back (`at`: eyeAt's): NVIDIA's frame's box (`made`, changed
    in place) given the take's own iris from its part of the take's frame
    (`own`), kept inside both frames' lids, as much of it as `at.whole`
    says, and the take's colour and catchlight on NVIDIA's iris for the
    rest. */
export function pasteEye(made, own, at) {
  const { box, M, O, s, R } = at;
  const { w, h } = box;
  const region = rgbIn(made);
  const mOpen = madeOpening(at);
  // The take's opening, drawn in by a tenth of the iris: its lids' edge
  // (lashes, the corner's skin) isn't iris, and the landmarks put it a
  // pixel or two out.
  const oOpen = blur(
    drawnIn(
      polygonMask(
        at.ringO.map(
          (v, i) => (v - O[i % 2]) * s + M[i % 2] - (i % 2 ? box.y : box.x),
        ),
        w,
        h,
      ),
      w,
      h,
      Math.max(1, Math.round(0.1 * R)),
    ),
    w,
    h,
    0.7,
  );
  const disc = blur(
    discMask([M[0] - box.x, M[1] - box.y], R * RING, w, h),
    w,
    h,
    0.8,
  );
  const whole = clamp(at.whole || 0, 0, 1);
  // Where the take's lids hid its iris but NVIDIA's show theirs (a look to
  // the side: the iris against the eye's corner), there's none of the
  // take's to move in. Left as NVIDIA drew it, that part was a black
  // crescent beside the speaker's own iris: it gets the take's colour
  // instead, as a far look does.
  let hidden = 0;
  for (let i = 0; i < w * h; i++) hidden += disc[i] * mOpen[i] * (1 - oOpen[i]);
  const out =
    whole < 1 - 1e-3 || hidden > 2
      ? colourOnly(region, own, at, mOpen, disc)
      : null;
  const iris = whole > 1e-3 ? movedIris(own, at) : null;
  for (let i = 0; i < w * h; i++) {
    const al = disc[i] * mOpen[i] * oOpen[i];
    for (let c = 0; c < 3; c++) {
      const under = out ? out[i * 3 + c] : region[i * 3 + c];
      const full = iris ? under * (1 - al) + iris[i * 3 + c] * al : 0;
      const v = out ? whole * full + (1 - whole) * out[i * 3 + c] : full;
      made.data[i * 4 + c] = clamp(Math.round(v), 0, 255);
    }
    made.data[i * 4 + 3] = 255;
  }
}

/* The videos. */
/** A new face landmarker, each video's own: on the graphics card where it
    can be, else the processor. In `mode` 'VIDEO' it follows a face from
    frame to frame on its own clock (detectForVideo); in 'IMAGE' it reads
    each frame by itself (detect). */
export async function markerOf(mode = 'VIDEO') {
  const { FilesetResolver, FaceLandmarker } = await import(
    /* @vite-ignore */ `${VISION}/vision_bundle.mjs`
  );
  const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
  const make = (delegate) =>
    FaceLandmarker.createFromOptions(files, {
      baseOptions: {
        modelAssetPath: new URL(MODEL, location.href).href,
        delegate,
      },
      runningMode: mode,
      numFaces: 1,
    });
  return make('GPU').catch(() => make('CPU'));
}
/** Part `r` ({ x, y, w, h }) of canvas `cv`'s picture. */
const partOf = (cv, r) => ({
  ...r,
  data: cv.getContext('2d').getImageData(r.x, r.y, r.w, r.h).data,
});
// A turn for the rest of the page. Not a timer: a tab behind others, as one
// finishing an agent's takes usually is, gets one of those a minute at worst.
const turn = () =>
  new Promise((ok) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      ok();
    };
    port2.postMessage(0);
  });
const stoppedError = () =>
  Object.assign(new Error('Stopped.'), { stopped: true });

/** Video file `made` (NVIDIA's eye contact of video file `own`, frame for
    frame) with the speaker's own eyes put back: an MP4 File named `name`,
    no larger than `most` bytes, or null when it found no eyes to put
    back. `progress(0–1)` hears how far it's got; `stopped()` ends it
    (with an error marked `stopped`). */
export async function realEyes(
  own,
  made,
  { name, most = null, progress, stopped = () => false },
) {
  const mb = await import('mediabunny');
  const inOwn = new mb.Input({
      source: new mb.BlobSource(own),
      formats: mb.ALL_FORMATS,
    }),
    inMade = new mb.Input({
      source: new mb.BlobSource(made),
      formats: mb.ALL_FORMATS,
    });
  try {
    const unread = () => new Error('These videos can’t be read here.');
    const [tOwn, tMade] = await Promise.all([
      inOwn.getPrimaryVideoTrack(),
      inMade.getPrimaryVideoTrack(),
    ]).catch(() => {
      throw unread();
    });
    if (
      !tOwn ||
      !tMade ||
      !(await tOwn.canDecode()) ||
      !(await tMade.canDecode())
    )
      throw unread();
    const W = await tMade.getDisplayWidth(),
      H = await tMade.getDisplayHeight();
    if (
      (await tOwn.getDisplayWidth()) !== W ||
      (await tOwn.getDisplayHeight()) !== H
    )
      throw new Error('NVIDIA’s video isn’t the size of yours.');
    const len = await inMade.computeDuration();
    const rate = lookRate(made.size, len, most);
    if (!rate)
      throw new Error(
        `This video is too long to keep: a file can be ${Math.round(most / 1e6)} MB at most.`,
      );

    // Where the eyes are in both, frame by frame, and how bright each
    // iris is where it'd go.
    // Each frame looked at by itself: followed from frame to frame, the
    // landmarker eases its points, and they trail a quick turn by a few
    // pixels (the take's iris then went in off NVIDIA's). steadied takes
    // out the shake that leaves.
    const [mOwn, mMade] = await Promise.all([
      markerOf('IMAGE'),
      markerOf('IMAGE'),
    ]);
    const ownEyes = [],
      madeEyes = [],
      gaps = [];
    try {
      const a = new mb.CanvasSink(tOwn, { poolSize: 2 }).canvases(),
        b = new mb.CanvasSink(tMade, { poolSize: 2 }).canvases();
      for (;;) {
        await whenFree();
        if (stopped()) throw stoppedError();
        const [fa, fb] = await Promise.all([a.next(), b.next()]);
        if (fa.done || fb.done) {
          await Promise.all([a.return(), b.return()]);
          break;
        }
        const eo = eyesOf(
            mOwn.detect(fa.value.canvas)?.faceLandmarks?.[0],
            W,
            H,
          ),
          em = eyesOf(mMade.detect(fb.value.canvas)?.faceLandmarks?.[0], W, H);
        ownEyes.push(eo);
        madeEyes.push(em);
        gaps.push(
          eo && em
            ? [0, 1].map((e) => {
                if (eo[e].open < OPEN || em[e].open < OPEN) return null;
                const at = placeOf(
                  {
                    M: em[e].c,
                    R: em[e].r,
                    O: eo[e].c,
                    Or: eo[e].r,
                    ringM: em[e].ring,
                    ringO: eo[e].ring,
                  },
                  W,
                  H,
                );
                return at
                  ? gapOf(
                      partOf(fb.value.canvas, at.box),
                      partOf(fa.value.canvas, at.from),
                      at,
                    )
                  : null;
              })
            : null,
        );
        progress?.(
          len > 0 ? Math.min(0.5, (fb.value.timestamp / len) * 0.5) : 0,
        );
        if (ownEyes.length % 4 === 0) await turn();
      }
    } finally {
      mOwn.close?.();
      mMade.close?.();
    }
    const plan = planEyes(ownEyes, madeEyes);
    plan.same = sameWeights(gaps);
    if (!gaps.some((g) => g?.some((v) => v != null))) return null;

    // NVIDIA's video again, each frame with the eyes put back.
    const codec = await mb.getFirstEncodableVideoCodec(
      ['avc', 'hevc', 'vp9', 'av1'],
      { width: W, height: H, bitrate: rate },
    );
    if (!codec) throw new Error('This browser can’t make videos. Try Chrome.');
    const cv =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(W, H)
        : Object.assign(document.createElement('canvas'), {
            width: W,
            height: H,
          });
    const g = cv.getContext('2d');
    const takes = new mb.CanvasSink(tOwn, { poolSize: 2 }).canvases();
    let i = 0,
      chain = Promise.resolve();
    const frame = async (sample) => {
      await whenFree();
      const k = i++;
      const take = await takes.next();
      sample.draw(g, 0, 0, W, H);
      if (!take.done && k < plan.n)
        for (const e of [0, 1]) {
          const at = eyeAt(plan, k, e, W, H);
          if (!at) continue;
          const box = partOf(cv, at.box);
          pasteEye(box, partOf(take.value.canvas, at.from), at);
          g.putImageData(new ImageData(box.data, box.w, box.h), box.x, box.y);
        }
      return cv;
    };
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget(),
    });
    const conv = await mb.Conversion.init({
      input: inMade,
      output,
      video: {
        codec,
        quality: new mb.Quality({ bitrate: rate }),
        keyFrameInterval: 2,
        forceTranscode: true,
        allowTransformationMetadata: false,
        // One at a time, in order: each frame is the take's same frame.
        process: (sample) => (chain = chain.then(() => frame(sample))),
        processedWidth: W,
        processedHeight: H,
      },
      showWarnings: false,
    });
    if (!conv.isValid) throw new Error('This video can’t be made again here.');
    conv.onProgress = (k) => {
      if (stopped()) conv.cancel();
      else progress?.(0.5 + Math.min(0.99, k) * 0.5);
    };
    try {
      await conv.execute();
    } finally {
      await takes.return();
    }
    if (stopped()) throw stoppedError();
    progress?.(1);
    return new File([output.target.buffer], name, { type: 'video/mp4' });
  } finally {
    inOwn.dispose?.();
    inMade.dispose?.();
  }
}
