import { deviceParts, FINISHES } from './deviceDrawings.js';
import { GRADIENTS, GRADIENT_WALLPAPERS, presetOf } from './wallpapers.js';

/* What a Lottie or Rive animation, or a page, is made into as a video
   (motionExport.js, MotionExport.jsx): its size at each resolution and
   shape, how long it runs and, for a page, where it's scrolled at each
   moment, as someone recording it would: still at the top for a moment,
   easing into a steady speed, easing to a stop at the bottom, still
   there for a moment. Pure. */

/** Resolutions, by the short side: [short, label]. */
export const SHORTS = [
  [720, '720p'],
  [1080, '1080p'],
  [1440, '1440p'],
  [2160, '4K'],
];
export const RATES = [24, 30, 60];
/** What it's made as: a video (an MP4, or a see-through WebM) or a GIF,
    which loops by itself (for a README, Dribbble, a slide). */
export const FORMATS = [
  ['mp4', 'Video'],
  ['gif', 'GIF'],
];
/** A GIF's sizes (its short side) and frames a second, as the video
    editor's (video/render.js). */
export const GIF_SHORTS = [
  [360, '360p'],
  [480, '480p'],
  [720, '720p'],
];
export const GIF_RATES = [10, 15, 24];

/** A page's shapes, each laid out at the window it's seen in: a desktop
    browser's for the wide ones, a phone's for 9:16. */
export const PAGE_SHAPES = [
  { id: '16:9', label: '16:9', tip: 'Desktop', lay: { w: 1440, h: 810 } },
  {
    id: '4:3',
    label: '4:3',
    tip: 'Desktop, taller',
    lay: { w: 1440, h: 1080 },
  },
  { id: '1:1', label: '1:1', tip: 'Square', lay: { w: 1080, h: 1080 } },
  { id: '4:5', label: '4:5', tip: 'Portrait', lay: { w: 1080, h: 1350 } },
  { id: '9:16', label: '9:16', tip: 'Phone', lay: { w: 390, h: 693 } },
];
/** An animation's shapes: its own, or a frame it's fitted in. */
export const MOTION_SHAPES = [
  { id: 'own', label: 'Its own' },
  { id: '16:9', label: '16:9' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '9:16', label: '9:16' },
];
/** How fast a page scrolls, in its own pixels a second: [px, label]. */
export const SPEEDS = [
  [150, 'Slow'],
  [300, 'Easy'],
  [500, 'Brisk'],
  [900, 'Fast'],
];
export const SPEED_MIN = 50,
  SPEED_MAX = 2000;
/** How long a page holds still at its top and at its bottom: [s, label]. */
export const HOLDS = [
  [0, 'None'],
  [1, '1 s'],
  [2, '2 s'],
];
/** What's behind an animation: [id, label, colour] (clear: a WebM). */
export const BACKS = [
  ['white', 'White', '#ffffff'],
  ['black', 'Black', '#000000'],
  ['clear', 'Clear', null],
];
/** How many times a Lottie plays, and a Rive state machine's lengths. */
export const PLAYS = [1, 2, 3, 5];
export const RIVE_LENGTHS = [3, 5, 10, 20];
// The longest video made, in seconds.
export const MOST_SECONDS = 600;

const even = (n) => Math.max(2, 2 * Math.round(n / 2));
/** Shape `id` ('16:9') as width over height, or null. */
export function ratioOf(id) {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(String(id || ''));
  return m && +m[2] > 0 ? +m[1] / +m[2] : null;
}
/** A frame `ratio` wide to tall, `short` pixels on its short side, even
    both ways (as video encoders need): { w, h }. */
export function frameSize(ratio, short) {
  const r = ratio > 0 && isFinite(ratio) ? ratio : 1;
  return r >= 1
    ? { w: even(short * r), h: even(short) }
    : { w: even(short), h: even(short / r) };
}
/** Where a `w` × `h` picture is drawn, as large as fits in a `W` × `H`
    frame, in its middle: { x, y, w, h }. */
export function fitIn(w, h, W, H) {
  const k = Math.min(W / Math.max(1, w), H / Math.max(1, h));
  const dw = w * k,
    dh = h * k;
  return { x: (W - dw) / 2, y: (H - dh) / 2, w: dw, h: dh };
}
/** Bits a second for a clear video of `w` × `h` at `fps` (as the video
    editor's export). */
export const bitsFor = (w, h, fps) =>
  Math.round(Math.min(60e6, Math.max(2e6, w * h * fps * 0.16)));
/** About how many bytes a `seconds`-long video of `w` × `h` at `fps` takes. */
export const bytesFor = (w, h, fps, seconds) =>
  Math.round((bitsFor(w, h, fps) * Math.max(0, seconds)) / 8);
/** Frames in `seconds` at `fps`, one at least. */
export const framesOf = (seconds, fps) =>
  Math.max(1, Math.round(Math.max(0, seconds) * fps));

/** A page's scroll, `distance` pixels at `speed` a second: still for
    `hold[0]` seconds, easing up to speed over `ramp` seconds (less on a
    short page), steady, easing to a stop at the bottom, still for
    `hold[1]`. { length (seconds), move (seconds moving), y(t) (pixels
    down at t seconds) }. */
export function scrollPlan({ distance, speed, hold = [1, 1], ramp = 0.6 }) {
  const D = Math.max(0, Number(distance) || 0);
  const v = Math.min(SPEED_MAX, Math.max(SPEED_MIN, Number(speed) || 300));
  const [h0, h1] = [Math.max(0, +hold[0] || 0), Math.max(0, +hold[1] || 0)];
  if (D < 1)
    return { length: Math.max(1, h0 + h1), move: 0, distance: 0, y: () => 0 };
  const r = Math.min(ramp, D / v);
  const move = D / v + r;
  const a = v / r;
  const y = (t) => {
    const s = t - h0;
    if (s <= 0) return 0;
    if (s >= move) return D;
    if (s < r) return 0.5 * a * s * s;
    if (s <= move - r) return 0.5 * a * r * r + v * (s - r);
    const e = move - s;
    return D - 0.5 * a * e * e;
  };
  return { length: h0 + move + h1, move, distance: D, y };
}

/** A clock's reading for `s` seconds: 0:08, 1:24. */
export function clock(s) {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}
/** A file name for a video of `name` (its extension dropped), ending in
    `ext`. */
export function videoName(name, ext = 'mp4') {
  const base = String(name || '')
    .replace(/\.(json|lottie|riv|html?)$/i, '')
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${base || 'Animation'}.${ext}`;
}

/* A page in a frame (deviceFrames.js draws them): a browser, a laptop, a
   phone or a tablet seen from the front (deviceDrawings.js), or one of them
   and a phone side by side at their true sizes, on a background with a
   margin round it. */

/** What a page can be shown in: [id, label]. */
export const DEVICES = [
  ['none', 'None'],
  ['browser', 'Browser'],
  ['laptop', 'Laptop'],
  ['phone', 'Phone'],
  ['tablet', 'Tablet'],
  ['tablet-land', 'Tablet landscape'],
  ['both', 'Browser + phone'],
  ['laptop-phone', 'Laptop + phone'],
];
/** Other names for some (agents may say them). */
export const DEVICE_ALIASES = {
  macbook: 'laptop',
  iphone: 'phone',
  ipad: 'tablet',
  'ipad-land': 'tablet-land',
  'desktop-phone': 'both',
};
/** Each device: its drawing (deviceDrawings.js), the window its page is laid
    out in (as wide as the device's own, as tall as its screen allows below
    the band at its top, a phone's status bar in the page's colour), and how
    many millimetres one of its drawing's units is. */
export const DEVICE_SPECS = {
  browser: {
    kit: 'browser-light',
    fam: 'browser',
    lay: 1440,
    status: 0,
    statusColor: null,
    mm: 0.215,
  },
  laptop: {
    kit: 'laptop',
    fam: 'laptop',
    lay: 1470,
    status: 0,
    statusColor: null,
    mm: 1,
  },
  phone: {
    kit: 'phone',
    fam: 'phone',
    lay: 402,
    status: 56,
    statusColor: 'ground',
    mm: 1,
  },
  tablet: {
    kit: 'tablet',
    fam: 'tablet',
    lay: 1032,
    status: 24,
    statusColor: 'ground',
    mm: 1,
  },
  'tablet-land': {
    kit: 'tablet-land',
    fam: 'tablet',
    lay: 1376,
    status: 24,
    statusColor: 'ground',
    mm: 1,
  },
};
const PAIRS = {
  both: ['browser', 'phone'],
  'laptop-phone': ['laptop', 'phone'],
};
/** The devices shown for device `id` ('both': a browser and a phone). */
export const partsOf = (id) => PAIRS[id] || (DEVICE_SPECS[id] ? [id] : []);
/** The device families shown for device `id`, for their finishes. */
export const familiesOf = (id) =>
  [...new Set(partsOf(id).map((d) => DEVICE_SPECS[d].fam))].filter(
    (f) => f !== 'browser',
  );
/** A page with no frame, on a background: its corners, in its pixels. */
export const BARE_CORNERS = 14;

/* The look of a page with no device, in numbers (Spacing, Corners, Stroke,
   Shadow and Background blur): points at a 1080 short side, as large again in a
   4K video (its canvasStyleScale). Padding and Inset are both room from the
   video's edge in (padding nearest the frame), so the margin round the frame is
   their sum; the corners, the hairline round the page and its shadow are for a
   page with no device (a device keeps its own outline, and its shadow follows
   the strength); the blur is the wallpaper's or picture's, never a gradient's
   or a colour's. */
export const LOOK = {
  padding: 40,
  inset: 50,
  corners: 12,
  stroke: 0.24,
  shadow: 0.51,
  blur: 0,
};
/** The Layout presets for the screen: [id, label, padding, inset]. */
export const SPACINGS = [
  ['default', 'Default', 40, 50],
  ['small', 'Small', 40, 60],
  ['large', 'Large', 20, 20],
  ['full', 'Full', 0, 0],
];
export const PADDING_MAX = 96,
  INSET_MAX = 120;
/** The Corners presets. */
export const CORNERS = [30, 20, 12, 10, 0];
/** Its Background blur's most (shown as a share of it). */
export const BLUR_MAX = 28;
/** The Window background: the page itself behind its frame, each frame as it
    plays, blurred `blur` (points, BLUR_MAX its most), covering the video (`fit`
    'fill') or all of it showing (`fit` 'fit', dark round it), `zoom` % of that
    size (WIN_ZOOM), moved `x` % of the video's width right and `y` % of its
    height down (−100 to 100), under `dim` (a colour at an opacity). What a
    page's video starts on. */
export const WINDOW_BACK = {
  blur: BLUR_MAX,
  fit: 'fill',
  zoom: 100,
  x: 0,
  y: 0,
  dim: { color: '#000000', opacity: 50 },
};
/** A colour over a page's background, `opacity` % of it (0 to 100): a
    wallpaper's or a picture's none to start, the Window's black at 50%. */
export const DIM = { color: '#000000', opacity: 0 };
/** Dim `d` made whole (`fallback`'s where unset). */
export function dimOf(d, fallback = DIM) {
  const o = d && typeof d === 'object' ? d : {};
  const color = /^#[0-9a-f]{6}$/i.test(String(o.color || ''))
    ? String(o.color).toLowerCase()
    : fallback.color;
  const opacity =
    o.opacity != null && o.opacity !== '' && Number.isFinite(Number(o.opacity))
      ? Math.max(0, Math.min(100, Math.round(Number(o.opacity))))
      : fallback.opacity;
  return { color, opacity };
}
export const WIN_ZOOM = [25, 400];
/** Window background settings `w` made whole (WINDOW_BACK's where unset). */
export function winOf(w) {
  const o = w && typeof w === 'object' ? w : {};
  const num = (v, lo, hi, d) =>
    v != null && v !== '' && Number.isFinite(Number(v))
      ? Math.max(lo, Math.min(hi, Math.round(Number(v) * 10) / 10))
      : d;
  return {
    blur: num(o.blur, 0, BLUR_MAX, WINDOW_BACK.blur),
    fit: o.fit === 'fit' ? 'fit' : 'fill',
    zoom: num(o.zoom, WIN_ZOOM[0], WIN_ZOOM[1], 100),
    x: num(o.x, -100, 100, 0),
    y: num(o.y, -100, 100, 0),
    dim: dimOf(o.dim, WINDOW_BACK.dim),
  };
}
/** Points to video pixels in a `W` × `H` video . */
export const styleScale = (W, H) => Math.min(W, H) / 1080;
/** The margin round the frame (a share of the short side) for `padding`
    and `inset`. */
export const marginOf = (padding, inset) =>
  (Math.max(0, padding) + Math.max(0, inset)) / 1080;
/** A page with no device: its shadow (black at 66%, blurred (3 + 0.62 ×
    strength) points, falling 0.3 of that, at least 2) at strength `shadow`
    (0–1), in video pixels at `scale`. */
export function bareShadowOf(shadow, scale) {
  const r = Math.max(
    1,
    (3 + 0.62 * Math.max(0, Math.min(1, shadow)) * 100) * scale,
  );
  return {
    blur: r,
    y: Math.max(2 * scale, 0.3 * r),
    color: 'rgba(0, 0, 0, 0.66)',
  };
}
/** A drop shadow as Figma sets one (its Effects panel): { on, x, y, blur,
    spread (points, as large again in a 4K video), color (#rrggbb), opacity
    (0–100) }, under the page with no device and under a device's own
    outline. To start, the shadow at its own strength (bareShadowOf at
    LOOK.shadow: blurred 69 points, falling 10, black at 66%). */
export const DROP = {
  on: true,
  x: 0,
  y: 10,
  blur: 69,
  spread: 0,
  color: '#000000',
  opacity: 66,
};
/** How far each of its numbers goes, either way for x, y and spread. */
export const DROP_MOST = { x: 200, y: 200, blur: 250, spread: 120 };
/** Drop shadow `d` made whole: each number in its range, a #rrggbb
    colour, DROP's for what's missing; null when there's none to make. */
export function dropOf(d) {
  if (!d || typeof d !== 'object') return null;
  const n = (v, lo, hi, dv) =>
    Number.isFinite(Number(v))
      ? Math.round(Math.max(lo, Math.min(hi, Number(v))))
      : dv;
  const color = /^#[0-9a-f]{6}$/i.test(String(d.color || ''))
    ? String(d.color).toLowerCase()
    : DROP.color;
  return {
    on: d.on !== false,
    x: n(d.x, -DROP_MOST.x, DROP_MOST.x, DROP.x),
    y: n(d.y, -DROP_MOST.y, DROP_MOST.y, DROP.y),
    blur: n(d.blur, 0, DROP_MOST.blur, DROP.blur),
    spread: n(d.spread, -DROP_MOST.spread, DROP_MOST.spread, DROP.spread),
    color,
    opacity: n(d.opacity, 0, 100, DROP.opacity),
  };
}
/** Colour `hex` (#rrggbb) at `opacity` (0–100) as rgba(). */
export function rgbaOf(hex, opacity) {
  const v = parseInt(String(hex || '#000000').slice(1), 16) || 0;
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${(Math.max(0, Math.min(100, opacity)) / 100).toFixed(3)})`;
}

// Device `id`'s drawing (its size and screen, in its units), kept.
const kits = new Map();
function kit(id) {
  if (!kits.has(id)) {
    const p = deviceParts(DEVICE_SPECS[id].kit, { uid: 'g' });
    kits.set(id, { w: p.w, h: p.h, screen: p.screen });
  }
  return kits.get(id);
}
// Device `id` placed with its drawing's top left at (x, y), `k` video
// pixels a unit of its drawing.
function placed(id, x, y, k) {
  const spec = DEVICE_SPECS[id];
  const K = kit(id);
  const sc = K.screen;
  // Its page: as wide as the device's window, the screen's height in the
  // page's pixels less the band at its top.
  const per = spec.lay / sc.w; // page pixels a unit
  const lay = {
    w: spec.lay,
    h: Math.max(1, Math.round(sc.h * per - spec.status)),
  };
  const s = k / per; // video pixels a page pixel
  const glass = { x: x + sc.x * k, y: y + sc.y * k, w: sc.w * k, h: sc.h * k };
  return {
    kind: id,
    kit: spec.kit,
    fam: spec.fam,
    lay,
    s,
    k,
    at: { x, y },
    outer: { x, y, w: K.w * k, h: K.h * k },
    glass,
    status: spec.status * s,
    statusColor: spec.statusColor,
    screen: {
      x: glass.x,
      y: glass.y + spec.status * s,
      w: glass.w,
      h: lay.h * s,
    },
  };
}

/** Where a page is drawn in a `W` × `H` video: in device `device` (or none),
    `margin` (a share of the shorter side) clear round it, its window `lay`
    when it has no frame (the shape's). Each part, in drawing order: the
    main one first, its cursor's. A device's: { kind, kit, fam, lay (the
    window its page is laid out in), s (video pixels a page pixel), k
    (video pixels a unit of its drawing), at (its drawing's top left),
    outer, glass (its screen), status (the band at its top, video pixels)
    and its colour, screen (where the page is drawn) }. No frame: { kind:
    'none', lay, s, outer, body ({ x, y, w, h, r }: its corners `corners`
    points, else its own), screen }. */
export function deviceLayout({
  device = 'none',
  W,
  H,
  margin = 0,
  lay,
  corners = null,
}) {
  const M = Math.max(0, margin) * Math.min(W, H);
  const iw = Math.max(1, W - 2 * M),
    ih = Math.max(1, H - 2 * M);
  const ids = partsOf(device);
  if (!ids.length) {
    // No frame: the page fills the video, or the space inside its margin
    // (laid out as wide as the shape's window, as tall as fits).
    if (M <= 0)
      return [
        {
          kind: 'none',
          lay,
          s: W / lay.w,
          outer: { x: 0, y: 0, w: W, h: H },
          body: { x: 0, y: 0, w: W, h: H, r: 0 },
          status: 0,
          screen: { x: 0, y: 0, w: W, h: H, r: 0 },
        },
      ];
    const l = { w: lay.w, h: Math.max(1, Math.round((lay.w * ih) / iw)) };
    const s = iw / l.w;
    // Its corners as set (`corners` points), else its own 14 pixels.
    const box = {
      x: M,
      y: M,
      w: iw,
      h: ih,
      r:
        corners == null
          ? BARE_CORNERS * s
          : Math.min(iw / 2, ih / 2, Math.max(0, corners) * styleScale(W, H)),
    };
    return [
      {
        kind: 'none',
        lay: l,
        s,
        outer: { x: M, y: M, w: iw, h: ih },
        body: box,
        status: 0,
        screen: { ...box },
      },
    ];
  }
  if (ids.length === 1) {
    const K = kit(ids[0]);
    const k = Math.min(iw / K.w, ih / K.h);
    return [placed(ids[0], (W - K.w * k) / 2, (H - K.h * k) / 2, k)];
  }
  // A browser or a laptop, and a phone at its true size in front of its
  // right side, their bottoms level.
  const [a, b] = ids.map((id) => ({ id, K: kit(id), mm: DEVICE_SPECS[id].mm }));
  const aw = a.K.w * a.mm,
    ah = a.K.h * a.mm,
    bw = b.K.w * b.mm,
    bh = b.K.h * b.mm;
  const bx = aw * 0.92,
    by = ah - bh + ah * 0.03;
  const gx0 = 0,
    gy0 = Math.min(0, by),
    gw = Math.max(aw, bx + bw) - gx0,
    gh = Math.max(ah, by + bh) - gy0;
  const k = Math.min(iw / gw, ih / gh); // video pixels a millimetre
  const x0 = (W - gw * k) / 2 - gx0 * k,
    y0 = (H - gh * k) / 2 - gy0 * k;
  return [
    placed(a.id, x0, y0, k * a.mm),
    placed(b.id, x0 + bx * k, y0 + by * k, k * b.mm),
  ];
}

/** Where a page stops, section by section: from its sections' tops
    (`sections`, [{ i, y }] page pixels from its top), how far it scrolls
    (`distance`), its window's height (`view`) and what stays over its top
    (`under`, a sticky bar): each top less that, those close to the last
    left out, none in the first or last quarter window. [{ y, i }], from
    the top ({ y: 0 }) to the bottom ({ y: distance }). */
export function sectionStops(
  sections,
  { distance, view, under = 0, most = 12 },
) {
  const out = [{ y: 0, i: null }];
  for (const sec of [...(sections || [])].sort((a, b) => a.y - b.y)) {
    const y = Math.round(sec.y - under);
    if (y < view * 0.25 || y > distance - view * 0.25) continue;
    if (y - out[out.length - 1].y < view * 0.45) continue;
    out.push({ y, i: sec.i });
    if (out.length > most) break;
  }
  if (distance >= 1) out.push({ y: Math.round(distance), i: null });
  return out;
}
/** Stops `stops` (one page's) where another layout of it has them: by its
    own tops of the same sections (`sections`), its own `distance`, `under`;
    proportionally where a section isn't there or they'd go back. */
export function stopsLike(stops, { sections, distance, under = 0 }) {
  const end = stops[stops.length - 1]?.y || 1;
  const at = new Map((sections || []).map((s) => [s.i, s.y]));
  const out = stops.map((st, k) =>
    k === 0
      ? 0
      : k === stops.length - 1
        ? distance
        : at.has(st.i)
          ? Math.max(0, Math.min(distance, at.get(st.i) - under))
          : (st.y / end) * distance,
  );
  for (let k = 1; k < out.length; k++)
    if (out[k] < out[k - 1]) return stops.map((st) => (st.y / end) * distance);
  return out;
}

/** A page's scroll from stop to stop (`stops`: pixels, the top first, the
    bottom last): each leg at `speed`, easing in and out (scrollPlan), still
    for `pause` seconds at each stop between and `hold` at the top and the
    bottom. { length, still ([[from, to]] seconds it doesn't move), at(t)
    (0 at the top, k at stop k, part way between), y(t) }. */
export function stopsPlan({
  stops,
  speed,
  hold = [1, 1],
  pause = 1.5,
  ramp = 0.6,
  back = false,
  tail = 0,
}) {
  const ys = (stops || [0]).map((v) => (typeof v === 'number' ? v : v.y));
  const [h0, h1] = [Math.max(0, +hold[0] || 0), Math.max(0, +hold[1] || 0)];
  const legs = [];
  let t = h0;
  const still = [[0, h0]];
  for (let k = 0; k + 1 < ys.length; k++) {
    const d = ys[k + 1] - ys[k];
    const leg = scrollPlan({ distance: d, speed, hold: [0, 0], ramp });
    const move = d >= 1 ? leg.move : 0;
    legs.push({ from: t, move, d, y: leg.y });
    t += move;
    if (k + 2 < ys.length && pause > 0) {
      still.push([t, t + pause]);
      t += pause;
    }
  }
  still.push([t, t + h1]);
  // With `back`, then up to the top again (a loop's end, or a link at the
  // top to click), quicker than it came down, and still there `tail`.
  let end = t + h1;
  const D = ys.length ? ys[ys.length - 1] - ys[0] : 0;
  const up = back && D >= 1 ? { from: end, move: backSeconds(D) } : null;
  if (up) {
    end += up.move;
    if (tail > 0) still.push([end, end + tail]);
    end += Math.max(0, +tail || 0);
  }
  const length = Math.max(end, 1);
  const at = (time) => {
    if (up && time >= up.from)
      return uOf(
        ys,
        ys[ys.length - 1] -
          D * easeInOut(Math.min(1, (time - up.from) / up.move)),
      );
    for (let k = legs.length - 1; k >= 0; k--) {
      const L = legs[k];
      if (time < L.from) continue;
      const s = time - L.from;
      return (
        k +
        (L.move > 0 && s < L.move ? Math.max(0, Math.min(1, L.y(s) / L.d)) : 1)
      );
    }
    return 0;
  };
  return {
    length,
    still: still.filter(([a, b]) => b - a > 0.01),
    stops: ys,
    at,
    y: (time) => yAt(ys, at(time)),
    up,
  };
}
/** How long a page takes to scroll back up `distance` pixels (a loop's
    end, or before a link at its top is clicked): quicker than it came
    down, easing in and out. */
export const backSeconds = (distance) =>
  Math.max(1.2, Math.min(3, 0.8 + Math.max(0, distance) / 2500));
const easeInOut = (u) =>
  u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
/** Where `y` pixels down is among stops `ys` (stopsPlan's at, yAt's
    other way round). */
export function uOf(ys, y) {
  if (ys.length < 2 || y <= ys[0]) return 0;
  for (let k = 0; k + 1 < ys.length; k++) {
    const d = ys[k + 1] - ys[k];
    if (y <= ys[k + 1]) return k + (d > 0 ? (y - ys[k]) / d : 1);
  }
  return ys.length - 1;
}
/** Pixels down at `u` (stopsPlan's at) for a layout whose stops are `ys`. */
export function yAt(ys, u) {
  if (!ys.length) return 0;
  const k = Math.max(0, Math.min(ys.length - 1, Math.floor(u)));
  if (k >= ys.length - 1) return ys[ys.length - 1];
  return ys[k] + (ys[k + 1] - ys[k]) * (u - k);
}
/** Pauses at each section: [seconds, label]. */
export const PAUSES = [
  [1, '1 s'],
  [1.5, '1.5 s'],
  [2.5, '2.5 s'],
];

/** How long a page's video runs, picked: [seconds, label, hint] (0: as
    its scroll speed has it). */
export const LENGTHS = [
  [0, 'Auto', 'By scroll speed'],
  [15, '15 s', null],
  [30, '30 s', null],
  [60, '60 s', null],
];
// The slowest a page is scrolled to make it run longer: past this, its
// pauses and holds are made longer instead (a crawl looks stuck).
const FIT_SLOWEST = 120;

/** tourPlan(`pages`, `o`) made to run `seconds`, as near as it can: its
    scroll speed found to fit (FIT_SLOWEST to SPEED_MAX px a second);
    where that alone can't, its pauses and holds made longer (a page too
    short to scroll that long, or one that doesn't scroll) or shorter (to
    a fifth: one with many sections). { plan, speed, pause, hold }. */
export function tourFit(pages, o, seconds) {
  const hold = Array.isArray(o.hold) ? o.hold : [o.hold ?? 1, o.hold ?? 1];
  const pause = o.pause ?? 1.5;
  const at = (speed, f = 1) =>
    tourPlan(pages, {
      ...o,
      speed,
      pause: pause * f,
      hold: [hold[0] * f, hold[1] * f],
    });
  const done = (speed, f = 1) => ({
    plan: at(speed, f),
    speed: Math.round(speed),
    pause: pause * f,
    hold: [hold[0] * f, hold[1] * f],
  });
  const slow = at(FIT_SLOWEST).length,
    fast = at(SPEED_MAX).length;
  if (slow >= seconds && fast <= seconds) {
    // (Its length falls as the speed rises: halved on a log scale.)
    let lo = Math.log(FIT_SLOWEST),
      hi = Math.log(SPEED_MAX);
    for (let i = 0; i < 36; i++) {
      const mid = (lo + hi) / 2;
      if (at(Math.exp(mid)).length > seconds) lo = mid;
      else hi = mid;
    }
    return done(Math.exp(hi));
  }
  const longer = slow < seconds;
  const speed = longer ? FIT_SLOWEST : SPEED_MAX;
  let lo = longer ? 1 : 0.2,
    hi = longer ? 120 : 1;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) / 2;
    if (at(speed, mid).length > seconds) hi = mid;
    else lo = mid;
  }
  return done(speed, longer ? lo : hi);
}

/** Where a page's video stops and when, from what its first part's page is
    (`facts`, pageFacts'): from its top to its bottom, or `sections` by
    section, at `speed`, `pause` seconds at each, `hold` at the top and
    the bottom (motionVideo.js stopsPlan), its first part's window `view`;
    with `back`, up to its top again at the end, still there `tail`. */
export function planFor(
  facts,
  {
    sections = false,
    speed,
    pause = 1.5,
    hold = [1, 1],
    view,
    back = false,
    tail = 0,
  },
) {
  const stops = sections
    ? sectionStops(facts.sections, {
        distance: facts.height,
        view,
        under: facts.under,
      })
    : [
        { y: 0, i: null },
        ...(facts.height >= 1 ? [{ y: facts.height, i: null }] : []),
      ];
  // (`marks`: each stop and its section, for another layout's stops.)
  return {
    ...stopsPlan({
      stops,
      speed,
      hold,
      pause: sections ? pause : 0,
      back,
      tail,
    }),
    marks: stops,
  };
}

/* A page's video can also go round (a loop: back up to its top at the
   end, so it plays on without a jump, as a GIF does), visit more pages of
   its site one after another (a tour: the pointer clicks the link to the
   next one, and one page crossfades into the next), and push in a little
   on what arrives (its headings and cards). */

/** How long the pointer has to go to a link and click it. */
export const CLICK_HOLD = 1.7;
/** How long one page takes to crossfade into the next. */
export const FADE = 0.3;
/** How many more pages a tour visits, at most. */
export const TOUR_MOST = 5;

/** Whether link `l` (as the page's runtime measured it: { x, y, w, h,
    pinned }) shows with its page scrolled to the bottom (`distance`) in a
    `view`-tall window: in a bar pinned over the page, or in the window
    where the pointer goes. */
export function seenAtBottom(l, { distance, view }) {
  if (l.pinned) return true;
  const cy = l.y + l.h / 2 - distance;
  return cy >= view * 0.08 && cy <= view * 0.92;
}

/** A video of pages one after another (`pages` [{ facts (pageFacts'), to
    (its links to the next page, from facts.links) }]), each as planFor
    plans it, the first coming back after the last with `loop` (one page
    on its own scrolls back up to its top at the end). With a pointer
    (`cursor`), each page's last pause goes to a link to the next and
    clicks it: at the bottom where one shows there (a bar pinned over the
    page, a footer's), else once it's scrolled back up to its top. Each
    page after the first holds at its top a moment, as it comes in.
    { length, segs: [{ from, length, plan, go (the hrefs to click, or
    null) }], fadeOut (the last page crossfades into the first: the
    video's start) }. */
export function tourPlan(
  pages,
  {
    sections = false,
    speed,
    pause = 1.5,
    hold = [1, 1],
    view,
    cursor = false,
    loop = false,
  },
) {
  const n = pages.length;
  const segs = [];
  let from = 0;
  for (const [k, p] of pages.entries()) {
    const f = p.facts;
    const next = k < n - 1 || (loop && n > 1);
    const links = next && cursor ? p.to || [] : [];
    const go = links.length ? [...new Set(links.map((l) => l.href))] : null;
    const h0 = k > 0 ? Math.max(hold[0], 0.8) : hold[0];
    let h1 = hold[1],
      back = false,
      tail = 0;
    if (go) {
      if (
        f.height < 1 ||
        links.some((l) => seenAtBottom(l, { distance: f.height, view }))
      )
        h1 = Math.max(h1, CLICK_HOLD);
      else {
        back = true;
        tail = CLICK_HOLD;
      }
    } else if (loop && k === n - 1) back = true;
    const plan = planFor(f, {
      sections,
      speed,
      pause,
      hold: [h0, h1],
      view,
      back,
      tail,
    });
    const length = plan.length + (loop && n > 1 && k === n - 1 ? FADE : 0);
    segs.push({ from, length, plan, go });
    from += length;
  }
  return { length: from, segs, fadeOut: loop && n > 1 };
}

/** The furthest a push-in goes (its page drawn that much sharper). */
export const ZOOM_MOST = 1.12;
const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const union = (a, b) => {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
};

/** Gentle push-ins on what arrives as page `facts` (its `marks`: headings
    `h` and cards `c`, { k, x, y, w, h } from its top) is scrolled by
    `plan` (planFor's) in a `view` ({ w, h }) window. Stopping at sections,
    in each pause (its top's too, not its bottom's nor `skip`'s, by index
    in plan.still): slowly towards the heading in view and the cards under
    it, out again as it moves on. Gliding, towards each heading as it comes
    up the window. { at(t) (the part of the window shown, { x, y, w, h }
    in its pixels, or null for all of it), views (by plan.still: where each
    pause's push-in ends, for the pointer to stay in, or null) }. */
export function zoomPlan(
  plan,
  facts,
  { view, sections = true, skip = [], most = ZOOM_MOST },
) {
  const W = view.w,
    H = view.h;
  const marks = facts.marks || [];
  const heads = marks.filter((m) => m.k === 'h').sort((a, b) => a.y - b.y);
  const cards = marks.filter((m) => m.k === 'c');
  const distance = plan.stops[plan.stops.length - 1] || 0;
  // A `1 / k` share of the window round `box`'s middle, kept inside it.
  const rectOn = (box, k) => {
    const w = W / k,
      h = H / k;
    return {
      x: Math.max(0, Math.min(W - w, box.x + box.w / 2 - w / 2)),
      y: Math.max(0, Math.min(H - h, box.y + box.h / 2 - h / 2)),
      w,
      h,
    };
  };
  const fit = (box, top) =>
    Math.max(
      1.04,
      Math.min(
        top,
        (0.92 * W) / Math.max(1, box.w),
        (0.92 * H) / Math.max(1, box.h),
      ),
    );
  const events = [];
  const views = plan.still.map(() => null);
  let free = 0;
  plan.still.forEach(([a, b], j) => {
    if (skip.includes(j) || b - a < 0.6) return;
    const y = plan.y(a);
    if (distance >= 1 && y >= distance - 1) return;
    if (!sections && j > 0) return;
    const head = heads.find(
      (m) => m.y >= y + H * 0.03 && m.y + m.h <= y + H * 0.72,
    );
    if (!head) return;
    let box = { x: head.x, y: head.y - y, w: head.w, h: head.h };
    for (const c of cards)
      if (
        c.y >= head.y &&
        c.y <= head.y + H * 0.45 &&
        c.y + c.h <= y + H * 0.96
      )
        box = union(box, { x: c.x, y: c.y - y, w: c.w, h: c.h });
    const R = rectOn(box, fit(box, most));
    const from = Math.max(free, a - 0.45);
    events.push({ a: from, peak: b, b: b + 0.6, R });
    views[j] = R;
    free = b + 0.6;
  });
  if (!sections && distance >= 1) {
    // Gliding: each heading as it comes up to 42% down the window.
    const until = plan.up ? plan.up.from : plan.length;
    for (const m of heads) {
      if (m.y < H * 0.6) continue;
      const want = m.y - H * 0.42;
      if (want > distance) break;
      let t = null;
      for (let s = 0; s <= until; s += 1 / 30)
        if (plan.y(s) >= want) {
          t = s;
          break;
        }
      if (t == null || t - 1.1 < free + 0.2 || t + 1.1 > until) continue;
      const box = { x: m.x, y: H * 0.42, w: m.w, h: m.h };
      events.push({
        a: t - 1.1,
        peak: t,
        b: t + 1.1,
        R: rectOn(box, fit(box, Math.min(most, 1.09))),
        bump: true,
      });
      free = t + 1.1;
    }
  }
  events.sort((p, q) => p.a - q.a);
  const at = (t) => {
    const e = events.find((x) => t >= x.a && t < x.b);
    if (!e) return null;
    const w = e.bump
      ? Math.sin((Math.PI * (t - e.a)) / (e.b - e.a)) ** 2
      : t < e.peak
        ? smooth((t - e.a) / Math.max(0.01, e.peak - e.a))
        : 1 - smooth((t - e.peak) / (e.b - e.peak));
    if (!(w > 0.001)) return null;
    return {
      x: e.R.x * w,
      y: e.R.y * w,
      w: W + (e.R.w - W) * w,
      h: H + (e.R.h - H) * w,
    };
  };
  return { at, views, events };
}

/* Asked for by an agent or the chat (server/mcpTools.js export_video on a
   Lottie, Rive or page node), made by a Fil tab (motionQueue.js). */

/** The screen look's backgrounds (video/screenFx.js BACKGROUNDS), by id. */
export const BACKGROUND_IDS = [
  'none',
  'blur',
  'graphite',
  'midnight',
  'black',
  'dusk',
  'sunset',
  'ocean',
  'sky',
  'mint',
  'paper',
  'aurora',
  'bloom',
  'lagoon',
  'ember',
];
const RESOLUTION = { '720p': 720, '1080p': 1080, '1440p': 1440, '4k': 2160 };
const GIF_RESOLUTION = { '360p': 360, '480p': 480, '720p': 720 };
const PRESET_WORDS = [...GRADIENT_WALLPAPERS, ...GRADIENTS]
  .map((g) => g.name)
  .join(', ');
const SPEED_WORDS = Object.fromEntries(
  SPEEDS.map(([v, l]) => [l.toLowerCase(), v]),
);
const MARGIN_WORDS = { none: 0, small: 0.05, medium: 0.09, large: 0.14 };
const clampN = (v, lo, hi, d) =>
  Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d;

/** Export options `a` (export_video's) for a `kind` ('lottie', 'rive' or
    'page') checked and filled in, as a Fil tab makes them:
    { ok: options } or { error: why }. */
export function motionAsk(kind, a = {}) {
  const format =
    a.format == null || a.format === 'webm'
      ? 'mp4'
      : String(a.format).toLowerCase();
  if (!FORMATS.some(([v]) => v === format))
    return { error: 'format is mp4, webm (an animation, see-through) or gif.' };
  const gif = format === 'gif';
  const short = gif
    ? a.resolution == null
      ? 480
      : GIF_RESOLUTION[String(a.resolution).toLowerCase()]
    : a.resolution == null
      ? 1080
      : RESOLUTION[String(a.resolution).toLowerCase()];
  if (!short)
    return {
      error: gif
        ? 'A GIF is 360p, 480p or 720p.'
        : 'resolution is 720p, 1080p, 1440p or 4k.',
    };
  const gifFps = a.fps == null ? 15 : Number(a.fps);
  if (gif && !GIF_RATES.includes(gifFps))
    return { error: 'A GIF is 10, 15 or 24 fps.' };
  if (kind === 'page') {
    const shape = a.shape == null ? '16:9' : String(a.shape);
    if (!PAGE_SHAPES.some((s) => s.id === shape))
      return {
        error: `A page’s shape is ${PAGE_SHAPES.map((s) => s.id).join(', ')}.`,
      };
    const fps = gif ? gifFps : a.fps == null ? 30 : Number(a.fps);
    if (!gif && !RATES.includes(fps))
      return { error: 'A page is 24, 30 or 60 fps.' };
    const named = a.device == null ? 'browser' : String(a.device).toLowerCase();
    const device = DEVICE_ALIASES[named] || named;
    if (!DEVICES.some(([v]) => v === device))
      return { error: `device is ${DEVICES.map(([v]) => v).join(', ')}.` };
    // A picture or video of the person's (its file, `media`, found by the
    // tool) is the background; else a preset, a screen look's, a colour.
    const media =
      a.media?.file && ['image', 'video'].includes(a.media.kind)
        ? { file: String(a.media.file), kind: a.media.kind }
        : null;
    // (The page itself, blurred behind its frame, to start: Window.)
    const said = media
      ? 'media'
      : a.background == null
        ? device === 'none'
          ? 'none'
          : 'window'
        : String(a.background).trim();
    const back = media ? 'media' : presetOf(said)?.id || said.toLowerCase();
    if (
      !media &&
      back !== 'window' &&
      !BACKGROUND_IDS.includes(back) &&
      !presetOf(back) &&
      !/^#[0-9a-f]{6}$/.test(back)
    )
      return {
        error: `background is window (the page itself, blurred behind its frame), a gradient (${PRESET_WORDS}), ${BACKGROUND_IDS.join(', ')}, or a colour like #e9e4dc.`,
      };
    // Its devices' finishes: each family's first, or the one named.
    const fins = Object.fromEntries(
      familiesOf(device).map((f) => [f, Object.keys(FINISHES[f])[0]]),
    );
    if (a.finish != null) {
      const want = String(a.finish)
        .toLowerCase()
        .replace(/[^a-z]/g, '');
      let found = false;
      for (const f of Object.keys(fins))
        for (const [key, [name]] of Object.entries(FINISHES[f]))
          if (
            key === want ||
            name.toLowerCase().replace(/[^a-z]/g, '') === want
          ) {
            fins[f] = key;
            found = true;
          }
      if (!found)
        return {
          error: `finish is one of ${
            familiesOf(device)
              .flatMap((f) => Object.values(FINISHES[f]).map((x) => x[0]))
              .join(', ') || 'none: this frame has no finishes'
          }.`,
        };
    }
    // The room round it: padding and inset (points), or a margin in words; the
    // Default layout to start (none with no frame and no background).
    const spaced = a.padding != null || a.inset != null;
    const padding = clampN(a.padding, 0, PADDING_MAX, LOOK.padding),
      inset = clampN(a.inset, 0, INSET_MAX, LOOK.inset);
    const margin = spaced
      ? marginOf(padding, inset)
      : a.margin == null
        ? device === 'none' && back === 'none'
          ? 0
          : marginOf(LOOK.padding, LOOK.inset)
        : typeof a.margin === 'string'
          ? MARGIN_WORDS[a.margin.toLowerCase()]
          : clampN(a.margin, 0, 0.2, null);
    if (margin == null)
      return { error: 'margin is none, small, medium or large.' };
    const speed =
      a.speed == null
        ? 300
        : typeof a.speed === 'string' && SPEED_WORDS[a.speed.toLowerCase()]
          ? SPEED_WORDS[a.speed.toLowerCase()]
          : clampN(a.speed, SPEED_MIN, SPEED_MAX, null);
    if (speed == null)
      return {
        error: `speed is slow, easy, brisk or fast, or pixels a second (${SPEED_MIN} to ${SPEED_MAX}).`,
      };
    // How long it runs, its speed found to fit (else as its speed has it).
    const seconds =
      a.seconds == null || a.seconds === 0
        ? 0
        : clampN(a.seconds, 5, MOST_SECONDS, null);
    if (seconds == null)
      return {
        error: `seconds is how long a page’s video runs: 5 to ${MOST_SECONDS}, its scroll speed found to fit.`,
      };
    // Other pages of its site to visit after it (each { file, name, slug,
    // path, home }, the server's), in order.
    const tour = (Array.isArray(a.tour) ? a.tour : [])
      .filter((p) => p && typeof p.file === 'string')
      .slice(0, TOUR_MOST)
      .map((p) => ({
        file: p.file,
        name: String(p.name || '').slice(0, 120),
        slug: typeof p.slug === 'string' ? p.slug.slice(0, 120) : null,
        path: p.path ? String(p.path).slice(0, 120) : null,
        home: !!p.home,
      }));
    return {
      ok: {
        format,
        shape,
        short,
        fps,
        device,
        theme: a.theme === 'dark' ? 'dark' : 'light',
        // A browser's bar in Liquid Glass.
        glass: !!a.glass,
        back,
        ...(media ? { media } : {}),
        fins,
        margin,
        // In numbers: shadow strength 0–100, corners and the hairline's opacity
        // (a page with no device), the background's blur.
        shadow: clampN(a.shadow, 0, 100, LOOK.shadow * 100) / 100,
        corners: clampN(a.corners, 0, 60, LOOK.corners),
        stroke: clampN(a.stroke, 0, 100, LOOK.stroke * 100) / 100,
        blur:
          back === 'window'
            ? 0
            : (clampN(a.background_blur, 0, 100, 0) * BLUR_MAX) / 100,
        // The Window background's: its blur (100% to start), Fill or Fit,
        // zoom and where it sits.
        win: winOf({
          blur: (clampN(a.background_blur, 0, 100, 100) * BLUR_MAX) / 100,
          fit: a.background_fit,
          zoom: a.background_zoom,
          x: a.background_x,
          y: a.background_y,
          dim: {
            color: a.background_dim_color,
            opacity: back === 'window' ? a.background_dim : null,
          },
        }),
        // A colour over a wallpaper or a picture of theirs (none to start).
        dim: dimOf({
          color: a.background_dim_color,
          opacity: back === 'window' ? 0 : a.background_dim,
        }),
        address: String(a.address || '').slice(0, 80),
        speed,
        seconds: Math.round(seconds),
        sections: a.sections !== false,
        pause: clampN(a.pause, 0.5, 5, 1.5),
        hold: clampN(a.hold, 0, 3, 1),
        cursor: a.pointer !== false,
        clicks: a.pointer !== false && a.clicks !== false,
        // (A GIF goes round by itself: scrolled back up, it does so smoothly.)
        loop: a.loop == null ? gif : !!a.loop,
        zoom: !!a.zoom,
        // (Its own address in its site, for its tour's links back to it.)
        slug: typeof a.slug === 'string' ? a.slug.slice(0, 120) : null,
        tour,
      },
    };
  }
  const shape = a.shape == null ? 'own' : String(a.shape);
  if (!MOTION_SHAPES.some((s) => s.id === shape))
    return {
      error: `An animation’s shape is ${MOTION_SHAPES.map((s) => s.id).join(', ')}.`,
    };
  const fps = gif ? gifFps : a.fps == null ? 60 : Number(a.fps);
  if (!gif && !RATES.includes(fps))
    return { error: 'An animation is 24, 30 or 60 fps.' };
  const back =
    a.background == null ? 'white' : String(a.background).toLowerCase();
  if (!BACKS.some(([v]) => v === back))
    return {
      error: `An animation’s background is white, black or clear (see-through: ${gif ? 'a GIF with a clear colour' : 'a WebM'}).`,
    };
  const o = {
    format,
    shape,
    short,
    fps,
    back,
    plays: Math.round(clampN(a.plays, 1, 10, 1)),
  };
  if (kind === 'lottie')
    return {
      ok: {
        ...o,
        animation: a.animation ? String(a.animation).slice(0, 200) : null,
      },
    };
  return {
    ok: {
      ...o,
      seconds: clampN(a.seconds, 1, 60, 5),
      artboard: a.artboard ? String(a.artboard).slice(0, 200) : null,
      play: a.play ? String(a.play).slice(0, 200) : null,
    },
  };
}
