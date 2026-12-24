import { contrast, readable } from '../siteCheck.js';
import { parseColor } from './cssValues.js';

/* The inspector's accessibility: how a text's colour reads on what's behind
   it, as WCAG grades it, and the roles a layer can be given. `behind` comes
   from the page (what's under the layer, top first: its colours, or null when
   a picture or a gradient is there and no one colour can be said). Pure. */

/** The roles offered, for a layer whose tag doesn't say what it is. */
export const ROLES = [
  'button',
  'link',
  'navigation',
  'main',
  'banner',
  'contentinfo',
  'complementary',
  'region',
  'search',
  'form',
  'list',
  'listitem',
  'heading',
  'img',
  'dialog',
  'tablist',
  'tab',
  'tabpanel',
  'status',
  'alert',
  'presentation',
];

const rgbaOf = (css) => {
  const c = parseColor(String(css ?? ''));
  return c ? [c.r, c.g, c.b, c.a ?? 1] : null;
};
const over = (top, under) =>
  top.slice(0, 3).map((x, i) => x * top[3] + under[i] * (1 - top[3]));

/** The colour `layers` (top first) make together on the page's white. */
export function blended(layers) {
  let out = [255, 255, 255];
  for (const css of [...(layers || [])].reverse()) {
    const c = rgbaOf(css);
    if (c) out = over(c, out);
  }
  return out;
}

/** What WCAG counts as large text: 24px, or 18.66px when bold. */
export const isLargeText = (size, weight) =>
  Number(size) >= 24 || (Number(size) >= 18.66 && Number(weight) >= 700);

/** How `color` reads on `behind`, at that size and weight: { ratio (to one
    decimal), grade ('AAA', 'AA' or 'Low'), need (what AA asks), fg, bg }, or
    null when it can't be said: no colour of its own, or a picture behind it. */
export function contrastChip({ color, behind, size = 16, weight = 400 }) {
  if (!behind) return null;
  const c = rgbaOf(color);
  if (!c || c[3] === 0) return null;
  const bg = blended(behind);
  const fg = over(c, bg);
  const value = contrast(fg, bg);
  const large = isLargeText(size, weight);
  const need = large ? 3 : 4.5;
  const best = large ? 4.5 : 7;
  return {
    ratio: Math.floor(value * 10) / 10,
    grade: value >= best ? 'AAA' : value >= need ? 'AA' : 'Low',
    need,
    fg: fg.map(Math.round),
    bg: bg.map(Math.round),
  };
}

/** The nearest colour to a low chip's that reaches AA. */
export const readableColor = (chip) => readable(chip.fg, chip.bg, chip.need);
