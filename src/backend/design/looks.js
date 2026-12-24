/* Try a look in the Design tab: a whole site in other colours and type, at
   once, through its variables. A look says what each role is; a site's
   variables are matched to roles by their names, and only those change. Pure:
   nothing here touches a page. */

const L = (id, name, head, headKind, body, palette) => ({
  id,
  name,
  head,
  headKind,
  body,
  palette,
});
// bg, surface, text, muted, accent, on the accent, border.
const P = (bg, surface, text, muted, accent, onAccent, border) => ({
  bg,
  surface,
  text,
  muted,
  accent,
  onAccent,
  border,
});

export const LOOKS = [
  L(
    'paper',
    'Paper and ink',
    'Fraunces',
    'serif',
    'Inter',
    P(
      '#faf7f2',
      '#ffffff',
      '#1c1b19',
      '#6b665e',
      '#1c1b19',
      '#faf7f2',
      '#e6e0d6',
    ),
  ),
  L(
    'forest',
    'Forest',
    'DM Serif Display',
    'serif',
    'DM Sans',
    P(
      '#f2f4ec',
      '#fbfcf7',
      '#1e2a20',
      '#5d6b5f',
      '#2f5d3a',
      '#ffffff',
      '#d9dfcf',
    ),
  ),
  L(
    'clay',
    'Clay',
    'Playfair Display',
    'serif',
    'Source Sans 3',
    P(
      '#f6ece2',
      '#fdf7f1',
      '#33211a',
      '#75594c',
      '#a94a23',
      '#ffffff',
      '#e8d6c6',
    ),
  ),
  L(
    'swiss',
    'Swiss',
    'Archivo',
    'sans-serif',
    'Archivo',
    P(
      '#ffffff',
      '#f4f4f4',
      '#111111',
      '#5c5c5c',
      '#d10512',
      '#ffffff',
      '#e2e2e2',
    ),
  ),
  L(
    'ocean',
    'Ocean',
    'Sora',
    'sans-serif',
    'Inter',
    P(
      '#f1f7fa',
      '#ffffff',
      '#0e2a3a',
      '#4e6a7a',
      '#0b6e99',
      '#ffffff',
      '#d5e4ec',
    ),
  ),
  L(
    'butter',
    'Butter',
    'Bricolage Grotesque',
    'sans-serif',
    'Inter',
    P(
      '#fff8e1',
      '#fffdf3',
      '#2d2610',
      '#6f6538',
      '#7a5f00',
      '#ffffff',
      '#f0e4b8',
    ),
  ),
  L(
    'rose',
    'Rose',
    'Libre Caslon Display',
    'serif',
    'Karla',
    P(
      '#fdf3f4',
      '#ffffff',
      '#33171c',
      '#7d5a61',
      '#b3264a',
      '#ffffff',
      '#f1d9dd',
    ),
  ),
  L(
    'mono',
    'Lab notes',
    'JetBrains Mono',
    'monospace',
    'IBM Plex Sans',
    P(
      '#f5f5f0',
      '#ffffff',
      '#141414',
      '#5f5f58',
      '#2442d6',
      '#ffffff',
      '#dcdcd2',
    ),
  ),
  L(
    'mint',
    'Mint',
    'Outfit',
    'sans-serif',
    'Outfit',
    P(
      '#eefaf5',
      '#ffffff',
      '#0f2a22',
      '#4f6e63',
      '#0a7a5a',
      '#ffffff',
      '#cfeade',
    ),
  ),
  L(
    'editorial',
    'Editorial',
    'Newsreader',
    'serif',
    'Inter',
    P(
      '#f7f5f0',
      '#ffffff',
      '#15120e',
      '#66615a',
      '#9b2c1f',
      '#ffffff',
      '#e4dfd5',
    ),
  ),
  L(
    'midnight',
    'Midnight',
    'Space Grotesk',
    'sans-serif',
    'Inter',
    P(
      '#0f1218',
      '#171c25',
      '#eef1f6',
      '#9aa4b2',
      '#7aa7ff',
      '#0b1020',
      '#2a3240',
    ),
  ),
  L(
    'plum',
    'Plum',
    'Cormorant Garamond',
    'serif',
    'Manrope',
    P(
      '#1c1421',
      '#271c2e',
      '#f4edf6',
      '#b3a3bb',
      '#d9a6f2',
      '#1c1421',
      '#3b2c45',
    ),
  ),
  L(
    'graphite',
    'Graphite',
    'Inter Tight',
    'sans-serif',
    'Inter',
    P(
      '#16171a',
      '#202226',
      '#f2f2f3',
      '#a0a3a9',
      '#f5f5f5',
      '#16171a',
      '#33363c',
    ),
  ),
  L(
    'ember',
    'Ember',
    'Instrument Serif',
    'serif',
    'Inter',
    P(
      '#1f1512',
      '#2b1e19',
      '#f6ebe3',
      '#bda99b',
      '#ee8a5a',
      '#1f1512',
      '#44322a',
    ),
  ),
];

const ROLE = [
  ['bg', /^--(?:color-)?(?:bg|background|page|canvas|base)$/],
  ['surface', /^--(?:color-)?(?:surface|card|panel|raised)(?:-\d+)?$/],
  ['onAccent', /^--(?:color-)?on-(?:accent|brand|primary)$/],
  [
    'muted',
    /^--(?:color-)?(?:muted|subtle|secondary-text|text-muted|text-2|fg-2|text-secondary)$/,
  ],
  ['text', /^--(?:color-)?(?:text|fg|foreground|ink|body|heading|title)$/],
  ['accent', /^--(?:color-)?(?:accent|brand|primary)$/],
  ['border', /^--(?:color-)?(?:border|line|divider|outline|rule)$/],
];
const HEAD_FONT = /^--font-(?:heading|display|serif|title)$/;
const BODY_FONT = /^--font-(?:body|sans|text|base)$/;

const isColour = (t) =>
  t.type === 'color' || (!t.type && /^--color-/.test(t.name));

const hex = (c) => parseInt(c, 16);
/** Colour `a` with `k` of colour `b` in it, both #rrggbb. */
export function mixHex(a, b, k) {
  const at = (s, i) => hex(s.slice(1 + i * 2, 3 + i * 2));
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(at(a, i) * (1 - k) + at(b, i) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

const fallback = (kind) =>
  kind === 'serif'
    ? 'Georgia, serif'
    : kind === 'monospace'
      ? 'ui-monospace, monospace'
      : 'system-ui, sans-serif';
const stack = (name, kind) => `'${name}', ${fallback(kind)}`;

/** What look `look` changes of `tokens`, as tokens to merge in: each colour
    by its role, a colour with no role a soft tint of the accent, the heading
    and body fonts. Their dark values go: a look is one set of colours. */
export function lookTokens(tokens, look) {
  const out = [];
  for (const t of tokens || []) {
    let value = null;
    if (isColour(t)) {
      const role = ROLE.find(([, re]) => re.test(t.name))?.[0];
      if (role) value = look.palette[role];
      else if (/^#|^rgb|^hsl|^oklch/i.test(String(t.value || '')))
        value = mixHex(look.palette.bg, look.palette.accent, 0.14);
    } else if (HEAD_FONT.test(t.name)) value = stack(look.head, look.headKind);
    else if (BODY_FONT.test(t.name)) value = stack(look.body, 'sans-serif');
    if (!value) continue;
    const { dark, ...rest } = t;
    if (value !== t.value || dark) out.push({ ...rest, value });
  }
  return out;
}

/** Whether `tokens` hold anything a look can change. */
export const canTakeLook = (tokens) =>
  (tokens || []).some(
    (t) => isColour(t) && ROLE.some(([, re]) => re.test(t.name)),
  );

/** The look after `id` (`by` 1) or before it (-1). */
export function lookBeside(id, by) {
  const i = LOOKS.findIndex((l) => l.id === id);
  return LOOKS[(i + by + LOOKS.length) % LOOKS.length];
}
