/* Ready-made blocks for the Design tab's Insert (DesignEditor.jsx), as
   Framer's Insert has them: a menu that opens on phones, an FAQ, tabs, a
   carousel, a gallery whose pictures open full screen, a ticker, a form
   (siteForms.js), a product with its checkout link, filters for a list of
   the site's data (siteFilters.js), and embeds (YouTube, a map, Calendly, a
   Lottie animation, HTML of your own). Each is a layout of
   plain layers in the page's own look, to restyle as any other, wired with
   Fil's interactions (interactions.js: overlays, open or close, show one,
   slide, zoom) and motion (motion.js: the ticker), so it works the same in
   Design, Play, View and on the site you host.

   A block's root says which it is (data-fil-block="faq"): another goes
   after it, not into it. A block's make(ctx) gives { html, phone? }: `phone` the Phone changes it
   needs (on layers it marks with class="%name%", made design classes by
   the editor). ctx: { id(stem) an id no layer has, pages [{ name, href }],
   brand, pics [{ src, alt }], forms [the page's forms' names], lists [what a filter
   could do for the page's lists, dataBind.js filterLists] }. */
import { FILE_ACCEPT } from '../siteForms.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const TINT = (n) => `color-mix(in srgb, currentColor ${n}%, transparent)`;
const FONT = 'var(--font-body, system-ui, sans-serif)';
// Icons from the icon library (Lucide's), marked as theirs so the
// inspector swaps them for another (icons.js).
const ICON = ([name, path], size = 20, extra = '') =>
  `<svg data-fil-icon="lucide:${name}"${extra} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const MENU = [
  'menu',
  '<path d="M4 5h16"/><path d="M4 12h16"/><path d="M4 19h16"/>',
];
const CLOSE = ['x', '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'];
const PLUS = ['plus', '<path d="M5 12h14"/><path d="M12 5v14"/>'];
const LEFT = ['chevron-left', '<path d="m15 18-6-6 6-6"/>'];
const RIGHT = ['chevron-right', '<path d="m9 18 6-6-6-6"/>'];

// Pictures: the canvas's own when it has some, else spots to fill.
const picture = (ctx, i, alt) => {
  const p = ctx.pics?.length ? ctx.pics[i % ctx.pics.length] : null;
  return p ? { src: p.src, alt: p.alt || alt } : { src: 'facet:slot', alt };
};

/* ---------- the blocks ---------- */

function navigation(ctx) {
  const links = (
    ctx.pages?.length
      ? ctx.pages.slice(0, 4)
      : [
          { name: 'Work', href: '#work' },
          { name: 'About', href: '#about' },
          { name: 'Contact', href: '#contact' },
        ]
  ).map((p) => ({
    name: p.name,
    href: p.href,
  }));
  const menu = ctx.id('menu');
  const home = ctx.pages?.find((p) => p.home)?.href || '#top';
  const link = (p) =>
    `<a href="${esc(p.href)}" style="color: inherit; font-size: 15px; text-decoration: none;">${esc(p.name)}</a>`;
  const big = (p) =>
    `<a href="${esc(p.href)}" style="padding: 14px 0; border-bottom: 1px solid ${TINT(12)}; color: inherit; font-size: 22px; text-decoration: none;">${esc(p.name)}</a>`;
  return {
    html:
      `<nav data-name="Navigation" style="display: flex; align-items: center; justify-content: space-between; gap: 24px; width: 100%; padding: 20px 32px; box-sizing: border-box;">` +
      `<a href="${esc(home)}" data-name="Logo" style="color: inherit; font-size: 18px; font-weight: 700; text-decoration: none;">${esc(ctx.brand || 'Brand')}</a>` +
      `<div data-name="Links" class="%links%" style="display: flex; align-items: center; gap: 28px;">${links.map(link).join('')}</div>` +
      `<button type="button" data-name="Menu button" class="%button%" data-fil-click="open; overlay: ${menu}" aria-label="Menu" style="display: none; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px; background-color: ${TINT(8)}; color: inherit; cursor: pointer;">${ICON(MENU)}</button>` +
      `<div id="${menu}" data-fil-overlay="right" data-name="Menu" style="display: flex; flex-direction: column; width: 320px; max-width: 86vw; padding: 20px 28px; box-sizing: border-box; background-color: var(--color-bg, #ffffff); color: var(--color-text, #111111);">` +
      `<button type="button" data-fil-click="close" aria-label="Close the menu" style="display: flex; align-items: center; justify-content: center; align-self: flex-end; width: 44px; height: 44px; margin-bottom: 12px; padding: 0; border: 0; border-radius: 999px; background-color: ${TINT(8)}; color: inherit; cursor: pointer;">${ICON(CLOSE)}</button>` +
      links.map(big).join('') +
      `</div></nav>`,
    // On phones the links fold into the menu.
    phone: { links: { display: 'none' }, button: { display: 'flex' } },
  };
}

const FAQ = [
  [
    'How long does delivery take?',
    'Orders leave us within two working days and usually arrive two to four days later. You get a tracking link as soon as yours is on its way.',
  ],
  [
    'Can I change or cancel my order?',
    'Yes, until it ships. Reply to your confirmation email and we’ll change it, or refund it in full.',
  ],
  [
    'Do you ship abroad?',
    'We ship to most of Europe and North America. The cost is worked out at checkout, before you pay.',
  ],
  [
    'What if something isn’t right?',
    'Tell us within 30 days and we’ll replace it or refund you, whichever you prefer. No forms, just an email.',
  ],
];
function faq() {
  const item = ([q, a], i) =>
    `<details data-name="Question"${i === 0 ? ' open' : ''} style="border-bottom: 1px solid ${TINT(15)};">` +
    `<summary data-fil-click="toggle" style="display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 20px 0; cursor: pointer; list-style: none;">` +
    `<span style="font-size: 18px; font-weight: 600; line-height: 1.35;">${esc(q)}</span>${ICON(PLUS, 20, ' data-fil-turn="45" style="flex: none;"')}</summary>` +
    `<p style="margin: 0; padding: 0 40px 22px 0; max-width: 62ch; font-size: 16px; line-height: 1.6; opacity: 0.75;">${esc(a)}</p>` +
    `</details>`;
  return {
    html: `<div data-name="FAQ" data-fil-block="faq" style="display: flex; flex-direction: column; width: 100%; max-width: 760px; border-top: 1px solid ${TINT(15)};">${FAQ.map(item).join('')}</div>`,
  };
}

const TABS = [
  [
    'Overview',
    'Made in small batches',
    'Every batch is made by hand, tried, and packed the week it ships, so what reaches you is fresh.',
  ],
  [
    'Details',
    'What’s inside',
    'Each one says exactly what’s in it and where it comes from, with nothing added you can’t pronounce.',
  ],
  [
    'Delivery',
    'Free over $40',
    'Orders leave within two working days. Delivery is free over $40, and every parcel can be tracked.',
  ],
];
function tabs(ctx) {
  const ids = TABS.map(([name]) => ctx.id('tab-' + name.toLowerCase()));
  const on = `padding: 10px 18px; border: 0; border-radius: 999px; background-color: var(--color-accent, #111111); color: var(--color-on-accent, var(--color-bg, #ffffff)); font: 600 15px/1 ${FONT}; cursor: pointer;`;
  const off = `padding: 10px 18px; border: 0; border-radius: 999px; background-color: ${TINT(8)}; color: inherit; font: 600 15px/1 ${FONT}; cursor: pointer;`;
  return {
    html:
      `<div data-name="Tabs" data-fil-block="tabs" style="display: flex; flex-direction: column; gap: 24px; width: 100%; max-width: 880px;">` +
      `<div role="tablist" data-name="Tab bar" style="display: flex; flex-wrap: wrap; gap: 8px;">` +
      TABS.map(
        ([name], i) =>
          `<button type="button" role="tab" aria-selected="${i === 0}" aria-controls="${ids[i]}" data-fil-click="show; of: ${ids[i]}" style="${i === 0 ? on : off}">${esc(name)}</button>`,
      ).join('') +
      `</div><div data-name="Panels">` +
      TABS.map(
        ([name, title, body], i) =>
          `<div id="${ids[i]}" role="tabpanel" data-name="${esc(name)}"${i ? ' hidden' : ''} style="padding: 32px; border-radius: 16px; background-color: ${TINT(6)};">` +
          `<h3 style="margin: 0 0 10px; font-size: 24px; line-height: 1.2;">${esc(title)}</h3>` +
          `<p style="margin: 0; max-width: 56ch; font-size: 16px; line-height: 1.6; opacity: 0.75;">${esc(body)}</p></div>`,
      ).join('') +
      `</div></div>`,
  };
}

function carousel(ctx) {
  const row = ctx.id('carousel');
  const cards = [
    'First card',
    'Second card',
    'Third card',
    'Fourth card',
    'Fifth card',
  ].map((name, i) => {
    const p = picture(ctx, i, name);
    return (
      `<figure data-name="Card" style="display: flex; flex: 0 0 min(80%, 340px); flex-direction: column; gap: 12px; margin: 0; scroll-snap-align: start;">` +
      `<img src="${esc(p.src)}" alt="${esc(p.alt)}" style="display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 14px;">` +
      `<figcaption style="font-size: 16px; font-weight: 600;">${esc(name)}</figcaption></figure>`
    );
  });
  const arrow = (to, label, path) =>
    `<button type="button" aria-label="${label}" data-fil-click="slide; of: ${row}; to: ${to}" style="display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: 1px solid ${TINT(20)}; border-radius: 999px; background-color: transparent; color: inherit; cursor: pointer;">${ICON(path)}</button>`;
  return {
    html:
      `<div data-name="Carousel" data-fil-block="carousel" style="display: flex; flex-direction: column; gap: 16px; width: 100%;">` +
      `<div id="${row}" data-name="Cards" style="display: flex; gap: 16px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none;">${cards.join('')}</div>` +
      `<div data-name="Arrows" style="display: flex; justify-content: flex-end; gap: 8px;">${arrow('prev', 'Previous', LEFT)}${arrow('next', 'Next', RIGHT)}</div>` +
      `</div>`,
  };
}

function gallery(ctx) {
  const pics = Array.from({ length: 6 }, (_, i) =>
    picture(ctx, i, 'A picture for the gallery'),
  );
  return {
    html:
      `<div data-name="Gallery" data-fil-block="gallery" class="%grid%" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; width: 100%;">` +
      pics
        .map(
          (p) =>
            `<img src="${esc(p.src)}" alt="${esc(p.alt)}" data-fil-click="zoom" style="display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 12px;">`,
        )
        .join('') +
      `</div>`,
    phone: { grid: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' } },
  };
}

const NAMES = [
  'Northwind',
  'Lumen',
  'Fieldnote',
  'Arcadia',
  'Kestrel',
  'Halcyon',
];
function ticker() {
  const fade =
    'linear-gradient(90deg, transparent, #000000 12%, #000000 88%, transparent)';
  return {
    html:
      `<div data-name="Ticker" data-fil-block="ticker" style="width: 100%; padding: 24px 0; overflow: hidden; -webkit-mask-image: ${fade}; mask-image: ${fade};">` +
      `<div data-name="Track" data-fil-loop="ticker" style="display: flex; align-items: center; gap: 56px; width: max-content;">` +
      NAMES.map(
        (n) =>
          `<span style="font-size: 24px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; opacity: 0.55;">${n}</span>`,
      ).join('') +
      `</div></div>`,
  };
}

/* ---------- a table, a countdown, before and after, the way around ---------- */

function table() {
  const rows = [
    ['Plan', 'People', 'Storage', 'Price'],
    ['Starter', '1', '10 GB', '$0'],
    ['Pro', '5', '100 GB', '$24'],
    ['Team', '25', '1 TB', '$64'],
  ];
  const cell = (tag, v, i, head) =>
    `<${tag} style="padding: 12px 16px; text-align: ${i ? 'right' : 'left'}; border-bottom: 1px solid ${TINT(head ? 25 : 12)}; font-weight: ${head ? 600 : 400}; white-space: nowrap;">${esc(v)}</${tag}>`;
  return {
    html:
      `<div data-name="Table" data-fil-block="table" style="width: 100%; overflow-x: auto;">` +
      `<table style="width: 100%; border-collapse: collapse; font-size: 15px;">` +
      `<thead><tr>${rows[0].map((v, i) => cell('th', v, i, true)).join('')}</tr></thead>` +
      `<tbody>${rows
        .slice(1)
        .map((r) => `<tr>${r.map((v, i) => cell('td', v, i)).join('')}</tr>`)
        .join('')}</tbody>` +
      `</table></div>`,
  };
}

/** When a countdown ends, from what was typed, as an ISO time; null when it
    can't be read or has gone. */
export function countdownEnd(input, now = Date.now()) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const t = Date.parse(
    /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00` : raw.replace(' ', 'T'),
  );
  return Number.isFinite(t) && t > now ? new Date(t).toISOString() : null;
}
/** What's left until `end` (ms from now): days, hours, minutes, seconds. */
export function countdownLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return {
    d: Math.floor(s / 86400),
    h: Math.floor(s / 3600) % 24,
    m: Math.floor(s / 60) % 60,
    s: s % 60,
  };
}
function countdown(ctx, input) {
  const end = countdownEnd(input);
  if (!end)
    return { error: 'Type a date still to come, such as 2027-01-31 18:00.' };
  const left = countdownLeft(Date.parse(end) - Date.now());
  const two = (n) => String(n).padStart(2, '0');
  const unit = (k, label, v) =>
    `<div data-name="${label}" style="display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 64px;">` +
    `<span data-fil-cd="${k}" style="font-size: 40px; line-height: 1; font-weight: 600; font-variant-numeric: tabular-nums;">${v}</span>` +
    `<span style="font-size: 13px; opacity: 0.65;">${label}</span></div>`;
  return {
    html:
      `<div data-name="Countdown" data-fil-block="countdown" data-fil-countdown="${esc(end)}" style="display: flex; flex-wrap: wrap; justify-content: center; gap: 16px; width: 100%;">` +
      unit('d', 'Days', left.d) +
      unit('h', 'Hours', two(left.h)) +
      unit('m', 'Minutes', two(left.m)) +
      unit('s', 'Seconds', two(left.s)) +
      `</div>`,
  };
}

function compare(ctx) {
  const before = picture(ctx, 0, 'Before');
  const after = picture(ctx, 1, 'After');
  const fill =
    'position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover;';
  return {
    html:
      `<div data-name="Before and after" data-fil-block="compare" data-fil-compare style="position: relative; width: 100%; max-width: 880px; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 16px; --at: 50%;">` +
      `<img src="${esc(after.src)}" alt="${esc(after.alt)}" data-name="After" style="${fill}">` +
      `<img src="${esc(before.src)}" alt="${esc(before.alt)}" data-name="Before" style="${fill} clip-path: inset(0 calc(100% - var(--at)) 0 0);">` +
      `<span data-name="Line" style="position: absolute; top: 0; bottom: 0; left: var(--at); width: 2px; margin-left: -1px; background-color: #ffffff; pointer-events: none;"></span>` +
      `<input type="range" min="0" max="100" value="50" aria-label="Before and after" style="position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: ew-resize;">` +
      `</div>`,
  };
}

function contents(ctx) {
  const list = ctx.headings || [];
  if (!list.length)
    return {
      error:
        'This page has no headings to list yet. Give its sections an H2 first.',
    };
  return {
    html:
      `<nav data-name="On this page" data-fil-block="contents" aria-label="On this page" style="display: flex; flex-direction: column; gap: 10px; width: 100%; max-width: 320px; font-size: 15px;">` +
      `<b style="font-size: 13px; font-weight: 600; opacity: 0.65;">On this page</b>` +
      list
        .map(
          (h) =>
            `<a href="#${esc(h.id)}" style="color: inherit; text-decoration: none;">${esc(h.text)}</a>`,
        )
        .join('') +
      `</nav>`,
    ids: list.filter((h) => h.fresh).map((h) => [h.el, h.id]),
  };
}

function breadcrumbs(ctx) {
  const home = ctx.pages?.find((p) => p.home);
  const here = ctx.pageName || 'This page';
  const sep = `<li aria-hidden="true" style="opacity: 0.4;">/</li>`;
  return {
    html:
      `<nav data-name="Breadcrumbs" data-fil-block="breadcrumbs" aria-label="Breadcrumb" style="width: 100%; font-size: 14px;">` +
      `<ol style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; padding: 0; list-style: none;">` +
      `<li><a href="${esc(home?.href || '#top')}" style="color: inherit; opacity: 0.7; text-decoration: none;">${esc(home?.name || 'Home')}</a></li>` +
      sep +
      `<li aria-current="page" style="font-weight: 500;">${esc(here)}</li>` +
      `</ol></nav>`,
  };
}

/* ---------- the form ---------- */

// A field's look: the Input item's (DesignEditor.jsx HTML_ITEMS).
const FIELD = `width: 100%; box-sizing: border-box; padding: 12px 14px; border: 1px solid ${TINT(25)}; border-radius: 10px; background-color: transparent; color: inherit; font: 15px ${FONT};`;

/** The kinds of field a form takes, as the inspector offers them. */
export const FIELD_KINDS = {
  text: {
    label: 'Text',
    icon: 'type',
    tag: 'input',
    type: 'text',
    ph: 'Your answer',
  },
  email: {
    label: 'Email',
    icon: 'mail',
    tag: 'input',
    type: 'email',
    ph: 'you@example.com',
    auto: 'email',
  },
  phone: {
    label: 'Phone',
    icon: 'smartphone',
    tag: 'input',
    type: 'tel',
    ph: '+1 555 0100',
    auto: 'tel',
  },
  number: {
    label: 'Number',
    icon: 'hash',
    tag: 'input',
    type: 'number',
    ph: '0',
  },
  date: { label: 'Date', icon: 'calendar', tag: 'input', type: 'date' },
  long: {
    label: 'Long text',
    icon: 'pilcrow',
    tag: 'textarea',
    ph: 'Write as much as you like',
  },
  choice: { label: 'Choice', icon: 'list', tag: 'select' },
  check: {
    label: 'Checkbox',
    icon: 'check-sq',
    tag: 'input',
    type: 'checkbox',
  },
  radio: { label: 'One of a few', icon: 'list-checks', tag: 'radio' },
  file: {
    label: 'File',
    icon: 'upload',
    tag: 'input',
    type: 'file',
    accept: FILE_ACCEPT,
  },
};
const TYPE_KIND = {
  file: 'file',
  text: 'text',
  email: 'email',
  tel: 'phone',
  number: 'number',
  date: 'date',
  checkbox: 'check',
  radio: 'radio',
};

/** A field's name for what it's called (`label`), as answers are kept,
    unlike the names in `taken`. */
export function fieldName(label, taken = []) {
  const s =
    String(label || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'field';
  let n = s;
  for (let k = 2; taken.includes(n); k++) n = `${s}-${k}`;
  return n;
}

/** A field of kind `kind`: its label around its control, as the form block
    and the inspector's Add make them. */
export function fieldHtml(
  kind,
  {
    label = FIELD_KINDS[kind]?.label || 'Field',
    name = fieldName(label),
    required = false,
    options = ['First choice', 'Second choice'],
  } = {},
) {
  const k = FIELD_KINDS[kind] || FIELD_KINDS.text;
  const req = required ? ' required' : '';
  if (kind === 'radio')
    return (
      `<fieldset data-name="${esc(label)}" style="display: flex; flex-direction: column; gap: 8px; min-width: 0; margin: 0; padding: 0; border: 0;">` +
      `<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500;">${esc(label)}</legend>` +
      (options.length ? options : ['First choice', 'Second choice'])
        .map(
          (o, i) =>
            `<label style="display: flex; align-items: center; gap: 10px; font-size: 15px;"><input type="radio" name="${esc(name)}" value="${esc(o)}"${req && !i ? ' required' : ''} style="width: 18px; height: 18px; margin: 0; accent-color: currentColor;"><span>${esc(o)}</span></label>`,
        )
        .join('') +
      `</fieldset>`
    );
  if (kind === 'check')
    return (
      `<label data-name="${esc(label)}" style="display: flex; align-items: center; gap: 10px; font-size: 15px;">` +
      `<input type="checkbox" name="${esc(name)}" value="yes"${req} style="width: 18px; height: 18px; margin: 0; accent-color: var(--color-accent, currentColor);">` +
      `<span>${esc(label)}</span></label>`
    );
  const control =
    k.tag === 'textarea'
      ? `<textarea name="${esc(name)}" rows="4" placeholder="${esc(k.ph)}"${req} style="${FIELD} resize: vertical;"></textarea>`
      : k.tag === 'select'
        ? `<select name="${esc(name)}"${req} style="${FIELD}"><option value="">Choose one</option>${options.map((o) => `<option>${esc(o)}</option>`).join('')}</select>`
        : `<input type="${k.type}" name="${esc(name)}"${k.auto ? ` autocomplete="${k.auto}"` : ''}${k.ph ? ` placeholder="${esc(k.ph)}"` : ''}${k.accept ? ` accept="${esc(k.accept)}"` : ''}${req} style="${FIELD}">`;
  return `<label data-name="${esc(label)}" style="display: flex; flex-direction: column; gap: 6px;"><span style="font-size: 14px; font-weight: 600;">${esc(label)}</span>${control}</label>`;
}

/** The kind of field control `el` is. */
export function kindOf(el) {
  const tag = el?.localName;
  if (tag === 'textarea') return 'long';
  if (tag === 'select') return 'choice';
  return (
    TYPE_KIND[(el?.getAttribute('type') || 'text').toLowerCase()] || 'text'
  );
}

/** The fields of form `form` (a DOM element) people fill in, in order:
    [{ row (its label, or the control), control, name, label, kind,
    required, options }]. A form's own fields (named "_…", a bot trap) and
    its buttons aren't among them. */
export function formFields(form) {
  const out = [];
  const radios = new Set();
  for (const c of form.querySelectorAll(
    'input[name], textarea[name], select[name]',
  )) {
    const name = c.getAttribute('name');
    const type = (c.getAttribute('type') || '').toLowerCase();
    if (
      !name ||
      name.startsWith('_') ||
      /^(submit|button|reset|image|hidden|password)$/.test(type)
    )
      continue;
    // A group of radios is one field: their fieldset, when they have one.
    if (type === 'radio') {
      if (radios.has(name)) continue;
      radios.add(name);
      const group = c.closest('fieldset');
      if (!group || !form.contains(group)) continue;
      const all = [...group.querySelectorAll('input[type="radio"]')].filter(
        (x) => x.getAttribute('name') === name,
      );
      out.push({
        row: group,
        control: c,
        name,
        label: String(group.querySelector('legend')?.textContent || name)
          .replace(/\s+/g, ' ')
          .trim(),
        kind: 'radio',
        required: all.some((x) => x.hasAttribute('required')),
        options: all.map((x) => x.getAttribute('value') || '').filter(Boolean),
      });
      continue;
    }
    const row =
      c.closest('label') && form.contains(c.closest('label'))
        ? c.closest('label')
        : c;
    const words =
      row === c
        ? ''
        : [...row.querySelectorAll('span')]
            .map((x) => x.textContent)
            .join(' ') || row.textContent;
    out.push({
      row,
      control: c,
      name,
      label: String(
        words ||
          c.getAttribute('aria-label') ||
          c.getAttribute('placeholder') ||
          name,
      )
        .replace(/\s+/g, ' ')
        .trim(),
      kind: kindOf(c),
      required: c.hasAttribute('required'),
      options:
        c.localName === 'select'
          ? [...c.querySelectorAll('option')]
              .filter((o) => o.getAttribute('value') !== '')
              .map((o) => o.textContent.trim())
          : null,
    });
  }
  return out;
}

function form(ctx) {
  const taken = ctx.forms || [];
  let name = 'contact';
  for (let k = 2; taken.includes(name); k++) name = `contact-${k}`;
  return {
    html:
      `<form data-fil-form="${name}" data-fil-block="form" data-name="Form" style="display: flex; flex-direction: column; gap: 16px; width: 100%; max-width: 520px;">` +
      fieldHtml('text', {
        label: 'Name',
        name: 'name',
        required: true,
      }).replace(
        'placeholder="Your answer"',
        'placeholder="Your name" autocomplete="name"',
      ) +
      fieldHtml('email', { label: 'Email', name: 'email', required: true }) +
      fieldHtml('long', { label: 'Message', name: 'message' }).replace(
        'Write as much as you like',
        'What’s on your mind?',
      ) +
      // A trap for bots: out of sight, it's left empty by people (siteForms.js).
      `<input type="text" name="_hp" data-name="Bot trap" tabindex="-1" autocomplete="off" aria-hidden="true" style="position: absolute; left: -10000px; width: 1px; height: 1px; opacity: 0;">` +
      `<button type="submit" style="align-self: flex-start; padding: 14px 24px; border: 0; border-radius: 999px; background-color: var(--color-accent, #111111); color: var(--color-on-accent, var(--color-bg, #ffffff)); font: 600 15px/1 ${FONT}; cursor: pointer;">Send</button>` +
      `<p data-fil-sent hidden style="margin: 0; padding: 14px 16px; border-radius: 12px; background-color: ${TINT(8)}; font-size: 15px;">Thanks, it’s on its way. We’ll be in touch soon.</p>` +
      `<p data-fil-error hidden style="margin: 0; color: #c2410c; font-size: 14px;"></p>` +
      `</form>`,
  };
}

/* ---------- embeds ---------- */

const YT_ID = /^[\w-]{11}$/;
const seconds = (t) => {
  const s = String(t || '').trim();
  if (/^\d+$/.test(s)) return +s;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(s);
  return m && (m[1] || m[2] || m[3])
    ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)
    : 0;
};
const asUrl = (s) => {
  const t = String(s || '').trim();
  if (!t) return null;
  try {
    return new URL(/^[a-z][\w+.-]*:/i.test(t) ? t : 'https://' + t);
  } catch {
    return null;
  }
};

/** A YouTube or Vimeo link as the address its player embeds from, or null. */
export function videoEmbed(input) {
  const t = String(input || '').trim();
  if (YT_ID.test(t)) return `https://www.youtube-nocookie.com/embed/${t}`;
  const u = asUrl(t);
  if (!u) return null;
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (/^youtube(-nocookie)?\.com$/.test(host)) {
    const m = /^\/(?:embed|shorts|live|v)\/([\w-]{11})/.exec(u.pathname);
    id = m ? m[1] : u.searchParams.get('v');
  } else if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = /\/(?:video\/)?(\d{5,})(?:\/([\da-f]{6,}))?/.exec(u.pathname);
    return m
      ? `https://player.vimeo.com/video/${m[1]}${m[2] ? `?h=${m[2]}` : ''}`
      : null;
  }
  if (!id || !YT_ID.test(id)) return null;
  const q = new URLSearchParams();
  const start = seconds(u.searchParams.get('t') || u.searchParams.get('start'));
  if (start) q.set('start', String(start));
  const list = u.searchParams.get('list');
  if (list && /^[\w-]{10,64}$/.test(list)) q.set('list', list);
  return `https://www.youtube-nocookie.com/embed/${id}${q.size ? '?' + q : ''}`;
}

/** A place, an address or a Google Maps link as the map's address, or
    null. A Maps share link (maps.app.goo.gl) can't be read here. */
export function mapEmbed(input) {
  const t = String(input || '')
    .trim()
    .slice(0, 300);
  if (!t) return null;
  const u = /^(https?:\/\/|www\.|maps\.|google\.)/i.test(t) ? asUrl(t) : null;
  if (!u)
    return `https://www.google.com/maps?q=${encodeURIComponent(t)}&output=embed`;
  if (!/(^|\.)google\.[a-z.]+$/.test(u.hostname) || !/^\/maps/.test(u.pathname))
    return null;
  if (/^\/maps\/embed/.test(u.pathname))
    return 'https://www.google.com' + u.pathname + u.search;
  let q = u.searchParams.get('q') || u.searchParams.get('query');
  const place = /\/maps\/(?:place|search)\/([^/@]+)/.exec(u.pathname);
  if (!q && place) q = decodeURIComponent(place[1].replace(/\+/g, ' '));
  const at = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u.pathname);
  if (!q && at) q = `${at[1]},${at[2]}`;
  return q
    ? `https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed`
    : null;
}

/** A Calendly link as its booking page's embed address, or null. */
export function calendlyEmbed(input) {
  const u = asUrl(input);
  if (
    !u ||
    !/^(www\.)?calendly\.com$/.test(u.hostname) ||
    u.pathname.length < 2
  )
    return null;
  return `https://calendly.com${u.pathname.replace(/\/+$/, '')}?embed_type=Inline&hide_gdpr_banner=1`;
}

export const EMBED_HTML_MAX = 60000;

/* A Lottie animation by its JSON link (LottieFiles' Share › Lottie JSON,
   or any https .json), played in a frame of its own by lottie-web, round
   and round. */
export const LOTTIE_PLAYER =
  'https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js';
/** Lottie link `input` as its address, or null. */
export function lottieLink(input) {
  const u = asUrl(input);
  return u &&
    u.protocol === 'https:' &&
    !u.username &&
    !u.password &&
    /\.json$/i.test(u.pathname)
    ? u.href
    : null;
}
/** The page that plays Lottie animation `url`. */
export function lottiePage(url) {
  const path = JSON.stringify(url).replace(/</g, '\\u003c');
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}#a{width:100%;height:100%}</style></head>' +
    `<body><div id="a"></div><script src="${LOTTIE_PLAYER}"></script>` +
    `<script>lottie.loadAnimation({ container: document.getElementById('a'), renderer: 'svg', loop: true, autoplay: true, path: ${path} });</script></body></html>`
  );
}

/** What an embed's field shows for its layer's attributes ({ src,
    srcdoc }): the link as people share it. */
export function embedInput(kind, { src = '', srcdoc = '' } = {}) {
  if (kind === 'html') return srcdoc || '';
  if (kind === 'lottie') {
    const m = /path: ("(?:[^"\\]|\\.)*")/.exec(srcdoc || '');
    try {
      return m ? JSON.parse(m[1]) : '';
    } catch {
      return '';
    }
  }
  const u = asUrl(src);
  if (!u) return '';
  if (kind === 'youtube') {
    const v = /player\.vimeo\.com\/video\/(\d+)/.exec(src);
    if (v) return `https://vimeo.com/${v[1]}`;
    const id = /\/embed\/([\w-]{11})/.exec(u.pathname)?.[1];
    if (!id) return src;
    const start = u.searchParams.get('start');
    return `https://youtu.be/${id}${start ? `?t=${start}` : ''}`;
  }
  if (kind === 'map') return u.searchParams.get('q') || src;
  if (kind === 'calendly') return `https://calendly.com${u.pathname}`;
  return src;
}

/** The attributes an embed takes for what was typed in its field ({ src }
    or { srcdoc }), or { error }. */
export function embedAttrs(kind, input) {
  const t = String(input ?? '').trim();
  if (!t) return { error: EMBEDS[kind]?.empty || 'Paste a link first.' };
  if (kind === 'html')
    return t.length > EMBED_HTML_MAX
      ? { error: 'That’s too much HTML for one embed.' }
      : { srcdoc: t };
  if (kind === 'lottie') {
    const url = lottieLink(t);
    return url ? { srcdoc: lottiePage(url) } : { error: EMBEDS.lottie.bad };
  }
  const src =
    kind === 'youtube'
      ? videoEmbed(t)
      : kind === 'map'
        ? mapEmbed(t)
        : kind === 'calendly'
          ? calendlyEmbed(t)
          : null;
  return src
    ? { src }
    : { error: EMBEDS[kind]?.bad || 'That link can’t be embedded.' };
}

/** Each embed: what its Insert asks for, and its layer. */
export const EMBEDS = {
  youtube: {
    label: 'YouTube',
    ask: 'A YouTube or Vimeo link',
    ph: 'https://youtu.be/…',
    empty: 'Paste a YouTube or Vimeo link first.',
    bad: 'That isn’t a YouTube or Vimeo video’s link.',
    title: 'Video',
    tag: (a) =>
      `<iframe data-fil-embed="youtube" src="${esc(a.src)}" title="Video" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen style="display: block; width: 100%; max-width: 720px; aspect-ratio: 16 / 9; border: 0; border-radius: 12px;"></iframe>`,
  },
  map: {
    label: 'Map',
    ask: 'A place, an address or a Google Maps link',
    ph: 'Borough Market, London',
    empty: 'Type a place or an address first.',
    bad: 'That Maps link can’t be read. Type the place’s name or address instead.',
    title: 'Map',
    tag: (a) =>
      `<iframe data-fil-embed="map" src="${esc(a.src)}" title="Map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" style="display: block; width: 100%; max-width: 720px; aspect-ratio: 4 / 3; border: 0; border-radius: 12px;"></iframe>`,
  },
  calendly: {
    label: 'Calendly',
    ask: 'Your Calendly link',
    ph: 'https://calendly.com/you/30min',
    empty: 'Paste your Calendly link first.',
    bad: 'That isn’t a Calendly link (calendly.com/…).',
    title: 'Book a time',
    tag: (a) =>
      `<iframe data-fil-embed="calendly" src="${esc(a.src)}" title="Book a time" loading="lazy" style="display: block; width: 100%; max-width: 1000px; height: 720px; border: 0;"></iframe>`,
  },
  lottie: {
    label: 'Lottie',
    ask: 'A Lottie animation’s JSON link: on LottieFiles, Share › Lottie JSON',
    ph: 'https://lottie.host/…/animation.json',
    empty: 'Paste a Lottie JSON link first.',
    bad: 'That isn’t a Lottie JSON link: it starts with https:// and ends in .json.',
    title: 'Animation',
    tag: (a) =>
      `<iframe data-fil-embed="lottie" srcdoc="${esc(a.srcdoc)}" title="Animation" loading="lazy" style="display: block; width: 320px; max-width: 100%; aspect-ratio: 1; border: 0;"></iframe>`,
  },
  html: {
    label: 'HTML',
    ask: 'HTML to embed: a widget’s code, scripts and all',
    ph: '<div>…</div>',
    empty: 'Paste some HTML first.',
    title: 'Embed',
    area: true,
    tag: (a) =>
      `<iframe data-fil-embed="html" srcdoc="${esc(a.srcdoc)}" title="Embed" style="display: block; width: 100%; height: 400px; border: 0;"></iframe>`,
  },
};

/** The kind of embed iframe `attrs` ({ 'data-fil-embed', src }) is, or null. */
export function embedKind(attrs = {}) {
  const k = attrs['data-fil-embed'];
  if (EMBEDS[k]) return k;
  const src = String(attrs.src || '');
  if (/youtube(-nocookie)?\.com\/embed|player\.vimeo\.com/.test(src))
    return 'youtube';
  if (/google\.[a-z.]+\/maps/.test(src)) return 'map';
  if (/calendly\.com\//.test(src)) return 'calendly';
  return null;
}

/* A product to sell (docs: Sell with a checkout link): its picture, name,
   price, a line about it and Buy, which opens the checkout link it's given
   (a Stripe Payment Link, Lemon Squeezy, Gumroad, Shopify, PayPal or
   Paddle): the payment is theirs. */
export const CHECKOUTS = [
  [/(^|\.)buy\.stripe\.com$|(^|\.)checkout\.stripe\.com$/, 'Stripe'],
  [/(^|\.)lemonsqueezy\.com$/, 'Lemon Squeezy'],
  [/(^|\.)gumroad\.com$/, 'Gumroad'],
  [/(^|\.)myshopify\.com$|(^|\.)shop\.app$/, 'Shopify'],
  [/(^|\.)paypal\.com$|(^|\.)paypal\.me$/, 'PayPal'],
  [/(^|\.)paddle\.com$|(^|\.)paddle\.link$/, 'Paddle'],
];
/** Checkout link `raw` as Buy goes to: { href, by } (by: the shop it's at,
    or null for another), or { error }. */
export function checkoutLink(raw) {
  let u;
  try {
    u = new URL(String(raw || '').trim());
  } catch {
    return { error: 'Paste the whole link, starting with https://' };
  }
  if (u.protocol !== 'https:' || u.username || u.password)
    return { error: 'A checkout link starts with https://' };
  return {
    href: u.href,
    by: CHECKOUTS.find(([re]) => re.test(u.hostname))?.[1] || null,
  };
}
function product(ctx, input) {
  const link = checkoutLink(input);
  if (link.error) return { error: link.error };
  const pic = picture(ctx, 0, 'The product');
  return {
    html:
      `<article data-name="Product" data-fil-block="product" data-fil-product style="display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 360px; font-family: ${FONT};">` +
      `<img data-fil-product-image src="${esc(pic.src)}" alt="${esc(pic.alt)}" style="display: block; width: 100%; aspect-ratio: 4 / 5; object-fit: cover; border-radius: 16px;">` +
      `<div data-name="Name and price" style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px;">` +
      `<h3 data-fil-product-name style="margin: 0; font-size: 20px; font-weight: 600; line-height: 1.3;">The product</h3>` +
      `<span data-fil-price data-currency="USD" style="flex: none; font-size: 18px; font-weight: 600;">$28</span>` +
      `</div>` +
      `<p style="margin: 0; font-size: 15px; line-height: 1.55; opacity: 0.7;">A line about it: what it is, and who it’s for.</p>` +
      `<a data-fil-buy href="${esc(link.href)}" rel="noopener" style="display: block; padding: 14px 20px; border-radius: 999px; background: var(--color-accent, #111111); color: var(--color-on-accent, var(--color-bg, #ffffff)); font: 600 15px/1 ${FONT}; text-align: center; text-decoration: none;">Buy now</a>` +
      `</article>`,
  };
}

/* Filters for a list of the site's data (siteFilters.js): choices from
   one of its fields (a topic, a kind, tags), a sort and a search box, put
   just before the list. Its choices are that field's values, kept in step
   with the data; the chosen one has the look the first has, in trade.
   ctx.lists says what each of the page's lists could have (dataBind.js
   filterLists), the one to filter first. */
function filter(ctx) {
  const l = ctx.lists?.[0];
  if (!l)
    return {
      error:
        'Show a list of your site’s data on this page first (Repeat for each…), then add its filter.',
    };
  const choice = l.choices[0] || null;
  const on = `padding: 8px 16px; border: 1px solid transparent; border-radius: 999px; background-color: var(--color-accent, #111111); color: var(--color-on-accent, var(--color-bg, #ffffff)); font: 500 14px/1.2 ${FONT}; cursor: pointer;`;
  const off = `padding: 8px 16px; border: 1px solid ${TINT(18)}; border-radius: 999px; background-color: transparent; color: inherit; font: 500 14px/1.2 ${FONT}; cursor: pointer;`;
  const field = `height: 40px; padding: 0 14px; border: 1px solid ${TINT(18)}; border-radius: 999px; background-color: transparent; color: inherit; font: 14px/1.2 ${FONT};`;
  const chip = (value, label, pressed) =>
    `<button type="button" data-fil-filter-value="${esc(value)}" aria-pressed="${pressed}" style="${pressed ? on : off}">${esc(label)}</button>`;
  return {
    html:
      `<form data-name="Filter" data-fil-block="filter" data-fil-filter="${esc(l.key)}" role="search" aria-label="${esc('Filter ' + l.name)}" style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; width: 100%; margin: 0 0 32px;">` +
      (choice
        ? `<div data-name="${esc(choice.label)}" data-fil-filter-field="${esc(choice.path)}" role="group" aria-label="${esc(choice.label)}" style="display: flex; flex-wrap: wrap; gap: 8px;">` +
          chip('', 'All', true) +
          choice.values.map((v) => chip(v, v, false)).join('') +
          `</div>`
        : '') +
      `<div data-name="Sort and search" class="%tools%" style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px;">` +
      (l.sorts.length
        ? `<select data-name="Sort" data-fil-filter-sort aria-label="Sort" style="${field}"><option value="">Sort by</option>${l.sorts.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select>`
        : '') +
      `<input type="search" data-name="Search" data-fil-filter-search placeholder="${esc('Search ' + l.name)}" aria-label="${esc('Search ' + l.name)}" autocomplete="off" class="%search%" style="${field} width: 220px;">` +
      `</div>` +
      `<p data-name="Nothing matches" data-fil-filter-none hidden style="flex-basis: 100%; margin: 0; font-family: ${FONT}; font-size: 15px; opacity: 0.7;">${esc('No ' + l.name + ' match. Try another choice.')}</p>` +
      `</form>`,
    // On phones the search fills the row.
    phone: { tools: { width: '100%' }, search: { flex: '1', width: 'auto' } },
    // Its list's entries carry the values it reads (data-fil-v).
    values: {
      list: l.list,
      paths: [
        ...(choice ? [choice.path] : []),
        ...l.sorts.map((o) => o.value.replace(/^-/, '')),
      ],
    },
  };
}

/* ---------- for React apps ---------- */

/** The blocks that work in a React app as they are, with no script of Fil's:
    an FAQ opens by itself as <details> does, its clicks taken out. */
/** An overlay a button opens, for a React app: the browser's own popover, so
    no script of Fil's. Esc and a click outside close it. */
function appOverlay() {
  const id = 'overlay-' + Math.random().toString(36).slice(2, 7);
  const button =
    'padding: 12px 20px; border: 0; border-radius: 999px; background: var(--color-accent, #111); color: var(--color-on-accent, #fff); font: inherit; cursor: pointer;';
  return {
    html:
      `<div data-name="Overlay" style="display: inline-block;">` +
      `<button type="button" popovertarget="${id}" style="${button}">Open</button>` +
      `<div id="${id}" popover="auto" data-name="Overlay" style="width: min(480px, 90vw); padding: 32px; border: 0; border-radius: 16px; box-shadow: 0 24px 80px rgba(0, 0, 0, 0.25);">` +
      `<h3 style="margin: 0 0 8px; font-size: 24px;">Overlay</h3>` +
      `<p style="margin: 0 0 16px;">Put anything in it: a form, a video, a menu.</p>` +
      `<button type="button" popovertarget="${id}" popovertargetaction="hide" style="${button}">Close</button>` +
      `</div></div>`,
  };
}

export const APP_BLOCKS = [
  {
    key: 'faq',
    group: 'Blocks',
    label: 'FAQ',
    icon: 'grid-rows',
    tip: 'FAQ',
    make: (ctx) => ({
      html: faq(ctx).html.replace(/\sdata-fil-click="[^"]*"/g, ''),
    }),
  },
  {
    key: 'table',
    group: 'Blocks',
    label: 'Table',
    icon: 'grid-rows',
    tip: 'Table',
    make: table,
  },
  {
    key: 'breadcrumbs',
    group: 'Blocks',
    label: 'Breadcrumbs',
    icon: 'chev-r',
    tip: 'Breadcrumbs',
    make: breadcrumbs,
  },
  {
    key: 'overlay',
    group: 'Blocks',
    label: 'Overlay',
    icon: 'frame',
    tip: 'Overlay',
    make: appOverlay,
  },
];

/* ---------- the Insert panel's items ---------- */

export const BLOCK_ITEMS = [
  {
    key: 'navigation',
    group: 'Blocks',
    label: 'Menu',
    icon: 'menu',
    tip: 'Navigation',
    place: 'top',
    make: navigation,
  },
  {
    key: 'faq',
    group: 'Blocks',
    label: 'FAQ',
    icon: 'grid-rows',
    tip: 'FAQ',
    make: faq,
  },
  {
    key: 'tabs',
    group: 'Blocks',
    label: 'Tabs',
    icon: 'grid-cols',
    tip: 'Tabs',
    make: tabs,
  },
  {
    key: 'carousel',
    group: 'Blocks',
    label: 'Carousel',
    icon: 'slides',
    tip: 'Carousel',
    make: carousel,
  },
  {
    key: 'gallery',
    group: 'Blocks',
    label: 'Gallery',
    icon: 'expand',
    tip: 'Gallery',
    make: gallery,
  },
  {
    key: 'ticker',
    group: 'Blocks',
    label: 'Ticker',
    icon: 'loop',
    tip: 'Ticker',
    make: ticker,
  },
  {
    key: 'form',
    group: 'Blocks',
    label: 'Form',
    icon: 'list-checks',
    tip: 'Form',
    make: form,
  },
  {
    key: 'filter',
    group: 'Blocks',
    label: 'Filter',
    icon: 'sliders',
    tip: 'List filter',
    make: filter,
  },
  {
    key: 'product',
    group: 'Blocks',
    label: 'Product',
    icon: 'tag',
    tip: 'Product',
    ask: {
      label:
        'Its checkout link: a Stripe Payment Link, or one from Lemon Squeezy, Gumroad, Shopify, PayPal or Paddle.',
      ph: 'https://buy.stripe.com/…',
    },
    make: product,
  },
  {
    key: 'table',
    group: 'Blocks',
    label: 'Table',
    icon: 'grid-rows',
    tip: 'Table',
    make: table,
  },
  {
    key: 'countdown',
    group: 'Blocks',
    label: 'Countdown',
    icon: 'clock',
    tip: 'Countdown',
    ask: {
      label: 'When it ends: a date still to come.',
      ph: '2027-01-31 18:00',
    },
    make: countdown,
  },
  {
    key: 'compare',
    group: 'Blocks',
    label: 'Before and after',
    icon: 'grid-cols',
    tip: 'Compare',
    make: compare,
  },
  {
    key: 'contents',
    group: 'Blocks',
    label: 'On this page',
    icon: 'list',
    tip: 'Contents',
    make: contents,
  },
  {
    key: 'breadcrumbs',
    group: 'Blocks',
    label: 'Breadcrumbs',
    icon: 'chev-r',
    tip: 'Breadcrumbs',
    make: breadcrumbs,
  },
  ...[
    ['youtube', 'play'],
    ['map', 'map'],
    ['calendly', 'calendar'],
    ['lottie', 'spline'],
    ['html', 'code'],
  ].map(([kind, icon]) => ({
    key: 'embed-' + kind,
    group: 'Embeds',
    label: EMBEDS[kind].label,
    icon,
    tip: EMBEDS[kind].label,
    embed: kind,
    ask: {
      label: EMBEDS[kind].ask,
      ph: EMBEDS[kind].ph,
      area: !!EMBEDS[kind].area,
    },
    make: (ctx, input) => {
      const a = embedAttrs(kind, input);
      return a.error ? { error: a.error } : { html: EMBEDS[kind].tag(a) };
    },
  })),
];
