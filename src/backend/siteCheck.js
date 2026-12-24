/* How two colours read on each other, as WCAG measures it, and the nearest
   colour that reads. Plain functions (design/a11y.js uses them). */

const lum = ([r, g, b]) => {
  const c = (x) =>
    (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
/** The contrast between two colours ([r, g, b]), 1 to 21. */
export function contrast(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const hex = (c) =>
  '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
/** `fg` taken towards black or white (whichever reads on `bg`), as little
    as it takes to reach `need`: its hex. */
export function readable(fg, bg, need) {
  const to =
    contrast([0, 0, 0], bg) >= contrast([255, 255, 255], bg)
      ? [0, 0, 0]
      : [255, 255, 255];
  for (let t = 0.02; t < 1; t += 0.02) {
    const c = fg.map((x, i) => x + (to[i] - x) * t);
    // (A hair over, so the rounded hex still reaches it.)
    if (contrast(c.map(Math.round), bg) >= need + 0.02) return hex(c);
  }
  return hex(to);
}
