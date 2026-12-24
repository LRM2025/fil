/* Cursors Fil draws: on a screen take (screenFx.js), in the style and at
   the size asked, and on the page while it's recorded (cursorRec.js), in
   place of the page's own. Each shape is drawn on a 32-unit square (the
   size of a Mac's cursor at 1×) with its hot spot, Fil's own drawings in
   the Mac's manner: macOS 27's arrow (a black arrowhead with a white edge),
   the hands white with a black edge, the I-beam and crosshair as lines.

   A take's cursor can be drawn in a style (CURSOR_STYLES, the clip's
   `cst`): as the Mac shows it, all white, the classic arrow with its tail,
   Windows' arrow, or as a pointer in a colour (`cc`), a touch, a dot or a
   ring. */

const f = (n) => Math.round(n * 100) / 100;
/** A closed polygon through `pts`, its corners rounded by `r`, as SVG path
    data. */
function rounded(pts, r) {
  let d = '';
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i],
      a = pts[(i + n - 1) % n],
      b = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]),
      lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    // A corner's own radius, else the polygon's.
    const rr = p[2] ?? r;
    const ra = Math.min(rr, la / 2) / la,
      rb = Math.min(rr, lb / 2) / lb;
    d += `${i ? 'L' : 'M'}${f(p[0] + (a[0] - p[0]) * ra)} ${f(p[1] + (a[1] - p[1]) * ra)}Q${f(p[0])} ${f(p[1])} ${f(p[0] + (b[0] - p[0]) * rb)} ${f(p[1] + (b[1] - p[1]) * rb)}`;
  }
  return d + 'Z';
}

// macOS 27's arrow (measured from NSCursor.arrow at ten times its size): a
// rounded arrowhead and a short tail slanting down to the right.
const MAC_ARROW = rounded(
  [
    [5, 5, 0.25],
    [5, 16.4, 0.5],
    [8.9, 16.9, 0.3],
    [9.95, 19.55, 0.85],
    [11.65, 19.0, 0.85],
    [9.95, 13.95, 0.3],
    [13.3, 13.5, 0.5],
  ],
  0.5,
);
// The arrow with a tail, as Macs drew it before.
const CLASSIC = rounded(
  [
    [5, 4],
    [5, 21.6],
    [9.4, 17.4],
    [12.4, 24.6],
    [15.6, 23.3],
    [12.6, 16.2],
    [18.6, 16.2],
  ],
  0.5,
);
// Windows' arrow: white, longer, its tail straight down.
const WINDOWS = rounded(
  [
    [5, 4],
    [5, 22.4],
    [9.5, 18.3],
    [12.6, 25.4],
    [15.3, 24.2],
    [12.3, 17.2],
    [18.3, 17.2],
  ],
  0.35,
);
const HAND =
  'M11.2 5.2c0-1.5 1-2.5 2.3-2.5s2.3 1 2.3 2.5v8.4c.4-.4 1-.6 1.7-.6 1.2 0 2.1.7 2.4 1.7.4-.4 1-.6 1.7-.6 1.3 0 2.3.9 2.5 2.1.4-.2.8-.3 1.3-.3 1.5 0 2.5 1.2 2.5 2.8v4.9c0 4.9-3.3 8.6-8.4 8.6h-1.6c-2.7 0-4.7-1-6.4-3.2l-5-6.3c-.9-1.1-.8-2.6.3-3.4 1-.8 2.5-.6 3.3.4l1.4 1.8V5.2z';
const PALM =
  'M8.6 11.4c0-1.3.9-2.2 2.1-2.2s2.1.9 2.1 2.2v-3c0-1.3.9-2.2 2.1-2.2s2.1.9 2.1 2.2v.9c.3-.6 1-1 1.8-1 1.2 0 2.1.9 2.1 2.2v1.6c.4-.4.9-.6 1.5-.6 1.2 0 2.1.9 2.1 2.2v6.6c0 4.6-3.2 8-7.8 8h-2c-2.6 0-4.5-1.1-6-3.2l-3.3-4.8c-.7-1-.5-2.4.5-3.1 1-.7 2.3-.5 3 .5l1 1.4z';
const FIST =
  'M9.2 14.2c0-1.2.9-2.1 2-2.1.6 0 1.1.2 1.5.6.3-.9 1.1-1.5 2-1.5s1.7.6 2 1.5c.4-.4.9-.6 1.5-.6 1 0 1.8.6 2 1.6.3-.2.7-.3 1.1-.3 1.2 0 2.1.9 2.1 2.1v5.3c0 4.4-3.1 7.6-7.5 7.6h-1.8c-2.4 0-4.2-1-5.6-3l-2.6-3.9c-.6-.9-.4-2.2.5-2.8.9-.6 2.1-.4 2.7.5l.1.2z';
// The creases between a hand's fingers (light grey on white).
const HAND_MARKS = 'M17.6 18.2v4.2 M20.3 18.6v3.8 M23 19.2v3.2';
const PALM_MARKS = 'M14.8 15.6v4.6 M17 15.2v5 M19.3 15.6v4.6';
const FIST_MARKS = 'M14.6 17.2v3.6 M16.9 17v3.8 M19.2 17.4v3.4';
const IBEAM =
  'M12.5 6.5c2 0 3.5.8 3.5 2.5 0-1.7 1.5-2.5 3.5-2.5 M16 9v14 M12.5 25.5c2 0 3.5-.8 3.5-2.5 0 1.7 1.5 2.5 3.5 2.5 M13.5 16h5';
const CROSS = 'M16 5v22 M5 16h22';
// The Mac's resize cursor: an arrowhead each way and a bar between.
const EW =
  rounded(
    [
      [3.6, 16],
      [9.4, 11.4],
      [9.4, 20.6],
    ],
    0.6,
  ) +
  rounded(
    [
      [28.4, 16],
      [22.6, 20.6],
      [22.6, 11.4],
    ],
    0.6,
  ) +
  rounded(
    [
      [14.9, 9.6],
      [17.1, 9.6],
      [17.1, 22.4],
      [14.9, 22.4],
    ],
    1,
  );
const MOVE =
  'M16 3 L20.5 7.5 L17.6 7.5 L17.6 14.4 L24.5 14.4 L24.5 11.5 L29 16 L24.5 20.5 L24.5 17.6 L17.6 17.6 L17.6 24.5 L20.5 24.5 L16 29 L11.5 24.5 L14.4 24.5 L14.4 17.6 L7.5 17.6 L7.5 20.5 L3 16 L7.5 11.5 L7.5 14.4 L14.4 14.4 L14.4 7.5 L11.5 7.5 Z';
const NOT = 'M16 6a10 10 0 1 0 0.01 0 Z M9 9 L23 23';

/** Each shape as the Mac draws it: { d, hot: [x, y], line (drawn as a
    line), light (white with a black edge, else black with a white edge),
    marks (creases), size (drawn this much of its square, round its hot
    spot, as big beside the arrow as the Mac's), turn (degrees) }. */
export const CURSORS = {
  arrow: { d: MAC_ARROW, hot: [5, 5], mid: [9.2, 12.3] },
  pointer: {
    d: HAND,
    hot: [13.5, 3],
    light: true,
    marks: HAND_MARKS,
    size: 0.72,
  },
  grab: { d: PALM, hot: [16, 16], light: true, marks: PALM_MARKS, size: 0.82 },
  grabbing: {
    d: FIST,
    hot: [16, 16],
    light: true,
    marks: FIST_MARKS,
    size: 0.82,
  },
  text: { d: IBEAM, hot: [16, 16], line: true, size: 0.9 },
  crosshair: { d: CROSS, hot: [16, 16], line: true, size: 0.65 },
  move: { d: MOVE, hot: [16, 16] },
  ew: { d: EW, hot: [16, 16] },
  ns: { d: EW, hot: [16, 16], turn: 90 },
  nwse: { d: EW, hot: [16, 16], turn: 45 },
  nesw: { d: EW, hot: [16, 16], turn: -45 },
  not: { d: NOT, hot: [16, 16], line: true },
};
const ARROWS = {
  classic: { d: CLASSIC, hot: [5, 4], mid: [11.8, 14.3] },
  windows: { d: WINDOWS, hot: [5, 4], light: true, mid: [11.7, 14.7] },
};

/** The styles a take's cursor can be drawn in: [id, name, takes a
    colour]. 'mac' first, as new takes start. */
export const CURSOR_STYLES = [
  ['mac', 'macOS', false],
  ['white', 'White', false],
  ['classic', 'Classic', false],
  ['windows', 'Windows', false],
  ['pointer', 'Pointer', true],
  ['touch', 'Touch', false],
  ['dot', 'Dot', true],
  ['ring', 'Ring', true],
];
const STYLE_IDS = new Set(CURSOR_STYLES.map((s) => s[0]));
/** Style `s`, known, else 'mac'. */
export const styleOf = (s) => (STYLE_IDS.has(s) ? s : 'mac');
/** Whether style `s` is drawn in a colour of the person's. */
export const takesColour = (s) => !!CURSOR_STYLES.find((x) => x[0] === s)?.[2];
/** The colours to pick from for those, the first to start with. */
export const CURSOR_COLOURS = [
  '#0a84ff',
  '#ff453a',
  '#ff9f0a',
  '#ffd60a',
  '#30d158',
  '#bf5af2',
  '#ffffff',
  '#111111',
];
export const COLOUR_NAMES = [
  'Blue',
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Purple',
  'White',
  'Black',
];
const HEX = /^#[0-9a-f]{6}$/i;
/** Colour `c`, checked, else the first. */
export const colourOf = (c) =>
  HEX.test(c || '') ? c.toLowerCase() : CURSOR_COLOURS[0];
// A colour's edge: dark on a light colour, white on the rest.
const edgeOf = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const l =
    (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return l > 0.8 ? '#111111' : '#ffffff';
};

/** How shape `name` is drawn in `style`, `colour`: a list of layers, each
    { d, stroke, fill, width, shadow } on the 32-unit square, its hot spot,
    middle (`mid`, for a picture of it), size and turn; a dot, touch or ring
    is drawn round the hot spot (`round`). */
export function cursorLook(name, style = 'mac', colour) {
  style = styleOf(style);
  const col = colourOf(colour);
  if (style === 'touch')
    return {
      round: true,
      hot: [16, 16],
      layers: [
        {
          circle: 9,
          fill: 'rgba(110, 110, 120, 0.42)',
          stroke: 'rgba(255, 255, 255, 0.75)',
          width: 1.2,
          shadow: true,
        },
      ],
    };
  if (style === 'dot')
    return {
      round: true,
      hot: [16, 16],
      layers: [
        { circle: 5, fill: col, stroke: edgeOf(col), width: 1.6, shadow: true },
      ],
    };
  if (style === 'ring')
    return {
      round: true,
      hot: [16, 16],
      layers: [
        { circle: 9, stroke: edgeOf(col), width: 4.2, shadow: true },
        { circle: 9, stroke: col, width: 2.2 },
      ],
    };
  // A pointer in a colour: the Mac's arrow, whatever the page showed.
  if (style === 'pointer') {
    const c = CURSORS.arrow;
    return {
      hot: c.hot,
      mid: c.mid,
      layers: [
        { d: c.d, stroke: edgeOf(col), width: 3, shadow: true },
        { d: c.d, fill: col },
      ],
    };
  }
  let c = CURSORS[name] || CURSORS.arrow;
  if (name === 'arrow' || !CURSORS[name]) c = ARROWS[style] || c;
  // White: everything white with a black edge.
  const light = c.light || style === 'white' || style === 'windows';
  const ink = light ? '#ffffff' : '#000000',
    edge = light ? '#000000' : '#ffffff';
  const layers = c.line
    ? [
        { d: c.d, stroke: edge, width: 4.2, shadow: true },
        { d: c.d, stroke: ink, width: 1.7 },
      ]
    : [
        // The edge outside the shape, under it; light shapes' a little bolder.
        { d: c.d, stroke: edge, width: light ? 2.4 : 2, shadow: true },
        { d: c.d, fill: ink },
        ...(c.marks && light
          ? [{ d: c.marks, stroke: 'rgba(0, 0, 0, 0.22)', width: 0.7 }]
          : []),
      ];
  return { hot: c.hot, mid: c.mid, turn: c.turn, size: c.size, layers };
}

const CSS = {
  default: 'arrow',
  auto: 'arrow',
  pointer: 'pointer',
  text: 'text',
  'vertical-text': 'text',
  grab: 'grab',
  grabbing: 'grabbing',
  crosshair: 'crosshair',
  cell: 'crosshair',
  move: 'move',
  'all-scroll': 'move',
  'ew-resize': 'ew',
  'col-resize': 'ew',
  'e-resize': 'ew',
  'w-resize': 'ew',
  'ns-resize': 'ns',
  'row-resize': 'ns',
  'n-resize': 'ns',
  's-resize': 'ns',
  'nwse-resize': 'nwse',
  'nw-resize': 'nwse',
  'se-resize': 'nwse',
  'nesw-resize': 'nesw',
  'ne-resize': 'nesw',
  'sw-resize': 'nesw',
  'not-allowed': 'not',
  'no-drop': 'not',
  none: 'none',
};
/** The cursor (CURSORS' name, or 'none') a CSS `cursor` value shows: a
    picture's fallback after it, 'auto' as an arrow (the caller knows
    better for text and links). */
export function cursorOfCss(v) {
  const s = String(v || '').trim();
  const last = s.split(',').pop().trim();
  return CSS[last] || 'arrow';
}

const svgLayer = (l) =>
  l.circle
    ? `<circle cx="16" cy="16" r="${l.circle}" fill="${l.fill || 'none'}"${l.stroke ? ` stroke="${l.stroke}" stroke-width="${l.width}"` : ''}/>`
    : `<path d="${l.d}" fill="${l.fill || 'none'}"${l.stroke ? ` stroke="${l.stroke}" stroke-width="${l.width}" stroke-linecap="round" stroke-linejoin="round"` : ''}/>`;
/** Cursor `name` in `style` and `colour` as an SVG, `px` CSS pixels
    square (for the page while it's recorded); `tile`, a picture of it in
    the middle, as the inspector's style tiles show it. */
export function cursorSvg(name, px = 32, style = 'mac', colour, tile = false) {
  const look = cursorLook(name, style, colour);
  const [mx, my] = (tile && look.mid) || [16, 16];
  const box = tile ? `${f(mx - 13)} ${f(my - 13)} 26 26` : '0 0 32 32';
  const [hx, hy] = look.hot;
  const t =
    look.turn || look.size
      ? ` transform="${look.size ? `translate(${hx} ${hy}) scale(${look.size}) translate(${-hx} ${-hy})` : ''}${look.turn ? ` rotate(${look.turn} 16 16)` : ''}"`
      : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${box}" overflow="visible"><g${t} style="filter:drop-shadow(0 1px 1.2px rgba(0,0,0,.35))">${look.layers.map(svgLayer).join('')}</g></svg>`;
}

let paths = null;
const pathOf = (d) => {
  paths ||= new Map();
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
};
/** Draws cursor `name` with its hot spot at (x, y), `k` frame pixels a
    unit, on `ctx`, in `style` and `colour` (a soft shadow under it, as a
    Mac's has). `press` (0–1): a touch pressed in that far. `tilt`:
    radians it leans, about its hot spot. */
export function drawCursor(
  ctx,
  name,
  x,
  y,
  k,
  alpha = 1,
  { style, colour, press = 0, tilt = 0 } = {},
) {
  const look = cursorLook(name, style, colour);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  // Leaning as it moves (screenFx.js tiltAt), about its point.
  if (tilt) ctx.rotate(tilt);
  ctx.scale(k * (look.size || 1), k * (look.size || 1));
  if (look.round && press > 0) ctx.scale(1 - 0.2 * press, 1 - 0.2 * press);
  if (look.turn) {
    ctx.translate(look.hot[0], look.hot[1]);
    ctx.rotate((look.turn * Math.PI) / 180);
    ctx.translate(-look.hot[0], -look.hot[1]);
  }
  ctx.translate(-look.hot[0], -look.hot[1]);
  const m = ctx.getTransform();
  const px = Math.hypot(m.a, m.b);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const l of look.layers) {
    if (l.shadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
      ctx.shadowBlur = 2.2 * px;
      ctx.shadowOffsetY = 1.2 * px;
    } else ctx.shadowColor = 'transparent';
    let p;
    if (l.circle) {
      p = new Path2D();
      p.arc(16, 16, l.circle, 0, Math.PI * 2);
    } else p = pathOf(l.d);
    if (l.fill) {
      ctx.fillStyle = l.fill;
      ctx.fill(p);
      if (l.stroke) ctx.shadowColor = 'transparent';
    }
    if (l.stroke) {
      ctx.strokeStyle = l.stroke;
      ctx.lineWidth = l.width;
      ctx.stroke(p);
    }
  }
  ctx.restore();
}
