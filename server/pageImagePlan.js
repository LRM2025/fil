import { claude } from './anthropic.js';

/* Prompts for the pictures a page shows: Claude Sonnet 5.6 reads each one's
   alt text and the words around it, and writes an image prompt and shape
   for it, all in one visual style. One picture leads (usually the hero):
   it is made first and the others match it (see fillPage in
   src/backend/WorkspaceCanvas.jsx). */

export const MAX_PAGE_IMAGES = 12;
const SHAPES = ['16:9', '21:9', '4:3', '3:2', '1:1', '3:4', '2:3', '9:16'];

const SYSTEM = `You write image prompts for the pictures on a web page. The page is already built; each picture has a place in it, described by its alt text, the heading above it and the words after it. Write one prompt per picture so a generator can make it.

Each prompt makes that one picture on its own: a photograph or illustration, never a screenshot, a page, a UI or words set in the image. Keep every name, product, place and fact the page gives. Give all the pictures one visual style (light, colour, lens or medium, mood) that suits the page and its colours, and say it in each prompt, so the set looks like one shoot. Describe people plainly (age, look, clothing, expression) without naming real people.

shape: the aspect ratio the picture is shown at: "21:9" or "16:9" for a hero or banner, "4:3" or "3:2" for cards and features, "3:4" or "2:3" for portraits and tall images, "1:1" for avatars, logos and square tiles.
lead: true for the one picture that sets the look for the rest, usually the hero or the largest picture; false for every other.
name: one to three words naming the picture, for example "Hero" or "Founder portrait".
style: the shared visual style, in one sentence.`;

const SCHEMA = {
  type: 'object',
  properties: {
    style: { type: 'string' },
    images: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer' },
          name: { type: 'string' },
          prompt: { type: 'string' },
          shape: { type: 'string', enum: SHAPES },
          lead: { type: 'boolean' },
        },
        required: ['index', 'name', 'prompt', 'shape', 'lead'],
        additionalProperties: false,
      },
    },
  },
  required: ['style', 'images'],
  additionalProperties: false,
};

const clean = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Claude's answer for the `asked` picture indexes: one prompt for each, in
    the order asked, with exactly one lead. */
export function resolveImagePrompts(raw, asked) {
  const by = new Map();
  for (const x of Array.isArray(raw?.images) ? raw.images : []) {
    if (!asked.includes(x?.index) || by.has(x.index)) continue;
    const prompt = clean(x.prompt, 1500);
    if (!prompt) continue;
    by.set(x.index, {
      index: x.index,
      name: clean(x.name, 40) || `Image ${x.index + 1}`,
      prompt,
      ar: SHAPES.includes(x.shape) ? x.shape : '4:3',
      lead: x.lead === true,
    });
  }
  const images = asked.map((i) => by.get(i)).filter(Boolean);
  if (!images.length) throw new Error('No image prompts were written.');
  // One lead: Claude's first, else the widest picture.
  const wide = (ar) => {
    const [a, b] = ar.split(':').map(Number);
    return a / b;
  };
  const lead =
    images.find((x) => x.lead) ||
    images.reduce((a, b) => (wide(b.ar) > wide(a.ar) ? b : a));
  for (const x of images) x.lead = x === lead;
  return { style: clean(raw?.style, 300), images };
}

/** Prompts for the `images` of a page titled `title`, whose CSS uses
    `colours`. Each image is { index, alt, heading, next, kind }. */
export async function planImagePrompts({ title, colours = [], images }) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'page-pictures');
  const ask = [
    `Page: ${title || 'Untitled page'}`,
    colours.length ? `Colours in its CSS: ${colours.join(', ')}` : '',
    'Pictures to write prompts for:',
    ...images.map(
      (x) =>
        `- index ${x.index}${x.kind === 'empty' ? ' (an empty spot)' : ''}: alt "${x.alt || 'none'}"; heading above: "${x.heading || 'none'}"; words after: "${x.next || 'none'}"`,
    ),
  ]
    .filter(Boolean)
    .join('\n');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 8000,
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [{ role: 'user', content: ask }],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(new Error('Claude declined to write these prompts.'), {
      safe: true,
    });
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return resolveImagePrompts(
    JSON.parse(text),
    images.map((x) => x.index),
  );
}
