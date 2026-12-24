/* The 3D editor's shapes and their settings (pure: the server imports it
   to check the agent's shapes; shapes.js makes their geometry). A shape
   keeps its settings in its file (`userData.shapeParams`, glTF extras), so
   it stays a box with rounded corners, a star of five points or a word in
   a font after a save, to change again.

   Settings by kind: `len` a length in the scene's units (typed), `ratio`
   a share (0–1 unless it says), `int` a count, `deg` an angle, `text` and
   `font` for words, `svg` a drawing's markup. A ratio is a share of what
   the shape allows (round 1 = as round as it gets), so it means the same
   at any size. A length is above 0 unless it says (`min`: text's depth
   0 is flat letters). */

const len = (label, def, min) => ({
  type: 'len',
  label,
  def,
  ...(min !== undefined ? { min } : {}),
});
const ratio = (label, def, min = 0, max = 1, step = 0.01) => ({
  type: 'ratio',
  label,
  def,
  min,
  max,
  step,
});
const int = (label, def, min, max) => ({
  type: 'int',
  label,
  def,
  min,
  max,
  step: 1,
});
const deg = (label, def, min = 10, max = 360) => ({
  type: 'deg',
  label,
  def,
  min,
  max,
  step: 1,
});

// The settings of a turned shape: a cylinder, a cone, a pyramid, a tube.
const turned = (o = {}) => ({
  diameter: len(o.across || 'Diameter', 1),
  height: len('Height', 1),
  top: ratio('Top', o.top ?? 1, 0, 2),
  sides: int('Sides', o.sides ?? 64, 3, 64),
  round: ratio('Round', 0),
  hollow: ratio('Hollow', o.hollow ?? 0, 0, 0.95),
  sweep: deg('Sweep', 360),
});

export const SHAPE_KINDS = {
  box: {
    label: 'Box',
    icon: 'square',
    params: {
      width: len('Width', 1),
      height: len('Height', 1),
      depth: len('Depth', 1),
      round: ratio('Round', 0),
    },
  },
  sphere: {
    label: 'Sphere',
    icon: 'circle',
    params: {
      diameter: len('Diameter', 1),
      cut: ratio('Fill', 1, 0.05, 1),
      sweep: deg('Sweep', 360),
    },
  },
  cylinder: { label: 'Cylinder', icon: 'shapes', params: turned() },
  cone: { label: 'Cone', icon: 'triangle', params: turned({ top: 0 }) },
  pyramid: {
    label: 'Pyramid',
    icon: 'triangle',
    params: turned({ across: 'Size', top: 0, sides: 4 }),
  },
  tube: { label: 'Tube', icon: 'circle', params: turned({ hollow: 0.7 }) },
  polygon: {
    label: 'Polygon',
    icon: 'hexagon',
    params: turned({ across: 'Size', sides: 6 }),
  },
  capsule: {
    label: 'Capsule',
    icon: 'shapes',
    params: { diameter: len('Diameter', 0.5), height: len('Height', 1) },
  },
  torus: {
    label: 'Ring',
    icon: 'ellipse',
    params: {
      diameter: len('Diameter', 1),
      thickness: ratio('Thickness', 0.25, 0.05, 0.95),
      sweep: deg('Sweep', 360),
    },
  },
  star: {
    label: 'Star',
    icon: 'star',
    params: {
      diameter: len('Size', 1),
      height: len('Depth', 0.2),
      points: int('Points', 5, 3, 24),
      inner: ratio('Inner', 0.45, 0.1, 0.95),
      round: ratio('Round', 0),
      top: ratio('Top', 1, 0, 2),
    },
  },
  knot: {
    label: 'Knot',
    icon: 'shapes',
    params: {
      diameter: len('Size', 1),
      thickness: ratio('Thickness', 0.3, 0.05, 0.9),
      turns: int('Turns', 2, 1, 8),
      loops: int('Loops', 3, 1, 8),
    },
  },
  plane: {
    label: 'Plane',
    icon: 'square',
    params: {
      width: len('Width', 1),
      depth: len('Depth', 1),
      round: ratio('Round', 0),
    },
  },
  text: {
    label: 'Text',
    icon: 'type',
    params: {
      text: { type: 'text', label: 'Text', def: 'Hello' },
      font: { type: 'font', label: 'Font', def: 'Inter' },
      weight: int('Weight', 700, 100, 900),
      size: len('Letters', 0.3),
      // 0: flat letters.
      depth: len('Depth', 0.08, 0),
      round: ratio('Round', 0.2),
      // A share of a letter's size added between letters, and lines this many letters apart.
      spacing: ratio('Spacing', 0, -0.5, 2),
      leading: ratio('Line height', 1.25, 0.5, 4),
      align: { type: 'align', label: 'Align', def: 'center' },
    },
  },
  svg: {
    label: 'Drawing',
    icon: 'pen-tool',
    params: {
      svg: { type: 'svg', label: 'Drawing', def: '' },
      width: len('Width', 1),
      depth: len('Depth', 0.08),
      round: ratio('Round', 0),
    },
  },
};

// Parts combined into one (csg.js): joined, the others cut out of the
// first, or only where they overlap.
export const COMBINE_MODES = {
  union: 'Join',
  subtract: 'Cut out',
  intersect: 'Keep the overlap',
};
// Every setting any shape has, for the agent's set_shape (the editor keeps
// those the part's kind has).
export const SHAPE_PARAMS = [
  ...new Set(Object.values(SHAPE_KINDS).flatMap((s) => Object.keys(s.params))),
];
export const TEXT_MOST = 400;
export const SVG_MOST = 200_000;
const ALIGNS = ['left', 'center', 'right'];
const LEN_MOST = 1000;

const num = (v) =>
  typeof v === 'number'
    ? v
    : typeof v === 'string' && v.trim() !== ''
      ? Number(v)
      : NaN;
const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Shape `kind`'s settings: `given` checked and clamped over what it had
    (`was`, else its defaults); settings it doesn't have are left out. Words
    and drawings that aren't text are kept as they were. */
export function normalShapeParams(kind, given = {}, was = null) {
  const spec = SHAPE_KINDS[kind];
  if (!spec) return null;
  const out = {};
  for (const [k, p] of Object.entries(spec.params)) {
    const base = was && was[k] !== undefined ? was[k] : p.def;
    const v = given && Object.hasOwn(given, k) ? given[k] : base;
    if (p.type === 'text')
      out[k] =
        typeof v === 'string'
          ? v.replace(/\r\n?/g, '\n').slice(0, TEXT_MOST)
          : String(base);
    else if (p.type === 'svg')
      out[k] = typeof v === 'string' && v.length <= SVG_MOST ? v : base;
    else if (p.type === 'font')
      out[k] = typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : base;
    else if (p.type === 'align') out[k] = ALIGNS.includes(v) ? v : base;
    else {
      let n = num(v);
      if (!Number.isFinite(n)) n = num(base);
      if (p.type === 'len')
        n =
          Math.abs(n) <= (p.min ?? 0.001)
            ? (p.min ?? 0.001)
            : clampTo(Math.abs(n), 0.001, LEN_MOST);
      else n = clampTo(n, p.min, p.max);
      if (p.type === 'int') n = Math.round(n);
      // Weights are hundreds (Google Fonts' static faces).
      if (k === 'weight') n = Math.round(n / 100) * 100;
      out[k] = Math.round(n * 10000) / 10000;
    }
  }
  return out;
}

/** The settings `given` that shape `kind` has, checked: only those given. */
export function givenShapeParams(kind, given) {
  if (!given || typeof given !== 'object' || !SHAPE_KINDS[kind]) return {};
  const all = normalShapeParams(kind, given);
  return Object.fromEntries(
    Object.keys(all)
      .filter((k) => Object.hasOwn(given, k))
      .map((k) => [k, all[k]]),
  );
}

/** A shape's defaults at scene scale `u` (lengths × u). */
export function shapeDefaults(kind, u = 1) {
  const spec = SHAPE_KINDS[kind];
  if (!spec) return null;
  return Object.fromEntries(
    Object.entries(spec.params).map(([k, p]) => [
      k,
      p.type === 'len' ? Math.round(p.def * u * 10000) / 10000 : p.def,
    ]),
  );
}

/** An older shape's settings from the box it fills (`size` [x, y, z]):
    a shape saved before shapes kept their settings, or the agent's `size`. */
export function paramsFromSize(kind, [x = 1, y = 1, z = 1] = []) {
  switch (kind) {
    case 'box':
      return { width: x, height: y, depth: z };
    case 'plane':
      return { width: x, depth: z };
    case 'sphere':
    case 'knot':
      return { diameter: Math.max(x, y, z) };
    case 'torus':
      // A ring standing up: x across, z its thickness.
      return {
        diameter: x,
        thickness: clampTo(z / Math.max(1e-6, x - z), 0.05, 0.95),
      };
    case 'star':
      return { diameter: Math.max(x, z), height: y };
    case 'text':
      return {};
    case 'svg':
      return { width: x };
    default:
      return { diameter: Math.max(x, z), height: y };
  }
}

/** A shape's settings in words, for the agent's brief: lengths in its
    units, the rest as they are; a drawing as its length only. */
export function shapeBrief(kind, params) {
  if (!SHAPE_KINDS[kind] || !params) return null;
  const out = {};
  for (const [k, v] of Object.entries(params))
    out[k] = k === 'svg' ? `${String(v).length} characters of SVG` : v;
  return out;
}

/** What the agent is told shapes are (server/model3dChat.js's rules). */
export function shapeRules() {
  return Object.entries(SHAPE_KINDS)
    .map(([k, s]) => {
      const ps = Object.entries(s.params).map(([pk, p]) =>
        p.type === 'len'
          ? `${pk} (length${p.min === 0 ? ', 0 flat' : ''})`
          : p.type === 'text'
            ? `${pk} (words, \\n for a new line)`
            : p.type === 'font'
              ? `${pk} (a font name)`
              : p.type === 'align'
                ? `${pk} (${ALIGNS.join('|')})`
                : p.type === 'svg'
                  ? `${pk} (SVG markup)`
                  : `${pk} ${p.min}–${p.max}${p.type === 'deg' ? '°' : ''}`,
      );
      return `${k} (${s.label}): ${ps.join(', ')}`;
    })
    .join('\n');
}
