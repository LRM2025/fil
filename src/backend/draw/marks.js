/* A drawing node's marks, as tldraw and FigJam draw them: pen strokes,
   highlighter, shapes with words in them, arrows that hold on to shapes,
   lines, text, sticky notes and stamps. Each mark is a row of its own in
   canvas_marks, so two tabs drawing on one board at once never write over each
   other: { id, board, z, data }. `board` is the drawing (its node's
   content.board), `z` its order and `data` the mark, in the board's own units
   (one canvas unit each, its origin the board's top left corner):

   { t: 'draw' | 'highlight', x, y, pts: [x0, y0, x1, y1, …] from (x, y),
     pr?: [p0, p1, …] (a pen's pressure, 0–1), done }
   { t: 'geo', geo, x, y, w, h, text? }
   { t: 'arrow' | 'line', x, y, pts: [x0, y0, x1, y1], bend, start, end,
     sb?, eb? ({ id, nx, ny }: the mark an end holds on to, and where on
     it, 0–1 across its box), text? }
   { t: 'text', x, y, w, h, text, auto }   { t: 'note', x, y, w, h, text }
   { t: 'stamp', x, y, s, e }

   and their style: color, size ('s' 'm' 'l' 'xl'), fill ('none' 'semi'
   'solid' 'pattern'), dash ('draw' 'solid' 'dashed' 'dotted'), font
   ('draw' 'sans' 'serif' 'mono'), align ('start' 'middle' 'end'), op
   (opacity). Nothing here touches the DOM, so the server and tests use it
   too. */

export const COLORS = [
  'black',
  'grey',
  'light-violet',
  'violet',
  'blue',
  'light-blue',
  'yellow',
  'orange',
  'green',
  'light-green',
  'light-red',
  'red',
  'white',
];
export const COLOR_NAME = {
  black: 'Black',
  grey: 'Grey',
  'light-violet': 'Light violet',
  violet: 'Violet',
  blue: 'Blue',
  'light-blue': 'Light blue',
  yellow: 'Yellow',
  orange: 'Orange',
  green: 'Green',
  'light-green': 'Light green',
  'light-red': 'Light red',
  red: 'Red',
  white: 'White',
};
/* Each colour as drawn on a light and a dark board: its line, its light
   fill ("semi") and a sticky note's paper. draw.css carries the same as
   variables for the canvas; these are for pictures made from a drawing. */
export const PALETTE = {
  light: {
    black: ['#1d1d1d', '#e8e8e8', '#fce19c'],
    grey: ['#9fa8b2', '#eceef0', '#e3e6ea'],
    'light-violet': ['#e085f4', '#f5eafa', '#f2d4fb'],
    violet: ['#ae3ec9', '#ecdcf2', '#e3c3f2'],
    blue: ['#4465e9', '#dce1f8', '#c7d4fb'],
    'light-blue': ['#4ba1f1', '#ddedfa', '#cde6fd'],
    yellow: ['#f1ac4b', '#f9f0e6', '#ffe58a'],
    orange: ['#e16919', '#f8e2d4', '#fdd4b4'],
    green: ['#099268', '#d3e9e3', '#bfe6d4'],
    'light-green': ['#4cb05e', '#dbf0e0', '#cdeec0'],
    'light-red': ['#f87777', '#f4dadb', '#fbd0d0'],
    red: ['#e03131', '#f4dadb', '#f8c4c4'],
    white: ['#ffffff', '#ffffff', '#ffffff'],
  },
  dark: {
    black: ['#f2f2f2', '#2c3036', '#f3dd8f'],
    grey: ['#9398b0', '#33373d', '#d5d9de'],
    'light-violet': ['#e599f7', '#383442', '#ecc8f7'],
    violet: ['#b55fd0', '#341a3e', '#dcb6ee'],
    blue: ['#5b7cff', '#262d40', '#b9c8f7'],
    'light-blue': ['#4dabf7', '#1e2d3c', '#b8dcf8'],
    yellow: ['#ffc034', '#3c3326', '#f5d77a'],
    orange: ['#f76707', '#3b2618', '#f7c49c'],
    green: ['#12a87a', '#14302a', '#a7dcc4'],
    'light-green': ['#40c057', '#21342a', '#c0e5b4'],
    'light-red': ['#ff8787', '#3b2a2c', '#f5c0c0'],
    red: ['#e5484d', '#3a1e20', '#f1aaaa'],
    white: ['#1d1d1d', '#1d1d1d', '#ececec'],
  },
};

export const SIZES = ['s', 'm', 'l', 'xl'];
export const SIZE_NAME = {
  s: 'Small',
  m: 'Medium',
  l: 'Large',
  xl: 'Extra large',
};
// A line's width at each size; a highlighter's; text's size.
export const STROKE = { s: 2, m: 3.5, l: 5, xl: 10 };
export const MARKER = { s: 10, m: 16, l: 24, xl: 36 };
export const FONT_SIZE = { s: 18, m: 24, l: 36, xl: 48 };
export const FILLS = ['none', 'semi', 'solid', 'pattern'];
export const DASHES = ['draw', 'solid', 'dashed', 'dotted'];
export const FONTS = ['draw', 'sans', 'serif', 'mono'];
export const FONT_FAMILY = {
  draw: "'Shantell Sans', 'Comic Neue', 'Chalkboard SE', 'Comic Sans MS', cursive",
  sans: "'Inter', 'Geist', system-ui, sans-serif",
  serif: "'Instrument Serif', Georgia, 'Times New Roman', serif",
  mono: "'JetBrains Mono', 'Geist Mono', ui-monospace, monospace",
};
export const ALIGNS = ['start', 'middle', 'end'];

/** The shapes the shape tool makes, in its menu's order. */
export const GEOS = [
  'rectangle',
  'ellipse',
  'triangle',
  'diamond',
  'hexagon',
  'star',
  'cloud',
  'heart',
  'arrow-right',
  'bubble',
];
export const GEO_NAME = {
  rectangle: 'Rectangle',
  ellipse: 'Ellipse',
  triangle: 'Triangle',
  diamond: 'Diamond',
  hexagon: 'Hexagon',
  star: 'Star',
  cloud: 'Cloud',
  heart: 'Heart',
  'arrow-right': 'Arrow',
  bubble: 'Speech bubble',
};
export const STAMPS = [
  '👍',
  '❤️',
  '🔥',
  '✅',
  '⭐',
  '😂',
  '🎉',
  '👀',
  '❓',
  '💡',
  '➕',
  '🚀',
];
export const HEADS = ['none', 'arrow', 'triangle', 'dot', 'bar'];

// A board starts at this size; it can be resized down to the least.
// Its paper sits this far inside the node.
export const BOARD_INSET = 8;
export const BOARD_W = 800,
  BOARD_H = 520,
  BOARD_MIN_W = 320,
  BOARD_MIN_H = 200,
  BOARD_MAX = 4000;
// A sticky note's side; a stamp's.
export const NOTE_W = 200;
export const STAMP_S = 56;
// The most marks one drawing keeps (the database holds the same).
export const MAX_MARKS = 10000;
// A stroke this long is ended and the next one carries on from its end.
export const MAX_POINTS = 1600;

export const STYLE_KEYS = [
  'color',
  'size',
  'fill',
  'dash',
  'font',
  'align',
  'op',
];
export const DEFAULT_STYLE = {
  color: 'black',
  size: 'm',
  fill: 'none',
  dash: 'draw',
  font: 'draw',
  align: 'middle',
  op: 1,
};

/* ---------- numbers ---------- */

const R = (v) => Math.round(v * 10) / 10;
const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
const LIMIT = 100000;
const coord = (v) => clampN(R(finite(+v)), -LIMIT, LIMIT);
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

/** The distance from point (px, py) to the segment (ax, ay)–(bx, by). */
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? clampN(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Whether segments a–b and c–d cross. */
export function segsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (!d) return false;
  const u = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const v = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1;
}

/** A small, steady random from a mark's id: the same wobble everywhere. */
export function seeded(id) {
  let h = 2166136261;
  for (let i = 0; i < String(id).length; i++) {
    h ^= String(id).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
}

/** A mark's id in a copy of its drawing: the same in every tab that makes the
    copy, so two opening it at once make one copy. */
export function forkId(id, canvas, board) {
  const s = `${id}:${canvas}:${board}`;
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57,
    h3 = 0x9e3779b9,
    h4 = 0x85ebca6b;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
    h3 = Math.imul(h3 ^ c, 2246822507);
    h4 = Math.imul(h4 ^ c, 3266489909);
  }
  const hex = [h1, h2, h3, h4]
    .map((h) => (h >>> 0).toString(16).padStart(8, '0'))
    .join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${'89ab'[parseInt(hex[16], 16) & 3]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** A mark's data as text that says the same whatever order its keys are
    in: the database keeps an object's keys in its own order (Postgres
    jsonb: shortest first), so a mark read back never matches the one sent
    key for key. */
export function canonical(v) {
  return JSON.stringify(v, (k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((key) => [key, x[key]]),
        )
      : x,
  );
}
/** Whether two marks' data say the same. */
export const sameData = (a, b) => a === b || canonical(a) === canonical(b);

/* ---------- reading marks ---------- */

const oneOf = (list, v, d) => (list.includes(v) ? v : d);
const text = (v, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '');
const TYPES = [
  'draw',
  'highlight',
  'geo',
  'arrow',
  'line',
  'text',
  'note',
  'stamp',
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function bind(b) {
  if (!b || !UUID.test(b.id)) return undefined;
  return {
    id: b.id,
    nx: clampN(finite(+b.nx, 0.5), 0, 1),
    ny: clampN(finite(+b.ny, 0.5), 0, 1),
  };
}

/** A mark as it can be drawn: what it says it is, its numbers finite and
    within reach, its style one of the styles; null for anything else (a
    newer kind, a broken row). Everything shown passes through here. */
export function readMark(raw) {
  if (!raw || typeof raw !== 'object' || !TYPES.includes(raw.t)) return null;
  const m = {
    t: raw.t,
    x: coord(raw.x),
    y: coord(raw.y),
    color: oneOf(COLORS, raw.color, 'black'),
    size: oneOf(SIZES, raw.size, 'm'),
    op: clampN(finite(+raw.op, 1), 0.1, 1),
  };
  if (m.t === 'draw' || m.t === 'highlight') {
    const pts = Array.isArray(raw.pts) ? raw.pts.slice(0, MAX_POINTS * 2) : [];
    m.pts = pts.length >= 2 && pts.length % 2 === 0 ? pts.map(coord) : [0, 0];
    if (Array.isArray(raw.pr) && raw.pr.length === m.pts.length / 2)
      m.pr = raw.pr.map((p) =>
        clampN(Math.round(finite(+p, 0.5) * 100) / 100, 0, 1),
      );
    m.dash = oneOf(DASHES, raw.dash, 'draw');
    m.done = raw.done !== false;
    m.closed = !!raw.closed;
    if (m.t === 'draw') m.fill = oneOf(FILLS, raw.fill, 'none');
    return m;
  }
  if (m.t === 'arrow' || m.t === 'line') {
    const pts =
      Array.isArray(raw.pts) && raw.pts.length === 4
        ? raw.pts.map(coord)
        : [0, 0, 0, 0];
    m.pts = pts;
    m.bend = coord(raw.bend);
    m.dash = oneOf(DASHES, raw.dash, 'draw');
    m.start = oneOf(HEADS, raw.start, 'none');
    m.end = oneOf(HEADS, raw.end, m.t === 'arrow' ? 'arrow' : 'none');
    const sb = bind(raw.sb),
      eb = bind(raw.eb);
    if (sb) m.sb = sb;
    if (eb) m.eb = eb;
    m.text = text(raw.text, 500);
    m.font = oneOf(FONTS, raw.font, 'draw');
    return m;
  }
  if (m.t === 'stamp') {
    m.s = clampN(finite(+raw.s, STAMP_S), 16, 800);
    m.e = typeof raw.e === 'string' && raw.e.length <= 16 ? raw.e : '👍';
    return m;
  }
  m.w = clampN(coord(raw.w) || 1, 1, LIMIT);
  m.h = clampN(coord(raw.h) || 1, 1, LIMIT);
  m.text = text(raw.text);
  m.font = oneOf(FONTS, raw.font, 'draw');
  m.align = oneOf(ALIGNS, raw.align, m.t === 'text' ? 'start' : 'middle');
  if (m.t === 'geo') {
    m.geo = oneOf(GEOS, raw.geo, 'rectangle');
    m.fill = oneOf(FILLS, raw.fill, 'none');
    m.dash = oneOf(DASHES, raw.dash, 'draw');
  }
  if (m.t === 'text') m.auto = raw.auto !== false;
  return m;
}

/** Only the style keys a mark of type `t` uses. */
export function styleFor(t, style) {
  const s = { color: style.color, size: style.size, op: style.op };
  if (t === 'draw') Object.assign(s, { dash: style.dash, fill: style.fill });
  if (t === 'highlight') Object.assign(s, { dash: 'draw' });
  if (t === 'geo')
    Object.assign(s, {
      dash: style.dash,
      fill: style.fill,
      font: style.font,
      align: style.align,
    });
  if (t === 'arrow' || t === 'line')
    Object.assign(s, { dash: style.dash, font: style.font });
  if (t === 'text')
    Object.assign(s, {
      font: style.font,
      align: style.align === 'middle' ? 'start' : style.align,
    });
  if (t === 'note') Object.assign(s, { font: style.font, align: style.align });
  return s;
}
/** Which style rows the panel shows for these marks or this tool. */
export function stylesShown(types) {
  const has = (k) =>
    types.some(
      (t) =>
        ({
          color: t !== 'stamp',
          size: t !== 'stamp',
          fill: t === 'geo' || t === 'draw',
          dash: ['draw', 'geo', 'arrow', 'line'].includes(t),
          font: ['geo', 'arrow', 'line', 'text', 'note'].includes(t),
          align: ['geo', 'text', 'note'].includes(t),
          op: t !== 'stamp',
          heads: t === 'arrow' || t === 'line',
        })[k],
    );
  return Object.fromEntries(
    ['color', 'size', 'fill', 'dash', 'font', 'align', 'op', 'heads'].map(
      (k) => [k, has(k)],
    ),
  );
}

/* ---------- where marks are ---------- */

/** A stroke's points in board units: [[x, y, pressure], …]. */
export function strokePoints(m) {
  const out = [];
  for (let i = 0; i < m.pts.length; i += 2)
    out.push([m.x + m.pts[i], m.y + m.pts[i + 1], m.pr ? m.pr[i / 2] : 0.5]);
  return out;
}

/** A line's or arrow's two ends, in board units, before any shape they
    hold on to moves them (see arrowEnds). */
export const lineEnds = (m) => [
  [m.x + m.pts[0], m.y + m.pts[1]],
  [m.x + m.pts[2], m.y + m.pts[3]],
];

/** Mark `m`'s box in board units (`all` resolves arrows' ends: marks by
    id). */
export function boundsOf(m, all) {
  if (m.t === 'draw' || m.t === 'highlight') {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < m.pts.length; i += 2) {
      x0 = Math.min(x0, m.pts[i]);
      x1 = Math.max(x1, m.pts[i]);
      y0 = Math.min(y0, m.pts[i + 1]);
      y1 = Math.max(y1, m.pts[i + 1]);
    }
    const r = (m.t === 'highlight' ? MARKER[m.size] : STROKE[m.size] * 1.6) / 2;
    return {
      x: m.x + x0 - r,
      y: m.y + y0 - r,
      w: x1 - x0 + 2 * r,
      h: y1 - y0 + 2 * r,
    };
  }
  if (m.t === 'arrow' || m.t === 'line') {
    const { a, b, c } = arrowGeom(m, all);
    const pts = c ? arcPoints(a, c, b, 12) : [a, b];
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    const r = STROKE[m.size] * 2;
    const x = Math.min(...xs) - r,
      y = Math.min(...ys) - r;
    return { x, y, w: Math.max(...xs) + r - x, h: Math.max(...ys) + r - y };
  }
  if (m.t === 'stamp')
    return { x: m.x - m.s / 2, y: m.y - m.s / 2, w: m.s, h: m.s };
  return { x: m.x, y: m.y, w: m.w, h: m.h };
}

export function unionBox(boxes) {
  if (!boxes.length) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export const boxesTouch = (a, b) =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
export const inBox = (b, x, y, pad = 0) =>
  x >= b.x - pad &&
  x <= b.x + b.w + pad &&
  y >= b.y - pad &&
  y <= b.y + b.h + pad;

/** Whether point (x, y) is inside closed polygon `pts` ([[x, y], …]). */
export function inPolygon(pts, x, y) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}
function nearPolyline(pts, x, y, tol, closed) {
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i],
      b = pts[(i + 1) % n];
    if (segDist(x, y, a[0], a[1], b[0], b[1]) <= tol) return true;
  }
  return n === 1 && dist(x, y, pts[0][0], pts[0][1]) <= tol;
}

/** Whether mark `m` is under point (x, y), `tol` board units around it:
    a line near it, a filled or labelled shape anywhere inside. */
export function hitMark(m, x, y, tol = 4, all) {
  const b = boundsOf(m, all);
  if (!inBox(b, x, y, tol)) return false;
  if (m.t === 'draw' || m.t === 'highlight') {
    const pts = strokePoints(m);
    const w = (m.t === 'highlight' ? MARKER[m.size] : STROKE[m.size] * 1.6) / 2;
    if (m.closed && m.fill !== 'none' && inPolygon(pts, x, y)) return true;
    return nearPolyline(pts, x, y, w + tol, false);
  }
  if (m.t === 'arrow' || m.t === 'line') {
    const { a, b: e, c } = arrowGeom(m, all);
    const pts = c ? arcPoints(a, c, e, 24) : [a, e];
    return nearPolyline(pts, x, y, STROKE[m.size] / 2 + tol + 2, false);
  }
  if (m.t === 'geo') {
    const pts = geoOutline(m.geo, m.w, m.h).map(([px, py]) => [
      m.x + px,
      m.y + py,
    ]);
    if (
      inPolygon(pts, x, y) &&
      (m.fill !== 'none' || !!m.text || !nearEdgeOnly(m))
    )
      return true;
    return nearPolyline(pts, x, y, STROKE[m.size] / 2 + tol, true);
  }
  return true;
}
// An empty, unfilled shape picks up from its outline, but a big one only
// there, so what's drawn inside it can be picked; a small one anywhere.
const nearEdgeOnly = (m) => m.w * m.h > 160 * 160;

/** The marks (topmost first) whose boxes touch `rect`. */
export function marksIn(list, rect, all) {
  return list.filter((m) => boxesTouch(boundsOf(m.d, all), rect));
}

/** Whether the eraser's path from (ax, ay) to (bx, by) touches mark `m`. */
export function eraserTouches(m, ax, ay, bx, by, r, all) {
  const b = boundsOf(m, all);
  if (
    !boxesTouch(b, {
      x: Math.min(ax, bx) - r,
      y: Math.min(ay, by) - r,
      w: Math.abs(bx - ax) + 2 * r,
      h: Math.abs(by - ay) + 2 * r,
    })
  )
    return false;
  const step = Math.max(1, Math.ceil(dist(ax, ay, bx, by) / Math.max(1, r)));
  for (let i = 0; i <= step; i++) {
    const t = i / step;
    if (hitMark(m, ax + (bx - ax) * t, ay + (by - ay) * t, r, all)) return true;
  }
  if (m.t === 'draw' || m.t === 'highlight') {
    const pts = strokePoints(m);
    for (let i = 0; i < pts.length - 1; i++)
      if (
        segsCross(
          ax,
          ay,
          bx,
          by,
          pts[i][0],
          pts[i][1],
          pts[i + 1][0],
          pts[i + 1][1],
        )
      )
        return true;
  }
  return false;
}

/* ---------- changing marks ---------- */

/** Mark `m` (data) moved by (dx, dy). Arrows holding on to shapes let
    go of nothing: their ends follow those shapes anyway. */
export function moved(m, dx, dy) {
  return { ...m, x: R(m.x + dx), y: R(m.y + dy) };
}

/** Mark `m` scaled from box `a` to box `b` (a resize of the selection):
    its geometry follows, its line widths and text sizes stay. */
export function scaled(m, a, b) {
  const sx = a.w ? b.w / a.w : 1,
    sy = a.h ? b.h / a.h : 1;
  const X = (x) => R(b.x + (x - a.x) * sx),
    Y = (y) => R(b.y + (y - a.y) * sy);
  if (m.t === 'draw' || m.t === 'highlight') {
    const pts = [];
    for (let i = 0; i < m.pts.length; i += 2)
      pts.push(
        R((m.x + m.pts[i] - a.x) * sx + b.x - X(m.x)),
        R((m.y + m.pts[i + 1] - a.y) * sy + b.y - Y(m.y)),
      );
    return { ...m, x: X(m.x), y: Y(m.y), pts };
  }
  if (m.t === 'arrow' || m.t === 'line') {
    const [[x0, y0], [x1, y1]] = lineEnds(m);
    const nx = X(x0),
      ny = Y(y0);
    return {
      ...m,
      x: nx,
      y: ny,
      pts: [0, 0, R(X(x1) - nx), R(Y(y1) - ny)],
      bend: R(m.bend * Math.sqrt(Math.abs(sx * sy))),
    };
  }
  if (m.t === 'stamp') {
    const s = clampN(m.s * Math.min(Math.abs(sx), Math.abs(sy)), 16, 800);
    return { ...m, x: X(m.x), y: Y(m.y), s: R(s) };
  }
  // Flipped past its other side: the box keeps a positive size.
  let x = X(m.x),
    y = Y(m.y),
    w = m.w * sx,
    h = m.h * sy;
  if (w < 0) ((x += w), (w = -w));
  if (h < 0) ((y += h), (h = -h));
  const out = {
    ...m,
    x: R(x),
    y: R(y),
    w: R(Math.max(4, w)),
    h: R(Math.max(4, h)),
  };
  if (m.t === 'text') out.auto = false;
  return out;
}

/** Points closer than `eps` to the line between their neighbours dropped
    (Ramer–Douglas–Peucker), pressures kept with their points. */
export function simplify(pts, eps = 0.4) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let far = -1,
      at = 0;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(
        pts[i][0],
        pts[i][1],
        pts[a][0],
        pts[a][1],
        pts[b][0],
        pts[b][1],
      );
      if (d > far) ((far = d), (at = i));
    }
    if (far > eps) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** A finished stroke's data from its points ([[x, y, p?], …], board
    units): its origin at its first point, rounded, simplified. */
export function strokeData(points, { pressure = false } = {}) {
  const pts = simplify(points, 0.3);
  const [x0, y0] = pts[0];
  const out = { x: R(x0), y: R(y0), pts: [] };
  for (const p of pts) out.pts.push(R(p[0] - out.x), R(p[1] - out.y));
  if (pressure) out.pr = pts.map((p) => Math.round((p[2] ?? 0.5) * 100) / 100);
  return out;
}

/** Whether a stroke ends where it began, so it can be filled. */
export function closesUp(points, size) {
  if (points.length < 8) return false;
  const [a, b] = [points[0], points[points.length - 1]];
  let len = 0;
  for (let i = 1; i < points.length; i++)
    len += dist(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]);
  return (
    len > 60 && dist(a[0], a[1], b[0], b[1]) < Math.max(14, STROKE[size] * 4)
  );
}

/* ---------- order ---------- */

/** Sorted for drawing: highlighter under everything, then by z, then id
    (two tabs' marks made at once land in one order everywhere). */
export function drawOrder(list) {
  return list
    .slice()
    .sort(
      (a, b) =>
        (a.d.t === 'highlight' ? 0 : 1) - (b.d.t === 'highlight' ? 0 : 1) ||
        a.z - b.z ||
        (a.id < b.id ? -1 : 1),
    );
}
export const topZ = (list) => list.reduce((z, m) => Math.max(z, m.z), 0);
export const bottomZ = (list) => list.reduce((z, m) => Math.min(z, m.z), 0);

/* ---------- freehand ---------- */

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, n) => [a[0] * n, a[1] * n];
const per = (a) => [a[1], -a[0]];
const len = (a) => Math.hypot(a[0], a[1]);
const uni = (a) => {
  const l = len(a);
  return l ? [a[0] / l, a[1] / l] : [0, 0];
};
const lrp = (a, b, t) => add(a, mul(sub(b, a), t));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const rotAround = (a, c, r) => {
  const s = Math.sin(r),
    co = Math.cos(r);
  const px = a[0] - c[0],
    py = a[1] - c[1];
  return [px * co - py * s + c[0], px * s + py * co + c[1]];
};

/** The outline of a pen stroke through `input` ([[x, y, pressure], …]),
    as a closed polygon: perfect-freehand's way of drawing ink. `size` is
    its widest; `thinning` how much speed (or a pen's pressure) narrows it;
    `simulate` makes up pressure from speed when there's no pen. */
export function inkOutline(
  input,
  {
    size = 8,
    thinning = 0.5,
    smoothing = 0.5,
    streamline = 0.5,
    simulate = true,
    last = true,
    taper = 0,
  } = {},
) {
  if (!input.length) return [];
  // Steadier points: each a little way from the last toward the next.
  const t = 0.15 + (1 - streamline) * 0.85;
  let pts = input.map((p) => [p[0], p[1], p[2] ?? 0.5]);
  if (pts.length === 1) pts.push([pts[0][0] + 1, pts[0][1] + 1, pts[0][2]]);
  const sp = [
    {
      point: [pts[0][0], pts[0][1]],
      pressure: pts[0][2],
      vector: [1, 1],
      distance: 0,
      running: 0,
    },
  ];
  let running = 0,
    prev = sp[0];
  const max = pts.length - 1;
  for (let i = 1; i < pts.length; i++) {
    const point =
      last && i === max ? [pts[i][0], pts[i][1]] : lrp(prev.point, pts[i], t);
    if (point[0] === prev.point[0] && point[1] === prev.point[1]) continue;
    const distance = len(sub(point, prev.point));
    running += distance;
    prev = {
      point,
      pressure: pts[i][2],
      vector: uni(sub(prev.point, point)),
      distance,
      running,
    };
    sp.push(prev);
  }
  if (sp.length > 1) sp[0].vector = sp[1].vector;
  const total = sp[sp.length - 1].running;
  const minD = Math.pow(size * smoothing, 2) / 4;
  const left = [],
    right = [];
  let prevPressure = sp.slice(0, 10).reduce((acc, p) => {
    if (!simulate) return p.pressure;
    const s = Math.min(1, p.distance / size);
    return acc + (Math.min(1, 1 - s) - acc) * (s * 0.275);
  }, sp[0].pressure);
  let radius = size / 2,
    first = null,
    prevVector = sp[0].vector,
    pl = sp[0].point,
    pr = pl,
    tl = pl,
    tr = pl,
    sharp = false;
  for (let i = 0; i < sp.length; i++) {
    let { pressure } = sp[i];
    const { point, vector, distance, running: rl } = sp[i];
    if (i < sp.length - 1 && total - rl < 3) continue;
    if (thinning) {
      if (simulate) {
        const s = Math.min(1, distance / size);
        pressure = Math.min(
          1,
          prevPressure + (Math.min(1, 1 - s) - prevPressure) * (s * 0.275),
        );
      }
      radius = Math.max(0.01, size * (0.5 - thinning * (0.5 - pressure)));
    } else radius = size / 2;
    if (first === null) first = radius;
    // Tapered ends.
    if (taper) {
      const ts = rl < taper ? 1 - Math.pow(1 - rl / taper, 3) : 1;
      const te =
        total - rl < taper ? 1 - Math.pow(1 - (total - rl) / taper, 3) : 1;
      radius = Math.max(0.01, radius * Math.min(ts, te));
    }
    const next = i < sp.length - 1 ? sp[i + 1].vector : sp[i].vector;
    const nextDpr = i < sp.length - 1 ? dot(vector, next) : 1.0;
    const prevDpr = dot(vector, prevVector);
    const isSharp = prevDpr < 0 && !sharp;
    const nextSharp = nextDpr !== null && nextDpr < 0;
    if (isSharp || nextSharp) {
      // A sharp corner: round it.
      const offset = mul(per(prevVector), radius);
      for (let s = 1 / 13, t2 = 0; t2 <= 1; t2 += s) {
        tl = rotAround(sub(point, offset), point, Math.PI * t2);
        left.push(tl);
        tr = rotAround(add(point, offset), point, Math.PI * -t2);
        right.push(tr);
      }
      pl = tl;
      pr = tr;
      if (nextSharp) sharp = true;
      continue;
    }
    sharp = false;
    if (i === sp.length - 1) {
      const offset = mul(per(vector), radius);
      left.push(sub(point, offset));
      right.push(add(point, offset));
      continue;
    }
    const offset = mul(per(lrp(next, vector, nextDpr)), radius);
    tl = sub(point, offset);
    if (i <= 1 || len(sub(pl, tl)) ** 2 > minD) {
      left.push(tl);
      pl = tl;
    }
    tr = add(point, offset);
    if (i <= 1 || len(sub(pr, tr)) ** 2 > minD) {
      right.push(tr);
      pr = tr;
    }
    prevPressure = pressure;
    prevVector = vector;
  }
  const firstPoint = sp[0].point;
  const lastPoint =
    sp.length > 1 ? sp[sp.length - 1].point : add(sp[0].point, [1, 1]);
  // A dot: a circle.
  if (sp.length === 1 || (sp.length === 2 && total < 1)) {
    const r = first || radius;
    const out = [];
    for (let k = 0; k < 16; k++)
      out.push(
        add(
          firstPoint,
          mul(
            [
              Math.cos((k / 16) * 2 * Math.PI),
              Math.sin((k / 16) * 2 * Math.PI),
            ],
            r,
          ),
        ),
      );
    return out;
  }
  const startCap = [];
  if (!taper && right.length) {
    for (let s = 1 / 13, t2 = s; t2 <= 1; t2 += s)
      startCap.push(rotAround(right[0], firstPoint, Math.PI * t2));
  }
  const endCap = [];
  if (!taper) {
    const direction = per(mul(sp[sp.length - 1].vector, -1));
    const start = add(lastPoint, mul(direction, radius));
    for (let s = 1 / 29, t2 = s; t2 < 1; t2 += s)
      endCap.push(rotAround(start, lastPoint, Math.PI * 3 * t2));
  }
  return left.concat(endCap, right.reverse(), startCap);
}

/** An SVG path through a closed polygon, its corners smoothed. */
export function smoothClosed(pts) {
  if (pts.length < 3) return '';
  const f = (n) => Math.round(n * 100) / 100;
  let d = `M${f(pts[0][0])},${f(pts[0][1])}Q`;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    d += `${f(a[0])},${f(a[1])} ${f((a[0] + b[0]) / 2)},${f((a[1] + b[1]) / 2)} `;
  }
  return d + 'Z';
}

/** An SVG path along an open line of points, smoothed. */
export function smoothOpen(pts) {
  if (!pts.length) return '';
  const f = (n) => Math.round(n * 100) / 100;
  if (pts.length < 3)
    return `M${f(pts[0][0])},${f(pts[0][1])}L${pts.map((p) => `${f(p[0])},${f(p[1])}`).join(' ')}`;
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1];
    d += `Q${f(a[0])},${f(a[1])} ${f((a[0] + b[0]) / 2)},${f((a[1] + b[1]) / 2)}`;
  }
  const z = pts[pts.length - 1];
  return d + `L${f(z[0])},${f(z[1])}`;
}

/** How a pen stroke draws: { fill: path } for ink (the 'draw' dash), or
    { stroke: path, width, dash } for an even line. */
export function strokeLook(m) {
  const pts = strokePoints(m);
  if (m.t === 'highlight')
    return { stroke: smoothOpen(pts), width: MARKER[m.size], marker: true };
  const w = STROKE[m.size];
  if (m.dash === 'draw') {
    const outline = inkOutline(pts, {
      size: w * 1.9,
      thinning: m.pr ? 0.62 : 0.5,
      simulate: !m.pr,
      smoothing: 0.62,
      streamline: 0.4,
      last: m.done,
    });
    return {
      fill: smoothClosed(outline),
      area:
        m.closed && m.fill !== 'none'
          ? smoothClosed(pts.map((p) => [p[0], p[1]]))
          : null,
    };
  }
  return {
    stroke: smoothOpen(pts),
    width: w,
    dash: dashArray(m.dash, w),
    area:
      m.closed && m.fill !== 'none'
        ? smoothClosed(pts.map((p) => [p[0], p[1]]))
        : null,
  };
}
export const dashArray = (dash, w) =>
  dash === 'dashed'
    ? `${w * 2.5} ${w * 2.5}`
    : dash === 'dotted'
      ? `0.01 ${w * 2.2}`
      : undefined;

/* ---------- shapes ---------- */

const ARC = (cx, cy, rx, ry, a0, a1, n) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
};
function bezier(p0, p1, p2, p3, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    out.push([
      u * u * u * p0[0] +
        3 * u * u * t * p1[0] +
        3 * u * t * t * p2[0] +
        t * t * t * p3[0],
      u * u * u * p0[1] +
        3 * u * u * t * p1[1] +
        3 * u * t * t * p2[1] +
        t * t * t * p3[1],
    ]);
  }
  return out;
}

/** Points `pts` stretched to fill a w × h box exactly. */
function fitBox(pts, w, h) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const sx = x1 > x0 ? w / (x1 - x0) : 1,
    sy = y1 > y0 ? h / (y1 - y0) : 1;
  return pts.map(([x, y]) => [(x - x0) * sx, (y - y0) * sy]);
}

/** Shape `geo`'s outline in a w × h box, as a closed polygon ([[x, y],
    …], clockwise from the top left), filling the box. */
export function geoOutline(geo, w, h) {
  const out = rawOutline(geo, w, h);
  return ['star', 'cloud', 'heart'].includes(geo) ? fitBox(out, w, h) : out;
}
function rawOutline(geo, w, h) {
  switch (geo) {
    case 'ellipse':
      return ARC(w / 2, h / 2, w / 2, h / 2, -Math.PI, Math.PI, 72).slice(
        0,
        -1,
      );
    case 'triangle':
      return [
        [w / 2, 0],
        [w, h],
        [0, h],
      ];
    case 'diamond':
      return [
        [w / 2, 0],
        [w, h / 2],
        [w / 2, h],
        [0, h / 2],
      ];
    case 'hexagon':
      return [
        [w * 0.25, 0],
        [w * 0.75, 0],
        [w, h / 2],
        [w * 0.75, h],
        [w * 0.25, h],
        [0, h / 2],
      ];
    case 'star': {
      const out = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 0.42 : 1;
        out.push([
          w / 2 + (Math.cos(a) * w * r) / 2,
          h * 0.53 + (Math.sin(a) * h * r * 1.06) / 2,
        ]);
      }
      return out;
    }
    case 'cloud': {
      // Puffs around the box: arcs from one to the next.
      const puffs = [
        [0.22, 0.38, 0.2],
        [0.45, 0.24, 0.24],
        [0.72, 0.32, 0.22],
        [0.84, 0.6, 0.18],
        [0.62, 0.78, 0.2],
        [0.34, 0.78, 0.2],
        [0.14, 0.62, 0.16],
      ];
      const out = [];
      for (let i = 0; i < puffs.length; i++) {
        const [cx, cy, r] = puffs[i];
        const [nx, ny] = puffs[(i + 1) % puffs.length];
        const [px, py] = puffs[(i + puffs.length - 1) % puffs.length];
        const a0 = Math.atan2(py - cy, px - cx),
          a1 = Math.atan2(ny - cy, nx - cx);
        let end = a1;
        while (end <= a0) end += 2 * Math.PI;
        out.push(
          ...ARC(
            cx * w,
            cy * h,
            r * w * 1.08,
            r * h * 1.32,
            a0 + 0.35,
            end - 0.35,
            10,
          ),
        );
      }
      return out;
    }
    case 'heart':
      return [
        ...bezier(
          [w / 2, h * 0.28],
          [w * 0.5, h * 0.05],
          [w * 0.05, -h * 0.02],
          [0, h * 0.3],
          14,
        ),
        ...bezier(
          [0, h * 0.3],
          [-w * 0.02, h * 0.6],
          [w * 0.35, h * 0.78],
          [w / 2, h],
          14,
        ).slice(1),
        ...bezier(
          [w / 2, h],
          [w * 0.65, h * 0.78],
          [w * 1.02, h * 0.6],
          [w, h * 0.3],
          14,
        ).slice(1),
        ...bezier(
          [w, h * 0.3],
          [w * 0.95, -h * 0.02],
          [w * 0.5, h * 0.05],
          [w / 2, h * 0.28],
          14,
        ).slice(1, -1),
      ];
    case 'arrow-right': {
      const head = Math.min(w * 0.45, h * 0.9);
      return [
        [0, h * 0.28],
        [w - head, h * 0.28],
        [w - head, 0],
        [w, h / 2],
        [w - head, h],
        [w - head, h * 0.72],
        [0, h * 0.72],
      ];
    }
    case 'bubble': {
      const r = Math.min(18, w / 4, h / 4),
        b = h * 0.8;
      return [
        ...ARC(r, r, r, r, Math.PI, Math.PI * 1.5, 5),
        ...ARC(w - r, r, r, r, -Math.PI / 2, 0, 5),
        ...ARC(w - r, b - r, r, r, 0, Math.PI / 2, 5),
        [w * 0.42, b],
        [w * 0.2, h],
        [w * 0.24, b],
        ...ARC(r, b - r, r, r, Math.PI / 2, Math.PI, 5),
      ];
    }
    default: {
      const r = Math.min(10, w / 6, h / 6);
      return [
        ...ARC(r, r, r, r, Math.PI, Math.PI * 1.5, 4),
        ...ARC(w - r, r, r, r, -Math.PI / 2, 0, 4),
        ...ARC(w - r, h - r, r, r, 0, Math.PI / 2, 4),
        ...ARC(r, h - r, r, r, Math.PI / 2, Math.PI, 4),
      ];
    }
  }
}

/** Points every `step` units around closed polygon `pts`. */
function resample(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    const n = Math.max(1, Math.ceil(dist(a[0], a[1], b[0], b[1]) / step));
    for (let k = 0; k < n; k++)
      out.push([
        a[0] + ((b[0] - a[0]) * k) / n,
        a[1] + ((b[1] - a[1]) * k) / n,
      ]);
  }
  return out;
}

/** How a shape draws: its fill area and its outline, the outline a little
    wobbly in ink, as if drawn by hand (the same wobble everywhere: seeded
    by its id). */
export function geoLook(m, id) {
  const base = geoOutline(m.geo, m.w, m.h);
  const area = smoothClosedOrPoly(m.geo, base);
  const w = STROKE[m.size];
  if (m.dash !== 'draw')
    return { area, stroke: area, width: w, dash: dashArray(m.dash, w) };
  const rnd = seeded(id);
  const wob =
    Math.min(2.2, Math.max(0.8, Math.min(m.w, m.h) / 80)) * (0.6 + w / 6);
  const pts = resample(base, 14).map(([x, y]) => [
    x + (rnd() - 0.5) * wob,
    y + (rnd() - 0.5) * wob,
    0.5,
  ]);
  // Overshoot a little past the start, as a pen does.
  pts.push(
    [pts[0][0] + (rnd() - 0.5) * wob, pts[0][1] + (rnd() - 0.5) * wob, 0.5],
    [pts[1][0], pts[1][1], 0.5],
  );
  const outline = inkOutline(pts, {
    size: w * 1.6,
    thinning: 0.35,
    smoothing: 0.5,
    streamline: 0.3,
    simulate: false,
    last: true,
  });
  return { area, ink: smoothClosed(outline) };
}
// Straight-sided shapes keep their corners; curved ones are smoothed.
function smoothClosedOrPoly(geo, pts) {
  if (['ellipse', 'cloud', 'heart', 'rectangle', 'bubble'].includes(geo))
    return polyPath(pts);
  return polyPath(pts);
}
export function polyPath(pts, closed = true) {
  const f = (n) => Math.round(n * 100) / 100;
  return (
    pts.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])},${f(p[1])}`).join('') +
    (closed ? 'Z' : '')
  );
}

/** Where a shape's words go inside it: its box less what its outline
    takes (a triangle's words sit low, a bubble's above its tail). */
export function labelBox(m) {
  const pad = 12;
  const box = {
    x: pad,
    y: pad,
    w: Math.max(8, m.w - pad * 2),
    h: Math.max(8, m.h - pad * 2),
  };
  if (m.geo === 'triangle')
    return { x: m.w * 0.22, y: m.h * 0.45, w: m.w * 0.56, h: m.h * 0.5 };
  if (m.geo === 'diamond' || m.geo === 'star')
    return { x: m.w * 0.24, y: m.h * 0.24, w: m.w * 0.52, h: m.h * 0.52 };
  if (m.geo === 'ellipse' || m.geo === 'cloud' || m.geo === 'heart')
    return { x: m.w * 0.1, y: m.h * 0.15, w: m.w * 0.8, h: m.h * 0.68 };
  if (m.geo === 'bubble')
    return { ...box, h: Math.max(8, m.h * 0.8 - pad * 2) };
  if (m.geo === 'arrow-right')
    return { x: pad, y: m.h * 0.28, w: Math.max(8, m.w * 0.6), h: m.h * 0.44 };
  return box;
}

/* ---------- arrows ---------- */

/** Where segment from point `from` toward `to` first meets closed polygon
    `pts`, or null. */
function hitOutline(pts, from, to) {
  let best = null,
    bestT = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    const d =
      (to[0] - from[0]) * (b[1] - a[1]) - (to[1] - from[1]) * (b[0] - a[0]);
    if (!d) continue;
    const t =
      ((a[0] - from[0]) * (b[1] - a[1]) - (a[1] - from[1]) * (b[0] - a[0])) / d;
    const u =
      ((a[0] - from[0]) * (to[1] - from[1]) -
        (a[1] - from[1]) * (to[0] - from[0])) /
      d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t < bestT) {
      bestT = t;
      best = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    }
  }
  return best;
}

/** A mark an arrow can hold on to: its outline in board units. */
export function outlineOf(m) {
  if (m.t === 'geo')
    return geoOutline(m.geo, m.w, m.h).map(([x, y]) => [m.x + x, m.y + y]);
  const b = boundsOf(m);
  return [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x + b.w, b.y + b.h],
    [b.x, b.y + b.h],
  ];
}
export const canHold = (m) =>
  !!m && ['geo', 'text', 'note', 'stamp', 'draw'].includes(m.t);

/** The middle of an arc through a, c and b's circle: c is where the line
    bends to (the middle of a–b moved `bend` across it). */
function bendPoint(a, b, bend) {
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = uni(per(sub(b, a)));
  return add(mid, mul(n, bend));
}
/** `n` + 1 points along the circle through a, c, b (a straight line when
    they're in a row). */
export function arcPoints(a, c, b, n) {
  const ax = a[0],
    ay = a[1],
    bx = c[0],
    by = c[1],
    cx = b[0],
    cy = b[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-6) return [a, b];
  const ux =
    ((ax * ax + ay * ay) * (by - cy) +
      (bx * bx + by * by) * (cy - ay) +
      (cx * cx + cy * cy) * (ay - by)) /
    d;
  const uy =
    ((ax * ax + ay * ay) * (cx - bx) +
      (bx * bx + by * by) * (ax - cx) +
      (cx * cx + cy * cy) * (bx - ax)) /
    d;
  const r = Math.hypot(ax - ux, ay - uy);
  let a0 = Math.atan2(ay - uy, ax - ux),
    a1 = Math.atan2(by - uy, bx - ux),
    a2 = Math.atan2(cy - uy, cx - ux);
  // Go round the way that passes c.
  const norm = (x) => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const ccw = norm(a1 - a0) < norm(a2 - a0);
  let span = ccw ? norm(a2 - a0) : -norm(a0 - a2);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 + (span * i) / n;
    out.push([ux + Math.cos(t) * r, uy + Math.sin(t) * r]);
  }
  return out;
}

/** An arrow or line as drawn: its ends a and b (moved to the edges of the
    marks it holds on to, a few units off), and c, the point it bends
    through (null when straight). `all`: marks' data by id. */
export function arrowGeom(m, all) {
  let [a, b] = lineEnds(m);
  const held = (bd) => {
    const t = bd && all?.get(bd.id);
    if (!canHold(t)) return null;
    const box = boundsOf(t);
    return { t, at: [box.x + box.w * bd.nx, box.y + box.h * bd.ny] };
  };
  const hs = held(m.sb),
    he = held(m.eb);
  if (hs) a = hs.at;
  if (he) b = he.at;
  const bend = m.bend || 0;
  let c = Math.abs(bend) > 0.5 ? bendPoint(a, b, bend) : null;
  // Stop at what they hold on to, a little short of it.
  const GAP = 6;
  if (hs) {
    const toward = c || b;
    const edge = hitOutline(outlineOf(hs.t), toward, a);
    if (edge) a = add(edge, mul(uni(sub(toward, edge)), GAP));
  }
  if (he) {
    const toward = c || a;
    const edge = hitOutline(outlineOf(he.t), toward, b);
    if (edge) b = add(edge, mul(uni(sub(toward, edge)), GAP));
  }
  if (c) c = bendPoint(a, b, bend);
  return { a, b, c };
}

/** An arrowhead at `tip`, pointing along `dir` (a unit vector): a path. */
export function headPath(kind, tip, dir, w) {
  const f = (n) => Math.round(n * 100) / 100;
  const L = Math.max(10, w * 4.2),
    W = L * 0.55;
  const back = sub(tip, mul(dir, L)),
    n = per(dir);
  const l = add(back, mul(n, W)),
    r = sub(back, mul(n, W));
  if (kind === 'arrow')
    return {
      stroke: `M${f(l[0])},${f(l[1])}L${f(tip[0])},${f(tip[1])}L${f(r[0])},${f(r[1])}`,
    };
  if (kind === 'triangle')
    return {
      fill: `M${f(l[0])},${f(l[1])}L${f(tip[0])},${f(tip[1])}L${f(r[0])},${f(r[1])}Z`,
    };
  if (kind === 'dot') {
    const r2 = Math.max(3, w * 1.5);
    const c = sub(tip, mul(dir, r2));
    return {
      fill: `M${f(c[0] - r2)},${f(c[1])}a${f(r2)},${f(r2)} 0 1,0 ${f(r2 * 2)},0a${f(r2)},${f(r2)} 0 1,0 ${f(-r2 * 2)},0`,
    };
  }
  if (kind === 'bar') {
    const a2 = add(tip, mul(n, W)),
      b2 = sub(tip, mul(n, W));
    return { stroke: `M${f(a2[0])},${f(a2[1])}L${f(b2[0])},${f(b2[1])}` };
  }
  return null;
}

/** How an arrow or line draws: its line (ink or even), its heads and where
    its label sits. */
export function arrowLook(m, all, id) {
  const { a, b, c } = arrowGeom(m, all);
  const w = STROKE[m.size];
  const line = c ? arcPoints(a, c, b, 32) : [a, b];
  // Each end's direction, along the line as it arrives.
  const endDir = uni(
    sub(line[line.length - 1], line[line.length - 2] || line[0]),
  );
  const startDir = uni(sub(line[0], line[1] || line[0]));
  const heads = [
    m.start !== 'none' && headPath(m.start, line[0], startDir, w),
    m.end !== 'none' && headPath(m.end, line[line.length - 1], endDir, w),
  ].filter(Boolean);
  const mid = c || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let body;
  if (m.dash === 'draw') {
    const rnd = seeded(id || 'arrow');
    const dense = [];
    for (let i = 0; i < line.length - 1; i++) {
      const p = line[i],
        q = line[i + 1];
      const n = Math.max(1, Math.ceil(dist(p[0], p[1], q[0], q[1]) / 16));
      for (let k = 0; k < n; k++)
        dense.push([
          p[0] + ((q[0] - p[0]) * k) / n + (rnd() - 0.5) * 0.8,
          p[1] + ((q[1] - p[1]) * k) / n + (rnd() - 0.5) * 0.8,
          0.5,
        ]);
    }
    dense.push([...line[line.length - 1], 0.5]);
    body = {
      ink: smoothClosed(
        inkOutline(dense, {
          size: w * 1.6,
          thinning: 0.3,
          simulate: false,
          streamline: 0.2,
          smoothing: 0.5,
        }),
      ),
    };
  } else body = { stroke: smoothOpen(line), dash: dashArray(m.dash, w) };
  return { ...body, width: w, heads, mid, a, b };
}

/* ---------- pictures ---------- */

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Lines of `text` wrapped to `width` at `size` (roughly: about half an em
    a letter), for pictures, where nothing can be measured. */
export function wrapLines(text, width, size) {
  const per = Math.max(1, Math.floor(width / (size * 0.55)));
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if ((line + word).length > per && line.trim()) {
        out.push(line.trimEnd());
        line = word.trimStart();
      } else line += word;
    }
    out.push(line);
  }
  return out;
}

function svgText(m, box, color, size) {
  const lines = wrapLines(m.text, box.w, size);
  const lh = size * 1.3;
  const anchor =
    m.align === 'start' ? 'start' : m.align === 'end' ? 'end' : 'middle';
  const x =
    anchor === 'start'
      ? box.x
      : anchor === 'end'
        ? box.x + box.w
        : box.x + box.w / 2;
  const top =
    m.t === 'text'
      ? box.y
      : box.y + Math.max(0, (box.h - lines.length * lh) / 2);
  return `<text x="${x}" y="${top}" font-family="${esc(FONT_FAMILY[m.font])}" font-size="${size}" fill="${color}" text-anchor="${anchor}" dominant-baseline="hanging">${lines
    .map(
      (l, i) =>
        `<tspan x="${x}" dy="${i ? lh : size * 0.12}">${esc(l) || ' '}</tspan>`,
    )
    .join('')}</text>`;
}

/** Drawing `list` ({ id, z, d }) as an SVG picture of its `w` × `h`
    board, in `theme`'s colours, on `bg` (or clear). */
export function drawingSvg(list, { w, h, theme = 'light', bg = null } = {}) {
  const P = PALETTE[theme] || PALETTE.light;
  const all = new Map(list.map((m) => [m.id, m.d]));
  const line = (c) => P[c][0],
    semi = (c) => P[c][1],
    note = (c) => P[c][2];
  const out = [];
  if (bg) out.push(`<rect width="${w}" height="${h}" fill="${bg}"/>`);
  out.push(
    `<defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="currentColor" stroke-width="2.5" opacity=".5"/></pattern></defs>`,
  );
  for (const { id, d: m } of drawOrder(list)) {
    const op = m.op < 1 ? ` opacity="${m.op}"` : '';
    const col = line(m.color);
    if (m.t === 'draw' || m.t === 'highlight') {
      const s = strokeLook(m);
      const area = s.area
        ? `<path d="${s.area}" fill="${fillOf(m, P)}" color="${col}"/>`
        : '';
      if (s.fill)
        out.push(`<g${op}>${area}<path d="${s.fill}" fill="${col}"/></g>`);
      else
        out.push(
          `<g${op}>${area}<path d="${s.stroke}" fill="none" stroke="${col}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}${s.marker ? ` stroke-opacity="${theme === 'dark' ? 0.72 : 0.36}"` : ''}/></g>`,
        );
    } else if (m.t === 'geo') {
      const g = geoLook(m, id);
      const fill =
        m.fill === 'none'
          ? ''
          : `<path d="${g.area}" fill="${fillOf(m, P)}" color="${col}"/>`;
      const edge = g.ink
        ? `<path d="${g.ink}" fill="${col}"/>`
        : `<path d="${g.stroke}" fill="none" stroke="${col}" stroke-width="${g.width}" stroke-linejoin="round"${g.dash ? ` stroke-dasharray="${g.dash}" stroke-linecap="round"` : ''}/>`;
      const lb = labelBox(m);
      const words = m.text
        ? svgText(
            m,
            { x: lb.x, y: lb.y, w: lb.w, h: lb.h },
            col,
            FONT_SIZE[m.size],
          )
        : '';
      out.push(
        `<g transform="translate(${m.x},${m.y})"${op}>${fill}${edge}${words}</g>`,
      );
    } else if (m.t === 'arrow' || m.t === 'line') {
      const a = arrowLook(m, all, id);
      const body = a.ink
        ? `<path d="${a.ink}" fill="${col}"/>`
        : `<path d="${a.stroke}" fill="none" stroke="${col}" stroke-width="${a.width}" stroke-linecap="round"${a.dash ? ` stroke-dasharray="${a.dash}"` : ''}/>`;
      const heads = a.heads
        .map((hd) =>
          hd.fill
            ? `<path d="${hd.fill}" fill="${col}"/>`
            : `<path d="${hd.stroke}" fill="none" stroke="${col}" stroke-width="${a.width}" stroke-linecap="round" stroke-linejoin="round"/>`,
        )
        .join('');
      const size = FONT_SIZE[m.size] * 0.75;
      const words = m.text
        ? svgText(
            { ...m, align: 'middle', t: 'label' },
            { x: a.mid[0] - 120, y: a.mid[1] - size, w: 240, h: size * 2 },
            col,
            size,
          )
        : '';
      out.push(`<g${op}>${body}${heads}${words}</g>`);
    } else if (m.t === 'note') {
      out.push(
        `<g transform="translate(${m.x},${m.y})"${op}><rect width="${m.w}" height="${m.h}" rx="4" fill="${note(m.color)}"/>${m.text ? svgText(m, { x: 16, y: 16, w: m.w - 32, h: m.h - 32 }, '#1d1d1d', FONT_SIZE[m.size] * 0.75) : ''}</g>`,
      );
    } else if (m.t === 'text') {
      out.push(
        `<g transform="translate(${m.x},${m.y})"${op}>${svgText(m, { x: 0, y: 0, w: m.w, h: m.h }, col, FONT_SIZE[m.size])}</g>`,
      );
    } else if (m.t === 'stamp') {
      out.push(
        `<text x="${m.x}" y="${m.y}" font-size="${m.s * 0.82}" text-anchor="middle" dominant-baseline="central">${esc(m.e)}</text>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${out.join('')}</svg>`;
}
function fillOf(m, P) {
  if (m.fill === 'semi') return P[m.color][1];
  if (m.fill === 'solid') return P[m.color][0];
  if (m.fill === 'pattern') return 'url(#hatch)';
  return 'none';
}

/** What an agent or a reader can say about a drawing: how many marks of
    each kind ('rectangle', 'sticky note', 'stroke'…), and its words in
    reading order. */
export function describeDrawing(list) {
  const count = {};
  const words = [];
  const sorted = list
    .slice()
    .sort(
      (a, b) =>
        boundsOf(a.d).y - boundsOf(b.d).y || boundsOf(a.d).x - boundsOf(b.d).x,
    );
  const NAME = {
    draw: 'stroke',
    highlight: 'highlight',
    arrow: 'arrow',
    line: 'line',
    text: 'text',
    note: 'sticky note',
    stamp: 'stamp',
  };
  for (const { d } of sorted) {
    const k = d.t === 'geo' ? GEO_NAME[d.geo].toLowerCase() : NAME[d.t];
    count[k] = (count[k] || 0) + 1;
    if (d.text?.trim())
      words.push(d.text.trim().replace(/\s+/g, ' ').slice(0, 200));
    if (d.t === 'stamp') words.push(d.e);
  }
  return { count, words };
}

/* ---------- a drawing as a reference picture ---------- */

// A drawing wired into a generation node goes as a picture of its board:
// light, on white paper, twice its size up to this long a side.
export const PICTURE_BG = '#ffffff';
export const PICTURE_MAX = 2048;
/** The board of a Drawing node whose content is `c`, as its node shows it
    (the canvas clamps its frame and height, DrawBoard.jsx boardSize takes
    the inset off): { w, h }. */
export function boardOf(c) {
  const frame = clampN(
    finite(+(c?.w ?? BOARD_W + BOARD_INSET * 2), BOARD_W + BOARD_INSET * 2),
    BOARD_MIN_W,
    BOARD_MAX,
  );
  return {
    w: Math.max(1, frame - BOARD_INSET * 2),
    h: clampN(finite(+(c?.h ?? BOARD_H), BOARD_H), BOARD_MIN_H, BOARD_MAX),
  };
}
/** The picture of a `w` × `h` board a run is sent: [width, height]. */
export function pictureSize(w, h) {
  const s = Math.min(2, PICTURE_MAX / Math.max(w, h, 1));
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}
/** A drawing's file name: its node's name, made safe, with `ext`. */
export const fileName = (name, ext) =>
  `${
    String(name || 'Drawing')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .trim() || 'Drawing'
  }.${ext}`;
/** Drawing `list` as the SVG its picture is drawn from. */
export const pictureSvg = (list, { w, h }) =>
  drawingSvg(list, { w, h, theme: 'light', bg: PICTURE_BG });

// Each mark's part of its drawing's key, kept while the mark is unchanged
// (useMarks.js keeps each read mark's object until it changes).
const markKeys = new WeakMap();
function hash(s, seed = 0) {
  let h1 = 0xdeadbeef ^ seed,
    h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
}
/** Drawing `list` ({ id, z, d }, `d` as readMark reads it) on its `w` × `h`
    board, as a short key: the same marks on the same board give the same
    key in the studio and on the server, so a picture made of it is known
    to still be what it shows (the node's `pngOf`). */
export function drawingKey(list, w, h) {
  const parts = list.map((m) => {
    let k = markKeys.get(m.d);
    if (k === undefined) {
      k = hash(JSON.stringify(m.d));
      markKeys.set(m.d, k);
    }
    return `${m.id}:${+m.z || 0}:${k}`;
  });
  parts.sort();
  return `${hash(`${Math.round(w)}x${Math.round(h)}|${parts.join('|')}`)}.${list.length}`;
}
