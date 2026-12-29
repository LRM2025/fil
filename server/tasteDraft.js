import { claude } from './anthropic.js';
import { LAYOUTS, MOTIONS, TAGS, TYPE } from '../src/data/taste.js';
import { cleanArt, cleanDraft, cleanLooks } from '../src/backend/taste.js';

/* Sonnet 5.6's quick draft of a site before it's made, for the taste picker
   (src/backend/TastePicker.jsx): what the brief's
   hero says and what follows it, what its look leans towards, its own
   ranking of each step's choices with a reason, palettes made for the
   brand, and (a second call, in parallel) the hero's art drawn as SVG in
   the palette's art colours. A helper: it costs a cent or
   two (helperRuns.js). The picker draws every
   choice with it; what comes back is cleaned in taste.js. */

export const BRIEF_MAX = 4000;

const list = (items, line) => items.map(line).join('\n');
const tagsOf = (o) =>
  Object.entries(o.tags)
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t)
    .join(', ');

const INTRO = `You art-direct the first draft of a website from its brief, before it's built. The person is about to make this site in Fil; next they pick its type, colours, hero layout and motion from choices drawn with the draft, so its words must read like the real site, and your rankings decide what they see first.`;

const WORDS_SYSTEM = `${INTRO}

Write the draft's words and rank its type.
- brand: the name the brief gives, as it writes it (a short fitting one if it gives none).
- headline: the hero's headline, 3 to 8 words, specific to this business and the people it's for, in sentence case with no full stop. Never generic marketing words (elevate, unlock, seamless, revolutionize, empower, journey, reimagine, next-level, crafted for, your one-stop), puns that need explaining, or the brand's name.
- subhead: one sentence of 12 to 24 words: what it is, who it's for and the one thing that sets it apart, from the brief's facts.
- cta: the main button, 1 to 3 words; cta2: the second, 2 to 4 words.
- nav: three short links for this kind of site.
- items: four things the site shows under the hero, each with a title (2 to 5 words), a line (at most 8 words) and meta (a price, a time, a date, a year or a short label, or ''). Real-sounding for this brief: a shop's products with prices, a restaurant's dishes with prices, an event's programme with times, software's features, a portfolio's projects with years.
- proof: one short line of proof in the brand's voice (a short review with a first name and city, or one telling fact), at most 90 characters.
- lean: 3 to 6 of the tags that this brand's look should lean towards.
- type: the 6 pairings below that suit this brand best, best first, each with why: at most 60 characters about this brand ("Warm and handmade, like the glaze"), never about the font in general.
No emoji, no exclamation marks, no tracked capitals.

Type pairings (id: name, headings / body, what it leans to):
${list(TYPE, (t) => `${t.id}: ${t.name}, ${t.head} / ${t.body} (${tagsOf(t)})`)}

Tags: ${TAGS.join(', ')}.`;

const LOOKS_SYSTEM = `${INTRO}

Make its palettes and rank its layouts and motion.
- palettes: 5 palettes made for this brand, clearly different from each other: at least two light and one dark (all light or all dark only when the brief says so). Each has a name (1 or 2 words that evoke the brand), why (at most 60 characters) and its colours as #rrggbb: bg (the page), surface (cards, a step off bg), text (7:1 on bg), muted (secondary text, 4.5:1 on bg and on surface), accent (buttons and links, 3:1 on bg), onAccent (text on the accent, 4.5:1), border (hairlines, a touch off bg); and lean: its tags. Take the hues from the subject (clay, moss and glaze for ceramics; brass and night for a cocktail bar) rather than default tech blue or purple, and keep one strong accent per palette.
- layouts: the 5 hero layouts below that suit it best, best first, each with why: at most 60 characters on what it does for this brand ("Lets the planters lead, like a shop window"), never a description of the layout itself.
- motions: the 5 motion stances below that suit it best, best first, each with why: at most 60 characters on what it does for this brand, never a description of the motion itself.

Hero layouts (id: name, what it is):
${list(LAYOUTS, (l) => `${l.id}: ${l.name}, ${l.note.toLowerCase()} (${tagsOf(l)})`)}

Motion stances (id: name, what it is):
${list(MOTIONS, (m) => `${m.id}: ${m.name}, ${m.note.toLowerCase()} (${tagsOf(m)})`)}

Tags: ${TAGS.join(', ')}.`;

const ranked = (ids) => ({
  type: 'array',
  items: {
    type: 'object',
    properties: { id: { type: 'string', enum: ids }, why: { type: 'string' } },
    required: ['id', 'why'],
    additionalProperties: false,
  },
});
const HEXES = [
  'bg',
  'surface',
  'text',
  'muted',
  'accent',
  'onAccent',
  'border',
];
export const DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    brand: { type: 'string' },
    headline: { type: 'string' },
    subhead: { type: 'string' },
    cta: { type: 'string' },
    cta2: { type: 'string' },
    nav: { type: 'array', items: { type: 'string' } },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          line: { type: 'string' },
          meta: { type: 'string' },
        },
        required: ['title', 'line', 'meta'],
        additionalProperties: false,
      },
    },
    proof: { type: 'string' },
    lean: { type: 'array', items: { type: 'string', enum: TAGS } },
    type: ranked(TYPE.map((t) => t.id)),
  },
  required: [
    'brand',
    'headline',
    'subhead',
    'cta',
    'cta2',
    'nav',
    'items',
    'proof',
    'lean',
    'type',
  ],
  additionalProperties: false,
};
export const LOOKS_SCHEMA = {
  type: 'object',
  properties: {
    palettes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          why: { type: 'string' },
          ...Object.fromEntries(HEXES.map((k) => [k, { type: 'string' }])),
          lean: { type: 'array', items: { type: 'string', enum: TAGS } },
        },
        required: ['name', 'why', ...HEXES, 'lean'],
        additionalProperties: false,
      },
    },
    layouts: ranked(LAYOUTS.map((l) => l.id)),
    motions: ranked(MOTIONS.map((m) => m.id)),
  },
  required: ['palettes', 'layouts', 'motions'],
  additionalProperties: false,
};

const ART_SYSTEM = `You draw the hero art for the first draft of a website, from its brief, as one SVG. It sits in the hero beside or behind the headline, cropped to fill frames from tall portrait to wide, so it must look like art direction a top studio would commission for this brand: a contemporary editorial illustration, like a screen print or a museum poster. Never clip art, an icon, or a flat vector "scene".

- Subject: the brief's own thing (its product, dish, place, tool or idea), recognisable from its silhouette alone: for an event, a telling thing from it (two glasses and a menu card for a wedding, a lanyard and a stage light for a conference, a race bib and shoes for a run); for software, the hands-on tool or the scene it serves, never an abstract dashboard. A still life: the main thing and one or two smaller companions that belong with it, overlapping, all whole.
- Composition: it's cropped to frames from tall portrait (two thirds as wide as tall) to wide (1.6 times as wide as tall), so keep it whole and grounded in the middle of a square. The main thing stands on a surface (a table top or the ground, one calm band across the whole width of the lower third), with a soft shadow under it. The group spans 52% to 62% of the width and 52% to 60% of the height, centred across, its middle between 50% and 54% down, so both the tall and the wide crop keep it whole; nothing is cut by the frame's edges, no half objects in the corners.
- Style: a few large, confident flat shapes that overlap, light from one side shown as a lighter shape and a darker one, one or two textures made of fine hand-made marks, lines or stipple. The background is one or two calm fields of colour (a wall and the surface), no stray bands or shapes. Outlines only where they say something; every outline closes around its own shape; no loose arcs, swirls or steam lines unless they're the point.
- viewBox="0 0 1000 1000". Fill the whole box: a background shape first, covering it.
- No text, letters or numbers, no faces, no logos, no sparkles or stars, no generic circles or blobs behind the subject.
- Colours: mostly these, so the art takes on each palette it's shown in: var(--art-bg) (the background), var(--art-1) (the brand's accent), var(--art-2) (a light tint), var(--art-3) (the deep ink), var(--art-4) (a mid tone), var(--art-5) (a pale highlight). Use them for the background, the ground, the light, the props and the made thing. Only where the subject has a colour of its own that would look wrong in another hue (leaves, food, skin of fruit, sky, water), use up to three fixed natural colours as #rrggbb, muted and a little dusty so they sit with any palette. fill, stroke and stop-color use these or none; linear and radial gradients are fine.
- Textures are irregular and hand-made: lines that vary in length and spacing, stipple that clusters into shade. Never evenly spaced stripes across a shape, or marks that read as a ruler or a scale.
- Made things look made, with the detail that shows how: a thrown pot has a rim with thickness, an uneven lip, a soft swell, throwing rings as soft curved bands, glaze that drips and pools over bare clay; a dish is heaped, not flat; paper curls; leaves have a midrib and overlap. Draw these with curves (paths), not rectangles, and give the main thing most of the elements.
- Only these elements: g, path, circle, ellipse, rect, line, polyline, polygon, defs, linearGradient, radialGradient, stop, clipPath. No image, text, style, script, use, filter, mask or foreignObject; no style attributes or CSS.
- 40 to 80 elements, most of them on the main thing, under 7,000 characters. Reply with JSON: svg, and alt (what it shows, one plain line).`;

/* The hero's photograph (a real picture: Seedream 5 Flash, about 2¢ and 15 s, centred so every
   layout's crop keeps it whole). Claude writes what's in it; the picture
   model draws it in a fixed art direction (pictureStyle). */
const PICTURE_SYSTEM = `${INTRO}

You direct the hero photograph for this draft, from the brief: what a top studio would shoot for this brand's homepage.

- The brief's own thing, real and specific: its product as a still life (the made thing and one or two companions that belong with it), its dish on the table, its place, its tool in use. For software, the hands-on setting it serves (a desk, a workshop, a kitchen pass), never a screen of a dashboard. For an event, a telling detail from it, not a crowd.
- Where it stands and the light: a real surface and a calm backdrop in the brand's tones (name them: "warm cream and clay", "cool grey stone"), daylight or the light the place has.
- Only this brand's picture: never the stock still life (a notebook, a pen, a coffee cup, a laptop, a desk plant) unless that is the brand's own thing; pick what only this brand would show. Objects are plain and unbranded: no logos on devices or packaging.
- Nothing cut off: the subject whole, in the middle, with room around it. No text, signs, labels, logos or screens with words; no faces turned to the camera.

Reply with JSON: subject (one or two sentences, 50 words at most: what's in the picture, where it stands, the backdrop's tones and the light), and alt (what it shows, one plain line).`;

export const PICTURE_SCHEMA = {
  type: 'object',
  properties: { subject: { type: 'string' }, alt: { type: 'string' } },
  required: ['subject', 'alt'],
  additionalProperties: false,
};
/** The picture model a draft's hero photograph is drawn with, its settings. */
export const PICTURE_MODEL = { id: 'seedream-5-flash', ar: '1:1', res: '1k' };
/** The prompt a hero photograph is drawn from: Claude's `subject` in Fil's
    art direction, composed to be cropped tall or wide. */
export const pictureStyle = (subject) =>
  `Art-directed editorial photograph for a premium website's hero. ${subject} Soft natural light from one side and a gentle shadow; a calm, uncluttered backdrop; true materials and texture. The subject sits whole in the middle with generous space on every side, so the picture can be cropped tall or wide. Natural colour, high-end photography. No text, letters, logos or watermarks.`;

export const ART_SCHEMA = {
  type: 'object',
  properties: { svg: { type: 'string' }, alt: { type: 'string' } },
  required: ['svg', 'alt'],
  additionalProperties: false,
};

/** One Claude Sonnet 5.6 answer as JSON in `schema`, quickly. */
async function askClaude(system, text, schema, maxTokens = 4000) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'site-draft');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: maxTokens,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content: text }],
  });
  if (message.stop_reason === 'max_tokens')
    throw Object.assign(
      new Error('The draft was too long to write in one go.'),
      { safe: true },
    );
  const out = message.content.find((c) => c.type === 'text')?.text || '';
  return JSON.parse(out);
}

const briefText = (brief) =>
  `<brief>\n${String(brief).trim().slice(0, BRIEF_MAX)}\n</brief>`;

export const DRAFT_PARTS = ['words', 'looks', 'art', 'picture'];
const say = (m) => Object.assign(new Error(m), { safe: true });

/** Part `part` of the draft for `brief`, each its own quick call so they
    come in parallel and the picker shows each as it's ready: `words` (the
    hero's words, what the brand leans towards, the type ranked: cleanDraft),
    `looks` (palettes made for it, layouts and motion ranked: cleanLooks) or
    `art` ({ art, alt }: the hero drawn as SVG, cleanArt). `ask`
    is Claude, or a stand-in in tests. An error is said plainly: the picker then uses its own choices. */
export async function draftPart({ part, brief, draw = null }, ask = askClaude) {
  if (part === 'picture') {
    // Claude plans it; `draw(prompt)` draws and keeps it (the studio's
    // picture model and library), and gives back what to show.
    if (!draw) throw say('Pictures aren’t available here.');
    const raw = await ask(
      PICTURE_SYSTEM,
      briefText(brief),
      PICTURE_SCHEMA,
      600,
    );
    const subject = String(raw?.subject || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600);
    if (!subject) throw say('The picture couldn’t be planned.');
    const alt = String(raw?.alt || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160);
    return { picture: { ...(await draw(pictureStyle(subject), alt)), alt } };
  }
  if (part === 'words') {
    const out = cleanDraft(
      await ask(WORDS_SYSTEM, briefText(brief), DRAFT_SCHEMA, 2500),
    );
    if (!out)
      throw say(
        'The draft came back empty. The choices use your brief’s own words.',
      );
    return out;
  }
  if (part === 'looks') {
    const out = cleanLooks(
      await ask(LOOKS_SYSTEM, briefText(brief), LOOKS_SCHEMA, 2500),
    );
    if (!out?.palettes.length)
      throw say('No palettes came back. The choices use Fil’s own.');
    return out;
  }
  const raw = await ask(ART_SYSTEM, briefText(brief), ART_SCHEMA, 5000);
  const art = cleanArt(raw?.svg);
  if (!art) throw say('The hero art couldn’t be drawn.');
  return {
    art,
    alt: String(raw?.alt || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160),
  };
}
