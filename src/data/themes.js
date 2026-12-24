// The app's light, dark and system modes, and its colour themes. A colour
// theme tints Fil's neutral ground (the --bg, --surface and --fg ladders in
// src/styles/studio.css) towards one hue and gives it its own accent, in
// both modes; Fil's own leaves the stylesheet as it is. The medium colours
// (--c1 to --c3, the brand palette) never change with it.

export const MODES = [
  { id: 'system', name: 'System', icon: 'sun-moon' },
  { id: 'light', name: 'Light', icon: 'sun' },
  { id: 'dark', name: 'Dark', icon: 'moon' },
];

// `hue` in OKLCH degrees; `tint` the chroma of the grounds in each mode
// (text takes a third of it); `accent` per mode.
export const THEMES = [
  {
    id: 'fil',
    name: 'Fil',
    accent: { dark: '#a3abff', light: '#5560e0' },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    hue: 262,
    tint: { dark: 0.026, light: 0.014 },
    accent: { dark: '#7fa8ff', light: '#2f6ad8' },
  },
  {
    id: 'lagoon',
    name: 'Lagoon',
    hue: 205,
    tint: { dark: 0.022, light: 0.013 },
    accent: { dark: '#5fd2cc', light: '#0e8a86' },
  },
  {
    id: 'moss',
    name: 'Moss',
    hue: 148,
    tint: { dark: 0.02, light: 0.013 },
    accent: { dark: '#94d18e', light: '#2f8547' },
  },
  {
    id: 'sand',
    name: 'Sand',
    hue: 80,
    tint: { dark: 0.018, light: 0.016 },
    accent: { dark: '#e3b766', light: '#a06c17' },
  },
  {
    id: 'ember',
    name: 'Ember',
    hue: 58,
    tint: { dark: 0.022, light: 0.014 },
    accent: { dark: '#ff9b66', light: '#cc5520' },
  },
  {
    id: 'rose',
    name: 'Rose',
    hue: 2,
    tint: { dark: 0.022, light: 0.013 },
    accent: { dark: '#f495b6', light: '#c73f73' },
  },
  {
    id: 'iris',
    name: 'Iris',
    hue: 300,
    tint: { dark: 0.026, light: 0.014 },
    accent: { dark: '#bba3ff', light: '#7350de' },
  },
  {
    id: 'ink',
    name: 'Ink',
    hue: 0,
    tint: { dark: 0, light: 0 },
    // Black and white: pure greys, on black in the dark.
    deeper: true,
    accent: { dark: '#ffffff', light: '#111111' },
  },
  // Two themes with grounds of their own rather than Fil's near-black
  // ladder: lighter dark greys and darker secondary text, for more contrast
  // at half brightness, as coding agents' desktop apps have them. Clay is
  // warm paper and charcoal with a terracotta accent; Graphite is neutral
  // grey with a blue one.
  {
    id: 'clay',
    name: 'Clay',
    accent: { dark: '#d97757', light: '#c15f3c' },
    lines: { dark: [0.09, 0.13, 0.2], light: [0.1, 0.15, 0.22] },
    ground: {
      dark: {
        bg: '#262624',
        surface: '#2c2c2a',
        'surface-2': '#333331',
        'surface-3': '#3c3c39',
        raise: '#30302e',
        tile: '#31312f',
        code: '#1f1e1d',
        fg: '#faf9f5',
        'fg-2': '#d6d4cb',
        'fg-3': '#a6a49b',
        'fg-4': '#7c7a73',
      },
      light: {
        bg: '#f5f4ed',
        surface: '#ffffff',
        'surface-2': '#f0eee6',
        'surface-3': '#e8e6dc',
        raise: '#faf9f5',
        tile: '#ebe9e0',
        code: '#faf9f5',
        fg: '#141413',
        'fg-2': '#3d3d3a',
        'fg-3': '#64625b',
        'fg-4': '#96948c',
      },
    },
  },
  {
    id: 'graphite',
    name: 'Graphite',
    accent: { dark: '#4da3ff', light: '#0a6cde' },
    lines: { dark: [0.09, 0.13, 0.2], light: [0.1, 0.15, 0.22] },
    ground: {
      dark: {
        bg: '#1e1e1e',
        surface: '#252525',
        'surface-2': '#2c2c2c',
        'surface-3': '#353535',
        raise: '#282828',
        tile: '#2a2a2a',
        code: '#191919',
        fg: '#f5f5f5',
        'fg-2': '#d4d4d4',
        'fg-3': '#a3a3a3',
        'fg-4': '#787878',
      },
      light: {
        bg: '#f7f7f7',
        surface: '#ffffff',
        'surface-2': '#f2f2f2',
        'surface-3': '#e8e8e8',
        raise: '#fbfbfb',
        tile: '#ededed',
        code: '#fafafa',
        fg: '#0d0d0d',
        'fg-2': '#333333',
        'fg-3': '#5d5d5d',
        'fg-4': '#8f8f8f',
      },
    },
  },
  // Graphite the other way round: the menu is the lighter ground and the
  // content sits darker inside it, in both modes.
  {
    id: 'carbon',
    name: 'Carbon',
    inset: true,
    accent: { dark: '#4da3ff', light: '#0a6cde' },
    lines: { dark: [0.09, 0.13, 0.2], light: [0.1, 0.15, 0.22] },
    ground: {
      dark: {
        bg: '#292929',
        surface: '#1b1b1b',
        'surface-2': '#232323',
        'surface-3': '#303030',
        raise: '#202020',
        tile: '#222222',
        code: '#151515',
        fg: '#f5f5f5',
        'fg-2': '#d4d4d4',
        'fg-3': '#a3a3a3',
        'fg-4': '#787878',
      },
      light: {
        bg: '#ffffff',
        surface: '#f5f5f5',
        'surface-2': '#ededed',
        'surface-3': '#e4e4e4',
        raise: '#fafafa',
        tile: '#e9e9e9',
        code: '#fbfbfb',
        fg: '#0d0d0d',
        'fg-2': '#333333',
        'fg-3': '#5d5d5d',
        'fg-4': '#8f8f8f',
      },
    },
  },
];

export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

// Fil's own ground in each mode, as studio.css has it: the lightness ladder
// every colour theme keeps.
const BASE = {
  dark: {
    bg: '#08090a',
    surface: '#0e0f11',
    'surface-2': '#151619',
    'surface-3': '#1c1d21',
    raise: '#111215',
    tile: '#141518',
    code: '#0b0c0e',
    fg: '#f3f4f5',
    'fg-2': '#c3c6cc',
    'fg-3': '#8a8e96',
    'fg-4': '#5c6067',
  },
  light: {
    bg: '#f5f5f3',
    surface: '#ffffff',
    'surface-2': '#f1f1ef',
    'surface-3': '#e7e7e4',
    raise: '#fbfbfa',
    tile: '#ececea',
    code: '#fbfbfa',
    fg: '#111215',
    'fg-2': '#3b3e44',
    'fg-3': '#6a6e75',
    'fg-4': '#9a9ea5',
  },
};
const TEXT = new Set(['fg', 'fg-2', 'fg-3', 'fg-4']);

/* ---------- OKLCH ⇄ sRGB ---------- */
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055;
function hexToOklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) =>
    lin(parseInt(hex.slice(i, i + 2), 16) / 255),
  );
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
}
function oklchToRgb(L, C, H) {
  const h = (H * Math.PI) / 180,
    A = C * Math.cos(h),
    B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3,
    m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3,
    s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => Math.round(Math.min(1, Math.max(0, gam(c))) * 255));
}
const hex = (rgb) =>
  '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');
const rgba = (h, a) =>
  `rgba(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')}, ${a})`;

/** The ground and text of a theme in a mode, as {token: colour}. */
function ground(theme, mode) {
  if (theme.ground) return { ...theme.ground[mode] };
  const c = theme.tint?.[mode] ?? 0;
  const out = {};
  for (const [k, v] of Object.entries(BASE[mode])) {
    let [L] = hexToOklch(v);
    // Ink: a black ground in the dark.
    if (theme.deeper && mode === 'dark' && k === 'bg') L = 0;
    // Text takes a third of the tint, pure white a quarter, and the darkest
    // grounds less, where the same chroma reads stronger.
    const chroma = TEXT.has(k)
      ? c / 3
      : L > 0.995
        ? c / 4
        : c * Math.min(1, Math.max(0.55, L / 0.24));
    out[k] = hex(oklchToRgb(L, chroma, theme.hue || 0));
  }
  return out;
}

/** The custom properties a colour theme sets on the root in a mode, or null
    for Fil's own (the stylesheet's). */
export function themeTokens(id, mode) {
  const theme = themeById(id);
  if (theme.id === 'fil') return null;
  const g = ground(theme, mode);
  const accent = theme.accent[mode];
  const dark = mode === 'dark';
  const [aL] = hexToOklch(accent);
  const t = {
    ...Object.fromEntries(Object.entries(g).map(([k, v]) => ['--' + k, v])),
    '--accent': accent,
    '--focus': rgba(accent, dark ? 0.55 : 0.45),
    '--accent-ink': aL > 0.62 ? g.bg : '#ffffff',
    '--btn': g.fg,
    '--btn-ink': dark ? g.bg : '#ffffff',
    '--btn-hover': dark ? '#ffffff' : '#000000',
    '--scrim': rgba(dark ? g.bg : g['surface-2'], dark ? 0.66 : 0.7),
    '--glass': rgba(dark ? g.bg : g.raise, dark ? 0.74 : 0.8),
    '--panel': rgba(dark ? g['surface-2'] : g.surface, dark ? 0.9 : 0.93),
  };
  // Hairlines in the theme's own ink rather than neutral grey.
  const ink = theme.ground
    ? g.fg
    : dark
      ? hex(oklchToRgb(0.98, (theme.tint?.dark ?? 0) / 2, theme.hue || 0))
      : g.fg;
  const lines =
    theme.lines?.[mode] || (dark ? [0.06, 0.095, 0.15] : [0.07, 0.11, 0.18]);
  lines.forEach(
    (a, i) => (t[`--line${i ? '-' + (i + 1) : ''}`] = rgba(ink, a)),
  );
  return t;
}

// Every property a colour theme may set, so a change of theme can clear the
// last one's first.
export const THEME_PROPS = Object.keys(themeTokens('midnight', 'dark'));

/** A theme's swatch in a mode: its ground, a surface, its text and accent. */
export function themeSwatch(id, mode) {
  const theme = themeById(id);
  const g = ground(
    { ...theme, tint: theme.tint || { dark: 0, light: 0 } },
    mode,
  );
  return {
    bg: g.bg,
    surface: g['surface-3'],
    fg: g['fg-3'],
    accent: theme.accent[mode],
  };
}
