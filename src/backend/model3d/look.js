/* How a 3D model's scene looks in the editor (the Scene tab,
   ScenePanel.jsx): its lights, sky, exposure, background, backdrop, floor
   shadow, floor reflection, fog and effects, as plain data kept in the model's file beside the model
   (root.userData.fil.look, the glTF scene's extras). None of it is baked
   into the meshes or textures, so the model stays the same GLB in a game,
   on a page or in a video; lookRender.js draws it. A change is a patch
   (applyLookPatch), the same from the panel and from the agent, whose
   commands the server checks with agentLookPatch. No three.js here: the
   server reads it too. */

import { agentBgShader, normalBgShader, patchBgShader } from './shaderKinds.js';

export const SKIES = {
  studio: 'Studio',
  day: 'Daylight',
  hdri: 'Photo studio',
  photo: 'Photo (HDRI)',
  soft: 'Overcast',
  sunset: 'Sunset',
  night: 'Night',
  neon: 'Neon',
  none: 'None',
};
export const TONES = {
  neutral: 'Neutral',
  aces: 'ACES',
  agx: 'AgX',
  filmic: 'Filmic',
  none: 'None',
};
export const BACKGROUNDS = {
  none: 'None',
  color: 'Colour',
  gradient: 'Gradient',
  sky: 'Sky',
  shader: 'Shader',
};
export const LIGHT_KINDS = {
  sun: 'Sun',
  spot: 'Spot',
  point: 'Point',
  fill: 'Fill',
};
export const VIEW_MODES = {
  rendered: 'Rendered',
  solid: 'Solid',
  matcap: 'Matcap',
  wire: 'Wireframe',
  normals: 'Normals',
  xray: 'X-ray',
};
export const MAX_LIGHTS = 8;
/* What stands behind and under the model in its pictures and renders,
   drawn around it at its size and never part of it: a photo studio's
   sweep (a floor that curves up into a wall behind), or a ground. */
export const BACKDROPS = {
  none: 'None',
  sweep: 'Studio sweep',
  ground: 'Ground',
};
/* A backdrop's material: how rough it is, and a pattern drawn on it (made
   here, no pictures to fetch), tinted by its colour; picked without a
   colour, a patterned one brings its own. */
export const GROUNDS = {
  matte: { label: 'Matte', rough: 0.92 },
  satin: { label: 'Satin', rough: 0.5 },
  glossy: { label: 'Glossy', rough: 0.14 },
  concrete: {
    label: 'Concrete',
    rough: 0.88,
    pattern: 'concrete',
    color: '#b8b5ae',
  },
  sand: { label: 'Sand', rough: 0.96, pattern: 'sand', color: '#d9c49b' },
  grass: { label: 'Grass', rough: 0.95, pattern: 'grass', color: '#5f8f3c' },
  wood: { label: 'Wood', rough: 0.62, pattern: 'wood', color: '#9c6d45' },
  tiles: { label: 'Tiles', rough: 0.3, pattern: 'tiles', color: '#e9e6e0' },
  checker: {
    label: 'Checker',
    rough: 0.55,
    pattern: 'checker',
    color: '#dcdcdc',
  },
  grid: { label: 'Grid', rough: 0.7, pattern: 'grid', color: '#d3d6dc' },
};

/* A light: `around` the model in degrees (0 in front of it, +z; 90 at its
   left, +x), `height` above the horizon in degrees, `distance` from its
   middle in the model's radii (spot and point), `strength` as bright as a
   sun of that strength where it lands, `angle` a spot's cone and
   `softness` its edge, `ground` a fill's colour from below. */
const LIGHT = {
  kind: 'sun',
  name: '',
  color: '#ffffff',
  ground: '#444450',
  strength: 1,
  around: 30,
  height: 45,
  distance: 3,
  angle: 30,
  softness: 0.3,
  shadow: false,
  on: true,
};
const RANGE = {
  strength: [0, 20],
  around: [-180, 180],
  height: [-90, 90],
  distance: [0.5, 12],
  angle: [5, 90],
  softness: [0, 1],
};

const light = (kind, name, fields) => ({ ...LIGHT, kind, name, ...fields });
/** Lighting presets: lights, sky, exposure and tone, in that order of
    use. Studio is the editor's lighting before there was a Scene tab. */
export const LIGHTINGS = {
  studio: {
    label: 'Studio',
    sky: 'studio',
    skyStrength: 1,
    exposure: 1,
    tone: 'neutral',
    lights: [
      light('fill', 'Fill', { strength: 0.6, ground: '#444450' }),
      light('sun', 'Key', { strength: 1.4, around: 37, height: 50 }),
    ],
  },
  three: {
    label: 'Three-point',
    sky: 'studio',
    skyStrength: 0.35,
    exposure: 1,
    tone: 'neutral',
    lights: [
      light('sun', 'Key', {
        color: '#fff1e0',
        strength: 2.4,
        around: 40,
        height: 35,
        shadow: true,
      }),
      light('sun', 'Fill', {
        color: '#dfe8ff',
        strength: 0.7,
        around: -55,
        height: 15,
      }),
      light('sun', 'Rim', {
        color: '#ffffff',
        strength: 2.6,
        around: 160,
        height: 40,
      }),
    ],
  },
  golden: {
    label: 'Golden hour',
    sky: 'sunset',
    skyStrength: 0.8,
    exposure: 1.05,
    tone: 'agx',
    lights: [
      light('sun', 'Sun', {
        color: '#ffb36b',
        strength: 3.2,
        around: 65,
        height: 14,
        shadow: true,
        softness: 0.5,
      }),
      light('fill', 'Sky', {
        color: '#ffd8a8',
        ground: '#3a2a48',
        strength: 0.45,
      }),
    ],
  },
  overcast: {
    label: 'Overcast',
    sky: 'soft',
    skyStrength: 1.2,
    exposure: 1,
    tone: 'neutral',
    lights: [
      light('fill', 'Sky', {
        color: '#eef3ff',
        ground: '#5d6066',
        strength: 0.8,
      }),
      light('sun', 'Sun', {
        strength: 0.6,
        around: 20,
        height: 70,
        shadow: true,
        softness: 1,
      }),
    ],
  },
  night: {
    label: 'Night',
    sky: 'night',
    skyStrength: 0.45,
    exposure: 0.95,
    tone: 'aces',
    lights: [
      light('sun', 'Moon', {
        color: '#9db8ff',
        strength: 1.1,
        around: -40,
        height: 45,
        shadow: true,
      }),
      light('point', 'Lamp', {
        color: '#ffb066',
        strength: 2.2,
        around: 60,
        height: 10,
        distance: 2,
      }),
    ],
  },
  neon: {
    label: 'Neon rim',
    sky: 'neon',
    skyStrength: 0.5,
    exposure: 1,
    tone: 'aces',
    lights: [
      light('sun', 'Pink', {
        color: '#ff3dbb',
        strength: 3.2,
        around: 125,
        height: 15,
      }),
      light('sun', 'Cyan', {
        color: '#2ee6ff',
        strength: 3.2,
        around: -125,
        height: 15,
      }),
      light('sun', 'Key', {
        color: '#ffffff',
        strength: 0.35,
        around: 0,
        height: 30,
      }),
    ],
  },
  dramatic: {
    label: 'Dramatic',
    sky: 'studio',
    skyStrength: 0.12,
    exposure: 1,
    tone: 'aces',
    lights: [
      light('spot', 'Key', {
        color: '#fff4e6',
        strength: 5,
        around: 45,
        height: 45,
        distance: 3,
        angle: 24,
        softness: 0.35,
        shadow: true,
      }),
    ],
  },
  daylight: {
    label: 'Daylight',
    sky: 'day',
    skyStrength: 0.9,
    exposure: 1,
    // (AgX greys a blue sky.)
    tone: 'neutral',
    day: { around: 40, height: 35, haze: 0.3 },
    lights: [
      light('sun', 'Sun', {
        color: '#fff3e2',
        strength: 2.6,
        around: 40,
        height: 35,
        shadow: true,
        softness: 0.4,
      }),
    ],
  },
  even: {
    label: 'Even',
    sky: 'studio',
    skyStrength: 1.3,
    exposure: 1,
    tone: 'neutral',
    lights: [
      light('fill', 'Fill', {
        color: '#ffffff',
        ground: '#9a9aa2',
        strength: 1,
      }),
    ],
  },
  /* A dark stage: the one preset with a stage of its own (`stage`: its
     background, backdrop, reflection and fog, on as it's picked, and taken
     away with it unless they've been changed since). */
  stage: {
    label: 'Stage',
    sky: 'studio',
    skyStrength: 0.14,
    exposure: 1,
    tone: 'aces',
    lights: [
      light('spot', 'Key', {
        color: '#fff6ec',
        strength: 5.5,
        around: 28,
        height: 52,
        distance: 3.2,
        angle: 34,
        softness: 0.9,
        shadow: true,
      }),
      light('spot', 'Rim', {
        color: '#c9d6ff',
        strength: 6,
        around: 158,
        height: 30,
        distance: 3.5,
        angle: 26,
        softness: 0.9,
      }),
      light('spot', 'Kick', {
        color: '#ffd9c2',
        strength: 1.4,
        around: -115,
        height: 14,
        distance: 3.5,
        angle: 26,
        softness: 0.9,
      }),
    ],
    stage: {
      background: { kind: 'color', color: '#08090c' },
      backdrop: {
        kind: 'ground',
        color: '#16171c',
        material: 'matte',
        size: 9,
        fade: 0.65,
      },
      reflection: { on: true, strength: 0.85, blur: 0.2, fade: 0.32 },
      fog: { on: true, color: '#6b7382', height: 0.45, thickness: 0.13 },
    },
  },
};

/* Effects, in the order they're drawn: light first (as a camera sees it),
   then looks laid over the picture. Each param is a slider ({min, max}),
   a colour ({color}), a choice ({options}) or a switch ({bool}). */
const p = (k, label, min, max, v, step = 0.01) => ({
  k,
  label,
  min,
  max,
  v,
  step,
});
const c = (k, label, v, when) => ({
  k,
  label,
  color: true,
  v,
  ...(when ? { when } : {}),
});
const o = (k, label, options, v) => ({ k, label, options, v });
export const EFFECTS = {
  ao: {
    label: 'Ambient occlusion',
    lens: true,
    params: [
      p('strength', 'Strength', 0, 2, 1),
      p('radius', 'Radius', 0.02, 1, 0.2),
    ],
  },
  outline: {
    label: 'Ink outlines',
    lens: true,
    params: [
      p('thickness', 'Thickness', 0.5, 4, 1.4, 0.1),
      p('strength', 'Strength', 0, 1, 1),
      c('ink', 'Ink', '#0b0b0f'),
    ],
  },
  dof: {
    label: 'Depth of field',
    lens: true,
    params: [p('blur', 'Blur', 0, 1, 0.4), p('focus', 'Focus', -1, 1, 0)],
  },
  bloom: {
    label: 'Bloom',
    lens: true,
    params: [
      p('strength', 'Strength', 0, 3, 0.8),
      p('radius', 'Spread', 0, 1, 0.4),
      p('threshold', 'Threshold', 0, 1, 0.8),
    ],
  },
  trail: {
    label: 'Motion trail',
    lens: true,
    params: [p('length', 'Length', 0, 1, 0.6)],
  },
  // A Kuwahara filter: flat strokes of colour that keep edges, as painted.
  paint: { label: 'Painterly', params: [p('size', 'Brush', 1, 8, 3, 1)] },
  grade: {
    label: 'Colour grade',
    params: [
      p('contrast', 'Contrast', -1, 1, 0.1),
      p('saturation', 'Saturation', -1, 1, 0.1),
      p('warmth', 'Warmth', -1, 1, 0),
      p('brightness', 'Brightness', -1, 1, 0),
    ],
  },
  aberration: {
    label: 'Chromatic aberration',
    params: [p('amount', 'Amount', 0, 1, 0.35)],
  },
  glitch: {
    label: 'Glitch',
    params: [p('amount', 'Amount', 0, 1, 0.4), p('speed', 'Speed', 0, 1, 0.5)],
  },
  pixelate: {
    label: 'Pixelate',
    params: [p('size', 'Pixel size', 1, 32, 6, 1)],
  },
  halftone: {
    label: 'Halftone',
    params: [
      p('size', 'Dot size', 3, 24, 8, 1),
      p('angle', 'Angle', 0, 90, 45, 1),
      o('style', 'Inks', { cmyk: 'CMYK', mono: 'One ink' }, 'cmyk'),
      c('ink', 'Ink', '#141414', { style: 'mono' }),
    ],
  },
  dither: {
    label: 'Dither',
    params: [
      o(
        'palette',
        'Palette',
        {
          mono: '1-bit',
          gameboy: 'Game Boy',
          pico: 'PICO-8',
          cga: 'CGA',
          duo: 'Two colours',
        },
        'mono',
      ),
      p('scale', 'Scale', 1, 8, 2, 1),
      c('dark', 'Dark', '#14121c', { palette: 'duo' }),
      c('light', 'Light', '#f2ead8', { palette: 'duo' }),
    ],
  },
  ascii: {
    label: 'ASCII',
    params: [
      p('size', 'Cell size', 6, 24, 10, 1),
      o(
        'tint',
        'Colour',
        { original: 'Its colours', mono: 'One colour' },
        'original',
      ),
      c('ink', 'Ink', '#7dff9a', { tint: 'mono' }),
    ],
  },
  scanlines: {
    label: 'CRT scanlines',
    params: [
      p('amount', 'Amount', 0, 1, 0.35),
      p('size', 'Line size', 2, 8, 3, 1),
    ],
  },
  grain: { label: 'Film grain', params: [p('amount', 'Amount', 0, 1, 0.25)] },
  vignette: {
    label: 'Vignette',
    params: [
      p('amount', 'Amount', 0, 1, 0.45),
      p('softness', 'Softness', 0, 1, 0.5),
    ],
  },
};
export const EFFECT_ORDER = Object.keys(EFFECTS);

const fx = (type, fields = {}) => [
  type,
  { ...effectDefaults(type), ...fields },
];
/** Effect presets: each replaces the effects there are, and some the
    background they're made for (a terminal's black, a comic's paper). */
export const STYLES = {
  cinematic: {
    label: 'Cinematic',
    effects: [
      fx('bloom', { strength: 0.5, radius: 0.5, threshold: 0.85 }),
      fx('grade', { contrast: 0.15, saturation: -0.05, warmth: 0.1 }),
      fx('aberration', { amount: 0.15 }),
      fx('grain', { amount: 0.15 }),
      fx('vignette', { amount: 0.4 }),
    ],
  },
  pixel: {
    label: 'Pixel art',
    effects: [
      fx('pixelate', { size: 5 }),
      fx('dither', { palette: 'pico', scale: 5 }),
    ],
  },
  gameboy: {
    label: 'Game Boy',
    background: { kind: 'color', color: '#ffffff' },
    effects: [
      fx('pixelate', { size: 4 }),
      fx('dither', { palette: 'gameboy', scale: 4 }),
    ],
  },
  comic: {
    label: 'Comic',
    background: { kind: 'color', color: '#f3ecd9' },
    effects: [
      fx('outline', { thickness: 1.6 }),
      fx('grade', { contrast: 0.2, saturation: 0.3 }),
      fx('halftone', { size: 6, style: 'cmyk' }),
    ],
  },
  crt: {
    label: 'Retro CRT',
    background: { kind: 'color', color: '#0b0a10' },
    effects: [
      fx('bloom', { strength: 0.6, threshold: 0.7 }),
      fx('aberration', { amount: 0.45 }),
      fx('scanlines', { amount: 0.4 }),
      fx('grain', { amount: 0.2 }),
      fx('vignette', { amount: 0.55 }),
    ],
  },
  terminal: {
    label: 'Terminal',
    background: { kind: 'color', color: '#040705' },
    effects: [
      fx('ascii', { size: 10, tint: 'mono', ink: '#7dff9a' }),
      fx('scanlines', { amount: 0.2 }),
      fx('vignette', { amount: 0.4 }),
    ],
  },
  dreamy: {
    label: 'Dreamy',
    effects: [
      fx('bloom', { strength: 1.2, radius: 0.8, threshold: 0.6 }),
      fx('grade', {
        contrast: -0.1,
        saturation: -0.1,
        warmth: 0.15,
        brightness: 0.05,
      }),
      fx('aberration', { amount: 0.2 }),
      fx('vignette', { amount: 0.3 }),
    ],
  },
  glitch: {
    label: 'Glitch',
    effects: [
      fx('glitch', { amount: 0.6 }),
      fx('aberration', { amount: 0.5 }),
      fx('scanlines', { amount: 0.25 }),
      fx('grain', { amount: 0.3 }),
    ],
  },
};

/* Styles: how the model's surfaces take the light, drawn over its own
   materials and never saved into them (lookRender.js swaps them in only
   as the picture is drawn), with the lights, sky and effects each is made
   for. Anime draws every material as cel shading: its own colour and
   texture in three flat bands of light, inked. Stylised game is a soft,
   hand-painted look: light wrapped round, specular softened, a warm
   bounce from below. Photoreal keeps the materials as they are, lit by a
   photo studio's HDRI with soft shadows and ambient occlusion. Picking one
   sets those; lights and effects can be changed after and it stays. */
export const SHADES = {
  none: { label: 'As made' },
  anime: {
    label: 'Anime',
    sky: 'studio',
    skyStrength: 0.4,
    exposure: 1,
    tone: 'neutral',
    lights: [
      light('fill', 'Fill', {
        color: '#f3f1ff',
        ground: '#b8a9c9',
        strength: 2,
      }),
      light('sun', 'Key', {
        color: '#fff8f0',
        strength: 2.4,
        around: 35,
        height: 40,
      }),
      light('sun', 'Rim', {
        color: '#ffffff',
        strength: 3,
        around: 165,
        height: 25,
      }),
    ],
    effects: [
      fx('outline', { thickness: 1.8, strength: 0.9, ink: '#1f1726' }),
      fx('grade', {
        contrast: 0.06,
        saturation: 0.18,
        warmth: 0,
        brightness: 0.02,
      }),
    ],
  },
  game: {
    label: 'Stylised game',
    sky: 'studio',
    skyStrength: 0.55,
    exposure: 1.05,
    tone: 'neutral',
    lights: [
      light('fill', 'Bounce', {
        color: '#d9e8ff',
        ground: '#c98c56',
        strength: 0.9,
      }),
      light('sun', 'Key', {
        color: '#ffe6c4',
        strength: 2.6,
        around: 40,
        height: 45,
        shadow: true,
        softness: 0.6,
      }),
      light('sun', 'Rim', {
        color: '#a9c8ff',
        strength: 2.2,
        around: 160,
        height: 30,
      }),
    ],
    floor: { shadow: true, opacity: 0.35 },
    effects: [
      fx('paint', { size: 2 }),
      fx('grade', {
        contrast: 0.08,
        saturation: 0.22,
        warmth: 0.08,
        brightness: 0.02,
      }),
    ],
  },
  photo: {
    label: 'Photoreal',
    sky: 'hdri',
    skyStrength: 1,
    exposure: 0.9,
    tone: 'aces',
    lights: [
      light('sun', 'Key', {
        color: '#fff4e8',
        strength: 1.6,
        around: 45,
        height: 40,
        shadow: true,
        softness: 0.7,
      }),
    ],
    floor: { shadow: true, opacity: 0.55 },
    effects: [fx('ao', { strength: 1.1, radius: 0.18 })],
  },
};

export function effectDefaults(type) {
  return Object.fromEntries(
    (EFFECTS[type]?.params || []).map((x) => [x.k, x.v]),
  );
}

/* A backdrop at the model's size (r its radius, half its box across):
   `size` how far it reaches from the middle in radii, `distance` how far
   behind it a sweep's wall stands and `height` how tall it is, `curve` how
   much of that height the bend into the wall takes, `turn` which way it
   faces (degrees about up; 0, the wall behind at −z), `fade` how much of a
   ground's edge melts into the background, `tile` its pattern's scale. */
// How wide a sweep is, either side of its middle, in its sizes (lookRender.js draws it).
export const SWEEP_WIDE = 5;
/** The ground a look draws under a model whose box is `box` (min, max:
    arrays or Vector3s): null when it has none (no backdrop), else { kind:
    'ground', centre [x, z], y, radius } (a disc, its radius where its edge is
    half faded) or { kind: 'sweep', centre, y, turn (degrees), halfWide,
    front, back, height } (its floor from back to front, its wall up from the
    back), in the scene's units. Physics stands on it (physicsPlay.js). */
export function groundOf(rawLook, box) {
  const b = normalLook(rawLook).backdrop;
  if (b.kind === 'none' || !box) return null;
  const [min, max] = [box.min, box.max].map((v) =>
    Array.isArray(v) ? v : [v.x, v.y, v.z],
  );
  const r = Math.max(
    Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2,
    0.01,
  );
  const centre = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
  if (b.kind === 'sweep')
    return {
      kind: 'sweep',
      centre,
      y: min[1],
      turn: b.turn,
      halfWide: b.size * SWEEP_WIDE * r,
      front: b.size * r,
      back: b.distance * r,
      height: b.height * r,
    };
  return {
    kind: 'ground',
    centre,
    y: min[1],
    radius: b.size * r * (1 - b.fade / 2),
  };
}
const BACKDROP = {
  kind: 'none',
  color: '#d6d3cd',
  material: 'matte',
  size: 6,
  distance: 1.6,
  height: 3,
  curve: 0.4,
  turn: 0,
  fade: 0.5,
  tile: 1,
};
const BACKDROP_RANGE = {
  size: [1.5, 40],
  distance: [0.3, 10],
  height: [0.5, 12],
  curve: [0, 1],
  turn: [-180, 180],
  fade: [0, 1],
  tile: [0.1, 10],
};
/* The floor as a polished one, mirroring what stands on it: `strength` how
   much shows, `blur` how sharp it is (0 a mirror; its blur grows with the
   height of what's reflected, so it's crisp where a foot meets the floor),
   `fade` how soon it's gone going up. On the backdrop's floor, or on nothing
   where there's none (a shot on plain colour). lookFloor.js draws it. */
const REFLECTION = { on: false, strength: 0.7, blur: 0.22, fade: 0.38 };
const REFLECTION_RANGE = { strength: [0, 1], blur: [0, 1], fade: [0, 1] };
/* Fog low on the ground, thick at the floor and gone by `height` (in the
   model's radii), thinning too away from the scene's middle: `thickness`
   how much it hides. Not three's distance fog: it's as thick at any distance
   for what's above it (lookFloor.js). */
const FOG = { on: false, color: '#8d94a3', height: 0.45, thickness: 0.16 };
const FOG_RANGE = { height: [0.05, 4], thickness: [0, 1] };
const FOG_LIGHT = '#eceef2';
/** Whether look `l` has a light floor or background behind its fog. */
function overLight(l) {
  const hexOf =
    l.backdrop.kind !== 'none'
      ? l.backdrop.color
      : l.background.kind === 'color' || l.background.kind === 'gradient'
        ? l.background.color
        : null;
  if (!hexOf) return false;
  return (
    (parseInt(hexOf.slice(1, 3), 16) * 0.299 +
      parseInt(hexOf.slice(3, 5), 16) * 0.587 +
      parseInt(hexOf.slice(5, 7), 16) * 0.114) /
      255 >
    0.6
  );
}
/* The Daylight sky (Preetham's): where its sun is (as a light's around and
   height, in degrees) and how hazy the air is, 0 clear to 1 milky. */
const DAY = { around: 40, height: 35, haze: 0.3 };

/* A photographed sky (sky 'photo'): an HDRI, a real place's light all
   around, which lights the model and shows in its metal, glass and skin
   (lookRender.js makes it the environment through PMREM). Either one of
   Poly Haven's (polyhaven.com, CC0), by its id and the size it's drawn at
   (`res`; a phone draws the 1k one), or a file of one's own, a library
   file (`src`, facet:asset/<id>, 2048 wide at most) with a 1024-wide copy
   for phones (`small`). Only its reference is kept in the file, never the
   picture. */
export const PHOTO_SIZES = ['1k', '2k', '4k'];
export const PHOTO_DEFAULT = {
  ph: 'studio_small_09',
  name: 'Studio Small 09',
  res: '2k',
};
// Where Poly Haven keeps each HDRI, at each size (open to any site).
export const POLY_HAVEN_HDRI =
  'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/';
const PH_ID = /^[a-z0-9_]{1,80}$/;
/** A photo sky's file as kept: a library file, a web address, or (its
    code) one beside the page; null for anything else. */
function photoSrc(src) {
  const s = String(src || '').trim();
  if (!s || s.length > 2000 || /[\s"'<>]/.test(s)) return null;
  const asset = /^facet:asset\/([0-9a-f-]{36})$/i.exec(s);
  if (asset) return `facet:asset/${asset[1].toLowerCase()}`;
  if (/^(https?:\/\/|blob:)/i.test(s)) return s;
  return /^[a-z][\w+.-]*:/i.test(s) ? null : s;
}
/** Photo sky `p` as kept (null when it isn't one). */
export function normalPhoto(p) {
  if (!p || typeof p !== 'object') return null;
  const name = text(p.name, 80);
  if (typeof p.ph === 'string' && PH_ID.test(p.ph))
    return {
      ph: p.ph,
      name: name || p.ph.replace(/_/g, ' '),
      res: PHOTO_SIZES.includes(p.res) ? p.res : PHOTO_DEFAULT.res,
    };
  const src = photoSrc(p.src);
  if (!src) return null;
  const small = photoSrc(p.small);
  return { src, ...(small ? { small } : {}), name: name || 'My sky' };
}
/** Where photo sky `p`'s file is, to load: Poly Haven's at its size (1k
    on a phone), or one's own (its small copy on a phone, when it has one). */
export function photoFile(p, phone = false) {
  if (!p) return null;
  if (p.ph) {
    const res = phone ? '1k' : p.res || PHOTO_DEFAULT.res;
    return `${POLY_HAVEN_HDRI}${res}/${p.ph}_${res}.hdr`;
  }
  return (phone && p.small) || p.src || null;
}

const LOOK = {
  shade: 'none',
  lighting: 'studio',
  sky: 'studio',
  skyStrength: 1,
  skyRotation: 0,
  exposure: 1,
  tone: 'neutral',
  // A shader background (shaderKinds.js) moves: its own colours and settings.
  background: {
    kind: 'none',
    color: '#2a2b33',
    color2: '#101014',
    blur: 0.4,
    shader: normalBgShader(),
  },
  floor: { shadow: false, opacity: 0.45 },
  backdrop: BACKDROP,
  reflection: REFLECTION,
  fog: FOG,
  day: DAY,
  photo: null,
  lights: [],
  effects: {},
};

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) =>
  typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d;
const clamp = (v, lo, hi, d) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, v))
    : d;
/** An angle in degrees the same way round, within -180–180 (315 is -45):
    angles go round, so one past the end isn't held at it. */
export const wrapAngle = (v) =>
  v >= -180 && v <= 180 ? v : ((((v + 180) % 360) + 360) % 360) - 180;
// Fields that are angles around the model.
const ANGLE = new Set(['around', 'turn', 'skyRotation']);
/** `v` kept in range, or `d`: an angle wrapped round, the rest held. */
const ranged = (k, v, lo, hi, d) =>
  ANGLE.has(k) && typeof v === 'number' && Number.isFinite(v)
    ? wrapAngle(v)
    : clamp(v, lo, hi, d);
const pick = (v, list, d) =>
  typeof v === 'string' && Object.hasOwn(list, v) ? v : d;
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const text = (v, max, d) =>
  typeof v === 'string' && v.replace(/\s+/g, ' ').trim()
    ? v.replace(/\s+/g, ' ').trim().slice(0, max)
    : d;

/** A light as kept: every field there and in range. */
function normalLight(l, id) {
  const kind = pick(l?.kind, LIGHT_KINDS, 'sun');
  const out = {
    id,
    kind,
    name: text(l?.name, 40, LIGHT_KINDS[kind]),
    color: hex(l?.color, LIGHT.color),
    ground: hex(l?.ground, LIGHT.ground),
    shadow: bool(l?.shadow, false),
    on: bool(l?.on, true),
  };
  for (const [k, [lo, hi]] of Object.entries(RANGE))
    out[k] = ranged(k, l?.[k], lo, hi, LIGHT[k]);
  // A fill lights from everywhere: no shadow.
  if (kind === 'fill') out.shadow = false;
  return out;
}
/** An effect's params as kept: its own, in range, the rest as they start. */
function normalEffect(type, e) {
  const out = { on: bool(e?.on, true) };
  for (const x of EFFECTS[type].params) {
    const v = e?.[x.k];
    out[x.k] = x.options
      ? pick(v, x.options, x.v)
      : x.color
        ? hex(v, x.v)
        : x.bool
          ? bool(v, x.v)
          : clamp(v, x.min, x.max, x.v);
  }
  return out;
}
const lightsOf = (list) => list.map((l, i) => normalLight(l, `l${i + 1}`));
/** A backdrop as kept: every field there and in range. */
function normalBackdrop(b) {
  const r = b && typeof b === 'object' ? b : {};
  const out = {
    kind: pick(r.kind, BACKDROPS, BACKDROP.kind),
    color: hex(r.color, BACKDROP.color),
    material: pick(r.material, GROUNDS, BACKDROP.material),
  };
  for (const [k, [lo, hi]] of Object.entries(BACKDROP_RANGE))
    out[k] = ranged(k, r[k], lo, hi, BACKDROP[k]);
  return out;
}
/** A floor reflection as kept: off unless it's on. */
function normalReflection(x) {
  const r = x && typeof x === 'object' ? x : {};
  const out = { on: bool(r.on, REFLECTION.on) };
  for (const [k, [lo, hi]] of Object.entries(REFLECTION_RANGE))
    out[k] = clamp(r[k], lo, hi, REFLECTION[k]);
  return out;
}
/** A fog as kept: off unless it's on. */
function normalFog(x) {
  const r = x && typeof x === 'object' ? x : {};
  const out = { on: bool(r.on, FOG.on), color: hex(r.color, FOG.color) };
  for (const [k, [lo, hi]] of Object.entries(FOG_RANGE))
    out[k] = clamp(r[k], lo, hi, FOG[k]);
  return out;
}
const normalDay = (d) => ({
  around: ranged('around', d?.around, -180, 180, DAY.around),
  height: clamp(d?.height, -5, 90, DAY.height),
  haze: clamp(d?.haze, 0, 1, DAY.haze),
});

/** The look `raw` (from a file, maybe old or partial) as the editor draws
    it: every field there and in range. A file without one looks as the
    editor did before (Studio). */
export function normalLook(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const bg =
    r.background && typeof r.background === 'object' ? r.background : {};
  const floor = r.floor && typeof r.floor === 'object' ? r.floor : {};
  const lights = (
    Array.isArray(r.lights) ? r.lights : raw ? [] : LIGHTINGS.studio.lights
  ).slice(0, MAX_LIGHTS);
  const seen = new Set();
  const effects = {};
  for (const type of EFFECT_ORDER)
    if (r.effects && typeof r.effects[type] === 'object' && r.effects[type])
      effects[type] = normalEffect(type, r.effects[type]);
  return {
    shade: pick(r.shade, SHADES, LOOK.shade),
    // A preset's name, a style's (its own lights, as picked), or custom.
    lighting:
      typeof r.lighting === 'string' &&
      (Object.hasOwn(LIGHTINGS, r.lighting) ||
        (r.lighting !== 'none' && Object.hasOwn(SHADES, r.lighting)) ||
        r.lighting === 'custom')
        ? r.lighting
        : raw
          ? 'custom'
          : 'studio',
    sky: pick(r.sky, SKIES, LOOK.sky),
    skyStrength: clamp(r.skyStrength, 0, 5, LOOK.skyStrength),
    skyRotation: ranged(
      'skyRotation',
      r.skyRotation,
      -180,
      180,
      LOOK.skyRotation,
    ),
    exposure: clamp(r.exposure, 0.1, 4, LOOK.exposure),
    tone: pick(r.tone, TONES, LOOK.tone),
    background: {
      kind: pick(bg.kind, BACKGROUNDS, LOOK.background.kind),
      color: hex(bg.color, LOOK.background.color),
      color2: hex(bg.color2, LOOK.background.color2),
      blur: clamp(bg.blur, 0, 1, LOOK.background.blur),
      shader: normalBgShader(bg.shader),
    },
    floor: {
      shadow: bool(floor.shadow, LOOK.floor.shadow),
      opacity: clamp(floor.opacity, 0, 1, LOOK.floor.opacity),
    },
    backdrop: normalBackdrop(r.backdrop),
    reflection: normalReflection(r.reflection),
    fog: normalFog(r.fog),
    day: normalDay(r.day),
    // Kept while another sky shows, for going back to it.
    photo:
      normalPhoto(r.photo) || (r.sky === 'photo' ? { ...PHOTO_DEFAULT } : null),
    // Ids kept as given when they're good and unique, else numbered.
    lights: lights.map((l, i) => {
      let id =
        typeof l?.id === 'string' && /^l\d{1,3}$/.test(l.id) && !seen.has(l.id)
          ? l.id
          : null;
      if (!id) for (let n = i + 1; !id || seen.has(id); n++) id = `l${n}`;
      seen.add(id);
      return normalLight(l, id);
    }),
    effects,
  };
}

/** The look of a scene's root (its file's extras), as drawn. */
export const lookOf = (root) => normalLook(root?.userData?.fil?.look);

/** Look `look` with `patch` made: { lighting (a preset: its lights, sky,
    exposure and tone), sky, skyStrength, skyRotation, exposure, tone,
    photo (a photographed sky, normalPhoto's: shown as the sky),
    background {kind, color, color2, blur, shader (shaderKinds.js
    patchBgShader's)}, floor {shadow, opacity},
    backdrop {kind, color, material, size, distance, height, curve, turn,
    fade, tile}, reflection {on, strength, blur, fade}, fog {on, color,
    height, thickness}, day {around, height, haze} (the Daylight sky's sun), light
    {id or add (a kind), remove, …fields}, effect {type, remove, …params},
    style (an effects preset, or 'none'), shade (a style, SHADES: its
    lights, sky, tone and effects, which the rest given with it change
    after; 'none' puts back Studio and no effects while the style's own
    lights are still on) }. A new look; `look` as it was. */
export function applyLookPatch(look, patch) {
  const now = normalLook(look);
  if (!patch || typeof patch !== 'object') return now;
  if (patch.shade && SHADES[patch.shade]) {
    const sh = SHADES[patch.shade];
    if (patch.shade === 'none') {
      if (Object.hasOwn(SHADES, now.lighting)) {
        const pre = LIGHTINGS.studio;
        Object.assign(now, {
          lighting: 'studio',
          sky: pre.sky,
          skyStrength: pre.skyStrength,
          exposure: pre.exposure,
          tone: pre.tone,
          lights: lightsOf(pre.lights),
          effects: {},
        });
      }
    } else {
      Object.assign(now, {
        lighting: patch.shade,
        sky: sh.sky,
        skyStrength: sh.skyStrength,
        exposure: sh.exposure,
        tone: sh.tone,
        lights: lightsOf(sh.lights),
      });
      now.effects = Object.fromEntries(
        sh.effects.map(([t, e]) => [t, { ...e, on: true }]),
      );
      if (sh.floor) now.floor = { ...now.floor, ...sh.floor };
    }
    now.shade = patch.shade;
  }
  if (patch.lighting && LIGHTINGS[patch.lighting]) {
    const pre = LIGHTINGS[patch.lighting];
    // Leaving a stage: what it brought goes with it, unless it's been changed.
    const left = LIGHTINGS[now.lighting]?.stage;
    if (left && !pre.stage) {
      const asIt = (k) => {
        const made = normalLook({ [k]: left[k] })[k];
        return Object.keys(left[k]).every((f) => now[k][f] === made[f]);
      };
      if (asIt('background'))
        now.background = { ...now.background, kind: 'none' };
      if (asIt('backdrop')) now.backdrop = { ...now.backdrop, kind: 'none' };
      if (asIt('reflection')) now.reflection = { ...now.reflection, on: false };
      if (asIt('fog')) now.fog = { ...now.fog, on: false };
    }
    Object.assign(now, {
      lighting: patch.lighting,
      sky: pre.sky,
      skyStrength: pre.skyStrength,
      exposure: pre.exposure,
      tone: pre.tone,
      lights: lightsOf(pre.lights),
    });
    if (pre.day) now.day = { ...pre.day };
    if (pre.stage)
      for (const k of Object.keys(pre.stage))
        now[k] = { ...now[k], ...pre.stage[k] };
  }
  let custom = false;
  const ph = patch.photo && normalPhoto(patch.photo);
  if (ph) {
    now.photo = ph;
    now.sky = 'photo';
    custom = true;
  }
  for (const k of ['sky', 'skyStrength', 'skyRotation', 'exposure', 'tone'])
    if (patch[k] !== undefined) {
      now[k] = patch[k];
      custom = true;
    }
  if (patch.background && typeof patch.background === 'object')
    now.background = {
      ...now.background,
      ...patch.background,
      shader: patchBgShader(now.background.shader, patch.background.shader),
    };
  if (patch.floor && typeof patch.floor === 'object')
    now.floor = { ...now.floor, ...patch.floor };
  if (patch.backdrop && typeof patch.backdrop === 'object') {
    const color =
      !patch.backdrop.color && GROUNDS[patch.backdrop.material]?.color;
    now.backdrop = {
      ...now.backdrop,
      ...patch.backdrop,
      ...(color ? { color } : {}),
    };
  }
  if (patch.reflection && typeof patch.reflection === 'object')
    now.reflection = { ...now.reflection, ...patch.reflection };
  if (patch.fog && typeof patch.fog === 'object') {
    // Turned on over something light with no colour of its own: a light mist, not a grey one.
    const pale =
      patch.fog.on &&
      !now.fog.on &&
      !patch.fog.color &&
      now.fog.color === FOG.color &&
      overLight(now);
    now.fog = {
      ...now.fog,
      ...patch.fog,
      ...(pale ? { color: FOG_LIGHT } : {}),
    };
  }
  if (patch.day && typeof patch.day === 'object') {
    now.day = { ...now.day, ...patch.day };
    custom = true;
  }
  const l = patch.light;
  if (l && typeof l === 'object') {
    const { id, add, remove, at, ...fields } = l;
    custom = true;
    if (add && LIGHT_KINDS[add] && now.lights.length < MAX_LIGHTS) {
      let n = Number.isInteger(at) && at > 0 ? at : 1;
      while (now.lights.some((x) => x.id === `l${n}`)) n++;
      now.lights.push(
        normalLight(
          {
            ...LIGHT,
            kind: add,
            name: LIGHT_KINDS[add],
            ...(add === 'fill'
              ? { strength: 0.5 }
              : add === 'sun'
                ? {}
                : { strength: 2 }),
            ...fields,
          },
          `l${n}`,
        ),
      );
    } else if (remove) now.lights = now.lights.filter((x) => x.id !== id);
    else
      now.lights = now.lights.map((x) =>
        x.id === id ? normalLight({ ...x, ...fields }, x.id) : x,
      );
  }
  if (custom && !patch.lighting) now.lighting = 'custom';
  if (patch.style === 'none') now.effects = {};
  else if (patch.style && STYLES[patch.style]) {
    const st = STYLES[patch.style];
    now.effects = Object.fromEntries(
      st.effects.map(([t, e]) => [t, { ...e, on: true }]),
    );
    if (st.background) now.background = { ...now.background, ...st.background };
  }
  const e = patch.effect;
  if (e && typeof e === 'object' && EFFECTS[e.type]) {
    const { type, remove, ...params } = e;
    if (remove) delete now.effects[type];
    else
      now.effects[type] = {
        ...(now.effects[type] || effectDefaults(type)),
        ...params,
      };
  }
  return normalLook(now);
}

/** The agent's command `o` (lighting, light, effect, effects, style, backdrop, reflection, fog) as a patch,
    checked: null when there's nothing in it to make. */
export function agentLookPatch(o) {
  if (!o || typeof o !== 'object') return null;
  const out = {};
  if (o.op === 'lighting') {
    if (o.preset && LIGHTINGS[o.preset]) out.lighting = o.preset;
    if (SKIES[o.sky]) out.sky = o.sky;
    const ph = normalPhoto(o.photo);
    if (ph) out.photo = ph;
    const n = (k, lo, hi) =>
      typeof o[k] === 'number' &&
      Number.isFinite(o[k]) &&
      (out[k] = ranged(k, o[k], lo, hi));
    n('skyStrength', 0, 5);
    n('skyRotation', -180, 180);
    n('exposure', 0.1, 4);
    if (TONES[o.toneMapping]) out.tone = o.toneMapping;
    const b = o.background;
    if (b && typeof b === 'object') {
      const bg = {};
      if (BACKGROUNDS[b.kind]) bg.kind = b.kind;
      if (hex(b.color)) bg.color = hex(b.color);
      if (hex(b.color2)) bg.color2 = hex(b.color2);
      if (typeof b.blur === 'number' && Number.isFinite(b.blur))
        bg.blur = clamp(b.blur, 0, 1);
      // A shader's preset or settings; given alone, it's the background.
      const shader = agentBgShader(b.shader);
      if (shader) {
        bg.shader = shader;
        bg.kind ||= 'shader';
      }
      if (Object.keys(bg).length) out.background = bg;
    }
    const d = o.day;
    if (d && typeof d === 'object') {
      const day = {};
      for (const [k, lo, hi] of [
        ['around', -180, 180],
        ['height', -5, 90],
        ['haze', 0, 1],
      ])
        if (typeof d[k] === 'number' && Number.isFinite(d[k]))
          day[k] = ranged(k, d[k], lo, hi);
      if (Object.keys(day).length) out.day = day;
    }
    const floor = {};
    if (typeof o.floorShadow === 'boolean') floor.shadow = o.floorShadow;
    if (typeof o.floorOpacity === 'number' && Number.isFinite(o.floorOpacity))
      floor.opacity = clamp(o.floorOpacity, 0, 1);
    if (Object.keys(floor).length) out.floor = floor;
  } else if (o.op === 'light') {
    const l = {};
    if (o.add && LIGHT_KINDS[o.add]) l.add = o.add;
    else if (typeof o.id === 'string' && /^l\d{1,3}$/.test(o.id)) l.id = o.id;
    else return null;
    if (l.id && o.remove === true) l.remove = true;
    if (LIGHT_KINDS[o.kind] && l.id) l.kind = o.kind;
    if (text(o.name, 40)) l.name = text(o.name, 40);
    for (const k of ['color', 'ground']) if (hex(o[k])) l[k] = hex(o[k]);
    for (const [k, [lo, hi]] of Object.entries(RANGE))
      if (typeof o[k] === 'number' && Number.isFinite(o[k]))
        l[k] = ranged(k, o[k], lo, hi);
    for (const k of ['shadow', 'on'])
      if (typeof o[k] === 'boolean') l[k] = o[k];
    if (Object.keys(l).length < 2 && !l.add) return null;
    out.light = l;
  } else if (o.op === 'effect') {
    if (!EFFECTS[o.type]) return null;
    const e = { type: o.type };
    if (o.remove === true) e.remove = true;
    else {
      if (typeof o.on === 'boolean') e.on = o.on;
      for (const x of EFFECTS[o.type].params) {
        const v = o[x.k];
        if (
          x.options
            ? Object.hasOwn(x.options, v)
            : x.color
              ? hex(v)
              : typeof v === 'number' && Number.isFinite(v)
        )
          e[x.k] = x.color ? hex(v) : x.options ? v : clamp(v, x.min, x.max);
      }
    }
    out.effect = e;
  } else if (o.op === 'effects') {
    if (o.preset === 'none' || STYLES[o.preset]) out.style = o.preset;
  } else if (o.op === 'style') {
    if (Object.hasOwn(SHADES, o.to)) out.shade = o.to;
  } else if (o.op === 'backdrop') {
    const b = {};
    if (BACKDROPS[o.kind]) b.kind = o.kind;
    if (hex(o.color)) b.color = hex(o.color);
    if (GROUNDS[o.material]) b.material = o.material;
    for (const [k, [lo, hi]] of Object.entries(BACKDROP_RANGE))
      if (typeof o[k] === 'number' && Number.isFinite(o[k]))
        b[k] = ranged(k, o[k], lo, hi);
    if (Object.keys(b).length) out.backdrop = b;
  } else if (o.op === 'reflection' || o.op === 'fog') {
    // Its settings given turn it on, unless it says otherwise.
    const x = { on: o.on !== false };
    if (o.op === 'fog' && hex(o.color)) x.color = hex(o.color);
    for (const [k, [lo, hi]] of Object.entries(
      o.op === 'fog' ? FOG_RANGE : REFLECTION_RANGE,
    ))
      if (typeof o[k] === 'number' && Number.isFinite(o[k]))
        x[k] = clamp(o[k], lo, hi);
    out[o.op] = x;
  }
  return Object.keys(out).length ? out : null;
}

/** What the agent reads of the look: the same, without what's as it starts. */
export function lookBrief(look) {
  const l = normalLook(look);
  return {
    style: l.shade,
    lighting: l.lighting,
    sky: l.sky,
    skyStrength: l.skyStrength,
    skyRotation: l.skyRotation,
    exposure: l.exposure,
    toneMapping: l.tone,
    background:
      l.background.kind === 'none'
        ? { kind: 'none' }
        : l.background.kind === 'shader'
          ? { kind: 'shader', shader: l.background.shader }
          : (({ shader, ...b }) => b)(l.background),
    ...(l.sky === 'day' ? { day: l.day } : {}),
    ...(l.sky === 'photo' && l.photo
      ? {
          photo: l.photo.ph
            ? { id: l.photo.ph, name: l.photo.name, from: 'Poly Haven' }
            : { name: l.photo.name, from: 'their own file' },
        }
      : {}),
    backdrop:
      l.backdrop.kind === 'none'
        ? { kind: 'none' }
        : l.backdrop.kind === 'sweep'
          ? (({ fade, ...b }) => b)(l.backdrop)
          : (({ distance, height, curve, ...b }) => b)(l.backdrop),
    floorShadow: l.floor.shadow,
    ...(l.reflection.on
      ? { reflection: (({ on, ...x }) => x)(l.reflection) }
      : {}),
    ...(l.fog.on ? { fog: (({ on, ...x }) => x)(l.fog) } : {}),
    lights: l.lights.map(({ ground, distance, angle, softness, ...x }) => ({
      ...x,
      ...(x.kind === 'fill' ? { ground } : {}),
      ...(x.kind === 'spot' || x.kind === 'point' ? { distance } : {}),
      ...(x.kind === 'spot' ? { angle, softness } : {}),
    })),
    effects: l.effects,
  };
}

/* Rough budgets for where a model goes, as a guide (Stats): triangles and
   the largest texture side. */
export const BUDGETS = {
  mobile: { label: 'Mobile game', triangles: 20000, texture: 1024 },
  web: { label: 'Web page', triangles: 100000, texture: 2048 },
  game: { label: 'PC or console', triangles: 150000, texture: 4096 },
  film: { label: 'Film and renders', triangles: 2000000, texture: 8192 },
};
