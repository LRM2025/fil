import { parseColor, fmtColor, parseSides, fmtNum } from './cssValues.js';

/* Paste from the web: the HTML another site's page puts on the clipboard (a
   selection copied in Chrome or Safari) comes into a page as layers, the
   way Paper brings pasted HTML in, with no model involved:
   - only inline styles count: classes the page doesn't define are dropped;
   - styles that do nothing are left out: gap on a box that isn't flex or
     grid, a child repeating what it inherits, the browser's copy noise;
   - hidden parts stay hidden;
   - a block holding only text and inline parts is one text layer;
   - pictures (an <img>, a background-image) are found, so the editor can
     bring them into the library and point them there (pictureUrls,
     pictureSwaps).
   Everything here works on any DOM (the browser's, linkedom in tests). */

// The most HTML read, and the most elements kept, from one paste.
export const MAX_HTML = 2_000_000;
export const MAX_ELEMENTS = 4000;
// The most pictures one paste brings into the library.
export const MAX_PICTURES = 30;
// A picture written into the page itself (a data: address) is uploaded
// once it's this large; a small icon stays where it is.
export const DATA_UPLOAD = 4096;

const SVGNS = 'http://www.w3.org/2000/svg';
// Classes sites hide things with (visually, or for screen readers only).
const HIDDEN_CLASS =
  /(^|\s)(sr-only|visually-hidden|visuallyhidden|screen-reader-text|screen-reader-only|a11y-hidden|hidden|is-hidden|u-hidden|d-none|invisible|hide)(\s|$)/;
const RESPONSIVE = /(^|\s)([\w-]+:[\w-]+|d-(sm|md|lg|xl|xxl)-\w+)/;
// What a document editor puts on the clipboard: its words go in as text.
const DOC_SOURCE =
  /docs-internal-guid|urn:schemas-microsoft-com:office|<meta[^>]+name=["']?(Generator|ProgId)[^>]+(Word|Excel|PowerPoint|Cocoa HTML Writer)|class=["']?(Mso\w+)|data-pm-slice|data-notion/i;
// Parts of another page that never come along.
const DROP =
  /^(script|style|link|meta|title|base|noscript|template|iframe|frame|frameset|object|embed|portal|applet|param|dialog|canvas|slot|head)$/i;
// Inline elements (designDoc.js isText's list, and a few more).
const INLINE =
  /^(a|abbr|b|bdi|bdo|br|cite|code|data|dfn|em|font|i|img|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|wbr|svg)$/i;
// Tags whose text the editor types into as they are (designDoc.js).
const TEXT_TAGS =
  /^(p|h[1-6]|span|a|button|label|li|blockquote|cite|em|strong|small|figcaption|td|th|dt|dd|q|code|pre|b|i|u|s|mark|time|legend|caption|summary)$/i;
// Form controls and the like: the browser gives them their own font,
// colour, borders and background, so nothing on them is "the default".
const CONTROL =
  /^(button|input|select|textarea|option|optgroup|fieldset|legend|meter|progress|mark|hr|details|summary)$/i;
// Tags the browser gives margins or padding: a 0 on them stays.
const UA_BOX =
  /^(p|h[1-6]|ul|ol|menu|dl|dd|blockquote|figure|pre|hr|fieldset|legend|body|button|input|select|textarea|td|th|table|caption)$/i;
// What each tag shows as when its style says nothing.
const UA_DISPLAY = {
  inline:
    /^(span|a|b|strong|em|i|u|s|small|code|label|abbr|cite|q|sub|sup|mark|time|kbd|var|samp|font|dfn|bdi|bdo|data)$/i,
  block:
    /^(div|p|section|article|header|footer|nav|main|aside|h[1-6]|blockquote|figure|figcaption|ul|ol|form|address|pre|dl|dd|dt|hgroup)$/i,
  'list-item': /^li$/i,
};

// Attributes kept on any element, and by tag.
const KEEP_ANY = new Set([
  'style',
  'class',
  'hidden',
  'title',
  'lang',
  'dir',
  'role',
  'aria-label',
  'aria-hidden',
  'data-name',
]);
const KEEP_TAG = {
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'width', 'height'],
  video: [
    'src',
    'poster',
    'controls',
    'autoplay',
    'loop',
    'muted',
    'playsinline',
    'width',
    'height',
  ],
  audio: ['src', 'controls', 'loop'],
  source: ['src', 'type', 'media'],
  input: ['type', 'placeholder', 'value', 'checked', 'disabled', 'readonly'],
  textarea: ['placeholder', 'rows', 'cols', 'disabled', 'readonly'],
  select: ['disabled'],
  option: ['value', 'selected', 'disabled'],
  button: ['type', 'disabled'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan', 'scope'],
  col: ['span'],
  colgroup: ['span'],
  ol: ['start', 'reversed', 'type'],
  li: ['value'],
  time: ['datetime'],
  blockquote: ['cite'],
  q: ['cite'],
  progress: ['value', 'max'],
  meter: ['value', 'min', 'max', 'low', 'high', 'optimum'],
  details: ['open'],
};

// Properties a child takes from its parent.
const INHERITED = new Set([
  'color',
  'font',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'font-variant',
  'font-stretch',
  'font-feature-settings',
  'font-kerning',
  'font-optical-sizing',
  'font-variation-settings',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-align-last',
  'text-indent',
  'text-transform',
  'text-shadow',
  'text-rendering',
  'text-underline-offset',
  'text-underline-position',
  'text-decoration-skip-ink',
  'white-space',
  'white-space-collapse',
  'text-wrap',
  'text-wrap-mode',
  'text-wrap-style',
  'word-break',
  'overflow-wrap',
  'word-wrap',
  'hyphens',
  'direction',
  'writing-mode',
  'visibility',
  'cursor',
  'list-style',
  'list-style-type',
  'list-style-position',
  'list-style-image',
  'quotes',
  'tab-size',
  '-webkit-font-smoothing',
  '-moz-osx-font-smoothing',
  'caret-color',
  'border-collapse',
  'border-spacing',
  'empty-cells',
  'caption-side',
  '-webkit-text-fill-color',
  '-webkit-text-stroke',
  '-webkit-text-stroke-width',
  '-webkit-text-stroke-color',
  'pointer-events',
  'user-select',
  '-webkit-user-select',
  'paint-order',
]);
// What the browser sets on these tags itself: the same value as the
// parent's isn't a repeat there.
const UA_TEXT = [
  [/^a$/i, ['color', 'cursor']],
  [/^(h[1-6]|b|strong|th)$/i, ['font-weight']],
  [/^(h[1-6]|small|sub|sup|big|code|kbd|samp|pre|tt)$/i, ['font-size']],
  [/^(code|kbd|samp|pre|tt)$/i, ['font-family']],
  [/^(em|i|cite|var|dfn|address)$/i, ['font-style']],
  [/^(th|caption|center)$/i, ['text-align']],
  [
    /^pre$/i,
    ['white-space', 'white-space-collapse', 'text-wrap', 'text-wrap-mode'],
  ],
];
const uaText = (tag, p) =>
  CONTROL.test(tag) || UA_TEXT.some(([t, ps]) => t.test(tag) && ps.includes(p));

// The browser's copy writes these on every piece of text: as they're
// written, they say nothing.
const NOISE = {
  orphans: /./,
  widows: /./,
  'font-variant-ligatures': /^normal$/,
  'font-variant-caps': /^normal$/,
  'font-variant-numeric': /^normal$/,
  'font-variant-east-asian': /^normal$/,
  'font-variant-alternates': /^normal$/,
  'font-variant-position': /^normal$/,
  'font-variant-emoji': /^normal$/,
  'font-feature-settings': /^normal$/,
  'font-kerning': /^auto$/,
  'font-optical-sizing': /^auto$/,
  'font-stretch': /^(normal|100%)$/,
  'font-size-adjust': /^none$/,
  'font-synthesis': /^(weight style( small-caps)?)$/,
  '-webkit-text-stroke-width': /^0(px)?$/,
  'text-decoration-thickness': /^(initial|auto)$/,
  'text-decoration-style': /^(initial|solid)$/,
  'text-decoration-color': /^(initial|currentcolor)$/,
  'text-indent': /^0(px)?$/,
  'word-spacing': /^0(px)?$/,
  'white-space-collapse': /^collapse$/,
  'text-wrap-mode': /^wrap$/,
  'text-wrap-style': /^auto$/,
  float: /^none$/,
  clear: /^none$/,
  'z-index': /^auto$/,
  'box-shadow': /^none$/,
  'text-shadow': /^none$/,
  transform: /^none$/,
  filter: /^none$/,
  'backdrop-filter': /^none$/,
  'clip-path': /^none$/,
  opacity: /^1$/,
  'mix-blend-mode': /^normal$/,
  isolation: /^auto$/,
  'will-change': /^auto$/,
  'max-width': /^none$/,
  'max-height': /^none$/,
  'min-width': /^auto$/,
  'min-height': /^auto$/,
  outline: /^(none|0px none( \S+)?|medium none( \S+)?)$/,
  transition: /^(none|all 0s ease 0s|all)$/,
  animation: /^(none|none 0s ease 0s 1 normal none running)$/,
  content: /^normal$/,
  'background-image': /^none$/,
  'border-radius': /^0(px)?$/,
  'border-image': /^(none|none 100% \/ 1 \/ 0 stretch)$/,
  'background-blend-mode': /^normal$/,
};
// Clipboard copies set `display` to what the tag shows as anyway.
const sameDisplay = (tag, v) => !!UA_DISPLAY[v]?.test(tag);

// Box properties that only mean something in a flex or grid box.
const BOX_ONLY = new Set([
  'gap',
  'row-gap',
  'column-gap',
  'grid-gap',
  'grid-row-gap',
  'grid-column-gap',
  'flex-direction',
  'flex-flow',
  'flex-wrap',
  'justify-content',
  'justify-items',
  'align-items',
  'place-items',
  'grid-template',
  'grid-template-columns',
  'grid-template-rows',
  'grid-template-areas',
  'grid-auto-flow',
  'grid-auto-columns',
  'grid-auto-rows',
  'grid',
]);
// Properties of a flex or grid box's child.
const ITEM_ONLY = new Set([
  'flex',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'order',
  'align-self',
  'justify-self',
  'place-self',
  'grid-area',
  'grid-column',
  'grid-column-start',
  'grid-column-end',
  'grid-row',
  'grid-row-start',
  'grid-row-end',
]);
const INSETS = new Set([
  'top',
  'right',
  'bottom',
  'left',
  'inset',
  'inset-block',
  'inset-inline',
  'inset-block-start',
  'inset-block-end',
  'inset-inline-start',
  'inset-inline-end',
]);
const FLEXY = /^(inline-)?(flex|grid)$/;
// What makes an element a box rather than a run of text (or places it in
// its parent's flex or grid).
const BOXY =
  /^(display|position|width|height|min-|max-|margin|padding|border|background|box-shadow|outline|transform|opacity|filter|overflow|float|vertical-align|inset|top|left|right|bottom|z-index|clip|mask|flex|order|align|justify|place|grid|gap|row-gap|column|aspect-ratio|object-)/;
// Single colours, written as the inspector writes them.
const COLOR_PROPS =
  /^(color|background-color|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?-color|outline-color|text-decoration-color|caret-color|column-rule-color|fill|stroke|accent-color|-webkit-text-fill-color|-webkit-text-stroke-color|stop-color|flood-color|lighting-color)$/;
// Properties holding pictures by address.
const PICTURE_PROPS =
  /^(background|background-image|mask|mask-image|-webkit-mask|-webkit-mask-image|list-style|list-style-image|border-image|border-image-source)$/;
const URL_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]*?))\s*\)/gi;
// Lengths relative to the element's own font or its parent: the same
// value on a child means something else.
const RELATIVE = /\d(em|%|ex|ch|lh|cap|ic)\b/i;
const GENERIC =
  /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-\w+|emoji|math|fangsong|-apple-system|blinkmacsystemfont|inherit|initial|unset)$/i;
const SYSTEM =
  /^(segoe ui|roboto|helvetica|helvetica neue|arial|apple color emoji|segoe ui emoji|segoe ui symbol|noto color emoji|times|times new roman|georgia|courier|courier new|menlo|monaco|consolas|sf pro|sf pro text|sf pro display|sf mono|liberation mono|lucida grande|tahoma|verdana|ubuntu|cantarell|oxygen|fira sans|droid sans|noto sans)$/i;

/* ---------- inline styles ---------- */

/** An inline style as [{ p, v, imp }], split where a ; isn't inside
    quotes or brackets (a data: address holds them). */
export function parseStyle(text = '') {
  const out = [];
  let depth = 0,
    quote = '',
    cur = '';
  const take = () => {
    const i = cur.indexOf(':');
    if (i > 0) {
      const raw = cur.slice(0, i).trim();
      let v = cur.slice(i + 1).trim();
      const imp = /!\s*important\s*$/i.test(v);
      if (imp) v = v.replace(/!\s*important\s*$/i, '').trim();
      const p = raw.startsWith('--') ? raw : raw.toLowerCase();
      if (p && v && /^-?-?[a-zA-Z][\w-]*$/.test(p)) out.push({ p, v, imp });
    }
    cur = '';
  };
  for (const ch of String(text)) {
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ';' && !depth) {
      take();
      continue;
    }
    cur += ch;
  }
  take();
  // The last of a property wins, as in the browser.
  const last = new Map();
  out.forEach((d, i) => last.set(d.p, i));
  return out.filter((d, i) => last.get(d.p) === i);
}
/** Declarations back as an inline style. */
export const fmtStyle = (list) =>
  list.map((d) => `${d.p}: ${d.v}${d.imp ? ' !important' : ''}`).join('; ');

/** Every rgb()/hsl() colour in `v` as #rrggbb (or rgba() when see-through). */
function tidyColors(p, v) {
  if (COLOR_PROPS.test(p)) {
    if (/^transparent$/i.test(v)) return v;
    const c = parseColor(v);
    return c ? fmtColor(c) : v;
  }
  return v.replace(/(rgba?|hsla?)\([^()]*\)/gi, (m) => {
    const c = parseColor(m);
    return c ? fmtColor(c) : m;
  });
}
/** A value as compared with another: spaces, quotes and case aside. */
const norm = (p, v) => {
  let s = String(v).trim().replace(/\s+/g, ' ').toLowerCase();
  if (p === 'font-family' || p === 'font')
    s = s.replace(/["']/g, '').replace(/\s*,\s*/g, ',');
  return s;
};

/* ---------- addresses ---------- */

/** `url` made absolute against `base`, or null when it can't be reached
    from another page (a relative address with no base, a blob, a script). */
export function absUrl(url, base = '', { data = true } = {}) {
  const u = String(url || '').trim();
  if (!u) return null;
  if (/^javascript:|^vbscript:|^blob:|^file:/i.test(u)) return null;
  if (/^data:/i.test(u)) return data ? u : null;
  if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
  if (u.startsWith('#')) return u;
  if (u.startsWith('//')) return 'https:' + u;
  if (!base) return null;
  try {
    return new URL(u, base).href;
  } catch {
    return null;
  }
}
/** The best picture a srcset offers: the widest up to 2400 px wide (else
    the narrowest above), or the densest. */
export function bestOfSrcset(srcset) {
  const list = String(srcset || '')
    .split(/,\s+/)
    .map((s) => s.trim().split(/\s+/))
    .filter((a) => a[0])
    .map(([url, d = '1x']) => ({
      url,
      w: /w$/i.test(d) ? parseFloat(d) : 0,
      x: /x$/i.test(d) ? parseFloat(d) : 0,
    }));
  if (!list.length) return '';
  if (list.some((c) => c.w)) {
    const ws = list.filter((c) => c.w).sort((a, b) => a.w - b.w);
    return (ws.filter((c) => c.w <= 2400).at(-1) || ws[0]).url;
  }
  return (
    list
      .sort((a, b) => a.x - b.x)
      .filter((c) => c.x <= 2)
      .at(-1)?.url || list[0].url
  );
}

/** A background with no picture as the colour it is (the browser's copy
    writes every part of the shorthand: none 0% 0% / auto repeat…). */
function tidyBackground(d) {
  if (d.p !== 'background') return d;
  const v = d.v.trim();
  const m =
    /^none 0% 0% \/ auto repeat scroll padding-box border-box (.+)$/i.exec(v);
  if (m) return { ...d, p: 'background-color', v: m[1] };
  if (/^none$/i.test(v))
    return { ...d, p: 'background-color', v: 'transparent' };
  if (parseColor(v) || /^transparent$/i.test(v))
    return { ...d, p: 'background-color', v };
  return d;
}

/** The address a paste's relative links are read against, from the ones
    the browser did make absolute: an <img>'s src ending with a relative
    entry of its srcset gives its page's folder; else the site most of its
    links and pictures are on. */
export function guessBase(root) {
  for (const img of root.querySelectorAll('img[srcset]')) {
    const src = img.getAttribute('src') || '';
    if (!/^https?:\/\//i.test(src)) continue;
    for (const part of img.getAttribute('srcset').split(/,\s+/)) {
      const rel = part.trim().split(/\s+/)[0].replace(/^\.\//, '');
      if (rel && !/^[a-z]+:|^\//i.test(rel) && src.endsWith('/' + rel))
        return src.slice(0, src.length - rel.length);
    }
  }
  const hosts = new Map();
  for (const el of root.querySelectorAll('[src],[href]')) {
    const u = el.getAttribute('src') || el.getAttribute('href') || '';
    const m = /^(https?:\/\/[^/?#]+)/i.exec(u);
    if (m) hosts.set(m[1], (hosts.get(m[1]) || 0) + 1);
  }
  const top = [...hosts].sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] + '/' : '';
}

/* ---------- the paste ---------- */

const elementsOf = (n) => [...n.childNodes].filter((c) => c.nodeType === 1);
const wordsIn = (n) => /\S/.test(n.textContent || '');
const isSvg = (el) => el.namespaceURI === SVGNS && el.localName !== 'svg';

/** Whether `html` is a code editor's colouring of `text` (VS Code puts
    both on the clipboard): `text` is markup itself, to paste as it's
    written, not as the coloured text. */
export function sourceCopy(html, text, parser = new DOMParser()) {
  if (!/^\s*</.test(text || '') || !html) return false;
  const doc = parser.parseFromString(wrapDoc(html), 'text/html');
  const flat = (s) => String(s || '').replace(/\s+/g, '');
  return flat(doc.body?.textContent) === flat(text);
}
const wrapDoc = (html) =>
  /<body[\s>]/i.test(html)
    ? html
    : `<!doctype html><html><head></head><body>${html}</body></html>`;

/** The page's own class and variable names, from its stylesheets' text
    (what a paste keeps), and whether it sizes every box by its border. */
export function ownNames(cssTexts = []) {
  const classes = new Set(),
    vars = new Set();
  let borderBox = false;
  for (const css of cssTexts) {
    const text = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
    if (/(^|[{},])\s*\*[^{]*\{[^}]*box-sizing\s*:\s*border-box/.test(text))
      borderBox = true;
    for (const m of text.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) classes.add(m[1]);
    for (const m of text.matchAll(/(--[\w-]+)\s*:/g)) vars.add(m[1]);
  }
  return { classes, vars, borderBox };
}

/** HTML from the clipboard as markup for the page:
    { html, parts, plain, fonts }, { big: true } when it's too much, or
    null when nothing's left. `parts` is the count of top-level elements,
    `plain` whether it's only words (a few copied from a paragraph, or a
    document editor's text), which go in as plain text,
    `fonts` [{ family, weights, italic }] the web fonts it names.
    `keep`: the page's own class names; `vars` its own variables;
    `borderBox` whether it sizes every box by its border (as most sites
    do); `base` the address relative links are read against, else one
    read from the paste itself (guessBase). */
export function webPaste(
  html,
  {
    keep = new Set(),
    vars = new Set(),
    borderBox = false,
    base = '',
    parser = new DOMParser(),
  } = {},
) {
  if (!html || html.length > MAX_HTML) return null;
  const doc = parser.parseFromString(wrapDoc(html), 'text/html');
  const body = doc.body;
  if (!body) return null;
  // Windows' clipboard names the page it came from.
  base = base || /SourceURL:(\S+)/i.exec(html)?.[1] || '';
  const fonts = new Map();
  let count = 0;

  // What's never kept: other pages' scripts, styles, frames and comments.
  const strip = (n) => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 8) c.remove();
      else if (c.nodeType === 1) {
        // (An SVG's own <style> would style the whole page.)
        if (DROP.test(c.localName) || /^foreignobject$/i.test(c.localName))
          c.remove();
        // (Chrome's mark for where the selection began or ended.)
        else if (
          c.localName === 'br' &&
          /Apple-interchange-newline/.test(c.getAttribute('class') || '')
        )
          c.remove();
        else strip(c);
      } else if (c.nodeType !== 3) c.remove();
    }
  };
  strip(body);
  base = base || guessBase(body);

  // A <picture> is the <img> it holds, showing the best of what it offers.
  for (const pic of [...body.querySelectorAll('picture')]) {
    const img = pic.querySelector('img');
    if (!img) {
      pic.remove();
      continue;
    }
    if (!absUrl(img.getAttribute('src'), base, { data: true })) {
      const src = [...pic.querySelectorAll('source')]
        .map((s) => bestOfSrcset(s.getAttribute('srcset')))
        .find(Boolean);
      if (src) img.setAttribute('src', src);
    }
    pic.replaceWith(img);
  }
  for (const s of [...body.querySelectorAll('source')])
    if (
      s.parentElement?.localName !== 'video' &&
      s.parentElement?.localName !== 'audio'
    )
      s.remove();

  // Variables the paste itself sets.
  const own = new Set();
  for (const el of body.querySelectorAll('[style]'))
    for (const d of parseStyle(el.getAttribute('style')))
      if (d.p.startsWith('--')) own.add(d.p);

  /** An element's attributes, kept or made safe. */
  const attrs = (el) => {
    const tag = el.localName;
    if (isSvg(el) || tag === 'svg') {
      for (const { name, value } of [...el.attributes]) {
        if (/^on/i.test(name)) el.removeAttribute(name);
        else if (/^(href|xlink:href)$/i.test(name) && !/^#/.test(value)) {
          // (A <use> only of what the paste holds: another site's sprite
          // never loads here.)
          const u = tag !== 'use' && absUrl(value, base);
          if (u && !/^(mailto|tel):/i.test(u)) el.setAttribute(name, u);
          else el.removeAttribute(name);
        } else if (name === 'class') {
          const mine = value.split(/\s+/).filter((c) => keep.has(c));
          mine.length
            ? el.setAttribute('class', mine.join(' '))
            : el.removeAttribute('class');
        }
      }
      return;
    }
    if (el.hasAttribute('layer-name') && !el.hasAttribute('data-name'))
      el.setAttribute('data-name', el.getAttribute('layer-name'));
    // A srcset's best picture becomes the one picture.
    if (tag === 'img') {
      const best = absUrl(bestOfSrcset(el.getAttribute('srcset')), base, {
        data: false,
      });
      if (best) el.setAttribute('src', best);
      // A picture its page loads only once scrolled to.
      const lazy = absUrl(
        el.getAttribute('data-src') || el.getAttribute('data-lazy-src'),
        base,
        { data: false },
      );
      if (
        lazy &&
        !best &&
        (!el.getAttribute('src') || /^data:/i.test(el.getAttribute('src')))
      )
        el.setAttribute('src', lazy);
    }
    // Hidden by its page's classes: hidden here too (a class it won't keep),
    // unless another class shows it at some width (Tailwind's md:flex).
    const cls = el.getAttribute('class') || '';
    if (HIDDEN_CLASS.test(cls) && !RESPONSIVE.test(cls))
      el.setAttribute('hidden', '');
    const allowed = new Set([...KEEP_ANY, ...(KEEP_TAG[tag] || [])]);
    for (const { name } of [...el.attributes])
      if (!allowed.has(name)) el.removeAttribute(name);
    if (el.hasAttribute('class')) {
      const mine = el
        .getAttribute('class')
        .split(/\s+/)
        .filter((c) => keep.has(c));
      mine.length
        ? el.setAttribute('class', mine.join(' '))
        : el.removeAttribute('class');
    }
    for (const n of ['href', 'src', 'poster']) {
      if (!el.hasAttribute(n)) continue;
      const u = absUrl(el.getAttribute(n), base, { data: n !== 'href' });
      if (u) el.setAttribute(n, u);
      else if (n === 'href') el.setAttribute('href', '#');
      // A picture that can't be reached leaves a spot to pick one for.
      else if (tag === 'img') el.setAttribute('src', 'facet:slot');
      else el.removeAttribute(n);
    }
  };

  /** An element's inline style, cleaned. `up`: what it inherits within the
      paste (by property, as the parent's values); `parent`: its parent's
      display (null when a class of the page's decides it); `top`: whether
      it's at the top of the paste. */
  const style = (el, up, parent, top) => {
    const tag = el.localName;
    let list = parseStyle(el.getAttribute('style') || '');
    const classed = el.hasAttribute('class');
    // Variables the page doesn't have: a fallback stands in, else it goes.
    const known = (name) => vars.has(name) || own.has(name);
    list = list
      .map((d) => {
        if (d.p.startsWith('--')) return d;
        let v = d.v;
        for (let i = 0; i < 4 && /var\(/.test(v); i++)
          v = v.replace(
            /var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
            (m, name, fb) =>
              known(name) ? m : fb != null ? fb.trim() : '\u0000',
          );
        return v.includes('\u0000') ? null : { ...d, v };
      })
      .filter(Boolean);
    const get = (p) => list.find((d) => d.p === p)?.v;
    const display =
      get('display') ||
      (classed ? null : UA_DISPLAY.inline.test(tag) ? 'inline' : 'block');
    const position = get('position') || (classed ? null : 'static');
    const flexy = display == null || FLEXY.test(display);
    const multicol = list.some((d) =>
      /^(columns|column-count|column-width)$/.test(d.p),
    );
    const parentFlexy = parent == null || FLEXY.test(parent);
    list = list.filter((d) => {
      const { p } = d;
      const v = d.v.trim();
      const lv = v.toLowerCase();
      if (p.startsWith('--')) return true;
      // Inline styles already beat the page's: !important would only beat
      // the page's own Tablet and Phone changes.
      d.imp = false;
      if (
        NOISE[p]?.test(lv) &&
        !(
          CONTROL.test(tag) &&
          /^(box-shadow|outline|border-radius|background-image)$/.test(p)
        )
      )
        return false;
      if (
        p === 'background-color' &&
        /^(transparent|rgba\(0, 0, 0, 0\))$/.test(lv) &&
        !top &&
        !CONTROL.test(tag)
      )
        return false;
      if (p === 'box-sizing' && lv === 'border-box' && borderBox) return false;
      if (p === 'display' && sameDisplay(tag, lv) && !classed) return false;
      if (p === 'position' && lv === 'static' && !classed) return false;
      if (
        p === 'text-decoration' &&
        /^none( solid)?( (rgb|#)\S*)?$/.test(lv) &&
        tag !== 'a' &&
        !/^(u|ins|s|del|strike)$/.test(tag)
      )
        return false;
      if (
        p === 'text-decoration-line' &&
        lv === 'none' &&
        tag !== 'a' &&
        !/^(u|ins|s|del|strike)$/.test(tag)
      )
        return false;
      if (
        p === 'vertical-align' &&
        lv === 'baseline' &&
        !/^(td|th|tr|tbody|thead|tfoot|sub|sup)$/.test(tag)
      )
        return false;
      if (
        p === 'overflow' &&
        lv === 'visible' &&
        !/^(img|video|svg|canvas)$/.test(tag)
      )
        return false;
      if (
        /^(margin|padding)(-(top|right|bottom|left))?$/.test(p) &&
        /^0(px)?( 0(px)?){0,3}$/.test(lv) &&
        !UA_BOX.test(tag) &&
        !top
      )
        return false;
      if (
        /^border(-(top|right|bottom|left))?$/.test(p) &&
        /^(none|0(px)? none( \S+)?|medium none( \S+)?)$/.test(lv) &&
        !CONTROL.test(tag) &&
        !/^(table|td|th|img|fieldset)$/.test(tag)
      )
        return false;
      // Flex and grid properties do nothing on a box that isn't one…
      if (
        BOX_ONLY.has(p) &&
        !flexy &&
        !(multicol && /^(column-gap|gap)$/.test(p))
      )
        return false;
      // …nor on a child of one that isn't (or of the page's, at the top).
      if (
        ITEM_ONLY.has(p) &&
        (top || !parentFlexy) &&
        !(p === 'justify-self' && /^(absolute|fixed)$/.test(position || ''))
      )
        return false;
      // Offsets do nothing on a layer in the flow.
      if (INSETS.has(p) && position === 'static') return false;
      if (p === 'z-index' && position === 'static' && !parentFlexy)
        return false;
      return true;
    });
    // Where it was pinned on its page means nothing on this one: it goes
    // in the flow.
    if (top && /^(absolute|fixed|sticky)$/.test(get('position') || ''))
      list = list.filter((d) => d.p !== 'position' && !INSETS.has(d.p));
    list = list
      .map(tidyBackground)
      .filter(
        (d) =>
          !(
            d.p === 'background-color' &&
            /^(transparent|rgba\(0, ?0, ?0, ?0\))$/i.test(d.v) &&
            !top &&
            !CONTROL.test(tag)
          ),
      );
    list = list.map((d) => ({ ...d, v: tidyColors(d.p, d.v) }));
    // What it inherits from its parent within the paste isn't repeated.
    if (!top)
      list = list.filter(
        (d) =>
          !(
            INHERITED.has(d.p) &&
            up.has(d.p) &&
            norm(d.p, up.get(d.p)) === norm(d.p, d.v) &&
            !RELATIVE.test(d.v) &&
            !uaText(tag, d.p)
          ),
      );
    // Fonts it names, for the page to load.
    const family = list.find((d) => d.p === 'font-family')?.v;
    if (family) {
      const first = family
        .split(',')[0]
        .trim()
        .replace(/^["']|["']$/g, '');
      if (first && !GENERIC.test(first) && !SYSTEM.test(first)) {
        const f = fonts.get(first.toLowerCase()) || {
          family: first,
          weights: new Set(),
          italic: false,
        };
        fonts.set(first.toLowerCase(), f);
      }
    }
    if (list.length) el.setAttribute('style', fmtStyle(list));
    else el.removeAttribute('style');
    return { list, display };
  };

  // Top down: each element's attributes and style, knowing its parent's.
  const visit = (el, up, parent, top) => {
    if (++count > MAX_ELEMENTS) return false;
    attrs(el);
    const svg = isSvg(el);
    const { list, display } = svg
      ? { list: parseStyle(el.getAttribute('style') || ''), display: 'svg' }
      : style(el, up, parent, top);
    const next = new Map(up);
    for (const d of list) if (INHERITED.has(d.p)) next.set(d.p, d.v);
    // A tag the browser styles sets what its children inherit too.
    if (
      /^(h[1-6]|b|strong|th)$/.test(el.localName) &&
      !list.some((d) => d.p === 'font-weight')
    )
      next.delete('font-weight');
    if (
      /^(h[1-6]|small|sub|sup|code|kbd|samp|pre)$/.test(el.localName) &&
      !list.some((d) => d.p === 'font-size')
    )
      next.delete('font-size');
    if (
      /^(em|i|cite|var|dfn|address)$/.test(el.localName) &&
      !list.some((d) => d.p === 'font-style')
    )
      next.delete('font-style');
    if (el.localName === 'a' && !list.some((d) => d.p === 'color'))
      next.delete('color');
    if (CONTROL.test(el.localName))
      for (const p of INHERITED)
        if (!list.some((d) => d.p === p)) next.delete(p);
    for (const k of elementsOf(el))
      if (visit(k, next, display, false) === false) return false;
    return true;
  };
  for (const el of elementsOf(body))
    if (visit(el, new Map(), null, true) === false) return { big: true };

  // The weights and slants each font is used at.
  const used = (el, fam, weight, italic) => {
    const list = parseStyle(el.getAttribute('style') || '');
    const get = (p) => list.find((d) => d.p === p)?.v;
    const f = get('font-family');
    if (f)
      fam = f
        .split(',')[0]
        .trim()
        .replace(/^["']|["']$/g, '')
        .toLowerCase();
    const w = get('font-weight');
    if (w)
      weight =
        w === 'bold' ? 700 : w === 'normal' ? 400 : parseInt(w, 10) || weight;
    else if (/^(b|strong|h[1-6]|th)$/.test(el.localName)) weight = 700;
    const s = get('font-style');
    if (s) italic = /italic|oblique/.test(s);
    else if (/^(em|i|cite|var|dfn)$/.test(el.localName)) italic = true;
    const font = fam && fonts.get(fam);
    if (font && wordsIn(el)) {
      font.weights.add(weight);
      font.italic ||= italic;
    }
    for (const k of elementsOf(el)) used(k, fam, weight, italic);
  };
  for (const el of elementsOf(body)) used(el, '', 400, false);

  // Background pictures and masks: addresses made absolute; one that can't
  // be reached is left out.
  for (const el of body.querySelectorAll('[style]')) {
    const list = parseStyle(el.getAttribute('style'));
    let changed = false;
    for (const d of list) {
      if (!PICTURE_PROPS.test(d.p) || !/url\(/i.test(d.v)) continue;
      d.v = d.v.replace(URL_RE, (m, a, b, c) => {
        const u = absUrl(a ?? b ?? c, base);
        changed = true;
        return u ? `url("${u.replace(/"/g, '%22')}")` : 'none';
      });
    }
    if (changed)
      el.setAttribute(
        'style',
        fmtStyle(
          list.filter(
            (d) =>
              !(
                /^(background-image|mask-image|-webkit-mask-image|list-style-image)$/.test(
                  d.p,
                ) && /^none(,\s*none)*$/.test(d.v)
              ),
          ),
        ),
      );
  }

  // A card keeps its width: a box the copy gave none (its old page's grid
  // or column did), whose first part is a picture as wide as it showed, is
  // as wide as that picture.
  const px = (v) =>
    /^-?\d+(\.\d+)?px$/.test(String(v || '').trim()) ? parseFloat(v) : 0;
  for (const el of elementsOf(body)) {
    const list = parseStyle(el.getAttribute('style') || '');
    const get = (p) => list.find((d) => d.p === p)?.v;
    if (
      [
        'width',
        'max-width',
        'flex-basis',
        'inline-size',
        'max-inline-size',
      ].some(get) ||
      el.hasAttribute('class')
    )
      continue;
    const display =
      get('display') || (UA_DISPLAY.block.test(el.localName) ? 'block' : '');
    const column =
      /^(inline-)?flex$/.test(display) &&
      /column/.test(get('flex-direction') || '');
    const kid = el.firstElementChild;
    if (
      !(display === 'block' || column) ||
      !kid ||
      !/^(img|video)$/.test(kid.localName)
    )
      continue;
    const ks = parseStyle(kid.getAttribute('style') || '');
    const w = px(ks.find((d) => d.p === 'width')?.v);
    if (!w || (!column && ks.find((d) => d.p === 'display')?.v !== 'block'))
      continue;
    let extra = 0;
    if (borderBox || get('box-sizing') === 'border-box') {
      const pad = parseSides(get('padding'));
      const bw = parseSides(
        get('border-width') || /^\d[\w.]*/.exec(get('border') || '')?.[0],
      );
      extra +=
        px(get('padding-left') || pad[3]) + px(get('padding-right') || pad[1]);
      extra +=
        px(get('border-left-width') || bw[3]) +
        px(get('border-right-width') || bw[1]);
    }
    el.setAttribute(
      'style',
      fmtStyle([
        ...list,
        { p: 'width', v: fmtNum(w + extra) + 'px', imp: false },
      ]),
    );
  }

  // An icon (an SVG drawn on a small grid) the copy gave no size, which its
  // page's classes did: as big as the text it sits in.
  for (const svg of body.querySelectorAll('svg')) {
    if (isSvg(svg) || svg.hasAttribute('width') || svg.hasAttribute('height'))
      continue;
    const list = parseStyle(svg.getAttribute('style') || '');
    if (list.some((d) => /^(width|height|inline-size|block-size)$/.test(d.p)))
      continue;
    const vb = (svg.getAttribute('viewBox') || '')
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (vb.length === 4 && vb[2] > 0 && vb[2] <= 48 && vb[3] <= 48)
      svg.setAttribute(
        'style',
        fmtStyle([
          ...list,
          { p: 'width', v: '1em', imp: false },
          { p: 'height', v: '1em', imp: false },
        ]),
      );
  }

  /* Text as the editor types into it. Spans that hold no style of their
     own are only their text; */
  const unwrap = (el) => el.replaceWith(...el.childNodes);
  for (const el of [...body.querySelectorAll('span, font')].reverse())
    if (!el.attributes.length && el.parentNode) unwrap(el);
  /* a block whose only content is one span holding text styles takes them
     itself (the span goes); */
  for (const el of [...body.querySelectorAll('*')].reverse()) {
    if (
      isSvg(el) ||
      el.localName === 'svg' ||
      (INLINE.test(el.localName) && !TEXT_TAGS.test(el.localName))
    )
      continue;
    for (let i = 0; i < 3; i++) {
      const kids = elementsOf(el);
      const loose = [...el.childNodes].some(
        (n) => n.nodeType === 3 && /\S/.test(n.data),
      );
      const only = kids.length === 1 && !loose ? kids[0] : null;
      if (
        !only ||
        !/^(span|font)$/.test(only.localName) ||
        elementsOf(only).some((k) => !INLINE.test(k.localName))
      )
        break;
      const theirs = parseStyle(only.getAttribute('style') || '');
      if (
        theirs.some((d) => BOXY.test(d.p)) ||
        [...only.attributes].some((a) => a.name !== 'style')
      )
        break;
      const mine = parseStyle(el.getAttribute('style') || '').filter(
        (d) => !theirs.some((t) => t.p === d.p),
      );
      const all = [...mine, ...theirs];
      all.length
        ? el.setAttribute('style', fmtStyle(all))
        : el.removeAttribute('style');
      unwrap(only);
    }
  }
  /* and a plain box holding only text and inline parts, its words all
     inside those parts, is one text layer: a span shown as a block. */
  for (const el of [...body.querySelectorAll('div')].reverse()) {
    const kids = elementsOf(el);
    const loose = [...el.childNodes].some(
      (n) => n.nodeType === 3 && /\S/.test(n.data),
    );
    if (loose || !kids.length || !wordsIn(el)) continue;
    // (Buttons in a row are a row, not a line of text.)
    if (
      kids.some(
        (k) =>
          !INLINE.test(k.localName) ||
          parseStyle(k.getAttribute('style') || '').some((x) => BOXY.test(x.p)),
      )
    )
      continue;
    const list = parseStyle(el.getAttribute('style') || '');
    const d = list.find((x) => x.p === 'display')?.v;
    if (d && !/^(block|inline-block)$/.test(d)) continue;
    if (el.hasAttribute('class')) continue;
    const span = doc.createElement('span');
    for (const { name, value } of el.attributes) span.setAttribute(name, value);
    if (!d)
      span.setAttribute(
        'style',
        fmtStyle([{ p: 'display', v: 'block', imp: false }, ...list]),
      );
    span.append(...el.childNodes);
    el.replaceWith(span);
  }

  // At the top: loose words go in a paragraph; space around is dropped.
  const parts = [];
  const made = new Set();
  let run = [];
  const flush = () => {
    if (run.some((n) => (n.nodeType === 3 ? /\S/.test(n.data) : true))) {
      const onlyEl = run.filter((n) => n.nodeType === 1);
      const words = run.some((n) => n.nodeType === 3 && /\S/.test(n.data));
      if (!words && onlyEl.length === 1) parts.push(onlyEl[0]);
      else {
        const p = doc.createElement('p');
        p.append(...run);
        made.add(p);
        parts.push(p);
      }
    }
    run = [];
  };
  for (const n of [...body.childNodes]) {
    if (
      n.nodeType === 1 &&
      !(
        INLINE.test(n.localName) &&
        n.localName !== 'svg' &&
        n.localName !== 'img'
      )
    ) {
      flush();
      parts.push(n);
    } else run.push(n);
  }
  flush();
  // An empty box at either end is where the selection just touched the
  // next one.
  const empty = (n) =>
    !n.childNodes.length &&
    !/^(img|svg|hr|input|textarea|select|video|audio|br)$/.test(n.localName);
  while (parts.length > 1 && empty(parts.at(-1))) parts.pop();
  while (parts.length > 1 && empty(parts[0])) parts.shift();
  if (!parts.length) return null;
  // Only words (a few copied from a paragraph), or a document editor's
  // text: the page's own text style suits them.
  const FORMAT =
    /^(span|a|b|strong|em|i|u|s|small|code|mark|sub|sup|font|br|abbr|cite|q|time)$/;
  const texty = (n, mine) =>
    (FORMAT.test(n.localName) || mine) &&
    !parseStyle(n.getAttribute('style') || '').some((d) => BOXY.test(d.p)) &&
    elementsOf(n).every((k) => texty(k, false));
  const plain =
    DOC_SOURCE.test(html) ||
    parts.every((n) =>
      texty(n, n.localName === 'p' && !n.hasAttribute('style') && made.has(n)),
    );
  return {
    html: parts.map((n) => n.outerHTML).join(''),
    parts: parts.length,
    plain,
    fonts: [...fonts.values()].map((f) => ({
      family: f.family,
      weights: [...f.weights].sort((a, b) => a - b),
      italic: f.italic,
    })),
  };
}

/* ---------- pictures ---------- */

/** The pictures `el` and what's inside it show by address (http, https, or
    a data: picture DATA_UPLOAD long or more): what goes into the library. */
export function pictureUrls(el) {
  const out = new Set();
  const add = (u) => {
    if (
      /^https?:\/\//i.test(u || '') ||
      (/^data:image\//i.test(u || '') && u.length >= DATA_UPLOAD)
    )
      out.add(u);
  };
  for (const e of [el, ...el.querySelectorAll('*')]) {
    const tag = e.localName;
    if (tag === 'img') add(e.getAttribute('src'));
    if (tag === 'video') add(e.getAttribute('poster'));
    if (tag === 'image')
      add(e.getAttribute('href') || e.getAttribute('xlink:href'));
    const st = e.getAttribute('style');
    if (st && /url\(/i.test(st))
      for (const d of parseStyle(st))
        if (PICTURE_PROPS.test(d.p))
          for (const m of d.v.matchAll(URL_RE)) add(m[1] ?? m[2] ?? m[3]);
  }
  return [...out];
}
/** What changes on element `el` once pictures have new addresses (`map`:
    old address → new): [{ n, v }], attributes to set. */
export function pictureSwaps(el, map) {
  const out = [];
  const tag = el.localName;
  const attr =
    tag === 'img'
      ? 'src'
      : tag === 'video'
        ? 'poster'
        : tag === 'image'
          ? el.hasAttribute('href')
            ? 'href'
            : 'xlink:href'
          : null;
  if (attr && map.has(el.getAttribute(attr)))
    out.push({ n: attr, v: map.get(el.getAttribute(attr)) });
  const st = el.getAttribute('style');
  if (st && /url\(/i.test(st)) {
    let hit = false;
    const list = parseStyle(st).map((d) => {
      if (!PICTURE_PROPS.test(d.p)) return d;
      const v = d.v.replace(URL_RE, (m, a, b, c) => {
        const u = a ?? b ?? c;
        if (!map.has(u)) return m;
        hit = true;
        return `url("${map.get(u)}")`;
      });
      return { ...d, v };
    });
    if (hit) out.push({ n: 'style', v: fmtStyle(list) });
  }
  return out;
}

/** Google Fonts' address for `font` ({ family, weights, italic }): the
    weights it's used at, or none named (the regular face). */
export function fontHref(
  { family, weights = [], italic = false },
  plain = false,
) {
  const name = family.trim().replace(/\s+/g, '+');
  if (plain || !weights.length)
    return `https://fonts.googleapis.com/css2?family=${name}&display=swap`;
  const ws = [
    ...new Set(
      weights.map((w) =>
        Math.min(900, Math.max(100, Math.round(w / 100) * 100)),
      ),
    ),
  ].sort((a, b) => a - b);
  const axes = italic
    ? `ital,wght@${[...ws.map((w) => `0,${w}`), ...ws.map((w) => `1,${w}`)].join(';')}`
    : `wght@${ws.join(';')}`;
  return `https://fonts.googleapis.com/css2?family=${name}:${axes}&display=swap`;
}
