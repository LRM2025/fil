/* Type settings' finer points (DesignInspector.jsx): a font's OpenType options,
   text trimmed to its letters, and words filled with a gradient, as the CSS
   each is. Pure. */

// font-variant-numeric's words, some of which rule each other out.
const NUMERIC_GROUPS = [
  ['tabular-nums', 'proportional-nums'],
  ['oldstyle-nums', 'lining-nums'],
  ['diagonal-fractions', 'stacked-fractions'],
];
const wordsOf = (css) =>
  String(css ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w && w !== 'normal');

/** Whether font-variant-numeric `css` has `word`. */
export const hasNumeric = (css, word) => wordsOf(css).includes(word);

/** font-variant-numeric `css` with `word` on or off: '' when nothing's left,
    so the property goes. Turning one on turns off what it rules out. */
export function withNumeric(css, word, on) {
  const out = wordsOf(css).filter((w) => w !== word);
  if (!on) return out.join(' ');
  const rivals = NUMERIC_GROUPS.find((g) => g.includes(word)) || [];
  return [...out.filter((w) => !rivals.includes(w)), word].join(' ');
}

/** What the Numbers choice shows: 'tabular-nums', 'oldstyle-nums' or 'normal'. */
export const numberStyle = (css) =>
  hasNumeric(css, 'tabular-nums')
    ? 'tabular-nums'
    : hasNumeric(css, 'oldstyle-nums')
      ? 'oldstyle-nums'
      : 'normal';

/** font-variant-numeric `css` with its Numbers choice set; the others it has stay. */
export function withNumberStyle(css, style) {
  const others = wordsOf(css).filter(
    (w) => w !== 'tabular-nums' && w !== 'oldstyle-nums',
  );
  return (style === 'normal' ? others : [...others, style]).join(' ');
}

/** A trim's styles: `edge` 'cap' or 'ex' down to the baseline, or none. The
    box then ends at the letters, not at the space a line of them leaves. */
export const trimStyles = (edge) =>
  edge === 'cap' || edge === 'ex'
    ? { 'text-box-trim': 'trim-both', 'text-box-edge': `${edge} alphabetic` }
    : { 'text-box-trim': '', 'text-box-edge': '' };

/** The trim `trim` and `edge` (their CSS) make: 'cap', 'ex' or 'none'. */
export function trimOf(trim, edge) {
  if (!trim || trim === 'none') return 'none';
  return /^ex\b/.test(String(edge ?? '').trim()) ? 'ex' : 'cap';
}

/** Words filled with gradient `css`: the colour's see-through so it shows. No
    trim, as a gradient only paints inside the box: a trimmed one would cut
    off the bottoms of its low letters. */
export const gradientTextStyles = (css) => ({
  'background-image': css,
  'background-clip': 'text',
  '-webkit-background-clip': 'text',
  color: 'transparent',
  ...trimStyles('none'),
});

/** Words back to a plain colour (`color`, '' for the page's own). */
export const plainTextStyles = (color = '') => ({
  'background-image': '',
  'background-clip': '',
  '-webkit-background-clip': '',
  color,
});

/** OpenType features as written in the field ("ss01 cv11") in CSS's own words:
    `"ss01", "cv11"`. Tags are four letters or digits; others are dropped. */
export function featuresCss(text) {
  const tags = String(text ?? '')
    .split(/[\s,]+/)
    .map((t) => t.replace(/["']/g, ''))
    .filter((t) => /^[a-z0-9]{4}$/i.test(t));
  return [...new Set(tags)].map((t) => `"${t}"`).join(', ');
}

/** And back, for the field: `"ss01" 1, "cv11"` reads "ss01 cv11". */
export function featuresText(css) {
  const c = String(css ?? '');
  if (!c || c === 'normal') return '';
  return [...c.matchAll(/["']([a-z0-9]{4})["'](?:\s+(on|off|\d+))?/gi)]
    .filter((m) => m[2] !== 'off' && m[2] !== '0')
    .map((m) => m[1])
    .join(' ');
}
