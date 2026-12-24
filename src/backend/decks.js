/* Slides: a deck kept as data, a JSON file (DECK_MIME), shown and edited
   the way Keynote, PowerPoint and Figma Slides do (deck/): slides of text,
   shapes and pictures placed on a 1920 × 1080 stage, a theme's colours and
   fonts, transitions between slides and builds that bring things in one
   click at a time; presented full screen and exported as PowerPoint (which
   Keynote opens) and PDF.

   - A deck: { title, theme, look, mode, fonts: { display, text, mono },
     slides }. `theme` is one of THEMES, the design its slides were laid
     out in; `look` and `mode` its colours (LOOKS, dark or light) and
     `fonts` its type, each the theme's own until changed.
   - A slide: { id, layout, bg, deco, transition: { fx, dir, dur }, notes,
     skip, els }. `bg` is null (the theme's ground) or { color, image,
     dim }; `deco` false hides the theme's decoration (the dot grid);
     `transition` is how this slide arrives.
   - An element: { id, type: text | shape | image, x, y, w, h, rot,
     opacity, build }, on the stage in pixels, in front of the ones before
     it. Text has `text` (lines; **bold**, *italic* and ==accent== within
     a line) and `style` { font, size, weight, color, align, valign, lh,
     ls, upper, italic, list, plate, dot }; a shape `shape` (rect, ellipse,
     line, arrow, triangle, half, dots, rules), `fill`, `stroke`, `sw`,
     `radius`; a picture `src` (facet:asset/<id> or a link) and `fit`; a
     video, a page (a Code node's HTML, playing) or a 3D model (model)
     `src` (facet:asset/<id>), a video's `fit`. A browser is a web page
     live on the slide, used by the pointer when presenting: `url` (a
     site's http or https address, MAX_LINK long at most, or a page made in
     Fil, facet:asset/<id>), `frame` (FRAMES: a browser window, a phone, a
     tablet, a laptop, a desktop screen or none), `mode` (dark, else the
     frame's light), `fill` (the frame's own colour), `shadow` (false: none),
     `radius` (its corners, else the frame's own), `zoom` (the page's
     scale) and, kept by the editor, `src`, a picture of the page (for
     exports and thumbnails), and `framed` false when the site refuses to
     be shown in other sites' frames. A thing being made for it
     (deck/GeneratePop.jsx) has `making` { job, kind, model }: the run,
     what it makes (image, video, code, 3d) and its model's name.
     Colours are the theme's (ink, accent…, TOKENS) or #hex; fonts its
     roles (display, text, mono) or a font's name.
   - `link`: any element's web address (http or https, MAX_LINK long at
     most), opened in a new browser tab when it's clicked as the slides are
     presented, and kept as a link in the PDF and PowerPoint. A browser
     has none: its site is its link (elLink).
   - `build`: { fx, by, start, delay, dur, order }: how it comes in, all
     at once or by line or word, on a click or after the one before.
   - A slide written as an outline (a `layout` and its words, no `els`)
     is laid out from its theme (readDeck), so a model can write a deck
     as words.

   Plain functions on data, for the browser and the server alike. */

import { referenceEls } from './deck/referenceLayouts.js';
import { SCENE_LOOKS } from '../data/sceneStyles.js';
import { SCENE_FONTS, TYPE_PAIRS, sceneFont } from '../data/sceneFonts.js';

export const DECK_MIME = 'application/vnd.fil.deck+json';
export const DECK_W = 1920;
export const DECK_H = 1080;
const MAX_SLIDES = 300;
const MAX_ELS = 200;
const MAX_TEXT = 6000;

const plain = (message) => Object.assign(new Error(message), { plain: true });
const str = (v, max) =>
  typeof v === 'string'
    ? v.slice(0, max)
    : typeof v === 'number'
      ? String(v)
      : '';
const num = (v, lo, hi, d) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n)
    ? Math.min(hi, Math.max(lo, n))
    : d;
};
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const pick = (v, list, d) => (list.includes(v) ? v : d);

/* ---------- colours, looks and type ---------- */

// The names a colour can be given by: the look's own, so a deck changes
// colour with its look.
export const TOKENS = [
  'bg',
  'ink',
  'muted',
  'card',
  'line',
  'accent',
  'accentInk',
  'c1',
  'c2',
  'c3',
];
const VAR = {
  bg: '--bg',
  ink: '--ink',
  muted: '--muted',
  card: '--card',
  line: '--line',
  accent: '--accent',
  accentInk: '--accent-ink',
  c1: '--c1',
  c2: '--c2',
  c3: '--c3',
};
const pal = (bg, ink, muted, card, line, accent, accentInk, c1, c2, c3) => ({
  bg,
  ink,
  muted,
  card,
  line,
  accent,
  accentInk,
  c1,
  c2,
  c3,
});
const fromScene = (v) => Object.fromEntries(TOKENS.map((t) => [t, v[VAR[t]]]));
/* Looks: the motion scenes' own (sceneStyles.js SCENE_LOOKS), each with
   a dark and a light side, and two of the slides' own: Paper (cream and orange) and
   Studio (a black stage). */
export const LOOKS = [
  ...SCENE_LOOKS.map((l) => ({
    id: l.id,
    name: l.name,
    about: l.about,
    dark: fromScene(l.dark),
    light: fromScene(l.light),
  })),
  {
    id: 'paper',
    name: 'Paper',
    about: 'Cream paper and ink with one orange accent, or warm charcoal.',
    light: pal(
      '#f3f1eb',
      '#151412',
      '#6f6b62',
      '#ffffff',
      '#dcd8ce',
      '#ef6a2b',
      '#ffffff',
      '#ef6a2b',
      '#151412',
      '#a8a397',
    ),
    dark: pal(
      '#151412',
      '#f3f1eb',
      '#9a958a',
      '#1f1d1a',
      '#34312c',
      '#ff7a3d',
      '#151412',
      '#ff7a3d',
      '#f3f1eb',
      '#7d786d',
    ),
  },
  {
    id: 'studio',
    name: 'Studio',
    about:
      'A black stage, white type and a cool glow, or a pale grey cyclorama.',
    dark: pal(
      '#050506',
      '#f5f5f7',
      '#8e9098',
      '#111215',
      '#24252a',
      '#9fb4ff',
      '#07080b',
      '#ffcf8a',
      '#ff8fb1',
      '#8fd3ff',
    ),
    light: pal(
      '#ececee',
      '#101114',
      '#6b6d74',
      '#ffffff',
      '#d4d5da',
      '#3a55e0',
      '#ffffff',
      '#d9932f',
      '#d24d78',
      '#2f86c8',
    ),
  },
  {
    id: 'aurora',
    name: 'Aurora',
    about: 'Deep ink lit violet, pink and sky, or pale lilac.',
    dark: pal(
      '#0b0a1a',
      '#f7f5ff',
      '#a5a2c4',
      '#17152d',
      '#2b2847',
      '#c4b6ff',
      '#0b0a1a',
      '#ff9fd0',
      '#7fd5ff',
      '#ffd18c',
    ),
    light: pal(
      '#f7f5ff',
      '#16133a',
      '#6c6994',
      '#ffffff',
      '#e3dff6',
      '#6a4cf0',
      '#ffffff',
      '#e0559b',
      '#2e9bdc',
      '#e09a2e',
    ),
  },
  {
    id: 'sunset',
    name: 'Sunset',
    about: 'A warm dusk behind white type, or peach paper.',
    dark: pal(
      '#1c0c1c',
      '#fff7f2',
      '#e8c3c4',
      '#2b1530',
      '#4b2a48',
      '#ffd27d',
      '#1c0c1c',
      '#ff8a5b',
      '#ff5f8f',
      '#a77bff',
    ),
    light: pal(
      '#fff3ea',
      '#2a1020',
      '#8b6471',
      '#ffffff',
      '#f2d8cd',
      '#e2513a',
      '#ffffff',
      '#f2a03d',
      '#d93d75',
      '#7a4fe0',
    ),
  },
  {
    id: 'pop',
    name: 'Pop',
    about: 'Cream with coral, cobalt and sun-yellow, or warm ink.',
    light: pal(
      '#fbf6ee',
      '#1a1714',
      '#6e665c',
      '#ffffff',
      '#e9e0d2',
      '#ff5a36',
      '#ffffff',
      '#2f5bff',
      '#ffc531',
      '#2fbf8c',
    ),
    dark: pal(
      '#17140f',
      '#fbf6ee',
      '#a39a8c',
      '#241f19',
      '#3a342b',
      '#ff6a45',
      '#17140f',
      '#5b7dff',
      '#ffcf4d',
      '#3fd09c',
    ),
  },
  {
    id: 'film',
    name: 'Film',
    about: 'Warm paper round dark photographs, or a dark room lit amber.',
    light: pal(
      '#e8e3da',
      '#15110d',
      '#7a7266',
      '#f3efe7',
      '#d3ccbf',
      '#b8682f',
      '#ffffff',
      '#e2a467',
      '#6e7884',
      '#1d1813',
    ),
    dark: pal(
      '#110d0a',
      '#f2ece2',
      '#a39a8c',
      '#1c1712',
      '#3a322a',
      '#e2a467',
      '#1a120c',
      '#c4733c',
      '#8a95a2',
      '#f2ece2',
    ),
  },
  {
    id: 'blueprint',
    name: 'Blueprint',
    about: 'White drawing paper and cobalt lines, or a blueprint’s deep blue.',
    light: pal(
      '#ffffff',
      '#141a2e',
      '#5d6475',
      '#f5f7ff',
      '#dfe5f7',
      '#2f54eb',
      '#ffffff',
      '#ef3e4a',
      '#93a8f8',
      '#141a2e',
    ),
    dark: pal(
      '#0b1340',
      '#eef2ff',
      '#9ba7d8',
      '#111b55',
      '#27327e',
      '#86a0ff',
      '#0b1340',
      '#ff6b74',
      '#c2cfff',
      '#eef2ff',
    ),
  },
  {
    id: 'keycap',
    name: 'Keycap',
    about: 'Warm black, cream keycaps and copper, or the cream side.',
    dark: pal(
      '#0e0b09',
      '#f0e7d7',
      '#8f877b',
      '#1a1612',
      '#36302a',
      '#d27a40',
      '#160e08',
      '#efe5d1',
      '#7d8794',
      '#a85d2e',
    ),
    light: pal(
      '#f2ece1',
      '#15110d',
      '#7a7266',
      '#fbf7ef',
      '#d9d0c1',
      '#c4652e',
      '#ffffff',
      '#1b1612',
      '#6d7783',
      '#a85d2e',
    ),
  },
  {
    id: 'dusk',
    name: 'Dusk',
    about: 'Dusk presentation colours.',
    dark: pal(
      '#514d59',
      '#faf5ef',
      '#d5cbd1',
      '#65616d',
      '#89838e',
      '#e9d5b7',
      '#34303d',
      '#b6b4c7',
      '#d6a786',
      '#a7b9b4',
    ),
    light: pal(
      '#514d59',
      '#faf5ef',
      '#d5cbd1',
      '#65616d',
      '#89838e',
      '#e9d5b7',
      '#34303d',
      '#b6b4c7',
      '#d6a786',
      '#a7b9b4',
    ),
  },
  {
    id: 'gilded',
    name: 'Gilded',
    about: 'Gilded presentation colours.',
    dark: pal(
      '#0a1b30',
      '#ffffff',
      '#b5c4d5',
      '#122d49',
      '#36506b',
      '#d39a5e',
      '#0a1b30',
      '#b7cce2',
      '#7599bc',
      '#ffffff',
    ),
    light: pal(
      '#0a1b30',
      '#ffffff',
      '#b5c4d5',
      '#122d49',
      '#36506b',
      '#d39a5e',
      '#0a1b30',
      '#b7cce2',
      '#7599bc',
      '#ffffff',
    ),
  },
  {
    id: 'toybox',
    name: 'Toybox',
    about: 'Toybox presentation colours.',
    dark: pal(
      '#3058ef',
      '#fffdf4',
      '#e3eaff',
      '#2447cc',
      '#6680ed',
      '#f5e66b',
      '#172040',
      '#f58e7c',
      '#a1c4f1',
      '#f4eddc',
    ),
    light: pal(
      '#3058ef',
      '#fffdf4',
      '#e3eaff',
      '#2447cc',
      '#6680ed',
      '#f5e66b',
      '#172040',
      '#f58e7c',
      '#a1c4f1',
      '#f4eddc',
    ),
  },
  {
    id: 'sketch',
    name: 'Sketch',
    about: 'Sketch presentation colours.',
    dark: pal(
      '#ffffff',
      '#14273f',
      '#51647b',
      '#edf5fc',
      '#b6c9dc',
      '#315e91',
      '#ffffff',
      '#7da4c4',
      '#14273f',
      '#aebbc9',
    ),
    light: pal(
      '#ffffff',
      '#14273f',
      '#51647b',
      '#edf5fc',
      '#b6c9dc',
      '#315e91',
      '#ffffff',
      '#7da4c4',
      '#14273f',
      '#aebbc9',
    ),
  },
  {
    id: 'vellum',
    name: 'Vellum',
    about: 'Vellum presentation colours.',
    dark: pal(
      '#f6efdf',
      '#30252d',
      '#76636a',
      '#fff9ed',
      '#d9cdb9',
      '#bc4c27',
      '#fff7e8',
      '#ab7b60',
      '#827287',
      '#382336',
    ),
    light: pal(
      '#f6efdf',
      '#30252d',
      '#76636a',
      '#fff9ed',
      '#d9cdb9',
      '#bc4c27',
      '#fff7e8',
      '#ab7b60',
      '#827287',
      '#382336',
    ),
  },
  {
    id: 'blackout',
    name: 'Blackout',
    about: 'Blackout presentation colours.',
    dark: pal(
      '#080808',
      '#f4f4f1',
      '#b2b2ac',
      '#171717',
      '#3e3e3c',
      '#eeeeea',
      '#111111',
      '#a6a6a1',
      '#72726e',
      '#cececa',
    ),
    light: pal(
      '#080808',
      '#f4f4f1',
      '#b2b2ac',
      '#171717',
      '#3e3e3c',
      '#eeeeea',
      '#111111',
      '#a6a6a1',
      '#72726e',
      '#cececa',
    ),
  },
];
export const LOOK_BY_ID = Object.fromEntries(LOOKS.map((l) => [l.id, l]));
/** Deck `deck`'s colours: its look's, on its side. */
export const paletteOf = (deck) => {
  const l = LOOK_BY_ID[deck?.look] || LOOK_BY_ID.fil;
  return l[deck?.mode === 'light' ? 'light' : 'dark'] || l.dark;
};
/** Colour `c` (a token or #hex) in palette `p`. */
export const colorOf = (c, p) => (c && TOKENS.includes(c) ? p[c] : c || null);
const COLOR =
  /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\)|transparent)$/i;
const readColor = (c, d) =>
  typeof c === 'string' && (TOKENS.includes(c) || COLOR.test(c.trim()))
    ? c.trim()
    : d;

// The type pairings of the scenes (sceneFonts.js TYPE_PAIRS) and three more
// of the slides' own.
export const PAIRS = [
  ...TYPE_PAIRS.map((p) => ({
    id: p.id,
    name: p.name,
    about: p.about,
    fonts: {
      display: p.fonts['--font-display'],
      text: p.fonts['--font-text'],
      mono: p.fonts['--font-mono'],
    },
  })),
  {
    id: 'grotesk',
    name: 'Space Grotesk',
    about: 'Space Grotesk headlines and text, JetBrains Mono labels.',
    fonts: {
      display: 'Space Grotesk',
      text: 'Space Grotesk',
      mono: 'JetBrains Mono',
    },
  },
  {
    id: 'syne',
    name: 'Syne',
    about: 'Syne headlines, Manrope text, Geist Mono labels.',
    fonts: { display: 'Syne', text: 'Manrope', mono: 'Geist Mono' },
  },
  {
    id: 'condensed',
    name: 'Condensed',
    about: 'Anton headlines, Geist text and mono labels.',
    fonts: { display: 'Anton', text: 'Geist', mono: 'Geist Mono' },
  },
];
export const PAIR_BY_ID = Object.fromEntries(PAIRS.map((p) => [p.id, p]));
export const FONT_ROLES = ['display', 'text', 'mono'];
export const FONT_NAMES = SCENE_FONTS.map((f) => f.name);
/** The font family element style `font` names in deck `deck`: a role's
    font or the font named. */
export const fontName = (font, deck) => {
  const f = FONT_ROLES.includes(font) ? deck?.fonts?.[font] : font;
  return sceneFont(f)?.name || deck?.fonts?.text || 'Geist';
};
/** The fonts a deck uses, for loading. */
export function fontsOf(deck) {
  const names = new Set(Object.values(deck?.fonts || {}));
  if (deck?.theme === 'dusk') names.add('Instrument Serif');
  for (const s of deck?.slides || [])
    for (const e of s.els || [])
      if (
        e.type === 'text' &&
        e.style?.font &&
        !FONT_ROLES.includes(e.style.font)
      )
        names.add(e.style.font);
  return [...names].map(sceneFont).filter(Boolean);
}
/** Deck `deck` with font `from` in `to` wherever it's set: a theme role's,
    or a text's or table's own. */
export function replaceFont(deck, from, to) {
  const swap = (e) =>
    e.style?.font === from ? { ...e, style: { ...e.style, font: to } } : e;
  return {
    ...deck,
    fonts: Object.fromEntries(
      Object.entries(deck.fonts || {}).map(([r, f]) => [
        r,
        f === from ? to : f,
      ]),
    ),
    slides: deck.slides.map((s) => ({ ...s, els: (s.els || []).map(swap) })),
  };
}

/* ---------- themes ---------- */

/* Themes: designs a deck's slides are laid out in (LAYOUTS), taken from
   Fil's motion design scenes and films: their grounds (a dot grid, ruled
   lines, a spotlight), their type and how they move (Kinetic type's
   words slamming up out of masks, Product UI's lists rising 40 ms apart,
   Flat explainer's pops). Each sets the look, the fonts, its decoration
   behind every slide, its motifs on the slides themselves, and the
   transition and builds its slides start with. */
const THEME = (id, name, about, o) => ({
  id,
  name,
  about,
  align: 'left',
  title: { size: 124, weight: 560, ls: -0.045, lh: 1.02 },
  heading: { size: 80 },
  label: {},
  radius: 20,
  fx: 'rise',
  list: 'rise',
  tr: { fx: 'dissolve', dur: 0.8 },
  ...o,
});
export const THEMES = [
  THEME(
    'thread',
    'Thread',
    'Near-black with a dot grid, Geist and mono labels',
    {
      short: 'Dark, a dot grid, mono labels',
      look: 'fil',
      mode: 'dark',
      pair: 'geist',
      deco: 'dots',
      label: { dot: 'accent' },
      tr: { fx: 'magic', dur: 0.9 },
    },
  ),
  THEME('paper', 'Paper', 'Cream paper and ink, one orange accent on plates', {
    short: 'Cream paper, one orange accent',
    look: 'paper',
    mode: 'light',
    pair: 'tight',
    deco: 'none',
    align: 'center',
    title: { size: 112, weight: 600, ls: -0.04, lh: 1.04 },
    label: { plate: 'accent' },
    motif: 'dots',
    fx: 'mask',
    tr: { fx: 'dissolve', dur: 0.7 },
  }),
  THEME(
    'ruled',
    'Ruled',
    'Thin ruled lines and a baseline grid, notes in the margin',
    {
      short: 'Ruled lines, notes in margins',
      look: 'paper',
      mode: 'light',
      pair: 'geist',
      deco: 'rules',
      title: { size: 116, weight: 520, ls: -0.04, lh: 1.04 },
      motif: 'rule',
      fx: 'wipe',
      list: 'wipe',
      tr: { fx: 'push', dir: 'up', dur: 0.8 },
    },
  ),
  THEME(
    'showcase',
    'Showcase',
    'A sun on the horizon, label plates, catalogue captions',
    {
      short: 'A sun on the horizon',
      look: 'paper',
      mode: 'light',
      pair: 'tight',
      deco: 'horizon',
      title: { size: 112, weight: 600, ls: -0.04, lh: 1.04 },
      label: { plate: 'ink' },
      motif: 'sun',
      radius: 4,
      tr: { fx: 'move', dir: 'up', dur: 0.9 },
    },
  ),
  THEME(
    'kinetic',
    'Kinetic',
    'Huge heavy type, black and white with one signal red',
    {
      short: 'Huge type, one signal red',
      look: 'mono',
      mode: 'dark',
      pair: 'tight',
      deco: 'none',
      title: { size: 172, weight: 800, ls: -0.055, lh: 0.94 },
      heading: { size: 104 },
      motif: 'bar',
      radius: 0,
      fx: 'mask',
      list: 'mask',
      tr: { fx: 'push', dir: 'left', dur: 0.6 },
    },
  ),
  THEME(
    'explainer',
    'Explainer',
    'Deep navy and warm yellow, flat shapes on rounded plates',
    {
      short: 'Navy, yellow, flat shapes',
      look: 'cobalt',
      mode: 'dark',
      pair: 'bricolage',
      deco: 'shapes',
      align: 'center',
      title: { size: 116, weight: 640, ls: -0.045, lh: 1.02 },
      label: { plate: 'accent' },
      radius: 32,
      fx: 'pop',
      list: 'pop',
      tr: { fx: 'zoom', dur: 0.7 },
    },
  ),
  THEME(
    'volt',
    'Volt',
    'Graphite with an electric lime accent on a fine grid',
    {
      short: 'Graphite and lime on a grid',
      look: 'volt',
      mode: 'dark',
      pair: 'grotesk',
      deco: 'grid',
      title: { size: 120, weight: 560, ls: -0.045, lh: 1.02 },
      label: { dot: 'accent' },
      radius: 12,
      fx: 'wipe',
      tr: { fx: 'wipe', dir: 'left', dur: 0.7 },
    },
  ),
  THEME(
    'studio',
    'Cinematic',
    'A dark studio under a soft spotlight, small precise type',
    {
      short: 'A dark studio, a spotlight',
      look: 'studio',
      mode: 'dark',
      pair: 'tight',
      deco: 'spot',
      align: 'center',
      title: { size: 96, weight: 500, ls: -0.035, lh: 1.08 },
      heading: { size: 68 },
      fx: 'blur',
      list: 'blur',
      tr: { fx: 'dissolve', dur: 1.2 },
    },
  ),
  THEME(
    'aurora',
    'Aurora',
    'Soft violet, pink and sky light behind bold type',
    {
      short: 'Soft light, bold type',
      look: 'aurora',
      mode: 'dark',
      pair: 'funnel',
      deco: 'mesh',
      title: { size: 128, weight: 600, ls: -0.045, lh: 1.0 },
      label: { dot: 'accent' },
      radius: 28,
      fx: 'rise',
      list: 'rise',
      tr: { fx: 'magic', dur: 0.9 },
    },
  ),
  THEME(
    'swiss',
    'Swiss',
    'White, black and one red on a strict grid, in bold sans',
    {
      short: 'White, black and red on a grid',
      look: 'mono',
      mode: 'light',
      pair: 'tight',
      deco: 'frame',
      title: { size: 140, weight: 700, ls: -0.05, lh: 0.98 },
      heading: { size: 88 },
      motif: 'rule',
      radius: 0,
      fx: 'wipe',
      list: 'rise',
      tr: { fx: 'push', dir: 'left', dur: 0.7 },
    },
  ),
  THEME('pop', 'Pop', 'Cream with bright blocks of colour and rounded cards', {
    short: 'Bright blocks, rounded cards',
    look: 'pop',
    mode: 'light',
    pair: 'bricolage',
    deco: 'blocks',
    title: { size: 128, weight: 700, ls: -0.05, lh: 1.0 },
    label: { plate: 'accent' },
    radius: 40,
    fx: 'pop',
    list: 'pop',
    tr: { fx: 'move', dir: 'up', dur: 0.7 },
  }),
  THEME('sunset', 'Sunset', 'A warm dusk gradient behind large serif type', {
    short: 'A warm dusk gradient',
    look: 'sunset',
    mode: 'dark',
    pair: 'fraunces',
    deco: 'glow',
    align: 'center',
    title: { size: 132, weight: 500, ls: -0.03, lh: 1.02 },
    radius: 24,
    fx: 'blur',
    list: 'fade',
    tr: { fx: 'dissolve', dur: 1.0 },
  }),
  THEME(
    'film',
    'Film',
    'Dark photographs in rounded frames on warm paper, light type, the name huge',
    {
      short: 'Framed photos, the name huge',
      look: 'film',
      mode: 'light',
      pair: 'tight',
      deco: 'none',
      title: { size: 120, weight: 300, ls: -0.05, lh: 0.98 },
      heading: { size: 84 },
      motif: 'film',
      radius: 32,
      fx: 'blur',
      list: 'fade',
      tr: { fx: 'dissolve', dur: 1.0 },
    },
  ),
  THEME(
    'blueprint',
    'Blueprint',
    'Cobalt lines on a drawing grid, crop marks and mono callouts',
    {
      short: 'A drawing grid, cobalt lines',
      look: 'blueprint',
      mode: 'light',
      pair: 'tight',
      deco: 'blueprint',
      title: { size: 116, weight: 400, ls: -0.035, lh: 1.02, color: 'accent' },
      heading: { size: 76 },
      label: { dot: 'c1', color: 'accent' },
      motif: 'blueprint',
      radius: 6,
      fx: 'wipe',
      list: 'rise',
      tr: { fx: 'wipe', dir: 'left', dur: 0.8 },
    },
  ),
  THEME(
    'keycap',
    'Keycap',
    'Rounded keycap tiles on warm black, light type and a spec strip',
    {
      short: 'Keycap tiles, a spec strip',
      look: 'keycap',
      mode: 'dark',
      pair: 'tight',
      deco: 'none',
      title: { size: 132, weight: 300, ls: -0.05, lh: 0.98 },
      heading: { size: 88 },
      motif: 'keycap',
      radius: 44,
      fx: 'rise',
      list: 'pop',
      tr: { fx: 'dissolve', dur: 0.8 },
    },
  ),
  THEME(
    'editorial',
    'Editorial',
    'Serif headlines on sage paper with wide margins',
    {
      short: 'Serif headlines on sage',
      look: 'sage',
      mode: 'light',
      pair: 'instrument',
      deco: 'none',
      title: { size: 136, weight: 400, ls: -0.02, lh: 1.0 },
      heading: { size: 88 },
      motif: 'rule',
      radius: 6,
      fx: 'fade',
      list: 'fade',
      tr: { fx: 'dissolve', dur: 0.9 },
    },
  ),
  THEME(
    'dusk',
    'Dusk',
    'Mauve dusk, glass panels and light headlines with an italic serif word',
    {
      short: 'Mauve dusk, glass and light type',
      look: 'dusk',
      mode: 'dark',
      pair: 'geist',
      deco: 'dusk',
      motif: 'dusk',
      radius: 30,
      title: { size: 112, weight: 300, ls: -0.035, lh: 1.02 },
      heading: { size: 80 },
      fx: 'fade',
      tr: { fx: 'dissolve', dur: 0.6 },
    },
  ),
  THEME(
    'gilded',
    'Gilded',
    'Navy, condensed capitals and copper slashes around framed jewellery',
    {
      short: 'Navy, copper, condensed capitals',
      look: 'gilded',
      mode: 'dark',
      pair: 'condensed',
      deco: 'spot',
      motif: 'gilded',
      radius: 32,
      title: { size: 156, weight: 400, ls: -0.015, lh: 1.02 },
      heading: { size: 94 },
      fx: 'mask',
      tr: { fx: 'dissolve', dur: 0.65 },
    },
  ),
  THEME(
    'toybox',
    'Toybox',
    'Electric blue, coral labels, yellow buttons and editable toy shapes',
    {
      short: 'Blue, yellow and toy shapes',
      look: 'toybox',
      mode: 'dark',
      pair: 'condensed',
      deco: 'none',
      motif: 'toybox',
      radius: 0,
      title: { size: 156, weight: 400, ls: -0.015, lh: 1.02 },
      heading: { size: 96 },
      fx: 'pop',
      tr: { fx: 'push', dur: 0.55 },
    },
  ),
  THEME(
    'sketch',
    'Sketch',
    'White sketch paper, navy type, measuring lines and blue notes',
    {
      short: 'White sketches, measuring lines',
      look: 'sketch',
      mode: 'light',
      pair: 'geist',
      deco: 'none',
      motif: 'sketch',
      radius: 0,
      title: { size: 100, weight: 300, ls: -0.035, lh: 1.02 },
      heading: { size: 78 },
      fx: 'wipe',
      tr: { fx: 'wipe', dur: 0.6 },
    },
  ),
  THEME(
    'vellum',
    'Vellum',
    'Cream grid paper, framed plates, serif titles and plum sunbursts',
    {
      short: 'Cream grid, serif, framed plates',
      look: 'vellum',
      mode: 'light',
      pair: 'instrument',
      deco: 'none',
      motif: 'vellum',
      radius: 0,
      title: { size: 132, weight: 400, ls: -0.035, lh: 1.02 },
      heading: { size: 94 },
      fx: 'fade',
      tr: { fx: 'dissolve', dur: 0.65 },
    },
  ),
  THEME(
    'blackout',
    'Blackout',
    'Black, greyscale product frames, giant light type and mono captions',
    {
      short: 'Black, greyscale, giant type',
      look: 'blackout',
      mode: 'dark',
      pair: 'tight',
      deco: 'none',
      motif: 'blackout',
      radius: 0,
      title: { size: 176, weight: 300, ls: -0.035, lh: 1.02 },
      heading: { size: 88 },
      fx: 'fade',
      tr: { fx: 'black', dur: 0.6 },
    },
  ),
];
export const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));
export const themeOf = (deck) => THEME_BY_ID[deck?.theme] || THEMES[0];
export const DECOS = [
  'none',
  'dots',
  'grid',
  'rules',
  'horizon',
  'spot',
  'shapes',
  'mesh',
  'frame',
  'blocks',
  'glow',
  'blueprint',
  'dusk',
];

/* ---------- transitions and builds ---------- */

export const DIRS = ['left', 'right', 'up', 'down'];
export const TRANSITIONS = [
  { id: 'none', name: 'None', about: 'Cut straight to it' },
  {
    id: 'magic',
    name: 'Magic Move',
    about: 'What’s on both slides moves into place',
  },
  {
    id: 'dissolve',
    name: 'Dissolve',
    about: 'Fades from one slide to the next',
  },
  {
    id: 'push',
    name: 'Push',
    about: 'Pushes the slide before off',
    dirs: true,
  },
  {
    id: 'move',
    name: 'Move In',
    about: 'Slides in over the slide before',
    dirs: true,
  },
  {
    id: 'reveal',
    name: 'Reveal',
    about: 'The slide before moves away',
    dirs: true,
  },
  {
    id: 'wipe',
    name: 'Wipe',
    about: 'Wipes across with a soft edge',
    dirs: true,
  },
  { id: 'zoom', name: 'Zoom', about: 'Grows out of the middle' },
  { id: 'blur', name: 'Blur', about: 'Blurs out and back into focus' },
  { id: 'flip', name: 'Flip', about: 'Turns over like a card', dirs: true },
  {
    id: 'cube',
    name: 'Cube',
    about: 'Turns like the face of a cube',
    dirs: true,
  },
  {
    id: 'black',
    name: 'Fade through black',
    about: 'Fades out to black, then in',
  },
];
export const TRANSITION_IDS = TRANSITIONS.map((t) => t.id);
export const BUILDS = [
  { id: 'appear', name: 'Appear', about: 'Shows at once' },
  { id: 'fade', name: 'Dissolve', about: 'Fades in' },
  { id: 'rise', name: 'Rise', about: 'Fades in, moving up' },
  { id: 'drop', name: 'Drop', about: 'Falls into place and settles' },
  { id: 'mask', name: 'Reveal', about: 'Slides up out of a mask' },
  { id: 'wipe', name: 'Wipe', about: 'Wipes in from the left' },
  { id: 'pop', name: 'Pop', about: 'Grows past its size and settles' },
  { id: 'blur', name: 'Focus', about: 'Comes into focus' },
  { id: 'scale', name: 'Scale', about: 'Shrinks into place' },
];
export const BUILD_IDS = BUILDS.map((b) => b.id);
export const BUILD_BY = ['all', 'line', 'word'];
export const BUILD_START = ['click', 'after', 'with'];

/* ---------- text ---------- */

/* A line of text as runs: { t, b, i, a } (bold, italic, accent), from
   **bold**, *italic* and ==accent==, a backslash keeping the character
   after it as it is. A mark opens before a character that isn't a space
   and closes after one, so "5 * 3" stays as it is. */
export function parseRuns(line = '') {
  const s = String(line);
  const out = [];
  const st = { b: false, i: false, a: false };
  let t = '';
  const flush = () => {
    if (t) out.push({ t, b: st.b, i: st.i, a: st.a });
    t = '';
  };
  const opens = (k, n) => k + n < s.length && !/\s/.test(s[k + n]);
  const closes = (k) => k > 0 && !/\s/.test(s[k - 1]);
  for (let k = 0; k < s.length; k++) {
    const ch = s[k];
    if (ch === '\\' && k + 1 < s.length) {
      t += s[++k];
      continue;
    }
    const mark = s.startsWith('**', k)
      ? ['b', 2]
      : s.startsWith('==', k)
        ? ['a', 2]
        : ch === '*'
          ? ['i', 1]
          : null;
    if (mark) {
      const [f, n] = mark;
      // Closing a mark that's open; opening one only when it closes later.
      if (
        st[f]
          ? closes(k)
          : opens(k, n) &&
            s.indexOf(n === 2 ? s.slice(k, k + 2) : '*', k + n + 1) > 0
      ) {
        flush();
        st[f] = !st[f];
        k += n - 1;
        continue;
      }
    }
    t += ch;
  }
  flush();
  return out;
}
const escapeRun = (t) =>
  t
    .replace(/\\/g, '\\\\')
    .replace(/\*/g, '\\*')
    .replace(/=(?==)/g, '\\=');
/** Runs back as a line's text, marked as parseRuns reads it. */
export function runsText(runs) {
  let out = '';
  const st = { b: false, i: false, a: false };
  const order = [
    ['a', '=='],
    ['b', '**'],
    ['i', '*'],
  ];
  for (const r of runs) {
    if (!r.t) continue;
    // Close what ends here (innermost first), then open what starts.
    for (const [f, m] of [...order].reverse())
      if (st[f] && !r[f]) ((out += m), (st[f] = false));
    let lead = '';
    const body = r.t.replace(/^\s+/, (w) => ((lead = w), ''));
    const trail = /\s+$/.exec(body)?.[0] || '';
    const core = body.slice(0, body.length - trail.length);
    out += escapeRun(lead);
    for (const [f, m] of order)
      if (!st[f] && r[f] && core) ((out += m), (st[f] = true));
    out += escapeRun(core);
    // A mark can't close after a space: close before it.
    if (trail) {
      for (const [f, m] of [...order].reverse())
        if (st[f]) ((out += m), (st[f] = false));
      out += escapeRun(trail);
    }
  }
  for (const [f, m] of [...order].reverse()) if (st[f]) out += m;
  return out;
}
/** Text without its marks: what it says. */
export const plainText = (text = '') =>
  String(text)
    .split('\n')
    .map((l) =>
      parseRuns(l)
        .map((r) => r.t)
        .join(''),
    )
    .join('\n');

/* ---------- elements ---------- */

let seq = 0;
/** A new element or slide id, unlike any in `taken` (a Set). */
export function newId(prefix = 'e', taken = null) {
  for (;;) {
    const id =
      prefix +
      (Date.now() % 1e6).toString(36) +
      (seq++ % 1296).toString(36) +
      Math.floor(Math.random() * 36).toString(36);
    if (!taken?.has(id)) return id;
  }
}

export const SHAPES = [
  'rect',
  'ellipse',
  'line',
  'arrow',
  'triangle',
  'half',
  'arch',
  'solar-arrow-right',
  'solar-arrow-right-up',
  'dots',
  'rules',
  'ticks',
];
const TEXT_STYLE = {
  font: 'text',
  size: 40,
  weight: 400,
  color: 'ink',
  align: 'left',
  valign: 'top',
  lh: 1.25,
  ls: 0,
  upper: false,
  italic: false,
  list: null,
  plate: null,
  dot: null,
};
/** A text element's style with every setting it may leave out. */
export const textStyle = (s) => ({ ...TEXT_STYLE, ...(s || {}) });
/** Authored template boxes fit edited words too. One deterministic estimate
    is shared by editor, presentation, PDF and native PowerPoint text. */
export function fittedTextStyle(e, deck) {
  const s = textStyle(e.style);
  if (!s.fit) return s;
  const font = fontName(s.font, deck);
  const factor = /Mono/.test(font) ? 0.64 : font === 'Anton' ? 0.54 : 0.56;
  const fits = (size) => {
    const per = Math.max(1, Math.floor(e.w / (size * factor)));
    const n = String(e.text || '')
      .split('\n')
      .reduce(
        (n, line) => n + Math.max(1, Math.ceil(plainText(line).length / per)),
        0,
      );
    return n * size * s.lh <= e.h - 4;
  };
  while (s.size > 6 && !fits(s.size)) s.size -= 1;
  return s;
}
function readStyle(s = {}) {
  const out = {};
  const font = str(s.font, 60);
  if (font)
    out.font = FONT_ROLES.includes(font)
      ? font
      : sceneFont(font)?.name || 'text';
  if (s.size != null) out.size = round(num(s.size, 6, 600, 40), 1);
  if (s.weight != null) out.weight = Math.round(num(s.weight, 100, 900, 400));
  if (s.color != null) out.color = readColor(s.color, 'ink');
  if (s.align != null)
    out.align = pick(s.align, ['left', 'center', 'right', 'justify'], 'left');
  if (s.valign != null)
    out.valign = pick(s.valign, ['top', 'middle', 'bottom'], 'top');
  if (s.lh != null) out.lh = round(num(s.lh, 0.6, 3, 1.25));
  if (s.ls != null) out.ls = round(num(s.ls, -0.2, 1, 0), 3);
  if (s.upper) out.upper = true;
  if (s.italic) out.italic = true;
  if (s.fit) out.fit = true;
  if (s.list) out.list = pick(s.list, ['bullet', 'number', 'dash'], 'bullet');
  if (s.plate) out.plate = readColor(s.plate, null);
  if (s.dot) out.dot = readColor(s.dot, null);
  return out;
}
function readBuild(b) {
  if (!b || typeof b !== 'object') return null;
  const fx = pick(b.fx ?? b.effect, BUILD_IDS, null);
  if (!fx) return null;
  const out = { fx };
  const by = pick(b.by, BUILD_BY, 'all');
  if (by !== 'all') out.by = by;
  const start = pick(b.start, BUILD_START, 'click');
  if (start !== 'click') out.start = start;
  if (b.delay) out.delay = round(num(b.delay, 0, 20, 0));
  out.dur = round(num(b.dur, 0.1, 10, 0.6));
  if (b.order != null) out.order = Math.round(num(b.order, 0, 999, 0));
  return out;
}
const SRC =
  /^(facet:asset\/[0-9a-f-]{36}|https:\/\/[^\s"'<>]{1,2000}|\/[\w./-]{1,300})$/i;

/* Links: what a thing opens when it's clicked as the deck is presented. */
export const MAX_LINK = 2000;
/** Web address `v` as a link keeps it: http or https, written in full
    ("example.com/x" is https://example.com/x); '' for anything else (another
    kind of address, one too long, words). */
export function readLink(v) {
  let s = typeof v === 'string' ? v.trim() : '';
  if (!s || s.length > MAX_LINK || /\s/.test(s)) return '';
  // A bare address, as people type one: a name with a dot, then its path.
  if (
    !/^[a-z][a-z\d+.-]*:/i.test(s) &&
    /^(\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(s)
  )
    s = 'https://' + s.replace(/^\/\//, '');
  let u;
  try {
    u = new URL(s);
  } catch {
    return '';
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname)
    return '';
  return u.href.length <= MAX_LINK ? u.href : '';
}
/** The part of the slide element `e` covers, turned as it is: where its
    link is clicked in a PDF. { x, y, w, h }, kept on the slide. */
export function linkBox(e) {
  const t = ((e.rot || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(t)),
    s = Math.abs(Math.sin(t));
  const w = e.w * c + e.h * s,
    h = e.w * s + e.h * c;
  const x0 = Math.max(0, e.x + e.w / 2 - w / 2),
    y0 = Math.max(0, e.y + e.h / 2 - h / 2);
  const x1 = Math.min(DECK_W, e.x + e.w / 2 + w / 2),
    y1 = Math.min(DECK_H, e.y + e.h / 2 + h / 2);
  return {
    x: round(x0, 1),
    y: round(y0, 1),
    w: round(Math.max(0, x1 - x0), 1),
    h: round(Math.max(0, y1 - y0), 1),
  };
}

/* Tables and charts: a table is its cells (rows of words, the first row
   its header unless `head` is off, the first column its rows' names unless
   `first` is off), each row an equal share of its height; a chart is a
   bar, line or donut chart of `series` (each a name and a number for every
   one of its `labels`), drawn in the deck's colours. */
export const EL_TYPES = [
  'text',
  'shape',
  'image',
  'table',
  'chart',
  'video',
  'page',
  'model',
  'browser',
];
// What a picture's Generate makes, and the thing it shows as.
export const MAKE_KINDS = ['image', 'video', 'code', '3d'];
export const MAKE_EL = {
  image: 'image',
  video: 'video',
  code: 'page',
  '3d': 'model',
};
const JOB = /^[0-9a-f-]{36}$/i;
const FILE_SRC = /^facet:asset\/[0-9a-f-]{36}$/i;
export const CHART_KINDS = ['bar', 'line', 'donut'];
// What a chart's series (or a donut's slices) are coloured, in order.
export const CHART_COLORS = ['accent', 'c1', 'c2', 'c3', 'ink', 'muted'];
export const MAX_ROWS = 16;
export const MAX_COLS = 8;
export const MAX_SERIES = 4;
export const MAX_POINTS = 12;
/** A number in a chart: as written ("1,200", "$4.2M" is 4.2), else 0. */
export function chartValue(v) {
  if (typeof v === 'string') v = Number(v.replace(/[^\d.eE+-]/g, '')) || 0;
  return round(num(v, -1e12, 1e12, 0), 4);
}
/** A table's cells, every row as long as the longest, one cell at least. */
function readCells(v) {
  const rows = (Array.isArray(v) ? v : [])
    .slice(0, MAX_ROWS)
    .map((r) => (Array.isArray(r) ? r : [r]));
  const cols = Math.max(
    1,
    Math.min(
      MAX_COLS,
      rows.reduce((n, r) => Math.max(n, r.length), 0),
    ),
  );
  const out = rows.map((r) =>
    Array.from({ length: cols }, (_, j) => str(r[j], 400)),
  );
  return out.length ? out : [['']];
}
/** Where table `e`'s columns and rows stand, from its corner: `xs` and
    `ws` each column's left and width, `ys` and `hs` each row's top and
    height. Rows share its height; the first column, its rows' names, is
    wider. */
export function tableGeom(e) {
  const rows = e.cells.length,
    cols = e.cells[0]?.length || 1;
  const f = cols > 1 && e.first !== false ? (cols > 3 ? 0.28 : 0.36) : 1 / cols;
  const ws = Array.from(
    { length: cols },
    (_, j) => (j === 0 ? f : (1 - f) / (cols - 1)) * e.w,
  );
  const xs = ws.map((_, j) => ws.slice(0, j).reduce((a, b) => a + b, 0));
  const rh = e.h / rows;
  return {
    rows,
    cols,
    xs,
    ws,
    ys: Array.from({ length: rows }, (_, i) => i * rh),
    hs: Array(rows).fill(rh),
  };
}
/** Table `e` with cell (`r`, `c`) saying `text`. */
export const setCell = (e, r, c, text) =>
  e.cells[r]?.[c] === undefined
    ? e
    : {
        ...e,
        cells: e.cells.map((row, i) =>
          i === r ? row.map((v, j) => (j === c ? str(text, 400) : v)) : row,
        ),
      };
/** Table `e` with a row or a column more or less: 'row+' puts an empty row
    before row `at` (`at` past the last: at the end), 'row-' takes row `at`
    away, 'col+' and 'col-' the same for columns. A row keeps its height,
    so the table grows or shrinks; columns share its width. One row and one
    column stay. */
export function tableEdit(e, op, at) {
  const rows = e.cells.length,
    cols = e.cells[0].length;
  const rh = e.h / rows;
  const fit = (i, n) => Math.max(0, Math.min(n, Math.round(i)));
  if (op === 'row+' && rows < MAX_ROWS) {
    const cells = [...e.cells];
    cells.splice(fit(at, rows), 0, Array(cols).fill(''));
    return { ...e, cells, h: round(rh * (rows + 1), 1) };
  }
  if (op === 'row-' && rows > 1)
    return {
      ...e,
      cells: e.cells.filter((_, i) => i !== fit(at, rows - 1)),
      h: round(rh * (rows - 1), 1),
    };
  if (op === 'col+' && cols < MAX_COLS) {
    const j = fit(at, cols);
    const out = {
      ...e,
      cells: e.cells.map((r) => [...r.slice(0, j), '', ...r.slice(j)]),
    };
    if (e.mark != null && e.mark >= j) out.mark = e.mark + 1;
    return out;
  }
  if (op === 'col-' && cols > 1) {
    const j = fit(at, cols - 1);
    const out = {
      ...e,
      cells: e.cells.map((r) => r.filter((_, k) => k !== j)),
    };
    if (e.mark === j) delete out.mark;
    else if (e.mark > j) out.mark = e.mark - 1;
    return out;
  }
  return e;
}
/** The steps of a chart's axis for numbers `values`: { lo, hi, step },
    round numbers with 0 among them, four or five steps. */
export function chartScale(values) {
  let lo = Math.min(0, ...values),
    hi = Math.max(0, ...values);
  if (hi - lo < 1e-9) hi = lo + 1;
  const raw = (hi - lo) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10]
    .map((m) => m * mag)
    .find((x) => x >= raw - 1e-12);
  const fix = (v) => round(v, 10);
  return {
    lo: fix(Math.floor(lo / step + 1e-9) * step),
    hi: fix(Math.ceil(hi / step - 1e-9) * step),
    step: fix(step),
  };
}
/** How cell (`r`, `c`) of table `e` reads: { font, size, weight, color,
    align }. The header row is a little smaller and bold, its rows' names
    (the first column) bold and to the left, the rest in the table's own
    style, centred unless it says otherwise; the column the table argues
    for (`mark`) heads in the accent. */
export function cellStyle(e, r, c) {
  const st = e.style || {};
  const size = st.size ?? 30;
  const head = e.head !== false && r === 0;
  const name = e.first !== false && c === 0;
  return {
    font: st.font || 'text',
    size: head ? Math.round(size * 0.94) : size,
    weight: head || name ? Math.max(600, st.weight || 400) : st.weight || 400,
    color: head
      ? c === e.mark
        ? 'accent'
        : name
          ? 'muted'
          : st.color || 'ink'
      : st.color || 'ink',
    align: name ? 'left' : st.align || 'center',
  };
}
/** Number `v` of chart `e` as it shows: thousands grouped, its prefix and
    suffix around it ("$4.2M", "38%"). */
export function chartNum(e, v) {
  const a = Math.abs(v);
  const t = a.toLocaleString('en-US', {
    maximumFractionDigits: a >= 100 ? 0 : a >= 10 ? 1 : 2,
  });
  return (v < 0 ? '−' : '') + (e.prefix || '') + t + (e.suffix || '');
}

/* Browsers: a web page live on a slide, in a frame drawn around it (a
   browser window, a phone…), its corners, colour and shadow the frame's.
   The page lays out at the size its screen has on the slide, divided by
   its `zoom`. */
export const FRAMES = [
  'browser',
  'phone',
  'tablet',
  'laptop',
  'desktop',
  'none',
];
// What a frame may be called, for a model writing a deck.
const FRAME_ALIAS = {
  iphone: 'phone',
  mobile: 'phone',
  android: 'phone',
  ipad: 'tablet',
  window: 'browser',
  monitor: 'desktop',
  screen: 'desktop',
  macbook: 'laptop',
  notebook: 'laptop',
};
// Each frame's own size, a new one's.
export const FRAME_SIZES = {
  browser: [1280, 800],
  phone: [400, 820],
  tablet: [740, 980],
  laptop: [1360, 860],
  desktop: [1200, 920],
  none: [1200, 750],
};
/** The address a browser shows: a site's (readLink), or a page made in
    Fil (facet:asset/<id>); '' for anything else. */
export function readBrowserUrl(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  return FILE_SRC.test(s) ? s : readLink(s);
}
/** The web address thing `e` opens in the PDF and PowerPoint: its link, a
    browser's its site's; '' for none. */
export function elLink(e) {
  if (e?.type === 'browser') return /^https?:/.test(e.url || '') ? e.url : '';
  return e?.link || '';
}
/** Browser `e` in a box of frame `frame`, around the same middle: a
    device's own shape at its height (the slide's at most), a frame of any
    shape (none) as it is. */
export function frameBox(e, frame) {
  if (frame === 'none' || !FRAME_SIZES[frame])
    return { x: e.x, y: e.y, w: e.w, h: e.h };
  const [fw, fh] = FRAME_SIZES[frame];
  const k = Math.min(e.h / fh, DECK_W / fw, DECK_H / fh);
  const w = round(fw * k, 1),
    h = round(fh * k, 1);
  return {
    x: round(e.x + e.w / 2 - w / 2, 1),
    y: round(e.y + e.h / 2 - h / 2, 1),
    w,
    h,
  };
}
/** How browser `e`'s frame is drawn, in its own pixels: `under` the parts
    behind the page (the body, a laptop's base, a desktop's stand), `screen`
    the page's box, `over` what sits on the page's edge (a phone's camera),
    `bar` a browser window's address bar and `radius` its outer corners.
    Each part is { kind, x, y, w,
    h, r } (r: its corners from the top left, clockwise), `shade` on those
    that cast the shadow. */
export function browserGeom(e) {
  const frame = FRAMES.includes(e.frame) ? e.frame : 'browser';
  const { w, h } = e;
  const u = Math.min(w, h);
  const part = (kind, x, y, pw, ph, r, more) => ({
    kind,
    x: round(x, 1),
    y: round(y, 1),
    w: round(Math.max(0, pw), 1),
    h: round(Math.max(0, ph), 1),
    r: (Array.isArray(r) ? r : [r, r, r, r]).map((v) =>
      round(Math.max(0, v), 1),
    ),
    ...more,
  });
  const own = (d) => (e.radius != null ? e.radius : round(d, 1));
  if (frame === 'none')
    return {
      frame,
      radius: own(0),
      under: [],
      over: [],
      screen: part('screen', 0, 0, w, h, own(0), { shade: true }),
    };
  if (frame === 'browser') {
    const bar = round(Math.min(64, Math.max(28, w * 0.034)), 1);
    const r = own(Math.min(22, Math.max(8, u * 0.016)));
    return {
      frame,
      radius: r,
      under: [part('body', 0, 0, w, h, r, { shade: true })],
      bar: part('bar', 0, 0, w, bar, [r, r, 0, 0]),
      over: [],
      screen: part('screen', 0, bar, w, h - bar, [0, 0, r, r]),
    };
  }
  if (frame === 'phone' || frame === 'tablet') {
    const phone = frame === 'phone';
    const r = own(phone ? Math.min(w * 0.16, h * 0.085) : u * 0.055);
    const b = Math.max(3, Math.min(48, u * (phone ? 0.036 : 0.044)));
    const band = b * 0.36;
    // Its camera by the short edge's middle, the long side up.
    const tall = h >= w;
    const cam = phone ? [u * 0.29, u * 0.082] : [b * 0.26, b * 0.26];
    const off = phone ? b + u * 0.026 : (b - cam[1]) / 2;
    const [cw, ch] = tall ? cam : [cam[1], cam[0]];
    return {
      frame,
      radius: r,
      under: [
        part('body', 0, 0, w, h, r, { shade: true }),
        part('glass', band, band, w - 2 * band, h - 2 * band, r - band),
      ],
      screen: part(
        'screen',
        b,
        b,
        w - 2 * b,
        h - 2 * b,
        phone ? r - b : Math.max(r - b, u * 0.012),
      ),
      over: [
        part(
          phone ? 'island' : 'cam',
          tall ? (w - cw) / 2 : off,
          tall ? off : (h - ch) / 2,
          cw,
          ch,
          Math.min(cw, ch) / 2,
        ),
      ],
    };
  }
  if (frame === 'laptop') {
    const base = Math.max(6, w * 0.026);
    const lw = w * 0.86,
      lx = (w - lw) / 2,
      lh = h - base;
    const r = own(lw * 0.026);
    const b = Math.max(3, lw * 0.02);
    const c = Math.max(2, b * 0.24);
    return {
      frame,
      radius: r,
      under: [
        part('body', lx, 0, lw, lh, [r, r, r * 0.3, r * 0.3], { shade: true }),
        part('glass', lx + 1.5, 1.5, lw - 3, lh - 1.5, [
          r - 1.5,
          r - 1.5,
          r * 0.3,
          r * 0.3,
        ]),
        part(
          'base',
          0,
          lh,
          w,
          base,
          [base * 0.2, base * 0.2, base * 0.7, base * 0.7],
          { shade: true },
        ),
      ],
      screen: part(
        'screen',
        lx + b,
        b * 1.3,
        lw - 2 * b,
        lh - b * 1.3 - b * 1.4,
        [Math.max(0, r - b), Math.max(0, r - b), 0, 0],
      ),
      over: [
        part('cam', w / 2 - c / 2, (b * 1.3 - c) / 2, c, c, c / 2),
        part('groove', w / 2 - w * 0.07, lh, w * 0.14, base * 0.36, [
          0,
          0,
          base * 0.3,
          base * 0.3,
        ]),
      ],
    };
  }
  // A desktop screen on its stand.
  const stand = h * 0.16;
  const bh = h - stand;
  const r = own(Math.min(w, bh) * 0.022);
  const b = Math.max(3, w * 0.016);
  const band = b * 0.3;
  return {
    frame,
    radius: r,
    under: [
      part('neck', w / 2 - w * 0.065, bh - 4, w * 0.13, stand * 0.82 + 4, 0, {
        shade: true,
      }),
      part(
        'foot',
        w / 2 - w * 0.17,
        h - stand * 0.2,
        w * 0.34,
        stand * 0.2,
        [stand * 0.04, stand * 0.04, stand * 0.08, stand * 0.08],
        { shade: true },
      ),
      part('body', 0, 0, w, bh, r, { shade: true }),
      part('glass', band, band, w - 2 * band, bh - 2 * band, r - band),
    ],
    screen: part('screen', b, b, w - 2 * b, bh - 2 * b, Math.max(0, r - b)),
    over: [],
  };
}

/** An element as a deck keeps it, whatever was slightly wrong mended;
    null when it can't be one. */
export function readEl(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const type = pick(
    e.type,
    EL_TYPES,
    e.text != null
      ? 'text'
      : e.url && e.frame
        ? 'browser'
        : e.src
          ? 'image'
          : e.shape
            ? 'shape'
            : e.cells
              ? 'table'
              : e.series
                ? 'chart'
                : null,
  );
  if (!type) return null;
  const out = {
    id: str(e.id, 60),
    type,
    x: round(num(e.x, -4000, 6000, 0), 1),
    y: round(num(e.y, -4000, 6000, 0), 1),
    w: round(num(e.w, 1, 8000, type === 'text' ? 800 : 400), 1),
    h: round(num(e.h, 1, 8000, type === 'text' ? 120 : 400), 1),
  };
  // Tables and charts stand upright: PowerPoint can't turn a table.
  if (e.rot && type !== 'table' && type !== 'chart')
    out.rot = round(num(e.rot, -360, 360, 0), 1);
  if (e.opacity != null && num(e.opacity, 0, 1, 1) < 1)
    out.opacity = round(num(e.opacity, 0, 1, 1));
  if (e.role) out.role = str(e.role, 30);
  if (e.name) out.name = str(e.name, 80);
  if (e.locked) out.locked = true;
  if (type === 'text') {
    out.text = str(e.text, MAX_TEXT);
    out.style = readStyle(e.style || {});
  } else if (type === 'shape') {
    out.shape = pick(e.shape, SHAPES, 'rect');
    out.fill =
      e.fill === null || e.fill === 'none' ? null : readColor(e.fill, 'accent');
    if (e.stroke) out.stroke = readColor(e.stroke, 'line');
    if (e.stroke || ['line', 'arrow', 'rules', 'ticks'].includes(out.shape))
      out.sw = round(num(e.sw, 0.5, 80, 3), 1);
    if (e.radius) out.radius = round(num(e.radius, 0, 2000, 0), 1);
    if (['dots', 'rules'].includes(out.shape)) {
      out.rows = Math.round(num(e.rows, 1, 60, out.shape === 'dots' ? 1 : 4));
      if (out.shape === 'dots') out.cols = Math.round(num(e.cols, 1, 120, 16));
    }
    // A ruler: `cols` ticks across.
    if (out.shape === 'ticks') out.cols = Math.round(num(e.cols, 2, 400, 80));
  } else if (type === 'table') {
    out.cells = readCells(e.cells);
    out.head = e.head !== false;
    out.first = e.first !== false;
    if (e.stripe) out.stripe = true;
    const mark = Math.round(num(e.mark, -1, MAX_COLS, -1));
    if (e.mark != null && mark >= 0 && mark < out.cells[0].length)
      out.mark = mark;
    out.lines =
      e.lines === null || e.lines === 'none'
        ? null
        : readColor(e.lines, 'line');
    out.style = readStyle(e.style || {});
  } else if (type === 'chart') {
    out.kind = pick(e.kind ?? e.chart, CHART_KINDS, 'bar');
    let labels = (Array.isArray(e.labels) ? e.labels : [])
      .slice(0, MAX_POINTS)
      .map((l) => str(l, 60));
    const list = (Array.isArray(e.series) ? e.series : [])
      .filter((x) => x && typeof x === 'object' && !Array.isArray(x))
      .slice(0, MAX_SERIES);
    if (!labels.length)
      labels = Array.from(
        {
          length: Math.max(
            1,
            Math.min(
              MAX_POINTS,
              ...list.map((x) =>
                Array.isArray(x.values) ? x.values.length : 0,
              ),
            ),
          ),
        },
        (_, i) => String(i + 1),
      );
    out.labels = labels;
    out.series = (list.length ? list : [{}]).map((x) => ({
      name: str(x.name, 60),
      values: labels.map((_, j) => chartValue(x.values?.[j])),
    }));
    if (e.prefix) out.prefix = str(e.prefix, 8);
    if (e.suffix) out.suffix = str(e.suffix, 12);
    out.legend =
      e.legend != null
        ? !!e.legend
        : out.series.length > 1 || out.kind === 'donut';
    out.values = e.values !== false;
    if (out.kind !== 'donut') out.grid = e.grid !== false;
    out.style = readStyle(e.style || {});
  } else if (type === 'video' || type === 'page' || type === 'model') {
    // A library file of its kind: a video, a page, a 3D model.
    const src = str(e.src, 2100).trim();
    out.src = FILE_SRC.test(src) ? src : '';
    if (type === 'video') {
      out.fit = pick(e.fit, ['cover', 'contain'], 'cover');
      // It plays by itself and loops unless these say not (buildSteps:
      // one that doesn't play by itself starts on a click).
      if (e.autoplay === false) out.autoplay = false;
      if (e.loop === false) out.loop = false;
    }
    if (e.radius) out.radius = round(num(e.radius, 0, 2000, 0), 1);
    if (e.alt) out.alt = str(e.alt, 300);
  } else if (type === 'browser') {
    out.url = readBrowserUrl(e.url);
    const frame =
      typeof e.frame === 'string' ? e.frame.trim().toLowerCase() : '';
    out.frame = pick(FRAME_ALIAS[frame] || frame, FRAMES, 'browser');
    if (e.mode === 'dark') out.mode = 'dark';
    const fill = e.fill && readColor(e.fill, null);
    if (fill) out.fill = fill;
    if (e.shadow === false) out.shadow = false;
    // Its own corners, square ones too; without, the frame's.
    if (
      e.radius != null &&
      e.radius !== '' &&
      Number.isFinite(Number(e.radius))
    )
      out.radius = round(num(e.radius, 0, 2000, 0), 1);
    const zoom = round(num(e.zoom, 0.25, 4, 1));
    if (zoom !== 1) out.zoom = zoom;
    // A picture of the page as the editor took it, and whether its site
    // refuses other sites' frames: both of the address it has.
    const src = str(e.src, 2100).trim();
    if (out.url && FILE_SRC.test(src)) out.src = src;
    if (out.url && e.framed === false) out.framed = false;
    if (e.alt) out.alt = str(e.alt, 300);
  } else {
    const src = str(e.src, 2100).trim();
    out.src = SRC.test(src) ? src : '';
    out.fit = pick(e.fit, ['cover', 'contain'], 'cover');
    if (e.grayscale) out.grayscale = true;
    if (e.radius) out.radius = round(num(e.radius, 0, 2000, 0), 1);
    if (e.alt) out.alt = str(e.alt, 300);
  }
  const link = type !== 'browser' && readLink(e.link);
  if (link) out.link = link;
  // Being made (Generate): its run, what it makes and by which model.
  const m = e.making;
  if (
    m &&
    typeof m === 'object' &&
    JOB.test(m.job || '') &&
    MAKE_KINDS.includes(m.kind) &&
    ['image', 'video', 'page', 'model'].includes(type)
  )
    out.making = { job: m.job, kind: m.kind, model: str(m.model, 60) };
  const build = readBuild(e.build);
  if (build) out.build = build;
  return out;
}

/* ---------- layouts ---------- */

const M = 128; // the stage's side margins
const IN = DECK_W - 2 * M;
const el = (type, role, x, y, w, h, o = {}) => ({
  id: '',
  type,
  role,
  x,
  y,
  w,
  h,
  ...o,
});
/** A label (a slide's kicker), in the theme's way: mono capitals, after
    a dot or on a plate. */
const label = (t, text, x, y, w, align) =>
  el('text', 'label', x, y, w, 44, {
    text,
    style: {
      font: 'mono',
      size: 28,
      weight: 500,
      color: t.label.plate
        ? t.label.plate === 'ink'
          ? 'bg'
          : 'accentInk'
        : t.label.color || 'muted',
      ls: 0.1,
      upper: true,
      lh: 1.4,
      align,
      ...(t.label.dot ? { dot: t.label.dot } : {}),
      ...(t.label.plate ? { plate: t.label.plate } : {}),
    },
  });
const display = (t, role, text, x, y, w, h, size, align, o = {}) =>
  el('text', role, x, y, w, h, {
    text,
    style: {
      font: 'display',
      size,
      weight: t.title.weight,
      ls: t.title.ls,
      lh: t.title.lh,
      color: t.title.color || 'ink',
      align,
      ...o,
    },
  });
const words = (role, text, x, y, w, h, size, align, o = {}) =>
  el('text', role, x, y, w, h, {
    text,
    style: {
      font: 'text',
      size,
      weight: 400,
      lh: 1.4,
      color: 'muted',
      align,
      ...o,
    },
  });
// A layout's builds play by themselves as its slide arrives, one after
// another (a click moves on to the next slide); each can be set to wait
// for a click instead.
const build = (fx, o = {}) => ({
  fx,
  start: 'after',
  dur: fx === 'blur' ? 0.9 : fx === 'mask' ? 0.7 : 0.6,
  ...o,
});

/* What a slide in each layout says when it's new, as an outline. */
export const LAYOUTS = [
  {
    id: 'title',
    name: 'Title',
    about: 'A big title, its label and a line under it',
    content: {
      label: 'Presentation · 2026',
      title: 'A title that says it all',
      subtitle: 'A line on what this deck is about',
    },
  },
  {
    id: 'section',
    name: 'Section',
    about: 'A number and the part it starts',
    content: { number: '01', title: 'The part this starts' },
  },
  {
    id: 'bullets',
    name: 'Title and bullets',
    about: 'A heading over a list of points',
    content: {
      label: 'Topic',
      title: 'A heading for the points',
      body: 'The first point, in a line\nThe second point\nThe third point',
    },
  },
  {
    id: 'two',
    name: 'Two columns',
    about: 'A heading over two columns side by side',
    content: {
      title: 'Two sides of it',
      left: 'Before',
      leftText: 'What it was like before, in a sentence or two.',
      right: 'After',
      rightText: 'What it is like now, in a sentence or two.',
    },
  },
  {
    id: 'stat',
    name: 'Big number',
    about: 'One number and what it means',
    content: {
      label: 'In numbers',
      stat: '20 min',
      caption: 'What the number means, in a sentence.',
    },
  },
  {
    id: 'cards',
    name: 'Cards',
    about: 'A heading over two to four cards',
    content: {
      label: 'How it works',
      title: 'Three steps',
      items: [
        { title: 'First', text: 'What happens first.' },
        { title: 'Second', text: 'What happens next.' },
        { title: 'Third', text: 'How it ends.' },
      ],
    },
  },
  {
    id: 'quote',
    name: 'Quote',
    about: 'Someone’s words and who said them',
    content: { quote: 'Words worth quoting, set large.', by: 'Name, role' },
  },
  {
    id: 'image',
    name: 'Picture',
    about: 'A picture filling the slide, a title over it',
    content: { title: 'A title over the picture', image: '' },
  },
  {
    id: 'split',
    name: 'Picture and text',
    about: 'A picture beside a heading and text',
    content: {
      label: 'Topic',
      title: 'A heading beside the picture',
      body: 'A few lines about what the picture shows.',
      image: '',
    },
  },
  {
    id: 'closing',
    name: 'Closing',
    about: 'Thanks, and where to find you',
    content: {
      title: 'Thank you.',
      subtitle: 'Questions and next steps',
      label: 'yoursite.com',
    },
  },
  {
    id: 'cover',
    name: 'Cover',
    about: 'A title beside a big picture',
    content: {
      label: 'Presentation · 2026',
      title: 'A title beside a picture',
      subtitle: 'A line on what this deck is about',
      image: '',
    },
  },
  {
    id: 'statement',
    name: 'Statement',
    about: 'One big sentence, the slide’s whole point',
    content: {
      label: 'The big idea',
      title: 'One sentence that carries the **whole** point.',
    },
  },
  {
    id: 'agenda',
    name: 'Agenda',
    about: 'What the talk covers, numbered',
    content: {
      title: 'Agenda',
      items: [
        { title: 'Where we are', text: '5 min' },
        { title: 'What we learned', text: '10 min' },
        { title: 'What comes next', text: '10 min' },
        { title: 'Questions', text: '5 min' },
      ],
    },
  },
  {
    id: 'metrics',
    name: 'Numbers',
    about: 'Two to four numbers side by side',
    content: {
      label: 'In numbers',
      title: 'What changed',
      items: [
        { value: '3×', title: 'Faster', text: 'What the number means.' },
        { value: '48%', title: 'Fewer steps', text: 'What the number means.' },
        { value: '12k', title: 'People', text: 'What the number means.' },
      ],
    },
  },
  {
    id: 'timeline',
    name: 'Timeline',
    about: 'Milestones along a line',
    content: {
      label: 'Roadmap',
      title: 'How we get there',
      items: [
        { label: 'Q1', title: 'Start', text: 'What happens first.' },
        { label: 'Q2', title: 'Build', text: 'What comes next.' },
        { label: 'Q3', title: 'Launch', text: 'When it ships.' },
        { label: 'Q4', title: 'Grow', text: 'What follows.' },
      ],
    },
  },
  {
    id: 'team',
    name: 'Team',
    about: 'People, their pictures and roles',
    content: {
      label: 'Team',
      title: 'The people behind it',
      items: [
        { title: 'Name Surname', text: 'Role', image: '' },
        { title: 'Name Surname', text: 'Role', image: '' },
        { title: 'Name Surname', text: 'Role', image: '' },
      ],
    },
  },
  {
    id: 'gallery',
    name: 'Gallery',
    about: 'Two to four pictures with captions',
    content: {
      label: 'Gallery',
      title: 'Pictures side by side',
      items: [
        { title: 'A caption', image: '' },
        { title: 'A caption', image: '' },
        { title: 'A caption', image: '' },
      ],
    },
  },
  {
    id: 'table',
    name: 'Table',
    about: 'Rows and columns to compare',
    content: {
      label: 'Compare',
      title: 'Side by side',
      columns: ['', 'Before', 'After'],
      rows: [
        ['Time', '3 days', '20 min'],
        ['Steps', '12', '3'],
        ['People', '5', '1'],
      ],
    },
  },
  {
    id: 'chart',
    name: 'Chart',
    about: 'A bar, line or donut chart',
    content: {
      label: 'Growth',
      title: 'Revenue by quarter',
      chart: {
        type: 'bar',
        labels: ['Q1', 'Q2', 'Q3', 'Q4'],
        series: [{ name: 'Revenue', values: [1.2, 1.8, 2.6, 3.4] }],
        prefix: '$',
        suffix: 'M',
      },
    },
  },
  { id: 'blank', name: 'Blank', about: 'Nothing on it', content: {} },
];
export const LAYOUT_BY_ID = Object.fromEntries(LAYOUTS.map((l) => [l.id, l]));
const lines = (v) =>
  Array.isArray(v) ? v.map((x) => str(x, 400)).join('\n') : str(v, MAX_TEXT);
// A list of items (cards, numbers, milestones, people), at most `max`.
const itemsOf = (v, max) =>
  (Array.isArray(v) ? v : [])
    .filter((x) => x && typeof x === 'object')
    .slice(0, max);
const pad2 = (n) => String(n).padStart(2, '0');
// About how many lines `text` takes in a box `w` wide at `size` px, to
// place what goes under it before it's drawn (`k`: a letter's width in
// ems, on average).
const linesAt = (text, w, size, k = 0.52) => {
  const per = Math.max(4, Math.floor(w / (size * k)));
  return String(text || '')
    .split('\n')
    .reduce((n, l) => n + Math.max(1, Math.ceil(plainText(l).length / per)), 0);
};
// A table's rows (as many as a table holds, under its header), each as
// long as its columns.
const rowsOf = (v, cols) =>
  (Array.isArray(v) ? v : [])
    .slice(0, MAX_ROWS - 1)
    .map((r) => (Array.isArray(r) ? r : [r]))
    .map((r) => Array.from({ length: cols }, (_, j) => str(r[j], 400)));

/* ---------- the designs' own compositions ----------
   Film, Blueprint and Keycap lay some slides out their own way, as the
   hero pages they come from do; the rest take the shared layouts below in
   their type and colours. Each returns null for a layout it leaves to them. */

// Words over a photograph: light whatever the deck's colours.
const CREAM = '#f5efe6';
const CREAM_SOFT = 'rgba(245,239,230,0.74)';
const parts = () => {
  const out = [];
  return { out, add: (x) => (out.push(x), x) };
};
const filled = (c, k) => c[k] != null && String(c[k]).length > 0;
// About the height of `text` set `w` wide at `size` with line height `lh`.
const blockH = (text, w, size, lh, k = 0.5, max = 6) =>
  Math.ceil(Math.min(max, linesAt(text, w, size, k)) * size * lh) + 10;

/* Film: a dark photograph in a rounded frame on warm paper, the headline
   light on it, the name huge at its foot where the slide cuts it off, a
   card over the picture's corner. A slide without a picture takes a dark
   plate in the frame. */
function filmEls(id, t, c) {
  const { out, add } = parts();
  const R = 32;
  const has = (k) => filled(c, k);
  // The name at the top left, as on a site's bar, and huge at the foot.
  const brand = () =>
    has('label') &&
    add(
      el('text', 'label', 40, 24, 900, 52, {
        text: str(c.label, 200),
        style: {
          font: 'display',
          size: 34,
          weight: 600,
          ls: -0.02,
          lh: 1.3,
          color: 'ink',
        },
      }),
    );
  // Only a name is set that big: not a kicker ("Seed round · 2026"), an
  // address or a sentence.
  const mark = (color) => {
    const text = str(c.label, 200).trim();
    if (!text || plainText(text).length > 14 || /[@·.:/,]/.test(text)) return;
    const size = Math.round(
      Math.min(400, (DECK_W - 200) / (plainText(text).length * 0.54)),
    );
    add(
      el(
        'text',
        'mark',
        120,
        DECK_H + Math.round(size * 0.1) - Math.round(size * 0.814),
        DECK_W - 160,
        Math.round(size * 0.9),
        {
          text,
          style: {
            font: 'display',
            size,
            weight: 500,
            ls: -0.06,
            lh: 0.9,
            color,
            align: 'right',
          },
        },
      ),
    ).build = build('rise', { start: 'after', dur: 1.1 });
  };
  if (id === 'cover' || id === 'title' || id === 'closing') {
    const photo = id === 'cover';
    // The frame runs off the slide's foot, as a page runs on below its hero.
    if (photo)
      add(
        el('image', 'picture', 28, 96, DECK_W - 56, DECK_H - 36, {
          src: str(c.image, 2100),
          fit: 'cover',
          radius: R,
        }),
      ).build = build('fade', { dur: 1.0 });
    else
      add(
        el('shape', 'card', 28, 96, DECK_W - 56, DECK_H - 36, {
          shape: 'rect',
          fill: 'ink',
          radius: R,
        }),
      );
    brand();
    const on = photo ? CREAM : 'bg';
    const size = id === 'title' ? 132 : 120;
    const th = blockH(c.title, 1040, size, 0.98, 0.46, 4);
    add(
      display(t, 'title', str(c.title, 400), 112, 232, 1060, th, size, 'left', {
        color: on,
      }),
    ).build = build(t.fx, { dur: 0.9 });
    let y = 232 + th + 40;
    if (has('subtitle')) {
      const sh = blockH(c.subtitle, 760, 32, 1.4, 0.5, 4);
      add(
        words('subtitle', str(c.subtitle, 600), 112, y, 760, sh, 32, 'left', {
          color: photo ? CREAM_SOFT : 'bg',
          lh: 1.4,
        }),
      ).build = build('fade', { start: 'after' });
      y += sh + 28;
    }
    // A link under it, underlined: "Watch the film →".
    if (has('caption')) {
      const text = str(c.caption, 80);
      const w = Math.round(plainText(text).length * 30 * 0.52);
      add(
        words('caption', text, 112, y, w + 40, 44, 30, 'left', {
          color: on,
          weight: 500,
        }),
      ).build = build('fade', { start: 'with' });
      add(el('shape', 'motif', 112, y + 50, w, 2, { shape: 'rect', fill: on }));
    }
    mark(on);
    // A card over the picture's corner: a thumbnail, a title and a line.
    const it = photo ? itemsOf(c.items, 1)[0] : null;
    if (it) {
      const y = DECK_H - 64 - 156;
      add(
        el('shape', 'card', 64, y, 560, 156, {
          shape: 'rect',
          fill: 'rgba(22,17,13,0.58)',
          stroke: 'rgba(255,255,255,0.16)',
          sw: 2,
          radius: 24,
        }),
      ).build = build('rise', { start: 'after' });
      add(
        el('image', 'photo', 84, y + 20, 116, 116, {
          src: str(it.image, 2100),
          fit: 'cover',
          radius: 14,
        }),
      ).build = build('fade', { start: 'with' });
      add(
        words('heading', str(it.title, 120), 224, y + 30, 380, 44, 32, 'left', {
          color: CREAM,
          weight: 500,
          lh: 1.25,
        }),
      ).build = build('fade', { start: 'with' });
      add(
        words('body', str(it.text, 200), 224, y + 78, 380, 64, 25, 'left', {
          color: CREAM_SOFT,
          lh: 1.35,
        }),
      ).build = build('fade', { start: 'with' });
    }
    return out;
  }
  if (id === 'image') {
    add(
      el('image', 'picture', 28, 28, DECK_W - 56, DECK_H - 56, {
        src: str(c.image, 2100),
        fit: 'cover',
        radius: R,
      }),
    );
    // The words at the top left, as on the cover: a film's dark corner.
    const th = blockH(c.title, 1000, 96, 1.0, 0.46, 3);
    if (has('label'))
      add(
        words('label', str(c.label, 200), 112, 112, 900, 40, 26, 'left', {
          font: 'mono',
          color: CREAM_SOFT,
          upper: true,
          ls: 0.1,
          weight: 500,
        }),
      );
    add(
      display(
        t,
        'title',
        str(c.title, 400),
        112,
        has('label') ? 172 : 112,
        1040,
        th,
        96,
        'left',
        { color: CREAM, lh: 1.0 },
      ),
    ).build = build(t.fx, { dur: 0.9 });
    return out;
  }
  if (id === 'split') {
    add(
      el('image', 'picture', 28, 28, 1004, DECK_H - 56, {
        src: str(c.image, 2100),
        fit: 'cover',
        radius: R,
      }),
    ).build = build('fade', { dur: 0.9 });
    const x = 1128,
      w = DECK_W - x - M;
    const th = blockH(c.title, w, 84, 1.02, 0.46, 4);
    const bh = has('body') ? blockH(lines(c.body), w, 32, 1.45, 0.5, 10) : 0;
    let y = Math.max(
      96,
      Math.round(
        (DECK_H - ((has('label') ? 64 : 0) + th + (bh ? 48 + bh : 0))) / 2,
      ),
    );
    if (has('label'))
      (add(label(t, str(c.label, 200), x, y, w, 'left')), (y += 64));
    add(
      display(t, 'title', str(c.title, 400), x, y, w, th, 84, 'left', {
        lh: 1.02,
      }),
    ).build = build(t.fx);
    if (bh)
      add(
        words('body', lines(c.body), x, y + th + 48, w, bh, 32, 'left', {
          color: 'ink',
          lh: 1.45,
        }),
      ).build = build('fade', { start: 'after' });
    return out;
  }
  if (id === 'quote') {
    add(
      el('shape', 'card', 28, 28, DECK_W - 56, DECK_H - 56, {
        shape: 'rect',
        fill: 'ink',
        radius: R,
      }),
    );
    add(
      display(
        t,
        'quote',
        `“${str(c.quote, 600).replace(/^[“"]|[”"]$/g, '')}”`,
        160,
        180,
        1500,
        520,
        88,
        'left',
        { color: 'bg', lh: 1.06, valign: 'bottom' },
      ),
    ).build = build(t.fx, { dur: 0.9 });
    if (has('by'))
      add(
        words(
          'label',
          `— ${str(c.by, 200).replace(/^[—–-]\s*/, '')}`,
          160,
          760,
          1200,
          44,
          28,
          'left',
          {
            font: 'mono',
            color: 'bg',
            upper: true,
            ls: 0.1,
            weight: 500,
            lh: 1.4,
          },
        ),
      ).build = build('fade', { start: 'after' });
    return out;
  }
  return null;
}

/* Blueprint: a drawing sheet. Cobalt headlines, a red dot before the mono
   label, pictures held in thin frames with corner ticks and a figure
   caption, cards as numbered figures, and the title in a drawing's title
   block. The cover is the drawing turning real: its picture fills the
   slide, the words on its empty paper. */
function blueprintEls(id, t, c) {
  const { out, add } = parts();
  const has = (k) => filled(c, k);
  // A picture in a thin frame, a tick at each corner.
  const framed = (x, y, w, h) => {
    add(
      el('image', 'picture', x, y, w, h, {
        src: str(c.image, 2100),
        fit: 'cover',
        radius: 4,
      }),
    ).build = build('fade', { dur: 0.8 });
    add(
      el('shape', 'motif', x - 12, y - 12, w + 24, h + 24, {
        shape: 'rect',
        fill: null,
        stroke: 'line',
        sw: 2,
        radius: 8,
      }),
    );
    for (const [cx, cy] of [
      [x - 12, y - 12],
      [x + w + 12, y - 12],
      [x - 12, y + h + 12],
      [x + w + 12, y + h + 12],
    ]) {
      add(
        el('shape', 'motif', cx - 14, cy - 1, 28, 2, {
          shape: 'rect',
          fill: 'accent',
        }),
      );
      add(
        el('shape', 'motif', cx - 1, cy - 14, 2, 28, {
          shape: 'rect',
          fill: 'accent',
        }),
      );
    }
  };
  // The words as one block: label (unless `kicker` is off), title, a line
  // of text, in the middle of the slide's height; returns its foot.
  const block = (x, w, size, kicker = true, after = 0) => {
    const lab = kicker && has('label');
    const th = blockH(c.title, w, size, 1.02, 0.46, 4);
    const sh = has('subtitle')
      ? blockH(c.subtitle, Math.min(w, 640), 30, 1.5, 0.5, 5)
      : has('body')
        ? blockH(lines(c.body), w, 30, 1.5, 0.5, 10)
        : 0;
    let y = Math.round(
      (DECK_H - ((lab ? 72 : 0) + th + (sh ? 40 + sh : 0) + after)) / 2,
    );
    if (lab) (add(label(t, str(c.label, 200), x, y, w, 'left')), (y += 72));
    add(
      display(t, 'title', str(c.title, 400), x, y, w, th, size, 'left', {
        lh: 1.02,
      }),
    ).build = build(t.fx, { dur: 0.7 });
    y += th + 40;
    if (has('subtitle'))
      add(
        words(
          'subtitle',
          str(c.subtitle, 600),
          x,
          y,
          Math.min(w, 640),
          sh,
          30,
          'left',
          { lh: 1.5 },
        ),
      ).build = build('fade', { start: 'after' });
    else if (has('body'))
      add(
        words('body', lines(c.body), x, y, w, sh, 30, 'left', {
          color: 'ink',
          lh: 1.5,
        }),
      ).build = build('fade', { start: 'after' });
    return y + sh;
  };
  if (id === 'cover') {
    // A drawing turning real (its caption names the two sides, "Drawing /
    // Real") fills the slide, the words on its empty paper; any other
    // picture stands framed on the right.
    const [a, b] = str(c.caption, 120).split(/\s*\/\s*/);
    if (!b) {
      framed(1000, 200, 792, 680);
      block(M, 760, 104);
      return out;
    }
    add(
      el('image', 'picture', 0, 0, DECK_W, DECK_H, {
        src: str(c.image, 2100),
        fit: 'cover',
      }),
    ).build = null;
    block(M, 700, 104);
    if (a)
      add(
        words(
          'caption',
          `◂  ${a}`,
          1340 - 40 - 400,
          940,
          400,
          36,
          22,
          'right',
          { font: 'mono', color: 'accent', upper: true, ls: 0.16, weight: 500 },
        ),
      );
    if (b)
      add(
        words('motif', `${b}  ▸`, 1340 + 40, 940, 400, 36, 22, 'left', {
          font: 'mono',
          color: 'accent',
          upper: true,
          ls: 0.16,
          weight: 500,
        }),
      );
    return out;
  }
  if (id === 'title' || id === 'closing') {
    // The closing's way on, its label, is a button under its words.
    const button = id === 'closing' && has('label');
    const end = block(
      M,
      1300,
      id === 'title' ? 132 : 112,
      !button,
      button ? 144 : 0,
    );
    if (button) {
      const text = `${str(c.label, 120)}  →`;
      const w = Math.round(plainText(text).length * 30 * 0.56 + 96);
      add(
        el('shape', 'motif', M, end + 56, w, 88, {
          shape: 'rect',
          fill: 'accent',
          radius: 14,
        }),
      ).build = build('rise', { start: 'after' });
      add(
        words('label', text, M, end + 56 + 22, w, 44, 30, 'center', {
          color: 'accentInk',
          weight: 500,
          lh: 1.4,
        }),
      ).build = build('fade', { start: 'with' });
    }
    // A drawing's title block in the corner.
    const bx = DECK_W - M - 520,
      by = DECK_H - 96 - 136;
    add(
      el('shape', 'motif', bx, by, 520, 136, {
        shape: 'rect',
        fill: null,
        stroke: 'accent',
        sw: 2,
      }),
    );
    add(
      el('shape', 'motif', bx, by + 68, 520, 2, {
        shape: 'rect',
        fill: 'accent',
        opacity: 0.5,
      }),
    );
    add(
      el('shape', 'motif', bx + 340, by, 2, 136, {
        shape: 'rect',
        fill: 'accent',
        opacity: 0.5,
      }),
    );
    const cell = (text, x, y, w, color = 'accent') =>
      add(
        words('motif', text, x + 20, y + 20, w - 40, 32, 20, 'left', {
          font: 'mono',
          color,
          upper: true,
          ls: 0.12,
          weight: 500,
          lh: 1.4,
        }),
      );
    cell(id === 'title' ? 'Title sheet' : 'Last sheet', bx, by, 340);
    cell('Rev A', bx + 340, by, 180, 'muted');
    cell('Scale 1:1', bx, by + 68, 340, 'muted');
    cell(id === 'title' ? 'No. 01' : 'End', bx + 340, by + 68, 180, 'muted');
    return out;
  }
  if (id === 'split') {
    framed(M + 12, 280, 880, 520);
    if (has('caption'))
      add(
        words(
          'caption',
          `Fig. — ${str(c.caption, 200)}`,
          M,
          840,
          900,
          36,
          22,
          'left',
          { font: 'mono', color: 'accent', upper: true, ls: 0.12, weight: 500 },
        ),
      );
    block(1140, DECK_W - M - 1140, 84);
    return out;
  }
  if (id === 'image') {
    add(
      el('image', 'picture', 0, 0, DECK_W, DECK_H, {
        src: str(c.image, 2100),
        fit: 'cover',
      }),
    ).build = null;
    if (has('label')) add(label(t, str(c.label, 200), M, 120, 900, 'left'));
    add(
      display(
        t,
        'title',
        str(c.title, 400),
        M,
        184,
        900,
        blockH(c.title, 900, 84, 1.02, 0.5, 3),
        84,
        'left',
        { lh: 1.02 },
      ),
    ).build = build(t.fx);
    if (has('caption'))
      add(
        words(
          'caption',
          str(c.caption, 200),
          M,
          DECK_H - 120,
          900,
          36,
          22,
          'left',
          { font: 'mono', color: 'accent', upper: true, ls: 0.12, weight: 500 },
        ),
      );
    return out;
  }
  if (id === 'cards') {
    const items = itemsOf(c.items, 4);
    if (has('label')) add(label(t, str(c.label, 200), M, 104, IN, 'left'));
    if (has('title'))
      add(
        display(
          t,
          'title',
          str(c.title, 400),
          M,
          168,
          1500,
          140,
          t.heading.size,
          'left',
          { lh: 1.04 },
        ),
      ).build = build(t.fx);
    const n = Math.max(1, items.length),
      gap = 32,
      cw = (IN - (n - 1) * gap) / n;
    items.forEach((it, i) => {
      const x = M + i * (cw + gap);
      add(
        el('shape', 'card', x, 400, cw, 540, {
          shape: 'rect',
          fill: 'bg',
          stroke: 'line',
          sw: 2,
          radius: t.radius,
        }),
      ).build = build(t.list, { start: 'after' });
      add(
        words(
          'index',
          `Fig. ${pad2(i + 1)}`,
          x + 40,
          440,
          cw - 120,
          36,
          22,
          'left',
          { font: 'mono', color: 'accent', upper: true, ls: 0.12, weight: 500 },
        ),
      ).build = build('fade', { start: 'with', delay: 0.1 });
      add(
        words('motif', '+', x + cw - 72, 428, 40, 44, 32, 'right', {
          font: 'mono',
          color: 'accent',
          weight: 400,
        }),
      );
      add(
        words(
          'heading',
          str(it?.title, 120),
          x + 40,
          680,
          cw - 80,
          64,
          n > 3 ? 40 : 46,
          'left',
          { color: 'ink', font: 'display', weight: 500, ls: -0.02, lh: 1.15 },
        ),
      ).build = build('fade', { start: 'with', delay: 0.15 });
      add(
        words(
          'body',
          str(it?.text, 400),
          x + 40,
          756,
          cw - 80,
          160,
          27,
          'left',
          { lh: 1.45 },
        ),
      ).build = build('fade', { start: 'with', delay: 0.2 });
    });
    return out;
  }
  return null;
}

/* Keycap: rounded tiles on warm black, as a keyboard's keys are, a cream
   one standing on its own side, a picture behind a fine inner line and an
   outline, each with a mono label in its corner and a caption at its
   foot; light headlines; numbers on a spec strip under a ruler. */
const tileLabel = (c) =>
  (str(c.label, 40)
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 3)
    .toUpperCase() || 'T') + '_';
function tile(
  add,
  t,
  kind,
  x,
  y,
  w,
  h,
  { tag, caption, src, at = 'after', role = 'photo' },
) {
  const r = Math.round(Math.min(w, h) * 0.15);
  const ins = Math.max(10, Math.round(Math.min(w, h) * 0.034));
  const ink = kind === 'cream' ? 'bg' : kind === 'photo' ? CREAM : 'ink';
  if (kind === 'cream') {
    add(
      el('shape', 'card', x, y + ins, w, h, {
        shape: 'rect',
        fill: 'c1',
        radius: r,
        opacity: 0.55,
      }),
    );
    add(
      el('shape', 'card', x, y, w, h, { shape: 'rect', fill: 'c1', radius: r }),
    ).build = build(t.list, { start: at });
    add(
      el('shape', 'motif', x + ins, y + ins, w - 2 * ins, h - 2 * ins, {
        shape: 'rect',
        fill: null,
        stroke: 'rgba(0,0,0,0.08)',
        sw: 2,
        radius: r - ins,
      }),
    );
  } else if (kind === 'photo') {
    add(
      el('image', role, x, y, w, h, {
        src: str(src, 2100),
        fit: 'cover',
        radius: r,
      }),
    ).build = build(t.list, { start: at });
    add(
      el('shape', 'motif', x + ins, y + ins, w - 2 * ins, h - 2 * ins, {
        shape: 'rect',
        fill: null,
        stroke: 'rgba(255,255,255,0.24)',
        sw: 2,
        radius: r - ins,
      }),
    );
  } else {
    add(
      el('shape', 'card', x, y, w, h, {
        shape: 'rect',
        fill: null,
        stroke: 'ink',
        sw: 2,
        radius: r,
        opacity: 0.6,
      }),
    ).build = build(t.list, { start: at });
    add(
      el('shape', 'motif', x + ins, y + ins, w - 2 * ins, h - 2 * ins, {
        shape: 'rect',
        fill: null,
        stroke: 'ink',
        sw: 1.5,
        radius: r - ins,
        opacity: 0.22,
      }),
    );
  }
  if (tag)
    add(
      words(
        'index',
        tag,
        x + ins + 24,
        y + ins + 22,
        w / 2,
        32,
        Math.min(24, Math.max(18, Math.round(w * 0.05))),
        'left',
        { font: 'mono', color: ink, weight: 500 },
      ),
    );
  if (caption) {
    const size = Math.max(26, Math.round(w * 0.075));
    const ch = blockH(caption, w * 0.5, size, 1.08, 0.5, 4);
    add(
      words(
        'heading',
        caption,
        x + w * 0.44,
        y + h - ins - 30 - ch,
        w * 0.56 - ins - 24,
        ch,
        size,
        'left',
        { color: ink, weight: 600, italic: true, ls: -0.02, lh: 1.08 },
      ),
    );
  }
}
// A ruler across the slide at `y`, the hairline under it.
const ruler = (add, y) => {
  add(
    el('shape', 'motif', 0, y, DECK_W, 18, {
      shape: 'ticks',
      stroke: 'line',
      sw: 2,
      cols: 120,
    }),
  );
  add(
    el('shape', 'motif', 0, y + 18, DECK_W, 2, { shape: 'rect', fill: 'line' }),
  );
};
function keycapEls(id, t, c) {
  const { out, add } = parts();
  const has = (k) => filled(c, k);
  const tag = tileLabel(c);
  // A strip of `cells` (each { index, value?, title, text? }) under a
  // ruler at `y`, divided by lines, to the slide's foot.
  const strip = (cells, y) => {
    ruler(add, y);
    const n = Math.max(1, cells.length),
      cw = DECK_W / n;
    cells.forEach((cl, i) => {
      const x = i * cw;
      if (i)
        add(
          el('shape', 'motif', x, y + 20, 2, DECK_H - y - 20, {
            shape: 'rect',
            fill: 'line',
          }),
        );
      if (cl.value) {
        add(
          words('index', pad2(i + 1), x + 56, y + 64, 120, 36, 26, 'left', {
            font: 'mono',
            color: 'accent',
            weight: 500,
          }),
        ).build = build('fade', { start: 'after' });
        add(
          display(
            t,
            'value',
            cl.value,
            x + 56,
            y + 116,
            cw - 96,
            170,
            cells.length > 3 ? 132 : 150,
            'left',
            { color: 'ink', lh: 1 },
          ),
        ).build = build('rise', { start: 'with', delay: 0.05 });
        add(
          words('heading', cl.title, x + 56, y + 300, cw - 96, 44, 32, 'left', {
            color: 'ink',
            weight: 500,
          }),
        ).build = build('fade', { start: 'with', delay: 0.1 });
        if (cl.text)
          add(
            words('body', cl.text, x + 56, y + 352, cw - 96, 100, 26, 'left', {
              lh: 1.4,
            }),
          ).build = build('fade', { start: 'with', delay: 0.15 });
      } else
        add(
          words(
            'spec',
            `==${pad2(i + 1)}==  ${cl.title}`,
            x + 56,
            y + (DECK_H - y) / 2 - 8,
            cw - 96,
            40,
            24,
            'left',
            { font: 'mono', color: 'muted', weight: 400 },
          ),
        ).build = build('fade', { start: 'after' });
    });
  };
  if (id === 'cover' || id === 'title') {
    const specs = (Array.isArray(c.specs) ? c.specs : [])
      .map((x) => str(x, 80))
      .filter(Boolean)
      .slice(0, 4);
    const items = itemsOf(c.items, 3);
    let top = 140;
    if (id === 'cover') {
      // Three keys: a cream one, the picture raised in the middle, an outline.
      tile(add, t, 'cream', 335, 140, 350, 350, {
        tag: tag + '01',
        caption: str(items[0]?.title, 80),
      });
      tile(add, t, 'photo', 725, 80, 470, 470, {
        tag: tag + '02',
        src: c.image,
        at: 'with',
        role: 'picture',
      });
      tile(add, t, 'outline', 1235, 140, 350, 350, {
        tag: tag + '03',
        caption: str(items[1]?.title, 80),
        at: 'with',
      });
      top = 600;
    }
    const size = id === 'title' ? 168 : 120;
    const th = blockH(c.title, 1060, size, 0.98, 0.46, 3);
    const foot = specs.length ? 884 : 980;
    const y =
      id === 'cover'
        ? Math.max(top, foot - th)
        : Math.max(top + 140, foot - th);
    if (id === 'title' && has('label'))
      add(
        words('label', str(c.label, 200), M, y - 80, 900, 40, 26, 'left', {
          font: 'mono',
          color: 'accent',
          upper: true,
          ls: 0.1,
          weight: 500,
        }),
      );
    add(
      display(t, 'title', str(c.title, 400), M, y, 1060, th, size, 'left', {
        lh: 0.98,
      }),
    ).build = build(t.fx, { start: 'after', dur: 0.8 });
    if (has('subtitle'))
      add(
        words(
          'subtitle',
          str(c.subtitle, 600),
          1240,
          y + 28,
          DECK_W - 1240 - M,
          220,
          30,
          'left',
          { color: 'ink', lh: 1.45, weight: 400 },
        ),
      ).build = build('fade', { start: 'after' });
    if (specs.length)
      strip(
        specs.map((x) => ({ title: x })),
        916,
      );
    return out;
  }
  if (id === 'cards') {
    const items = itemsOf(c.items, 4);
    if (has('label'))
      add(
        words('label', str(c.label, 200), M, 112, 900, 40, 26, 'left', {
          font: 'mono',
          color: 'accent',
          upper: true,
          ls: 0.1,
          weight: 500,
        }),
      );
    if (has('title'))
      add(
        display(
          t,
          'title',
          str(c.title, 400),
          M,
          168,
          1500,
          140,
          t.heading.size,
          'left',
          { lh: 1 },
        ),
      ).build = build(t.fx);
    const n = Math.max(1, items.length),
      gap = 48,
      tw = (IN - (n - 1) * gap) / n,
      th = Math.min(tw, 470);
    let photos = 0;
    items.forEach((it, i) => {
      const kind = it.image ? 'photo' : (i - photos) % 2 ? 'outline' : 'cream';
      if (it.image) photos++;
      const x = M + i * (tw + gap);
      tile(add, t, kind, x, 372, tw, th, {
        tag: tag + pad2(i + 1),
        caption: kind === 'photo' ? '' : str(it.title, 80),
        src: it.image,
        at: i ? 'with' : 'after',
      });
      if (kind === 'photo')
        add(
          words(
            'heading',
            str(it.title, 80),
            x,
            372 + th + 40,
            tw,
            44,
            32,
            'left',
            { color: 'ink', weight: 600, italic: true, ls: -0.02 },
          ),
        );
      if (it.text)
        add(
          words(
            'body',
            str(it.text, 300),
            x,
            372 + th + (kind === 'photo' ? 92 : 44),
            tw,
            120,
            26,
            'left',
            { lh: 1.45 },
          ),
        ).build = build('fade', { start: 'with', delay: 0.15 });
    });
    return out;
  }
  if (id === 'metrics') {
    const items = itemsOf(c.items, 4);
    if (has('label'))
      add(
        words('label', str(c.label, 200), M, 112, 900, 40, 26, 'left', {
          font: 'mono',
          color: 'accent',
          upper: true,
          ls: 0.1,
          weight: 500,
        }),
      );
    if (has('title'))
      add(
        display(
          t,
          'title',
          str(c.title, 400),
          M,
          168,
          1500,
          140,
          t.heading.size,
          'left',
          { lh: 1 },
        ),
      ).build = build(t.fx);
    strip(
      items.map((it) => ({
        value: str(it.value, 40) || '—',
        title: str(it.title, 80),
        text: str(it.text, 200),
      })),
      480,
    );
    return out;
  }
  if (id === 'image') {
    tile(add, t, 'photo', 56, 56, DECK_W - 112, DECK_H - 112, {
      tag: tag + '04',
      src: c.image,
      at: 'with',
      role: 'picture',
    });
    const th = blockH(c.title, 1200, 104, 0.98, 0.46, 3);
    add(
      display(
        t,
        'title',
        str(c.title, 400),
        140,
        DECK_H - 140 - th,
        1240,
        th,
        104,
        'left',
        { color: CREAM, lh: 0.98 },
      ),
    ).build = build(t.fx, { dur: 0.9 });
    return out;
  }
  if (id === 'split') {
    tile(add, t, 'photo', 56, 56, 900, DECK_H - 112, {
      tag: tag + '05',
      src: c.image,
      at: 'with',
      role: 'picture',
    });
    const x = 1060,
      w = DECK_W - x - M;
    const th = blockH(c.title, w, 96, 0.98, 0.46, 4);
    const bh = has('body') ? blockH(lines(c.body), w, 30, 1.45, 0.5, 10) : 0;
    let y = Math.round(
      (DECK_H - ((has('label') ? 72 : 0) + th + (bh ? 48 + bh : 0))) / 2,
    );
    if (has('label'))
      (add(
        words('label', str(c.label, 200), x, y, w, 40, 26, 'left', {
          font: 'mono',
          color: 'accent',
          upper: true,
          ls: 0.1,
          weight: 500,
        }),
      ),
        (y += 72));
    add(
      display(t, 'title', str(c.title, 400), x, y, w, th, 96, 'left', {
        lh: 0.98,
      }),
    ).build = build(t.fx);
    if (bh)
      add(
        words('body', lines(c.body), x, y + th + 48, w, bh, 30, 'left', {
          color: 'ink',
          lh: 1.45,
        }),
      ).build = build('fade', { start: 'after' });
    return out;
  }
  if (id === 'statement' || id === 'closing') {
    const size = id === 'closing' ? 168 : 120;
    const th = blockH(c.title, 1500, size, 0.98, 0.46, 4);
    const y = 880 - th;
    ruler(add, 960);
    if (id === 'statement' && has('label'))
      add(
        words('label', str(c.label, 200), M, y - 80, 900, 40, 26, 'left', {
          font: 'mono',
          color: 'accent',
          upper: true,
          ls: 0.1,
          weight: 500,
        }),
      );
    add(
      display(t, 'title', str(c.title, 600), M, y, 1500, th, size, 'left', {
        lh: 0.98,
      }),
    ).build = build(t.fx, { dur: 0.8 });
    if (id === 'closing') {
      if (has('subtitle'))
        add(
          words(
            'subtitle',
            str(c.subtitle, 600),
            M,
            y - 96,
            1000,
            48,
            34,
            'left',
            { color: 'muted' },
          ),
        ).build = build('fade', { start: 'after' });
      if (has('label')) {
        const text = str(c.label, 120);
        const w = Math.round(plainText(text).length * 30 * 0.58 + 88);
        add(
          el('shape', 'motif', DECK_W - M - w, 140, w, 84, {
            shape: 'rect',
            fill: 'accent',
            radius: 12,
          }),
        ).build = build('rise', { start: 'after' });
        add(
          words('label', text, DECK_W - M - w, 160, w, 44, 30, 'center', {
            color: 'accentInk',
            weight: 500,
            lh: 1.4,
          }),
        ).build = build('fade', { start: 'with' });
      }
    }
    return out;
  }
  return null;
}
const MOTIF_ELS = {
  film: filmEls,
  blueprint: blueprintEls,
  keycap: keycapEls,
  ...Object.fromEntries(
    ['dusk', 'gilded', 'toybox', 'sketch', 'vellum', 'blackout'].map((id) => [
      id,
      (layout, t, c) => referenceEls(layout, t, c, { el, plainText }),
    ]),
  ),
};

/** The elements of a slide in layout `id` of theme `t`, saying `c` (an
    outline: label, title, subtitle, body, number, stat, caption, quote,
    by, left, leftText, right, rightText, items, image). */
export function layoutEls(id, t, c = {}) {
  const own = MOTIF_ELS[t.motif]?.(id, t, c);
  if (own) return own;
  const center = t.align === 'center';
  const A = center ? 'center' : 'left';
  const T = t.title,
    Hs = t.heading.size;
  const out = [];
  const add = (x) => (out.push(x), x);
  const has = (k) => c[k] != null && String(c[k]).length > 0;
  const head = (y = 168, h = 220) => {
    if (has('label')) add(label(t, str(c.label, 200), M, y - 64, IN, A));
    if (has('title'))
      add(
        display(
          t,
          'title',
          str(c.title, 400),
          M,
          y,
          center ? IN : 1500,
          h,
          Hs,
          A,
          { lh: 1.06 },
        ),
      ).build = build(t.fx);
  };
  if (id === 'title') {
    if (t.motif === 'bar') {
      if (has('label')) add(label(t, str(c.label, 200), M, 112, IN, 'left'));
      add(
        display(t, 'title', str(c.title, 400), M, 196, IN, 560, T.size, 'left'),
      ).build = build(t.fx, { by: 'line', dur: 0.7 });
      add(
        el('shape', 'motif', M, 800, 260, 16, {
          shape: 'rect',
          fill: 'accent',
        }),
      ).build = build('wipe', { start: 'after', dur: 0.5 });
      if (has('subtitle'))
        add(
          words(
            'subtitle',
            str(c.subtitle, 600),
            M,
            856,
            1100,
            120,
            40,
            'left',
            { color: 'ink' },
          ),
        ).build = build('fade', { start: 'with', delay: 0.2 });
      return out;
    }
    if (t.motif === 'sun') {
      add(
        el('shape', 'motif', 1080, 600, 720, 360, {
          shape: 'half',
          fill: 'accent',
        }),
      ).build = build('rise', { start: 'with', dur: 1.1 });
      if (has('label')) add(label(t, str(c.label, 200), M, 196, 900, 'left'));
      add(
        display(
          t,
          'title',
          str(c.title, 400),
          M,
          268,
          900,
          360,
          T.size * 0.86,
          'left',
        ),
      ).build = build(t.fx);
      if (has('subtitle'))
        add(
          words('subtitle', str(c.subtitle, 600), M, 660, 800, 200, 36, 'left'),
        ).build = build('fade', { start: 'after' });
      return out;
    }
    const top = center ? 330 : 400;
    if (has('label')) add(label(t, str(c.label, 200), M, top - 68, IN, A));
    add(
      display(
        t,
        'title',
        str(c.title, 400),
        center ? M : M,
        top,
        center ? IN : 1560,
        300,
        T.size,
        A,
      ),
    ).build = build(t.fx, { by: t.fx === 'mask' ? 'line' : 'all' });
    if (has('subtitle'))
      add(
        words(
          'subtitle',
          str(c.subtitle, 600),
          center ? 360 : M,
          top + 320,
          center ? 1200 : 1100,
          120,
          38,
          A,
        ),
      ).build = build('fade', { start: 'after' });
    if (t.motif === 'dots')
      add(
        el('shape', 'motif', 560, top + 470, 800, 16, {
          shape: 'dots',
          fill: 'ink',
          rows: 1,
          cols: 24,
        }),
      ).build = build('fade', { start: 'with', delay: 0.3 });
    if (t.motif === 'rule')
      add(
        el(
          'shape',
          'motif',
          center ? 760 : M,
          top - 100,
          center ? 400 : 1560,
          2,
          { shape: 'line', stroke: 'accent', sw: 3 },
        ),
      ).build = build('wipe', { start: 'with', dur: 0.9 });
    return out;
  }
  if (id === 'section') {
    const n = add(
      display(
        t,
        'number',
        str(c.number, 20) || '01',
        M,
        center ? 250 : 300,
        IN,
        260,
        t.motif === 'bar' ? 260 : 220,
        A,
        { color: 'accent' },
      ),
    );
    n.build = build(t.fx === 'mask' ? 'mask' : 'pop', { dur: 0.7 });
    add(
      display(
        t,
        'title',
        str(c.title, 400),
        M,
        center ? 540 : 580,
        IN,
        240,
        Hs * 1.1,
        A,
      ),
    ).build = build(t.fx, { start: 'after' });
    if (t.motif === 'bar')
      add(
        el('shape', 'motif', M, 880, IN, 2, {
          shape: 'line',
          stroke: 'ink',
          sw: 2,
        }),
      );
    return out;
  }
  if (id === 'bullets') {
    head();
    add(
      words('body', lines(c.body), M, 440, center ? IN : 1320, 520, 42, A, {
        color: 'ink',
        lh: 1.5,
        list: center ? null : 'bullet',
      }),
    ).build = build(t.list, { by: 'line' });
    return out;
  }
  if (id === 'two') {
    head();
    const cw = (IN - 96) / 2;
    [
      ['left', 'leftText', M],
      ['right', 'rightText', M + cw + 96],
    ].forEach(([k, kt, x], i) => {
      add(
        words('heading', str(c[k], 200), x, 440, cw, 60, 40, 'left', {
          color: 'accent',
          weight: 600,
          font: 'text',
        }),
      ).build = build(t.list);
      add(
        words('body', lines(c[kt]), x, 512, cw, 420, 36, 'left', {
          color: 'ink',
          lh: 1.45,
        }),
      ).build = build('fade', { start: 'with', delay: 0.1 });
    });
    return out;
  }
  if (id === 'stat') {
    if (has('label')) add(label(t, str(c.label, 200), M, 232, IN, A));
    add(
      display(
        t,
        'stat',
        str(c.stat, 40),
        M,
        290,
        IN,
        400,
        t.motif === 'bar' ? 360 : 320,
        A,
        { color: 'accent', ls: -0.05, lh: 1 },
      ),
    ).build = build(t.fx === 'mask' ? 'mask' : 'pop', { dur: 0.8 });
    add(
      words(
        'caption',
        str(c.caption, 600),
        center ? 360 : M,
        720,
        center ? 1200 : 1100,
        160,
        44,
        A,
        { color: 'ink', lh: 1.3 },
      ),
    ).build = build('fade', { start: 'after' });
    if (t.motif === 'dots')
      add(
        el('shape', 'motif', 560, 920, 800, 16, {
          shape: 'dots',
          fill: 'line',
          rows: 1,
          cols: 24,
        }),
      );
    return out;
  }
  if (id === 'cards') {
    head(168, 140);
    const items = itemsOf(c.items, 4);
    const n = Math.max(1, items.length);
    const gap = n > 3 ? 32 : 48,
      cw = (IN - (n - 1) * gap) / n,
      pad = n > 3 ? 40 : 48;
    items.forEach((it, i) => {
      const x = M + i * (cw + gap);
      const start = 'after';
      add(
        el('shape', 'card', x, 420, cw, 500, {
          shape: 'rect',
          fill: 'card',
          stroke: 'line',
          sw: 2,
          radius: t.radius,
        }),
      ).build = build(t.list === 'mask' ? 'rise' : t.list, { start });
      add(
        words(
          'index',
          pad2(i + 1),
          x + pad,
          468,
          cw - 2 * pad,
          44,
          28,
          'left',
          { font: 'mono', color: 'accent', weight: 500 },
        ),
      ).build = build('fade', { start: 'with', delay: 0.1 });
      add(
        words(
          'heading',
          str(it?.title, 120),
          x + pad,
          640,
          cw - 2 * pad,
          70,
          n > 3 ? 40 : 46,
          'left',
          {
            color: 'ink',
            weight: t.title.weight >= 500 ? 600 : t.title.weight,
            font: 'display',
            ls: -0.02,
            lh: 1.15,
          },
        ),
      ).build = build('fade', { start: 'with', delay: 0.15 });
      add(
        words(
          'body',
          str(it?.text, 400),
          x + pad,
          724,
          cw - 2 * pad,
          160,
          n > 3 ? 28 : 30,
          'left',
          { lh: 1.4 },
        ),
      ).build = build('fade', { start: 'with', delay: 0.2 });
    });
    return out;
  }
  if (id === 'quote') {
    const serif = t.pair === 'instrument' || t.pair === 'fraunces';
    // The words sit just above who said them, however many lines they take.
    add(
      display(
        t,
        'quote',
        `“${str(c.quote, 600).replace(/^[“"]|[”"]$/g, '')}”`,
        center ? M : M + 40,
        180,
        center ? IN : 1500,
        500,
        76,
        A,
        {
          lh: 1.12,
          italic: serif,
          weight: Math.min(t.title.weight, 600),
          valign: 'bottom',
        },
      ),
    ).build = build(t.fx, { by: t.fx === 'mask' ? 'line' : 'all' });
    if (has('by'))
      add(
        label(
          { ...t, label: { dot: t.label.dot } },
          `— ${str(c.by, 200).replace(/^[—–-]\s*/, '')}`,
          center ? M : M + 40,
          728,
          center ? IN : 1200,
          A,
        ),
      ).build = build('fade', { start: 'after' });
    return out;
  }
  if (id === 'image') {
    add(
      el('image', 'picture', 0, 0, DECK_W, DECK_H, {
        src: str(c.image, 2100),
        fit: 'cover',
      }),
    ).build = null;
    if (has('label'))
      add(
        words('label', str(c.label, 200), M, 80, 1400, 48, 26, 'left', {
          color: '#ffffff',
          plate: 'rgba(0,0,0,0.55)',
          font: 'mono',
        }),
      );
    add(
      display(t, 'title', str(c.title, 400), M, 820, 1400, 140, 72, 'left', {
        color: '#ffffff',
        plate: 'rgba(0,0,0,0.55)',
        lh: 1.15,
      }),
    ).build = build('rise');
    if (has('caption'))
      add(
        words('caption', str(c.caption, 600), M, 984, 1400, 40, 24, 'left', {
          color: '#ffffff',
          plate: 'rgba(0,0,0,0.55)',
        }),
      );
    return out;
  }
  if (id === 'split') {
    add(
      el('image', 'picture', 0, 0, 900, DECK_H, {
        src: str(c.image, 2100),
        fit: 'cover',
      }),
    );
    if (has('label')) add(label(t, str(c.label, 200), 1000, 300, 780, 'left'));
    add(
      display(t, 'title', str(c.title, 400), 1000, 360, 800, 260, 72, 'left', {
        lh: 1.06,
      }),
    ).build = build(t.fx);
    add(
      words('body', lines(c.body), 1000, 640, 780, 300, 34, 'left', {
        color: 'ink',
        lh: 1.45,
      }),
    ).build = build('fade', { start: 'after' });
    return out;
  }
  if (id === 'cover') {
    // Sharp themes run the picture to the slide's edge; the rest inset it,
    // rounded as their cards are.
    const inset = t.radius ? 56 : 0;
    add(
      el(
        'image',
        'picture',
        1008,
        inset,
        DECK_W - 1008 - inset,
        DECK_H - 2 * inset,
        {
          src: str(c.image, 2100),
          fit: 'cover',
          ...(t.radius ? { radius: Math.min(t.radius, 32) } : {}),
        },
      ),
    ).build = build('fade', { dur: 0.9 });
    // The words as one block, in the middle of the slide's height.
    const size = Math.min(T.size, 112);
    const th =
      Math.ceil(Math.min(4, linesAt(c.title, 800, size)) * size * T.lh) + 12;
    const sh = has('subtitle')
      ? Math.ceil(Math.min(4, linesAt(c.subtitle, 760, 36, 0.5)) * 36 * 1.4) + 8
      : 0;
    let y = Math.round(
      (DECK_H - ((has('label') ? 64 : 0) + th + (sh ? 44 + sh : 0))) / 2,
    );
    if (has('label'))
      (add(label(t, str(c.label, 200), M, y, 800, 'left')), (y += 64));
    add(
      display(t, 'title', str(c.title, 400), M, y, 800, th, size, 'left'),
    ).build = build(t.fx, { by: t.fx === 'mask' ? 'line' : 'all' });
    if (sh)
      add(
        words(
          'subtitle',
          str(c.subtitle, 600),
          M,
          y + th + 44,
          760,
          sh,
          36,
          'left',
        ),
      ).build = build('fade', { start: 'after' });
    if (has('caption'))
      add(
        words('caption', str(c.caption, 600), M, 970, 800, 44, 26, 'left', {
          font: 'mono',
          color: 'accent',
        }),
      ).build = build('fade', { start: 'with', delay: 0.2 });
    return out;
  }
  if (id === 'statement') {
    // The sentence and its label as one block, a little above the middle.
    const size = Math.round(Hs * 1.2),
      w = center ? IN : 1560;
    const th =
      Math.ceil(Math.min(6, linesAt(c.title, w, size)) * size * 1.08) + 12;
    let y = Math.max(
      140,
      Math.round((DECK_H - ((has('label') ? 64 : 0) + th)) / 2) - 24,
    );
    if (t.motif === 'rule' || t.motif === 'bar')
      add(
        el('shape', 'motif', center ? 860 : M, y - 44, 200, 8, {
          shape: 'rect',
          fill: 'accent',
        }),
      ).build = build('wipe', { start: 'with', dur: 0.6 });
    if (has('label'))
      (add(label(t, str(c.label, 200), M, y, IN, A)), (y += 64));
    add(
      display(t, 'title', str(c.title, 600), M, y, w, th, size, A, {
        lh: 1.08,
      }),
    ).build = build(t.fx, { by: t.fx === 'mask' ? 'line' : 'all', dur: 0.8 });
    return out;
  }
  if (id === 'agenda') {
    const items = itemsOf(c.items, 6);
    const n = Math.max(1, items.length);
    if (has('label')) add(label(t, str(c.label, 200), M, 104, 560, 'left'));
    if (has('title'))
      add(
        display(t, 'title', str(c.title, 400), M, 168, 600, 420, Hs, 'left', {
          lh: 1.06,
        }),
      ).build = build(t.fx);
    const x0 = 800,
      w = DECK_W - M - x0;
    const rowH = Math.min(150, Math.floor((DECK_H - 168 - 120) / n));
    const timed = items.some((it) => str(it.text, 80));
    items.forEach((it, i) => {
      const y = 168 + i * rowH;
      add(
        el('shape', 'rule', x0, y, w, 4, {
          shape: 'line',
          stroke: 'line',
          sw: 2,
        }),
      ).build = build('wipe', { start: 'after', dur: 0.4 });
      add(
        words('index', pad2(i + 1), x0, y + 40, 96, 44, 30, 'left', {
          font: 'mono',
          color: 'accent',
          weight: 500,
        }),
      ).build = build('fade', { start: 'with', delay: 0.1 });
      add(
        words(
          'heading',
          str(it.title, 160),
          x0 + 112,
          y + 30,
          w - 112 - (timed ? 240 : 0),
          70,
          50,
          'left',
          {
            color: 'ink',
            font: 'display',
            weight: Math.min(t.title.weight, 640),
            ls: -0.02,
            lh: 1.15,
          },
        ),
      ).build = build('fade', { start: 'with', delay: 0.15 });
      if (timed)
        add(
          words(
            'body',
            str(it.text, 80),
            x0 + w - 220,
            y + 42,
            220,
            44,
            30,
            'right',
            { color: 'muted' },
          ),
        ).build = build('fade', { start: 'with', delay: 0.2 });
    });
    add(
      el('shape', 'rule', x0, 168 + n * rowH, w, 4, {
        shape: 'line',
        stroke: 'line',
        sw: 2,
      }),
    );
    return out;
  }
  if (id === 'metrics') {
    head(168, 140);
    const items = itemsOf(c.items, 4);
    const n = Math.max(1, items.length),
      gap = 64,
      cw = (IN - gap * (n - 1)) / n;
    const size = n > 3 ? 120 : n > 2 ? 150 : 180;
    items.forEach((it, i) => {
      const x = M + i * (cw + gap);
      add(
        el('shape', 'rule', x, 460, cw, 4, {
          shape: 'line',
          stroke: i ? 'line' : 'accent',
          sw: 3,
        }),
      ).build = build('wipe', { start: 'after', dur: 0.5 });
      add(
        display(
          t,
          'value',
          str(it.value, 40),
          x,
          500,
          cw,
          size + 40,
          size,
          center ? 'center' : 'left',
          { color: i ? 'ink' : 'accent', ls: -0.045, lh: 1 },
        ),
      ).build = build(t.fx === 'mask' ? 'mask' : 'rise', {
        start: 'with',
        delay: 0.1,
      });
      add(
        words(
          'heading',
          str(it.title, 120),
          x,
          548 + size,
          cw,
          56,
          36,
          center ? 'center' : 'left',
          { color: 'ink', weight: 600 },
        ),
      ).build = build('fade', { start: 'with', delay: 0.2 });
      add(
        words(
          'body',
          str(it.text, 300),
          x,
          608 + size,
          cw,
          150,
          28,
          center ? 'center' : 'left',
          { lh: 1.4 },
        ),
      ).build = build('fade', { start: 'with', delay: 0.25 });
    });
    return out;
  }
  if (id === 'timeline') {
    head(168, 140);
    const items = itemsOf(c.items, 5);
    const n = Math.max(1, items.length),
      cw = IN / n;
    add(
      el('shape', 'rule', M, 556, IN, 8, {
        shape: 'line',
        stroke: 'line',
        sw: 3,
      }),
    ).build = build('wipe', { start: 'after', dur: 0.8 });
    items.forEach((it, i) => {
      const x = M + i * cw;
      add(
        el('shape', 'node', x, 540, 40, 40, {
          shape: 'ellipse',
          fill: i ? 'bg' : 'accent',
          stroke: 'accent',
          sw: 5,
        }),
      ).build = build('pop', { start: i ? 'after' : 'with', dur: 0.4 });
      add(
        words('date', str(it.label, 60), x, 466, cw - 40, 44, 28, 'left', {
          font: 'mono',
          color: 'accent',
          weight: 500,
          ls: 0.04,
        }),
      ).build = build('fade', { start: 'with' });
      add(
        words('heading', str(it.title, 120), x, 620, cw - 48, 64, 42, 'left', {
          color: 'ink',
          font: 'display',
          weight: Math.min(t.title.weight, 640),
          ls: -0.02,
          lh: 1.15,
        }),
      ).build = build('fade', { start: 'with', delay: 0.05 });
      add(
        words('body', str(it.text, 300), x, 694, cw - 56, 200, 28, 'left', {
          lh: 1.4,
        }),
      ).build = build('fade', { start: 'with', delay: 0.1 });
    });
    return out;
  }
  if (id === 'team') {
    head(168, 140);
    const items = itemsOf(c.items, 4);
    const n = Math.max(1, items.length),
      gap = 56,
      cw = (IN - gap * (n - 1)) / n;
    const ps = Math.min(300, cw);
    // Each person centred in their column: a row that fills the slide.
    items.forEach((it, i) => {
      const tx = M + i * (cw + gap);
      add(
        el('image', 'photo', tx + (cw - ps) / 2, 400, ps, ps, {
          src: str(it.image, 2100),
          fit: 'cover',
          radius: t.radius ? ps / 2 : 0,
        }),
      ).build = build(t.list === 'mask' ? 'rise' : t.list, { start: 'after' });
      add(
        words(
          'heading',
          str(it.title, 120),
          tx,
          432 + ps,
          cw,
          56,
          40,
          'center',
          { color: 'ink', weight: 600, font: 'display', ls: -0.015 },
        ),
      ).build = build('fade', { start: 'with', delay: 0.1 });
      add(
        words('body', str(it.text, 200), tx, 492 + ps, cw, 90, 28, 'center', {
          lh: 1.35,
        }),
      ).build = build('fade', { start: 'with', delay: 0.15 });
    });
    return out;
  }
  if (id === 'gallery') {
    head(168, 140);
    const items = itemsOf(c.items, 4);
    const n = Math.max(1, items.length),
      gap = 32,
      cw = (IN - gap * (n - 1)) / n;
    // Every caption has a line under it, or none does, so they pair up.
    const texted = items.some((it) => str(it.text, 10));
    items.forEach((it, i) => {
      const x = M + i * (cw + gap);
      add(
        el('image', 'photo', x, 400, cw, 470, {
          src: str(it.image, 2100),
          fit: 'cover',
          ...(t.radius ? { radius: Math.min(t.radius, 24) } : {}),
        }),
      ).build = build(t.list === 'mask' ? 'rise' : t.list, { start: 'after' });
      add(
        words('heading', str(it.title, 160), x, 900, cw, 50, 30, 'left', {
          color: 'ink',
          weight: 600,
        }),
      ).build = build('fade', { start: 'with', delay: 0.1 });
      if (texted)
        add(
          words('body', str(it.text, 300), x, 950, cw, 80, 26, 'left', {
            lh: 1.35,
          }),
        ).build = build('fade', { start: 'with', delay: 0.15 });
    });
    return out;
  }
  if (id === 'table') {
    head(168, 140);
    const cols = Math.min(
      MAX_COLS,
      Math.max(2, Array.isArray(c.columns) ? c.columns.length : 3),
    );
    const heads = Array.from({ length: cols }, (_, j) =>
      str(c.columns?.[j], 400),
    );
    const rows = rowsOf(c.rows, cols);
    const top = 400,
      rh = Math.min(96, Math.floor((DECK_H - 96 - top) / (rows.length + 1)));
    // One table, its header a row of its own, the last column (the one the
    // table argues for) on a card; a table laid out again keeps its own.
    const look = c.tableLook || { head: true, first: true, mark: cols - 1 };
    add(
      el('table', 'table', M, top, IN, rh * (rows.length + 1), {
        cells: [heads, ...rows],
        ...look,
        style: { size: Math.max(16, Math.min(32, Math.round(rh * 0.4))) },
      }),
    ).build = build('fade', { start: 'after', dur: 0.5 });
    return out;
  }
  if (id === 'chart') {
    head(168, 140);
    const ch = c.chart && typeof c.chart === 'object' ? c.chart : {};
    add(
      el('chart', 'chart', M, 380, IN, 600, {
        kind: ch.type ?? ch.kind,
        labels: ch.labels,
        series: ch.series,
        prefix: ch.prefix,
        suffix: ch.suffix,
        legend: ch.legend,
        values: ch.values,
        grid: ch.grid,
        style: { size: 28 },
      }),
    ).build = build('wipe', { start: 'after', dur: 0.8 });
    return out;
  }
  if (id === 'closing') {
    const top = 360;
    add(
      display(t, 'title', str(c.title, 400), M, top, IN, 260, T.size * 1.1, A),
    ).build = build(t.fx === 'pop' ? 'pop' : t.fx, { dur: 0.8 });
    if (has('subtitle'))
      add(
        words('subtitle', str(c.subtitle, 600), M, top + 260, IN, 80, 40, A),
      ).build = build('fade', { start: 'after' });
    if (has('label'))
      add(
        label(
          { ...t, label: { ...t.label } },
          str(c.label, 200),
          M,
          top + 360,
          IN,
          A,
        ),
      ).build = build('fade', { start: 'with', delay: 0.2 });
    if (has('caption'))
      add(
        words('caption', str(c.caption, 600), M, 970, IN, 44, 26, A, {
          font: 'mono',
          color: 'accent',
        }),
      ).build = build('fade', { start: 'with', delay: 0.3 });
    if (t.motif === 'sun')
      add(
        el('shape', 'motif', 760, 760, 400, 200, {
          shape: 'half',
          fill: 'accent',
        }),
      );
    return out;
  }
  return out;
}

/** A new slide in layout `layout` of deck `deck` (its theme), saying `c`
    (an outline; the layout's own words when left out). */
export function makeSlide(
  deck,
  layout = 'bullets',
  c = null,
  taken = new Set(),
) {
  const t = themeOf(deck);
  const L = LAYOUT_BY_ID[layout] || LAYOUT_BY_ID.bullets;
  const els = layoutEls(L.id, t, c || L.content).map((e) => {
    const out = readEl(e);
    out.id = newId('e', taken);
    taken.add(out.id);
    return out;
  });
  const id = newId('s', taken);
  taken.add(id);
  return {
    id,
    layout: L.id,
    transition: readTransition(t.tr, t.tr),
    notes: '',
    els,
  };
}

/* ---------- decks ---------- */

/* A deck to start from in each theme: one story told in seven slides, so
   the themes compare, each slide showing a layout, its builds and the
   theme's transition. */
const SAMPLE = [
  [
    'title',
    {
      label: 'Launch plan · 2026',
      title: 'One thread from idea to finished work.',
      subtitle: 'How a brief becomes a launch in a day, not a week.',
    },
  ],
  ['section', { number: '01', title: 'Where the time goes' }],
  [
    'bullets',
    {
      label: 'The problem',
      title: 'A launch is a week of hand-offs',
      body: 'A brief becomes a script, boards and a shot list\nEvery step waits on the one before it\nEach change starts the whole chain again',
    },
  ],
  [
    'stat',
    {
      label: 'With one canvas',
      stat: '20 min',
      caption:
        'from a written brief to a finished film, down from three days by hand.',
    },
  ],
  [
    'cards',
    {
      label: 'How it works',
      title: 'Three steps, one thread',
      items: [
        {
          title: 'Write',
          text: 'Start from a brief, a script or a few notes.',
        },
        {
          title: 'Make',
          text: 'Pictures, film and sound, made where they’re used.',
        },
        { title: 'Ship', text: 'Cut, export and publish the same afternoon.' },
      ],
    },
  ],
  [
    'quote',
    {
      quote: 'We shipped the launch film before lunch.',
      by: 'Ada Park, Head of Brand',
    },
  ],
  [
    'closing',
    {
      title: 'Thank you.',
      subtitle: 'Questions, ideas and next steps',
      label: 'orbit.design',
    },
  ],
];
/** Theme `id`'s look, mode and fonts, as a deck takes them. */
export const themeLook = (id) => {
  const t = THEME_BY_ID[id] || THEMES[0];
  return {
    theme: t.id,
    look: t.look,
    mode: t.mode,
    fonts: { ...PAIR_BY_ID[t.pair].fonts },
  };
};
/** A new deck in theme `theme`: the sample story (`sample`), else one
    title slide. */
export function newDeck(
  theme = 'thread',
  { sample = true, title = 'Slides' } = {},
) {
  const deck = { title, ...themeLook(theme), slides: [] };
  const taken = new Set();
  deck.slides = (sample ? SAMPLE : SAMPLE.slice(0, 1)).map(([l, c]) =>
    makeSlide(deck, l, c, taken),
  );
  if (sample) deck.title = 'Launch plan';
  return deck;
}
/** A new deck's text. */
export const emptyDeck = (theme, o) => writeDeck(newDeck(theme, o));
export const writeDeck = (deck) => JSON.stringify(deck, null, 2) + '\n';

function readTransition(v, d) {
  if (typeof v === 'string') v = { fx: v };
  if (!v || typeof v !== 'object') v = d;
  const fx = pick(v.fx ?? v.type, TRANSITION_IDS, d.fx);
  const def = TRANSITIONS.find((t) => t.id === fx);
  // Always in this order, so a deck read again reads the same.
  return {
    fx,
    ...(def?.dirs
      ? { dir: pick(v.dir ?? v.direction, DIRS, d.dir || 'left') }
      : {}),
    dur: round(num(v.dur ?? v.duration, 0.1, 10, d.dur ?? 0.8)),
  };
}
const OUTLINE_KEYS = [
  'title',
  'subtitle',
  'label',
  'body',
  'bullets',
  'points',
  'stat',
  'number',
  'caption',
  'quote',
  'by',
  'left',
  'right',
  'items',
  'image',
  'columns',
  'rows',
  'chart',
  'specs',
];
/** A slide as a deck keeps it; an outline laid out from its theme. */
function readSlide(s, deck, taken) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const t = themeOf(deck);
  let els;
  let layout = str(s.layout, 30);
  if (Array.isArray(s.els ?? s.elements))
    els = (s.els ?? s.elements).slice(0, MAX_ELS).map(readEl).filter(Boolean);
  else if (OUTLINE_KEYS.some((k) => s[k] != null) || layout) {
    if (!LAYOUT_BY_ID[layout])
      layout = s.quote
        ? 'quote'
        : s.stat
          ? 'stat'
          : s.chart
            ? 'chart'
            : s.rows
              ? 'table'
              : s.items
                ? 'cards'
                : s.image && s.body
                  ? 'split'
                  : s.image
                    ? 'image'
                    : s.body || s.bullets || s.points
                      ? 'bullets'
                      : s.number
                        ? 'section'
                        : 'title';
    const c = {
      ...s,
      body: lines(s.body ?? s.bullets ?? s.points ?? ''),
      image: str(s.image, 2100),
    };
    if (c.image && !SRC.test(c.image.trim())) c.image = '';
    els = layoutEls(layout, t, c).map(readEl).filter(Boolean);
  } else els = [];
  // An element's id is its own on its slide; the same id on another slide
  // is the same thing, which Magic Move carries from one to the next (a
  // duplicated slide keeps its things' ids).
  const own = new Set();
  for (const e of els) {
    if (!e.id || own.has(e.id)) e.id = newId('e', taken);
    own.add(e.id);
    taken.add(e.id);
  }
  let id = str(s.id, 60);
  if (!id || taken.has(id)) id = newId('s', taken);
  taken.add(id);
  const out = {
    id,
    layout: LAYOUT_BY_ID[layout] ? layout : 'blank',
    transition: readTransition(s.transition, t.tr),
    notes: str(s.notes, 8000),
    els,
  };
  const bg =
    s.bg && typeof s.bg === 'object'
      ? s.bg
      : typeof s.bg === 'string'
        ? { color: s.bg }
        : null;
  if (bg) {
    const b = {};
    if (bg.color) b.color = readColor(bg.color, null);
    const img = str(bg.image, 2100).trim();
    if (img && SRC.test(img)) b.image = img;
    if (bg.dim) b.dim = round(num(bg.dim, 0, 0.9, 0));
    if (b.color || b.image) out.bg = b;
  }
  if (s.deco === false) out.deco = false;
  if (s.skip) out.skip = true;
  return out;
}
/** Slide `s` as a deck keeps it, read in `deck`'s theme: an outline (a
    layout and its words) laid out, or its elements mended; ids in `taken`
    are given new ones (deckEdits.js, the agent's new and rewritten slides). */
export const outlineSlide = (deck, s, taken = idsOf(deck)) =>
  readSlide(s, deck, taken);
/** A deck from its file's text, whatever was slightly wrong mended: a
    theme, look and fonts it knows, every slide and element with an id of
    its own, outlines laid out. Throws an error marked `plain` when it
    isn't one. */
export function readDeck(text) {
  let v;
  try {
    v =
      typeof text === 'string' ? JSON.parse(text.replace(/^\uFEFF/, '')) : text;
  } catch {
    throw plain('These slides aren’t valid JSON.');
  }
  if (Array.isArray(v)) v = { slides: v };
  if (!v || typeof v !== 'object')
    throw plain('Slides are a JSON object with a list of slides.');
  const list = v.slides ?? v.pages;
  if (!Array.isArray(list)) throw plain('Slides need a list of slides.');
  const theme = THEME_BY_ID[v.theme] ? v.theme : THEMES[0].id;
  const base = themeLook(theme);
  const deck = {
    title: str(v.title ?? v.name, 120).trim() || 'Slides',
    theme,
    look: LOOK_BY_ID[v.look] ? v.look : base.look,
    mode: v.mode === 'light' || v.mode === 'dark' ? v.mode : base.mode,
    fonts: { ...base.fonts },
  };
  if (v.fonts && typeof v.fonts === 'object')
    for (const r of FONT_ROLES)
      if (sceneFont(v.fonts[r])) deck.fonts[r] = sceneFont(v.fonts[r]).name;
  if (v.numbers === true) deck.numbers = true;
  const taken = new Set();
  deck.slides = list
    .slice(0, MAX_SLIDES)
    .map((s) => readSlide(s, deck, taken))
    .filter(Boolean);
  return deck;
}
/** What a deck is called: its title. */
export const deckName = (text) => {
  try {
    return readDeck(text).title;
  } catch {
    return 'Slides';
  }
};
/** One line on a deck, such as "7 slides · Thread". */
export const deckSummary = (deck) => {
  const n = deck.slides?.length || 0;
  return `${n} ${n === 1 ? 'slide' : 'slides'} · ${themeOf(deck).name}`;
};
/** A deck's words as Markdown, a slide a section, for a model or a node it
    feeds to read. */
/** What a text box, table or chart says, as plain text: a table a row a
    line, its cells between bars; a chart its kind and its numbers. */
export function elWords(e) {
  if (e.type === 'table')
    return e.cells
      .map((r) => r.map((v) => plainText(v).trim()).join(' | '))
      .join('\n');
  if (e.type === 'chart')
    return (
      `${{ bar: 'Bar', line: 'Line', donut: 'Donut' }[e.kind]} chart: ` +
      e.series
        .map(
          (x) =>
            `${x.name ? x.name + ': ' : ''}${e.labels.map((l, j) => `${l} ${chartNum(e, x.values[j])}`).join(', ')}`,
        )
        .join('; ')
    );
  return e.type === 'text' ? plainText(e.text).trim() : '';
}
export function deckOutline(deck) {
  const out = [`# ${deck.title}`];
  deck.slides.forEach((s, i) => {
    const texts = s.els
      .filter(
        (e) =>
          (e.type === 'text' && e.text.trim()) ||
          e.type === 'table' ||
          e.type === 'chart',
      )
      .sort((a, b) => a.y - b.y || a.x - b.x);
    out.push('', `## Slide ${i + 1}${s.skip ? ' (skipped)' : ''}`);
    for (const e of texts) out.push(elWords(e));
    if (s.notes.trim()) out.push('', `Notes: ${s.notes.trim()}`);
  });
  return out.join('\n') + '\n';
}

/* ---------- changes ---------- */

/** The slide in `deck` with id `id`, and its place. */
export const slideAt = (deck, id) => {
  const i = deck.slides.findIndex((s) => s.id === id);
  return i < 0 ? [null, -1] : [deck.slides[i], i];
};
/** Every id in a deck, for new ones to be unlike. */
export const idsOf = (deck) =>
  new Set(deck.slides.flatMap((s) => [s.id, ...s.els.map((e) => e.id)]));
/** `fn` applied to slide `id`'s slide. */
export const editSlide = (deck, id, fn) => ({
  ...deck,
  slides: deck.slides.map((s) => (s.id === id ? fn(s) : s)),
});
/** Elements `ids` of slide `sid` changed by `fn` (each element → its new
    one, or null to remove it). */
export const editEls = (deck, sid, ids, fn) =>
  editSlide(deck, sid, (s) => ({
    ...s,
    els: s.els.map((e) => (ids.includes(e.id) ? fn(e) : e)).filter(Boolean),
  }));
/** Deck `deck` with the elements of slide `sid` that a drag left as
    `moved` (each as the drag drew it) given only what the drag changes:
    `keys` of x, y, w, h, rot, and size (a text's, scaled with its box).
    The rest of them and of the slide stay as they are now: text typed in
    as the drag began is saved first, after the drag took its copy. */
export const placeEls = (deck, sid, moved, keys) => {
  const by = new Map(moved.map((e) => [e.id, e]));
  return editEls(deck, sid, [...by.keys()], (e) => {
    const m = by.get(e.id);
    const out = { ...e };
    for (const k of keys)
      if (k === 'size')
        out.style = { ...e.style, size: m.style?.size ?? e.style?.size };
      else if (m[k] == null) delete out[k];
      else out[k] = m[k];
    return out;
  });
};
/** Deck `deck` with element `id` changed by `fn`, on whichever slide has
    it (one being typed in, saved as another slide is picked). */
export const editEl = (deck, id, fn) => {
  const s = deck.slides.find((x) => x.els.some((e) => e.id === id));
  return s ? editEls(deck, s.id, [id], fn) : deck;
};
/** A copy of slide `s` with new ids for itself and its elements, unless
    `keep` (a duplicate keeps its elements' ids, so Magic Move moves them
    from one to the other, as in Keynote). */
export function copySlide(s, taken, keep = false) {
  const id = newId('s', taken);
  taken.add(id);
  return {
    ...structuredClone(s),
    id,
    els: s.els.map((e) => {
      const nid = keep ? e.id : newId('e', taken);
      taken.add(nid);
      return { ...structuredClone(e), id: nid };
    }),
  };
}
/** The order things build in on slide `s`: groups, each started by a
    click (or the slide's arrival, for a first group that doesn't wait for
    one), as [{ click, items: [{ el, at }] }], `at` the seconds after the
    group starts. Elements with no build are there from the start.
    A video that doesn't play by itself (`autoplay` false) waits on its
    first frame: one with a build starts as it builds in (its item
    `plays`), one without on the slide's first click, a step of its own
    (`{ el, at: 0, plays: true, kind: 'play' }`, which builds nothing in)
    after the builds that come in as the slide arrives. */
export function buildSteps(s) {
  const groups = buildGroups(s);
  const waits = s.els.filter((e) => e.type === 'video' && e.autoplay === false);
  if (!waits.length) return groups;
  for (const g of groups)
    for (const it of g.items)
      if (waits.some((e) => e.id === it.el)) it.plays = true;
  const alone = waits
    .filter((e) => !e.build?.fx)
    .map((e) => ({ el: e.id, at: 0, plays: true, kind: 'play' }));
  if (alone.length)
    groups.splice(groups[0] && !groups[0].click ? 1 : 0, 0, {
      click: true,
      items: alone,
    });
  return groups;
}
/** The ids of slide `s`'s videos still waiting to be started (buildSteps),
    `shown` of its build groups in. */
export function heldVideos(s, shown) {
  const out = new Set();
  (s ? buildSteps(s) : []).forEach((g, i) => {
    if (i >= shown) for (const it of g.items) if (it.plays) out.add(it.el);
  });
  return out;
}
function buildGroups(s) {
  const list = s.els
    .map((e, i) => ({ e, i }))
    .filter((x) => x.e.build && x.e.build.fx)
    .sort(
      (a, b) =>
        (a.e.build.order ?? a.i) - (b.e.build.order ?? b.i) || a.i - b.i,
    );
  const groups = [];
  let end = 0,
    start = 0;
  list.forEach(({ e }, k) => {
    const b = e.build;
    const kind =
      k === 0
        ? b.start === 'click' || !b.start
          ? 'click'
          : 'auto'
        : b.start || 'click';
    if (kind === 'click' || kind === 'auto' || !groups.length) {
      groups.push({ click: kind !== 'auto', items: [] });
      start = 0;
      end = 0;
    } else if (kind === 'after') start = end;
    const at = start + (b.delay || 0);
    groups[groups.length - 1].items.push({ el: e.id, at });
    end = Math.max(end, at + buildLength(e));
  });
  return groups;
}
/** How long element `e`'s build takes, every line or word of it. */
export function buildLength(e) {
  const b = e.build;
  if (!b) return 0;
  const parts =
    b.by && b.by !== 'all' && e.type === 'text' ? partsOf(e, b.by).length : 1;
  return b.dur + Math.max(0, parts - 1) * stagger(b);
}
/** The gap between one line or word's build and the next's. */
export const stagger = (b) =>
  (b.by === 'word' ? 0.06 : 0.14) * Math.min(1, b.dur / 0.6);
/** The lines or words a text element builds by. */
export const partsOf = (e, by) => {
  const ls = String(e.text || '').split('\n');
  return by === 'word' ? ls.flatMap((l) => l.split(/\s+/).filter(Boolean)) : ls;
};
/** The slides shown when presenting: all but the skipped. */
export const shownSlides = (deck) => deck.slides.filter((s) => !s.skip);

/* Slide numbers, as Figma Slides and Keynote put them: in the corner of
   every slide shown (a skipped one has none, and the count runs on past
   it), but a title or cover slide, in the theme's label type. */
const UNNUMBERED = new Set(['title', 'cover']);
/** The number slide `s` shows in deck `deck`, or null. */
export function slideNumber(deck, s) {
  if (!deck?.numbers || !s || s.skip || UNNUMBERED.has(s.layout)) return null;
  const n = shownSlides(deck).indexOf(s);
  return n < 0 ? null : n + 1;
}
/** The text element a slide's number is drawn as. */
export const numberEl = (n) => ({
  id: 'num',
  type: 'text',
  role: 'number-tag',
  x: DECK_W - 128 - 240,
  y: DECK_H - 104,
  w: 240,
  h: 40,
  text: String(n),
  style: {
    font: 'mono',
    size: 24,
    weight: 500,
    color: 'muted',
    align: 'right',
    lh: 1.4,
    ls: 0.06,
  },
});
/** Deck `deck` with each slide's number as an element of its own, for
    exporting. */
export const withNumbers = (deck) =>
  deck.numbers
    ? {
        ...deck,
        slides: deck.slides.map((s) => {
          const n = slideNumber(deck, s);
          return n == null
            ? s
            : { ...s, els: [...s.els, { ...numberEl(n), id: 'num' + s.id }] };
        }),
      }
    : deck;

/** Deck `deck` in theme `id`: its look and fonts, and every element
    laid out in a layout taking its place in the new theme's layout of the
    same element (by role), so a deck can be restyled; what was added by
    hand stays as it is. */
export function applyTheme(deck, id) {
  const t = THEME_BY_ID[id];
  if (!t) return deck;
  const next = { ...deck, ...themeLook(id) };
  const taken = idsOf(deck);
  const slides = deck.slides.map((s) => ({
    ...relaySlide(next, s, s.layout, taken),
    transition: readTransition(t.tr, t.tr),
  }));
  return { ...next, slides };
}
/** What slide `s` says, read from its elements by role, as an outline its
    layout (or another) lays out again. */
export function slideContent(s) {
  const c = {};
  const byRole = (r) => s.els.filter((e) => e.role === r && e.type === 'text');
  const one = (r) => byRole(r)[0]?.text;
  for (const r of [
    'label',
    'title',
    'subtitle',
    'body',
    'number',
    'stat',
    'caption',
    'quote',
  ])
    if (one(r) != null) c[r] = one(r);
  // A staggered headline stays one headline when moved to another design.
  if (byRole('title').length > 1)
    c.title = byRole('title')
      .map((e) => e.text)
      .join('\n');
  if (c.quote != null) {
    c.quote = String(c.quote).replace(/^“|”$/g, '');
    if (s.layout === 'quote' && c.label != null) {
      c.by = String(c.label).replace(/^—\s*/, '');
      delete c.label;
    }
  }
  const hs = byRole('heading'),
    bs = byRole('body');
  if (s.layout === 'two') {
    Object.assign(c, {
      left: hs[0]?.text,
      right: hs[1]?.text,
      leftText: bs[0]?.text,
      rightText: bs[1]?.text,
    });
    delete c.body;
  }
  if (s.layout === 'cards') {
    // A card's picture (a Keycap tile's) is the one its heading sits in or under.
    const ps = s.els.filter((e) => e.role === 'photo');
    c.items = hs.map((h, i) => {
      const p = ps.find((q) => h.x >= q.x - 1 && h.x <= q.x + q.w);
      return {
        title: h.text,
        text: bs[i]?.text || '',
        ...(p ? { image: p.src } : {}),
      };
    });
    delete c.body;
  }
  // A cover's own items: Film's card over the picture, Keycap's tiles.
  if (s.layout === 'cover' && hs.length) {
    const ps = s.els.filter((e) => e.role === 'photo');
    c.items = hs.map((h, i) => ({
      title: h.text,
      ...(bs[i] ? { text: bs[i].text } : {}),
      ...(ps[i] ? { image: ps[i].src } : {}),
    }));
    delete c.body;
  }
  // Keycap's spec strip.
  const specs = byRole('spec');
  if (specs.length)
    c.specs = specs.map((e) => e.text.replace(/^==\d+==\s*/, ''));
  if (ITEM_LAYOUTS.has(s.layout)) {
    const vs = byRole('value'),
      ds = byRole('date'),
      ps = s.els.filter((e) => e.role === 'photo');
    const n = Math.max(hs.length, vs.length, ds.length, ps.length);
    c.items = Array.from({ length: n }, (_, i) => {
      const it = { title: hs[i]?.text ?? '' };
      if (bs[i]) it.text = bs[i].text;
      if (vs[i]) it.value = vs[i].text;
      if (ds[i]) it.label = ds[i].text;
      if (ps[i]) it.image = ps[i].src;
      return it;
    });
    delete c.body;
  }
  const table = s.els.find((e) => e.type === 'table' && e.role === 'table');
  if (table) {
    c.columns = [...table.cells[0]];
    c.rows = table.cells.slice(1).map((r) => [...r]);
    c.tableLook = {
      head: table.head,
      first: table.first,
      stripe: table.stripe,
      mark: table.mark,
      lines: table.lines,
    };
  } else if (s.layout === 'table') {
    // Before tables were things of their own: a text box a cell.
    c.columns = byRole('colhead').map((e) => e.text);
    const cells = byRole('cell').map((e) => e.text);
    const n = Math.max(1, c.columns.length);
    c.rows = Array.from({ length: Math.ceil(cells.length / n) }, (_, i) =>
      cells.slice(i * n, i * n + n),
    );
  }
  const chart = s.els.find((e) => e.type === 'chart' && e.role === 'chart');
  if (chart) {
    c.chart = {
      type: chart.kind,
      labels: [...chart.labels],
      series: chart.series.map((x) => ({
        name: x.name,
        values: [...x.values],
      })),
      prefix: chart.prefix,
      suffix: chart.suffix,
      legend: chart.legend,
      values: chart.values,
      grid: chart.grid,
    };
    // As numbers, for a layout of numbers or a table.
    if (!c.rows) {
      c.columns = ['', ...chart.series.map((x) => x.name)];
      c.rows = chart.labels.map((l, i) => [
        l,
        ...chart.series.map((x) => chartNum(chart, x.values[i])),
      ]);
    }
    if (!c.items)
      c.items = chart.labels.slice(0, 4).map((l, i) => ({
        title: l,
        value: chartNum(chart, chart.series[0]?.values[i] ?? 0),
      }));
  }
  // Words moving between layouts land where they fit best.
  if (c.rows && !c.items)
    c.items = c.rows.map((r) => ({
      title: r[0] || '',
      text: r.slice(1).filter(Boolean).join(' · '),
    }));
  if (c.items && !c.body) c.body = c.items.map((x) => x.title).join('\n');
  if (c.left != null && c.body == null)
    c.body = [c.left, c.right].filter(Boolean).join('\n');
  if (c.title == null) c.title = c.quote ?? c.stat ?? c.number;
  const pic = s.els.find((e) => e.role === 'picture');
  if (pic) c.image = pic.src;
  else if (c.items?.[0]?.image) c.image = c.items[0].image;
  return c;
}
// Layouts whose words are a list of items, read back by role in order.
const ITEM_LAYOUTS = new Set([
  'agenda',
  'metrics',
  'timeline',
  'team',
  'gallery',
]);
/** Slide `s` laid out in layout `layout` of deck `deck`'s theme, saying
    what it says now; elements keep their ids where the new layout has one
    of the same role (so Magic Move and builds keep following them), and
    what was added by hand stays as it is. */
export function relaySlide(deck, s, layout = s.layout, taken = idsOf(deck)) {
  if (!LAYOUT_BY_ID[layout] || layout === 'blank')
    return { ...s, layout: LAYOUT_BY_ID[layout] ? layout : s.layout };
  const t = themeOf(deck);
  const c = slideContent(s);
  const L = LAYOUT_BY_ID[layout].content;
  if (L.items && !c.items && c.body)
    c.items = String(c.body)
      .split('\n')
      .filter(Boolean)
      .slice(0, 4)
      .map((l) => ({ title: l, text: '' }));
  if (layout === 'table' && !c.rows && c.items)
    c.rows = c.items.map((it) => [
      it.title || '',
      it.value || it.label || '',
      it.text || '',
    ]);
  // A table's numbers, or a list of numbers, as a chart.
  if (layout === 'chart' && !c.chart && (c.rows || c.items)) {
    const rows =
      c.rows ||
      c.items.map((it) => [it.title || '', it.value ?? it.text ?? '']);
    const names = c.rows ? (c.columns || []).slice(1) : [''];
    const n = Math.max(
      1,
      Math.min(MAX_SERIES, names.length, ...rows.map((r) => r.length - 1)),
    );
    c.chart = {
      type: 'bar',
      labels: rows.map((r) => r[0]),
      series: Array.from({ length: n }, (_, j) => ({
        name: names[j] || '',
        values: rows.map((r) => chartValue(r[j + 1])),
      })),
    };
  }
  // What the new layout needs and the slide hasn't got: the layout's own.
  for (const k of Object.keys(L))
    if (c[k] == null || c[k] === '') c[k] = k === 'image' ? '' : L[k];
  // Each item's missing parts too (a number for a card moving to Numbers),
  // but never another item's picture.
  if (L.items && Array.isArray(c.items))
    c.items = c.items.map((it, i) => {
      const d = L.items[i % L.items.length];
      const out = { ...it };
      for (const k of Object.keys(d))
        if (out[k] == null) out[k] = k === 'image' ? '' : d[k];
      return out;
    });
  const made = layoutEls(layout, t, c);
  const pool = new Map();
  for (const e of s.els)
    if (e.role) pool.set(e.role, [...(pool.get(e.role) || []), e]);
  const laid = made.map((m) => {
    const e = readEl(m);
    const old = pool.get(m.role)?.shift();
    e.id = old?.id || newId('e', taken);
    taken.add(e.id);
    return e;
  });
  const own = s.els.filter((e) => !e.role || !LAYOUT_ROLES.has(e.role));
  return { ...s, layout, els: [...laid, ...own] };
}
const LAYOUT_ROLES = new Set([
  'label',
  'title',
  'subtitle',
  'body',
  'number',
  'stat',
  'caption',
  'quote',
  'heading',
  'index',
  'card',
  'motif',
  'picture',
  'rule',
  'node',
  'value',
  'date',
  'photo',
  'colhead',
  'cell',
  'table',
  'chart',
  'mark',
  'spec',
]);

/* Text styles, as Keynote's paragraph styles: what each kind of words on
   a slide looks like in theme `t`, set on a text box at once. */
export const TEXT_STYLES = [
  { id: 'title', name: 'Title', about: 'A title slide’s big words' },
  { id: 'heading', name: 'Heading', about: 'A slide’s heading' },
  { id: 'subtitle', name: 'Subtitle', about: 'A line under a title' },
  { id: 'body', name: 'Body', about: 'Sentences and points' },
  { id: 'label', name: 'Label', about: 'A small line in capitals' },
  { id: 'caption', name: 'Caption', about: 'Small words under something' },
  { id: 'stat', name: 'Big number', about: 'One number, as big as it gets' },
  { id: 'quote', name: 'Quote', about: 'Someone’s words, set large' },
];
/** Text style `id`'s settings in theme `t`. */
export function textStyleFor(t, id) {
  const T = t.title;
  switch (id) {
    case 'title':
      return {
        font: 'display',
        size: T.size,
        weight: T.weight,
        ls: T.ls,
        lh: T.lh,
        color: 'ink',
        upper: false,
        italic: false,
        list: null,
      };
    case 'heading':
      return {
        font: 'display',
        size: t.heading.size,
        weight: T.weight,
        ls: T.ls,
        lh: 1.06,
        color: 'ink',
        upper: false,
        italic: false,
        list: null,
      };
    case 'subtitle':
      return {
        font: 'text',
        size: 38,
        weight: 400,
        ls: 0,
        lh: 1.35,
        color: 'muted',
        upper: false,
        italic: false,
        list: null,
      };
    case 'body':
      return {
        font: 'text',
        size: 40,
        weight: 400,
        ls: 0,
        lh: 1.45,
        color: 'ink',
        upper: false,
        italic: false,
      };
    case 'label':
      return {
        font: 'mono',
        size: 28,
        weight: 500,
        ls: 0.1,
        lh: 1.4,
        color: 'muted',
        upper: true,
        italic: false,
        list: null,
      };
    case 'caption':
      return {
        font: 'text',
        size: 26,
        weight: 400,
        ls: 0,
        lh: 1.4,
        color: 'muted',
        upper: false,
        italic: false,
        list: null,
      };
    case 'stat':
      return {
        font: 'display',
        size: 300,
        weight: T.weight,
        ls: -0.05,
        lh: 1,
        color: 'accent',
        upper: false,
        italic: false,
        list: null,
      };
    case 'quote':
      return {
        font: 'display',
        size: 76,
        weight: Math.min(T.weight, 600),
        ls: T.ls,
        lh: 1.12,
        color: 'ink',
        upper: false,
        list: null,
      };
    default:
      return {};
  }
}
