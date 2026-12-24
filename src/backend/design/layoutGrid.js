/* A page's layout grid and guides in the Design tab (DesignEditor.jsx), as
   Figma's are: columns per breakpoint (how many, the gutter between them,
   the margin each side, and the widest the content gets, centred), and
   guides dragged out of the rulers, each across the page at one x or y.
   Both are the page's own, in its head like its breakpoint widths
   (cssValues.js): <meta name="fil:grid" content="base 12 24 64 1200,
   tablet 8 20 32, phone 4 16 20"> and <meta name="fil:guides"
   content="base x120 x1320 y640, phone x20">, so they're kept with its
   versions; they draw nothing on the page itself. Layers snap to them. Pure. */

export const GRID_META = 'fil:grid';
export const GUIDES_META = 'fil:guides';

/** A breakpoint's grid when the page says none. */
export const GRID_DEFAULTS = {
  large: { columns: 12, gutter: 24, margin: 80, max: 1440 },
  base: { columns: 12, gutter: 24, margin: 64, max: 1200 },
  tablet: { columns: 8, gutter: 20, margin: 32, max: 0 },
  phone: { columns: 4, gutter: 16, margin: 20, max: 0 },
  small: { columns: 4, gutter: 12, margin: 16, max: 0 },
};
const BPS = Object.keys(GRID_DEFAULTS);
const int = (v, lo, hi) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null;
};

/** A grid's numbers kept sensible: 1–24 columns, a gutter and margin of
    0–400 px, a widest of 0 (none) or 240–4000 px. */
export function cleanGrid(g = {}, bp = 'base') {
  const d = GRID_DEFAULTS[bp] || GRID_DEFAULTS.base;
  const max = int(g.max ?? d.max, 0, 4000);
  return {
    columns: int(g.columns ?? d.columns, 1, 24) ?? d.columns,
    gutter: int(g.gutter ?? d.gutter, 0, 400) ?? d.gutter,
    margin: int(g.margin ?? d.margin, 0, 400) ?? d.margin,
    max: max && max < 240 ? 240 : (max ?? d.max),
  };
}

/** The grids a page says (`content`, its fil:grid meta): { [bp]: grid },
    each breakpoint it names. */
export function gridsOf(content) {
  const out = {};
  for (const part of String(content || '').split(',')) {
    const [bp, ...nums] = part.trim().split(/\s+/);
    if (!BPS.includes(bp) || nums.length < 3) continue;
    const [columns, gutter, margin, max = 0] = nums.map(Number);
    out[bp] = cleanGrid({ columns, gutter, margin, max }, bp);
  }
  return out;
}

/** Grids as a fil:grid meta's content, in breakpoint order. */
export const gridsMeta = (grids) =>
  BPS.filter((bp) => grids[bp])
    .map((bp) => {
      const g = cleanGrid(grids[bp], bp);
      return `${bp} ${g.columns} ${g.gutter} ${g.margin}${g.max ? ` ${g.max}` : ''}`;
    })
    .join(', ');

/** Breakpoint `bp`'s grid on a page whose grids are `grids`. */
export const gridAt = (grids, bp) => grids[bp] || cleanGrid({}, bp);

/** The columns of grid `g` across a frame `width` wide: [{ x, w }], the
    content centred within its widest. */
export function columnsOf(g, width) {
  const { columns, gutter, margin, max } = cleanGrid(g);
  let inner = Math.max(0, width - 2 * margin);
  if (max && inner > max) inner = max;
  const left = (width - inner) / 2;
  const w = Math.max(0, (inner - gutter * (columns - 1)) / columns);
  return Array.from({ length: columns }, (_, k) => ({
    x: left + k * (w + gutter),
    w,
  }));
}

/** The guides a page says (`content`, its fil:guides meta): { [bp]:
    [{ axis: 'x' | 'y', at }] }. */
export function guidesOf(content) {
  const out = {};
  for (const part of String(content || '').split(',')) {
    const [bp, ...rest] = part.trim().split(/\s+/);
    if (!BPS.includes(bp)) continue;
    const list = rest
      .map((t) => /^([xy])(-?\d+(?:\.\d+)?)$/.exec(t))
      .filter(Boolean)
      .map((m) => ({ axis: m[1], at: Math.round(+m[2] * 10) / 10 }));
    if (list.length) out[bp] = list.slice(0, 100);
  }
  return out;
}

/** Guides as a fil:guides meta's content (none left: ''). */
export const guidesMeta = (guides) =>
  BPS.filter((bp) => guides[bp]?.length)
    .map(
      (bp) =>
        `${bp} ${guides[bp].map((g) => g.axis + Math.round(g.at * 10) / 10).join(' ')}`,
    )
    .join(', ');

/** The x and y lines a layer snaps to, for frame `width` × `height`:
    `grid` (its columns' edges, when shown) and `guides`, as the editor's
    snap targets ({ v, r }, r the line's extent). */
export function snapLines({ grid = null, guides = [], width, height }) {
  const xs = [],
    ys = [];
  if (grid)
    for (const c of columnsOf(grid, width)) {
      xs.push(
        { v: c.x, r: [c.x, 0, 0, height] },
        { v: c.x + c.w, r: [c.x + c.w, 0, 0, height] },
      );
    }
  for (const g of guides)
    (g.axis === 'x' ? xs : ys).push(
      g.axis === 'x'
        ? { v: g.at, r: [g.at, 0, 0, height] }
        : { v: g.at, r: [0, g.at, width, 0] },
    );
  return { xs, ys };
}

/** A ruler's ticks across `from`…`to` (page px) at zoom `z`: the step
    between labels (1, 2, 5 × 10ⁿ, at least `gap` screen px apart) and
    each labelled tick. */
export function rulerTicks(from, to, z, gap = 64) {
  const steps = [
    1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000,
  ];
  const step = steps.find((s) => s * z >= gap) || 10000;
  const out = [];
  for (
    let v = Math.ceil(from / step) * step;
    v <= to && out.length < 400;
    v += step
  )
    out.push(v);
  return { step, ticks: out };
}
