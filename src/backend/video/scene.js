/* HTML scenes: motion design made as one HTML page (a Code node in format
   motion, or a scene of Fil's own in public/video-kit/<n>/scenes) that the
   video editor plays as a clip (sceneRender.js draws it frame by frame).
   A scene keeps to a few marks so it can be changed without being
   rewritten:
   - <meta name="fil:duration" content="5">: how long it plays, in seconds;
   - <meta name="fil:alpha" content="1">: it's see-through, drawn with what
     it doesn't paint left clear (its html and body with no background),
     so the lanes under it show (in a browser whose videos can be; else
     on black, as any other);
   - <video src="facet:asset/<id>">: a library video, played on its clock;
   - data-fil-text="key" (and data-fil-label="What it is") on an element
     whose words can be changed; a list's items are separated by " · ";
   - its colours as variables in its first :root rule (--bg, --ink,
     --accent…), which can be set without touching the rest;
   - its mode: the first :root rule's colours are its own mode's, light or
     dark (<html data-mode="dark">, or what its --bg says), and a
     :root[data-mode="light"] (or "dark") rule may give the other mode's;
     a page without one gets the other mode worked out from its own;
   - its fonts as variables in that rule: --font-display (headlines),
     --font-text and --font-mono (labels), each set by name from
     src/data/sceneFonts.js;
   - data-fil-image="key" (and data-fil-label, and data-fil-fit="cover" or
     "contain") on an element whose picture can be changed: what it draws
     shows until a library picture is set, which then fills it.
   A clip's changes are { t: { key: words }, v: { '--name': colour } (in
   light mode), vd: { … } (in dark mode), f: { '--font-…': 'Font name' },
   m: 'light' | 'dark', i: { key: library file id }, h: ['v:0.3.1', …] };
   i: the pictures its slots show; h: what it no longer draws,
   opened as layers (sceneLayers.js), each an element by its place from
   <body> down and how much of it: all of it (v), its box (b) or its
   words (t). */

import { sceneFont, fontStack, fontsHref } from '../../data/sceneFonts.js';

// How long a scene plays when it doesn't say, and at most.
/** How scenes are drawn (sceneRender.js, sceneRuntime.js, and the
    modern-screenshot they draw with), as a number in the name of each
    drawing kept on the disk (media.js), so one drawn before a change to
    them is drawn again. */
export const SCENE_DRAWN = 6;
export const SCENE_DUR = 5,
  SCENE_MAX = 60;
// A colour a variable can be set to: hex, rgb(), hsl(), oklch() or oklab().
const COLOR =
  /^(#[0-9a-f]{3,8}|(rgba?|hsla?|oklch|oklab|lab|lch)\(\s*[-0-9.%,/\sa-z]+\))$/i;
export const isColor = (v) => typeof v === 'string' && COLOR.test(v.trim());
// The longest words a field takes.
export const TEXT_MAX = 400;
export const MODES = ['light', 'dark'];

const parser = () => new DOMParser();

// What the usual colour and font variables are called.
const NAMES = {
  '--bg': 'Background',
  '--ink': 'Text',
  '--muted': 'Soft text',
  '--card': 'Cards',
  '--accent': 'Accent',
  '--accent-ink': 'On the accent',
  '--accent-2': 'Second accent',
  '--line': 'Lines',
  '--c1': 'First colour',
  '--c2': 'Second colour',
  '--c3': 'Third colour',
  '--font-display': 'Headlines',
  '--font-text': 'Text',
  '--font-mono': 'Labels',
};
/** "Accent ink" for --accent-ink, or its usual name. */
const nameOf = (v) =>
  NAMES[v] ||
  v
    .replace(/^--/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());

/** How long scene `html` plays, in seconds. */
export function sceneDuration(html) {
  const m = /<meta[^>]+name=["']fil:duration["'][^>]*>/i.exec(
    String(html || ''),
  );
  const v = m && parseFloat(/content=["']([\d.]+)/i.exec(m[0])?.[1]);
  return v > 0 ? Math.min(SCENE_MAX, v) : SCENE_DUR;
}

/** Whether scene `html` is see-through: <meta name="fil:alpha"> in it,
    content "1" (or true, yes). */
export function sceneAlpha(html) {
  const m = /<meta[^>]+name=["']fil:alpha["'][^>]*>/i.exec(String(html || ''));
  return !!m && /content=["']\s*(1|true|yes|on)\s*["']/i.test(m[0]);
}

const styles = (html) =>
  [...String(html || '').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1])
    .join('\n');
// The body of the first plain :root rule, and of the :root[data-mode="…"] one.
const rootRule = (css) => /:root\s*\{([^}]*)\}/.exec(css)?.[1] || '';
const modeRule = (css, mode) =>
  new RegExp(`:root\\[data-mode=["']?${mode}["']?\\]\\s*\\{([^}]*)\\}`).exec(
    css,
  )?.[1] || '';
const declared = (body) =>
  [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)].map((m) => [
    m[1],
    m[2].trim(),
  ]);
const colorsIn = (body) => declared(body).filter(([, v]) => isColor(v));

// ——— A little colour arithmetic, for a mode a page doesn't carry ———
function rgbOf(c) {
  const s = String(c || '').trim();
  let m = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(s);
  return m ? [+m[1], +m[2], +m[3]] : null;
}
const hex = (rgb) =>
  '#' +
  rgb
    .map((x) =>
      Math.round(Math.min(255, Math.max(0, x)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const lum = (rgb) => {
  const f = (x) =>
    (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
};
const BLACK = [0, 0, 0],
  WHITE = [255, 255, 255];

/** Colours `pairs` ([[name, value]], in mode `from`) as they'd be in the
    other mode: ground and text change places, cards, lines and soft text
    follow; accents keep. */
function otherMode(pairs, to) {
  const m = Object.fromEntries(pairs);
  const bg = rgbOf(m['--bg']),
    ink = rgbOf(m['--ink']);
  if (!bg || !ink) return pairs;
  const nb = to === 'dark' ? mix(ink, BLACK, 0.25) : mix(ink, WHITE, 0.5);
  const ni = to === 'dark' ? mix(bg, WHITE, 0.35) : mix(bg, BLACK, 0.2);
  const set = {
    '--bg': nb,
    '--ink': ni,
    '--card': to === 'dark' ? mix(nb, ni, 0.08) : mix(nb, WHITE, 0.7),
    '--line': mix(nb, ni, to === 'dark' ? 0.16 : 0.12),
    '--muted': mix(nb, ni, 0.56),
  };
  return pairs.map(([k, v]) => [k, set[k] ? hex(set[k]) : v]);
}

/** Scene `html`'s own mode: what its <html data-mode> says, else what its
    --bg is (dark when it's dark). */
export function sceneMode(html) {
  const tag = /<html[^>]*>/i.exec(String(html || ''))?.[0] || '';
  const said = /data-mode=["']?(light|dark)/i.exec(tag)?.[1];
  if (said) return said.toLowerCase();
  const bg = rgbOf(
    colorsIn(rootRule(styles(html))).find(([k]) => k === '--bg')?.[1],
  );
  return bg && lum(bg) < 0.2 ? 'dark' : 'light';
}

const asList = (pairs) =>
  pairs.map(([name, value]) => ({ name, label: nameOf(name), value }));

/** The colour variables of `html` in mode `mode` (its own when left out),
    in order: [{ name, label, value }]. */
export function sceneColors(html, mode) {
  const css = styles(html);
  const own = colorsIn(rootRule(css));
  const def = sceneMode(html);
  if (!mode || mode === def || !own.length) return asList(own);
  const other = Object.fromEntries(colorsIn(modeRule(css, mode)));
  if (Object.keys(other).length)
    return asList(own.map(([k, v]) => [k, other[k] || v]));
  return asList(otherMode(own, mode));
}

/** The font variables of `html`'s first :root rule: [{ name, label, value }]
    (value: the first family named). */
export function sceneFonts(html) {
  return declared(rootRule(styles(html)))
    .filter(([k, v]) => /^--font(-|$)/.test(k) && !isColor(v))
    .map(([name, v]) => ({
      name,
      label: nameOf(name),
      value: v
        .split(',')[0]
        .trim()
        .replace(/^["']|["']$/g, ''),
    }));
}

/** What can be changed in scene `html`: { dur, title, texts: [{ key,
    label, text, list }], colors (in its own mode), mode, palettes: { light,
    dark }, fonts }. `parse` reads HTML (a DOMParser). */
export function sceneInfo(html, parse = parser()) {
  const doc = parse.parseFromString(String(html || ''), 'text/html');
  const seen = new Set();
  const texts = [];
  for (const el of doc.querySelectorAll('[data-fil-text]')) {
    const key = el.getAttribute('data-fil-text');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    texts.push({
      key,
      label: el.getAttribute('data-fil-label') || nameOf(key),
      text,
      list: text.includes(' · '),
    });
  }
  const images = [];
  for (const el of doc.querySelectorAll('[data-fil-image]')) {
    const key = el.getAttribute('data-fil-image');
    if (!KEY.test(key || '') || images.some((x) => x.key === key)) continue;
    images.push({
      key,
      label: el.getAttribute('data-fil-label') || nameOf(key),
      fit: fitOf(el),
    });
  }
  return {
    dur: sceneDuration(html),
    title: (doc.querySelector('title')?.textContent || '').trim(),
    texts,
    images,
    colors: sceneColors(html),
    mode: sceneMode(html),
    palettes: {
      light: sceneColors(html, 'light'),
      dark: sceneColors(html, 'dark'),
    },
    fonts: sceneFonts(html),
    ...(sceneAlpha(html) ? { alpha: true } : {}),
  };
}

const cleanColors = (o) => {
  const out = {};
  for (const [k, s] of Object.entries(o || {}))
    if (/^--[\w-]{1,40}$/.test(k) && isColor(s)) out[k] = s.trim();
  return out;
};
const some = (o) => Object.keys(o).length > 0;

// A field's key, and a library file's id (a picture a slot shows).
const KEY = /^[\w-]{1,40}$/;
const FILE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// How a slot's picture fills it: covering it (cropped), or whole.
const fitOf = (el) =>
  el.getAttribute('data-fil-fit') === 'contain' ? 'contain' : 'cover';

// What a scene no longer draws, at most this many (sceneLayers.js).
const HIDE = /^[vbtc]:\d{1,4}(\.\d{1,4}){0,30}$/;
const HIDE_MAX = 400;
/** Changes `custom` ({ t, v, vd, f, m, i, h }) kept to what a scene can
    take: words of keys it has, colours that are colours, fonts Fil has, a
    mode, library files for its pictures, elements it no longer draws. */
export function cleanCustom(custom) {
  const t = {},
    f = {},
    i = {};
  for (const [k, s] of Object.entries(custom?.t || {}))
    if (KEY.test(k) && typeof s === 'string') t[k] = s.slice(0, TEXT_MAX);
  for (const [k, id] of Object.entries(custom?.i || {}))
    if (KEY.test(k) && typeof id === 'string' && FILE_ID.test(id)) i[k] = id;
  for (const [k, s] of Object.entries(custom?.f || {}))
    if (/^--font[\w-]{0,30}$/.test(k) && sceneFont(s)) f[k] = sceneFont(s).name;
  const v = cleanColors(custom?.v),
    vd = cleanColors(custom?.vd);
  const m = MODES.includes(custom?.m) ? custom.m : null;
  const h = Array.isArray(custom?.h)
    ? [
        ...new Set(
          custom.h.filter((x) => typeof x === 'string' && HIDE.test(x)),
        ),
      ].slice(0, HIDE_MAX)
    : [];
  return {
    ...(some(t) ? { t } : {}),
    ...(some(v) ? { v } : {}),
    ...(some(vd) ? { vd } : {}),
    ...(some(f) ? { f } : {}),
    ...(m ? { m } : {}),
    ...(some(i) ? { i } : {}),
    ...(h.length ? { h } : {}),
  };
}
// How each part of an element is no longer drawn (`c`: its camera's
// move, which its layers' group makes now).
const HIDDEN = {
  v: 'visibility:hidden!important',
  b: 'background:none!important;border-color:transparent!important;box-shadow:none!important',
  t: 'color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important',
  c: 'transform:none!important',
};
/** The CSS that keeps a scene from drawing elements `h` (cleanCustom's). */
export const hiddenCss = (h) =>
  (h || [])
    .map((x) => {
      const [how, path] = x.split(':');
      return `body${path
        .split('.')
        .map((i) => `>:nth-child(${+i + 1})`)
        .join('')}{${HIDDEN[how]}}`;
    })
    .join('');

const ruleOf = (sel, o, important) =>
  `${sel}{${Object.entries(o)
    .map(([k, s]) => `${k}:${s}${important ? ' !important' : ''}`)
    .join(';')}}`;

/** Scene `html` with changes `custom`: its marked words, its mode, its
    colours in each mode and its fonts; `faces(name)` gives a workspace
    font's @font-face rules (workspaceFonts.js), which the scene then
    carries. */
export function customize(html, custom, parse = parser(), faces = null) {
  const { t, v, vd, f, m, i, h } = cleanCustom(custom);
  if (!t && !v && !vd && !f && !m && !i && !h) return html;
  const doc = parse.parseFromString(String(html || ''), 'text/html');
  const head = doc.head || doc.documentElement;
  const add = (attr, text) => {
    const style = doc.createElement('style');
    style.setAttribute(attr, '');
    style.textContent = text;
    head.appendChild(style);
  };
  if (t)
    for (const el of doc.querySelectorAll('[data-fil-text]')) {
      const k = el.getAttribute('data-fil-text');
      if (k in t) el.textContent = t[k];
    }
  // A slot's picture in place of what it drew, by its library address
  // (media.js writes the picture in when it's drawn).
  if (i)
    for (const el of doc.querySelectorAll('[data-fil-image]')) {
      const id = i[el.getAttribute('data-fil-image')];
      if (!id) continue;
      const src = `facet:asset/${id}`;
      const style = `display:block;width:100%;height:100%;object-fit:${fitOf(el)}`;
      if (el.tagName === 'IMG') {
        el.setAttribute('src', src);
        el.removeAttribute('srcset');
        continue;
      }
      const img = doc.createElement('img');
      img.setAttribute('src', src);
      img.setAttribute('alt', '');
      img.setAttribute('data-fil-picture', '');
      img.setAttribute('style', style);
      el.replaceChildren(img);
    }
  if (m || v || vd) {
    const def = sceneMode(html),
      mode = m || def,
      css = styles(html);
    doc.documentElement.setAttribute('data-mode', mode);
    // A mode the page doesn't carry: its colours, worked out from its own.
    if (mode !== def && !modeRule(css, mode).trim()) {
      const own = colorsIn(rootRule(css));
      if (own.length)
        add(
          'data-fil-mode',
          ruleOf(
            `:root[data-mode="${mode}"]`,
            Object.fromEntries(otherMode(own, mode)),
          ),
        );
    }
    // Before modes, a clip's `v` was its page's own colours: on a page
    // made dark that carries no other mode, it still is.
    const legacy =
      v && !vd && !m && def === 'dark' && !/:root\[data-mode/.test(css);
    const sets = [
      v && ruleOf(`:root[data-mode="${legacy ? 'dark' : 'light'}"]`, v, true),
      vd && ruleOf(':root[data-mode="dark"]', vd, true),
    ].filter(Boolean);
    if (sets.length) add('data-fil-custom', sets.join(''));
  }
  if (f) {
    const vars = {},
      load = [],
      own = [];
    const loaded = [
      ...doc.querySelectorAll('link[href*="fonts.googleapis.com"]'),
    ]
      .map((l) => l.getAttribute('href') || '')
      .join(' ');
    for (const [k, name] of Object.entries(f)) {
      const font = sceneFont(name);
      vars[k] = fontStack(font);
      if (k === '--font-display') {
        vars['--display-weight'] = String(font.weight);
        vars['--display-track'] = font.track;
      }
      // A font on someone's computer has no address: drawn where it's
      // installed, or anywhere once it's the workspace's.
      if (
        font.css &&
        !loaded.includes(`family=${font.css.split(':')[0]}`) &&
        !load.includes(font)
      )
        load.push(font);
      const css = font.local && faces?.(font.name);
      if (css && !own.includes(css)) own.push(css);
    }
    if (load.length) {
      const link = doc.createElement('link');
      link.setAttribute('rel', 'stylesheet');
      link.setAttribute('crossorigin', 'anonymous');
      link.setAttribute('href', fontsHref(load));
      head.appendChild(link);
    }
    if (own.length) add('data-fil-font', own.join('\n'));
    add('data-fil-fonts', ruleOf(':root', vars, true));
  }
  // Opened as layers: what the layers now draw.
  if (h) add('data-fil-hide', hiddenCss(h));
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

/** A short, steady name for changes `custom`, for keeping what's drawn. */
export function sceneHash(custom) {
  const c = cleanCustom(custom);
  const sorted = (o) =>
    Object.fromEntries(
      Object.keys(o || {})
        .sort()
        .map((k) => [k, o[k]]),
    );
  const parts = [sorted(c.t), sorted(c.v)];
  if (c.vd || c.f || c.m || c.h || c.i)
    parts.push(sorted(c.vd), sorted(c.f), c.m || '');
  if (c.h || c.i) parts.push(c.h || []);
  if (c.i) parts.push(sorted(c.i));
  const s = JSON.stringify(parts);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
