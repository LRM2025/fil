/* The Design tab's Insert › Sections, as tiles (DesignEditor.jsx): each
   kind of section and its layouts, each layout with a sketch (SVG shapes in a
   160 × 100 box), and what the agent is asked for a section described.
   sections.js makes each layout; it loads when a section is first put in,
   so the tiles don't wait for it. Pure. */

/* ---------- sketches for the tiles ---------- */

// Shapes in a 160 × 100 box: t a heading, m muted text, a the accent, p a
// picture, c a card, l a line (design.css colours them).
const R = (k, x, y, w, h, r = 1.5) =>
  `<rect class="sk-${k}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const lines = (x, y, w, n, gap = 6, k = 'm') =>
  Array.from({ length: n }, (_, i) =>
    R(k, x, y + i * gap, i === n - 1 ? w * 0.7 : w, 2.5),
  ).join('');
const btn = (x, y, w = 22, k = 'a') => R(k, x, y, w, 7, 3.5);
const dot = (k, cx, cy, r) =>
  `<circle class="sk-${k}" cx="${cx}" cy="${cy}" r="${r}"/>`;
const SKETCH = {
  'hero-centred':
    R('a', 66, 20, 28, 3) +
    R('t', 34, 28, 92, 7) +
    R('t', 46, 38, 68, 7) +
    lines(48, 52, 64, 2) +
    btn(55, 68) +
    btn(81, 68, 24, 'l'),
  'hero-split':
    R('a', 12, 24, 24, 3) +
    R('t', 12, 31, 62, 6) +
    R('t', 12, 40, 50, 6) +
    lines(12, 52, 58, 2) +
    btn(12, 66) +
    btn(38, 66, 22, 'l') +
    R('p', 88, 14, 60, 72, 4),
  'hero-cover':
    R('p', 6, 8, 148, 84, 4) +
    R('w', 16, 46, 72, 7) +
    R('w', 16, 56, 52, 7) +
    lines(16, 70, 54, 1, 6, 'w') +
    btn(16, 78, 22, 'w'),
  'features-columns':
    R('t', 44, 12, 72, 6) +
    lines(54, 22, 52, 1) +
    [16, 64, 112]
      .map(
        (x) =>
          R('a', x, 38, 10, 10, 2.5) +
          R('t', x, 54, 30, 3.5) +
          lines(x, 62, 32, 3),
      )
      .join(''),
  'features-split':
    R('p', 12, 16, 62, 68, 4) +
    R('a', 86, 22, 20, 3) +
    R('t', 86, 29, 60, 6) +
    R('t', 86, 38, 44, 6) +
    [50, 58, 66]
      .map((y) => dot('a', 88, y + 1, 2) + R('m', 93, y, 48, 2.5))
      .join('') +
    btn(86, 76),
  'features-grid':
    R('t', 12, 12, 64, 6) +
    lines(12, 22, 52, 1) +
    [0, 1, 2, 3, 4, 5]
      .map(
        (i) =>
          R('c', 12 + (i % 3) * 47, 34 + Math.floor(i / 3) * 31, 43, 27, 3) +
          R('a', 17 + (i % 3) * 47, 39 + Math.floor(i / 3) * 31, 6, 6, 1.5) +
          R('m', 17 + (i % 3) * 47, 50 + Math.floor(i / 3) * 31, 30, 2.5),
      )
      .join(''),
  'logos-row':
    lines(56, 30, 48, 1) +
    [0, 1, 2, 3, 4, 5]
      .map((i) =>
        R(
          'm',
          14 + (i % 3) * 48 + (i < 3 ? 0 : 8),
          46 + Math.floor(i / 3) * 16,
          28,
          5,
          2,
        ),
      )
      .join(''),
  'logos-grid':
    R('t', 36, 12, 88, 6) +
    [0, 1, 2, 3, 4, 5]
      .map(
        (i) =>
          R('l', 24 + (i % 3) * 38, 30 + Math.floor(i / 3) * 30, 37, 29, 0) +
          R('m', 32 + (i % 3) * 38, 42 + Math.floor(i / 3) * 30, 21, 5, 2),
      )
      .join(''),
  'quote-one':
    R('t', 22, 22, 116, 6) +
    R('t', 30, 32, 100, 6) +
    R('t', 46, 42, 68, 6) +
    dot('p', 66, 66, 6) +
    R('t', 76, 62, 26, 3) +
    R('m', 76, 68, 20, 2.5),
  'quote-cards':
    R('t', 54, 12, 52, 6) +
    [10, 58, 106]
      .map(
        (x) =>
          R('c', x, 28, 44, 62, 3) +
          R('a', x + 5, 34, 18, 2.5) +
          lines(x + 5, 42, 32, 4) +
          dot('p', x + 9, 80, 4) +
          R('t', x + 16, 78, 18, 2.5),
      )
      .join(''),
  'quote-split':
    R('p', 14, 14, 52, 72, 4) +
    R('t', 78, 26, 68, 6) +
    R('t', 78, 36, 62, 6) +
    R('t', 78, 46, 40, 6) +
    R('t', 78, 62, 30, 3) +
    R('m', 78, 68, 40, 2.5),
  'pricing-three':
    R('t', 50, 10, 60, 6) +
    [12, 59, 106]
      .map(
        (x, i) =>
          R(i === 1 ? 'c' : 'l', x, 26, 43, 66, 3) +
          (i === 1
            ? R('a', x, 26, 43, 66, 3).replace(
                'class="sk-a"',
                'class="sk-ring"',
              )
            : '') +
          R('t', x + 5, 32, 16, 3) +
          R('t', x + 5, 40, 20, 7) +
          btn(x + 5, 52, 33, i === 1 ? 'a' : 'l') +
          lines(x + 5, 66, 30, 3),
      )
      .join(''),
  'pricing-switch':
    R('t', 50, 8, 60, 6) +
    R('a', 62, 18, 18, 7, 3) +
    R('l', 80, 18, 18, 7, 3) +
    [12, 60, 108].map((x) => R('c', x, 32, 40, 58, 3)).join(''),
  'pricing-two':
    R('t', 50, 10, 60, 6) +
    [30, 84]
      .map(
        (x, i) =>
          R(i ? 'c' : 'l', x, 26, 48, 66, 3) +
          (i
            ? R('a', x, 26, 48, 66, 3).replace(
                'class="sk-a"',
                'class="sk-ring"',
              )
            : '') +
          R('t', x + 6, 32, 18, 3) +
          R('t', x + 6, 40, 22, 7) +
          btn(x + 6, 52, 36, i ? 'a' : 'l') +
          lines(x + 6, 66, 32, 3),
      )
      .join(''),
  'stats-row': [10, 47, 84, 121]
    .map(
      (x) =>
        R('l', x, 36, 30, 1, 0) + R('t', x, 44, 22, 9) + lines(x, 59, 28, 2),
    )
    .join(''),
  'stats-split':
    R('a', 12, 24, 20, 3) +
    R('t', 12, 31, 56, 6) +
    R('t', 12, 40, 44, 6) +
    lines(12, 52, 54, 2) +
    [0, 1, 2, 3]
      .map(
        (i) =>
          R('l', 86 + (i % 2) * 36, 24 + Math.floor(i / 2) * 32, 30, 1, 0) +
          R('t', 86 + (i % 2) * 36, 30 + Math.floor(i / 2) * 32, 20, 8) +
          R('m', 86 + (i % 2) * 36, 42 + Math.floor(i / 2) * 32, 26, 2.5),
      )
      .join(''),
  'cta-band':
    R('a', 10, 18, 140, 64, 5) +
    R('w', 46, 32, 68, 7) +
    lines(50, 46, 60, 1, 6, 'w') +
    R('w', 67, 58, 26, 8, 4),
  'cta-split':
    R('c', 10, 22, 140, 56, 5) +
    R('t', 20, 36, 66, 6) +
    lines(20, 48, 60, 2) +
    btn(96, 46, 22) +
    btn(121, 46, 22, 'l'),
  'cta-signup':
    R('t', 44, 22, 72, 7) +
    lines(42, 36, 76, 1) +
    R('l', 38, 50, 60, 10, 5) +
    R('a', 101, 50, 22, 10, 5) +
    R('m', 58, 68, 44, 2.5),
  'team-grid':
    R('t', 12, 12, 56, 6) +
    lines(12, 22, 52, 1) +
    [12, 47, 82, 117]
      .map(
        (x) =>
          R('p', x, 34, 31, 38, 3) +
          R('t', x, 76, 22, 3) +
          R('m', x, 82, 16, 2.5),
      )
      .join(''),
  'team-list':
    R('t', 12, 12, 52, 6) +
    [0, 1, 2, 3]
      .map(
        (i) =>
          R('l', 12 + (i % 2) * 70, 28 + Math.floor(i / 2) * 32, 64, 1, 0) +
          dot('p', 21 + (i % 2) * 70, 42 + Math.floor(i / 2) * 32, 7) +
          R('t', 33 + (i % 2) * 70, 36 + Math.floor(i / 2) * 32, 24, 3) +
          R('a', 33 + (i % 2) * 70, 42 + Math.floor(i / 2) * 32, 14, 2.5) +
          R('m', 33 + (i % 2) * 70, 48 + Math.floor(i / 2) * 32, 38, 2.5),
      )
      .join(''),
  'footer-columns':
    R('l', 0, 22, 160, 1, 0) +
    R('t', 12, 32, 30, 5) +
    lines(12, 42, 40, 2) +
    [80, 106, 132]
      .map((x) => R('t', x, 32, 16, 3) + lines(x, 40, 18, 3, 7))
      .join('') +
    R('l', 12, 74, 136, 1, 0) +
    R('m', 12, 81, 30, 2.5) +
    R('m', 118, 81, 30, 2.5),
  'footer-simple':
    R('l', 0, 40, 160, 1, 0) +
    R('t', 12, 54, 26, 5) +
    [56, 72, 88, 104].map((x) => R('m', x, 55, 12, 3)).join('') +
    R('m', 124, 55, 24, 3),
  'posts-cards':
    R('a', 12, 12, 18, 3) +
    R('t', 12, 18, 44, 6) +
    R('a', 124, 20, 24, 3) +
    [12, 59, 106]
      .map(
        (x) =>
          R('p', x, 34, 43, 27, 3) +
          R('m', x, 66, 22, 2.5) +
          R('t', x, 72, 40, 3.5) +
          lines(x, 80, 38, 2),
      )
      .join(''),
  'posts-list':
    R('a', 12, 12, 18, 3) +
    R('t', 12, 18, 50, 6) +
    [32, 48, 64, 80]
      .map(
        (y) =>
          R('l', 12, y, 136, 1, 0) +
          R('m', 12, y + 7, 18, 2.5) +
          R('t', 40, y + 5, 60, 3.5) +
          R('m', 40, y + 11, 80, 2.5) +
          R('a', 140, y + 6, 8, 2.5),
      )
      .join(''),
};

/* ---------- the Insert panel's items ---------- */

/** Each kind of section: its tile in Insert, and the layouts it opens
    (sections.js gives each its `make`). */
export const SECTION_TILES = [
  {
    key: 'hero',
    label: 'Hero',
    icon: 'spark',
    layouts: [
      ['hero-centred', 'Centred'],
      ['hero-split', 'Picture beside'],
      ['hero-cover', 'Over a picture'],
    ],
  },
  {
    key: 'features',
    label: 'Features',
    icon: 'grid4',
    layouts: [
      ['features-columns', 'Three columns'],
      ['features-split', 'Picture and points'],
      ['features-grid', 'Grid of six'],
    ],
  },
  {
    key: 'logos',
    label: 'Logos',
    icon: 'diamond',
    layouts: [
      ['logos-row', 'One row'],
      ['logos-grid', 'Grid'],
    ],
  },
  {
    key: 'testimonials',
    label: 'Quotes',
    tip: 'Testimonials',
    icon: 'quote',
    layouts: [
      ['quote-one', 'One quote'],
      ['quote-cards', 'Three cards'],
      ['quote-split', 'Beside a photo'],
    ],
  },
  {
    key: 'pricing',
    label: 'Pricing',
    icon: 'receipt',
    layouts: [
      ['pricing-three', 'Three plans'],
      ['pricing-two', 'Two plans'],
      ['pricing-switch', 'Monthly or yearly'],
    ],
  },
  {
    key: 'stats',
    label: 'Numbers',
    icon: 'chart',
    layouts: [
      ['stats-row', 'One row'],
      ['stats-split', 'Beside a title'],
    ],
  },
  {
    key: 'cta',
    label: 'Call to action',
    tip: 'Call to action',
    icon: 'pointer',
    layouts: [
      ['cta-band', 'Band'],
      ['cta-split', 'Card'],
      ['cta-signup', 'Email sign-up'],
    ],
  },
  {
    key: 'team',
    label: 'Team',
    icon: 'users',
    layouts: [
      ['team-grid', 'Portraits'],
      ['team-list', 'List'],
    ],
  },
  {
    key: 'footer',
    label: 'Footer',
    icon: 'panel-l',
    place: 'end',
    layouts: [
      ['footer-columns', 'Columns'],
      ['footer-simple', 'One row'],
    ],
  },
  {
    key: 'posts',
    label: 'Posts',
    tip: 'Blog posts',
    icon: 'book',
    layouts: [
      ['posts-cards', 'Cards'],
      ['posts-list', 'List'],
    ],
  },
].map((k) => ({
  ...k,
  group: 'Sections',
  tip: k.tip || k.label,
  layouts: k.layouts.map(([key, label]) => ({
    key,
    label,
    kind: k.key,
    sketch: SKETCH[key],
    place: k.place || 'section',
    section: true,
  })),
}));

/** What the agent is asked for a section described in Insert: in the
    page's look, after the part selected (`after`, its name) or where it
    fits best. */
export function describedSection(text, after = null) {
  const t = String(text || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 1200);
  return (
    `Add a new section to this page${after ? `, right after ${after}` : ', where it fits best'}: ${t}\n` +
    'Build it from the page’s own design system (its colour, font, type, spacing and corner variables, and its components where they fit), so it looks like the rest of the page, and make it work on Tablet and Phone.'
  );
}
