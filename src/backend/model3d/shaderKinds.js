/* Shaders: moving pictures drawn by the graphics card, as shaders.com
   draws its textures, each a preset from a library with a few controls:
   its colours, how fast it moves, how large it is, and one of its own.
   The look's background can be one (look.js, background kind 'shader'),
   kept in the model's file with the rest of its look, and a part can wear
   one over its own material (fil.shaders, by part id), as shaders.com's
   shape effects do, and Add › Shaders makes shapes to wear one (a floor,
   a portal, fog); shaderLib.js draws them. No three.js here: the server
   checks the agent's with it. */

const p = (k, label, min, max, v, step = 0.01) => ({
  k,
  label,
  min,
  max,
  v,
  step,
});
/** Every shader's own speed (0 holds it still) and size (larger: its
    features larger, fewer of them in the frame). */
export const SHADER_SPEED = p('speed', 'Speed', 0, 3, 1);
export const SHADER_SCALE = p('scale', 'Scale', 0.25, 4, 1);

/* Backgrounds, in the order they're offered: each a name, its colours
   ([what each colours, as it starts]) and its own setting, if any. */
export const BG_SHADERS = {
  aurora: {
    label: 'Aurora',
    colors: [
      ['Sky', '#030716'],
      ['Light', '#2bf0a8'],
      ['Tips', '#8b5cff'],
    ],
    params: [p('glow', 'Glow', 0, 2, 1)],
  },
  mesh: {
    label: 'Mesh gradient',
    colors: [
      ['First', '#1d0b45'],
      ['Second', '#6d2fd1'],
      ['Third', '#ff5fa2'],
      ['Fourth', '#ffb36b'],
    ],
    params: [p('swirl', 'Swirl', 0, 1, 0.4)],
  },
  silk: {
    label: 'Silk',
    colors: [
      ['Deep', '#0b0b24'],
      ['Middle', '#3f5efb'],
      ['Light', '#fc466b'],
    ],
    params: [p('folds', 'Folds', 1, 8, 3, 0.1)],
  },
  studio: {
    label: 'Studio lights',
    colors: [
      ['Wall', '#17181d'],
      ['Key', '#ffffff'],
      ['Accent', '#6f8cff'],
    ],
    params: [p('glow', 'Glow', 0, 2, 1)],
  },
  plasma: {
    label: 'Plasma',
    colors: [
      ['Dark', '#0d0221'],
      ['Middle', '#ff2e88'],
      ['Light', '#ffd319'],
    ],
    params: [],
  },
  rays: {
    label: 'Light rays',
    colors: [
      ['Dark', '#04050c'],
      ['Light', '#ffe3a6'],
      ['Haze', '#5d6bff'],
    ],
    params: [p('spread', 'Spread', 0.2, 1.5, 0.7)],
  },
  sunburst: {
    label: 'Sunburst',
    colors: [
      ['Ray', '#ff7a3d'],
      ['Between', '#ffc46b'],
    ],
    params: [p('rays', 'Rays', 4, 32, 12, 1)],
  },
  nebula: {
    label: 'Space',
    colors: [
      ['Space', '#02030a'],
      ['Cloud', '#5b2cff'],
      ['Glow', '#ff4fa8'],
    ],
    params: [p('stars', 'Stars', 0, 1, 0.6)],
  },
  cells: {
    label: 'Cells',
    colors: [
      ['Cell', '#08101f'],
      ['Edge', '#36e2ff'],
    ],
    params: [p('edge', 'Edge', 0, 1, 0.3)],
  },
  synthwave: {
    label: 'Synthwave',
    colors: [
      ['Sky', '#14002b'],
      ['Horizon', '#ff3d9a'],
      ['Grid', '#2de2ff'],
      ['Sun', '#ffd166'],
    ],
    params: [],
  },
  lava: {
    label: 'Lava lamp',
    colors: [
      ['Back', '#1a0602'],
      ['Wax', '#ff3b1f'],
      ['Hot', '#ffb347'],
    ],
    params: [p('blobs', 'Blobs', 3, 9, 7, 1)],
  },
  dots: {
    label: 'Dot grid',
    colors: [
      ['Back', '#0b0c12'],
      ['Dot', '#7c8cff'],
      ['Twinkle', '#ffffff'],
    ],
    params: [p('size', 'Dot size', 0.1, 0.9, 0.35)],
  },
  smoke: {
    label: 'Smoke',
    colors: [
      ['Back', '#07080c'],
      ['Smoke', '#7d8699'],
      ['Light', '#c9a8ff'],
    ],
    params: [p('density', 'Density', 0, 1, 0.5)],
  },
};
export const BG_SHADER_ORDER = Object.keys(BG_SHADERS);

/* Shaders on parts, in the order they're offered: each over the part's
   own material, lit by the scene's lights (`see`: see-through). */
export const PART_SHADERS = {
  foil: {
    label: 'Holographic foil',
    colors: [['Base', '#d6dae3']],
    params: [p('bands', 'Bands', 1, 8, 3, 0.1)],
  },
  liquid: {
    label: 'Liquid metal',
    colors: [
      ['Light', '#f4f6fa'],
      ['Dark', '#5d6577'],
    ],
    params: [p('flow', 'Flow', 0, 1, 0.5)],
  },
  hologram: {
    label: 'Hologram',
    see: true,
    colors: [
      ['Glow', '#3ff2ff'],
      ['Rim', '#c8fdff'],
    ],
    params: [p('lines', 'Lines', 4, 80, 28, 1)],
  },
  neon: {
    label: 'Neon edge',
    colors: [
      ['Body', '#07070b'],
      ['Edge', '#ff2bd6'],
    ],
    params: [p('width', 'Width', 0, 1, 0.5)],
  },
  gradient: {
    label: 'Gradient',
    colors: [
      ['First', '#5b2cff'],
      ['Second', '#ff4fa8'],
      ['Third', '#ffb36b'],
    ],
    params: [p('glow', 'Glow', 0, 1, 0.25)],
  },
  lava: {
    label: 'Lava',
    colors: [
      ['Crust', '#140806'],
      ['Hot', '#ff3d0a'],
      ['Core', '#ffcf5a'],
    ],
    params: [p('cracks', 'Cracks', 0, 1, 0.5)],
  },
  water: {
    label: 'Water',
    colors: [
      ['Deep', '#06395c'],
      ['Light', '#8be9ff'],
    ],
    params: [p('ripples', 'Ripples', 0, 1, 0.5)],
  },
  film: {
    label: 'Thin film',
    colors: [['Base', '#0b0b12']],
    params: [p('thickness', 'Thickness', 0, 1, 0.5)],
  },
  marble: {
    label: 'Marble',
    colors: [
      ['Stone', '#f2efe9'],
      ['Vein', '#3c404b'],
      ['Gold', '#c9a24a'],
    ],
    params: [p('veins', 'Veins', 0, 1, 0.5)],
  },
  stripes: {
    label: 'Stripes',
    colors: [
      ['First', '#ff3d7f'],
      ['Second', '#ffe14d'],
    ],
    params: [p('count', 'Stripes', 2, 40, 10, 1)],
  },
  toon: {
    label: 'Toon',
    colors: [
      ['Shadow', '#2b2440'],
      ['Line', '#121018'],
    ],
    params: [p('steps', 'Steps', 2, 6, 3, 1)],
  },
  dissolve: {
    label: 'Dissolve',
    colors: [
      ['Edge', '#ff6a1a'],
      ['Glow', '#ffe08a'],
    ],
    params: [p('amount', 'Amount', 0, 1, 0.6)],
  },
  xray: {
    label: 'X-ray',
    see: true,
    colors: [['Glow', '#7fd4ff']],
    params: [p('edge', 'Edge', 0, 1, 0.5)],
  },
  plasma: {
    label: 'Plasma',
    colors: [
      ['Core', '#090616'],
      ['Energy', '#5b8cff'],
      ['Hot', '#ff5fd2'],
    ],
    params: [p('swirl', 'Swirl', 0, 1, 0.5)],
  },
  // Around the part's own up: a disc, a ring lying flat.
  portal: {
    label: 'Portal',
    colors: [
      ['Inside', '#05020f'],
      ['Swirl', '#7b3cff'],
      ['Edge', '#3fe8ff'],
    ],
    params: [p('twist', 'Twist', 0, 1, 0.5)],
  },
  // Across the part's own floor, fading to its edges.
  grid: {
    label: 'Grid',
    see: true,
    colors: [
      ['Floor', '#05060a'],
      ['Lines', '#2de2ff'],
    ],
    params: [p('squares', 'Squares', 2, 40, 14, 1)],
  },
  // From the part's top (where the light is) down, gone by its bottom.
  beam: {
    label: 'Light beam',
    see: true,
    colors: [
      ['Light', '#ffe7b0'],
      ['Dust', '#ffffff'],
    ],
    params: [p('dust', 'Dust', 0, 1, 0.5)],
  },
  fog: {
    label: 'Fog',
    see: true,
    colors: [['Fog', '#c9d2e0']],
    params: [p('density', 'Density', 0, 1, 0.6)],
  },
};
export const PART_SHADER_ORDER = Object.keys(PART_SHADERS);
// The most parts a model keeps shaders on.
export const SHADED_PARTS_MOST = 200;

/* Add › Shaders: shapes made to wear a part shader, each what it is, its
   shape and settings (lengths in new shapes' units), how it's turned and stretched,
   how high it floats (units), its shader, and where it goes: beside
   what's there (the default), or under it (a floor), around it (fog) or
   over it (a beam of light), sized to it. */
export const SHADER_OBJECTS = {
  panel: {
    label: 'Panel',
    is: 'a thin card standing up',
    shape: 'box',
    params: { width: 1.6, height: 1, depth: 0.04, round: 0.08 },
    shader: { type: 'gradient', glow: 0.45 },
  },
  orb: {
    label: 'Orb',
    is: 'a ball floating over the ground',
    shape: 'sphere',
    params: { diameter: 1 },
    up: 0.35,
    shader: { type: 'plasma' },
  },
  ring: {
    label: 'Ring',
    is: 'a ring standing up',
    shape: 'torus',
    params: { diameter: 1.2, thickness: 0.14 },
    shader: { type: 'neon' },
  },
  portal: {
    label: 'Portal',
    is: 'a thin disc standing up',
    shape: 'cylinder',
    params: { diameter: 1.4, height: 0.04 },
    r: [90, 0, 0],
    shader: { type: 'portal' },
  },
  floor: {
    label: 'Floor',
    is: 'a floor under everything, wider than it, fading out',
    shape: 'plane',
    params: { width: 6, depth: 6 },
    at: 'under',
    shader: { type: 'grid' },
  },
  beam: {
    label: 'Light beam',
    is: 'a spotlight’s cone over everything, from the ground up',
    shape: 'cylinder',
    params: { diameter: 1.2, height: 3, top: 0.12 },
    at: 'over',
    shader: { type: 'beam' },
  },
  fog: {
    label: 'Fog',
    is: 'a low dome of mist on the ground around everything',
    shape: 'sphere',
    params: { diameter: 4, cut: 0.5 },
    s: [1, 0.4, 1],
    at: 'around',
    shader: { type: 'fog' },
  },
};
export const SHADER_OBJECT_ORDER = Object.keys(SHADER_OBJECTS);

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) =>
  typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d;
const clamp = (v, lo, hi, d) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, v))
    : d;
const kindOf = (lib, t) =>
  typeof t === 'string' && Object.hasOwn(lib, t) ? t : null;

/* The same for either library: a shader as kept, changed, and the agent's. */
const paramsIn = (lib, type) => [
  ...(lib[type]?.params || []),
  SHADER_SPEED,
  SHADER_SCALE,
];
function normalIn(lib, type, r) {
  const out = {
    type,
    colors: lib[type].colors.map(([, v], i) =>
      hex(Array.isArray(r.colors) ? r.colors[i] : null, v),
    ),
  };
  for (const x of paramsIn(lib, type))
    out[x.k] = clamp(r[x.k], x.min, x.max, x.v);
  return out;
}
function patchIn(lib, was, patch) {
  const type = kindOf(lib, patch.type) || was.type;
  const start = type === was.type ? was : normalIn(lib, type, {});
  const given = Array.isArray(patch.colors) ? patch.colors : [];
  const fields = Object.fromEntries(
    paramsIn(lib, type)
      .map((x) => [x.k, patch[x.k]])
      .filter(([, v]) => v !== undefined),
  );
  return normalIn(lib, type, {
    ...start,
    ...fields,
    colors: start.colors.map((c, i) => hex(given[i], c)),
  });
}
function agentIn(lib, o) {
  const r =
    typeof o === 'string' ? { type: o } : o && typeof o === 'object' ? o : null;
  if (!r) return null;
  const out = {};
  if (kindOf(lib, r.type)) out.type = r.type;
  if (Array.isArray(r.colors) && r.colors.some((c) => hex(c)))
    out.colors = r.colors.slice(0, 4).map((c) => hex(c, null));
  const params = new Map(
    [
      ...Object.values(lib).flatMap((x) => x.params),
      SHADER_SPEED,
      SHADER_SCALE,
    ].map((x) => [x.k, x]),
  );
  for (const [k, x] of params)
    if (typeof r[k] === 'number' && Number.isFinite(r[k]))
      out[k] = clamp(r[k], x.min, x.max);
  return Object.keys(out).length ? out : null;
}

/** Background shader `type`'s settings: its own, then speed and scale. */
export const bgShaderParams = (type) => paramsIn(BG_SHADERS, type);

/** A background shader as kept: { type, colors, speed, scale, …its own },
    every field there and in range (Aurora when it's none of them). */
export function normalBgShader(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return normalIn(BG_SHADERS, kindOf(BG_SHADERS, r.type) || 'aurora', r);
}

/** Shader `now` with `patch` made: { type, colors (by place: a colour
    where one changes, null where it doesn't), speed, scale, …its own }.
    Another type starts from its own colours and settings. */
export function patchBgShader(now, patch) {
  const was = normalBgShader(now);
  return patch && typeof patch === 'object'
    ? patchIn(BG_SHADERS, was, patch)
    : was;
}

/** The agent's background shader (a type's name, or { type, colors,
    speed, scale, …its own }) as a patch, checked: null when there's
    nothing in it to make. */
export const agentBgShader = (o) => agentIn(BG_SHADERS, o);

/** A background shader in a few words, for a summary or a prompt. */
export const bgShaderLabel = (s) => BG_SHADERS[normalBgShader(s).type].label;

/** Part shader `type`'s settings: its own, then speed and scale. */
export const partShaderParams = (type) => paramsIn(PART_SHADERS, type);

/** A part's shader as kept ({ type, colors, speed, scale, …its own },
    every field in range), or null when it names none. */
export function normalPartShader(raw) {
  const type = kindOf(PART_SHADERS, raw?.type);
  return type ? normalIn(PART_SHADERS, type, raw) : null;
}

/** A part's shader `now` (or none) with `patch` made, as patchBgShader:
    null when there's still no type. */
export function patchPartShader(now, patch) {
  const was = normalPartShader(now);
  if (!patch || typeof patch !== 'object') return was;
  if (!was && !kindOf(PART_SHADERS, patch.type)) return null;
  return patchIn(
    PART_SHADERS,
    was || normalIn(PART_SHADERS, patch.type, {}),
    patch,
  );
}

/** The agent's part shader, as agentBgShader's. */
export const agentPartShader = (o) => agentIn(PART_SHADERS, o);

/** Every part's shader the file keeps (fil.shaders: { part id: shader }),
    those that are right. */
export function normalShaders(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, s] of Object.entries(raw).slice(0, SHADED_PARTS_MOST)) {
    const n =
      typeof id === 'string' && id.length <= 40 ? normalPartShader(s) : null;
    if (n) out[id] = n;
  }
  return out;
}

/** A part's shader in a few words, for a summary or a prompt. */
export const partShaderLabel = (s) =>
  PART_SHADERS[normalPartShader(s)?.type]?.label || '';
