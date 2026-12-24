/* A page's own design system: the CSS variables it declares for the whole
   page, changed where they're written, and a page's raw colours and fonts
   made into variables (Make variables), so changing one restyles every
   place that uses it. Pure functions on CSS text, so tests run them
   without a browser. */

import { cleanToken, cssToTokens } from '../designSystem.js';
import { fmtColor, parseColor, rgbToHsl } from './cssValues.js';

/* ---------- reading CSS ---------- */

// Where a comment or string at `i` ends (the index after it), else `i`.
function skip(css, i, to) {
  const c = css[i];
  if (c === '/' && css[i + 1] === '*') {
    const e = css.indexOf('*/', i + 2);
    return e < 0 || e + 2 > to ? to : e + 2;
  }
  if (c === '"' || c === "'") {
    let j = i + 1;
    while (j < to && css[j] !== c) j += css[j] === '\\' ? 2 : 1;
    return Math.min(to, j + 1);
  }
  return i;
}
// The } that closes the { at `open` (or `to`).
function closer(css, open, to) {
  let depth = 0;
  for (let i = open; i < to; ) {
    const j = skip(css, i, to);
    if (j !== i) {
      i = j;
      continue;
    }
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return i;
    i++;
  }
  return to;
}

/** Each rule in `css` that holds declarations: {sel, wrap, start, end},
    its body being css.slice(start, end) and `wrap` the at-rules around it
    (@media …, @layer …, @keyframes …). @font-face and @import aren't. */
export function rulesOf(css) {
  css = String(css || '');
  const out = [];
  const walk = (from, to, wrap) => {
    let i = from,
      head = from;
    while (i < to) {
      const j = skip(css, i, to);
      if (j !== i) {
        i = j;
        continue;
      }
      const c = css[i];
      if (c === ';' || c === '}') {
        head = ++i;
        continue;
      }
      if (c === '{') {
        const end = closer(css, i, to);
        const prelude = css
          .slice(head, i)
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .trim();
        if (
          /^@(media|supports|container|layer|scope|document|(-webkit-)?keyframes)\b/i.test(
            prelude,
          )
        )
          walk(i + 1, end, [...wrap, prelude]);
        else if (!prelude.startsWith('@'))
          out.push({ sel: prelude, wrap, start: i + 1, end });
        i = end + 1;
        head = i;
        continue;
      }
      i++;
    }
  };
  walk(0, css.length, []);
  return out;
}

/** The declarations in css.slice(from, to): {prop, start, end}, the value
    being css.slice(start, end) without its !important. A custom
    property's name keeps its case; nested rules are passed over. */
export function declsOf(css, from = 0, to = css.length) {
  const out = [];
  let i = from,
    head = from;
  const flush = (end) => {
    const text = css.slice(head, end);
    const colon = text.indexOf(':');
    if (colon <= 0) return;
    let prop = text
      .slice(0, colon)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim();
    if (!/^(--[\w-]+|-?[a-z][\w-]*)$/i.test(prop)) return;
    if (!prop.startsWith('--')) prop = prop.toLowerCase();
    let s = head + colon + 1,
      e = end;
    while (s < e && /\s/.test(css[s])) s++;
    const imp = /\s*!\s*important\s*$/i.exec(css.slice(s, e));
    if (imp) e -= imp[0].length;
    while (e > s && /\s/.test(css[e - 1])) e--;
    if (e > s) out.push({ prop, start: s, end: e });
  };
  while (i < to) {
    const j = skip(css, i, to);
    if (j !== i) {
      i = j;
      continue;
    }
    if (css[i] === '{') {
      i = closer(css, i, to) + 1;
      head = i;
      continue;
    }
    if (css[i] === ';') {
      flush(i);
      head = ++i;
      continue;
    }
    i++;
  }
  flush(to);
  return out;
}

// Where a stylesheet declares its variables for the whole page.
const ROOTISH = /^(:root|html|:host|:where\(\s*(:root|html)\s*\))$/i;
const isRoot = (sel) => sel.split(',').some((x) => ROOTISH.test(x.trim()));
// Outside @media and the like (a layer is still the whole page).
const plain = (wrap) => wrap.every((w) => /^@layer\b/i.test(w));

/** Where `css` declares variable `name` for the whole page: its last
    declaration in a :root rule outside @media, or null. */
export function varSpot(css, name) {
  css = String(css || '');
  let hit = null;
  for (const r of rulesOf(css)) {
    if (!plain(r.wrap) || !isRoot(r.sel)) continue;
    for (const d of declsOf(css, r.start, r.end)) if (d.prop === name) hit = d;
  }
  return hit;
}

/** `css` with variable `name` set to `value` where it declares it for the
    whole page; null when it doesn't, or the value can't be written. */
export function setVarInCss(css, name, value) {
  const t = cleanToken({ name, value });
  const at = t && varSpot(css, name);
  if (!at) return null;
  return css.slice(0, at.start) + t.value + css.slice(at.end);
}

/** A variable's value as written where it's declared (var(--font-heading)
    rather than the family it stands for), or ''. */
export const writtenVar = (css, name) => {
  const at = varSpot(css, name);
  return at ? String(css).slice(at.start, at.end) : '';
};

/** The page's own tokens: the variables its stylesheets declare for the
    whole page, later ones winning, as cssToTokens reads them. */
export const pageTokensOf = (cssList) =>
  cssToTokens(cssList.filter(Boolean).join('\n'));

/* ---------- adding, renaming and deleting variables ---------- */

/** An inline style's declarations, property → value (the last of each,
    without !important). */
export function declsOfStyle(text) {
  const s = String(text || '');
  const out = {};
  for (const d of declsOf(s)) out[d.prop] = s.slice(d.start, d.end).trim();
  return out;
}
// An inline style's declarations as written: [{prop, value}], a value
// with its !important.
function splitStyle(text) {
  const out = [];
  let depth = 0,
    q = null,
    cur = '';
  const push = () => {
    const i = cur.indexOf(':');
    if (i > 0) {
      const prop = cur.slice(0, i).trim();
      const value = cur.slice(i + 1).trim();
      if (prop && value)
        out.push({
          prop: prop.startsWith('--') ? prop : prop.toLowerCase(),
          value,
        });
    }
    cur = '';
  };
  for (const ch of String(text || '')) {
    if (q) {
      if (ch === q) q = null;
    } else if (ch === '"' || ch === "'") q = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ';' && !depth) {
      push();
      continue;
    }
    cur += ch;
  }
  push();
  return out;
}
/** Property `prop`'s value in an inline style, with its !important, or ''. */
export const styleDecl = (text, prop) =>
  splitStyle(text)
    .filter((d) => d.prop === prop)
    .at(-1)?.value || '';
/** An inline style with `prop` set to `value` (after the others), or
    without it for none; '' when nothing's left. */
export function setStyleDecl(text, prop, value) {
  const list = splitStyle(text).filter((d) => d.prop !== prop);
  if (value) list.push({ prop, value: String(value).trim() });
  return list.map((d) => `${d.prop}: ${d.value}`).join('; ');
}

/** Each var() in `css`: {start, end, name, after} (`after` where its name
    ends), its closing parenthesis found past any fallback's own. */
function varRefs(css) {
  const out = [];
  const re = /var\(\s*(--[\w-]+)/g;
  let m;
  while ((m = re.exec(css))) {
    let depth = 0,
      i = m.index + 3;
    for (; i < css.length; i++) {
      if (css[i] === '(') depth++;
      else if (css[i] === ')' && --depth === 0) break;
    }
    out.push({
      start: m.index,
      end: Math.min(css.length, i + 1),
      name: m[1],
      after: m.index + m[0].length,
    });
  }
  return out;
}
/** How many times `css` uses variable `name`. */
export const varUses = (css, name) =>
  varRefs(String(css || '')).filter((r) => r.name === name).length;

/** `css` with its uses of the variables in `moves` moved: {to} renames
    var(--old) to var(--new) (its fallback kept), {value} puts the value in
    its place. */
export function moveVars(css, moves) {
  let s = String(css ?? '');
  if (!s.includes('var(')) return s;
  // One at a time, from the end, read again each time (a fallback may hold
  // another).
  for (let n = 0; n < 2000; n++) {
    const r = varRefs(s)
      .filter((x) => moves[x.name])
      .at(-1);
    if (!r) break;
    const mv = moves[r.name];
    s = mv.to
      ? s.slice(0, r.start) + 'var(' + mv.to + s.slice(r.after)
      : s.slice(0, r.start) + mv.value + s.slice(r.end);
  }
  return s;
}

/** What becomes of each of `was`'s tokens that `now` doesn't have (and the
    page doesn't declare itself, `own`): the name `renames` gives it, when
    `now` has that, else its value. */
export function tokenMoves(was, now, renames = new Map(), own = new Set()) {
  const have = new Set(now.map((t) => t.name));
  const out = {};
  for (const t of was) {
    if (have.has(t.name) || own.has(t.name)) continue;
    const to = renames.get(t.name);
    out[t.name] = to && have.has(to) ? { to } : { value: t.value };
  }
  return out;
}

/** A page's or system's whole text with its uses of the variables in
    `moves` moved, in its stylesheets (not its tokens block) and inline
    styles, without a DOM. */
export function moveVarsInHtml(html, moves) {
  if (!Object.keys(moves).length) return String(html || '');
  return String(html || '')
    .replace(
      /(<style\b(?![^>]*\bdata-fil-tokens\b)[^>]*>)([\s\S]*?)(<\/style>)/gi,
      (m, a, css, b) => a + moveVars(css, moves) + b,
    )
    .replace(/(\sstyle=)("([^"]*)"|'([^']*)')/gi, (m, a, q, dq, sq) => {
      const raw = (dq ?? sq)
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
      const next = moveVars(raw, moves);
      return next === raw
        ? m
        : `${a}"${next.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`;
    });
}

/** A variable's name that `taken` doesn't have yet: `base`, else base-2… */
export function uniqueVar(base, taken) {
  const have = new Set(taken);
  let n = base,
    i = 2;
  while (have.has(n)) n = `${base}-${i++}`;
  return n;
}
/** A name typed for a variable, as one: "Highlight" in Colours is
    --color-highlight; one typed whole (--x or color-x) is kept. */
export function typedVarName(typed, prefix = '') {
  const s = String(typed || '')
    .trim()
    .toLowerCase()
    .replace(/^-+/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  if (!s) return null;
  const p = prefix.replace(/^--/, '');
  return (
    '--' +
    (p &&
    !s.startsWith(p + '-') &&
    s !== p &&
    !/^(color|colour|font|text|space|spacing|radius|shadow)-/.test(s)
      ? `${p}-${s}`
      : s)
  );
}

/** `css` with variable `name` declared as `value` for the whole page: in
    its last :root rule outside @media, else a new :root rule first; null
    when the value can't be written. */
export function addVarToCss(css, name, value) {
  const t = cleanToken({ name, value });
  if (!t) return null;
  css = String(css || '');
  const roots = rulesOf(css).filter((r) => plain(r.wrap) && isRoot(r.sel));
  const r = roots.at(-1);
  if (!r) return `:root {\n  ${name}: ${t.value};\n}\n` + css;
  const body = css.slice(r.start, r.end);
  const indent = /\n([ \t]+)--/.exec(body)?.[1] || '  ';
  const trimmed = body.replace(/\s*$/, '');
  const sep =
    trimmed.trim() && !/;\s*(\/\*[\s\S]*?\*\/\s*)?$/.test(trimmed) ? ';' : '';
  return (
    css.slice(0, r.start) +
    trimmed +
    sep +
    `\n${indent}${name}: ${t.value};\n` +
    css.slice(r.end)
  );
}
/** `css` with variable `name`'s declarations for the whole page renamed
    `to` (its uses aren't: moveVars). */
export function renameVarDecl(css, name, to) {
  css = String(css || '');
  const spots = [];
  for (const r of rulesOf(css)) {
    if (!isRoot(r.sel) && !/^:root\[data-theme/.test(r.sel)) continue;
    for (const d of declsOf(css, r.start, r.end))
      if (d.prop === name) spots.push(d);
  }
  for (const d of spots.sort((a, b) => b.start - a.start)) {
    const at = css.lastIndexOf(name, d.start);
    if (at >= 0) css = css.slice(0, at) + to + css.slice(at + name.length);
  }
  return css;
}
/** `css` without variable `name`'s declarations for the whole page (and
    the comment after each). */
export function dropVarDecl(css, name) {
  css = String(css || '');
  const spots = [];
  for (const r of rulesOf(css)) {
    if (!isRoot(r.sel) && !/^:root\[data-theme/.test(r.sel)) continue;
    for (const d of declsOf(css, r.start, r.end))
      if (d.prop === name) spots.push(d);
  }
  for (const d of spots.sort((a, b) => b.start - a.start)) {
    const from = css.lastIndexOf(name, d.start);
    const semi = css.indexOf(';', d.end);
    let to = semi < 0 ? d.end : semi + 1;
    const note = /^[ \t]*\/\*[\s\S]*?\*\//.exec(css.slice(to));
    if (note) to += note[0].length;
    const lineStart = css.lastIndexOf('\n', from) + 1;
    const blank = /^[ \t]*$/.test(css.slice(lineStart, from));
    // On a line of its own, the line goes; among others, one space.
    css =
      css.slice(0, blank ? lineStart : from) +
      css.slice(to).replace(blank ? /^[ \t]*\n/ : /^[ \t]+/, '');
  }
  return css;
}

/* ---------- Make variables ---------- */

// Colours as they're written in a value: hex, rgb(a) and hsl(a), and the
// two named colours pages use most (in colour properties only).
const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi;
const FUNC = /(?<![\w-])(?:rgba?|hsla?)\([^()]*\)/gi;
const NAMED = /(?<![\w-])(?:white|black)(?![\w-])/gi;
const NAMED_RGB = {
  white: { r: 255, g: 255, b: 255, a: 1 },
  black: { r: 0, g: 0, b: 0, a: 1 },
};
const COLOR_PROP =
  /^(color|background(-color)?|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline(-color)?|fill|stroke|box-shadow|text-shadow|text-decoration(-color)?|caret-color|accent-color|column-rule(-color)?|stop-color|flood-color|lighting-color)$/;
// A value with its comments, strings, url(…) and var(…) blanked out, so
// nothing in them is read as a colour (and positions stay the same).
const blank = (v) =>
  v
    .replace(/\/\*[\s\S]*?\*\//g, (m) => ' '.repeat(m.length))
    .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (m) =>
      ' '.repeat(m.length),
    )
    .replace(/url\((?:[^()"']|"[^"]*"|'[^']*')*\)/gi, (m) =>
      ' '.repeat(m.length),
    )
    .replace(/var\((?:[^()]|\([^()]*\))*\)/gi, (m) => ' '.repeat(m.length));

// The last compound of each selector in a list, without states.
const lastParts = (sel) =>
  sel.split(',').map((s) =>
    (
      s
        .trim()
        .split(/[\s>+~]+/)
        .pop() || ''
    )
      .replace(/::?[\w-]+(\([^)]*\))?/g, '')
      .toLowerCase(),
  );
const isPage = (sel) =>
  lastParts(sel).some((p) => /^(html|body|:root)$/.test(p) || p === '');
const isHeading = (sel) =>
  lastParts(sel).some((p) =>
    /^h[1-6]\b|(^|[.#-])(title|heading|headline|display|hero-title)\b/.test(p),
  );
const isAction = (sel) =>
  lastParts(sel).some((p) =>
    /^(button|a)\b|(^|[.#-])(btn|button|cta|primary|link)\b/.test(p),
  );
const isCode = (sel) =>
  lastParts(sel).some((p) =>
    /^(code|pre|kbd|samp)\b|(^|[.#-])(mono|code)\b/.test(p),
  );

// A colour's role in the page, from where it's used: the page's
// background and text, headings' colour, buttons' fill and borders.
const ROLES = [
  [
    'bg',
    'Page background',
    (u) => isPage(u.sel) && /^background(-color)?$/.test(u.prop),
  ],
  ['text', 'Body text', (u) => isPage(u.sel) && u.prop === 'color'],
  ['heading', 'Headings', (u) => isHeading(u.sel) && u.prop === 'color'],
  [
    'accent',
    'Buttons and links',
    (u) =>
      isAction(u.sel) &&
      (/^background(-color)?$/.test(u.prop) || u.prop === 'color'),
  ],
  ['border', 'Borders', (u) => /^border|^outline/.test(u.prop)],
];
// A colour's name when it has no role: its hue, or how light it is.
function hueName({ r, g, b }) {
  const { h, s, l } = rgbToHsl({ r, g, b });
  if (l >= 99.5) return 'white';
  if (l <= 0.5) return 'black';
  if (s < 10 || l < 4 || l > 97)
    return l >= 85 ? 'light' : l <= 20 ? 'dark' : 'gray';
  return [
    [15, 'red'],
    [40, 'orange'],
    [66, 'yellow'],
    [90, 'lime'],
    [155, 'green'],
    [185, 'teal'],
    [205, 'cyan'],
    [245, 'blue'],
    [275, 'indigo'],
    [300, 'purple'],
    [335, 'pink'],
    [361, 'red'],
  ].find(([max]) => h < max)[1];
}
const famKey = (v) =>
  v
    .replace(/["']/g, '')
    .replace(/\s*,\s*/g, ',')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
const slug = (v) =>
  famKey(v)
    .split(',')[0]
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30) || 'font';

/** Raw colours and font families in a page's CSS made into variables.
    `items` are its stylesheets ({key, css}) and inline styles ({key, css,
    sel: its tag}); `tokens` the variables it already has, which a value
    equal to one's uses. Returns the new tokens (named by role where the
    page shows one: --color-bg for the page's background, --color-text,
    --color-heading, --color-accent, --color-border, --font-body,
    --font-heading; else by hue), each item's CSS that changed ({key:
    css}), and how many values became variables. A colour seen only with
    transparency uses a variable through color-mix(). */
export function makeVariables(items, tokens = []) {
  const taken = new Set(tokens.map((t) => t.name));
  const byColour = new Map();
  const byFont = new Map();
  for (const t of tokens) {
    if (t.type === 'color') {
      const c =
        parseColor(t.value) || NAMED_RGB[String(t.value).trim().toLowerCase()];
      if (c && c.a === 1 && !byColour.has(fmtColor(c)))
        byColour.set(fmtColor(c), { name: t.name, uses: [] });
    } else if (
      t.type === 'fontFamily' &&
      !/var\(/.test(t.value) &&
      !byFont.has(famKey(t.value))
    )
      byFont.set(famKey(t.value), { name: t.name, uses: [] });
  }
  // Every raw value, where it is and what uses it.
  const found = [];
  for (const it of items) {
    const css = String(it.css || '');
    const rules =
      it.sel != null
        ? [{ sel: it.sel, wrap: [], start: 0, end: css.length }]
        : rulesOf(css);
    for (const r of rules) {
      // A whole-page rule's own variables are the tokens themselves.
      for (const d of declsOf(css, r.start, r.end)) {
        if (d.prop.startsWith('--')) continue;
        const raw = css.slice(d.start, d.end);
        const use = { sel: r.sel, prop: d.prop };
        if (d.prop === 'font-family') {
          if (/var\(|^\s*(inherit|initial|unset|revert)\s*$/i.test(raw))
            continue;
          const k = famKey(raw);
          if (!byFont.has(k)) byFont.set(k, { value: raw.trim(), uses: [] });
          byFont.get(k).uses.push(use);
          found.push({ key: it.key, start: d.start, end: d.end, font: k });
          continue;
        }
        const v = blank(raw);
        const hits = [
          ...v.matchAll(HEX),
          ...v.matchAll(FUNC),
          ...(COLOR_PROP.test(d.prop) ? v.matchAll(NAMED) : []),
        ];
        for (const m of hits) {
          const c = parseColor(m[0]) || NAMED_RGB[m[0].toLowerCase()];
          if (!c || c.a === 0) continue;
          const k = fmtColor({ ...c, a: 1 });
          if (!byColour.has(k))
            byColour.set(k, { value: k, uses: [], solid: false });
          const e = byColour.get(k);
          if (c.a === 1) {
            e.solid = true;
            e.uses.push(use);
          }
          found.push({
            key: it.key,
            start: d.start + m.index,
            end: d.start + m.index + m[0].length,
            colour: k,
            a: c.a,
          });
        }
      }
    }
  }
  // Names: roles first, to the colour used most in each; then hues.
  const fresh = [];
  const unique = (base) => {
    let n = base,
      i = 2;
    while (taken.has(n)) n = `${base}-${i++}`;
    taken.add(n);
    return n;
  };
  const colours = [...byColour.entries()]
    .filter(([, e]) => !e.name && e.solid)
    .sort((a, b) => b[1].uses.length - a[1].uses.length);
  for (const [role, description, test] of ROLES) {
    if (taken.has(`--color-${role}`)) continue;
    const pick = colours.find(([, e]) => !e.name && e.uses.some(test));
    if (!pick) continue;
    pick[1].name = unique(`--color-${role}`);
    fresh.push({
      name: pick[1].name,
      value: pick[0],
      type: 'color',
      description,
    });
  }
  for (const [k, e] of colours) {
    if (e.name) continue;
    e.name = unique(`--color-${hueName(parseColor(k))}`);
    fresh.push({ name: e.name, value: k, type: 'color' });
  }
  const fonts = [...byFont.entries()]
    .filter(([, e]) => !e.name)
    .sort((a, b) => b[1].uses.length - a[1].uses.length);
  for (const [role, description, test] of [
    ['body', 'Body text', (u) => isPage(u.sel)],
    ['heading', 'Headings', (u) => isHeading(u.sel)],
    ['mono', 'Code', (u, v) => isCode(u.sel) || /monospace/i.test(v)],
  ]) {
    if (taken.has(`--font-${role}`)) continue;
    const pick = fonts.find(
      ([, e]) => !e.name && e.uses.some((u) => test(u, e.value)),
    );
    if (!pick) continue;
    pick[1].name = unique(`--font-${role}`);
    fresh.push({
      name: pick[1].name,
      value: pick[1].value,
      type: 'fontFamily',
      description,
    });
  }
  for (const [, e] of fonts) {
    if (e.name) continue;
    e.name = unique(`--font-${slug(e.value)}`);
    fresh.push({ name: e.name, value: e.value, type: 'fontFamily' });
  }
  // Each value replaced by its variable, last first so places hold.
  const out = {};
  let count = 0;
  const byKey = new Map();
  for (const f of found) {
    const name = f.font
      ? byFont.get(f.font)?.name
      : byColour.get(f.colour)?.name;
    if (!name) continue;
    const to =
      f.font || f.a === 1
        ? `var(${name})`
        : `color-mix(in srgb, var(${name}) ${Math.round(f.a * 1000) / 10}%, transparent)`;
    if (!byKey.has(f.key)) byKey.set(f.key, []);
    byKey.get(f.key).push({ ...f, to });
  }
  for (const it of items) {
    const list = byKey.get(it.key);
    if (!list?.length) continue;
    let css = String(it.css);
    for (const f of list.sort((a, b) => b.start - a.start)) {
      css = css.slice(0, f.start) + f.to + css.slice(f.end);
      count++;
    }
    out[it.key] = css;
  }
  // Only the variables something now uses.
  const used = new Set(
    Object.values(out).flatMap((c) =>
      [...c.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]),
    ),
  );
  return {
    tokens: fresh
      .filter((t) => used.has(t.name))
      .map(cleanToken)
      .filter(Boolean),
    css: out,
    count,
  };
}
