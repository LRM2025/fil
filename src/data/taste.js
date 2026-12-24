/* The choices Fil's taste picker offers before a site is made
   (src/backend/taste.js, TastePicker.jsx), one design decision at a time: type,
   then colour, then the hero's layout, then motion. Each option is data: what
   it is, what it tells the page run (`spec`), and tags saying what it goes
   with. What's offered next is ranked by the tags of what was picked (and the
   brief's words), so an editorial serif leads to warm paper palettes and calm
   motion, a technical grotesk to cool, denser layouts. The design samples
   library can add options here later, tagged the same way.

   Tags (weights, 1 unless said): editorial, technical, warm, cool, calm,
   energetic, playful, serious, refined, bold, minimal, natural, luxe,
   friendly, dense, airy, light, dark, hand. OPPOSITES pull an option down
   when the picks lean the other way.

   Type uses fonts on Fil's list (src/data/fonts.js), never the defaults
   that make a page look like a template (Inter, DM Sans, Space Grotesk,
   Instrument Serif, JetBrains Mono…). */

export const TASTE_STEPS = ['type', 'colour', 'layout', 'motion'];
export const STEP_NAMES = {
  type: 'Type',
  colour: 'Colour',
  layout: 'Layout',
  motion: 'Motion',
};

export const TAGS = [
  'editorial',
  'technical',
  'warm',
  'cool',
  'calm',
  'energetic',
  'playful',
  'serious',
  'refined',
  'bold',
  'minimal',
  'natural',
  'luxe',
  'friendly',
  'dense',
  'airy',
  'light',
  'dark',
  'hand',
];
export const OPPOSITES = [
  ['warm', 'cool'],
  ['calm', 'energetic'],
  ['playful', 'serious'],
  ['dense', 'airy'],
  ['light', 'dark'],
  ['minimal', 'bold'],
];

/** Tags from words: 'editorial warm:0.5' is { editorial: 1, warm: 0.5 }. */
const T = (s) =>
  Object.fromEntries(
    s
      .split(/\s+/)
      .filter(Boolean)
      .map((w) =>
        w.includes(':') ? [w.split(':')[0], Number(w.split(':')[1])] : [w, 1],
      ),
  );

/* Type: a heading face and a body face, how headings are set (weight,
   tracking, line height, case) and the corners that suit them. */
const type = (
  id,
  name,
  head,
  body,
  { weight, track, lh = 1.02, upper = false, radius = 8 },
  tags,
  spec,
) => ({
  id,
  name,
  head,
  body,
  weight,
  track,
  lh,
  upper,
  radius,
  tags: T(tags),
  spec,
});

export const TYPE = [
  type(
    'newsreader-work',
    'Editorial',
    'Newsreader',
    'Work Sans',
    { weight: 500, track: '-0.025em', lh: 1.02, radius: 2 },
    'editorial:2 warm calm serious refined:0.5 airy:0.5',
    'an editorial serif, set large with tight tracking, over a plain grotesk',
  ),
  type(
    'archivo',
    'Swiss grotesk',
    'Archivo',
    'Archivo',
    { weight: 640, track: '-0.035em', lh: 0.98, radius: 0 },
    'technical:2 bold cool dense minimal:0.5',
    'one strict grotesk throughout, headings heavy and tight',
  ),
  type(
    'fraunces-figtree',
    'Soft serif',
    'Fraunces',
    'Figtree',
    { weight: 560, track: '-0.03em', lh: 1.0, radius: 999 },
    'warm:2 friendly:1.5 natural playful:0.5',
    'a soft, warm serif for headings over a friendly sans',
  ),
  type(
    'cormorant-manrope',
    'Couture',
    'Cormorant Garamond',
    'Manrope',
    { weight: 500, track: '-0.01em', lh: 1.0, radius: 0 },
    'luxe:2 refined:2 airy calm dark:0.5',
    'a fine high-contrast Garamond, light and large, over a quiet sans',
  ),
  type(
    'plex-mono',
    'Engineered',
    'IBM Plex Mono',
    'IBM Plex Sans',
    { weight: 500, track: '-0.03em', lh: 1.04, radius: 4 },
    'technical:2 cool dense serious:0.5',
    'a monospace for headings in sentence case (never capitals) over its sans',
  ),
  type(
    'bricolage-instrument',
    'Friendly grotesk',
    'Bricolage Grotesque',
    'Instrument Sans',
    { weight: 640, track: '-0.045em', lh: 0.98, radius: 14 },
    'playful:1.5 bold friendly warm:0.5 hand:0.5',
    'a quirky grotesk with character for headings over a clean sans',
  ),
  type(
    'unbounded-outfit',
    'Wide display',
    'Unbounded',
    'Outfit',
    { weight: 600, track: '-0.03em', lh: 1.02, radius: 16 },
    'bold:2 energetic:1.5 playful',
    'a wide display face for headings over a round geometric sans',
  ),
  type(
    'anton-archivo',
    'Poster',
    'Anton',
    'Archivo',
    { weight: 400, track: '0em', lh: 0.92, upper: true, radius: 0 },
    'bold:2 energetic:2 dense',
    'a condensed poster face in capitals for headings only, over a grotesk',
  ),
  type(
    'source-plex',
    'Scholarly',
    'Source Serif 4',
    'IBM Plex Sans',
    { weight: 600, track: '-0.02em', lh: 1.06, radius: 6 },
    'serious:2 editorial:1.5 calm technical:0.5',
    'a sturdy reading serif for headings over a precise sans',
  ),
  type(
    'geist',
    'Product',
    'Geist',
    'Geist',
    { weight: 560, track: '-0.045em', lh: 1.0, radius: 10 },
    'minimal:2 technical cool',
    'one neutral modern sans throughout, headings medium and tight',
  ),
  type(
    'baskerville-instrument',
    'Bookish',
    'Libre Baskerville',
    'Instrument Sans',
    { weight: 400, track: '-0.02em', lh: 1.1, radius: 4 },
    'editorial warm refined calm',
    'a bookish Baskerville for headings over a clean sans',
  ),
  type(
    'garamond',
    'Literary',
    'EB Garamond',
    'EB Garamond',
    { weight: 500, track: '-0.015em', lh: 1.04, radius: 0 },
    'editorial:2 calm:1.5 refined warm',
    'one classic Garamond throughout, headings and body',
  ),
  type(
    'syne-instrument',
    'Avant',
    'Syne',
    'Instrument Sans',
    { weight: 700, track: '-0.03em', lh: 0.96, radius: 0 },
    'bold:1.5 playful energetic:0.5 refined:0.5 dark:0.5',
    'an avant-garde display grotesk for headings over a clean sans',
  ),
  type(
    'funnel',
    'Clean modern',
    'Funnel Display',
    'Funnel Sans',
    { weight: 600, track: '-0.045em', lh: 1.0, radius: 12 },
    'friendly:1.5 minimal cool:0.5 airy:0.5',
    'a clean modern display sans with its text cut for the body',
  ),
];

/* Colour: a page's roles, as the design system's tokens name them
   (--color-bg, -surface, -text, -heading, -muted, -accent, -on-accent,
   -border). Several are Design's looks (looks.js). */
const pal = (
  id,
  name,
  [bg, surface, text, muted, accent, onAccent, border],
  tags,
) => ({
  id,
  name,
  colours: {
    bg,
    surface,
    text,
    heading: text,
    muted,
    accent,
    onAccent,
    border,
  },
  dark: /\bdark\b/.test(tags),
  tags: T(tags),
});

export const PALETTES = [
  pal(
    'paper',
    'Paper and ink',
    [
      '#faf7f2',
      '#ffffff',
      '#1c1b19',
      '#6b665e',
      '#1c1b19',
      '#faf7f2',
      '#e6e0d6',
    ],
    'light warm editorial calm minimal:0.5',
  ),
  pal(
    'editorial',
    'Newsprint',
    [
      '#f7f5f0',
      '#ffffff',
      '#15120e',
      '#66615a',
      '#9b2c1f',
      '#ffffff',
      '#e4dfd5',
    ],
    'light editorial:2 warm serious',
  ),
  pal(
    'sand',
    'Sand',
    [
      '#efe6d8',
      '#f7f1e7',
      '#2a2118',
      '#6e6152',
      '#2a2118',
      '#efe6d8',
      '#dccfbb',
    ],
    'light warm:2 calm natural luxe:0.5',
  ),
  pal(
    'clay',
    'Clay',
    [
      '#f6ece2',
      '#fdf7f1',
      '#33211a',
      '#75594c',
      '#a94a23',
      '#ffffff',
      '#e8d6c6',
    ],
    'light warm:2 natural friendly',
  ),
  pal(
    'forest',
    'Forest',
    [
      '#f2f4ec',
      '#fbfcf7',
      '#1e2a20',
      '#5d6b5f',
      '#2f5d3a',
      '#ffffff',
      '#d9dfcf',
    ],
    'light natural:2 calm warm:0.5',
  ),
  pal(
    'butter',
    'Butter',
    [
      '#fff8e1',
      '#fffdf3',
      '#2d2610',
      '#6f6538',
      '#7a5f00',
      '#ffffff',
      '#f0e4b8',
    ],
    'light warm playful friendly',
  ),
  pal(
    'rose',
    'Rose',
    [
      '#fdf3f4',
      '#ffffff',
      '#33171c',
      '#7d5a61',
      '#b3264a',
      '#ffffff',
      '#f1d9dd',
    ],
    'light warm refined friendly:0.5',
  ),
  pal(
    'citrus',
    'Citrus',
    [
      '#fffaf0',
      '#ffffff',
      '#1b1a17',
      '#5f5a50',
      '#c2410c',
      '#ffffff',
      '#efe5d2',
    ],
    'light playful:1.5 energetic warm bold:0.5',
  ),
  pal(
    'poster-red',
    'Poster red',
    [
      '#f2ede4',
      '#faf7f1',
      '#121212',
      '#55524c',
      '#c8102e',
      '#ffffff',
      '#ddd5c7',
    ],
    'light bold:2 energetic warm:0.5',
  ),
  pal(
    'swiss',
    'Swiss',
    [
      '#ffffff',
      '#f4f4f4',
      '#111111',
      '#5c5c5c',
      '#d10512',
      '#ffffff',
      '#e2e2e2',
    ],
    'light bold technical cool minimal:0.5',
  ),
  pal(
    'lab',
    'Lab notes',
    [
      '#f5f5f0',
      '#ffffff',
      '#141414',
      '#5f5f58',
      '#2442d6',
      '#ffffff',
      '#dcdcd2',
    ],
    'light technical:2 cool serious:0.5',
  ),
  pal(
    'ocean',
    'Ocean',
    [
      '#f1f7fa',
      '#ffffff',
      '#0e2a3a',
      '#4e6a7a',
      '#0b6e99',
      '#ffffff',
      '#d5e4ec',
    ],
    'light cool:2 calm friendly',
  ),
  pal(
    'mint',
    'Mint',
    [
      '#eefaf5',
      '#ffffff',
      '#0f2a22',
      '#4f6e63',
      '#0a7a5a',
      '#ffffff',
      '#cfeade',
    ],
    'light cool friendly natural:0.5',
  ),
  pal(
    'midnight',
    'Midnight',
    [
      '#0f1218',
      '#171c25',
      '#eef1f6',
      '#9aa4b2',
      '#7aa7ff',
      '#0b1020',
      '#2a3240',
    ],
    'dark:2 cool technical',
  ),
  pal(
    'signal',
    'Signal',
    [
      '#0b0b0c',
      '#151517',
      '#f4f4f5',
      '#a1a1aa',
      '#d4ff3f',
      '#0b0b0c',
      '#27272a',
    ],
    'dark:2 technical energetic bold',
  ),
  pal(
    'graphite',
    'Graphite',
    [
      '#16171a',
      '#202226',
      '#f2f2f3',
      '#a0a3a9',
      '#f5f5f5',
      '#16171a',
      '#33363c',
    ],
    'dark:2 minimal cool:0.5 serious',
  ),
  pal(
    'pine',
    'Pine',
    [
      '#0f1a15',
      '#16241d',
      '#e8efe9',
      '#9db2a5',
      '#c6e3a6',
      '#0f1a15',
      '#24382d',
    ],
    'dark:2 natural calm luxe:0.5',
  ),
  pal(
    'plum',
    'Plum',
    [
      '#1c1421',
      '#271c2e',
      '#f4edf6',
      '#b3a3bb',
      '#d9a6f2',
      '#1c1421',
      '#3b2c45',
    ],
    'dark:2 luxe refined',
  ),
  pal(
    'ember',
    'Ember',
    [
      '#1f1512',
      '#2b1e19',
      '#f6ebe3',
      '#bda99b',
      '#ee8a5a',
      '#1f1512',
      '#44322a',
    ],
    'dark:2 warm:1.5 luxe',
  ),
];

/* Layout: the hero's pattern, as a small page restyled by the picks
   (tasteDoc.js draws each), and what it means for the sections after. */
const lay = (id, name, note, tags, spec) => ({
  id,
  name,
  note,
  tags: T(tags),
  spec,
});

export const LAYOUTS = [
  lay(
    'split',
    'Split',
    'Words left, picture right',
    'technical friendly calm:0.5',
    'a split hero: the headline, its paragraph and the buttons on the left half, one large picture filling the right half, both the same height. The sections after it keep a two-column rhythm, words beside pictures, alternating sides',
  ),
  lay(
    'centred',
    'Centred',
    'One statement, centred',
    'calm minimal friendly airy',
    'a centred hero: the headline and its paragraph centred in a narrow measure with the buttons under them, then a row of three pictures below. The sections after it are centred too, with generous space between them',
  ),
  lay(
    'masthead',
    'Masthead',
    'A headline across the page',
    'editorial:2 serious refined',
    'an editorial masthead: the headline enormous and full width under the navigation, a thin rule under it, then the paragraph, a picture and a short list in three columns. The sections after it use the same columns and rules, like a magazine',
  ),
  lay(
    'bento',
    'Bento',
    'A grid of tiles',
    'technical:2 dense cool',
    'a bento hero: the headline and paragraph top left, beside a grid of five tiles of different sizes (cards on the surface colour, one on the accent) showing what it offers. The sections after it are dense grids of cards with small headings',
  ),
  lay(
    'full-bleed',
    'Full bleed',
    'A picture behind the words',
    'luxe bold dark:0.5 airy:0.5',
    'a full-bleed hero: one picture filling the first screen edge to edge, darkened at the bottom, with the headline and buttons over it, bottom left. The sections after it alternate full-width pictures with calm text',
  ),
  lay(
    'index',
    'Index',
    'A list, numbered',
    'minimal:1.5 refined technical:0.5 dense',
    'an index hero: a modest headline and paragraph side by side, then a numbered list of rows (a name, a detail, a year or price) divided by hairlines. The sections after it are lists and tables rather than cards',
  ),
  lay(
    'poster',
    'Poster',
    'Type as the picture',
    'bold:2 energetic:2 playful',
    'a poster hero: the headline set huge, filling the width over several lines, with a band of key facts in the accent colour under it. The sections after it are big, graphic blocks of colour and type',
  ),
  lay(
    'offset',
    'Offset',
    'Narrow words, tall picture',
    'editorial luxe airy:1.5 calm',
    'an offset hero: a narrow column of words on the left, the headline at its foot, and a tall picture set off-centre on the right with a caption. The sections after it are asymmetric, with lots of space',
  ),
];

/* Motion: a stance for the whole site, as Fil's motion attributes
   (src/backend/motion.js) on the hero's parts: its headline (`head`), the
   paragraph (`sub`), buttons (`cta`), picture (`pic`), a grid or list's
   items (`items`), a small accent shape (`accent`) and a ticker band
   (`band`). The picker plays each on the picks so far. */
const mot = (id, name, note, attrs, tags, spec) => ({
  id,
  name,
  note,
  attrs,
  tags: T(tags),
  spec,
});

export const MOTIONS = [
  mot(
    'still',
    'Still',
    'Nothing moves but hovers',
    { cta: 'data-fil-press="push"', items: '' },
    'calm:2 serious minimal technical:0.5',
    'still: no entrances, scroll effects or loops; only hover and press states (data-fil-hover="lift" on cards, data-fil-press="push" on buttons)',
  ),
  mot(
    'gentle',
    'Gentle',
    'Slow fades as it comes into view',
    {
      head: 'data-fil-appear="fade; duration: 1.1"',
      sub: 'data-fil-appear="slide-up; y: 16; duration: 1; delay: 0.25"',
      cta: 'data-fil-appear="fade; duration: 0.9; delay: 0.45"',
      pic: 'data-fil-appear="fade; duration: 1.4; delay: 0.2"',
      items: 'data-fil-appear="fade; duration: 1; stagger: 0.12; delay: 0.5"',
    },
    'calm:2 editorial warm refined',
    'gentle: content fades and rises a little as it comes into view (data-fil-appear="slide-up; y: 16; duration: 1", lists with stagger: 0.12), slowly, with hover lifts on cards and nothing looping',
  ),
  mot(
    'crisp',
    'Crisp',
    'Quick, short slides',
    {
      head: 'data-fil-appear="slide-up; y: 18; duration: 0.45"',
      sub: 'data-fil-appear="slide-up; y: 14; duration: 0.45; delay: 0.08"',
      cta: 'data-fil-appear="slide-up; y: 10; duration: 0.4; delay: 0.16"',
      pic: 'data-fil-appear="scale-up; duration: 0.5; delay: 0.1"',
      items:
        'data-fil-appear="slide-up; y: 12; duration: 0.4; stagger: 0.05; delay: 0.2"',
    },
    'technical:2 cool dense energetic:0.5',
    'crisp: short, quick entrances (data-fil-appear="slide-up; y: 14; duration: 0.45", grids with stagger: 0.05), precise hover and press states, no loops',
  ),
  mot(
    'words',
    'Word by word',
    'The headline arrives in words',
    {
      head: 'data-fil-words="words; stagger: 0.07"',
      sub: 'data-fil-appear="fade; duration: 0.9; delay: 0.55"',
      cta: 'data-fil-appear="fade; delay: 0.75"',
      pic: 'data-fil-appear="fade; duration: 1.2; delay: 0.3"',
    },
    'editorial:1.5 refined warm:0.5 calm:0.5',
    'word by word: each section heading arrives a word at a time (data-fil-words="words; stagger: 0.07"), the rest fades in after it; hover lifts on cards, no loops',
  ),
  mot(
    'lines',
    'Lines rise',
    'Headlines rise out of a mask',
    {
      head: 'data-fil-words="lines; duration: 1.1; stagger: 0.12"',
      sub: 'data-fil-appear="fade; duration: 1; delay: 0.6"',
      cta: 'data-fil-appear="fade; delay: 0.8"',
      pic: 'data-fil-appear="scale-down; duration: 1.6"',
    },
    'luxe:2 refined:1.5 bold:0.5',
    'lines rise: headings rise line by line out of a mask (data-fil-words="lines"), pictures settle from a slight zoom (data-fil-appear="scale-down; duration: 1.6"), unhurried',
  ),
  mot(
    'soft-focus',
    'Soft focus',
    'Words and pictures unblur',
    {
      head: 'data-fil-words="blur; stagger: 0.06"',
      sub: 'data-fil-appear="blur; duration: 1; delay: 0.4"',
      cta: 'data-fil-appear="fade; delay: 0.7"',
      pic: 'data-fil-appear="blur; duration: 1.4"',
    },
    'luxe dark calm refined',
    'soft focus: words and pictures come into focus as they appear (data-fil-words="blur", data-fil-appear="blur; duration: 1.2"), slow and quiet',
  ),
  mot(
    'lively',
    'Lively',
    'Springy pops and a float',
    {
      head: 'data-fil-words="letters; stagger: 0.025; ease: spring"',
      sub: 'data-fil-appear="slide-up; ease: spring; delay: 0.35"',
      cta: 'data-fil-appear="scale-up; ease: spring; delay: 0.5"',
      pic: 'data-fil-appear="tilt; ease: spring; duration: 0.8"',
      items:
        'data-fil-appear="scale-up; ease: spring; stagger: 0.07; delay: 0.4"',
      accent: 'data-fil-loop="float"',
    },
    'playful:2 friendly:1.5 energetic warm:0.5',
    'lively: springy entrances (data-fil-appear="scale-up; ease: spring", headings letter by letter), hover grows on cards and buttons, one small floating accent per section (data-fil-loop="float")',
  ),
  mot(
    'kinetic',
    'Kinetic',
    'A ticker and fast letters',
    {
      head: 'data-fil-words="letters; stagger: 0.018; y: 30"',
      sub: 'data-fil-appear="from-left; duration: 0.5; delay: 0.3"',
      cta: 'data-fil-appear="from-left; duration: 0.5; delay: 0.4"',
      pic: 'data-fil-appear="from-right; duration: 0.6"',
      items: 'data-fil-appear="from-left; stagger: 0.05"',
      band: 'data-fil-loop="ticker; duration: 18"',
    },
    'energetic:2 bold:2 playful:0.5',
    'kinetic: fast letter-by-letter headings (data-fil-words="letters; stagger: 0.018"), entrances from the side, and a ticker band of key words running across the page (data-fil-loop="ticker")',
  ),
];

export const POOLS = {
  type: TYPE,
  colour: PALETTES,
  layout: LAYOUTS,
  motion: MOTIONS,
};

/* What a brief's words say about its look, before anything is picked
   (each tag counts 1.5: the person's own words). */
// Words as a pattern: alternatives split by "|", each a whole word or
// the start of one ("illustrat" finds illustrator and illustration).
const W = (alts) => new RegExp(`\\b(?:${alts})`, 'i');
export const BRIEF_TAGS = [
  [
    W('editorial|magazine|journal\\b|literary|books?\\b|publication'),
    'editorial',
  ],
  [
    W(
      'technical|precise|engineer|developer|infrastructure|data\\b|api\\b|software|incident|dashboard|analytics',
    ),
    'technical',
  ],
  [W('warm\\b|cos[iy]|rich\\b|earthy|rustic|bakery|coffee|roast'), 'warm'],
  [W('cool\\b|clinical|icy\\b|crisp\\b'), 'cool'],
  [W('calm|quiet|serene|gentle|restrained|white space'), 'calm'],
  [W('energetic|lively|loud\\b|festival|vibrant|poster|bold\\b'), 'energetic'],
  [W('playful|fun\\b|whimsical|colou?rful|children|kids\\b'), 'playful'],
  [
    W(
      'serious|academic|research|legal\\b|finance|bookkeeping|accounting|never hypey',
    ),
    'serious',
  ],
  [W('elegant|refined|luxur|fine dining|couture|premium|romantic'), 'refined'],
  [W('bold\\b|graphic|loud\\b|confident|striking'), 'bold'],
  [W('minimal|clean\\b|simple|sparse|white space'), 'minimal'],
  [
    W(
      'natural|organic|plants?\\b|plant-based|garden|botanic|sea\\b|coast|outdoor|vineyard|countryside',
    ),
    'natural',
  ],
  [W('luxur|elegant|fine dining|premium|exclusive|wine\\b'), 'luxe'],
  [W('friendly|accessible|welcoming|approachable|community'), 'friendly'],
  [
    W('grid\\b|dense\\b|data\\b|schedule|line-?up|catalogue|tables?\\b'),
    'dense',
  ],
  [W('airy|spacious|white space|quiet'), 'airy'],
  [W('dark\\b|night\\b|late-night'), 'dark'],
  [W('light\\b|bright\\b|white\\b'), 'light'],
  [W('hand-?made|hand-?drawn|illustrat|crafts?\\b|pottery|ceramic'), 'hand'],
];

/* The kind of site a brief is, for the words the previews put in its
   navigation, buttons and list rows. */
export const KINDS = [
  {
    kind: 'restaurant',
    re: W(
      'restaurant|menu\\b|bakery|caf[eé]\\b|ramen|taqueria|osteria|trattoria|dining|bistro|(?:mezcal|wine|cocktail|coffee) bar\\b',
    ),
    nav: ['Menu', 'Visit', 'Story'],
    cta: 'Book a table',
    cta2: 'See the menu',
    rows: [
      ['Antipasti', 'Burrata, blood orange', '14'],
      ['Pasta', 'Tagliatelle, slow ragù', '22'],
      ['Secondi', 'Sea bream, fennel', '29'],
      ['Dolci', 'Olive oil cake', '9'],
    ],
  },
  {
    kind: 'shop',
    re: W(
      'shop\\b|online shop|store\\b|e-?commerce|subscriptions?\\b|skincare|planters|bikes?\\b|stationery|roaster',
    ),
    nav: ['Shop', 'Journal', 'About'],
    cta: 'Shop now',
    cta2: 'Our story',
    rows: [
      ['New arrivals', 'This week', '12'],
      ['Bestsellers', 'Loved most', '24'],
      ['Gift sets', 'Ready to give', '8'],
      ['Journal', 'Guides and notes', '16'],
    ],
  },
  {
    kind: 'event',
    re: W(
      'conference|festival|wedding|marathon|race\\b|retreat|events?\\b|summit|meetup|tickets?\\b',
    ),
    nav: ['Programme', 'Tickets', 'Venue'],
    cta: 'Get tickets',
    cta2: 'See the programme',
    rows: [
      ['Day one', 'Opening and keynotes', '09:30'],
      ['Day two', 'Workshops', '10:00'],
      ['Evening', 'Music and dinner', '19:00'],
      ['Close', 'Last words', '17:30'],
    ],
  },
  {
    kind: 'portfolio',
    re: W(
      'portfolio|designer\\b|photographer|illustrator|architecture practice|practice\\b|motion and animation studio',
    ),
    nav: ['Work', 'About', 'Contact'],
    cta: 'See the work',
    cta2: 'Get in touch',
    rows: [
      ['Harbour House', 'Residential', '2026'],
      ['North Pavilion', 'Cultural', '2025'],
      ['The Long Room', 'Interior', '2024'],
      ['Field Station', 'Research', '2023'],
    ],
  },
  {
    kind: 'agency',
    re: W('agency|brand strategy|identity studio|consultanc'),
    nav: ['Work', 'Services', 'Studio'],
    cta: 'Start a project',
    cta2: 'See our work',
    rows: [
      ['Brand strategy', 'Positioning and voice', '01'],
      ['Identity', 'Marks and systems', '02'],
      ['Digital', 'Sites and products', '03'],
      ['Campaigns', 'Launches', '04'],
    ],
  },
  {
    kind: 'saas',
    re: W(
      'software|app\\b|platform|saas|tools?\\b|assistant|api\\b|booking|incident',
    ),
    nav: ['Product', 'Pricing', 'Customers'],
    cta: 'Start free',
    cta2: 'See how it works',
    rows: [
      ['Connect', 'Bring your tools in', '01'],
      ['Automate', 'Let it run itself', '02'],
      ['Review', 'See what changed', '03'],
      ['Share', 'Keep everyone in step', '04'],
    ],
  },
];
export const KIND_DEFAULT = {
  kind: 'site',
  nav: ['About', 'Work', 'Contact'],
  cta: 'Get started',
  cta2: 'Learn more',
  rows: [
    ['First', 'What it does', '01'],
    ['Second', 'How it works', '02'],
    ['Third', 'Who it’s for', '03'],
    ['Fourth', 'Where to start', '04'],
  ],
};
