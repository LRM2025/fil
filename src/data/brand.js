/* Fil's mark, type and three colours. The cube is Fil's logo: a fork needs its
   own name and logo. */

// The exploded cube, one face per colour, on a 24 grid.
const FACES = [
  ['12,2 20.66,7 12,12 3.34,7', '0 -.85', 'var(--c1)'],
  ['3.34,7 12,12 12,22 3.34,17', '-.74 .43', 'var(--c2)'],
  ['12,12 20.66,7 20.66,17 12,22', '.74 .43', 'var(--c3)'],
];
export const MARK = `<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(12 12) scale(.88) translate(-12 -12)" stroke-linejoin="round" stroke-width="1.2">${FACES.map(
  ([points, move, fill]) =>
    `<polygon points="${points}" transform="translate(${move})" style="fill:${fill};stroke:${fill}"/>`,
).join('')}</g></svg>`;

const SANS = 'ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif';
/** The type every screen is set in, as :root variables. */
export const TYPE_VARS = {
  '--f-display': `"Geist",${SANS}`,
  '--f-ui': `"Geist",${SANS}`,
  '--f-mono': '"Geist Mono",ui-monospace,"SF Mono",Menlo,Consolas,monospace',
  '--d-wt': 560,
  '--d-track': '-.045em',
  '--d-lh': 1,
};
/** The three colours the media are told apart by: amber, rose and sky. */
export const PALETTE = {
  dark: ['#efb36c', '#ef7d9b', '#82c1ee'],
  light: ['#c47a22', '#d24b70', '#2b86c4'],
};
