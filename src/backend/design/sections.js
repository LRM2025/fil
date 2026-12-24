/* Ready-made sections for the Design tab's Insert (DesignEditor.jsx), as
   Framer's Insert has them: a hero, features, logos, testimonials,
   pricing, numbers, a call to action, a team, a footer and a list of
   posts, each in a few layouts. Like blocks.js's blocks, each is plain
   layers to restyle as any other, in the page's own look: the colour,
   font, type and corner variables it has (sectionLook), its Button
   component for its buttons (ctx.button), the canvas's pictures.

   A section's make(ctx) gives { html, tablet?, phone? } as a block's does
   (`tablet` and `phone` the changes it needs there, on layers marked
   class="%name%"). ctx: blocks.js's (id, pages, brand, pics, forms) and
   look (sectionLook of the page's variables), hasH1 (the page has its
   main heading already: a hero's is then an h2), button(label, kind) (an
   instance of the site's Button component with that label, or null).
   Each layout's tile, with its sketch, is in sectionKinds.js, which Insert
   shows before this file has loaded.
   Pure. */

import { SECTION_TILES, describedSection } from './sectionKinds.js';

export { describedSection };

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const TINT = (n) => `color-mix(in srgb, currentColor ${n}%, transparent)`;
const FONT = 'var(--font-body, system-ui, sans-serif)';

/* ---------- the page's look ---------- */

// Each type style's size, weight, line height and spacing when the page
// has no variables for it.
const TYPE = {
  display: ['clamp(40px, 6vw, 72px)', '600', '1.04', '-0.025em'],
  h2: ['clamp(32px, 4.2vw, 48px)', '600', '1.08', '-0.02em'],
  h3: ['20px', '600', '1.3', '-0.01em'],
  label: ['13px', '600', '1.4', '0.08em'],
};
// Other names a type style goes by.
const TYPE_ALT = {
  display: ['display', 'h1', 'hero'],
  h2: ['h2', 'title'],
  h3: ['h3', 'h4', 'subtitle'],
  label: ['label', 'eyebrow', 'overline', 'caption'],
};

/** The page's look as CSS, from the names of the variables it declares
    (`names`): the variables that play each part where it has them (as
    designSystem.js systemLook finds them), else values that suit any
    page. */
export function sectionLook(names = []) {
  const has = new Set(names);
  const first = (...list) => list.find((n) => has.has(n)) || null;
  const v = (n, fb) => (n ? `var(${n})` : fb);
  const bg = first(
    '--color-bg',
    '--color-background',
    '--color-page',
    '--color-canvas',
    '--color-base',
  );
  // (--color-surface is the page when there's no other, a card's beside one.)
  const page = bg || first('--color-surface');
  const card =
    first(
      '--color-raised',
      '--color-card',
      '--color-panel',
      '--color-surface-2',
    ) ||
    (bg && first('--color-surface'));
  const muted = first(
    '--color-muted',
    '--color-text-muted',
    '--color-subtle',
    '--color-secondary-text',
  );
  const headFont = first('--font-heading', '--font-display', '--font-serif');
  const type = (style) => {
    const [size, weight, lh, ls] = TYPE[style];
    const decl = (prop, css, fb) => {
      const n = first(...TYPE_ALT[style].map((s) => `--text-${s}-${prop}`));
      return n ? `${css}: var(${n});` : fb == null ? '' : `${css}: ${fb};`;
    };
    return [
      decl(
        'family',
        'font-family',
        style === 'label' ? null : headFont && `var(${headFont})`,
      ),
      decl('size', 'font-size', size),
      decl('weight', 'font-weight', weight),
      decl('line-height', 'line-height', lh),
      decl('letter-spacing', 'letter-spacing', ls),
      style === 'label' ? 'text-transform: uppercase;' : '',
    ]
      .filter(Boolean)
      .join(' ');
  };
  return {
    heading: v(
      first(
        '--color-heading',
        '--color-title',
        '--color-text',
        '--color-ink',
        '--color-fg',
        '--color-foreground',
      ),
      'inherit',
    ),
    muted: muted ? `color: var(${muted});` : 'opacity: 0.72;',
    accent: v(
      first('--color-accent', '--color-brand', '--color-primary'),
      '#111111',
    ),
    onAccent: v(
      first('--color-on-accent', '--color-on-brand', '--color-on-primary'),
      page ? `var(${page})` : '#ffffff',
    ),
    page: v(page, '#ffffff'),
    card: v(card, TINT(5)),
    line: v(
      first('--color-line', '--color-border', '--color-divider'),
      TINT(14),
    ),
    headFont: v(headFont, 'inherit'),
    radius: v(
      first(
        '--radius-lg',
        '--radius-xl',
        '--radius-card',
        '--radius-md',
        '--radius',
      ),
      '20px',
    ),
    radiusSm: v(first('--radius-md', '--radius-sm', '--radius'), '12px'),
    pill: v(first('--radius-pill', '--radius-full', '--radius-round'), '999px'),
    display: type('display'),
    h2: type('h2'),
    h3: type('h3'),
    label: type('label'),
  };
}

/* ---------- parts the sections share ---------- */

const look = (ctx) => ctx.look || sectionLook();
// A section's padding, less on smaller screens.
const PAD = {
  tablet: { pad: { 'padding-left': '32px', 'padding-right': '32px' } },
  phone: {
    pad: {
      'padding-top': '72px',
      'padding-bottom': '72px',
      'padding-left': '20px',
      'padding-right': '20px',
    },
  },
};
const section = (name, inner, extra = '', tag = 'section') =>
  `<${tag} data-name="${name}" class="%pad%" style="padding: 112px 48px;${extra ? ' ' + extra : ''}">${inner}</${tag}>`;
const container = (inner, max = 1200, extra = '') =>
  `<div data-name="Container" style="max-width: ${max}px; margin: 0 auto;${extra ? ' ' + extra : ''}">${inner}</div>`;

// Pictures: the canvas's own when it has some, else spots to fill.
const picture = (ctx, i, alt) => {
  const p = ctx.pics?.length ? ctx.pics[i % ctx.pics.length] : null;
  return p ? { src: p.src, alt: p.alt || alt } : { src: 'facet:slot', alt };
};
const img = (p, style, name = 'Picture') =>
  `<img data-name="${name}" src="${esc(p.src)}" alt="${esc(p.alt)}" style="display: block; width: 100%; object-fit: cover; ${style}">`;
// A face: always a spot to fill (the canvas's pictures are rarely people).
const face = (alt, size, L) =>
  `<img data-name="Photo" src="facet:slot" alt="${esc(alt)}" style="display: block; flex: none; width: ${size}px; height: ${size}px; object-fit: cover; border-radius: ${L.pill};">`;

const eyebrow = (L, text, extra = '') =>
  `<p data-name="Eyebrow" style="margin: 0; ${L.label} color: ${L.accent};${extra ? ' ' + extra : ''}">${esc(text)}</p>`;
const h2 = (L, text, extra = '') =>
  `<h2 style="margin: 0; ${L.h2} color: ${L.heading}; text-wrap: balance;${extra ? ' ' + extra : ''}">${esc(text)}</h2>`;
const h3 = (L, text, extra = '') =>
  `<h3 style="margin: 0; ${L.h3} color: ${L.heading};${extra ? ' ' + extra : ''}">${esc(text)}</h3>`;
const para = (L, text, size = 16, extra = '') =>
  `<p style="margin: 0; font-size: ${size}px; line-height: 1.6; ${L.muted}${extra ? ' ' + extra : ''}">${esc(text)}</p>`;
// A section's title, with its eyebrow and a line under it.
const head = (L, [kicker, title, sub], { center = false, max = 640 } = {}) =>
  `<div data-name="Heading" style="display: flex; flex-direction: column; gap: 16px; max-width: ${max}px;${center ? ' margin: 0 auto; align-items: center; text-align: center;' : ''}">` +
  (kicker ? eyebrow(L, kicker) : '') +
  h2(L, title) +
  (sub ? para(L, sub, 18, 'max-width: 52ch;') : '') +
  `</div>`;

/** A button: the site's Button component when it has one, else one in the
    page's accent (`kind` "secondary": an outline). */
const button = (ctx, label, kind = 'primary') => {
  const L = look(ctx);
  return (
    ctx.button?.(label, kind) ||
    (kind === 'secondary'
      ? `<a href="#" data-name="Button" style="display: inline-flex; align-items: center; justify-content: center; padding: 13px 23px; border: 1px solid ${L.line}; border-radius: ${L.pill}; color: inherit; font: 600 15px/1.2 ${FONT}; text-decoration: none;">${esc(label)}</a>`
      : `<a href="#" data-name="Button" style="display: inline-flex; align-items: center; justify-content: center; padding: 14px 24px; border-radius: ${L.pill}; background-color: ${L.accent}; color: ${L.onAccent}; font: 600 15px/1.2 ${FONT}; text-decoration: none;">${esc(label)}</a>`)
  );
};
const buttons = (ctx, list, center = false) =>
  `<div data-name="Buttons" style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px;${center ? ' justify-content: center;' : ''}">${list.map(([label, kind]) => button(ctx, label, kind)).join('')}</div>`;

// Icons from the icon library (Lucide's, iconLibrary.js), marked as theirs
// so the inspector swaps them for another; in a tile of the accent's tint.
const ICONS = {
  sparkles:
    '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/>',
  leaf: '<path d="M11 20a10 10 0 0010-10 25.9 25.9 0 00-1.04-7.281 1 1 0 00-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0011 20"/><path d="M2 21a5 5 0 012.911-4.544C7.613 15.212 8.351 15.24 11 13"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  'shield-check':
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  heart:
    '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/>',
  globe:
    '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
};
const svg = (name, size, extra = '') =>
  `<svg data-fil-icon="lucide:${name}"${extra} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
const iconTile = (L, name) =>
  `<div data-name="Icon" style="display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: ${L.radiusSm}; background-color: color-mix(in srgb, ${L.accent} 12%, transparent); color: ${L.accent};">${svg(name, 22)}</div>`;
const tick = (L, text) =>
  `<li style="display: flex; align-items: flex-start; gap: 10px; font-size: 15px; line-height: 1.5;">${svg('check', 18, ` style="flex: none; margin-top: 2px; color: ${L.accent};"`)}<span>${esc(text)}</span></li>`;
const ticks = (L, list) =>
  `<ul data-name="List" style="display: flex; flex-direction: column; gap: 12px; margin: 0; padding: 0; list-style: none;">${list.map((t) => tick(L, t)).join('')}</ul>`;

/* ---------- hero ---------- */

const HERO = [
  'New this season',
  'Say what you do in one clear line',
  'A sentence or two on who it’s for and why it’s better, in plain words people remember.',
];
const heroTitle = (ctx, L, extra = '') => {
  const tag = ctx.hasH1 ? 'h2' : 'h1';
  return `<${tag} style="margin: 0; ${L.display} color: ${L.heading}; text-wrap: balance;${extra ? ' ' + extra : ''}">${esc(HERO[1])}</${tag}>`;
};

function heroCentred(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Hero',
      `<div data-name="Content" style="display: flex; flex-direction: column; align-items: center; gap: 24px; max-width: 880px; margin: 0 auto; text-align: center;">` +
        eyebrow(L, HERO[0]) +
        heroTitle(ctx, L) +
        para(L, HERO[2], 20, 'max-width: 44ch;') +
        `<div style="margin-top: 8px;">${buttons(ctx, [['Get started'], ['See how it works', 'secondary']], true)}</div>` +
        `</div>`,
      'padding-top: 136px; padding-bottom: 120px;',
    ),
    ...PAD,
  };
}

function heroSplit(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Hero',
      container(
        `<div data-name="Text" style="display: flex; flex-direction: column; align-items: flex-start; gap: 24px;">` +
          eyebrow(L, HERO[0]) +
          heroTitle(ctx, L) +
          para(L, HERO[2], 19, 'max-width: 40ch;') +
          `<div style="margin-top: 8px;">${buttons(ctx, [['Get started'], ['Learn more', 'secondary']])}</div>` +
          `</div>` +
          img(
            picture(ctx, 0, 'What it looks like'),
            `aspect-ratio: 4 / 5; border-radius: ${L.radius};`,
          ),
        1200,
        'display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; gap: 64px;',
      ).replace(
        'data-name="Container" style',
        'data-name="Container" class="%split%" style',
      ),
    ),
    tablet: { ...PAD.tablet, split: { gap: '40px' } },
    phone: {
      ...PAD.phone,
      split: { 'grid-template-columns': 'minmax(0, 1fr)', gap: '40px' },
    },
  };
}

function heroCover(ctx) {
  const L = look(ctx);
  const shade =
    'linear-gradient(180deg, rgba(0, 0, 0, 0.05) 0%, rgba(0, 0, 0, 0.6) 100%)';
  return {
    html: section(
      'Hero',
      img(
        picture(ctx, 0, 'A picture behind the words'),
        'position: absolute; inset: 0; height: 100%;',
        'Background',
      ) +
        `<div data-name="Shade" style="position: absolute; inset: 0; background-image: ${shade};"></div>` +
        `<div data-name="Content" style="position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 24px; width: 100%; max-width: 1200px; margin: 0 auto; color: #ffffff;">` +
        `<p data-name="Eyebrow" style="margin: 0; ${L.label} color: #ffffff; opacity: 0.85;">${esc(HERO[0])}</p>` +
        heroTitle(ctx, L, 'max-width: 15ch; color: #ffffff;').replace(
          `color: ${L.heading}; `,
          '',
        ) +
        `<p style="margin: 0; max-width: 44ch; font-size: 19px; line-height: 1.6; opacity: 0.88;">${esc(HERO[2])}</p>` +
        `<div style="margin-top: 8px;">${button(ctx, 'Get started')}</div>` +
        `</div>`,
      `position: relative; display: flex; align-items: flex-end; min-height: 680px; box-sizing: border-box; overflow: hidden; background-color: #1a1a1a;`,
    ),
    tablet: PAD.tablet,
    phone: { pad: { ...PAD.phone.pad, 'min-height': '560px' } },
  };
}

/* ---------- features ---------- */

const FEATURES = [
  [
    'sparkles',
    'Ready in minutes',
    'Start from what you have. Everything is set up for you, so the first result comes fast.',
  ],
  [
    'shield-check',
    'Safe by default',
    'Your work stays yours: private until you share it, and backed up as you go.',
  ],
  [
    'clock',
    'Saves hours a week',
    'The slow, fiddly parts are done for you, and you keep the parts you enjoy.',
  ],
  [
    'heart',
    'Made with care',
    'Every detail is tried by real people before it reaches you, and fixed when it isn’t right.',
  ],
  [
    'globe',
    'Works everywhere',
    'On a phone, a laptop or a big screen, in any language your visitors read.',
  ],
  [
    'leaf',
    'Light on the planet',
    'Less waste and lighter pages, so it’s quick to load wherever you are.',
  ],
];
const feature = (L, [icon, title, text], card = false) =>
  `<div data-name="Feature" style="display: flex; flex-direction: column; align-items: flex-start; gap: 14px;${card ? ` padding: 32px; border-radius: ${L.radius}; background-color: ${L.card};` : ''}">` +
  iconTile(L, icon) +
  h3(L, title, 'margin-top: 6px;') +
  para(L, text, 16) +
  `</div>`;

function featuresColumns(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Features',
      container(
        head(
          L,
          [
            'Why it works',
            'Everything you need, nothing you don’t',
            'Three reasons people choose it, and keep coming back.',
          ],
          { center: true },
        ) +
          `<div data-name="Features" class="%grid%" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 48px; margin-top: 64px;">${FEATURES.slice(
            0,
            3,
          )
            .map((f) => feature(L, f))
            .join('')}</div>`,
      ),
    ),
    tablet: { ...PAD.tablet, grid: { gap: '32px' } },
    phone: {
      ...PAD.phone,
      grid: {
        'grid-template-columns': 'minmax(0, 1fr)',
        gap: '40px',
        'margin-top': '48px',
      },
    },
  };
}

function featuresSplit(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Features',
      `<div data-name="Container" class="%split%" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; gap: 80px; max-width: 1200px; margin: 0 auto;">` +
        img(
          picture(ctx, 1, 'It at work'),
          `aspect-ratio: 1; border-radius: ${L.radius};`,
        ) +
        `<div data-name="Text" style="display: flex; flex-direction: column; align-items: flex-start; gap: 24px;">` +
        head(L, [
          'How it helps',
          'Made for the way you already work',
          'No new habits to learn. It fits in with what you do today and takes the busywork off your hands.',
        ]) +
        ticks(L, [
          'Set up in an afternoon, not a month',
          'Everyone sees the same, up-to-date picture',
          'Help from a real person whenever you need it',
        ]) +
        `<div style="margin-top: 8px;">${button(ctx, 'Find out more')}</div>` +
        `</div></div>`,
    ),
    tablet: { ...PAD.tablet, split: { gap: '48px' } },
    phone: {
      ...PAD.phone,
      split: { 'grid-template-columns': 'minmax(0, 1fr)', gap: '40px' },
    },
  };
}

function featuresGrid(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Features',
      container(
        head(L, [
          'Features',
          'All the details, taken care of',
          'Small things that add up to a big difference every day.',
        ]) +
          `<div data-name="Features" class="%grid%" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; margin-top: 56px;">${FEATURES.map((f) => feature(L, f, true)).join('')}</div>`,
      ),
    ),
    tablet: {
      ...PAD.tablet,
      grid: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
    },
    phone: {
      ...PAD.phone,
      grid: { 'grid-template-columns': 'minmax(0, 1fr)', 'margin-top': '40px' },
    },
  };
}

/* ---------- logos ---------- */

// Names set as a logo would be, to swap for the real ones (pictures).
const MARKS = [
  ['Northwind', 'font-weight: 800; letter-spacing: -0.03em;'],
  [
    'Lumen',
    'font-family: Georgia, serif; font-style: italic; font-weight: 600;',
  ],
  ['FIELDNOTE', 'font-weight: 700; letter-spacing: 0.18em; font-size: 17px;'],
  ['arcadia', 'font-weight: 800; letter-spacing: -0.02em;'],
  ['Kestrel', 'font-family: Georgia, serif; font-weight: 700;'],
  ['Halcyon', 'font-weight: 500; letter-spacing: 0.02em;'],
];
const mark = ([name, style]) =>
  `<span data-name="Logo" style="font-family: ${FONT}; font-size: 22px; line-height: 1; white-space: nowrap; opacity: 0.6; ${style}">${name}</span>`;

function logosRow(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Logos',
      container(
        `<p data-name="Title" style="margin: 0 0 32px; font-size: 15px; text-align: center; ${L.muted}">Trusted by teams at</p>` +
          `<div data-name="Logos" style="display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 28px 56px;">${MARKS.map(mark).join('')}</div>`,
      ),
      'padding-top: 64px; padding-bottom: 64px;',
    ),
    tablet: PAD.tablet,
    phone: {
      pad: {
        'padding-top': '48px',
        'padding-bottom': '48px',
        'padding-left': '20px',
        'padding-right': '20px',
      },
    },
  };
}

function logosGrid(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Logos',
      container(
        head(L, [null, 'Loved by the people who use it every day', null], {
          center: true,
          max: 560,
        }) +
          `<div data-name="Logos" class="%grid%" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; margin-top: 48px; border: 1px solid ${L.line}; border-radius: ${L.radius}; overflow: hidden; background-color: ${L.line};">` +
          MARKS.map(
            (m) =>
              `<div data-name="Cell" style="display: flex; align-items: center; justify-content: center; height: 128px; background-color: ${L.page};">${mark(m)}</div>`,
          ).join('') +
          `</div>`,
        960,
      ),
    ),
    tablet: PAD.tablet,
    phone: {
      ...PAD.phone,
      grid: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
    },
  };
}

/* ---------- testimonials ---------- */

const QUOTES = [
  [
    'It’s the first tool the whole team actually wanted to use. We moved over in a week and never looked back.',
    'Maya Chen',
    'Head of Design, Northwind',
  ],
  [
    'Clear, quick and calm. It does exactly what it says, and the people behind it answer within the hour.',
    'Daniel Okafor',
    'Founder, Lumen',
  ],
  [
    'We cut our weekly busywork in half. I can’t imagine running things the old way now.',
    'Sofia Romero',
    'Operations Lead, Kestrel',
  ],
];
const person = (L, [, name, role], size = 44) =>
  `<div data-name="Person" style="display: flex; align-items: center; gap: 12px;">` +
  face(`A photo of ${name}`, size, L) +
  `<div data-name="Name and role" style="display: flex; flex-direction: column; gap: 2px;"><span style="font-size: 15px; font-weight: 600; color: ${L.heading};">${esc(name)}</span><span style="font-size: 14px; ${L.muted}">${esc(role)}</span></div>` +
  `</div>`;

function quoteOne(ctx) {
  const L = look(ctx);
  const q = QUOTES[0];
  return {
    html: section(
      'Testimonial',
      `<figure data-name="Quote" style="display: flex; flex-direction: column; align-items: center; gap: 32px; max-width: 920px; margin: 0 auto; text-align: center;">` +
        `<blockquote style="margin: 0; font-family: ${L.headFont}; font-size: clamp(26px, 3.2vw, 38px); font-weight: 500; line-height: 1.3; letter-spacing: -0.015em; color: ${L.heading}; text-wrap: balance;">“${esc(q[0])}”</blockquote>` +
        `<figcaption>${person(L, q, 52)}</figcaption>` +
        `</figure>`,
    ),
    ...PAD,
  };
}

function quoteCards(ctx) {
  const L = look(ctx);
  const stars = `<div data-name="Stars" style="display: flex; gap: 2px; color: ${L.accent};">${Array.from({ length: 5 }, () => svg('star', 16, ' fill="currentColor"')).join('')}</div>`;
  return {
    html: section(
      'Testimonials',
      container(
        head(L, ['Reviews', 'What people say', null], { center: true }) +
          `<div data-name="Quotes" class="%grid%" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; margin-top: 56px;">` +
          QUOTES.map(
            (q) =>
              `<figure data-name="Quote" style="display: flex; flex-direction: column; justify-content: space-between; gap: 28px; margin: 0; padding: 32px; border-radius: ${L.radius}; background-color: ${L.card};">` +
              `<div style="display: flex; flex-direction: column; gap: 16px;">${stars}<blockquote style="margin: 0; font-size: 17px; line-height: 1.6;">“${esc(q[0])}”</blockquote></div>` +
              `<figcaption>${person(L, q)}</figcaption></figure>`,
          ).join('') +
          `</div>`,
      ),
    ),
    tablet: {
      ...PAD.tablet,
      grid: {
        'grid-template-columns': 'minmax(0, 1fr)',
        'max-width': '560px',
        'margin-left': 'auto',
        'margin-right': 'auto',
      },
    },
    phone: {
      ...PAD.phone,
      grid: { 'grid-template-columns': 'minmax(0, 1fr)', 'margin-top': '40px' },
    },
  };
}

function quoteSplit(ctx) {
  const L = look(ctx);
  const q = QUOTES[1];
  return {
    html: section(
      'Testimonial',
      `<div data-name="Container" class="%split%" style="display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); align-items: center; gap: 72px; max-width: 1100px; margin: 0 auto;">` +
        img(
          { src: 'facet:slot', alt: `A photo of ${q[1]}` },
          `aspect-ratio: 4 / 5; border-radius: ${L.radius};`,
          'Photo',
        ) +
        `<figure data-name="Quote" style="display: flex; flex-direction: column; gap: 32px; margin: 0;">` +
        `<blockquote style="margin: 0; font-family: ${L.headFont}; font-size: clamp(24px, 2.8vw, 34px); font-weight: 500; line-height: 1.3; letter-spacing: -0.01em; color: ${L.heading};">“${esc(q[0])}”</blockquote>` +
        `<figcaption style="display: flex; flex-direction: column; gap: 4px;"><span style="font-size: 17px; font-weight: 600; color: ${L.heading};">${esc(q[1])}</span><span style="font-size: 15px; ${L.muted}">${esc(q[2])}</span></figcaption>` +
        `</figure></div>`,
    ),
    tablet: { ...PAD.tablet, split: { gap: '40px' } },
    phone: {
      ...PAD.phone,
      split: { 'grid-template-columns': 'minmax(0, 1fr)', gap: '32px' },
    },
  };
}

/* ---------- pricing ---------- */

const PLANS = [
  [
    'Starter',
    '$0',
    'For trying it out on your own.',
    ['One project', 'The basics, all of them', 'Help by email'],
    'Start for free',
  ],
  [
    'Pro',
    '$24',
    'For people who use it every day.',
    [
      'Unlimited projects',
      'Everything in Starter',
      'Your own domain',
      'Help within the hour',
    ],
    'Get Pro',
  ],
  [
    'Team',
    '$64',
    'For teams working together.',
    [
      'Up to ten people',
      'Everything in Pro',
      'Shared libraries',
      'A person to call',
    ],
    'Talk to us',
  ],
];
const plan = (
  ctx,
  L,
  [name, price, about, list, cta],
  featured = false,
  per = 'a month',
) =>
  `<div data-name="${esc(name)}" style="position: relative; display: flex; flex-direction: column; gap: 24px; padding: 32px; border: ${featured ? `2px solid ${L.accent}` : `1px solid ${L.line}`}; border-radius: ${L.radius}; background-color: ${featured ? L.card : 'transparent'};">` +
  `<div data-name="Name" style="display: flex; align-items: center; justify-content: space-between; gap: 12px;">${h3(L, name)}` +
  (featured
    ? `<span data-name="Badge" style="padding: 5px 10px; border-radius: ${L.pill}; background-color: ${L.accent}; color: ${L.onAccent}; font: 600 12px/1.2 ${FONT};">Most popular</span>`
    : '') +
  `</div>` +
  `<div data-name="Price" style="display: flex; align-items: baseline; gap: 6px;"><span style="font-family: ${L.headFont}; font-size: 48px; font-weight: 600; line-height: 1; letter-spacing: -0.03em; color: ${L.heading};">${price}</span><span style="font-size: 15px; ${L.muted}">${per}</span></div>` +
  para(L, about, 15) +
  `<div data-name="Action" style="display: flex; flex-direction: column;">${button(ctx, cta, featured ? 'primary' : 'secondary')}</div>` +
  ticks(L, list) +
  `</div>`;

function pricingThree(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Pricing',
      container(
        head(
          L,
          [
            'Pricing',
            'Simple prices, no surprises',
            'Start free, and change or cancel your plan whenever you like.',
          ],
          { center: true },
        ) +
          `<div data-name="Plans" class="%grid%" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 20px; margin-top: 64px;">` +
          PLANS.map((p, i) => plan(ctx, L, p, i === 1)).join('') +
          `</div>`,
        1120,
      ),
    ),
    tablet: {
      ...PAD.tablet,
      grid: {
        'grid-template-columns': 'minmax(0, 1fr)',
        'max-width': '520px',
        'margin-left': 'auto',
        'margin-right': 'auto',
      },
    },
    phone: {
      ...PAD.phone,
      grid: { 'grid-template-columns': 'minmax(0, 1fr)', 'margin-top': '40px' },
    },
  };
}

// What each plan costs a year, for the switch: two months free.
const YEARLY = ['$0', '$240', '$640'];
function pricingSwitch(ctx) {
  const L = look(ctx);
  const monthly = ctx.id('monthly');
  const yearly = ctx.id('yearly');
  const tab = (name, of, on) =>
    `<button type="button" role="tab" aria-selected="${on}" aria-controls="${of}" data-fil-click="show; of: ${of}" style="padding: 8px 18px; border: 0; border-radius: ${L.pill}; background-color: ${on ? L.accent : 'transparent'}; color: ${on ? L.onAccent : 'inherit'}; font: inherit; font-size: 15px; font-weight: 500; cursor: pointer;">${name}</button>`;
  const panel = (id, hidden, plans) =>
    `<div id="${id}" role="tabpanel" data-name="${hidden ? 'Yearly' : 'Monthly'}"${hidden ? ' hidden' : ''} class="%grid%" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 20px;">` +
    plans
      .map((p, i) => plan(ctx, L, p, i === 1, hidden ? 'a year' : 'a month'))
      .join('') +
    `</div>`;
  return {
    html: section(
      'Pricing',
      container(
        head(
          L,
          [
            'Pricing',
            'Pay by the month or by the year',
            'Two months free when you pay for a year.',
          ],
          { center: true },
        ) +
          `<div role="tablist" data-name="Switch" style="display: flex; justify-content: center; gap: 4px; margin: 0 0 32px;">${tab('Monthly', monthly, true)}${tab('Yearly', yearly, false)}</div>` +
          panel(monthly, false, PLANS) +
          panel(
            yearly,
            true,
            PLANS.map((p, i) => [p[0], YEARLY[i], ...p.slice(2)]),
          ),
        1120,
      ),
    ),
    tablet: {
      ...PAD.tablet,
      grid: {
        'grid-template-columns': 'minmax(0, 1fr)',
        'max-width': '520px',
        'margin-left': 'auto',
        'margin-right': 'auto',
      },
    },
    phone: {
      ...PAD.phone,
      grid: { 'grid-template-columns': 'minmax(0, 1fr)' },
    },
  };
}

/** The switch's component for a React app (`name`, what the app calls it):
    its two children, one shown at a time, in the app's look. */
const pricingSwitchCode = (
  name,
  L,
) => `import { Children, useId, useState } from 'react';

// Two sets of prices, one shown at a time: its first child and its second.
export default function ${name}({ first = 'Monthly', second = 'Yearly', children }) {
  const [on, setOn] = useState(0);
  const id = useId();
  const panels = Children.toArray(children);
  const tab = (label, i) => (
    <button
      type="button"
      role="tab"
      aria-selected={on === i}
      aria-controls={id + i}
      onClick={() => setOn(i)}
      style={{ padding: '8px 18px', border: 0, borderRadius: ${JSON.stringify(L.pill)}, backgroundColor: on === i ? ${JSON.stringify(L.accent)} : 'transparent', color: on === i ? ${JSON.stringify(L.onAccent)} : 'inherit', font: 'inherit', fontSize: 15, fontWeight: 500, cursor: 'pointer' }}
    >
      {label}
    </button>
  );
  return (
    <>
      <div role="tablist" style={{ display: 'flex', justifyContent: 'center', gap: 4, margin: '0 0 32px' }}>
        {tab(first, 0)}
        {tab(second, 1)}
      </div>
      <div id={id + 0} className="prices" role="tabpanel" hidden={on !== 0}>{panels[0]}</div>
      <div id={id + 1} className="prices" role="tabpanel" hidden={on !== 1}>{panels[1]}</div>
    </>
  );
}
`;

/** Monthly or yearly in a React app, which has no click script of Fil's: the
    same section, switched by a small component of its own. `part` says which
    tag in its html that is, what to call it, and its code. */
export function appPricingSwitch(ctx) {
  const L = look(ctx);
  const panel = (name, plans, per) =>
    `<div data-name="${name}" class="${name.toLowerCase()} %grid%" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 20px;">` +
    plans.map((p, i) => plan(ctx, L, p, i === 1, per)).join('') +
    `</div>`;
  return {
    html: section(
      'Pricing',
      container(
        head(
          L,
          [
            'Pricing',
            'Pay by the month or by the year',
            'Two months free when you pay for a year.',
          ],
          { center: true },
        ) +
          `<pricing-switch first="Monthly" second="Yearly">` +
          panel('Monthly', PLANS, 'a month') +
          panel(
            'Yearly',
            PLANS.map((p, i) => [p[0], YEARLY[i], ...p.slice(2)]),
            'a year',
          ) +
          `</pricing-switch>`,
        1120,
      ),
    ),
    tablet: {
      ...PAD.tablet,
      grid: {
        'grid-template-columns': 'minmax(0, 1fr)',
        'max-width': '520px',
        'margin-left': 'auto',
        'margin-right': 'auto',
      },
    },
    phone: {
      ...PAD.phone,
      grid: { 'grid-template-columns': 'minmax(0, 1fr)' },
    },
    part: {
      tag: 'pricing-switch',
      name: 'PricingSwitch',
      code: (name) => pricingSwitchCode(name, L),
    },
  };
}

function pricingTwo(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Pricing',
      container(
        head(L, ['Pricing', 'Pick the plan that fits', null], {
          center: true,
        }) +
          `<div data-name="Plans" class="%grid%" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 20px; margin-top: 56px;">` +
          [PLANS[0], PLANS[1]]
            .map((p, i) => plan(ctx, L, p, i === 1))
            .join('') +
          `</div>` +
          `<p data-name="Note" style="margin: 32px 0 0; font-size: 15px; text-align: center; ${L.muted}">Prices in US dollars. Pay yearly and get two months free.</p>`,
        840,
      ),
    ),
    tablet: PAD.tablet,
    phone: {
      ...PAD.phone,
      grid: { 'grid-template-columns': 'minmax(0, 1fr)', 'margin-top': '40px' },
    },
  };
}

/* ---------- numbers ---------- */

const STATS = [
  ['12k+', 'People use it every week'],
  ['98%', 'Would recommend it to a friend'],
  ['4.9', 'Average rating, from 2,000 reviews'],
  ['24 h', 'From sign-up to the first result'],
];
const stat = (L, [n, label]) =>
  `<div data-name="Number" style="display: flex; flex-direction: column; gap: 10px; padding-top: 24px; border-top: 1px solid ${L.line};">` +
  `<span style="font-family: ${L.headFont}; font-size: clamp(40px, 4.4vw, 56px); font-weight: 600; line-height: 1; letter-spacing: -0.03em; color: ${L.heading};">${esc(n)}</span>` +
  para(L, label, 15) +
  `</div>`;

function statsRow(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Numbers',
      container(
        `<div data-name="Numbers" class="%grid%" style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 32px;">${STATS.map((s) => stat(L, s)).join('')}</div>`,
      ),
      'padding-top: 80px; padding-bottom: 80px;',
    ),
    tablet: {
      ...PAD.tablet,
      grid: {
        'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
        gap: '40px 32px',
      },
    },
    phone: {
      ...PAD.phone,
      grid: {
        'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
        gap: '32px 20px',
      },
    },
  };
}

function statsSplit(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Numbers',
      `<div data-name="Container" class="%split%" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 80px; max-width: 1200px; margin: 0 auto;">` +
        head(L, [
          'In numbers',
          'Growing every day, with people like you',
          'What started as a small idea is now part of thousands of people’s week.',
        ]) +
        `<div data-name="Numbers" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 40px 32px;">${STATS.map((s) => stat(L, s)).join('')}</div>` +
        `</div>`,
    ),
    tablet: {
      ...PAD.tablet,
      split: { 'grid-template-columns': 'minmax(0, 1fr)', gap: '48px' },
    },
    phone: {
      ...PAD.phone,
      split: { 'grid-template-columns': 'minmax(0, 1fr)', gap: '40px' },
    },
  };
}

/* ---------- call to action ---------- */

function ctaBand(ctx) {
  const L = look(ctx);
  // (On the accent, the button is the page's colour.)
  const inverse = `<a href="#" data-name="Button" style="display: inline-flex; align-items: center; justify-content: center; padding: 14px 26px; border-radius: ${L.pill}; background-color: ${L.onAccent}; color: ${L.accent}; font: 600 15px/1.2 ${FONT}; text-decoration: none;">Get started</a>`;
  return {
    html: section(
      'Call to action',
      `<div data-name="Band" class="%band%" style="display: flex; flex-direction: column; align-items: center; gap: 20px; max-width: 1200px; margin: 0 auto; padding: 88px 48px; box-sizing: border-box; border-radius: ${L.radius}; background-color: ${L.accent}; color: ${L.onAccent}; text-align: center;">` +
        `<h2 style="margin: 0; ${L.h2} color: inherit; text-wrap: balance;">Ready when you are</h2>` +
        `<p style="margin: 0; max-width: 46ch; font-size: 18px; line-height: 1.6; opacity: 0.85;">Start in a minute, for free. No card needed, and you can cancel any time.</p>` +
        `<div style="margin-top: 12px;">${inverse}</div>` +
        `</div>`,
      'padding-top: 64px; padding-bottom: 64px;',
    ),
    tablet: PAD.tablet,
    phone: {
      pad: {
        'padding-top': '40px',
        'padding-bottom': '40px',
        'padding-left': '16px',
        'padding-right': '16px',
      },
      band: {
        'padding-top': '56px',
        'padding-bottom': '56px',
        'padding-left': '24px',
        'padding-right': '24px',
      },
    },
  };
}

function ctaSplit(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Call to action',
      `<div data-name="Card" class="%card%" style="display: flex; align-items: center; justify-content: space-between; gap: 40px; max-width: 1200px; margin: 0 auto; padding: 56px 64px; box-sizing: border-box; border-radius: ${L.radius}; background-color: ${L.card};">` +
        `<div data-name="Text" style="display: flex; flex-direction: column; gap: 12px; max-width: 560px;">${h2(L, 'Try it free for 14 days')}${para(L, 'Everything included, nothing to install. Bring your team along when you’re ready.', 18)}</div>` +
        `<div style="flex: none;">${buttons(ctx, [['Start free'], ['Book a demo', 'secondary']])}</div>` +
        `</div>`,
      'padding-top: 64px; padding-bottom: 64px;',
    ),
    tablet: {
      ...PAD.tablet,
      card: {
        'flex-direction': 'column',
        'align-items': 'flex-start',
        'padding-left': '40px',
        'padding-right': '40px',
      },
    },
    phone: {
      pad: {
        'padding-top': '40px',
        'padding-bottom': '40px',
        'padding-left': '16px',
        'padding-right': '16px',
      },
      card: {
        'flex-direction': 'column',
        'align-items': 'flex-start',
        gap: '28px',
        padding: '40px 24px',
      },
    },
  };
}

function ctaSignup(ctx) {
  const L = look(ctx);
  const taken = ctx.forms || [];
  let name = 'newsletter';
  for (let k = 2; taken.includes(name); k++) name = `newsletter-${k}`;
  return {
    html: section(
      'Sign up',
      `<div data-name="Content" style="display: flex; flex-direction: column; align-items: center; gap: 16px; max-width: 640px; margin: 0 auto; text-align: center;">` +
        h2(L, 'Get the news first') +
        para(
          L,
          'One short email a month: what’s new, and nothing else. Leave whenever you like.',
          18,
        ) +
        // A form (siteForms.js), as the Form block's is.
        `<form data-fil-form="${name}" data-fil-block="form" data-name="Form" aria-label="Sign up for the news" class="%form%" style="display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; width: 100%; max-width: 480px; margin-top: 16px;">` +
        `<input type="email" name="email" placeholder="you@example.com" autocomplete="email" aria-label="Email" required style="flex: 1 1 240px; min-width: 0; box-sizing: border-box; padding: 14px 18px; border: 1px solid ${L.line}; border-radius: ${L.pill}; background-color: transparent; color: inherit; font: 15px ${FONT};">` +
        `<input type="text" name="_hp" data-name="Bot trap" tabindex="-1" autocomplete="off" aria-hidden="true" style="position: absolute; left: -10000px; width: 1px; height: 1px; opacity: 0;">` +
        `<button type="submit" style="flex: none; padding: 14px 24px; border: 0; border-radius: ${L.pill}; background-color: ${L.accent}; color: ${L.onAccent}; font: 600 15px/1.2 ${FONT}; cursor: pointer;">Sign up</button>` +
        `<p data-fil-sent hidden style="flex-basis: 100%; margin: 0; padding: 14px 16px; border-radius: ${L.radiusSm}; background-color: ${TINT(8)}; font-size: 15px;">Thanks, you’re on the list.</p>` +
        `<p data-fil-error hidden style="flex-basis: 100%; margin: 0; color: #c2410c; font-size: 14px;"></p>` +
        `</form>` +
        `<p data-name="Small print" style="margin: 0; font-size: 13px; ${L.muted}">We never share your email.</p>` +
        `</div>`,
    ),
    ...PAD,
  };
}

/* ---------- team ---------- */

const PEOPLE = [
  [
    'Maya Chen',
    'Founder',
    'Started it at her kitchen table, and still answers your emails.',
  ],
  [
    'Daniel Okafor',
    'Design',
    'Makes sure everything is simple to use and good to look at.',
  ],
  [
    'Sofia Romero',
    'Engineering',
    'Keeps it quick, safe and running every hour of the day.',
  ],
  [
    'Leo Martin',
    'Support',
    'The friendly voice on the other end when you need a hand.',
  ],
];

function teamGrid(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Team',
      container(
        head(L, [
          'Our team',
          'The people behind it',
          'A small team that cares about the details, and about you.',
        ]) +
          `<div data-name="People" class="%grid%" style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 32px 20px; margin-top: 56px;">` +
          PEOPLE.map(
            ([name, role]) =>
              `<div data-name="Person" style="display: flex; flex-direction: column; gap: 4px;">` +
              img(
                { src: 'facet:slot', alt: `A photo of ${name}` },
                `aspect-ratio: 4 / 5; margin-bottom: 14px; border-radius: ${L.radius};`,
                'Photo',
              ) +
              `<span style="font-size: 17px; font-weight: 600; color: ${L.heading};">${esc(name)}</span><span style="font-size: 15px; ${L.muted}">${esc(role)}</span></div>`,
          ).join('') +
          `</div>`,
      ),
    ),
    tablet: {
      ...PAD.tablet,
      grid: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
    },
    phone: {
      ...PAD.phone,
      grid: {
        'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
        gap: '28px 16px',
        'margin-top': '40px',
      },
    },
  };
}

function teamList(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Team',
      container(
        head(L, [null, 'Meet the team', null]) +
          `<div data-name="People" class="%grid%" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 48px; margin-top: 40px;">` +
          PEOPLE.map(
            (p) =>
              `<div data-name="Person" style="display: flex; align-items: flex-start; gap: 20px; padding: 28px 0; border-top: 1px solid ${L.line};">` +
              face(`A photo of ${p[0]}`, 64, L) +
              `<div style="display: flex; flex-direction: column; gap: 4px;"><span style="font-size: 17px; font-weight: 600; color: ${L.heading};">${esc(p[0])}</span><span style="font-size: 14px; ${L.label} color: ${L.accent};">${esc(p[1])}</span><p style="margin: 6px 0 0; font-size: 15px; line-height: 1.55; ${L.muted}">${esc(p[2])}</p></div>` +
              `</div>`,
          ).join('') +
          `</div>`,
        1000,
      ),
    ),
    tablet: PAD.tablet,
    phone: {
      ...PAD.phone,
      grid: { 'grid-template-columns': 'minmax(0, 1fr)' },
    },
  };
}

/* ---------- footer ---------- */

const footLinks = (ctx) =>
  (ctx.pages?.length
    ? ctx.pages.slice(0, 4)
    : [
        { name: 'Home', href: '#top' },
        { name: 'About', href: '#about' },
        { name: 'Pricing', href: '#pricing' },
        { name: 'Contact', href: '#contact' },
      ]
  ).map((p) => [p.name, p.href]);
const linkList = (L, title, list) =>
  `<div data-name="${esc(title)}" style="display: flex; flex-direction: column; gap: 12px;">` +
  `<span style="font-size: 14px; font-weight: 600; color: ${L.heading};">${esc(title)}</span>` +
  list
    .map(
      ([name, href]) =>
        `<a href="${esc(href)}" style="color: inherit; font-size: 15px; text-decoration: none; opacity: 0.72;">${esc(name)}</a>`,
    )
    .join('') +
  `</div>`;

function footerColumns(ctx) {
  const L = look(ctx);
  const brand = ctx.brand || 'Brand';
  return {
    html: section(
      'Footer',
      container(
        `<div data-name="Top" class="%top%" style="display: flex; justify-content: space-between; gap: 48px;">` +
          `<div data-name="Brand" style="display: flex; flex-direction: column; gap: 12px; max-width: 320px;"><a href="#top" style="font-family: ${L.headFont}; font-size: 22px; font-weight: 600; color: ${L.heading}; text-decoration: none;">${esc(brand)}</a>${para(L, 'One line on what you do and who it’s for.', 15)}</div>` +
          `<div data-name="Links" class="%cols%" style="display: grid; grid-template-columns: repeat(3, minmax(120px, auto)); gap: 32px 64px;">` +
          linkList(L, 'Pages', footLinks(ctx)) +
          linkList(L, 'Company', [
            ['About', '#about'],
            ['Jobs', '#jobs'],
            ['Press', '#press'],
          ]) +
          linkList(L, 'Follow', [
            ['Instagram', 'https://instagram.com'],
            ['X', 'https://x.com'],
            ['LinkedIn', 'https://linkedin.com'],
          ]) +
          `</div></div>` +
          `<div data-name="Bottom" class="%bottom%" style="display: flex; justify-content: space-between; gap: 16px; margin-top: 64px; padding-top: 24px; border-top: 1px solid ${L.line}; font-size: 14px; ${L.muted}">` +
          `<span>© ${new Date().getFullYear()} ${esc(brand)}</span><div style="display: flex; gap: 24px;"><a href="#privacy" style="color: inherit; text-decoration: none;">Privacy</a><a href="#terms" style="color: inherit; text-decoration: none;">Terms</a></div>` +
          `</div>`,
      ),
      `padding-top: 80px; padding-bottom: 40px; border-top: 1px solid ${L.line};`,
      'footer',
    ),
    tablet: { ...PAD.tablet, top: { 'flex-direction': 'column' } },
    phone: {
      pad: {
        'padding-top': '56px',
        'padding-bottom': '32px',
        'padding-left': '20px',
        'padding-right': '20px',
      },
      top: { 'flex-direction': 'column', gap: '40px' },
      cols: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
      bottom: { 'flex-direction': 'column' },
    },
  };
}

function footerSimple(ctx) {
  const L = look(ctx);
  const brand = ctx.brand || 'Brand';
  return {
    html: section(
      'Footer',
      container(
        `<a href="#top" style="font-family: ${L.headFont}; font-size: 18px; font-weight: 600; color: ${L.heading}; text-decoration: none;">${esc(brand)}</a>` +
          `<nav data-name="Links" style="display: flex; flex-wrap: wrap; gap: 12px 28px;">${footLinks(
            ctx,
          )
            .map(
              ([name, href]) =>
                `<a href="${esc(href)}" style="color: inherit; font-size: 15px; text-decoration: none;">${esc(name)}</a>`,
            )
            .join('')}</nav>` +
          `<span style="font-size: 14px; ${L.muted}">© ${new Date().getFullYear()} ${esc(brand)}</span>`,
        1200,
        'display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 24px;',
      ).replace(
        'data-name="Container" style',
        'data-name="Container" class="%row%" style',
      ),
      `padding-top: 40px; padding-bottom: 40px; border-top: 1px solid ${L.line};`,
      'footer',
    ),
    tablet: PAD.tablet,
    phone: {
      pad: { 'padding-left': '20px', 'padding-right': '20px' },
      row: { 'flex-direction': 'column', 'align-items': 'flex-start' },
    },
  };
}

/* ---------- posts ---------- */

const POSTS = [
  [
    'How we made it twice as fast',
    'What we changed, what we measured, and the one fix that mattered most.',
    'Oct 24',
    '6 min read',
  ],
  [
    'A guide for your first week',
    'Five small steps that get you from a blank page to something you’re proud of.',
    'Oct 12',
    '4 min read',
  ],
  [
    'Notes from the people who use it',
    'We asked a hundred of you what you’d change. Here’s what you said.',
    'Sep 30',
    '8 min read',
  ],
  [
    'What’s next this autumn',
    'The three things we’re working on, and how to try them early.',
    'Sep 18',
    '3 min read',
  ],
];

function postsCards(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Posts',
      container(
        `<div data-name="Heading" class="%top%" style="display: flex; align-items: flex-end; justify-content: space-between; gap: 24px;">` +
          head(L, ['Journal', 'Latest posts', null]) +
          `<a href="#" style="display: inline-flex; align-items: center; gap: 6px; color: ${L.accent}; font-size: 15px; font-weight: 600; text-decoration: none; white-space: nowrap;">All posts${svg('arrow-right', 16)}</a>` +
          `</div>` +
          `<div data-name="Posts" class="%grid%" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 40px 24px; margin-top: 48px;">` +
          POSTS.slice(0, 3)
            .map(
              ([title, text, date, read], i) =>
                `<article data-name="Post" style="display: flex; flex-direction: column; gap: 12px;">` +
                img(
                  picture(ctx, i, title),
                  `aspect-ratio: 16 / 10; margin-bottom: 8px; border-radius: ${L.radius};`,
                ) +
                `<span data-name="Date" style="font-size: 14px; ${L.muted}">${esc(date)} · ${esc(read)}</span>` +
                `<h3 style="margin: 0; ${L.h3}"><a href="#" style="color: ${L.heading}; text-decoration: none;">${esc(title)}</a></h3>` +
                para(L, text, 15) +
                `</article>`,
            )
            .join('') +
          `</div>`,
      ),
    ),
    tablet: {
      ...PAD.tablet,
      grid: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
    },
    phone: {
      ...PAD.phone,
      top: { 'flex-direction': 'column', 'align-items': 'flex-start' },
      grid: { 'grid-template-columns': 'minmax(0, 1fr)', 'margin-top': '32px' },
    },
  };
}

function postsList(ctx) {
  const L = look(ctx);
  return {
    html: section(
      'Posts',
      container(
        head(L, ['Journal', 'From the journal', null]) +
          `<div data-name="Posts" style="display: flex; flex-direction: column; margin-top: 40px; border-bottom: 1px solid ${L.line};">` +
          POSTS.map(
            ([title, text, date]) =>
              `<a href="#" data-name="Post" class="%row%" style="display: grid; grid-template-columns: 140px minmax(0, 1fr) 24px; align-items: center; gap: 32px; padding: 28px 0; border-top: 1px solid ${L.line}; color: inherit; text-decoration: none;">` +
              `<span data-name="Date" style="font-size: 14px; ${L.muted}">${esc(date)}</span>` +
              `<span style="display: flex; flex-direction: column; gap: 6px;"><span style="${L.h3} color: ${L.heading};">${esc(title)}</span><span style="font-size: 15px; line-height: 1.55; ${L.muted}">${esc(text)}</span></span>` +
              svg('arrow-right', 20, ` style="color: ${L.accent};"`) +
              `</a>`,
          ).join('') +
          `</div>`,
        960,
      ),
    ),
    tablet: PAD.tablet,
    phone: {
      ...PAD.phone,
      row: { 'grid-template-columns': 'minmax(0, 1fr) 20px', gap: '8px 16px' },
    },
  };
}

/* ---------- the Insert panel's items ---------- */

/** Each layout's maker, by its key. */
export const SECTION_MAKERS = {
  'hero-centred': heroCentred,
  'hero-split': heroSplit,
  'hero-cover': heroCover,
  'features-columns': featuresColumns,
  'features-split': featuresSplit,
  'features-grid': featuresGrid,
  'logos-row': logosRow,
  'logos-grid': logosGrid,
  'quote-one': quoteOne,
  'quote-cards': quoteCards,
  'quote-split': quoteSplit,
  'pricing-three': pricingThree,
  'pricing-two': pricingTwo,
  'pricing-switch': pricingSwitch,
  'stats-row': statsRow,
  'stats-split': statsSplit,
  'cta-band': ctaBand,
  'cta-split': ctaSplit,
  'cta-signup': ctaSignup,
  'team-grid': teamGrid,
  'team-list': teamList,
  'footer-columns': footerColumns,
  'footer-simple': footerSimple,
  'posts-cards': postsCards,
  'posts-list': postsList,
};

/** Each kind of section: its tile in Insert, and the layouts it opens. */
export const SECTION_KINDS = SECTION_TILES.map((k) => ({
  ...k,
  layouts: k.layouts.map((l) => ({ ...l, make: SECTION_MAKERS[l.key] })),
}));
