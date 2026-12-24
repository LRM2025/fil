/* Particles (pure: the server checks the agent's with it; particleSim.js
   moves them, particlePlay.js draws them). Any part can give them off, from
   its surface, or from a shape around it; Add › Particles makes an emitter
   for them, an empty part with nothing to draw (so the GLB stays as it is
   everywhere else, and nothing is in the way of a click). Each kind of
   particle is a look, colours over its life or one each, a size, a life, how
   many a second and how many at once; how they leave (where from, which way,
   how fast, how wide) and what moves them after (gravity, wind, air, a
   swirl, the floor, a pull, a push or a whirl around another part). They
   flow always, in bursts or once, as the scene opens or when asked: an
   interaction's Particles action or a key on a scene timeline starts,
   stops, pauses or clears them.

   Lengths are in `unit`s, the size of a new shape where they were made (so
   a preset looks the same in a scene of centimetres and one of metres).

   From a picture, each leaves from one of its pixels, laid out upright on
   the emitter facing its front, `area`[0] wide, in that pixel's colour
   (colorBy 'picture'); `home` pulls each back to where it left, so a
   picture can burst into dots and come back together.

   fil.particles: { <part id>: { preset, look, blend, colors, colorBy, glow,
   size, sizeVary, sizeEnd, stretch, opacity, fadeIn, fadeOut, rate, burst,
   life, lifeVary, run, duration, gap, delay, play, warm, from, area, aim,
   spread, speed, speedVary, gravity, drag, wind, swirl, swirlScale, spin,
   home, floor, hit, bounce, forces, seed, unit, picture: { name, src,
   aspect, points } } }. With `hit` they meet the scene's parts as they stand
   (particleSim.js columnsOf): they land on tops and bounce off sides and
   undersides, `bounce` how much. */

export const PARTICLE_LOOKS = {
  soft: 'Soft glow',
  dot: 'Dot',
  square: 'Square',
  star: 'Star',
  ring: 'Ring',
  spark: 'Spark',
  drop: 'Drop',
  smoke: 'Smoke',
  flake: 'Snowflake',
  confetti: 'Confetti',
  bubble: 'Bubble',
};
export const PARTICLE_BLENDS = { add: 'Glow', normal: 'Solid' };
export const PARTICLE_COLOR_BY = { life: 'Over its life', random: 'One each' };
// (A picture's own, for particles from a picture.)
const COLOR_BY = { ...PARTICLE_COLOR_BY, picture: 'Its picture’s' };
export const PARTICLE_RUNS = {
  always: 'Always',
  loop: 'In bursts',
  once: 'Once',
};
export const PARTICLE_PLAYS = { start: 'At the start', wait: 'When asked' };
/** What a Particles action (or a timeline key) does. */
export const PARTICLE_MODES = {
  play: 'Start',
  stop: 'Stop',
  pause: 'Pause',
  clear: 'Clear',
};
export const PARTICLE_FROM = {
  surface: 'Its surface',
  point: 'A point',
  box: 'A box',
  sphere: 'A ball',
  plane: 'A plane',
  ring: 'A ring',
  picture: 'A picture',
};
export const PARTICLE_AIMS = {
  up: 'Up',
  down: 'Down',
  forward: 'Forward',
  out: 'Outward',
  any: 'Every way',
};
export const PARTICLE_FORCES = {
  pull: 'Pull in',
  push: 'Push away',
  whirl: 'Whirl around',
};
// Each emitter's most at once, a scene's emitters and an emitter's forces.
export const PARTICLE_COUNT_MOST = 8000;
export const EMITTERS_MOST = 12;
export const PARTICLE_FORCES_MOST = 4;
const COLORS_MOST = 3;

// The settings that are numbers: [lowest, highest, as new].
const NUM = {
  scale: [0.05, 5, 1],
  glow: [0, 8, 1],
  size: [0.001, 3, 0.05],
  sizeVary: [0, 1, 0.4],
  sizeEnd: [0, 6, 1],
  stretch: [0, 30, 6],
  opacity: [0, 1, 1],
  fadeIn: [0, 1, 0.1],
  fadeOut: [0, 1, 0.5],
  rate: [0, 2000, 40],
  burst: [0, 4000, 0],
  life: [0.05, 30, 2],
  lifeVary: [0, 1, 0.3],
  duration: [0, 60, 1],
  gap: [0, 60, 1],
  delay: [0, 60, 0],
  spread: [0, 180, 25],
  speed: [0, 40, 1],
  speedVary: [0, 1, 0.3],
  gravity: [-30, 30, 0],
  drag: [0, 12, 0],
  swirl: [0, 12, 0],
  swirlScale: [0.05, 20, 1.5],
  spin: [0, 24, 0],
  home: [0, 12, 0],
  bounce: [0, 1, 0.3],
};

const NEW = {
  look: 'soft',
  blend: 'add',
  colors: ['#ffffff'],
  colorBy: 'life',
  run: 'always',
  play: 'start',
  warm: false,
  from: 'point',
  area: [1, 1, 1],
  aim: 'up',
  wind: [0, 0, 0],
  floor: false,
  hit: false,
  forces: [],
  seed: 1,
  unit: 1,
  ...Object.fromEntries(Object.entries(NUM).map(([k, [, , v]]) => [k, v])),
};

/* What each preset is: `at` where its emitter goes as it's added (beside
   what's there, in its middle, over it, filling it, or upright in front of
   it), `wide` that its area grows with the scene. */
export const PARTICLE_PRESETS = {
  fire: {
    label: 'Fire',
    is: 'flames rising from the floor',
    at: 'beside',
    look: 'soft',
    blend: 'add',
    colors: ['#ffcf5a', '#ff6a14', '#b81a05'],
    glow: 1.1,
    rate: 260,
    life: 0.9,
    lifeVary: 0.4,
    size: 0.2,
    sizeVary: 0.45,
    sizeEnd: 0.08,
    opacity: 0.55,
    fadeIn: 0.1,
    fadeOut: 0.7,
    from: 'sphere',
    area: [0.34, 0.04, 0.34],
    aim: 'up',
    spread: 9,
    speed: 1,
    speedVary: 0.45,
    gravity: -2.6,
    drag: 0.5,
    swirl: 1,
    swirlScale: 7,
  },
  sparks: {
    label: 'Sparks',
    is: 'hot sparks thrown up, falling and bouncing',
    at: 'beside',
    look: 'spark',
    blend: 'add',
    colors: ['#ffd25a', '#ff8a1c', '#f0400c'],
    glow: 1.6,
    rate: 80,
    life: 1.35,
    lifeVary: 0.55,
    size: 0.017,
    sizeVary: 0.5,
    sizeEnd: 0.5,
    stretch: 2.6,
    opacity: 1,
    fadeIn: 0,
    fadeOut: 0.35,
    from: 'point',
    aim: 'up',
    spread: 38,
    speed: 2.8,
    speedVary: 0.55,
    gravity: 3.4,
    drag: 0.25,
    floor: true,
    bounce: 0.38,
  },
  smoke: {
    label: 'Smoke',
    is: 'slow smoke rising and spreading',
    at: 'beside',
    look: 'smoke',
    blend: 'normal',
    colors: ['#a4a6ac', '#74767c', '#494a4f'],
    glow: 1,
    rate: 22,
    life: 3.8,
    lifeVary: 0.35,
    size: 0.32,
    sizeVary: 0.35,
    sizeEnd: 2.8,
    opacity: 0.3,
    fadeIn: 0.2,
    fadeOut: 0.65,
    from: 'plane',
    area: [0.25, 0, 0.25],
    aim: 'up',
    spread: 12,
    speed: 0.55,
    speedVary: 0.3,
    gravity: -0.35,
    drag: 0.2,
    swirl: 0.1,
    swirlScale: 2.5,
    spin: 0.35,
  },
  snow: {
    label: 'Snow',
    is: 'snow falling over the whole scene',
    at: 'over',
    wide: true,
    warm: true,
    look: 'flake',
    blend: 'normal',
    colors: ['#ffffff'],
    glow: 1.1,
    rate: 120,
    life: 7,
    lifeVary: 0.2,
    size: 0.042,
    sizeVary: 0.6,
    sizeEnd: 1,
    opacity: 0.95,
    fadeIn: 0.04,
    fadeOut: 0.1,
    from: 'plane',
    area: [8, 0, 8],
    aim: 'down',
    spread: 8,
    speed: 0.75,
    speedVary: 0.35,
    swirl: 0.22,
    swirlScale: 0.8,
    spin: 0.5,
    floor: true,
    bounce: 0,
  },
  rain: {
    label: 'Rain',
    is: 'rain falling over the whole scene',
    at: 'over',
    wide: true,
    warm: true,
    look: 'drop',
    blend: 'normal',
    colors: ['#7f9cc4'],
    glow: 1,
    rate: 560,
    life: 0.9,
    lifeVary: 0.2,
    size: 0.012,
    sizeVary: 0.3,
    sizeEnd: 1,
    stretch: 2.6,
    opacity: 0.6,
    fadeIn: 0.02,
    fadeOut: 0.08,
    from: 'plane',
    area: [8, 0, 8],
    aim: 'down',
    spread: 3,
    speed: 7,
    speedVary: 0.2,
    gravity: 4,
    floor: true,
    bounce: 0,
  },
  confetti: {
    label: 'Confetti',
    is: 'one burst of paper thrown up, tumbling down',
    at: 'beside',
    look: 'confetti',
    blend: 'normal',
    colors: ['#ff4f8b', '#ffd23f', '#3d7bff'],
    colorBy: 'random',
    glow: 1,
    run: 'once',
    duration: 0,
    rate: 0,
    burst: 280,
    life: 3.4,
    lifeVary: 0.35,
    size: 0.06,
    sizeVary: 0.3,
    sizeEnd: 1,
    opacity: 1,
    fadeIn: 0,
    fadeOut: 0.15,
    from: 'point',
    aim: 'up',
    spread: 46,
    speed: 6,
    speedVary: 0.55,
    gravity: 2,
    drag: 1.4,
    swirl: 0.8,
    swirlScale: 1.4,
    spin: 6,
    floor: true,
    bounce: 0.1,
  },
  dust: {
    label: 'Dust',
    is: 'fine dust hanging in the air around the scene',
    at: 'around',
    wide: true,
    warm: true,
    look: 'soft',
    blend: 'add',
    colors: ['#f2d9a6', '#d8bf8c'],
    glow: 1,
    rate: 26,
    life: 7,
    lifeVary: 0.35,
    size: 0.022,
    sizeVary: 0.6,
    sizeEnd: 1,
    opacity: 0.85,
    fadeIn: 0.3,
    fadeOut: 0.4,
    from: 'box',
    area: [6, 4, 6],
    aim: 'any',
    spread: 180,
    speed: 0.04,
    speedVary: 0.6,
    swirl: 0.12,
    swirlScale: 0.6,
  },
  magic: {
    label: 'Magic',
    is: 'twinkling stars drifting around what it surrounds',
    at: 'middle',
    look: 'star',
    blend: 'add',
    colors: ['#ffffff', '#a77bff', '#38c6ff'],
    glow: 1.4,
    rate: 90,
    life: 2,
    lifeVary: 0.5,
    size: 0.11,
    sizeVary: 0.6,
    sizeEnd: 0.1,
    opacity: 1,
    fadeIn: 0.15,
    fadeOut: 0.5,
    from: 'sphere',
    area: [2.4, 3, 2.4],
    aim: 'out',
    spread: 30,
    speed: 0.18,
    speedVary: 0.5,
    gravity: -0.4,
    swirl: 0.6,
    swirlScale: 1.3,
    spin: 2,
  },
  picture: {
    label: 'Picture',
    is: 'a picture drawn in dots that shimmer in place (give it one: picture)',
    at: 'front',
    warm: true,
    look: 'dot',
    blend: 'normal',
    colors: ['#ffffff'],
    colorBy: 'picture',
    glow: 1,
    rate: 2000,
    life: 2.5,
    lifeVary: 0.3,
    size: 0.012,
    sizeVary: 0.3,
    sizeEnd: 1,
    opacity: 1,
    fadeIn: 0.15,
    fadeOut: 0.3,
    from: 'picture',
    area: [2, 0, 0],
    aim: 'any',
    spread: 180,
    speed: 0.03,
    speedVary: 0.5,
    swirl: 0.06,
    swirlScale: 2,
    home: 3,
  },
  burst: {
    label: 'Burst',
    is: 'one explosion of fire outward',
    at: 'middle',
    look: 'soft',
    blend: 'add',
    colors: ['#ffc04a', '#ff6a14', '#a81c06'],
    glow: 1.25,
    run: 'once',
    duration: 0,
    rate: 0,
    burst: 520,
    life: 1.2,
    lifeVary: 0.6,
    size: 0.24,
    sizeVary: 0.5,
    sizeEnd: 0.3,
    opacity: 0.95,
    fadeIn: 0,
    fadeOut: 0.7,
    from: 'point',
    aim: 'any',
    spread: 180,
    speed: 4.4,
    speedVary: 0.8,
    gravity: 0.6,
    drag: 3,
  },
};
const ONLY_PRESET = new Set(['label', 'is', 'at', 'wide']);
export const PARTICLE_PRESET_ORDER = Object.keys(PARTICLE_PRESETS);

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, k, d) =>
  finite(Number(v)) && v !== null && v !== ''
    ? Math.min(NUM[k][1], Math.max(NUM[k][0], Number(v)))
    : d;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const hex = (v) =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
const v3 = (v, lo, hi, d) =>
  Array.isArray(v) && v.length === 3 && v.every((x) => finite(Number(x)))
    ? v.map((x) => r4(Math.min(hi, Math.max(lo, Number(x)))))
    : d;

/** A force as kept, or null: another part (none: the emitter itself) pulling
    them in, pushing them off or whirling them around it, `strength` strong,
    as far as `reach` (0: everywhere). */
function normalForce(f) {
  if (!f || !Object.hasOwn(PARTICLE_FORCES, f.kind)) return null;
  const strength = finite(Number(f.strength))
    ? Math.min(60, Math.max(0, Number(f.strength)))
    : 2;
  const reach = finite(Number(f.reach))
    ? Math.min(1000, Math.max(0, Number(f.reach)))
    : 0;
  return {
    kind: f.kind,
    ...(typeof f.part === 'string' && /^p\d{1,6}$/.test(f.part)
      ? { part: f.part }
      : {}),
    strength: r4(strength),
    reach: r4(reach),
  };
}

/** A part's particles as kept, from what's given over what it had (`was`);
    a `preset` given starts from that preset (where they come from and their
    unit stay as they were). A colour given as null stays as it was. */
export function normalParticle(raw, was = null) {
  if (!raw || typeof raw !== 'object') return null;
  const preset = Object.hasOwn(PARTICLE_PRESETS, raw.preset)
    ? raw.preset
    : null;
  const start = preset
    ? Object.fromEntries(
        Object.entries(PARTICLE_PRESETS[preset]).filter(
          ([k]) => !ONLY_PRESET.has(k),
        ),
      )
    : null;
  const base = {
    ...NEW,
    ...(start || was || {}),
    ...(start && was
      ? {
          from: was.from,
          area: was.area,
          unit: was.unit,
          scale: was.scale,
          seed: was.seed,
          play: was.play,
          delay: was.delay,
        }
      : {}),
  };
  const pick = (k) =>
    Object.hasOwn(raw, k) && raw[k] !== undefined ? raw[k] : base[k];
  const out = {
    preset:
      preset ||
      (Object.hasOwn(PARTICLE_PRESETS, was?.preset)
        ? was.preset
        : Object.hasOwn(PARTICLE_PRESETS, base.preset)
          ? base.preset
          : undefined),
  };
  if (!out.preset) delete out.preset;
  const given = (keys) =>
    keys.some((k) => Object.hasOwn(raw, k) && raw[k] !== undefined);
  // Changed by hand, past what a preset is: it's its own now.
  if (out.preset && !preset && given(['look', 'blend', 'colors', 'colorBy']))
    delete out.preset;
  for (const [k, list] of [
    ['look', PARTICLE_LOOKS],
    ['blend', PARTICLE_BLENDS],
    ['colorBy', COLOR_BY],
    ['run', PARTICLE_RUNS],
    ['play', PARTICLE_PLAYS],
    ['from', PARTICLE_FROM],
    ['aim', PARTICLE_AIMS],
  ])
    out[k] = Object.hasOwn(list, pick(k)) ? pick(k) : base[k];
  const had = Array.isArray(base.colors) ? base.colors : NEW.colors;
  const asked = Array.isArray(raw.colors)
    ? raw.colors
    : typeof raw.color === 'string'
      ? [raw.color]
      : null;
  const colors = asked
    ? asked
        .slice(0, COLORS_MOST)
        .map((c, i) => hex(c) || had[i] || null)
        .filter(Boolean)
    : had;
  out.colors = colors.length ? colors : NEW.colors;
  for (const k of Object.keys(NUM)) out[k] = r4(num(pick(k), k, base[k]));
  out.warm = !!pick('warm');
  out.floor = !!pick('floor');
  out.hit = !!pick('hit');
  out.area = v3(pick('area'), 0, 1000, base.area);
  out.wind = v3(pick('wind'), -30, 30, base.wind);
  out.forces = (Array.isArray(pick('forces')) ? pick('forces') : [])
    .map(normalForce)
    .filter(Boolean)
    .slice(0, PARTICLE_FORCES_MOST);
  const seed = Number(pick('seed'));
  out.seed = finite(seed) ? Math.max(1, Math.min(999999, Math.round(seed))) : 1;
  const unit = Number(pick('unit'));
  out.unit = finite(unit) && unit > 0 ? Math.min(1000, unit) : 1;
  // Its picture: one given (null takes it off), else the one it had.
  const picture =
    Object.hasOwn(raw, 'picture') && raw.picture !== undefined
      ? normalPicture(raw.picture)
      : normalPicture(base.picture);
  if (picture) out.picture = picture;
  return out;
}

/* A picture for particles: its pixels packed, PICTURE_POINTS_MOST at most,
   each 5 bytes (across and down on a grid of 256, then red, green, blue),
   as base64; `aspect` its width over its height. */
export const PICTURE_POINTS_MOST = 5000;
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
/** A picture as kept, or null. */
export function normalPicture(v) {
  if (!v || typeof v !== 'object' || typeof v.points !== 'string') return null;
  const points = v.points;
  if (
    !points.length ||
    points.length % 4 ||
    points.length > Math.ceil((PICTURE_POINTS_MOST * 5) / 3) * 4 ||
    !B64.test(points)
  )
    return null;
  const aspect = Number(v.aspect);
  return {
    name: typeof v.name === 'string' ? v.name.slice(0, 120) : 'Picture',
    ...(typeof v.src === 'string' && v.src.length <= 400 ? { src: v.src } : {}),
    aspect:
      finite(aspect) && aspect > 0
        ? r4(Math.min(20, Math.max(0.05, aspect)))
        : 1,
    points,
  };
}

const toB64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
/** Picture pixels `rgba` (`w` by `h`, 4 bytes each, rows from the top) as
    particles leave from them: { aspect, points }, or null when nothing
    shows. Its see-through pixels are left out; a picture with none, on a
    plain background (its four corners alike), leaves that background out. */
export function packPicture(
  rgba,
  w,
  h,
  { most = PICTURE_POINTS_MOST, seed = 1 } = {},
) {
  if (!w || !h || rgba.length < w * h * 4) return null;
  let clear = false;
  for (let i = 3; i < rgba.length; i += 4)
    if (rgba[i] < 250) {
      clear = true;
      break;
    }
  let bg = null;
  if (!clear) {
    const at = (x, y) => [
      rgba[(y * w + x) * 4],
      rgba[(y * w + x) * 4 + 1],
      rgba[(y * w + x) * 4 + 2],
    ];
    const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (corners.every((c) => far(c, corners[0]) < 30))
      bg = [0, 1, 2].map((k) => corners.reduce((s, c) => s + c[k], 0) / 4);
  }
  const shown = (withBg) => {
    const out = [];
    for (let i = 0, n = w * h; i < n; i++) {
      const o = i * 4;
      if (rgba[o + 3] < 128) continue;
      if (
        withBg &&
        Math.hypot(
          rgba[o] - withBg[0],
          rgba[o + 1] - withBg[1],
          rgba[o + 2] - withBg[2],
        ) < 48
      )
        continue;
      out.push(i);
    }
    return out;
  };
  // (All of it one colour: it's the picture, not a background.)
  let keep = shown(bg);
  if (!keep.length && bg) keep = shown(null);
  if (!keep.length) return null;
  // As many as fit, spread evenly over it (the same each time).
  let s = seed >>> 0 || 1;
  const rand = () =>
    (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = keep.length - 1; i > 0 && keep.length > most; i--) {
    const j = Math.floor(rand() * (i + 1));
    [keep[i], keep[j]] = [keep[j], keep[i]];
  }
  const chosen = keep.slice(0, most);
  const bytes = new Uint8Array(chosen.length * 5);
  chosen.forEach((i, n) => {
    const x = i % w;
    const y = Math.floor(i / w);
    bytes[n * 5] = Math.min(255, Math.floor(((x + 0.5) / w) * 256));
    bytes[n * 5 + 1] = Math.min(255, Math.floor(((y + 0.5) / h) * 256));
    bytes[n * 5 + 2] = rgba[i * 4];
    bytes[n * 5 + 3] = rgba[i * 4 + 1];
    bytes[n * 5 + 4] = rgba[i * 4 + 2];
  });
  return { aspect: r4(w / h), points: toB64(bytes) };
}

// A picture's points unpacked, by its points (the last few).
const unpacked = new Map();
/** Picture `pic`'s points: { n, x (0 left to 1 right), y (0 top to 1
    bottom), rgb (sRGB 0–1, three each) }, or null. */
export function pictureCells(pic) {
  const points = pic?.points;
  if (typeof points !== 'string' || !points) return null;
  let got = unpacked.get(points);
  if (got) return got;
  let raw;
  try {
    raw = atob(points);
  } catch {
    return null;
  }
  const n = Math.floor(raw.length / 5);
  got = {
    n,
    x: new Float32Array(n),
    y: new Float32Array(n),
    rgb: new Float32Array(n * 3),
  };
  for (let i = 0; i < n; i++) {
    got.x[i] = (raw.charCodeAt(i * 5) + 0.5) / 256;
    got.y[i] = (raw.charCodeAt(i * 5 + 1) + 0.5) / 256;
    for (let k = 0; k < 3; k++)
      got.rgb[i * 3 + k] = raw.charCodeAt(i * 5 + 2 + k) / 255;
  }
  unpacked.set(points, got);
  if (unpacked.size > 8) unpacked.delete(unpacked.keys().next().value);
  return got;
}

/* What a preset's picture is before one is given: a heart, pink at its top
   to orange at its point, so Picture shows what it does. */
let heart = null;
export function defaultPicture() {
  if (heart) return heart;
  const W = 64;
  const rgba = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const u = ((x + 0.5) / W - 0.5) * 2.6;
      const v = (0.5 - (y + 0.5) / W) * 2.6 + 0.25;
      const inside = (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0;
      const o = (y * W + x) * 4;
      const t = y / W;
      rgba[o] = 255;
      rgba[o + 1] = Math.round(70 + 110 * t);
      rgba[o + 2] = Math.round(150 - 120 * t);
      rgba[o + 3] = inside ? 255 : 0;
    }
  heart = {
    name: 'Heart',
    aspect: 1,
    ...packPicture(rgba, W, W, { most: 1600 }),
  };
  return heart;
}

/** Model `root`'s particles ({ part id: particles }), those right. */
export function particlesOf(root) {
  return normalParticles(root?.userData?.fil?.particles);
}
/** Every part's particles a file keeps (fil.particles), those right. */
export function normalParticles(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [id, p] of Object.entries(raw)) {
    const n = normalParticle(p);
    if (n && Object.keys(out).length < EMITTERS_MOST) out[id] = n;
  }
  return out;
}

/** The most alive at once. */
export function particleCount(p, scale = 1) {
  const most = Math.max(
    16,
    Math.ceil((p.rate * p.life * (1 + p.lifeVary) + p.burst) * scale) + 8,
  );
  return Math.min(PARTICLE_COUNT_MOST, most);
}
/** The longest any lives (how far back a time is worked out from). */
export const particleLongest = (p) => p.life * (1 + p.lifeVary);

/** What a length of `p` is in a scene's own: its unit, times its scale, so a
    fire half the size is the same fire, flames, height and speed together. */
export const unitOf = (p) => p.unit * (p.scale || 1);

/** How large an emitter is, in a scene's lengths ([x, y, z]), for its outline
    and how it's picked: its area, a small mark for a point. */
export function emitterSize(p) {
  const u = unitOf(p);
  const least = u * 0.12;
  if (p.from === 'point' || p.from === 'surface') return [least, least, least];
  const [x, y, z] = p.area;
  // A picture stands upright, facing the emitter's front.
  if (p.from === 'picture') {
    const W = Math.max(least, x * u);
    return [W, W / (p.picture?.aspect || 1), least * 0.2];
  }
  if (p.from === 'ring' || p.from === 'plane')
    return [Math.max(least, x * u), least * 0.2, Math.max(least, z * u)];
  return [
    Math.max(least, x * u),
    Math.max(least, y * u),
    Math.max(least, z * u),
  ];
}

const secs = (s) => `${Math.round(s * 10) / 10} s`;
/** Particles `p` in words, for the agent and the panels. */
export function particleWords(p) {
  if (!p) return 'none';
  const name = p.preset
    ? PARTICLE_PRESETS[p.preset].label
    : PARTICLE_LOOKS[p.look];
  const how =
    p.run === 'always'
      ? `${p.rate} a second`
      : p.run === 'loop'
        ? `in bursts${p.burst ? ` of ${p.burst}` : ''}${p.rate ? `, ${p.rate} a second for ${secs(p.duration)}` : ''}, every ${secs(p.duration + p.gap)}`
        : `once${p.burst ? `, ${p.burst} at once` : ''}${p.rate ? `, ${p.rate} a second for ${secs(p.duration)}` : ''}`;
  return `${name}${p.scale !== 1 ? ` at scale ${p.scale}` : ''}: ${PARTICLE_LOOKS[p.look].toLowerCase()} in ${p.from === 'picture' && p.colorBy === 'picture' ? 'its picture’s colours' : p.colors.join(', ')}, ${how}, living ${secs(p.life)}, from ${p.from === 'picture' ? (p.picture ? `the picture ${p.picture.name}` : 'a picture (none given yet: a heart shows)') : PARTICLE_FROM[p.from].toLowerCase()}${p.home ? `, each pulled back to where it left (home ${p.home})` : ''}${p.hit ? `, hitting the scene's parts (bounce ${p.bounce})` : ''}${p.play === 'wait' ? ', waiting to be asked' : p.delay ? ` after ${secs(p.delay)}` : ''}${particleFaint(p)}`;
}

/** What's set far under its preset's look, in words ('' for none): what the
    agent is told as it checks, as a small number reads fine and draws nothing. */
export function particleFaint(p) {
  const was = p && PARTICLE_PRESETS[p.preset];
  if (!was) return '';
  const low = [];
  for (const k of p.look === was.look
    ? ['size', 'rate', 'burst']
    : ['rate', 'burst'])
    // (A burst has no rate by design, and said "it will hardly show" of one.)
    if (was[k] > 0 && p[k] < was[k] * 0.4 && !(k === 'rate' && p.burst > 0))
      low.push(`${k} ${p[k]} against ${was[k]}`);
  return low.length
    ? `, far under the preset (${low.join(', ')}): it will hardly show`
    : '';
}

/** What a check's pictures should draw firing of what waits to be set off, in
    `spray` ({ part: particles }): nothing, unless the change `ids` touched was
    to those alone, when the check is about them. Drawn firing beside everything
    else, a click's burst was taken for the fire's embers, reply after reply. */
export function waitingInCheck(spray = {}, ids = []) {
  const touched = (ids || []).filter((id) => spray[id]);
  return touched.length && touched.every((id) => spray[id].play === 'wait')
    ? touched
    : [];
}
/** What's said of an emitter that waits, in a check's facts. */
export const waitingFact = (p) =>
  p?.play === 'wait'
    ? '; it waits to be set off, so your check pictures don’t draw it firing unless your change is to it alone, and none showing is right'
    : '';

/** The settings an agent's command gives ({ part, ...settings }), those known. */
export function agentParticles(o) {
  const out = {};
  for (const k of [
    'preset',
    'look',
    'blend',
    'color',
    'colors',
    'colorBy',
    'run',
    'play',
    'warm',
    'from',
    'area',
    'aim',
    'wind',
    'floor',
    'hit',
    'forces',
    'seed',
    ...Object.keys(NUM),
  ])
    if (o?.[k] !== undefined) out[k] = o[k];
  // A library picture by its name (the editor reads its pixels), or none.
  if (o?.picture === null || o?.picture === 'none') out.picture = null;
  else if (typeof o?.picture === 'string' && o.picture.trim())
    out.picture = o.picture.trim().slice(0, 200);
  return out;
}

/** What the agent is told particles are (server/model3dChat.js). */
export function particleRules() {
  const list = (o) => Object.keys(o).join('|');
  return `presets ${Object.entries(PARTICLE_PRESETS)
    .map(([k, x]) => `${k} (${x.is})`)
    .join(
      ', ',
    )}: start from the nearest and change what differs. look ${list(PARTICLE_LOOKS)}; blend add (they glow, for fire and light: on a dark background) | normal (for smoke, snow, paper: on a light one too); colors 1–3 hex, over its life (colorBy life) or one each (colorBy random); glow 0–8 makes add brighter (past 1 blooms). Lengths are in units, a scale the editor works out from the scene, not the scene's own numbers: a preset's numbers look right at any size of scene, so never shrink them to match a model that measures 1 tall. Give only what differs from the preset (colours, where, when, more or fewer), and leave size, speed, gravity and area out unless asked. For a bigger or smaller one give scale (0.05–5): the same effect at that size, its flames, how high they rise and how fast all together, so a small campfire is preset fire at scale 0.55, with rate 130 (scaled down, the preset's 260 burn together into a solid blob). Never shrink size, speed or life to make one small: a fire whose flames are small but still rise as high reads as haze, not flame, and cut further it reads as a few embers. A campfire stands on something, or it's a flame on bare floor: in the same reply do "build" at the fire's place (at its x and z, height 0) 4 or 5 logs crossing under the flame, their inner ends lifted, and a ring of small dark stones around them (for a person 1 tall: logs 0.09 long and 0.007 thick, stones 0.01 across in a ring 0.06 out), all lower than a third of the flame, never hiding it; stand the fire a little above them. Sparkles leaving a part (from surface) drift far into the air around it at the preset's speed: to read as coming off it, speed 0.1, life 1.8, swirl 0.3, gravity -0.2. spark and drop stay thin lines at any size: 0.017 is a spark, so a burst of sparks is preset sparks. size ${NUM.size[0]}–${NUM.size[1]} (half its width; 0.017 a spark, 0.04 a snowflake, 0.1 a star, 0.2 a flame, 0.3 a puff), sizeVary 0–1, sizeEnd (its size at the end of its life, 0–6 times), stretch 0–30 (spark and drop: longer as it flies), speed units a second, speedVary 0–1, spread 0–180°, gravity units a second² (positive falls, negative rises), drag 0–12 (air slowing them), wind [x,y,z] (a steady push), swirl 0–12 (turbulence) with swirlScale (higher: tighter eddies), spin (turns a second), floor true (they land) with bounce 0–1; hit true: they meet the scene's parts as they stand, landing on tops (snow on a table, confetti on shoulders, rain on a roof) and bouncing off sides and undersides (sparks off a wall), bounce 0 settling them where they land; an upright sheet with no thickness lets them through. rate is how many a second, burst how many at once as it starts; life seconds, lifeVary 0–1; opacity, fadeIn and fadeOut 0–1 (shares of its life). run always | loop (a burst and duration seconds of rate, then gap seconds, over and over) | once (burst and duration seconds of rate, then done); play start (as the scene opens, after delay) | wait (for an action or a timeline key); warm true is already flowing as the scene opens (snow, dust). from surface (the part's own surface: only on a part with a shape) | point | box | sphere | plane | ring, area [x,y,z] in units its size; aim up|down|forward (the part's own axes, so turning it aims them) | out (away from where each leaves) | any. from picture: each leaves from one of a picture's pixels, in its colour (colorBy picture; life or random use colors), the picture standing upright on the emitter facing its front, area [width,0,0] in units ("picture":"<a name in libraryImages>", "picture":"none" takes it off; with none given a heart shows): a logo or photo drawn in dots, preset picture; home 0–12 pulls each back to where it left (0 none), so with run once, a burst of the picture's dots, speed 3, aim any, drag 0, life 30 and home 3 they fly apart and come back together into it, and with a push force near it they scatter and return. forces: up to ${PARTICLE_FORCES_MOST} of {"kind":"${list(PARTICLE_FORCES)}","part":"p3" (none: the emitter),"strength":2,"reach":0 (units; 0 everywhere)}. What leaves something (sparkles off her robes, steam off a cup, embers off a sword) is set_particles on that part, even when the whole model is one mesh, so they leave its surface; an emitter is for what stands on its own (a campfire, snow). Count stays under ${PARTICLE_COUNT_MOST} per emitter (rate × life + burst), ${EMITTERS_MOST} emitters a scene; use as few as look right (a few hundred alive is plenty; phones draw half). If they aren't plain to see at a glance in your check picture, they're too small or too few for the person too: fix it.`;
}
