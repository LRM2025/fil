/* Effects on a layer, as Figma and Photoshop give them: a list, applied
   top to bottom, each shown or hidden. A video edit's clips keep theirs in
   `c.fx` (video/frame.js draws them, in the preview and the export alike),
   the Layers editor's layers in `it.fx`, and the Edit tab's Effects tool
   makes a new picture with them (ImageTools.jsx).

   Pixel effects (light, colour, detail, the vignette) change a picture's
   or a video's own pixels: fxRender.js draws them on the graphics card,
   one pass each, in order. The layer's own (blur, drop shadow, glow,
   outline) are a CSS filter over the whole layer, so words and shapes take
   them too. Lengths are in the layer's own pixels (a video's frame pixels,
   a picture's), and they scale and turn with it, as in CSS.

   An effect is `{ t, ...settings, off }`: `t` its id, amounts `v`, size
   `s`, softness `f`, offsets `x` and `y`, angle `a`, blur `b`, colour `c`
   and opacity `o` (0–100); `off: true` hides it. */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r1 = (n) => Math.round(n * 10) / 10;

// A setting: its key, label, range, default, unit and (for agents) name.
const amount = (
  min = -100,
  max = 100,
  def = 0,
  unit = '',
  label = 'Amount',
) => ({ k: 'v', label, min, max, def, unit });
const colour = (def, label = 'Colour') => ({
  k: 'c',
  label,
  def,
  colour: true,
});
const opacity = (def) => ({
  k: 'o',
  label: 'Opacity',
  min: 0,
  max: 100,
  def,
  unit: '%',
});

/** Effect groups, in the + menu's order. */
export const FX_GROUPS = [
  ['light', 'Light'],
  ['colour', 'Colour'],
  ['detail', 'Detail'],
  ['lens', 'Lens'],
  ['layer', 'Shadow and glow'],
  ['filter', 'Filters'],
  ['shader', 'Shaders'],
];

/** Looks to start from in one click: an id, a name, and the effects and amounts
    each is. */
export const EFFECT_LOOKS = [
  [
    'warm',
    'Warm',
    [
      ['warmth', 28],
      ['vibrance', 12],
    ],
  ],
  [
    'cool',
    'Cool',
    [
      ['warmth', -28],
      ['tint', -6],
    ],
  ],
  [
    'punchy',
    'Punchy',
    [
      ['contrast', 18],
      ['vibrance', 25],
      ['sharpen', 25],
    ],
  ],
  [
    'soft',
    'Soft',
    [
      ['contrast', -12],
      ['highlights', -15],
      ['shadows', 18],
    ],
  ],
  [
    'faded',
    'Faded',
    [
      ['contrast', -18],
      ['shadows', 25],
      ['saturation', -18],
    ],
  ],
  [
    'film',
    'Film',
    [
      ['contrast', 10],
      ['warmth', 8],
      ['grain', 22],
      ['vignette', 22],
    ],
  ],
  [
    'mono',
    'Black and white',
    [
      ['mono', 100],
      ['contrast', 14],
    ],
  ],
  [
    'noir',
    'Noir',
    [
      ['mono', 100],
      ['contrast', 34],
      ['shadows', -18],
      ['vignette', 40],
    ],
  ],
];
/** The effects look `id` is, sized for a layer `size` pixels long. */
export const lookEffects = (id, size) =>
  EFFECT_LOOKS.find((l) => l[0] === id)[2].map(([t, v]) => ({
    ...newEffect(t, { size }),
    v,
  }));
/** The look `list` is, untouched, or null. */
export function lookOf(list) {
  const on = list.filter((e) => !e.off);
  const found = EFFECT_LOOKS.find(
    ([, , fx]) =>
      fx.length === on.length &&
      fx.every(([t, v], i) => on[i].t === t && on[i].v === v),
  );
  return found ? found[0] : null;
}

/** Every effect: its id, name, group, icon, settings, and whether it
    changes a picture's pixels (`pix`, pictures and videos only) or can be
    written as CSS (`css`, the fallback without a graphics card, and old
    Layers adjustments on words). A filter or a shader is a video's alone
    (`video`): one pass on the graphics card, which a server hasn't got
    (imageEffects.js), so agents can't put one on a picture. Lengths are
    1920-pixel-frame sizes, made to the layer's size when it's added
    (newEffect). */
export const EFFECTS = [
  {
    id: 'exposure',
    label: 'Exposure',
    group: 'light',
    icon: 'sun',
    pix: true,
    params: [amount()],
  },
  {
    id: 'brightness',
    label: 'Brightness',
    group: 'light',
    icon: 'sun',
    pix: true,
    params: [amount()],
    css: (e) => `brightness(${r1(100 + e.v)}%)`,
  },
  {
    id: 'contrast',
    label: 'Contrast',
    group: 'light',
    icon: 'contrast',
    pix: true,
    params: [amount()],
    css: (e) => `contrast(${r1(100 + e.v)}%)`,
  },
  {
    id: 'highlights',
    label: 'Highlights',
    group: 'light',
    icon: 'sun-moon',
    pix: true,
    params: [amount()],
  },
  {
    id: 'shadows',
    label: 'Shadows',
    group: 'light',
    icon: 'moon',
    pix: true,
    params: [amount()],
  },
  {
    id: 'saturation',
    label: 'Saturation',
    group: 'colour',
    icon: 'droplet',
    pix: true,
    params: [amount()],
    css: (e) => `saturate(${r1(100 + e.v)}%)`,
  },
  {
    id: 'vibrance',
    label: 'Vibrance',
    group: 'colour',
    icon: 'wand',
    pix: true,
    params: [amount()],
  },
  {
    id: 'warmth',
    label: 'Warmth',
    group: 'colour',
    icon: 'thermo',
    pix: true,
    params: [amount()],
  },
  {
    id: 'tint',
    label: 'Tint',
    group: 'colour',
    icon: 'pipette',
    pix: true,
    params: [amount()],
  },
  {
    id: 'hue',
    label: 'Hue',
    group: 'colour',
    icon: 'palette',
    pix: true,
    params: [amount(-180, 180, 0, '°', 'Turn')],
    css: (e) => `hue-rotate(${r1(e.v)}deg)`,
  },
  {
    id: 'mono',
    label: 'Black and white',
    group: 'colour',
    icon: 'mono',
    pix: true,
    params: [amount(0, 100, 100, '%')],
    css: (e) => `grayscale(${r1(e.v)}%)`,
  },
  {
    id: 'sepia',
    label: 'Sepia',
    group: 'colour',
    icon: 'film',
    pix: true,
    params: [amount(0, 100, 100, '%')],
    css: (e) => `sepia(${r1(e.v)}%)`,
  },
  {
    id: 'invert',
    label: 'Invert',
    group: 'colour',
    icon: 'invert',
    pix: true,
    params: [amount(0, 100, 100, '%')],
    css: (e) => `invert(${r1(e.v)}%)`,
  },
  {
    id: 'overlay',
    label: 'Colour overlay',
    group: 'colour',
    icon: 'fill-semi',
    pix: true,
    params: [colour('#ff7847'), amount(0, 100, 35, '%')],
  },
  {
    id: 'sharpen',
    label: 'Sharpen',
    group: 'detail',
    icon: 'sharpen',
    pix: true,
    params: [amount(0, 100, 40)],
  },
  {
    id: 'blur',
    label: 'Blur',
    group: 'detail',
    icon: 'blur',
    params: [
      {
        k: 'b',
        label: 'Blur',
        min: 0,
        max: 200,
        def: 8,
        unit: 'px',
        len: true,
      },
    ],
    css: (e, k) => `blur(${px(e.b * k)})`,
  },
  {
    id: 'grain',
    label: 'Grain',
    group: 'detail',
    icon: 'grain',
    pix: true,
    params: [
      amount(0, 100, 30),
      { k: 's', label: 'Size', min: 1, max: 20, def: 2, unit: 'px', len: true },
    ],
  },
  {
    id: 'pixelate',
    label: 'Pixelate',
    group: 'detail',
    icon: 'grid4',
    pix: true,
    params: [
      {
        k: 's',
        label: 'Size',
        min: 2,
        max: 200,
        def: 24,
        unit: 'px',
        len: true,
      },
    ],
  },
  {
    id: 'vignette',
    label: 'Vignette',
    group: 'lens',
    icon: 'vignette',
    pix: true,
    params: [
      amount(-100, 100, 40),
      { k: 's', label: 'Size', min: 0, max: 100, def: 50 },
      { k: 'f', label: 'Softness', min: 0, max: 100, def: 50 },
    ],
  },
  {
    id: 'drop_shadow',
    label: 'Drop shadow',
    group: 'layer',
    icon: 'shadow',
    params: [
      {
        k: 'x',
        label: 'X',
        min: -1000,
        max: 1000,
        def: 0,
        unit: 'px',
        len: true,
      },
      {
        k: 'y',
        label: 'Y',
        min: -1000,
        max: 1000,
        def: 16,
        unit: 'px',
        len: true,
      },
      {
        k: 'b',
        label: 'Blur',
        min: 0,
        max: 500,
        def: 40,
        unit: 'px',
        len: true,
      },
      colour('#000000'),
      opacity(45),
    ],
    css: (e, k, turn) => {
      const [x, y] = turn(e.x, e.y);
      return `drop-shadow(${px(x * k)} ${px(y * k)} ${px(e.b * k)} ${rgba(e.c, e.o / 100)})`;
    },
  },
  {
    id: 'glow',
    label: 'Glow',
    group: 'layer',
    icon: 'sparkle',
    params: [
      colour('#ffffff'),
      {
        k: 'b',
        label: 'Size',
        min: 0,
        max: 400,
        def: 32,
        unit: 'px',
        len: true,
      },
      opacity(80),
    ],
    css: (e, k) => `drop-shadow(0 0 ${px(e.b * k)} ${rgba(e.c, e.o / 100)})`,
  },
  // Light from one side along a see-through layer's edges, inside them, what's
  // within left as it is. From `a` degrees: 0 above, 90 the right. A video has
  // no such edges (`edges`), so it doesn't take it.
  {
    id: 'rim_light',
    label: 'Rim light',
    group: 'layer',
    icon: 'sun',
    pix: true,
    edges: true,
    params: [
      colour('#ffffff'),
      { k: 'a', label: 'Angle', min: -180, max: 180, def: 45, unit: '°' },
      {
        k: 's',
        label: 'Width',
        min: 1,
        max: 400,
        def: 24,
        unit: 'px',
        len: true,
      },
      { k: 'f', label: 'Softness', min: 0, max: 100, def: 80, unit: '%' },
      opacity(90),
    ],
  },
  {
    id: 'outline',
    label: 'Outline',
    group: 'layer',
    icon: 'stroke-w',
    params: [
      colour('#ffffff'),
      {
        k: 's',
        label: 'Width',
        min: 1,
        max: 100,
        def: 8,
        unit: 'px',
        len: true,
      },
    ],
    // Grown out on each side by one sharp shadow after another (each
    // shadows what's made so far), so it follows the layer's shape.
    css: (e, k, turn) => {
      const c = rgba(e.c, 1);
      return [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]
        .map(([a, b]) => {
          const [x, y] = turn(a * e.s, b * e.s);
          return `drop-shadow(${px(x * k)} ${px(y * k)} 0 ${c})`;
        })
        .join(' ');
    },
  },
  // Filters: a whole look at once, as strong as you like.
  ...[
    ['film', 'Film', 'film'],
    ['golden', 'Golden hour', 'sun'],
    ['cool', 'Cool', 'thermo'],
    ['faded', 'Faded', 'droplet'],
    ['vivid', 'Vivid', 'wand'],
    ['teal_orange', 'Cinema', 'palette'],
    ['noir', 'Noir', 'mono'],
    ['silver', 'Silver', 'contrast'],
    ['retro', 'Retro', 'film'],
    ['dream', 'Dream', 'sparkle'],
  ].map(([id, label, icon]) => ({
    id,
    label,
    group: 'filter',
    icon,
    pix: true,
    video: true,
    params: [amount(0, 100, 100, '%')],
  })),
  // Shaders: the picture drawn another way.
  ...[
    [
      'halftone',
      'Halftone',
      'grid4',
      { label: 'Dots', min: 3, max: 60, def: 9 },
    ],
    ['dither', 'Dither', 'grid4', { label: 'Pixels', min: 1, max: 24, def: 3 }],
    [
      'posterize',
      'Posterize',
      'palette',
      { label: 'Steps', min: 2, max: 16, def: 5 },
    ],
    [
      'rgb_split',
      'RGB split',
      'invert',
      { label: 'Apart', min: 1, max: 80, def: 10 },
    ],
    ['crt', 'CRT', 'monitor', { label: 'Lines', min: 2, max: 16, def: 4 }],
    ['glitch', 'Glitch', 'sparkle', null],
    ['thermal', 'Thermal', 'thermo', null],
    ['sketch', 'Sketch', 'stroke-w', { label: 'Line', min: 1, max: 8, def: 2 }],
    ['neon', 'Neon', 'sparkle', { label: 'Line', min: 1, max: 8, def: 2 }],
  ].map(([id, label, icon, size]) => ({
    id,
    label,
    group: 'shader',
    icon,
    pix: true,
    video: true,
    params: [
      amount(0, 100, 100, '%'),
      ...(size
        ? [
            {
              k: 's',
              unit: id === 'posterize' ? '' : 'px',
              len: id !== 'posterize',
              ...size,
            },
          ]
        : []),
    ],
  })),
];
export const EFFECT_BY_ID = Object.fromEntries(EFFECTS.map((e) => [e.id, e]));
/** The effects a layer of `kind` takes: pictures and videos all of them;
    words, shapes and a video edit's groups (on all their layers drawn as
    one) the layer's own (blur, shadow, glow, outline); a whole picture
    made anew ('picture', the Edit tab's Effects) its pixels' and blur,
    nothing reaching past its edges; a whole video made anew ('look') the
    same, but for what needs see-through edges. */
export const effectsFor = (kind) =>
  kind === 'text' || kind === 'shape' || kind === 'group'
    ? EFFECTS.filter((e) => !e.pix)
    : kind === 'picture'
      ? EFFECTS.filter((e) => !e.video && (e.pix || e.id === 'blur'))
      : kind === 'look'
        ? EFFECTS.filter((e) => (e.pix || e.id === 'blur') && !e.edges)
        : kind === 'video'
          ? EFFECTS.filter((e) => !e.edges)
          : EFFECTS.filter((e) => !e.video);
/** The most effects a layer keeps. */
export const FX_MAX = 16;

const px = (n) => `${+n.toFixed(2)}px`;
/** Colour `c` (#rgb, #rrggbb, #rrggbbaa) at opacity `a`, as rgba(); black
    when it can't be read. */
export function rgba(c, a = 1) {
  const [r, g, b, o] = rgbOf(c);
  return `rgba(${r}, ${g}, ${b}, ${+(o * a).toFixed(3)})`;
}
/** Colour `c` as [r, g, b (0–255), alpha (0–1)]. */
export function rgbOf(c) {
  const s = String(c || '').trim();
  let m;
  if ((m = /^#?([0-9a-f]{3})$/i.exec(s)))
    return [...[...m[1]].map((x) => parseInt(x + x, 16)), 1];
  if ((m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s))) {
    const n = parseInt(m[1], 16);
    return [
      n >> 16,
      (n >> 8) & 255,
      n & 255,
      m[2] ? parseInt(m[2], 16) / 255 : 1,
    ];
  }
  if (
    (m =
      /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(
        s,
      ))
  )
    return [
      +m[1],
      +m[2],
      +m[3],
      m[4] ? (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]) : 1,
    ].map((v, i) => (i < 3 ? clamp(Math.round(v), 0, 255) : clamp(v, 0, 1)));
  return [0, 0, 0, 1];
}
const COLOUR =
  /^(#[0-9a-f]{3}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgba?\([\d.,\s/%]+\))$/i;

/** A new effect `id`, its settings at their defaults, lengths made for a
    layer `size` pixels on its long side (a 1920 frame's to start with). */
export function newEffect(id, { size = 1920 } = {}) {
  const def = EFFECT_BY_ID[id];
  if (!def) return null;
  const k = size > 0 ? size / 1920 : 1;
  const e = { t: id };
  for (const p of def.params)
    e[p.k] = p.colour
      ? p.def
      : p.len
        ? clamp(Math.round(p.def * k), p.min, p.max)
        : p.def;
  return e;
}

/** Effect `e` as it's kept: a known one, its settings in range (missing
    ones at their defaults), or null. */
export function normEffect(e) {
  const def = e && typeof e === 'object' && EFFECT_BY_ID[e.t];
  if (!def) return null;
  const out = { t: def.id };
  for (const p of def.params) {
    const v = e[p.k];
    if (p.colour)
      out[p.k] =
        typeof v === 'string' && COLOUR.test(v.trim())
          ? v.trim().slice(0, 40)
          : p.def;
    else
      out[p.k] =
        Number.isFinite(+v) && v !== null && v !== ''
          ? r1(clamp(+v, p.min, p.max))
          : p.def;
  }
  if (e.off) out.off = true;
  return out;
}
/** List `list` as it's kept: known effects only, at most FX_MAX, or
    undefined for none. */
export function normEffects(list) {
  if (!Array.isArray(list)) return undefined;
  const out = list.map(normEffect).filter(Boolean).slice(0, FX_MAX);
  return out.length ? out : undefined;
}

/** Layer `it`'s effects: its list, or what the Layers editor kept before
    Effects (`fx` { bright, contrast, sat (%), hue (°), blur (px) } and a
    `shadow` { x, y, blur, color, opacity 0–1 }), in the order it drew
    them. */
export function effectsOf(it) {
  if (!it) return [];
  if (Array.isArray(it.fx)) return normEffects(it.fx) || [];
  const out = [];
  const f = it.fx && typeof it.fx === 'object' ? it.fx : {};
  const n = (v, d) => (Number.isFinite(+v) ? +v : d);
  if (n(f.bright, 100) !== 100)
    out.push({ t: 'brightness', v: n(f.bright, 100) - 100 });
  if (n(f.contrast, 100) !== 100)
    out.push({ t: 'contrast', v: n(f.contrast, 100) - 100 });
  if (n(f.sat, 100) !== 100)
    out.push({ t: 'saturation', v: n(f.sat, 100) - 100 });
  if (n(f.hue, 0)) out.push({ t: 'hue', v: n(f.hue, 0) });
  if (n(f.blur, 0) > 0) out.push({ t: 'blur', b: n(f.blur, 0) });
  const sh = it.shadow;
  if (sh && typeof sh === 'object')
    out.push({
      t: 'drop_shadow',
      x: n(sh.x, 0),
      y: n(sh.y, 12),
      b: n(sh.blur, 24),
      c: sh.color || '#000000',
      o: n(sh.opacity, 1) * 100,
    });
  return normEffects(out) || [];
}

/** Whether `e` is shown and changes anything. */
const live = (e) => e && !e.off && EFFECT_BY_ID[e.t];
/** The shown pixel effects of `list` (fxRender.js draws them). */
export const pixelList = (list) =>
  Array.isArray(list)
    ? list.filter((e) => live(e) && EFFECT_BY_ID[e.t].pix)
    : [];
/** Whether `list` has pixel effects shown. */
export const hasPixels = (list) => pixelList(list).length > 0;

/** List `list` as a CSS filter: the layer's effects (blur, shadows, glow,
    outline) in order, lengths `k` drawn pixels to each of the layer's, its
    shadows turned with it by `rot` degrees and flipped with it (`flipX`,
    `flipY`) where the filter isn't (a canvas's). `pixels`: whether its pixel
    effects are drawn on the graphics card; when they can't be (words,
    shapes, no WebGL) those CSS can draw are written too, the rest left
    out. '' when there's nothing to write. */
export function cssOf(
  list,
  { k = 1, rot = 0, flipX = false, flipY = false, pixels = true } = {},
) {
  if (!Array.isArray(list) || !list.length) return '';
  const a = (rot * Math.PI) / 180,
    cos = Math.cos(a),
    sin = Math.sin(a);
  const turn = (x, y) => {
    const fx = flipX ? -x : x,
      fy = flipY ? -y : y;
    return [fx * cos - fy * sin, fx * sin + fy * cos];
  };
  const out = [];
  for (const e of list) {
    if (!live(e)) continue;
    const def = EFFECT_BY_ID[e.t];
    if (def.pix && pixels) continue;
    if (!def.css) continue;
    const n = normEffect(e);
    out.push(def.css(n, k, turn));
  }
  return out.join(' ');
}

/** How much list `list` blurs, in the layer's pixels. */
export function blurOf(list) {
  let b = 0;
  for (const e of Array.isArray(list) ? list : [])
    if (live(e) && e.t === 'blur') b = Math.hypot(b, normEffect(e).b);
  return b;
}

/** How far past its edges list `list` reaches (shadows, glow, outline,
    blur), in the layer's pixels. */
export function reachOf(list) {
  let r = 0;
  for (const e of Array.isArray(list) ? list : []) {
    if (!live(e)) continue;
    const n = normEffect(e);
    if (n.t === 'blur') r = Math.max(r, n.b * 2);
    if (n.t === 'drop_shadow') r = Math.max(r, Math.hypot(n.x, n.y) + n.b * 2);
    if (n.t === 'glow') r = Math.max(r, n.b * 2);
    if (n.t === 'outline') r += n.s;
  }
  return r;
}

/* Agents' words (video/ops.js, server/mcpTools.js): each effect by its id,
   its settings by name. */
const NAMES = {
  v: 'amount',
  s: 'size',
  f: 'softness',
  x: 'x',
  y: 'y',
  a: 'angle',
  b: 'blur',
  c: 'color',
  o: 'opacity',
};
const KEYS = Object.fromEntries(Object.entries(NAMES).map(([k, n]) => [n, k]));
// Other names an agent may use.
const ALIASES = {
  shadow: 'drop_shadow',
  dropshadow: 'drop_shadow',
  'drop-shadow': 'drop_shadow',
  temperature: 'warmth',
  grayscale: 'mono',
  greyscale: 'mono',
  black_and_white: 'mono',
  black_white: 'mono',
  bw: 'mono',
  noise: 'grain',
  colour_overlay: 'overlay',
  color_overlay: 'overlay',
  stroke: 'outline',
  mosaic: 'pixelate',
  saturate: 'saturation',
  bright: 'brightness',
  rim: 'rim_light',
  rimlight: 'rim_light',
};
/** Effects `defs` for agents: each one's id and settings with ranges. */
export const effectHelp = (defs = EFFECTS) =>
  defs
    .map(
      (d) =>
        `${d.id} (${d.params.map((p) => (p.colour ? `${NAMES[p.k]} a colour` : `${NAMES[p.k]} ${p.min} to ${p.max}${p.unit === '%' ? '%' : ''}`)).join(', ')})`,
    )
    .join('; ');
/** Each effect for agents. */
export const EFFECT_HELP = effectHelp();
/** An agent's effects `list` ([{ type, amount, … , hidden }]) as kept, a
    `size` layer's lengths where left out; throws on an effect it doesn't
    know, or (`stills`, for what a server draws) one that's a video's alone.
    null or [] is none. */
export function effectsFromAgent(list, { size, stills = false } = {}) {
  if (list == null) return undefined;
  if (!Array.isArray(list))
    throw new Error(
      'effects is a list: [{"type":"contrast","amount":20}, …], or null for none.',
    );
  const out = list.map((a) => {
    const raw = String(a?.type ?? a?.t ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    const id = EFFECT_BY_ID[raw] ? raw : ALIASES[raw];
    if (!id)
      throw new Error(
        `There’s no effect ${a?.type ?? '(none)'}. Effects: ${EFFECTS.map((e) => e.id).join(', ')}.`,
      );
    if (stills && EFFECT_BY_ID[id].video)
      throw new Error(
        `${EFFECT_BY_ID[id].label} is for videos: put it on a clip in a video edit.`,
      );
    const e = newEffect(id, { size });
    for (const [name, v] of Object.entries(a)) {
      const k = KEYS[name];
      if (k && k in e && v != null) e[k] = v;
    }
    if (a.hidden) e.off = true;
    return normEffect(e);
  });
  return normEffects(out);
}
/** Effects `list` in agents' words. */
export function describeEffects(list) {
  return (normEffects(list) || []).map((e) => {
    const d = { type: e.t };
    for (const [k, v] of Object.entries(e)) if (NAMES[k]) d[NAMES[k]] = v;
    if (e.off) d.hidden = true;
    return d;
  });
}
