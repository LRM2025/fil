/* The fonts Fil offers, one list for everything that sets words in a font:
   Design (pages, sites and design systems), Slides, the video editor's
   words, captions and HTML scenes, and pictures' text layers. Each picks
   from it with the same picker (src/backend/design/FontPicker.jsx) and
   loads what it uses the same way (src/backend/fontLoader.js).

   Google Fonts, each with every weight and italic it has (Google Fonts
   refuses a request for one a family lacks, and the page then falls back to
   its next font), its kind (for its fallbacks) and, for headlines, the
   weight and tracking it looks right at; then the system's own. */

const F = (name, kind, axes, weight, track) => ({
  name,
  kind,
  axes,
  // The family's part of a Google Fonts css2 address.
  css: name.replace(/ /g, '+') + (axes ? ':' + axes : ''),
  weight: weight ?? HEADLINE[kind].weight,
  track: track ?? HEADLINE[kind].track,
});
// Headlines in a kind of font, unless it says.
const HEADLINE = {
  sans: { weight: 600, track: '-0.04em' },
  serif: { weight: 500, track: '-0.03em' },
  display: { weight: 400, track: '0em' },
  mono: { weight: 500, track: '-0.02em' },
  hand: { weight: 600, track: '-0.01em' },
};
const ITAL = (lo, hi) => `ital,wght@0,${lo}..${hi};1,${lo}..${hi}`;
const STATIC = (weights, italics = weights) =>
  'ital,wght@' +
  [...weights.map((w) => '0,' + w), ...italics.map((w) => '1,' + w)].join(';');

export const FONTS = [
  F('Geist', 'sans', 'wght@100..900', 560, '-0.045em'),
  F('Inter', 'sans', ITAL(100, 900)),
  F('Inter Tight', 'sans', ITAL(100, 900)),
  F('Instrument Sans', 'sans', ITAL(400, 700), 560, '-0.035em'),
  F(
    'DM Sans',
    'sans',
    'ital,opsz,wght@0,9..40,100..1000;1,9..40,100..1000',
    600,
    '-0.045em',
  ),
  F('Manrope', 'sans', 'wght@200..800', 640, '-0.045em'),
  F('Space Grotesk', 'sans', 'wght@300..700', 560),
  F('Sora', 'sans', 'wght@100..800', 560, '-0.045em'),
  F('Outfit', 'sans', 'wght@100..900'),
  F('Plus Jakarta Sans', 'sans', ITAL(200, 800), 640, '-0.045em'),
  F('Figtree', 'sans', ITAL(300, 900)),
  F('Poppins', 'sans', STATIC([300, 400, 500, 600, 700, 800])),
  F('Montserrat', 'sans', ITAL(100, 900)),
  F('Work Sans', 'sans', ITAL(100, 900)),
  F('IBM Plex Sans', 'sans', ITAL(100, 700)),
  F('Roboto', 'sans', 'ital,wdth,wght@0,75..100,100..900;1,75..100,100..900'),
  F(
    'Open Sans',
    'sans',
    'ital,wdth,wght@0,75..100,300..800;1,75..100,300..800',
  ),
  F('Archivo', 'sans', 'ital,wdth,wght@0,62..125,100..900;1,62..125,100..900'),
  F('Bricolage Grotesque', 'sans', 'opsz,wght@12..96,200..800', 640, '-0.05em'),
  F('Funnel Display', 'sans', 'wght@300..800', 600, '-0.045em'),
  F('Funnel Sans', 'sans', ITAL(300, 800), 560, '-0.035em'),
  F('Syne', 'sans', 'wght@400..800', 640),
  F('Unbounded', 'display', 'wght@200..900', 600, '-0.03em'),
  F('Anton', 'display', 'wght@400'),
  F('Bebas Neue', 'display', 'wght@400'),
  F('Instrument Serif', 'serif', 'ital@0;1', 400, '-0.02em'),
  F('Fraunces', 'serif', 'ital,opsz,wght@0,9..144,100..900;1,9..144,100..900'),
  F('Newsreader', 'serif', 'ital,opsz,wght@0,6..72,200..800;1,6..72,200..800'),
  F('Playfair Display', 'serif', ITAL(400, 900), 600),
  F('Cormorant Garamond', 'serif', ITAL(300, 700)),
  F('EB Garamond', 'serif', ITAL(400, 800)),
  F('Lora', 'serif', ITAL(400, 700)),
  F(
    'Source Serif 4',
    'serif',
    'ital,opsz,wght@0,8..60,200..900;1,8..60,200..900',
  ),
  F('Libre Baskerville', 'serif', STATIC([400, 700], [400]), 400),
  F('STIX Two Text', 'serif', ITAL(400, 700)),
  F('Geist Mono', 'mono', 'wght@100..900'),
  F('JetBrains Mono', 'mono', ITAL(100, 800)),
  F('DM Mono', 'mono', STATIC([300, 400, 500])),
  F('IBM Plex Mono', 'mono', STATIC([100, 200, 300, 400, 500, 600, 700])),
  F('Space Mono', 'mono', STATIC([400, 700]), 400),
  F('Shantell Sans', 'hand', ITAL(300, 800)),
  F('Caveat', 'hand', 'wght@400..700'),
];
export const FONT_NAMES = FONTS.map((f) => f.name);
export const FONT_BY_NAME = Object.fromEntries(
  FONTS.map((f) => [f.name.toLowerCase(), f]),
);
/** The font on the list named `name` (any case, quoted or not), or null. */
export const fontNamed = (name) =>
  FONT_BY_NAME[
    String(name || '')
      .trim()
      .replace(/^["']|["']$/g, '')
      .toLowerCase()
  ] || null;

// What a font's own name can be (letters, digits, spaces and . & + _ -),
// and the names CSS keeps for itself.
const OWN_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .&+_-]{0,62}$/u;
export const GENERIC =
  /^(serif|sans-serif|monospace|cursive|fantasy|math|emoji|system-ui|ui-[\w-]+|inherit|initial|unset|revert|default)$/i;
/** The font named `name`: the list's, or any other font by its name (one on
    this computer, or on the one a page came from), its kind guessed from the
    name and `local` set; null for what can't be a font's name. A local font has
    no address: only computers that have it draw it, the rest a font of its
    kind. */
export function fontCalled(name) {
  const known = fontNamed(name);
  if (known) return known;
  const n = String(name || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\s+/g, ' ');
  if (!OWN_NAME.test(n) || GENERIC.test(n)) return null;
  const kind = /mono|code|courier|consol|menlo|monaco/i.test(n)
    ? 'mono'
    : /script|hand|brush|marker|chalk/i.test(n)
      ? 'hand'
      : /sans|grotesk|grotesque|gothic/i.test(n)
        ? 'sans'
        : /serif|garamond|times|georgia|baskerville|caslon|didot|bodoni|palatino|minion|cochin|hoefler|charter/i.test(
              n,
            )
          ? 'serif'
          : 'sans';
  return {
    name: n,
    kind,
    local: true,
    weight: HEADLINE[kind].weight,
    track: HEADLINE[kind].track,
  };
}

/** The system's fonts (Design only: every computer has them, Google Fonts
    doesn't serve them). */
export const SYSTEM_FONTS = [
  { name: 'system-ui', kind: 'sans' },
  { name: 'Helvetica Neue', kind: 'sans' },
  { name: 'Arial', kind: 'sans' },
  { name: 'Georgia', kind: 'serif' },
  { name: 'Times New Roman', kind: 'serif' },
  { name: 'ui-monospace', kind: 'mono' },
];

export const FALLBACK = {
  sans: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  serif: "ui-serif, Georgia, 'Times New Roman', serif",
  display: "Impact, 'Arial Narrow', ui-sans-serif, system-ui, sans-serif",
  mono: 'ui-monospace, Menlo, Consolas, monospace',
  hand: "'Comic Neue', 'Chalkboard SE', 'Comic Sans MS', cursive",
};
/** Font `f`'s CSS stack: its name, then its kind's fallbacks. */
export const fontStack = (f) =>
  `'${f.name}', ${FALLBACK[f.kind] || FALLBACK.sans}`;
/** The Google Fonts stylesheet that loads fonts `fonts` (the list's: a
    local font has none). */
export const fontsHref = (fonts) =>
  `https://fonts.googleapis.com/css2?${fonts
    .filter((f) => f.css)
    .map((f) => `family=${f.css}`)
    .join('&')}&display=swap`;
