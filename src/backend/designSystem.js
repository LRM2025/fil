import { crc32 } from './crc32.js';

/* Design systems: a canvas Code node with format "system" whose file is one
   HTML document (application/vnd.fil.system+html):
   - <meta name="fil-system">, so it's known for one
   - the tokens, as CSS custom properties in <style data-fil-tokens>: the
     single source of truth. Each may carry its type and description in a
     comment after it: `--color-ink: #2a1d16; /* color · Text *\/`
   - one block per component: its CSS in <style data-fil-css="key"> (scoped
     with @scope (.fc-key)) and its markup in <div data-fil-main="key"
     data-fil-name="Button">, so each component is its own piece of code
   - a style guide body, generated from the tokens, around the components
   Pages linked to a system carry its tokens (<style data-fil-tokens>) and
   the CSS of the components they use (<style data-fil-components>).

   Everything here is plain functions on text, for the browser and the
   server alike: no DOM. */

export const SYSTEM_MIME = 'application/vnd.fil.system+html';

/* ---------- the file ---------- */

/** Whether `text` is a design system's file. */
export const isSystemText = (text) =>
  /<meta\s+name=["']fil-system["']/i.test(String(text || '').slice(0, 4000));

const TOKENS_RE = /<style\b[^>]*\bdata-fil-tokens\b[^>]*>([\s\S]*?)<\/style>/i;

/** The tokens a file (a system or a page) declares in its tokens block. */
export function tokensOf(text) {
  const m = TOKENS_RE.exec(String(text || ''));
  return m ? cssToTokens(m[1]) : [];
}

/** The components a system's file holds: their key, name, markup and CSS,
    in the order they appear, and their variants ({name, markup}: each a
    whole copy of the component, as Figma's variants are) when they have
    some. Markup is read by balancing tags, so nested elements of the same
    kind are fine. */
export function componentsOf(text) {
  const s = String(text || '');
  const css = new Map();
  for (const m of s.matchAll(
    /<style\b[^>]*\bdata-fil-css=["']([\w-]+)["'][^>]*>([\s\S]*?)<\/style>/gi,
  ))
    css.set(m[1], m[2].trim());
  const out = [];
  const open = /<([a-z][\w-]*)\b[^>]*\bdata-fil-main=["']([\w-]+)["'][^>]*>/gi;
  let m;
  while ((m = open.exec(s))) {
    const [tag, tagName, key] = m;
    const name = /\bdata-fil-name=["']([^"']*)["']/i.exec(tag)?.[1] || key;
    // A main brought in from another site's system (design/libraries.js).
    const from = /\bdata-fil-from=["']([^"']*)["']/i.exec(tag)?.[1];
    const inner = balanced(s, m.index + tag.length, tagName);
    if (inner == null) continue;
    const { markup, variants } = splitCell(inner.trim());
    out.push({
      key,
      name: unescapeAttr(name),
      markup,
      css: css.get(key) || '',
      ...(variants.length ? { variants } : {}),
      ...(from ? { from: unescapeAttr(from) } : {}),
    });
    open.lastIndex = m.index + tag.length + inner.length;
  }
  return out;
}

/* ---------- variants ---------- */

const VOID =
  /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
/** The elements at the top of `html` (text and comments between them
    passed over): {tag, open (its start tag), outer}. */
function topElements(html) {
  const out = [];
  const re = /<!--[\s\S]*?-->|<([a-z][\w-]*)\b[^>]*?(\/?)>/gi;
  let m;
  while ((m = re.exec(html))) {
    if (!m[1]) continue;
    const start = m.index,
      open = m[0];
    if (m[2] || VOID.test(m[1])) {
      out.push({ tag: m[1], open, outer: open });
      continue;
    }
    const inner = balanced(html, start + open.length, m[1]);
    if (inner == null) break;
    const close = new RegExp(`</${m[1]}\\s*>`, 'iy');
    close.lastIndex = start + open.length + inner.length;
    const c = close.exec(html);
    const end = c ? close.lastIndex : start + open.length + inner.length;
    out.push({ tag: m[1], open, outer: html.slice(start, end) });
    re.lastIndex = end;
  }
  return out;
}
// An attribute's value in a start tag ('' for one without a value), or null.
const attrOf = (open, n) => {
  const v = new RegExp(
    `\\s${n}(?:=(?:"([^"]*)"|'([^']*)'|([^\\s"'>/]+)))?(?=[\\s/>])`,
    'i',
  ).exec(open);
  return v ? unescapeAttr(v[1] ?? v[2] ?? v[3] ?? '') : null;
};
/** A variant's name as it may be written: words, at most 40 letters. */
export const variantName = (n) =>
  String(n || '')
    .replace(/[^\w ’'-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
/** Whether a variant is the main's hover state (its changes show while
    the pointer is over an instance), not one an instance picks. */
export const isHoverVariant = (name) =>
  /^hover$/i.test(String(name || '').trim());
/** A main's interaction states, each a variant named for it whose changes
    show on every instance while it's in that state (components.js
    stateCss): pointed at, pressed, reached with Tab, or disabled. */
export const STATES = [
  {
    key: 'hover',
    name: 'Hover',
    icon: 'pointer',
    sub: 'How it looks while the pointer is over it',
  },
  {
    key: 'pressed',
    name: 'Pressed',
    icon: 'tap',
    sub: 'How it looks while it’s pressed',
  },
  {
    key: 'focus',
    name: 'Focus',
    icon: 'keys',
    sub: 'How it looks when it’s reached with Tab',
  },
  {
    key: 'disabled',
    name: 'Disabled',
    icon: 'eye-off',
    sub: 'How it looks when it can’t be used',
  },
];
/** The state a variant named `name` is ('hover', 'pressed'…), or null. */
export const stateOf = (name) =>
  STATES.find(
    (s) =>
      s.name.toLowerCase() ===
      String(name || '')
        .trim()
        .toLowerCase(),
  )?.key || null;
/** Whether a variant is one of the main's states, not one an instance picks. */
export const isStateVariant = (name) => !!stateOf(name);
/** A main's cell split into its markup (its first root that isn't a
    variant) and its variants, its labels left out. A cell that doesn't
    read as elements is the markup as it is. */
function splitCell(inner) {
  const els = topElements(inner).filter(
    (e) => attrOf(e.open, 'data-fil-label') == null,
  );
  if (els.length <= 1)
    return { markup: els[0]?.outer.trim() || inner, variants: [] };
  const roots = els.filter((e) => attrOf(e.open, 'data-fil-component') != null);
  const list = roots.length ? roots : els;
  const main =
    list.find((e) => attrOf(e.open, 'data-fil-variant') == null) || list[0];
  const seen = new Set();
  const variants = list
    .filter((e) => e !== main && attrOf(e.open, 'data-fil-variant') != null)
    .map((e) => ({
      name: variantName(attrOf(e.open, 'data-fil-variant')) || 'Variant',
      markup: e.outer.trim(),
    }))
    .filter(
      (v) => !seen.has(v.name.toLowerCase()) && seen.add(v.name.toLowerCase()),
    );
  return { markup: main.outer.trim(), variants };
}
/** `markup` (a component's root) marked as variant `name`, or as the
    main itself (null). */
export function asVariant(markup, name) {
  const s = String(markup || '').trim();
  const m = /^<([a-z][\w-]*)\b([^>]*?)(\/?)>/i.exec(s);
  if (!m) return s;
  const attrs = m[2].replace(
    /\s+data-fil-variant=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    '',
  );
  const add = name
    ? ` data-fil-variant="${escapeAttr(variantName(name))}"`
    : '';
  return `<${m[1]}${attrs}${add}${m[3]}>` + s.slice(m[0].length);
}
/** The text from `from` up to the tag that closes an open `tag`, or null. */
function balanced(s, from, tag) {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*?(/?)>`, 'gi');
  re.lastIndex = from;
  let depth = 1,
    m;
  while ((m = re.exec(s))) {
    if (m[2]) continue; // self-closing
    depth += m[1] ? -1 : 1;
    if (!depth) return s.slice(from, m.index);
  }
  return null;
}
const escapeAttr = (v) =>
  String(v)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
const unescapeAttr = (v) =>
  String(v)
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
const escapeHtml = (v) =>
  String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A component's key from its name: "Primary button" → "primary-button". */
export const componentKey = (name, taken = []) => {
  const base =
    String(name || 'component')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'component';
  let key = base,
    i = 2;
  while (taken.includes(key)) key = `${base}-${i++}`;
  return key;
};

/** A short, stable hash of a component's markup and CSS: an instance
    carries the hash of the main it was made from (data-fil-ch), so a
    changed main is noticed. cyrb53, as base 36. */
export function componentHash(markup = '', css = '') {
  const norm = (x) =>
    String(x).replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
  const str = norm(markup) + '\u0000' + norm(css);
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/* ---------- tokens ---------- */

/* A token: { name: '--color-ink', value: '#2a1d16', type, description }.
   Types are DTCG's where they apply: color, dimension, fontFamily,
   fontWeight, number, shadow, duration, and other. */
export const TOKEN_TYPES = [
  'color',
  'dimension',
  'fontFamily',
  'fontWeight',
  'number',
  'shadow',
  'duration',
  'other',
];
const COLOR_RE =
  /^(#[0-9a-f]{3,8}|(rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)|transparent)$/i;
const NAMED = new Set(
  'black white red green blue yellow orange purple pink gray grey brown navy teal olive maroon aqua lime fuchsia silver gold indigo violet coral salmon tomato crimson beige ivory khaki lavender plum orchid tan chocolate sienna peru wheat linen snow azure mintcream honeydew'.split(
    ' ',
  ),
);

/** A token's type, from its value and name when it doesn't say. */
export function typeOf(name, value) {
  const v = String(value || '').trim();
  const n = String(name || '').toLowerCase();
  if (
    COLOR_RE.test(v) ||
    (NAMED.has(v.toLowerCase()) &&
      /colou?r|bg|fg|ink|surface|brand|accent/.test(n))
  )
    return 'color';
  if (/^-?\d*\.?\d+(ms|s)$/.test(v)) return 'duration';
  if (
    /(^|-)(weight)(-|$)/.test(n) &&
    /^\d{3}$|^(normal|bold|lighter|bolder)$/.test(v)
  )
    return 'fontWeight';
  if (/^-?\d*\.?\d+(px|rem|em|%|vh|vw|ch|pt)$/.test(v)) return 'dimension';
  if (/^-?\d*\.?\d+$/.test(v)) return 'number';
  if (
    /(^|-)(font|family|typeface)(-|$)/.test(n) ||
    /,\s*(serif|sans-serif|monospace|system-ui|cursive)\s*$/.test(v) ||
    /^["'][^"']+["']$/.test(v)
  )
    return 'fontFamily';
  if (
    /(^|-)shadow(-|$)/.test(n) ||
    /\d+px\s+-?\d+px.*(#|rgba?\(|hsla?\()/.test(v)
  )
    return 'shadow';
  return 'other';
}
/** A token as it may be written: a plain name, and a value with no
    markup, braces, semicolons or comments, so a file can't break out of
    the tokens block (or the page). Null when it can't be kept. */
const BAD_VALUE = /[<>{};]|\/\*|\*\//;
// A value as it may be written, or '' when it can't be.
const cleanValue = (v) => {
  const value = String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return value && value.length <= 1000 && !BAD_VALUE.test(value) ? value : '';
};
export function cleanToken(t) {
  if (!t || !/^--[\w-]{1,100}$/.test(t.name)) return null;
  const value = cleanValue(t.value);
  if (!value) return null;
  const description = t.description
    ? String(t.description)
        .replace(/[<>]|\*\/|\/\*/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200)
    : '';
  // Its value in dark mode, when it has one of its own.
  const dark = t.dark ? cleanValue(t.dark) : '';
  return {
    name: t.name,
    value,
    type: TOKEN_TYPES.includes(t.type) ? t.type : typeOf(t.name, value),
    ...(description ? { description } : {}),
    ...(dark && dark !== value ? { dark } : {}),
  };
}
const cleanTokens = (list) =>
  Array.isArray(list) ? list.map(cleanToken).filter(Boolean) : [];
/** A component's CSS and markup as they may be written into a file: no
    way out of their <style>, and no scripts or inline handlers. */
export const cleanCss = (css) =>
  String(css || '').replace(/<(?=\/?\s*(style|script)\b)/gi, '\\3c ');
const cleanMarkup = (m) =>
  String(m || '')
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<\/?script\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');

/** The group a token shows under in the Assets panel. */
export function groupOf(t) {
  const n = t.name.toLowerCase();
  if (t.type === 'color') return 'Colours';
  if (
    /^--text-/.test(n) ||
    ['fontFamily', 'fontWeight'].includes(t.type) ||
    /(font|line-height|letter|tracking|leading)/.test(n)
  )
    return 'Typography';
  if (/radius|round/.test(n)) return 'Radius';
  if (/space|spacing|gap|gutter|padding|margin/.test(n)) return 'Spacing';
  if (t.type === 'shadow' || /shadow|blur|elevation/.test(n)) return 'Effects';
  return 'Other';
}

/** CSS without its variants: @media, @supports and @container blocks
    (a dark mode, a breakpoint) dropped, @layer blocks kept as their
    contents. */
function baseCss(css) {
  let out = '',
    i = 0;
  for (;;) {
    const rest = css.slice(i);
    const at = rest.search(/@(media|supports|container|layer)\b/i);
    if (at < 0) return out + rest;
    out += rest.slice(0, at);
    const start = i + at;
    const brace = css.indexOf('{', start),
      semi = css.indexOf(';', start);
    // `@layer a, b;` has no block.
    if (brace < 0 || (semi >= 0 && semi < brace)) {
      i = semi < 0 ? css.length : semi + 1;
      continue;
    }
    let depth = 0,
      j = brace;
    for (; j < css.length; j++) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}' && --depth === 0) break;
    }
    if (/^@layer/i.test(css.slice(start, brace)))
      out += baseCss(css.slice(brace + 1, j));
    i = j + 1;
  }
}
// Where a stylesheet declares its variables for the whole page.
const ROOTISH = /^(:root|html|:host|:where\(\s*(:root|html)\s*\))$/i;

/** Tokens from CSS: the custom properties declared on :root (or html,
    :host, :where(:root)) outside media queries, with a trailing comment's
    type and description. Later declarations of the same name win, as in
    CSS. */
export function cssToTokens(css) {
  const s = baseCss(String(css || ''));
  const out = new Map();
  for (const block of s.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    // What's after an @import or @charset is the rule's selector.
    const selector = block[1]
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(';')
      .pop()
      .trim();
    if (!selector.split(',').some((x) => ROOTISH.test(x.trim()))) continue;
    const body = block[2];
    // The last declaration in a block may have no semicolon.
    const re =
      /(--[\w-]+)\s*:\s*([^;]*?)\s*(?:;|$)[ \t]*(?:\/\*\s*([\s\S]*?)\s*\*\/)?/g;
    let m;
    while ((m = re.exec(body))) {
      const [, name, raw, note] = m;
      const value = raw.replace(/\/\*[\s\S]*?\*\//g, '').trim();
      if (!value) continue;
      let type = null,
        description = '';
      if (note) {
        const [first, ...rest] = note.split(/\s+·\s+/);
        if (TOKEN_TYPES.includes(first.trim())) {
          type = first.trim();
          description = rest.join(' · ').trim();
        } else description = note.trim();
      }
      const t = cleanToken({
        name,
        value,
        type: type || typeOf(name, value),
        ...(description ? { description } : {}),
      });
      if (t) out.set(name, t);
    }
  }
  // Their dark mode, as tokensToCss writes it (the rule a data-theme
  // attribute picks; the @media one says the same).
  for (const block of String(css || '').matchAll(
    /:root\[data-theme=["']?dark["']?\]\s*\{([^{}]*)\}/g,
  ))
    for (const d of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]*?)\s*(?:;|$)/g)) {
      const t = out.get(d[1]);
      const dark = cleanValue(d[2].replace(/\/\*[\s\S]*?\*\//g, ''));
      if (t && dark && dark !== t.value) out.set(d[1], { ...t, dark });
    }
  return [...out.values()];
}

/** Tokens as a :root block, each with its type (and description) after it,
    and, for those with a dark value, the same in dark mode: when the
    screen is dark (unless the page says data-theme="light"), or when the
    page says data-theme="dark". */
export function tokensToCss(tokens, { comments = true } = {}) {
  const clean = cleanTokens(tokens);
  const lines = clean.map(
    (t) =>
      `  ${t.name}: ${t.value};` +
      (comments
        ? ` /* ${t.type}${t.description ? ' · ' + t.description : ''} */`
        : ''),
  );
  const dark = clean.filter((t) => t.dark);
  const css = `:root {\n${lines.join('\n')}\n}`;
  if (!dark.length) return css;
  const decls = (pad) =>
    dark.map((t) => `${pad}${t.name}: ${t.dark};`).join('\n');
  return `${css}\n@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n${decls('    ')}\n  }\n}\n:root[data-theme="dark"] {\n${decls('  ')}\n}`;
}

/* ---------- renamed tokens ---------- */

const RENAMED_RE =
  /<meta\s+name=["']fil-renamed["']\s+content=["']([^"']*)["']\s*\/?>\n?/i;
/** The tokens a system renamed, old name → new, so the pages that use an
    old name follow it (components.js syncPage). Kept in the system's
    <meta name="fil-renamed">. */
export function renamesOf(text) {
  const m = RENAMED_RE.exec(String(text || '').slice(0, 20000));
  const out = new Map();
  for (const pair of String(m?.[1] || '').split(/\s+/)) {
    const [from, to] = pair.split('=');
    if (
      /^--[\w-]{1,100}$/.test(from || '') &&
      /^--[\w-]{1,100}$/.test(to || '') &&
      from !== to
    )
      out.set(from, to);
  }
  return out;
}
/** Renames with `from` → `to` added: names that led to `from` lead to
    `to`, and `to` is a name of its own again. */
export function addRename(map, from, to) {
  const out = new Map();
  for (const [a, b] of map) if (a !== to) out.set(a, b === from ? to : b);
  if (from !== to) out.set(from, to);
  for (const [a, b] of out) if (a === b) out.delete(a);
  return out;
}
/** A system's text with `map` as its renames (none: no meta). Only the
    last 100 are kept. */
export function withRenames(text, map) {
  const s = String(text || '');
  const pairs = [...map].slice(-100).map(([a, b]) => `${a}=${b}`);
  const meta = pairs.length
    ? `<meta name="fil-renamed" content="${pairs.join(' ')}">\n`
    : '';
  if (RENAMED_RE.test(s)) return s.replace(RENAMED_RE, () => meta);
  if (!meta) return s;
  const at = /<meta\s+name=["']fil-system["'][^>]*>\n?/i.exec(s);
  if (at)
    return (
      s.slice(0, at.index + at[0].length) +
      (at[0].endsWith('\n') ? '' : '\n') +
      meta +
      s.slice(at.index + at[0].length)
    );
  return /<\/head>/i.test(s)
    ? s.replace(/<\/head>/i, () => meta + '</head>')
    : s;
}

/** Tokens merged: `next`'s replace `base`'s of the same name; the rest are
    added after. */
export const mergeTokens = (base, next) => {
  const out = new Map(base.map((t) => [t.name, t]));
  for (const t of next) out.set(t.name, { ...out.get(t.name), ...t });
  return [...out.values()];
};

/* ---------- W3C Design Tokens (DTCG) ---------- */

const dashed = (path) => '--' + path.join('-').replace(/[^\w-]+/g, '-');
/** A DTCG value as CSS: references become var(), colours their hex or CSS,
    dimensions value+unit, shadows and font lists their CSS. */
function dtcgValue(v, type) {
  if (typeof v === 'string')
    return v.replace(
      /\{([^{}]+)\}/g,
      (m, ref) => `var(${dashed(ref.trim().split('.'))})`,
    );
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v))
    return type === 'shadow'
      ? v.map((x) => dtcgValue(x, 'shadow')).join(', ')
      : v
          .map((x) => (/\s/.test(x) && !/^["']/.test(x) ? `'${x}'` : x))
          .join(', ');
  if (v && typeof v === 'object') {
    if ('hex' in v || 'components' in v) {
      if (v.hex)
        return v.alpha != null && v.alpha < 1
          ? `${v.hex}${Math.round(v.alpha * 255)
              .toString(16)
              .padStart(2, '0')}`
          : v.hex;
      const c = (v.components || []).map((x) => Math.round(x * 255));
      return v.colorSpace === 'srgb' && c.length === 3
        ? `rgb(${c.join(' ')}${v.alpha != null && v.alpha < 1 ? ` / ${v.alpha}` : ''})`
        : '';
    }
    if ('value' in v && 'unit' in v) return `${v.value}${v.unit}`;
    if (type === 'shadow' || 'offsetX' in v)
      return [
        v.inset ? 'inset' : '',
        dtcgValue(v.offsetX ?? 0),
        dtcgValue(v.offsetY ?? 0),
        dtcgValue(v.blur ?? 0),
        dtcgValue(v.spread ?? 0),
        dtcgValue(v.color ?? '#000'),
      ]
        .filter(Boolean)
        .join(' ');
    if ('duration' in v) return dtcgValue(v.duration);
  }
  return '';
}
const TYPO_KEYS = {
  fontFamily: 'family',
  fontSize: 'size',
  fontWeight: 'weight',
  lineHeight: 'line-height',
  letterSpacing: 'letter-spacing',
};
const FROM_DTCG = {
  color: 'color',
  dimension: 'dimension',
  fontFamily: 'fontFamily',
  fontWeight: 'fontWeight',
  number: 'number',
  shadow: 'shadow',
  duration: 'duration',
};

/** Tokens from a W3C Design Tokens (DTCG) file: nested groups name them
    (color.brand.500 → --color-brand-500), a group's $type passes down, and
    a typography token becomes one variable per part. Returns the tokens and
    what was skipped. */
export function dtcgImport(json) {
  const tokens = [],
    skipped = [];
  const keep = (t, path) => {
    const ok = cleanToken(t);
    if (ok) tokens.push(ok);
    else skipped.push(path.join('.'));
  };
  const walk = (node, path, inherited) => {
    if (!node || typeof node !== 'object' || path.length > 24) return;
    const type = node.$type || inherited;
    if ('$value' in node) {
      if (
        type === 'typography' &&
        node.$value &&
        typeof node.$value === 'object'
      ) {
        // A text style, whatever group it's in: --text-<style>-<part>.
        const style =
          /^(text|typography|type|fonts?|text-?styles?)$/i.test(path[0]) &&
          path.length > 1
            ? path.slice(1)
            : path;
        const name = '--text-' + dashed(style).slice(2);
        for (const [k, part] of Object.entries(TYPO_KEYS))
          if (node.$value[k] != null) {
            let value = dtcgValue(
              node.$value[k],
              k === 'fontFamily' ? 'fontFamily' : undefined,
            );
            if (
              (k === 'fontSize' || k === 'letterSpacing') &&
              /^-?\d*\.?\d+$/.test(value) &&
              value !== '0'
            )
              value += 'px';
            if (value)
              keep(
                {
                  name: `${name}-${part}`,
                  value,
                  type: typeOf(`${name}-${part}`, value),
                },
                [...path, k],
              );
          }
      } else {
        const name = dashed(path);
        const value = dtcgValue(node.$value, type);
        // Its dark mode, as dtcgExport writes it.
        const dark = node.$extensions?.['fil.modes']?.dark;
        if (value)
          keep(
            {
              name,
              value,
              type: FROM_DTCG[type] || typeOf(name, value),
              ...(node.$description
                ? { description: String(node.$description) }
                : {}),
              ...(dark != null ? { dark: dtcgValue(dark, type) } : {}),
            },
            path,
          );
        else skipped.push(path.join('.'));
      }
    }
    // A token can be a group too (--a and --a-b), as our own files write.
    for (const [k, v] of Object.entries(node))
      if (!k.startsWith('$')) walk(v, [...path, k], type);
  };
  walk(json, [], undefined);
  return { tokens, skipped };
}

/** Tokens as a W3C Design Tokens (DTCG) file: names' dashes become groups
    where that's unambiguous, var() references become {references}. */
export function dtcgExport(tokens) {
  const root = {};
  const byName = new Set(tokens.map((t) => t.name));
  for (const t of tokens) {
    const path = t.name.replace(/^--/, '').split('-');
    let at = root;
    // A name that's also a group (--color-brand and --color-brand-500)
    // keeps its last two parts together.
    const cut =
      path.length > 1 && byName.has('--' + path.slice(0, -1).join('-'))
        ? path.length - 2
        : path.length - 1;
    const groups = path.slice(0, cut),
      leaf = path.slice(cut).join('-');
    for (const g of groups) at = at[g] ||= {};
    const value = String(t.value).replace(/var\((--[\w-]+)\)/g, (m, n) =>
      byName.has(n) ? `{${n.replace(/^--/, '').split('-').join('.')}}` : m,
    );
    at[leaf] = {
      $value: value,
      ...(t.type && t.type !== 'other' ? { $type: t.type } : {}),
      ...(t.description ? { $description: t.description } : {}),
      ...(t.dark ? { $extensions: { 'fil.modes': { dark: t.dark } } } : {}),
    };
  }
  return root;
}

/** Tokens from a Tokens Studio (Figma Tokens) file: its sets flattened,
    `value`/`type` as DTCG's $value/$type. */
export function tokensStudioImport(json) {
  const toDtcg = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 24)
      return node;
    if ('value' in node && ('type' in node || typeof node.value !== 'object')) {
      const type =
        {
          borderRadius: 'dimension',
          spacing: 'dimension',
          sizing: 'dimension',
          fontSizes: 'dimension',
          letterSpacing: 'dimension',
          lineHeights: 'number',
          fontFamilies: 'fontFamily',
          fontWeights: 'fontWeight',
          boxShadow: 'shadow',
          color: 'color',
          typography: 'typography',
        }[node.type] || node.type;
      let value = node.value;
      if (type === 'shadow' && value && typeof value === 'object') {
        const one = (s) => ({
          offsetX: px(s.x),
          offsetY: px(s.y),
          blur: px(s.blur),
          spread: px(s.spread),
          color: s.color,
          inset: s.type === 'innerShadow',
        });
        value = Array.isArray(value) ? value.map(one) : one(value);
      }
      if (type === 'dimension' && /^-?\d*\.?\d+$/.test(String(value)))
        value = `${value}px`;
      return {
        $value: value,
        ...(type ? { $type: type } : {}),
        ...(node.description ? { $description: node.description } : {}),
      };
    }
    const out = {};
    for (const [k, v] of Object.entries(node))
      if (!k.startsWith('$')) out[k] = toDtcg(v, depth + 1);
    return out;
  };
  const px = (v) => (/^-?\d*\.?\d+$/.test(String(v ?? 0)) ? `${v ?? 0}px` : v);
  // A file of sets (global, light, dark…) says so in its $metadata or
  // $themes, or names them as paths: their tokens, flattened in order,
  // a dark set left out when there's another.
  const entries = Object.entries(json || {}).filter(
    ([k]) => !k.startsWith('$'),
  );
  const order = json?.$metadata?.tokenSetOrder;
  let sets = Array.isArray(order)
    ? order
        .filter((k) => json[k] && typeof json[k] === 'object')
        .map((k) => [k, json[k]])
    : json?.$themes || entries.some(([k]) => k.includes('/'))
      ? entries
      : null;
  if (sets) {
    const light = sets.filter(([k]) => !/dark/i.test(k));
    if (light.length) sets = light;
  }
  const merge = (into, from, depth = 0) => {
    for (const [k, v] of Object.entries(from || {}))
      if (
        depth < 24 &&
        v &&
        typeof v === 'object' &&
        !('$value' in v) &&
        into[k] &&
        typeof into[k] === 'object' &&
        !('$value' in into[k])
      )
        merge(into[k], v, depth + 1);
      else into[k] = v;
    return into;
  };
  const merged = {};
  for (const [, set] of sets || [[null, json]]) merge(merged, toDtcg(set));
  return dtcgImport(merged);
}

/** Tokens from any file the person picks: DTCG or Tokens Studio JSON, or
    CSS custom properties. `kind` says which it was read as. */
export function readTokenFile(name, text) {
  const s = String(text || '').trim();
  if (/\.json$/i.test(name) || /^[{[]/.test(s)) {
    let json;
    try {
      json = JSON.parse(s);
    } catch {
      throw new Error('That JSON file couldn’t be read.');
    }
    if (json?.fil === 'design-system' && Array.isArray(json.tokens))
      return {
        kind: 'Fil design system',
        tokens: cleanTokens(json.tokens),
        skipped: [],
      };
    const hasDollar = s.includes('"$value"');
    try {
      const r = hasDollar ? dtcgImport(json) : tokensStudioImport(json);
      return {
        kind: hasDollar ? 'Design Tokens (DTCG)' : 'Tokens Studio',
        ...r,
      };
    } catch {
      throw new Error(
        'That tokens file couldn’t be read: it may be nested too deeply.',
      );
    }
  }
  const tokens = cssToTokens(s);
  return { kind: 'CSS variables', tokens, skipped: [] };
}

/* ---------- writing a system ---------- */

/** The tokens a blank system starts with: a neutral palette, a type scale,
    spacing, radius and elevation, named as systems made here are. */
export const STARTER_TOKENS = [
  { name: '--color-ink', value: '#16161a', type: 'color', description: 'Text' },
  {
    name: '--color-muted',
    value: '#6b6b76',
    type: 'color',
    description: 'Secondary text',
  },
  {
    name: '--color-surface',
    value: '#ffffff',
    type: 'color',
    description: 'Page background',
  },
  {
    name: '--color-raised',
    value: '#f4f4f6',
    type: 'color',
    description: 'Cards and fields',
  },
  {
    name: '--color-line',
    value: '#e3e3e8',
    type: 'color',
    description: 'Borders',
  },
  {
    name: '--color-brand',
    value: '#4f46e5',
    type: 'color',
    description: 'Primary actions',
  },
  {
    name: '--color-on-brand',
    value: '#ffffff',
    type: 'color',
    description: 'Text on brand',
  },
  {
    name: '--font-heading',
    value: "'Inter', system-ui, sans-serif",
    type: 'fontFamily',
  },
  {
    name: '--font-body',
    value: "'Inter', system-ui, sans-serif",
    type: 'fontFamily',
  },
  {
    name: '--text-h1-family',
    value: 'var(--font-heading)',
    type: 'fontFamily',
  },
  { name: '--text-h1-size', value: '56px', type: 'dimension' },
  { name: '--text-h1-weight', value: '700', type: 'fontWeight' },
  { name: '--text-h1-line-height', value: '1.05', type: 'number' },
  { name: '--text-h1-letter-spacing', value: '-0.02em', type: 'dimension' },
  {
    name: '--text-h2-family',
    value: 'var(--font-heading)',
    type: 'fontFamily',
  },
  { name: '--text-h2-size', value: '36px', type: 'dimension' },
  { name: '--text-h2-weight', value: '650', type: 'fontWeight' },
  { name: '--text-h2-line-height', value: '1.15', type: 'number' },
  { name: '--text-body-family', value: 'var(--font-body)', type: 'fontFamily' },
  { name: '--text-body-size', value: '16px', type: 'dimension' },
  { name: '--text-body-weight', value: '400', type: 'fontWeight' },
  { name: '--text-body-line-height', value: '1.6', type: 'number' },
  { name: '--space-2', value: '8px', type: 'dimension' },
  { name: '--space-4', value: '16px', type: 'dimension' },
  { name: '--space-8', value: '32px', type: 'dimension' },
  { name: '--space-16', value: '64px', type: 'dimension' },
  { name: '--radius-sm', value: '8px', type: 'dimension' },
  { name: '--radius-md', value: '14px', type: 'dimension' },
  { name: '--radius-pill', value: '999px', type: 'dimension' },
  {
    name: '--shadow-card',
    value: '0 1px 2px rgba(0, 0, 0, 0.06), 0 8px 24px rgba(0, 0, 0, 0.08)',
    type: 'shadow',
  },
];
export const STARTER_FONTS = [
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
];

/** `tokens` with what a system made from a page should have and it
    doesn't yet: text styles (each a family, size, weight, line height and
    letter spacing: --text-h1-size…), a spacing scale and a radius scale,
    in the page's own fonts and around its own radius. Tokens it has stay
    as they are; nothing is added to a group it already has a scale in. */
export function seedScales(tokens) {
  const list = cleanTokens(tokens);
  const has = (re) => list.some((t) => re.test(t.name));
  const add = [];
  const fonts = list.filter(
    (t) => t.type === 'fontFamily' && !/^--text-/.test(t.name),
  );
  const font = (re) => fonts.find((t) => re.test(t.name)) || null;
  const head =
    font(/head|display|title|serif/) || font(/body|sans|text|base/) || fonts[0];
  const body = font(/body|sans|text|base/) || fonts[0];
  if (!has(/^--text-[\w-]+-size$/)) {
    const fam = (t) => (t ? `var(${t.name})` : 'inherit');
    for (const [style, f, size, weight, lh, ls] of [
      ['h1', head, '56px', '700', '1.05', '-0.02em'],
      ['h2', head, '36px', '650', '1.15', '-0.01em'],
      ['h3', head, '24px', '600', '1.25', '0'],
      ['body', body, '16px', '400', '1.6', '0'],
      ['small', body, '14px', '400', '1.5', '0'],
    ])
      add.push(
        { name: `--text-${style}-family`, value: fam(f), type: 'fontFamily' },
        { name: `--text-${style}-size`, value: size, type: 'dimension' },
        { name: `--text-${style}-weight`, value: weight, type: 'fontWeight' },
        { name: `--text-${style}-line-height`, value: lh, type: 'number' },
        {
          name: `--text-${style}-letter-spacing`,
          value: ls,
          type: 'dimension',
        },
      );
  }
  if (!has(/^--(space|spacing)-/))
    for (const [n, v] of [
      ['1', 4],
      ['2', 8],
      ['3', 12],
      ['4', 16],
      ['6', 24],
      ['8', 32],
      ['12', 48],
      ['16', 64],
    ])
      add.push({ name: `--space-${n}`, value: `${v}px`, type: 'dimension' });
  // A radius scale around the one it has (its md, or its only one).
  const radii = list.filter((t) => /^--radius(-|$)/.test(t.name));
  const base =
    parseFloat(
      radii.find((t) => t.name === '--radius-md')?.value ??
        (radii.length === 1 ? radii[0].value : ''),
    ) || 12;
  if (radii.length <= 1)
    for (const [n, v] of [
      ['sm', Math.round(base / 2)],
      ['md', base],
      ['lg', Math.round(base * 0.8) * 2],
      ['pill', 999],
    ])
      if (
        !radii.some((t) => t.name === `--radius-${n}`) &&
        !(radii.length === 1 && n === 'md')
      )
        add.push({ name: `--radius-${n}`, value: `${v}px`, type: 'dimension' });
  return add.length ? [...list, ...add] : list;
}

const GUIDE_CSS = `
html{background:#f6f6f4}
body{margin:0;font-family:var(--font-body,system-ui,sans-serif);color:#1b1b1d;-webkit-font-smoothing:antialiased}
.fil-guide{max-width:1120px;margin:0 auto;padding:64px 48px 96px;display:grid;gap:56px}
.fil-guide>header h1{margin:0;font:600 40px/1.1 var(--font-heading,var(--font-body,system-ui));letter-spacing:-.02em}
.fil-guide>header p{margin:8px 0 0;color:#6b6b70;font-size:15px}
.fil-guide h2{margin:0 0 16px;font:600 13px/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#8a8a90}
.fil-swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.fil-swatch{border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 0 0 1px #0000000f}
.fil-swatch i{display:block;height:72px}
.fil-swatch b,.fil-swatch small{display:block;padding:0 12px;font:500 12px/1.5 system-ui,sans-serif}
.fil-swatch b{padding-top:10px}
.fil-swatch small{padding-bottom:10px;color:#8a8a90}
.fil-type{display:grid;gap:18px}
.fil-type div{display:grid;grid-template-columns:160px 1fr;align-items:baseline;gap:24px}
.fil-type small{font:500 12px/1.4 system-ui,sans-serif;color:#8a8a90}
.fil-tokens{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px 24px;font:12px/1.6 ui-monospace,monospace;color:#56565c}
.fil-components{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:20px}
.fil-cell{display:grid;align-content:start;gap:14px;min-width:0;padding:20px;border-radius:16px;background:#fff;box-shadow:0 0 0 1px #0000000f;overflow-x:auto}
.fil-cell:has(>:is(nav,header,footer,section)){grid-column:1/-1}
.fil-cell>small{font:500 12px/1 system-ui,sans-serif;color:#8a8a90}
`;

/** The style guide sections made from the tokens (regenerated when they
    change; marked data-fil-gen). */
function guideSections(tokens) {
  return Object.entries(guideParts(tokens))
    .map(
      ([k, inner]) =>
        `<section data-fil-gen="${k}" data-name="${{ colours: 'Colours', type: 'Type', tokens: 'Tokens' }[k]}">${inner}</section>`,
    )
    .join('\n');
}
/** The inside of each generated style guide section, by its key
    (colours, type, tokens), for those the tokens have. */
export function guideParts(tokens) {
  tokens = cleanTokens(tokens);
  const colours = tokens.filter((t) => t.type === 'color');
  // Each font once, named by every token that is it (not the text
  // styles' own families, which the type ramp shows).
  const families = [
    ...tokens
      .filter((t) => t.type === 'fontFamily' && !/^--text-/.test(t.name))
      .reduce(
        (m, t) => m.set(t.value, [...(m.get(t.value) || []), t]),
        new Map(),
      )
      .values(),
  ].map((ts) => ({
    ...ts[0],
    label: ts.map((t) => t.name.replace(/^--/, '')).join(' · '),
  }));
  const texts = [
    ...new Set(
      tokens
        .map(
          (t) =>
            /^--text-([\w]+(?:-[\w]+)*?)-(family|size|weight|line-height|letter-spacing)$/.exec(
              t.name,
            )?.[1],
        )
        .filter(Boolean),
    ),
  ];
  const rest = tokens.filter(
    (t) =>
      !['color', 'fontFamily'].includes(t.type) && !/^--text-/.test(t.name),
  );
  const parts = {};
  if (colours.length)
    parts.colours = `<h2>Colours</h2><div class="fil-swatches">${colours
      .map(
        (t) =>
          `<div class="fil-swatch"><i style="background:var(${t.name})"></i><b>${escapeHtml(t.name.replace(/^--/, ''))}</b><small>${escapeHtml(t.value)}</small></div>`,
      )
      .join('')}</div>`;
  if (families.length || texts.length)
    parts.type = `<h2>Type</h2><div class="fil-type">${[
      ...texts.map((n) => {
        const v = (p) =>
          tokens.some((t) => t.name === `--text-${n}-${p}`)
            ? `var(--text-${n}-${p})`
            : null;
        const style = [
          ['font-family', v('family')],
          ['font-size', v('size')],
          ['font-weight', v('weight')],
          ['line-height', v('line-height')],
          ['letter-spacing', v('letter-spacing')],
        ]
          .filter(([, x]) => x)
          .map(([k, x]) => `${k}:${x}`)
          .join(';');
        return `<div><small>${escapeHtml(n)}</small><span style="${style}">The quick brown fox</span></div>`;
      }),
      ...families.map(
        (t) =>
          `<div><small>${escapeHtml(t.label)}</small><span style="font-family:var(${t.name});font-size:28px">Aa Bb Cc 123</span></div>`,
      ),
    ].join('')}</div>`;
  if (rest.length)
    parts.tokens = `<h2>Tokens</h2><div class="fil-tokens">${rest.map((t) => `<span>${escapeHtml(t.name)}: ${escapeHtml(t.value)}</span>`).join('')}</div>`;
  return parts;
}
/** A component's cell in the style guide: its main, named, and its
    variants after it, each with its name above it; and, for one brought
    in from a library, where it came from (`from`). */
export const cellOf = (c) => {
  const variants = (c.variants || []).filter(
    (v) => v?.markup && variantName(v.name),
  );
  const label = (n) => `<small data-fil-label>${escapeHtml(n)}</small>\n`;
  const inner = variants.length
    ? label('Default') +
      asVariant(cleanMarkup(c.markup), null) +
      variants
        .map(
          (v) =>
            '\n' +
            label(variantName(v.name)) +
            asVariant(cleanMarkup(v.markup), v.name),
        )
        .join('')
    : cleanMarkup(c.markup);
  const from = c.from ? ` data-fil-from="${escapeAttr(c.from)}"` : '';
  return `<div class="fil-cell" data-fil-main="${escapeAttr(c.key)}" data-fil-name="${escapeAttr(c.name)}" data-name="${escapeAttr(c.name)}"${from}>\n${inner}\n</div>`;
};

/** A system's file from its parts. `fonts` are stylesheet links (Google
    Fonts) its type needs. */
export function buildSystem({
  name = 'Design system',
  description = '',
  tokens = [],
  components = [],
  fonts = [],
  faces = [],
}) {
  const links = [
    ...[...new Set(fonts)]
      .filter((f) => /^https:\/\/fonts\.googleapis\.com\//.test(f))
      .map((f) => `<link rel="stylesheet" href="${escapeAttr(f)}">`),
    // The workspace's own fonts its tokens name (fontFaces), carried to
    // every page that uses it.
    ...faces
      .filter(
        (f) =>
          f?.name && /^\s*@font-face\s*\{/.test(f.css) && !/<\//.test(f.css),
      )
      .map(
        (f) => `<style data-fil-font="${escapeAttr(f.name)}">${f.css}</style>`,
      ),
  ].join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="fil-system" content="1">
<title>${escapeHtml(name)}</title>
${links}
<style data-fil-tokens>
${tokensToCss(tokens)}
</style>
<style data-fil-guide>${GUIDE_CSS}</style>
${components.map((c) => `<style data-fil-css="${escapeAttr(c.key)}">\n${cleanCss(c.css)}\n</style>`).join('\n')}
</head>
<body>
<main class="fil-guide" data-name="Style guide">
<header><h1>${escapeHtml(name)}</h1>${description ? `<p>${escapeHtml(description)}</p>` : ''}</header>
${guideSections(tokens)}
<section data-fil-gen="components" data-name="Components"${components.length ? '' : ' hidden'}><h2>Components</h2><div class="fil-components" data-name="Mains">
${components.map(cellOf).join('\n')}
</div></section>
</main>
</body>
</html>
`;
}

/** A system's file with component `c` ({key, name, markup, css}) in it:
    its CSS in the head and its main in the style guide's Components,
    replacing one with the same key. */
export function withComponent(text, c) {
  let s = String(text || '');
  const key = escapeAttr(c.key);
  const css = `<style data-fil-css="${key}">\n${cleanCss(c.css)}\n</style>`;
  const cell = cellOf(c);
  const cssRe = new RegExp(
    `<style\\b[^>]*data-fil-css="${c.key}"[^>]*>[\\s\\S]*?<\\/style>`,
    'i',
  );
  s = cssRe.test(s)
    ? s.replace(cssRe, () => css)
    : s.replace(/<\/head>/i, () => `${css}\n</head>`);
  const open = new RegExp(
    `<div\\b[^>]*data-fil-main="${c.key}"[^>]*>`,
    'i',
  ).exec(s);
  const inner = open && balanced(s, open.index + open[0].length, 'div');
  if (inner != null) {
    const close = /<\/div\s*>/iy;
    close.lastIndex = open.index + open[0].length + inner.length;
    const m = close.exec(s);
    if (m) return s.slice(0, open.index) + cell + s.slice(close.lastIndex);
  }
  s = s.replace(
    /(<section data-fil-gen="components"[^>]*?)\s+hidden(?=[\s>])/,
    '$1',
  );
  const grid = /<div class="fil-components"[^>]*>/.exec(s);
  if (grid)
    return (
      s.slice(0, grid.index + grid[0].length) +
      '\n' +
      cell +
      s.slice(grid.index + grid[0].length)
    );
  const section = `<section data-fil-gen="components" data-name="Components"><h2>Components</h2><div class="fil-components" data-name="Mains">\n${cell}\n</div></section>\n`;
  return /<\/main>/i.test(s)
    ? s.replace(/<\/main>/i, () => section + '</main>')
    : s.replace(/<\/body>/i, () => section + '</body>');
}

/** System `text` without main component `key`: its cell and its CSS (a
    component made, then undone). Anything else stays as it is. */
export function withoutComponent(text, key) {
  let s = String(text || '');
  const k = String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  s = s.replace(
    new RegExp(
      `\\s*<style\\b[^>]*data-fil-css="${k}"[^>]*>[\\s\\S]*?<\\/style>`,
      'i',
    ),
    '',
  );
  const open = new RegExp(`<div\\b[^>]*data-fil-main="${k}"[^>]*>`, 'i').exec(
    s,
  );
  const inner = open && balanced(s, open.index + open[0].length, 'div');
  if (inner == null) return s;
  const close = /<\/div\s*>/iy;
  close.lastIndex = open.index + open[0].length + inner.length;
  const m = close.exec(s);
  if (!m) return s;
  // (The line it was on goes with it.)
  const from = s.lastIndexOf('\n', open.index - 1);
  const start =
    from >= 0 && !s.slice(from + 1, open.index).trim() ? from : open.index;
  return s.slice(0, start) + s.slice(close.lastIndex);
}

/** A system's name, from its file's title. */
export const systemName = (text) =>
  /<title>([^<]*)<\/title>/i
    .exec(String(text || ''))?.[1]
    ?.trim()
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<') || 'Design system';

/** `text` (a system or a page) with `tokens` as its tokens block: replaced
    where it has one, else added at the end of its head, before the
    Design tab's own stylesheet so breakpoint edits still win. `system`
    names the system node it came from (data-system). */
export function withTokens(text, tokens, { system } = {}) {
  const s = String(text || '');
  const attrs = `data-fil-tokens${system ? ` data-system="${escapeAttr(system)}"` : ''}`;
  const block = `<style ${attrs}>\n${tokensToCss(tokens)}\n</style>`;
  if (TOKENS_RE.test(s))
    return s.replace(
      /<style\b[^>]*\bdata-fil-tokens\b[^>]*>[\s\S]*?<\/style>/i,
      block,
    );
  const design = /<style\b[^>]*\bdata-fil-design\b/i.exec(s);
  if (design)
    return s.slice(0, design.index) + block + '\n' + s.slice(design.index);
  return /<\/head>/i.test(s)
    ? s.replace(/<\/head>/i, `${block}\n</head>`)
    : block + '\n' + s;
}

/** A system's file with its token guide regenerated from `tokens` (after
    the tokens changed), components and everything else kept. */
export function withGuide(text, tokens) {
  const s = withTokens(text, tokens);
  const gen =
    /<section data-fil-gen="(colours|type|tokens)"[^>]*>[\s\S]*?<\/section>\s*/g;
  const fresh = guideSections(tokens);
  const cleaned = s.replace(gen, '');
  const at = cleaned.search(/<section data-fil-gen="components"[\s>]/);
  if (at < 0) return cleaned;
  return cleaned.slice(0, at) + (fresh ? fresh + '\n' : '') + cleaned.slice(at);
}

/** A system as the model reads it when a page is made or edited with it:
    its tokens and components, without the style guide or scripts, at most
    `max` characters. */
export function composeSystem(text, max = 60000) {
  const s = String(text || '');
  const tokens = tokensOf(s);
  const comps = componentsOf(s);
  const parts = [
    `Design system: ${systemName(s)}`,
    tokens.length
      ? `Tokens (use these variables instead of raw values):\n${tokensToCss(tokens, { comments: false })}`
      : '',
    ...comps.map((c) => {
      const vs = (c.variants || []).filter((v) => !isStateVariant(v.name));
      return (
        `Component "${c.name}" (key ${c.key}). Put an instance in a page as its markup, with class fc-${c.key} on the root, data-fil-component="${c.key}", and its CSS once in <style data-fil-components>:\n<markup>\n${c.markup}\n</markup>\n<css>\n${c.css}\n</css>` +
        vs
          .map(
            (v) =>
              `\nIts variant "${v.name}": an instance shows it as this markup (data-fil-variant="${v.name}" on its root):\n<markup>\n${v.markup}\n</markup>`,
          )
          .join('')
      );
    }),
  ].filter(Boolean);
  const out = parts
    .join('\n\n')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  return out.length > max ? out.slice(0, max - 1) + '…' : out;
}

/** The design system a page already has, read from it for free: the CSS
    variables its own stylesheets declare on :root, the Google Fonts it
    loads, and its fonts' families as tokens when it names them. */
export function systemFromPage(text, name = 'Design system') {
  const s = String(text || '');
  const css = [
    ...s.matchAll(
      /<style\b(?![^>]*data-fil-(?:design|tokens|guide|font))[^>]*>([\s\S]*?)<\/style>/gi,
    ),
  ]
    .map((m) => m[1])
    .join('\n');
  let tokens = cssToTokens(css);
  // A page with its fonts written out, not as variables: they become
  // tokens too, so the system names them.
  if (!tokens.some((t) => t.type === 'fontFamily')) {
    const fams = [
      ...new Set(
        [...css.matchAll(/font-family\s*:\s*([^;}]+)/gi)]
          .map((m) => m[1].trim())
          .filter((f) => !/^var\(/.test(f)),
      ),
    ];
    if (fams[0])
      tokens = [
        ...tokens,
        { name: '--font-body', value: fams[0], type: 'fontFamily' },
      ];
    if (fams[1])
      tokens = [
        ...tokens,
        { name: '--font-heading', value: fams[1], type: 'fontFamily' },
      ];
  }
  // With text styles and spacing and radius scales to build with.
  return {
    name,
    tokens: tokens.length ? seedScales(tokens) : tokens,
    components: [],
    fonts: fontLinks(s),
    faces: fontFaces(s),
  };
}

const GENERIC = {
  'system-ui': 'System UI',
  'sans-serif': 'Sans-serif',
  serif: 'Serif',
  monospace: 'Monospace',
  'ui-sans-serif': 'System UI',
  'ui-serif': 'Serif',
  'ui-monospace': 'Monospace',
  'ui-rounded': 'System UI rounded',
  '-apple-system': 'System UI',
  blinkmacsystemfont: 'System UI',
  cursive: 'Cursive',
};
/** A font stack's first family, as it's called: "Inter Tight". */
const familyName = (stack) => {
  const first = String(stack || '')
    .split(',')[0]
    .trim()
    .replace(/^["']|["']$/g, '');
  return GENERIC[first.toLowerCase()] || first;
};

/** A colour's red, green and blue (0–255) from hex, rgb() or hsl(); null
    for others (oklch, a name). */
export function rgbOf(value) {
  const v = String(value || '')
    .trim()
    .toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    const h =
      m[1].length < 6
        ? [...m[1].slice(0, 3)].map((c) => c + c).join('')
        : m[1].slice(0, 6);
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  m = /^rgba?\(\s*([\d.]+)%?[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?/.exec(v);
  if (m) return [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)));
  m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(v);
  if (m) {
    const [h, sat, l] = [
      Number(m[1]) / 360,
      Number(m[2]) / 100,
      Number(m[3]) / 100,
    ];
    const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat,
      p = 2 * l - q;
    const f = (t) => {
      t = (t + 1) % 1;
      return t < 1 / 6
        ? p + (q - p) * 6 * t
        : t < 1 / 2
          ? q
          : t < 2 / 3
            ? p + (q - p) * (2 / 3 - t) * 6
            : p;
    };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((x) => Math.round(x * 255));
  }
  return null;
}
/** Relative luminance (0 black to 1 white). */
const lum = ([r, g, b]) => {
  const c = (x) =>
    (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
/** A colour's hue in degrees, and how coloured it is (0 grey to 1). */
const hueOf = ([r, g, b]) => {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  if (!d) return { hue: 0, chroma: 0 };
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return { hue: (h * 60 + 360) % 360, chroma: d / 255 };
};
// The text styles a card's ladder shows, at most, largest first.
const LADDER = 4;
/** The colours of a system's `palette` (systemLook's) that a card has
    room for, `max` with its "+N", and the rest: every hue stays, and the
    greys closest to a neighbour go first. */
export function paletteShown(palette, max) {
  if (palette.length <= max) return { shown: palette, rest: [] };
  const keep = [...palette];
  const out = [];
  while (keep.length > max - 1) {
    const greys = keep.filter((c) => c.grey);
    let drop = null;
    if (greys.length > 1) {
      // The grey nearest in lightness to the next one (greys run light
      // to dark), keeping the lightest and darkest.
      let best = Infinity;
      for (let i = 1; i < greys.length - 1; i++) {
        const d = Math.min(
          Math.abs(greys[i].l - greys[i - 1].l),
          Math.abs(greys[i].l - greys[i + 1].l),
        );
        if (d < best) [best, drop] = [d, greys[i]];
      }
      if (!drop && greys.length) drop = greys[greys.length - 1];
    }
    // Hues alone past the room: the last of them.
    if (!drop) drop = keep[keep.length - 1];
    keep.splice(keep.indexOf(drop), 1);
    out.push(drop);
  }
  return { shown: keep, rest: palette.filter((c) => out.includes(c)) };
}
/** A size as pixels: the largest a clamp() or min()/max() allows, rem and
    em at 16px; null when there's none. */
const pxOf = (v) => {
  const all = [...String(v || '').matchAll(/(-?\d*\.?\d+)(px|rem|em)\b/g)].map(
    (m) => Number(m[1]) * (m[2] === 'px' ? 1 : 16),
  );
  return all.length ? Math.max(...all) : null;
};

/** What a system's card shows, from its `tokens`: the variables that
    play each part (its page, text, headings, accent…), its fonts with
    their weights, its colours and how many text styles it has. Names
    follow the studio's (--color-bg, --font-heading, --text-h1-weight),
    with the usual others. */
export function systemLook(tokens) {
  const by = new Map(tokens.map((t) => [t.name, t.value]));
  // A value with the variables in it worked out (nothing, for variables
  // that lead back to themselves).
  const resolve = (v, depth = 0) => {
    if (depth > 8) return '';
    // Innermost first, so a fallback that's a variable works out too.
    let out = String(v ?? '');
    for (let pass = 0; pass < 8 && /var\(/.test(out); pass++) {
      const next = out.replace(
        /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g,
        (_, n, fb) =>
          by.has(n) ? resolve(by.get(n), depth + 1) : (fb ?? '').trim(),
      );
      if (next === out) break;
      out = next;
    }
    return /var\(/.test(out) ? '' : out;
  };
  const first = (...names) => names.find((n) => by.has(n)) || null;
  const role = {
    bg: first(
      '--color-bg',
      '--color-background',
      '--color-page',
      '--color-canvas',
      '--color-base',
    ),
    heading: first(
      '--color-heading',
      '--color-title',
      '--color-text',
      '--color-ink',
      '--color-fg',
      '--color-foreground',
    ),
    text: first(
      '--color-text',
      '--color-body',
      '--color-ink',
      '--color-fg',
      '--color-foreground',
    ),
    muted: first(
      '--color-muted',
      '--color-text-muted',
      '--color-subtle',
      '--color-secondary-text',
    ),
    accent: first('--color-accent', '--color-brand', '--color-primary'),
  };
  const headFont = first(
    '--font-heading',
    '--font-display',
    '--text-display-family',
    '--text-h1-family',
    '--font-serif',
    '--font-sans',
    '--font-body',
  );
  const bodyFont = first(
    '--font-body',
    '--font-text',
    '--text-body-family',
    '--font-sans',
    '--font-heading',
  );
  const weight = (...names) => resolve(by.get(first(...names)) || '') || null;
  const fonts = [];
  if (headFont)
    fonts.push({
      v: headFont,
      role: 'Headings',
      weight: weight(
        '--text-display-weight',
        '--text-h1-weight',
        '--text-h2-weight',
        '--font-weight-heading',
      ),
    });
  if (
    bodyFont &&
    (!headFont ||
      familyName(resolve(by.get(bodyFont))) !==
        familyName(resolve(by.get(headFont))))
  )
    fonts.push({
      v: bodyFont,
      role: 'Body',
      weight: weight(
        '--text-body-weight',
        '--font-weight-body',
        '--font-weight-regular',
      ),
    });
  else if (fonts.length) fonts[0].role = 'Headings and body';
  // Its colours, a variable naming another colour among them.
  const colours = tokens.filter(
    (t) =>
      t.type === 'color' ||
      (/^--colou?r-/.test(t.name) && COLOR_RE.test(resolve(t.value).trim())),
  );
  const styles = new Set(
    tokens
      .map(
        (t) =>
          /^--text-([\w-]+?)-(family|size|weight|line-height|letter-spacing)$/.exec(
            t.name,
          )?.[1],
      )
      .filter(Boolean),
  );
  // The colours' bar rounded as the system rounds small things, never
  // past 10px.
  const r = pxOf(
    resolve(
      by.get(
        first('--radius-sm', '--radius-md', '--radius', '--radius-base'),
      ) || '',
    ),
  );
  // The colours in an order that reads as a palette: the accent, then
  // greys light to dark, then the others round the colour wheel (the
  // page colour is the card itself, so it's left out).
  const known = colours.map((t, i) => {
    const rgb = rgbOf(resolve(t.value));
    return {
      t,
      i,
      rgb,
      ...(rgb ? hueOf(rgb) : { hue: 0, chroma: 1 }),
      l: rgb ? lum(rgb) : 0.5,
    };
  });
  const greys = known
    .filter((c) => c.rgb && c.chroma < 0.12)
    .sort((a, b) => b.l - a.l);
  const hues = known
    .filter((c) => !greys.includes(c))
    .sort((a, b) =>
      a.rgb && b.rgb ? a.hue - b.hue : a.rgb ? -1 : b.rgb ? 1 : a.i - b.i,
    );
  const palette = [...greys, ...hues]
    .filter((c) => c.t.name !== role.bg)
    .sort((a, b) => (b.t.name === role.accent) - (a.t.name === role.accent))
    .map((c) => ({ ...c.t, grey: greys.includes(c), l: c.l, same: [c.t.name] }))
    // The same colour under two names (surface and on-accent both white)
    // shows once, named by both.
    .reduce((out, c) => {
      const as = (x) => {
        const v = resolve(x.value).trim().toLowerCase();
        // (A see-through one only matches itself.)
        const alpha =
          /^#([0-9a-f]{4}|[0-9a-f]{8})$|^(rgba|hsla)\(|\/\s*[\d.]/.test(v);
        return (!alpha && rgbOf(v)?.join()) || v;
      };
      const twin = out.find((x) => as(x) === as(c));
      if (twin) twin.same.push(c.name);
      else out.push(c);
      return out;
    }, []);
  const bgRgb = role.bg ? rgbOf(resolve(by.get(role.bg))) : null;
  // Its text styles largest first, each as it's set (its family and
  // weight), for a ladder of samples.
  const ladder = [...styles]
    .map((st) => ({
      style: st,
      px: pxOf(resolve(by.get(`--text-${st}-size`))),
      size: resolve(by.get(`--text-${st}-size`)) || null,
      family: by.has(`--text-${st}-family`) ? `--text-${st}-family` : null,
      weight: resolve(by.get(`--text-${st}-weight`)) || null,
    }))
    .filter((t) => t.px)
    .sort((a, b) => b.px - a.px)
    // Spread over the scale, its largest and smallest among them.
    .filter(
      (_, i, all) =>
        all.length <= LADDER ||
        [...Array(LADDER).keys()].some(
          (k) => Math.round((k * (all.length - 1)) / (LADDER - 1)) === i,
        ),
    );
  return {
    role,
    fonts: fonts
      .map((f) => ({ ...f, name: familyName(resolve(by.get(f.v))) }))
      .filter((f) => f.name),
    palette,
    dark: bgRgb ? lum(bgRgb) < 0.2 : false,
    ladder,
    headingSpacing:
      resolve(
        by.get(
          first('--text-display-letter-spacing', '--text-h1-letter-spacing'),
        ) || '',
      ) || null,
    colours,
    styles: styles.size,
    radius: Number.isFinite(r) ? Math.min(Math.max(r, 2), 10) : 6,
  };
}

/** The Google Fonts stylesheets a page or system loads. */
export const fontLinks = (text) => [
  ...new Set(
    [
      ...String(text || '').matchAll(
        /<link[^>]+href="(https:\/\/fonts\.googleapis\.com\/[^"]+)"/gi,
      ),
    ].map((m) => m[1].replace(/&amp;/g, '&')),
  ),
];
/** The workspace fonts a page or system carries, as the Design tab writes
    them (DesignEditor.jsx fontLinkOps): each family's @font-face rules in
    a <style data-fil-font="Family">, as { name, css }. */
export const fontFaces = (text) => {
  const seen = new Map();
  for (const m of String(text || '').matchAll(
    /<style\b[^>]*\sdata-fil-font="([^"]+)"[^>]*>([\s\S]*?)<\/style>/gi,
  ))
    if (
      !seen.has(m[1]) &&
      /^\s*@font-face\s*\{/.test(m[2]) &&
      !/<\//.test(m[2])
    )
      seen.set(m[1], m[2].trim());
  return [...seen].map(([name, css]) => ({
    name: name.replace(/&quot;|&amp;/g, (e) => (e === '&amp;' ? '&' : '"')),
    css,
  }));
};

/** A blank page with a system's tokens and fonts, its colours and type
    taken from them, and nothing else. `system` is the node its tokens
    block names. */
export function blankPage({
  title = 'Untitled page',
  tokens = [],
  fonts = [],
  system = null,
} = {}) {
  const find = (re, type) =>
    tokens.find((t) => t.type === type && re.test(t.name.slice(2)));
  const use = (t, fallback) => (t ? `var(${t.name})` : fallback);
  const bg = find(
    /(^|-)(bg|background|surface|paper|canvas|base|page|cream|white)(-|$)/i,
    'color',
  );
  const fg = find(
    /(^|-)(text|fg|foreground|ink|body|content|black|dark)(-|$)/i,
    'color',
  );
  const fams = tokens.filter((t) => t.type === 'fontFamily');
  const body =
    fams.find((t) => /body|sans|text|base|ui/i.test(t.name)) || fams[0];
  const head =
    fams.find((t) => /head|display|serif|title/i.test(t.name)) || body;
  const links = fonts
    .map((f) => `<link rel="stylesheet" href="${escapeAttr(f)}">`)
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${links}${links ? '\n' : ''}<style data-fil-tokens${system ? ` data-system="${escapeAttr(system)}"` : ''}>
${tokensToCss(tokens)}
</style>
<style>
*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; font-family: ${use(body, 'system-ui, sans-serif')}; color: ${use(fg, '#16140f')}; background: ${use(bg, '#ffffff')}; -webkit-font-smoothing: antialiased; }
.fil-blank { max-width: 1120px; margin: 0 auto; padding: 120px 32px; }
.fil-blank-h { margin: 0 0 16px; font-family: ${use(head, 'inherit')}; font-size: clamp(40px, 6vw, 64px); line-height: 1.05; letter-spacing: -0.02em; }
.fil-blank-p { margin: 0; max-width: 56ch; font-size: 18px; line-height: 1.6; opacity: 0.72; }
</style>
</head>
<body>
<main class="fil-blank" data-name="Content">
<h1 class="fil-blank-h">${escapeHtml(title)}</h1>
<p class="fil-blank-p">A blank page in this design. Add frames, text and images from Insert, or ask the agent for what goes here.</p>
</main>
</body>
</html>`;
}

/* ---------- export and import files ---------- */

const fileName = (n) =>
  String(n || 'component')
    .replace(/[^\w -]+/g, '')
    .trim()
    .replace(/\s+/g, '-') || 'component';

/** A standalone page showing one component: its tokens, CSS and markup. */
export function componentPage(c, tokens, fonts = []) {
  const links = fonts
    .map((f) => `<link rel="stylesheet" href="${escapeAttr(f)}">`)
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(c.name)}</title>
${links}
<style data-fil-tokens>
${tokensToCss(tokens)}
</style>
<style data-fil-css="${escapeAttr(c.key)}">
${c.css}
</style>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f6f4;font-family:var(--font-body,system-ui,sans-serif)}</style>
</head>
<body>
${c.markup}
</body>
</html>
`;
}

/** The files a system exports as, by path: design-system.json (Fil's own,
    which imports back whole), tokens.json (DTCG), tokens.css, each
    component as its own page, the style guide and a README. */
export function exportFiles(text) {
  const name = systemName(text);
  const tokens = tokensOf(text);
  const comps = componentsOf(text);
  const fonts = [
    ...String(text).matchAll(
      /<link[^>]+href="(https:\/\/fonts\.googleapis\.com\/[^"]+)"/g,
    ),
  ].map((m) => m[1].replace(/&amp;/g, '&'));
  const used = new Set();
  const named = comps.map((c) => {
    let f = fileName(c.name),
      i = 2;
    while (used.has(f.toLowerCase())) f = `${fileName(c.name)}-${i++}`;
    used.add(f.toLowerCase());
    return { ...c, file: `components/${f}.html` };
  });
  const files = {
    'design-system.json': JSON.stringify(
      {
        fil: 'design-system',
        version: 1,
        name,
        fonts,
        tokens,
        components: named.map(({ key, name: n, file, markup, css }) => ({
          key,
          name: n,
          file,
          markup,
          css,
        })),
      },
      null,
      2,
    ),
    'tokens.json': JSON.stringify(dtcgExport(tokens), null, 2),
    'tokens.css': `/* ${name}: design tokens */\n${tokensToCss(tokens)}\n`,
    'styleguide.html': text,
    'README.md': `# ${name}\n\nExported from Fil.\n\n- \`tokens.css\`: the tokens as CSS variables. Include it, then use \`var(--name)\`.\n- \`tokens.json\`: the same tokens in the W3C Design Tokens format (Style Dictionary, Tokens Studio, Figma variables plugins).\n- \`components/\`: each component as its own page: its markup and CSS, scoped to \`.fc-<key>\`.\n- \`styleguide.html\`: everything together.\n- \`design-system.json\`: all of it, to import back into Fil.\n`,
  };
  for (const c of named) files[c.file] = componentPage(c, tokens, fonts);
  return files;
}

/** A system read from an exported design-system.json (or a whole zip's
    files): its name, tokens, components and fonts. */
export function readSystemJson(json) {
  if (json?.fil !== 'design-system' || !Array.isArray(json.tokens)) return null;
  const tokens = cleanTokens(json.tokens);
  const taken = [];
  const components = (Array.isArray(json.components) ? json.components : [])
    .filter((c) => typeof c?.markup === 'string')
    .map((c) => {
      const key =
        /^[a-z0-9][\w-]{0,40}$/.test(c.key || '') && !taken.includes(c.key)
          ? c.key
          : componentKey(c.name, taken);
      taken.push(key);
      return {
        key,
        name: String(c.name || key).slice(0, 80),
        markup: cleanMarkup(c.markup),
        css: cleanCss(typeof c.css === 'string' ? c.css : ''),
      };
    });
  const fonts = (Array.isArray(json.fonts) ? json.fonts : []).filter((f) =>
    /^https:\/\/fonts\.googleapis\.com\//.test(f),
  );
  return {
    name: String(json.name || 'Design system').slice(0, 120),
    tokens,
    components,
    fonts,
  };
}

/* ---------- zip (stored entries; deflated ones read) ---------- */

const ZIP_MAX_ENTRIES = 300;
const ZIP_MAX_BYTES = 5 * 1024 * 1024;
export { crc32 };

/** A zip of `files` ({path: text or bytes}), stored (not compressed): small
    text files, opened anywhere. */
export function zipFiles(files) {
  const enc = new TextEncoder();
  const parts = [],
    central = [];
  let offset = 0;
  const entries = Object.entries(files);
  if (entries.length > ZIP_MAX_ENTRIES)
    throw new Error('Too many files to zip.');
  const now = new Date();
  const time =
    (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date =
    ((now.getFullYear() - 1980) << 9) |
    ((now.getMonth() + 1) << 5) |
    now.getDate();
  for (const [path, body] of entries) {
    const name = enc.encode(path);
    const data = typeof body === 'string' ? enc.encode(body) : body;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // names are UTF-8
    local.setUint16(8, 0, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, time, true);
    cen.setUint16(14, date, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The files in a zip, as text by path: stored and deflated entries, at
    most 300 of them and 5 MB in all; folders and other files skipped. */
export async function unzipFiles(bytes) {
  try {
    return await unzipped(bytes);
  } catch (e) {
    throw e?.plain ? e : plain('That zip file is damaged.');
  }
}
const plain = (message) => Object.assign(new Error(message), { plain: true });
/** A deflated entry, inflated no further than the `size` it says it is. */
async function inflate(raw, size) {
  const reader = new Blob([raw])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const out = new Uint8Array(size);
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return n === size ? out : null;
    if (n + value.length > size) {
      reader.cancel().catch(() => {});
      return null;
    }
    out.set(value, n);
    n += value.length;
  }
}
async function unzipped(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw plain('That isn’t a zip file.');
  const count = view.getUint16(end + 10, true);
  if (count > ZIP_MAX_ENTRIES) throw plain('That zip has too many files.');
  let at = view.getUint32(end + 16, true);
  const dec = new TextDecoder();
  const files = {};
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (view.getUint32(at, true) !== 0x02014b50)
      throw new Error('That zip file is damaged.');
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLen = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const note = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = dec.decode(b.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extra + note;
    if (name.endsWith('/') || name.startsWith('__MACOSX/')) continue;
    total += size;
    if (total > ZIP_MAX_BYTES)
      throw plain('That zip is too big (5 MB at most).');
    const start =
      local +
      30 +
      view.getUint16(local + 26, true) +
      view.getUint16(local + 28, true);
    if (start + packed > b.length) throw plain('That zip file is damaged.');
    const raw = b.subarray(start, start + packed);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) {
      if (typeof DecompressionStream === 'undefined')
        throw plain('This browser can’t open compressed zips.');
      data = await inflate(raw, size).catch(() => null);
    } else continue;
    if (!data || data.length !== size || crc32(data) !== crc)
      throw plain(`${name} in that zip is damaged.`);
    files[name] = dec.decode(data);
  }
  return files;
}

/** A design system from the files a person picks or drops: an exported zip
    or design-system.json, a DTCG or Tokens Studio JSON, or a CSS file.
    Returns {name, tokens, components, fonts, kind, skipped}. */
export async function readSystemFile(name, data) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.zip')) {
    const files = await unzipFiles(data);
    const manifest = Object.entries(files).find(([p]) =>
      /(^|\/)design-system\.json$/.test(p),
    );
    if (manifest) {
      let json;
      try {
        json = JSON.parse(manifest[1]);
      } catch {
        throw new Error('The design-system.json in that zip is damaged.');
      }
      const sys = readSystemJson(json);
      if (sys) return { ...sys, kind: 'Fil design system', skipped: [] };
    }
    const tokens =
      Object.entries(files).find(([p]) => /(^|\/)tokens\.json$/.test(p)) ||
      Object.entries(files).find(([p]) => /\.json$/.test(p));
    const css = Object.entries(files).find(([p]) => /\.css$/.test(p));
    if (!tokens && !css)
      throw new Error('That zip has no design system, tokens or CSS in it.');
    const r = tokens
      ? readTokenFile(tokens[0], tokens[1])
      : readTokenFile(css[0], css[1]);
    return {
      name: lower
        .replace(/\.zip$/, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/, (c) => c.toUpperCase()),
      components: [],
      fonts: [],
      ...r,
    };
  }
  const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
  if (/\.json$/.test(lower) || /^\s*[{[]/.test(text)) {
    try {
      const sys = readSystemJson(JSON.parse(text));
      if (sys) return { ...sys, kind: 'Fil design system', skipped: [] };
    } catch {
      /* read as tokens below, which says why */
    }
  }
  const r = readTokenFile(name, text);
  return {
    name: String(name || 'Design system')
      .replace(/\.(json|css)$/i, '')
      .replace(/[-_.]+/g, ' ')
      .replace(/\b\w/, (c) => c.toUpperCase()),
    components: [],
    fonts: [],
    ...r,
  };
}
