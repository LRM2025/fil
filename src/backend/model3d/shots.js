import { EASE_CURVES, EASES, easeFn } from './motion.js';
import { normalCurve } from './curves.js';

/* Cameras and renders in the 3D editor (RenderPanel.jsx): the cameras a
   model keeps (each a place, where it looks, a lens, a frame and a move
   for videos), how a move goes, and the sizes stills and videos are made
   at. Plain data and arithmetic on arrays, without three.js, so the server
   checks the agent's commands with it.

   Cameras live in the file's extras (root.userData.fil.cameras), as the
   look does: they're the editor's, not glTF cameras a game would pick up
   (Export adds them to its file as glTF cameras too).
   A lens is in millimetres on a full-frame camera, across the frame's
   short side (24 mm): 50 mm is a normal view, 24 wide, 85 a portrait's. */

/** Where a new motion's check pictures fall, as shares of it. So far from
    even that no repeating motion lines them up: over any period from 8% of the
    motion to all of it, they're at least a fifth of a cycle apart. At a quarter,
    half and three quarters a wave keyed on quarters was one pose three times; at
    25%, 36% and 72% so was a swing every 0.7 s of 2. */
export const CHECK_FRAMES = [0.32, 0.53, 0.67];

/** A frame's shape: its width over its height ('view': the view's own). */
export const FRAMES = {
  view: { label: 'As the view' },
  '16:9': { label: '16:9 wide', ratio: 16 / 9 },
  '9:16': { label: '9:16 tall', ratio: 9 / 16 },
  '1:1': { label: '1:1 square', ratio: 1 },
  '4:5': { label: '4:5 portrait', ratio: 4 / 5 },
  '4:3': { label: '4:3', ratio: 4 / 3 },
  '2.39:1': { label: '2.39:1 cinema', ratio: 2.39 },
};
export const LENSES = [18, 24, 35, 50, 85, 135];
// The view's own: a 35° view top to bottom is a 38 mm lens.
export const VIEW_FOV = 35;
const RAD = Math.PI / 180;
/** A lens's angle of view across the frame's short side, in degrees, and back. */
export const angleOf = (lens) => (2 * Math.atan(12 / lens)) / RAD;
export const lensOf = (deg) => 12 / Math.tan((deg * RAD) / 2);
export const VIEW_LENS = Math.round(lensOf(VIEW_FOV));

/** A frame's ratio, `view` the view's (its width over its height). */
export const ratioOf = (frame, viewRatio = 16 / 9) =>
  FRAMES[frame]?.ratio || viewRatio;
/** The angle, top to bottom, of a `lens` on a frame `ratio` wide. */
export function verticalAngle(lens, ratio) {
  const short = (angleOf(lens) * RAD) / 2;
  // On a tall frame the lens's angle is across it.
  return ratio >= 1
    ? (2 * short) / RAD
    : (2 * Math.atan(Math.tan(short) / ratio)) / RAD;
}
/** The lens (mm) that shows `angle` degrees top to bottom on a frame
    `ratio` wide (verticalAngle's other way). */
export function lensFor(angle, ratio) {
  const half = (angle * RAD) / 2;
  return ratio >= 1
    ? lensOf(angle)
    : lensOf((2 * Math.atan(Math.tan(half) * ratio)) / RAD);
}
/** Where frame `ratio` sits in a view `w` × `h`: the largest box of that
    shape inside it, `margin` (0–1) of it, centred: { x, y, w, h }. */
export function frameIn(w, h, ratio, margin = 1) {
  const fw = Math.min(w, h * ratio) * margin;
  const fh = fw / ratio;
  return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh };
}
/** The view's angle, top to bottom, that shows `angle` (top to bottom)
    inside a frame `fh` tall in a view `h` tall. */
export const viewAngleFor = (angle, fh, h) =>
  (2 * Math.atan((Math.tan((angle * RAD) / 2) * h) / fh)) / RAD;

/** The moves a camera makes in a video, from where it is: each with what
    its amount means. */
export const MOVES = {
  still: { label: 'Still', unit: '', amount: 0, min: 0, max: 0 },
  orbit: {
    label: 'Orbit',
    unit: '°',
    amount: 360,
    min: -720,
    max: 720,
    note: 'around what it looks at',
  },
  dolly: {
    label: 'Dolly',
    unit: '%',
    amount: 40,
    min: -300,
    max: 90,
    note: 'closer, or back with less than 0',
  },
  crane: {
    label: 'Crane',
    unit: '%',
    amount: 60,
    min: -200,
    max: 200,
    note: 'up, of the model’s size',
  },
  truck: {
    label: 'Truck',
    unit: '%',
    amount: 60,
    min: -200,
    max: 200,
    note: 'to the right, of the model’s size',
  },
  pan: {
    label: 'Pan',
    unit: '°',
    amount: 30,
    min: -180,
    max: 180,
    note: 'turning to the right',
  },
  zoom: {
    label: 'Zoom',
    unit: '%',
    amount: 50,
    min: -80,
    max: 300,
    note: 'the lens longer',
  },
  handheld: {
    label: 'Handheld',
    unit: '',
    amount: 0.5,
    min: 0,
    max: 1,
    note: 'a slight sway',
  },
};
export const MOVE_SECONDS = { min: 0.5, max: 60, still: 4, orbit: 6 };

/** Stills and videos: the long side, in pixels. */
export const STILL_SIZES = {
  hd: { label: '1080p', long: 1920 },
  qhd: { label: '2K', long: 2560 },
  uhd: { label: '4K', long: 3840 },
};
export const VIDEO_SIZES = {
  sd: { label: '720p', long: 1280 },
  hd: { label: '1080p', long: 1920 },
  uhd: { label: '4K', long: 3840 },
};
export const GIF_SIZES = {
  s: { label: '480 px', long: 480 },
  m: { label: '640 px', long: 640 },
  l: { label: '800 px', long: 800 },
};
// PNG: a frame sequence, each frame a PNG, downloaded as a ZIP.
export const FORMATS = { mp4: 'MP4', gif: 'GIF', webm: 'WebM', png: 'PNG' };
export const VIDEO_FPS = { mp4: 30, gif: 20, webm: 30, png: 30 };
/** The frame rates a video can be made at (a GIF's is its own, 20). */
export const FRAME_RATES = [24, 30, 60];
/** The longest a video can be, in seconds: an MP4 or a WebM is made a
    frame at a time as it goes, a GIF or PNG frames are held until saved. */
export const VIDEO_MOST = { mp4: 120, webm: 120, gif: 60, png: 60 };
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
/** A frame `ratio` wide, its long side `long` pixels: [width, height], even. */
export function sizeOf(ratio, long) {
  return ratio >= 1
    ? [even(long), even(long / ratio)]
    : [even(long * ratio), even(long)];
}

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const vec = (v, d) =>
  Array.isArray(v) && v.length === 3 && v.every(finite)
    ? v.map((x) => Math.round(x * 1e4) / 1e4)
    : d;
const clampTo = (v, lo, hi, d) =>
  finite(v) ? Math.min(hi, Math.max(lo, v)) : d;
/** A move as kept: a kind, its amount, its seconds and its ease. */
export function normalMove(raw) {
  const kind = Object.hasOwn(MOVES, raw?.kind) ? raw.kind : 'still';
  const m = MOVES[kind];
  return {
    kind,
    amount: clampTo(raw?.amount, m.min, m.max, m.amount),
    seconds: clampTo(
      raw?.seconds,
      MOVE_SECONDS.min,
      MOVE_SECONDS.max,
      MOVE_SECONDS[kind] || MOVE_SECONDS.still,
    ),
    ease:
      Object.hasOwn(EASES, raw?.ease) && raw.ease !== 'step'
        ? raw.ease
        : normalCurve(raw?.ease) || (kind === 'orbit' ? 'linear' : 'inout'),
  };
}
/** A camera's depth of field: `blur` 0 (none, all sharp) to 1, sharp
    where it looks (`focus` 0), or nearer (−1) or farther (1) by the
    model's radius. */
export const normalDof = (raw) => ({
  blur: clampTo(raw?.blur, 0, 1, 0),
  focus: clampTo(raw?.focus, -1, 1, 0),
});
/** A camera as kept: `id`, a name, where it is and looks, its lens (mm),
    its frame, its move and its depth of field. */
export function normalCamera(raw, id) {
  return {
    id,
    name:
      String(raw?.name || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40) || 'Camera',
    position: vec(raw?.position, [0, 1, 3]),
    target: vec(raw?.target, [0, 1, 0]),
    lens: Math.round(clampTo(raw?.lens, 10, 300, VIEW_LENS)),
    frame: Object.hasOwn(FRAMES, raw?.frame) ? raw.frame : '16:9',
    move: normalMove(raw?.move),
    dof: normalDof(raw?.dof),
  };
}
/** The model's cameras, from its file (one kept before depth of field
    had it, none). */
export const camerasOf = (root) =>
  Array.isArray(root?.userData?.fil?.cameras)
    ? root.userData.fil.cameras.map((c) =>
        c.dof ? c : { ...c, dof: normalDof(c.dof) },
      )
    : [];
/** A camera of `list` by its id, else by its name (any case). */
// How much of the window's limiting side a scene's page fills as it opens.
export const PAGE_FILL = 0.88;
/** Where a scene's page looks at it from when it has no camera of its own
    (filScene.js): from three-quarters, through a 35° lens on a frame
    `aspect` wide, as close as fills PAGE_FILL of the side that limits it,
    in the window's middle, for a box at `centre` of `size` ([x, y, z] each).
    `points` (x, y, z, x, y, z…, in the world) are what it really is, which a
    round stage's or a figure's box's corners overstate; without them, the
    box's corners. However it's turned around what it looks at (dragged, or
    spinning), none of them goes past the window's sides. { position, target,
    distance, reach }: `reach` is the distance that holds its box from any
    side with room to spare, which its near and far planes and how far it
    zooms out go by. */
export function pageView(centre, size, aspect, points = null) {
  const tall = Math.tan((35 * RAD) / 2);
  const wide = tall * aspect;
  const across = Math.hypot(size[0], size[2]) / 2;
  const reach =
    Math.max(((size[1] / 2) * 1.15) / tall, (across * 1.1) / wide) + across;
  const [sa, ca, se, ce] = [
    Math.sin(30 * RAD),
    Math.cos(30 * RAD),
    Math.sin(18 * RAD),
    Math.cos(18 * RAD),
  ];
  // From the middle: towards the camera, and the view's right and up.
  const dir = [sa * ce, se, ca * ce];
  const right = [ca, 0, -sa];
  const up = [-sa * se, ce, -ca * se];
  const corners = [];
  if (!points?.length)
    for (const x of [-0.5, 0.5])
      for (const y of [-0.5, 0.5])
        for (const z of [-0.5, 0.5])
          corners.push(
            centre[0] + x * size[0],
            centre[1] + y * size[1],
            centre[2] + z * size[2],
          );
  const pts = points?.length ? points : corners;
  // Each point as the view has it.
  const seen = new Float64Array(pts.length);
  for (let i = 0; i < pts.length; i += 3) {
    const [x, y, z] = [
      pts[i] - centre[0],
      pts[i + 1] - centre[1],
      pts[i + 2] - centre[2],
    ];
    seen[i] = x * right[0] + z * right[2];
    seen[i + 1] = x * up[0] + y * up[1] + z * up[2];
    seen[i + 2] = x * dir[0] + y * dir[1] + z * dir[2];
  }
  // Moved in until one reaches the fill, then what it spans centred (seen
  // from above, its near parts look larger than its far ones), and again.
  let [ox, oy, d] = [0, 0, 0];
  const closest = () => {
    d = 0;
    for (let i = 0; i < seen.length; i += 3)
      d = Math.max(
        d,
        seen[i + 2] +
          Math.max(
            Math.abs(seen[i] - ox) / wide,
            Math.abs(seen[i + 1] - oy) / tall,
          ) /
            PAGE_FILL,
      );
  };
  for (let round = 0; round < 3; round++) {
    closest();
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < seen.length; i += 3) {
      const k = 1 / Math.max(d - seen[i + 2], 1e-6);
      const [x, y] = [(seen[i] - ox) * k, (seen[i + 1] - oy) * k];
      [x0, x1, y0, y1] = [
        Math.min(x0, x),
        Math.max(x1, x),
        Math.min(y0, y),
        Math.max(y1, y),
      ];
    }
    ox += ((x0 + x1) / 2) * d;
    oy += ((y0 + y1) / 2) * d;
  }
  closest();
  const target = centre.map((c, i) => c + right[i] * ox + up[i] * oy);
  // At any turn: each point circles what it looks at, and at its widest
  // still sits just inside the window's sides, and its height.
  for (let i = 0; i < pts.length; i += 3) {
    const r = Math.hypot(pts[i] - target[0], pts[i + 2] - target[2]);
    const y = pts[i + 1] - target[1];
    d = Math.max(
      d,
      Math.hypot(r / (wide * 0.98), r * ce) + y * se,
      y * (ce / (tall * 0.98) + se) + r * Math.abs(ce - se / (tall * 0.98)),
      -y * (ce / (tall * 0.98) - se) + r * (se / (tall * 0.98) + ce),
    );
  }
  d = Math.max(d, 1e-3);
  return {
    position: target.map((c, i) => c + dir[i] * d),
    target,
    distance: d,
    reach,
  };
}

/** The view `k` (0–1) of the way down a scroll's camera path: from
    `start` ({ position, target, lens }, the view it starts in) through each
    of `cams` in turn, easing out of one and into the next, so each is a
    stop the page scrolls through (a first camera it starts in already, as
    a scene opens through its first, isn't a stop twice). `rest` (0–0.9) of
    each stop's share of the page holds the view there, half before it and
    half after, so the view stays put while the page says what it shows. A
    lens left out is the view's own. */
export function viewAlong(start, cams, k, rest = 0) {
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-4);
  const same = (c) =>
    near(c.position, start.position) && near(c.target, start.target);
  const stops = [start, ...cams.filter((c, i) => i > 0 || !same(c))];
  if (stops.length < 2) return { ...start, lens: start.lens || VIEW_LENS };
  const x = Math.min(1, Math.max(0, k)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const r = Math.min(0.9, Math.max(0, Number(rest) || 0));
  const t = Math.min(1, Math.max(0, (x - i - r / 2) / (1 - r)));
  const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const [a, b] = [stops[i], stops[i + 1]];
  const mix = (p, q) => p.map((v, j) => v + (q[j] - v) * e);
  const la = a.lens || VIEW_LENS;
  return {
    position: mix(a.position, b.position),
    target: mix(a.target, b.target),
    lens: la + ((b.lens || VIEW_LENS) - la) * e,
  };
}

/** How far down a scroll story the page is (0–1), from its sections'
    boxes in the window (`boxes`: [{ top, height }], as
    getBoundingClientRect gives them) and where in the window they're read
    (`line`, from its top: its middle, `height` / 2, unless the scene takes
    that): at the first stop while the first section's middle is at the
    line or below it, at the last once the last's is there or above, and
    between, as far as the line has gone from one section's middle to the
    next's. */
export function storyAt(boxes, height, line = height / 2) {
  const mids = (boxes || []).filter(Boolean).map((b) => b.top + b.height / 2);
  if (mids.length < 2) return 0;
  const m = line;
  if (m <= mids[0]) return 0;
  const last = mids.length - 1;
  if (m >= mids[last]) return 1;
  let i = 0;
  while (i < last - 1 && m >= mids[i + 1]) i++;
  const span = mids[i + 1] - mids[i];
  return (i + (span > 0 ? (m - mids[i]) / span : 0)) / last;
}

export function findCamera(list, ref) {
  if (!ref) return null;
  const s = String(ref).trim().toLowerCase();
  return (
    list.find((c) => c.id === ref) ||
    list.find((c) => c.name.toLowerCase() === s) ||
    null
  );
}
/** The next free camera id (c1, c2…). */
export function nextCameraId(list, start = 1) {
  let n = start;
  while (list.some((c) => c.id === `c${n}`)) n++;
  return `c${n}`;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const turnY = (v, deg) => {
  const a = deg * RAD;
  const c = Math.cos(a),
    s = Math.sin(a);
  // Positive turns to the right, seen from above (as a clock's hands go).
  return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
};
// A slow wander for a handheld camera: sines at odd rates, the same each render.
const sway = (t, k) =>
  [0.6, 1.3, 2.1].map(
    (f, i) =>
      Math.sin(t * f * (1.7 + i * 0.6) + k * 1.9 + i) * 0.6 +
      Math.sin(t * f * 3.1 + k + i * 2.3) * 0.4,
  );

/** Where camera `cam` is at `t` seconds into its move (`move`, else its
    own): { position, target, lens }. `size` is the model's size, which
    crane, truck and handheld go by. */
export function moveAt(cam, t, size = 1, move = cam.move) {
  const m = normalMove(move);
  const x = Math.min(1, Math.max(0, t / m.seconds));
  const e = (easeFn(m.ease) || EASE_CURVES.inout)(x);
  const p = cam.position,
    q = cam.target;
  const k = m.amount;
  switch (m.kind) {
    case 'orbit':
      return {
        position: add(q, turnY(sub(p, q), k * e)),
        target: q,
        lens: cam.lens,
      };
    case 'dolly':
      return {
        position: add(q, mul(sub(p, q), 1 - (k / 100) * e)),
        target: q,
        lens: cam.lens,
      };
    case 'crane':
      return {
        position: add(p, [0, (k / 100) * size * e, 0]),
        target: q,
        lens: cam.lens,
      };
    case 'truck': {
      const f = sub(q, p);
      const r = [-f[2], 0, f[0]];
      const n = Math.hypot(r[0], r[2]) || 1;
      const d = mul([r[0] / n, 0, r[2] / n], (k / 100) * size * e);
      return { position: add(p, d), target: add(q, d), lens: cam.lens };
    }
    case 'pan':
      return {
        position: p,
        target: add(p, turnY(sub(q, p), k * e)),
        lens: cam.lens,
      };
    case 'zoom':
      return { position: p, target: q, lens: cam.lens * (1 + (k / 100) * e) };
    case 'handheld': {
      const a = k * size * 0.012;
      return {
        position: add(p, mul(sway(t, 0), a)),
        target: add(q, mul(sway(t, 5), a * 0.6)),
        lens: cam.lens,
      };
    }
    default:
      return { position: p, target: q, lens: cam.lens };
  }
}
/** A move in words: "Orbit 360° · 6 s". */
export function moveWords(move) {
  const m = normalMove(move);
  if (m.kind === 'still') return 'Still';
  const unit = MOVES[m.kind].unit;
  return `${MOVES[m.kind].label}${unit ? ` ${Math.round(m.amount)}${unit}` : ''} · ${m.seconds} s`;
}
