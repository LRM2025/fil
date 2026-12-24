/* Slides templates: whole decks to start from, as Figma Slides offers
   them, each written for one job (a pitch, a quarterly review, a lesson)
   and laid out in one of the themes (decks.js THEMES). A template is an
   outline, a layout and its words a slide, so its slides can also be
   added to a deck in another theme, laid out in that one. Pictures are
   Fil's own, drawn by scripts/draw-art.mjs and served with the app
   (public/art).

   Plain data and functions, for the browser and the server alike. */

import * as D from './decks.js';
import { REFERENCE_TEMPLATES } from './deck/referenceTemplates.js';

export const TEMPLATE_GROUPS = [
  { id: 'featured', name: 'Featured' },
  { id: 'pitch', name: 'Pitch and sales' },
  { id: 'business', name: 'Business' },
  { id: 'product', name: 'Product' },
  { id: 'team', name: 'Team' },
  { id: 'education', name: 'Education' },
  { id: 'creative', name: 'Creative' },
];

// One keyboard, Halden 75, drawn nine ways for the featured three.
const A = (n) => `/art/${n}.webp`;

export const TEMPLATES = [
  {
    id: 'launch-film',
    name: 'Launch film',
    group: 'featured',
    about:
      'A product launch told like a film: dark pictures in rounded frames, light type, the name huge.',
    theme: 'film',
    title: 'Halden 75 · Launch',
    slides: [
      [
        'cover',
        {
          label: 'Halden',
          title: 'Built for the\nquiet hours',
          subtitle: 'A keyboard for the work you do after dark.',
          caption: 'Watch the film  →',
          image: A('halden-film'),
          items: [
            {
              title: 'Hear it type',
              text: 'Gasket-mounted, foam-damped',
              image: A('halden-desk'),
            },
          ],
          notes:
            'Open on the picture and let the room go quiet before you say a word.',
        },
      ],
      [
        'statement',
        {
          label: 'Why we made it',
          title:
            'Most keyboards are loud about being fast. We wanted one that stays out of the way.',
          notes: 'This is the whole idea. Say it slowly.',
        },
      ],
      [
        'image',
        {
          label: 'The keyboard',
          title: 'One block of aluminium,\nmachined to the line.',
          image: A('halden-ridge'),
        },
      ],
      [
        'split',
        {
          label: 'Sound',
          title: 'Tuned until it sounds right.',
          body: 'A gasket mount, two layers of foam and lubed switches turn every press into a soft, low thock.',
          image: A('halden-press'),
        },
      ],
      [
        'metrics',
        {
          label: 'In numbers',
          title: 'Small things, done well',
          items: [
            {
              value: '84',
              title: 'Keys',
              text: 'A 75% layout with a whole row of function keys.',
            },
            {
              value: '3',
              title: 'Devices',
              text: 'A laptop, a desktop and a tablet, a key apart.',
            },
            {
              value: '9 mo',
              title: 'On one charge',
              text: 'With the backlight off.',
            },
          ],
        },
      ],
      [
        'image',
        {
          label: 'After dark',
          title: 'Lit amber, never blue.',
          image: A('halden-raking'),
        },
      ],
      [
        'quote',
        {
          quote: 'The first keyboard I forgot I was using.',
          by: 'Early tester, novelist',
        },
      ],
      [
        'closing',
        {
          label: 'Halden',
          title: 'Pre-order today.',
          subtitle: 'Ships in spring. halden.example',
        },
      ],
    ],
  },
  {
    id: 'spec-sheet',
    name: 'Spec sheet',
    group: 'featured',
    about:
      'How a product is made, from drawing to real: its parts as figures, a spec table, a test and the plan.',
    theme: 'blueprint',
    title: 'Halden 75 · Spec sheet',
    slides: [
      [
        'cover',
        {
          label: 'Halden 75 · Gasket-mount keyboard',
          title: '**Drawn first.**\nThen machined.',
          subtitle:
            'The case, the gasket and all 84 keys start as a drawing. This is how a sketch becomes a keyboard you can hold.',
          image: A('halden-blueprint'),
          caption: 'Drawing / Real',
          notes:
            'Point at the line in the middle: left of it is the drawing, right of it the keyboard it became.',
        },
      ],
      [
        'cards',
        {
          label: 'The parts',
          title: 'Four layers, one sound',
          items: [
            {
              title: 'Case',
              text: 'One block of 6063 aluminium, machined and bead-blasted.',
            },
            {
              title: 'Gasket',
              text: 'Silicone strips that let the plate float.',
            },
            {
              title: 'Plate',
              text: 'Polycarbonate, with just enough give under each key.',
            },
            {
              title: 'Foam',
              text: 'Two layers that take the hollow out of the sound.',
            },
          ],
        },
      ],
      [
        'split',
        {
          label: 'Drawing',
          title: 'Drawn at full size',
          body: 'Every key, screw and edge is drawn to a tenth of a millimetre before a single block is cut.',
          image: A('halden-drawing'),
          caption: 'Isometric view, 1:1',
        },
      ],
      [
        'image',
        {
          label: 'Real',
          title: 'And made to match it',
          image: A('halden-studio'),
          caption: 'Fig. 03 — Halden 75, silver',
        },
      ],
      [
        'table',
        {
          label: 'Specifications',
          title: 'What’s inside',
          columns: ['', 'Halden 75', 'Halden 75 Pro'],
          rows: [
            ['Case', 'Aluminium', 'Aluminium, brass weight'],
            ['Switches', 'Linear, lubed', 'Linear or tactile'],
            ['Connection', 'USB-C, Bluetooth', 'USB-C, Bluetooth, 2.4 GHz'],
            ['Battery', '6 months', '9 months'],
            ['Weight', '1.4 kg', '1.9 kg'],
          ],
        },
      ],
      [
        'chart',
        {
          label: 'Sound test',
          title: 'Quieter on every key we measured',
          chart: {
            type: 'bar',
            labels: ['Space', 'Enter', 'Letters', 'Shift'],
            series: [
              { name: 'Typical keyboard', values: [62, 58, 55, 57] },
              { name: 'Halden 75', values: [48, 45, 43, 44] },
            ],
            suffix: ' dB',
          },
        },
      ],
      [
        'timeline',
        {
          label: 'From drawing to desk',
          title: 'Twelve weeks',
          items: [
            {
              label: 'Week 1',
              title: 'Drawing',
              text: 'Every part drawn to size.',
            },
            {
              label: 'Week 4',
              title: 'Prototype',
              text: 'The first case, cut and tested.',
            },
            {
              label: 'Week 8',
              title: 'Tuning',
              text: 'Foam and switches, by ear.',
            },
            {
              label: 'Week 12',
              title: 'Shipping',
              text: 'Packed and on its way.',
            },
          ],
        },
      ],
      [
        'closing',
        {
          label: 'Pre-order · $189',
          title: '**Ready when you are.**\nShips in spring.',
          subtitle:
            'Every Halden 75 is drawn, machined and tuned the same way.',
        },
      ],
    ],
  },
  {
    id: 'feature-tour',
    name: 'Feature tour',
    group: 'featured',
    about:
      'A product’s features as keycap tiles on warm black, its numbers on a spec strip.',
    theme: 'keycap',
    title: 'Halden 75 · Feature tour',
    slides: [
      [
        'cover',
        {
          label: 'Halden 75',
          title: 'Every key,\ntuned by ear.',
          subtitle:
            'Halden 75 is tuned for sound, from the gasket to the foam. Swap any switch, pair three devices and type for months on one charge.',
          image: A('halden-desk'),
          items: [
            { title: 'Soft, gasket-mounted keys' },
            { title: 'Swap any switch' },
          ],
          specs: [
            '75% layout',
            'Gasket mount',
            'Hot-swap, 5-pin',
            'USB-C · 2.4 GHz · BT',
          ],
          notes:
            'Start with the sound: if you can, type a sentence before you speak.',
        },
      ],
      [
        'cards',
        {
          label: 'Features',
          title: 'Three things you’ll notice',
          items: [
            {
              title: 'A soft landing',
              text: 'Every press lands on silicone, not steel.',
            },
            {
              title: 'Any switch you like',
              text: 'Pull one out and push another in. No solder.',
              image: A('halden-press'),
            },
            {
              title: 'Three devices',
              text: 'Laptop, desktop and tablet, one key apart.',
            },
          ],
        },
      ],
      [
        'statement',
        {
          label: 'Sound',
          title: 'Tuned for sound, from the gasket to the foam.',
        },
      ],
      ['image', { title: 'Made for long nights.', image: A('halden-night') }],
      [
        'metrics',
        {
          label: 'Specs',
          title: 'The numbers',
          items: [
            {
              value: '75%',
              title: 'Layout',
              text: '84 keys, the function row too.',
            },
            { value: '5-pin', title: 'Hot-swap', text: 'Any MX-style switch.' },
            {
              value: '9 mo',
              title: 'Battery',
              text: 'On one charge, backlight off.',
            },
            {
              value: '3',
              title: 'Devices',
              text: 'USB-C, 2.4 GHz and Bluetooth.',
            },
          ],
        },
      ],
      [
        'split',
        {
          label: 'Finish',
          title: 'Copper keys, cream caps.',
          body: 'A graphite case, cream keycaps and three copper keys you’ll reach for first.',
          image: A('halden-raking'),
        },
      ],
      [
        'closing',
        {
          label: 'Pre-order',
          title: 'Type on it\nthis spring.',
          subtitle: 'Halden 75 · from $189',
        },
      ],
    ],
  },
  ...REFERENCE_TEMPLATES,
];
export const TEMPLATE_BY_ID = Object.fromEntries(
  TEMPLATES.map((t) => [t.id, t]),
);

/** Template `id`'s slides in deck `deck` (its theme), with ids unlike
    any in `taken`. */
export function templateSlides(id, deck, taken = D.idsOf(deck)) {
  const tp = TEMPLATE_BY_ID[id];
  if (!tp) return [];
  if (tp.sample)
    return D.newDeck(deck.theme).slides.map((s) => D.copySlide(s, taken));
  return tp.slides.map(([layout, c]) => {
    const s = D.makeSlide(deck, layout, c, taken);
    if (c.notes) s.notes = c.notes;
    return s;
  });
}
/** A new deck from template `id`, in its theme. */
export function templateDeck(id) {
  const tp = TEMPLATE_BY_ID[id] || TEMPLATE_BY_ID['launch-film'];
  if (tp.sample) return D.newDeck(tp.theme);
  const deck = {
    title: tp.title || tp.name,
    ...D.themeLook(tp.theme),
    slides: [],
  };
  deck.slides = templateSlides(tp.id, deck, new Set());
  return deck;
}
