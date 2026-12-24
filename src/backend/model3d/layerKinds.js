/* Material layers (pure: the server checks the agent's with it; layerLib.js
   draws them). A part can wear a stack of them on its own material, as
   Spline's materials do: a colour, a gradient, noise, a rim of light (a
   Fresnel), a picture, a matcap, each with a blend and a strength, drawn
   live by the graphics card over what's beneath it.

   One of them is always the part's lighting, the real material's: what's
   below it in the list is painted on the surface and catches the light
   (metal, roughness, shadows, its normal map all still work); what's above
   it sits over the lit picture. So a part without a stack is exactly its
   material, and the GLB keeps that material: the stack lives in the file's
   extras, fil.matLayers: { <part id>: [top layer, …, bottom layer] }.

   A stack goes over a part's shader (fil.shaders), which draws first, so
   the two don't take each other off; a video or a web page on a part takes
   the stack's place, as it takes the shader's (each draws its own program
   over the material). */

const p = (k, label, min, max, v, step = 0.01) => ({
  k,
  label,
  min,
  max,
  v,
  step,
});

/** How a layer goes over what's beneath it. */
export const LAYER_BLENDS = {
  normal: 'Normal',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  add: 'Add',
};
export const BLEND_ORDER = Object.keys(LAYER_BLENDS);
/** Where on the part a layer shows: all of it, or towards each of these
    (`maskAt`: how much). */
export const LAYER_MASKS = {
  none: 'None',
  rim: 'Edges',
  facing: 'Facing the eye',
  top: 'Top',
  bottom: 'Bottom',
  patches: 'Patches',
  light: 'Light areas',
  dark: 'Dark areas',
};
export const MASK_ORDER = Object.keys(LAYER_MASKS);

/* Each kind of layer: its name, colours ([what each colours, as it starts]),
   one choice among a few (`choice`), its own settings, how it starts (blend,
   strength) and where a new one goes: on the surface, under the lighting
   ('paint'), or over the lit picture ('top'). */
export const LAYER_KINDS = {
  color: {
    label: 'Colour',
    goes: 'paint',
    blend: 'normal',
    strength: 1,
    colors: [['Colour', '#ff5fa2']],
    params: [],
  },
  gradient: {
    label: 'Gradient',
    goes: 'paint',
    blend: 'normal',
    strength: 1,
    colors: [
      ['First', '#ff4fb0'],
      ['Second', '#ff7f6e'],
      ['Third', '#ffc27a'],
    ],
    choice: {
      k: 'shape',
      label: 'Runs',
      v: 'linear',
      options: { linear: 'Across', radial: 'Outward', facing: 'Facing' },
    },
    params: [
      p('angle', 'Angle', 0, 360, 0, 1),
      p('spread', 'Spread', 0.1, 3, 1),
      p('shift', 'Shift', -1, 1, 0),
      p('wobble', 'Wobble', 0, 1, 0.25),
    ],
  },
  noise: {
    label: 'Noise',
    goes: 'paint',
    blend: 'overlay',
    strength: 0.55,
    colors: [
      ['Dark', '#2a2a33'],
      ['Light', '#f2f2f2'],
    ],
    choice: {
      k: 'style',
      label: 'Style',
      v: 'clouds',
      options: { clouds: 'Clouds', marble: 'Marble', cells: 'Cells' },
    },
    params: [
      p('size', 'Size', 0.1, 6, 0.6),
      p('contrast', 'Contrast', 0, 1, 0.5),
      p('drift', 'Drift', 0, 2, 0),
    ],
  },
  // A rim of light: F = bias + (1 − bias)(1 − n·v)^power.
  // (Normal, so a new one shows on a white part too: nothing screens over white.)
  fresnel: {
    label: 'Fresnel',
    goes: 'top',
    blend: 'normal',
    strength: 0.9,
    colors: [['Colour', '#7fb2ff']],
    params: [p('power', 'Power', 0.2, 8, 2.6), p('bias', 'Bias', 0, 1, 0.04)],
  },
  image: {
    label: 'Image',
    goes: 'paint',
    blend: 'normal',
    strength: 1,
    file: true,
    colors: [],
    choice: {
      k: 'wrap',
      label: 'Wrap',
      v: 'around',
      options: { around: 'Around', surface: 'Its UVs' },
    },
    params: [p('size', 'Size', 0.1, 8, 1), p('turn', 'Turn', 0, 360, 0, 1)],
  },
  // A lit ball's picture, read by which way each point faces the eye.
  matcap: {
    label: 'Matcap',
    goes: 'top',
    blend: 'normal',
    strength: 1,
    file: true,
    colors: [['Tint', '#ffffff']],
    choice: {
      k: 'look',
      label: 'Look',
      v: 'pearl',
      options: { pearl: 'Pearl', chrome: 'Chrome', clay: 'Clay', oil: 'Oil' },
    },
    params: [],
  },
  // The part's own light: its real material, as the scene lights it.
  lighting: {
    label: 'Lighting',
    fixed: true,
    blend: 'normal',
    strength: 1,
    colors: [],
    params: [],
  },
};
/** What Add offers, in order (Lighting is always there). */
export const LAYER_ORDER = [
  'color',
  'gradient',
  'noise',
  'fresnel',
  'image',
  'matcap',
];
// The most a stack keeps, its lighting aside.
export const LAYERS_MOST = 8;
// The most pictures a stack shows (each a texture unit, of a phone's few).
export const LAYER_FILES_MOST = 2;
// The most parts a model keeps stacks on.
export const STACKED_PARTS_MOST = 200;

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) =>
  typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d;
const clamp = (v, lo, hi, d) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, v))
    : d;
const kindOf = (t) =>
  typeof t === 'string' && Object.hasOwn(LAYER_KINDS, t) ? t : null;
const pick = (lib, v, d) =>
  typeof v === 'string' && Object.hasOwn(lib, v) ? v : d;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A picture's src as kept: a library file (facet:asset/<id>), a web
    address, or (its code) one beside the page; '' for anything else. */
function fileSrc(v) {
  const s = String(v ?? '').trim();
  const m = /^facet:asset\/(.+)$/.exec(s);
  if (m) return UUID.test(m[1]) ? `facet:asset/${m[1].toLowerCase()}` : '';
  if (!s || s.length > 2000 || /[\s"'<>]/.test(s)) return '';
  if (/^(https?:\/\/|blob:)/i.test(s)) return s;
  return /^[a-z][\w+.-]*:/i.test(s) ? '' : s;
}

/** A layer as kept, every field in range (null when it's no kind there is):
    { id, type, blend, strength, hidden, mask, maskAt, colors, its choice and
    settings, src and name (a picture's) }. */
export function normalLayer(raw) {
  const type = kindOf(raw?.type);
  if (!type) return null;
  const kind = LAYER_KINDS[type];
  const given = Array.isArray(raw.colors) ? raw.colors : [];
  const out = {
    id:
      type === 'lighting'
        ? 'light'
        : typeof raw.id === 'string' && /^[\w-]{1,12}$/.test(raw.id)
          ? raw.id
          : '',
    type,
    blend: pick(LAYER_BLENDS, raw.blend, kind.blend),
    strength: clamp(raw.strength, 0, 1, kind.strength),
    hidden: !!raw.hidden,
  };
  if (!kind.fixed) {
    out.mask = pick(LAYER_MASKS, raw.mask, 'none');
    out.maskAt = clamp(raw.maskAt, 0, 1, 0.5);
    out.colors = kind.colors.map(([, v], i) => hex(given[i], v));
    if (kind.choice)
      out[kind.choice.k] = pick(
        kind.choice.options,
        raw[kind.choice.k],
        kind.choice.v,
      );
    for (const x of kind.params) out[x.k] = clamp(raw[x.k], x.min, x.max, x.v);
    if (kind.file) {
      out.src = fileSrc(raw.src);
      out.name = out.src
        ? String(raw.name || 'Picture')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 120) || 'Picture'
        : '';
    }
  }
  return out;
}

/** Layer `now` with `patch` made: its fields; `colors` by place (a colour
    where one changes, null where it doesn't). Its kind stays. */
export function patchLayer(now, patch) {
  if (!patch || typeof patch !== 'object') return now;
  const given = Array.isArray(patch.colors) ? patch.colors : [];
  const { type, id, ...rest } = patch;
  return normalLayer({
    ...now,
    ...rest,
    colors: (now.colors || []).map((c, i) => hex(given[i], c)),
  });
}

const paintsFirst = (l) => LAYER_KINDS[l.type].goes === 'paint';
const freshId = (list) => {
  for (let n = 1; ; n++)
    if (!list.some((l) => l.id === `l${n}`)) return `l${n}`;
};

/** A stack as kept, its layers top first: each right, with an id of its
    own, at most LAYERS_MOST (and LAYER_FILES_MOST pictures), and its
    lighting once, under what goes on top and over what's painted when it
    isn't said; none ([]) when nothing's left but the lighting. */
export function normalStack(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  let files = 0;
  let count = 0;
  for (const r of raw) {
    const l = normalLayer(r);
    if (!l) continue;
    if (l.type === 'lighting') {
      if (!out.some((x) => x.type === 'lighting')) out.push(l);
      continue;
    }
    if (count >= LAYERS_MOST) continue;
    if (l.src && files >= LAYER_FILES_MOST) continue;
    if (l.src) files += 1;
    count += 1;
    if (!l.id || out.some((x) => x.id === l.id))
      l.id = freshId([
        ...out,
        ...raw.filter((x) => x?.id).map((x) => ({ id: x.id })),
      ]);
    out.push(l);
  }
  if (!count) return [];
  if (!out.some((x) => x.type === 'lighting')) {
    const at = out.findIndex(paintsFirst);
    out.splice(at < 0 ? out.length : at, 0, normalLayer({ type: 'lighting' }));
  }
  return out;
}

/** Stack `stack` with a new layer (`raw`: its type and anything else):
    where it's asked (`at`, from the top), else where its kind goes (over
    what's painted, just under the lighting; or on top). */
export function addLayer(stack, raw, at = null) {
  const made = normalLayer({ ...raw, id: freshId(stack) });
  if (!made || made.type === 'lighting') return null;
  const list = stack.length ? [...stack] : [normalLayer({ type: 'lighting' })];
  const light = list.findIndex((l) => l.type === 'lighting');
  const place =
    typeof at === 'number' && Number.isFinite(at)
      ? Math.round(at)
      : LAYER_KINDS[made.type].goes === 'paint'
        ? light + 1
        : 0;
  list.splice(Math.max(0, Math.min(list.length, place)), 0, made);
  return list;
}

/** Stack `stack` with the layer `id` at place `to` (from the top). */
export function moveLayer(stack, id, to) {
  const from = stack.findIndex((l) => l.id === id);
  if (from < 0) return stack;
  const list = [...stack];
  const [it] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(list.length, Math.round(to))), 0, it);
  return list;
}

/** Stack `stack` without the layer `id`: none ([]) once only its lighting
    is left. Its lighting doesn't go. */
export function removeLayer(stack, id) {
  const list = stack.filter((l) => l.id !== id || l.type === 'lighting');
  return list.some((l) => l.type !== 'lighting') ? list : [];
}

/** The layer `ref` names in `stack`: by id, else the first of a kind. */
export const findLayer = (stack, ref) =>
  stack.find((l) => l.id === ref) || stack.find((l) => l.type === ref) || null;

/** Every part's stack the file keeps (fil.matLayers: { part id: layers }),
    those with something in them. */
export function normalStacks(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, s] of Object.entries(raw).slice(0, STACKED_PARTS_MOST)) {
    const n = typeof id === 'string' && id.length <= 40 ? normalStack(s) : [];
    if (n.length) out[id] = n;
  }
  return out;
}

/* Starting points people would use, each a whole stack, top first. They
   lay no finish on the material underneath: taking one off leaves the part
   as it was. `keeps`: its own colour and pictures still show. */
const LIGHT = { type: 'lighting' };
const rim = (color, power, strength, blend = 'screen', bias = 0) => ({
  type: 'fresnel',
  colors: [color],
  power,
  bias,
  blend,
  strength,
});
export const LAYER_PRESETS = {
  plastic: {
    label: 'Soft plastic',
    keeps: true,
    is: 'a soft matte coral toy with a pale rim',
    layers: [
      rim('#ffe9e0', 3, 0.45),
      { ...LIGHT, strength: 0.7 },
      { type: 'color', colors: ['#ff7f7a'], blend: 'multiply', strength: 1 },
    ],
  },
  candy: {
    label: 'Cotton candy',
    is: 'violet through pink to orange, cloudy, softly lit, with a pale blue rim',
    layers: [
      rim('#d5e4ff', 2.8, 0.85),
      { ...LIGHT, strength: 0.62 },
      {
        type: 'noise',
        style: 'clouds',
        colors: ['#34246a', '#f7d9ee'],
        size: 0.5,
        contrast: 0.45,
        blend: 'overlay',
        strength: 0.65,
      },
      {
        type: 'gradient',
        shape: 'linear',
        colors: ['#6a3dff', '#ff35ad', '#ffa06a'],
        angle: 8,
        spread: 0.92,
        wobble: 0.34,
        strength: 1,
      },
    ],
  },
  iridescent: {
    label: 'Iridescent',
    keeps: true,
    is: 'pale colours sliding over it as it turns, like a soap film',
    layers: [
      {
        type: 'gradient',
        shape: 'facing',
        colors: ['#3fdcff', '#b866ff', '#ff78b4'],
        spread: 0.3,
        wobble: 0.5,
        blend: 'overlay',
        strength: 0.78,
      },
      rim('#ffffff', 5, 0.3),
      LIGHT,
      { type: 'color', colors: ['#a9adc0'], blend: 'multiply', strength: 1 },
    ],
  },
  holo: {
    label: 'Holographic rim',
    keeps: true,
    is: 'a dark body, its textures faint, with a bright cyan rim fading to violet',
    layers: [
      rim('#45e6ff', 4.2, 1, 'add'),
      rim('#6a2bff', 1.6, 0.85),
      LIGHT,
      { type: 'color', colors: ['#0e1126'], blend: 'multiply', strength: 0.95 },
    ],
  },
  pearl: {
    label: 'Pearl',
    keeps: true,
    is: 'a soft pearl, pink and blue in its sheen',
    layers: [
      {
        type: 'gradient',
        shape: 'facing',
        colors: ['#fff6f2', '#ffc4e4', '#a9d4ff'],
        spread: 0.7,
        wobble: 0.3,
        blend: 'multiply',
        strength: 0.8,
      },
      rim('#ffffff', 2.5, 0.45),
      { ...LIGHT, strength: 0.8 },
      { type: 'color', colors: ['#d4cdc4'], blend: 'multiply', strength: 1 },
    ],
  },
  chrome: {
    label: 'Chrome',
    is: 'polished chrome, whatever its material',
    layers: [{ type: 'matcap', look: 'chrome', colors: ['#ffffff'] }, LIGHT],
  },
};
export const LAYER_PRESET_ORDER = Object.keys(LAYER_PRESETS);

/** The stack preset `key` makes, or null when it's none there is. */
export function presetStack(key) {
  return typeof key === 'string' && Object.hasOwn(LAYER_PRESETS, key)
    ? normalStack(LAYER_PRESETS[key].layers.map((l) => ({ ...l })))
    : null;
}
/** Stack `stack` on a part with textures: what's painted flat over all of it
    (a colour, a gradient, at Normal) multiplies instead, so its textures stay
    under the colour. */
export const keepingTextures = (stack) => {
  const light = stack.findIndex((l) => l.type === 'lighting');
  return stack.map((l, i) =>
    i > light &&
    l.blend === 'normal' &&
    (l.type === 'color' || l.type === 'gradient') &&
    !l.hidden
      ? { ...l, blend: 'multiply' }
      : l,
  );
};
/** Which preset stack `stack` still is (its layers as they came), or null. */
export function presetOf(stack) {
  const same = (a, b) =>
    JSON.stringify(a.map(({ id, ...x }) => x)) ===
    JSON.stringify(b.map(({ id, ...x }) => x));
  return stack?.length
    ? LAYER_PRESET_ORDER.find(
        (k) =>
          same(stack, presetStack(k)) ||
          same(stack, keepingTextures(presetStack(k))),
      ) || null
    : null;
}

const pct = (v) => `${Math.round(v * 100)}%`;
/** A layer in a few words: its kind, blend and strength; hidden; its mask. */
export function layerWords(l) {
  const kind = LAYER_KINDS[l.type];
  const own =
    kind.choice && l[kind.choice.k] !== kind.choice.v
      ? ` ${kind.choice.options[l[kind.choice.k]].toLowerCase()}`
      : '';
  const file = l.src
    ? ` of ${l.name}`
    : l.type === 'image'
      ? ' (no picture yet)'
      : '';
  return `${kind.label}${own}${file} (${l.id}: ${LAYER_BLENDS[l.blend].toLowerCase()}, ${pct(l.strength)}${l.mask && l.mask !== 'none' ? `, masked to ${LAYER_MASKS[l.mask].toLowerCase()}` : ''}${l.hidden ? ', hidden' : ''})`;
}
/** A stack in words, top first, for a fact or a summary. */
export const stackWords = (stack) => stack.map(layerWords).join(', over ');

/** The colour a part's stack mostly shows, as one colour, for where it can't
    be drawn (a GLB opened elsewhere): what's painted under the lighting,
    blended as it's drawn over colour `base`, each [r, g, b] linear 0–1. Its
    gradients' middles, noise's mid-tones; what's over the lighting (a rim,
    a matcap) and hidden layers leave it as it is. `toLinear(hex)` reads a
    colour as [r, g, b] linear. */
export function stackBaseColor(stack, base, toLinear) {
  const light = stack.findIndex((l) => l.type === 'lighting');
  let c = [...base];
  for (let i = stack.length - 1; i > light; i--) {
    const l = stack[i];
    if (
      l.hidden ||
      !l.strength ||
      !l.colors?.length ||
      l.src ||
      (l.mask && l.mask !== 'none')
    )
      continue;
    const list = l.colors.map(toLinear);
    const s =
      l.type === 'noise'
        ? list[0].map((v, j) => (v + list[1][j]) / 2)
        : l.type === 'gradient'
          ? list[1]
          : list[0];
    c = c.map((b, j) => {
      const v = s[j];
      const g = Math.sqrt(b);
      const t = Math.sqrt(v);
      const over = g < 0.5 ? 2 * g * t : 1 - 2 * (1 - g) * (1 - t);
      const r =
        l.blend === 'multiply'
          ? b * v
          : l.blend === 'screen'
            ? b + v - b * v
            : l.blend === 'add'
              ? b + v
              : l.blend === 'overlay'
                ? over * over
                : v;
      return Math.min(1, b + (r - b) * l.strength);
    });
  }
  return c;
}

/** What the agent is told each kind takes (server/model3dChat.js). */
export function layerRules() {
  return Object.entries(LAYER_KINDS)
    .filter(([, x]) => !x.fixed)
    .map(([k, x]) => {
      const own = [
        ...(x.choice
          ? [`${x.choice.k} ${Object.keys(x.choice.options).join('|')}`]
          : []),
        ...x.params.map((q) => `${q.k} ${q.min}–${q.max}`),
        ...(x.colors.length
          ? [`colors [${x.colors.map(([l]) => l.toLowerCase()).join(', ')}]`]
          : []),
        ...(x.file ? ['file (a name in libraryImages)'] : []),
      ];
      return `${k} (${x.label}; starts ${x.blend} at ${pct(x.strength)}, ${x.goes === 'paint' ? 'under the lighting' : 'over it'}: ${own.join(', ')})`;
    })
    .join('; ');
}

/** The agent's layer ({ type, blend, strength, hidden, mask, maskAt,
    colors or color, its choice and settings, file }) as a patch, checked:
    null when there's nothing in it to make. */
export function agentLayer(o) {
  const r =
    typeof o === 'string' ? { type: o } : o && typeof o === 'object' ? o : null;
  if (!r) return null;
  const out = {};
  const type = kindOf(r.type);
  if (type && type !== 'lighting') out.type = type;
  if (Object.hasOwn(LAYER_BLENDS, r.blend ?? '')) out.blend = r.blend;
  if (typeof r.strength === 'number' && Number.isFinite(r.strength))
    out.strength = clamp(r.strength, 0, 1);
  if (typeof r.hidden === 'boolean') out.hidden = r.hidden;
  if (Object.hasOwn(LAYER_MASKS, r.mask ?? '')) out.mask = r.mask;
  if (typeof r.maskAt === 'number' && Number.isFinite(r.maskAt))
    out.maskAt = clamp(r.maskAt, 0, 1);
  const colors = typeof r.color === 'string' ? [r.color] : r.colors;
  if (Array.isArray(colors) && colors.some((c) => hex(c)))
    out.colors = colors.slice(0, 3).map((c) => hex(c, null));
  for (const x of Object.values(LAYER_KINDS)) {
    if (
      x.choice &&
      typeof r[x.choice.k] === 'string' &&
      Object.hasOwn(x.choice.options, r[x.choice.k])
    )
      out[x.choice.k] = r[x.choice.k];
    for (const q of x.params)
      if (typeof r[q.k] === 'number' && Number.isFinite(r[q.k]))
        out[q.k] = clamp(r[q.k], q.min, q.max);
  }
  if (typeof r.file === 'string' && r.file.trim())
    out.file = r.file.trim().slice(0, 200);
  return Object.keys(out).length ? out : null;
}
