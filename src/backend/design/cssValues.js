/* Reading and writing the CSS values the Design tab's inspector edits:
   lengths with units, colours, shadows, the four sides of padding and
   margin, and the stylesheet that holds each breakpoint's changes. Pure: they
   run without a browser. */

/* Breakpoints, as Framer has them: Desktop is the page itself; Tablet and
   Phone change it below their widths. A frame of a breakpoint's width shows
   that breakpoint's changes and every wider one's. */
export const BREAKPOINTS = [
  { id: 'base', label: 'Desktop', icon: 'monitor', w: 1440, h: 900 },
  { id: 'tablet', label: 'Tablet', icon: 'tablet', w: 810, h: 1080, max: 1199 },
  { id: 'phone', label: 'Phone', icon: 'smartphone', w: 390, h: 844, max: 809 },
];

/* A site's own widths (as Framer's custom breakpoints): Tablet up to
   `tablet` px and Phone up to `phone` px, and two more it may add: Large,
   from `large` px up (a wide screen's changes on top of Desktop's), and
   Small phone, up to `small` px. Said in its pages' and design system's
   heads, <meta name="fil:breakpoints" content="tablet 1023, phone 767,
   large 1600, small 389">, the defaults where they say none. The Design
   tab works at the open page's (setBreakpointWidths: BREAKPOINTS and
   SHEET_PARTS take them in place, so whatever reads them reads these);
   changing them moves every media query at the old widths, in each page
   and its design system (withBreakpoints), and a breakpoint taken away
   takes its Design tab changes with it. */
export const BREAKPOINT_DEFAULTS = { tablet: 1199, phone: 809 };
// What Large and Small phone start at when they're added.
export const EXTRA_DEFAULTS = { large: 1600, small: 389 };
const BP_META = /<meta\b[^>]*\bname\s*=\s*["']?fil:breakpoints["']?[^>]*>/i;
/** The widths `raw` names (the meta tag's content, or a page's text):
    { tablet, phone, large?, small? }, the defaults for Tablet and Phone. */
export function breakpointsOf(raw) {
  let c = String(raw ?? '');
  const tag = BP_META.exec(c);
  if (tag) c = /\scontent\s*=\s*["']([^"']*)["']/i.exec(tag[0])?.[1] || '';
  else if (/<\w/.test(c)) c = '';
  const n = (k) => Number(new RegExp(`${k}\\s*(\\d{3,4})`, 'i').exec(c)?.[1]);
  const out = {
    tablet: n('tablet') || BREAKPOINT_DEFAULTS.tablet,
    phone: n('phone') || BREAKPOINT_DEFAULTS.phone,
  };
  if (n('large')) out.large = n('large');
  if (n('small')) out.small = n('small');
  return (
    cleanBreakpoints(out).widths ||
    cleanBreakpoints({ tablet: out.tablet, phone: out.phone }).widths || {
      ...BREAKPOINT_DEFAULTS,
    }
  );
}
/** Widths `raw` ({ tablet, phone, large?, small? }) as a site may have
    them: { widths } or { error } (Phone 320 to 1000, Tablet at least 100
    more, up to 1600; Large from at least 200 past Tablet, up to 3000;
    Small phone from 280, at least 50 under Phone). */
export function cleanBreakpoints(raw) {
  const tablet = Math.round(Number(raw?.tablet)),
    phone = Math.round(Number(raw?.phone));
  if (!Number.isFinite(phone) || phone < 320 || phone > 1000)
    return { error: 'Phone goes up to between 320 and 1000 px.' };
  if (!Number.isFinite(tablet) || tablet > 1600)
    return { error: 'Tablet goes up to 1600 px at most.' };
  if (tablet < phone + 100)
    return { error: 'Tablet needs to go at least 100 px wider than Phone.' };
  const widths = { tablet, phone };
  if (raw?.large != null) {
    const large = Math.round(Number(raw.large));
    if (!Number.isFinite(large) || large > 3000 || large < tablet + 201)
      return {
        error: `Large starts at least 200 px past Tablet (${tablet + 201} px), up to 3000 px.`,
      };
    widths.large = large;
  }
  if (raw?.small != null) {
    const small = Math.round(Number(raw.small));
    if (!Number.isFinite(small) || small < 280 || small > phone - 50)
      return {
        error: `Small phone goes up to between 280 and ${phone - 50} px.`,
      };
    widths.small = small;
  }
  return { widths };
}
/** The Design tab at widths `w` ({ tablet, phone, large?, small? }): each
    breakpoint's frame and the stylesheet's media queries, Large and Small
    phone there only when `w` has them. */
export function setBreakpointWidths(w = BREAKPOINT_DEFAULTS) {
  const { tablet, phone, large, small } =
    cleanBreakpoints(w).widths || BREAKPOINT_DEFAULTS;
  const keep = (id) => BREAKPOINTS.find((b) => b.id === id);
  const t = keep('tablet'),
    p = keep('phone');
  t.max = tablet;
  // (Its frame wider than Phone goes, so it shows Tablet's changes only.)
  t.w = Math.max(phone + 1, Math.min(810, tablet));
  p.max = phone;
  // (Wider than Small phone's, so it shows Phone's changes only.)
  p.w = small
    ? Math.min(phone, Math.max(390, small + 1))
    : Math.min(390, phone);
  // Desktop, Large, Tablet, Phone, Small phone: the order a frame's
  // breakpoints show in (activeBreakpoints), widest first.
  const l = large
    ? {
        ...(keep('large') || {}),
        id: 'large',
        label: 'Large',
        icon: 'monitor',
        w: Math.max(1920, large + 160),
        h: 1080,
        min: large,
      }
    : null;
  const sm = small
    ? {
        ...(keep('small') || {}),
        id: 'small',
        label: 'Small phone',
        icon: 'smartphone',
        w: Math.min(360, small),
        h: 740,
        max: small,
      }
    : null;
  BREAKPOINTS.splice(
    0,
    BREAKPOINTS.length,
    keep('base'),
    ...(l ? [l] : []),
    t,
    p,
    ...(sm ? [sm] : []),
  );
  SHEET_PARTS.splice(
    0,
    SHEET_PARTS.length,
    { id: 'wide', media: 'min-width', px: tablet + 1 },
    ...(l ? [{ id: 'large', media: 'min-width', px: large }] : []),
    { id: 'tablet', media: 'max-width', px: tablet },
    { id: 'phone', media: 'max-width', px: phone },
    ...(sm ? [{ id: 'small', media: 'max-width', px: small }] : []),
  );
}
/** The widths the Design tab works at now. */
export const breakpointWidths = () => {
  const of = (id) => BREAKPOINTS.find((b) => b.id === id);
  return {
    tablet: of('tablet').max,
    phone: of('phone').max,
    ...(of('large') ? { large: of('large').min } : {}),
    ...(of('small') ? { small: of('small').max } : {}),
  };
};
/** `text` (a page or a design system) at widths `to` from `from`: each
    media query at an old width moved (up to Tablet's, from just past it,
    up to Phone's, from just past it, from Large's, up to Small phone's),
    in the Design tab's stylesheet and the file's own CSS alike; Large's or
    Small phone's Design tab changes gone when `to` hasn't it; and its meta
    tag saying `to` (none for the defaults). */
export function withBreakpoints(text, from, to) {
  const map = new Map([
    [`max:${from.tablet}`, to.tablet],
    [`min:${from.tablet + 1}`, to.tablet + 1],
    [`max:${from.phone}`, to.phone],
    [`min:${from.phone + 1}`, to.phone + 1],
    ...(from.large && to.large ? [[`min:${from.large}`, to.large]] : []),
    ...(from.small && to.small
      ? [
          [`max:${from.small}`, to.small],
          [`min:${from.small + 1}`, to.small + 1],
        ]
      : []),
  ]);
  let s = String(text ?? '');
  // A breakpoint taken away: its changes in the Design tab's stylesheet go
  // (the file's own CSS is left as it is).
  const gone = [
    ...(from.large && !to.large ? [`min-width: ${from.large}px`] : []),
    ...(from.small && !to.small ? [`max-width: ${from.small}px`] : []),
  ];
  if (gone.length)
    s = s.replace(
      /(<style\b[^>]*\sdata-fil-design\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
      (m, open, css, close) => {
        let c = css;
        for (const q of gone)
          c = c.replace(
            new RegExp(`\\n?@media \\(${q}\\) \\{\\n[\\s\\S]*?\\n\\}`, 'g'),
            '',
          );
        return open + c + close;
      },
    );
  s = s.replace(/@media[^{;]*\{/gi, (q) =>
    q.replace(/\((max|min)-width\s*:\s*(\d+)px\)/gi, (m, kind, px) => {
      const next = map.get(`${kind.toLowerCase()}:${px}`);
      return next == null ? m : `(${kind.toLowerCase()}-width: ${next}px)`;
    }),
  );
  s = s.replace(new RegExp('\\n?' + BP_META.source, 'gi'), '');
  const own =
    to.tablet !== BREAKPOINT_DEFAULTS.tablet ||
    to.phone !== BREAKPOINT_DEFAULTS.phone ||
    to.large ||
    to.small;
  if (own) {
    const tag = `<meta name="fil:breakpoints" content="tablet ${to.tablet}, phone ${to.phone}${to.large ? `, large ${to.large}` : ''}${to.small ? `, small ${to.small}` : ''}">`;
    const head = /<head\b[^>]*>/i.exec(s);
    s = head
      ? s.slice(0, head.index + head[0].length) +
        '\n' +
        tag +
        s.slice(head.index + head[0].length)
      : tag + '\n' + s;
  }
  return s;
}

/** The breakpoints whose changes show in a frame `w` pixels wide. */
export const activeBreakpoints = (w) =>
  BREAKPOINTS.filter(
    (b) => (!b.max || w <= b.max) && (!b.min || w >= b.min),
  ).map((b) => b.id);
/** The breakpoint a frame `w` wide edits: the narrowest that shows in it. */
export const breakpointAt = (w) => activeBreakpoints(w).at(-1);

/** A number written short: 12, 12.5, 0.25. */
export const fmtNum = (n, digits = 2) => {
  if (!Number.isFinite(n)) return '';
  const r = Math.round(n * 10 ** digits) / 10 ** digits;
  return String(Object.is(r, -0) ? 0 : r);
};

const LEN = /^(-?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i;
/** "24px" → { n: 24, u: 'px' }, "50%" → { n: 50, u: '%' }, "0" → { n: 0,
    u: '' }; null for keywords and expressions. */
export function parseLen(v) {
  const m = LEN.exec(String(v ?? '').trim());
  return m ? { n: parseFloat(m[1]), u: m[2].toLowerCase() } : null;
}
/** What the user typed in a length field, as CSS: a bare number takes
    `unit` (px unless said), "auto" and other words stay, and a sum such as
    "24+8" is worked out. */
export function typedLen(text, unit = 'px') {
  const s = String(text ?? '').trim();
  if (!s) return '';
  const sum = /^(-?[\d.]+)\s*([+\-*/])\s*(-?[\d.]+)\s*([a-z%]*)$/i.exec(s);
  if (sum) {
    const [a, op, b] = [parseFloat(sum[1]), sum[2], parseFloat(sum[3])];
    const n =
      op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b;
    if (Number.isFinite(n)) return fmtNum(n) + (sum[4] || unit);
  }
  const len = parseLen(s);
  if (len) return fmtNum(len.n, 3) + (len.u || (len.n === 0 ? '' : unit));
  return s;
}
/** A length `v` stepped by `by`, keeping its unit; null when `v` has no
    number to step. */
export function stepLen(v, by, unit = 'px') {
  const len = parseLen(v);
  if (!len) return null;
  return fmtNum(len.n + by, 3) + (len.u || unit);
}

/** The four values of a padding or margin shorthand, top, right, bottom,
    left. */
export function parseSides(v) {
  const p = String(v ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!p.length) return ['', '', '', ''];
  const [t, r = t, b = t, l = r] = p;
  return [t, r, b, l];
}
/** Four sides written as the shortest shorthand. */
export function fmtSides([t, r, b, l]) {
  if (t === r && r === b && b === l) return t;
  if (t === b && r === l) return `${t} ${r}`;
  if (r === l) return `${t} ${r} ${b}`;
  return `${t} ${r} ${b} ${l}`;
}

/* ---------- colours ---------- */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hex2 = (n) =>
  Math.round(clamp(n, 0, 255))
    .toString(16)
    .padStart(2, '0');

/** A colour as { r, g, b, a } (0–255, alpha 0–1), from hex, rgb(), rgba(),
    hsl() or hsla(); null for anything else (names, var(), gradients).
    `named` resolves the rest in a browser (see colorResolver). */
export function parseColor(v, named) {
  const s = String(v ?? '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? +(parseInt(h.slice(6, 8), 16) / 255).toFixed(3) : 1,
    };
  }
  m = /^(rgba?|hsla?)\((.*)\)$/.exec(s);
  if (m) {
    const parts = m[2]
      .replace(/\//g, ' ')
      .replace(/,/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length < 3) return null;
    const num = (p, scale) =>
      p.endsWith('%') ? (parseFloat(p) / 100) * scale : parseFloat(p);
    const a = parts[3] == null ? 1 : clamp(num(parts[3], 1), 0, 1);
    if (m[1].startsWith('rgb')) {
      const [r, g, b] = parts.slice(0, 3).map((p) => num(p, 255));
      if ([r, g, b].some((x) => !Number.isFinite(x))) return null;
      return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a };
    }
    const h = parseFloat(parts[0]),
      sat = parseFloat(parts[1]) / 100,
      l = parseFloat(parts[2]) / 100;
    if ([h, sat, l].some((x) => !Number.isFinite(x))) return null;
    return { ...hslToRgb(h, sat, l), a };
  }
  return named ? named(s) : null;
}
/** #rrggbb, or rgba() when it isn't opaque. */
export function fmtColor({ r, g, b, a = 1 }) {
  if (a >= 1) return '#' + hex2(r) + hex2(g) + hex2(b);
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${fmtNum(a)})`;
}
export const toHex = ({ r, g, b }) =>
  (hex2(r) + hex2(g) + hex2(b)).toUpperCase();

/** Hue (0–360), saturation and lightness (0–100) of an rgb colour. */
export function rgbToHsl({ r, g, b }) {
  ((r /= 255), (g /= 255), (b /= 255));
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min,
    l = (max + min) / 2;
  if (!d) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  h *= 60;
  return { h: h < 0 ? h + 360 : h, s: s * 100, l: l * 100 };
}

export function hslToRgb(h, s, l) {
  h = (((h % 360) + 360) % 360) / 360;
  const f = (n) => {
    const k = (n + h * 12) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return {
    r: Math.round(f(0) * 255),
    g: Math.round(f(8) * 255),
    b: Math.round(f(4) * 255),
  };
}
/** { h: 0–360, s: 0–1, v: 0–1 } */
export function rgbToHsv({ r, g, b }) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B),
    min = Math.min(R, G, B),
    d = max - min;
  let h = 0;
  if (d) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}
export function hsvToRgb({ h, s, v }) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return {
    r: Math.round(f(5) * 255),
    g: Math.round(f(3) * 255),
    b: Math.round(f(1) * 255),
  };
}

/* ---------- shadows ---------- */

/** Splits a list on its top-level commas (not those inside rgb()). */
export function splitTop(v) {
  const out = [];
  let depth = 0,
    cur = '';
  for (const ch of String(v ?? '')) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
/** A box-shadow (or text-shadow) as a list of { x, y, blur, spread, color,
    inset }; [] for none. */
export function parseShadows(v) {
  const s = String(v ?? '').trim();
  if (!s || s === 'none') return [];
  return splitTop(s).map((one) => {
    const color =
      /(rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8}\b|var\([^)]*\))/i.exec(
        one,
      )?.[0] || '';
    const rest = one.replace(color, ' ');
    const inset = /\binset\b/i.test(rest);
    const words = rest
      .replace(/\binset\b/i, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const named = words.find((w) => !parseLen(w));
    const lens = words.filter((w) => parseLen(w)).map((w) => parseLen(w).n);
    const [x = 0, y = 0, blur = 0, spread = 0] = lens;
    return {
      x,
      y,
      blur,
      spread,
      color: color || named || 'rgba(0, 0, 0, 0.25)',
      inset,
    };
  });
}
export function fmtShadows(list, text = false) {
  if (!list.length) return 'none';
  return list
    .map(
      (s) =>
        (s.inset && !text ? 'inset ' : '') +
        [s.x, s.y, s.blur]
          .concat(text ? [] : [s.spread])
          .map((n) => (n ? fmtNum(n) + 'px' : '0'))
          .join(' ') +
        ' ' +
        s.color,
    )
    .join(', ');
}

/* ---------- the breakpoints' stylesheet ---------- */

/* Changes made at Tablet or Phone go in one stylesheet at the end of the
   page's head, as rules for a class the element is given (fd-…), marked
   !important so they win over the page's own rules and over changes made at
   Desktop. A change at Desktop is written on the element itself, so it
   holds at every width, unless the page already sets that property for the
   element at some widths (its own responsive CSS): then it holds from
   Desktop's width up ('wide'), and the page keeps its smaller sizes.

   <style data-fil-design>
   @media (min-width: 1200px) {
     .fd-k2j9 { font-size: 96px !important; }
   }
   @media (max-width: 1199px) {
     .fd-k2j9 { font-size: 40px !important; }
   }
   </style> */
export const SHEET_PARTS = [
  { id: 'wide', media: 'min-width', px: 1200 },
  ...BREAKPOINTS.filter((b) => b.max).map((b) => ({
    id: b.id,
    media: 'max-width',
    px: b.max,
  })),
];

/** The changes in a design stylesheet's text: { wide: { 'fd-k2j9': {
    'font-size': '96px' } }, tablet: {…}, phone: {…} }. */
export function parseSheet(css = '') {
  const out = {};
  for (const p of SHEET_PARTS) out[p.id] = {};
  const blocks = String(css).matchAll(
    /@media\s*\((min-width|max-width):\s*(\d+)px\)\s*\{([\s\S]*?)\n\}/g,
  );
  for (const [, media, px, body] of blocks) {
    const part = SHEET_PARTS.find((p) => p.media === media && p.px === +px);
    if (!part) continue;
    for (const [, cls, decls] of body.matchAll(
      /\.(fd-[a-z0-9]+)\s*\{([^}]*)\}/g,
    )) {
      const rule = (out[part.id][cls] ||= {});
      for (const d of decls.split(';')) {
        const i = d.indexOf(':');
        if (i < 0) continue;
        const prop = d.slice(0, i).trim().toLowerCase();
        const val = d
          .slice(i + 1)
          .replace(/!\s*important\s*$/i, '')
          .trim();
        if (prop && val) rule[prop] = val;
      }
    }
  }
  return out;
}
/** The stylesheet for `model` (as parseSheet reads it); '' when empty. */
export function buildSheet(model) {
  const parts = [];
  for (const p of SHEET_PARTS) {
    const rules = Object.entries(model?.[p.id] || {})
      .filter(([, decls]) => Object.keys(decls).length)
      .map(
        ([cls, decls]) =>
          `  .${cls} { ${Object.entries(decls)
            .map(([k, v]) => `${k}: ${v} !important;`)
            .join(' ')} }`,
      );
    if (rules.length)
      parts.push(`@media (${p.media}: ${p.px}px) {\n${rules.join('\n')}\n}`);
  }
  return parts.length ? '\n' + parts.join('\n') + '\n' : '';
}
/** The design class an element's class list carries, or null. */
export const designClass = (cls = '') =>
  /(?:^|\s)(fd-[a-z0-9]+)(?=\s|$)/.exec(cls)?.[1] || null;

/* ---------- gradients ---------- */

const SIDES = {
  'to top': 0,
  'to top right': 45,
  'to right top': 45,
  'to right': 90,
  'to bottom right': 135,
  'to right bottom': 135,
  'to bottom': 180,
  'to bottom left': 225,
  'to left bottom': 225,
  'to left': 270,
  'to top left': 315,
  'to left top': 315,
};
/** A CSS gradient as { type: 'linear' | 'radial', angle, stops: [{ color,
    pos }] } (pos 0–100); null for anything it can't read back the same. */
export function parseGradient(v) {
  const m = /^(repeating-)?(linear|radial)-gradient\((.*)\)$/i.exec(
    String(v ?? '').trim(),
  );
  if (!m || m[1]) return null;
  const type = m[2].toLowerCase();
  const parts = splitTop(m[3]);
  let angle = 180;
  if (type === 'linear') {
    const first = parts[0].trim().toLowerCase();
    if (/^-?[\d.]+deg$/.test(first)) {
      angle = parseFloat(first);
      parts.shift();
    } else if (/^-?[\d.]+turn$/.test(first)) {
      angle = parseFloat(first) * 360;
      parts.shift();
    } else if (first in SIDES) {
      angle = SIDES[first];
      parts.shift();
    }
  } else if (
    !/^(rgb|hsl|#|[a-z]+\s*[\d.]*%?$)/i.test(parts[0].trim()) ||
    /circle|ellipse|at /i.test(parts[0])
  ) {
    parts.shift();
  }
  if (parts.length < 2) return null;
  const stops = [];
  for (const p of parts) {
    const s = p.trim();
    const pos = /\s(-?[\d.]+)%$/.exec(s);
    const color = (pos ? s.slice(0, pos.index) : s).trim();
    // A stop with two places, or one in pixels, can't be edited here.
    if (!color || /\s-?[\d.]+(%|px)?$/.test(color) || /\d+px$/.test(color))
      return null;
    stops.push({ color, pos: pos ? parseFloat(pos[1]) : null });
  }
  // Stops without a place spread evenly between their neighbours.
  stops[0].pos ??= 0;
  stops[stops.length - 1].pos ??= 100;
  for (let i = 1; i < stops.length - 1; i++)
    if (stops[i].pos == null) {
      let j = i;
      while (stops[j].pos == null) j++;
      const a = stops[i - 1].pos,
        b = stops[j].pos;
      for (let k = i; k < j; k++)
        stops[k].pos = a + ((b - a) * (k - i + 1)) / (j - i + 1);
    }
  return { type, angle: ((angle % 360) + 360) % 360, stops };
}
export function fmtGradient({ type, angle = 180, stops }) {
  const list = stops
    .slice()
    .sort((a, b) => a.pos - b.pos)
    .map((s) => `${s.color} ${fmtNum(s.pos, 1)}%`)
    .join(', ');
  return type === 'radial'
    ? `radial-gradient(circle, ${list})`
    : `linear-gradient(${fmtNum(angle, 1)}deg, ${list})`;
}

/** A line height as typed: a small bare number is a multiple of the font
    size (1.2), a bigger one pixels (28), and "auto" is normal. */
export function typedLineHeight(text) {
  const s = String(text ?? '')
    .trim()
    .toLowerCase();
  if (!s) return '';
  if (s === 'auto' || s === 'normal') return 'normal';
  const len = parseLen(s);
  if (!len) return s;
  if (len.u) return fmtNum(len.n, 3) + len.u;
  return len.n < 4 ? fmtNum(len.n, 3) : fmtNum(len.n, 2) + 'px';
}
