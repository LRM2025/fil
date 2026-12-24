import { claude } from './anthropic.js';
import { fitImages } from './claudeImages.js';

/* Variation directions: Claude Sonnet 5.5 reads the prompt and references,
   works out what is being made, and writes one direction per image so a
   multi-image run explores instead of repeating itself. */

export const VARY = ['low', 'medium', 'high'];
const STRENGTH = {
  low: 'Iterate (low): subtle refinements only. Keep the concept, composition and style; vary small things such as lighting, colour grade, crop, materials or minor details.',
  medium:
    'Remix (medium): noticeable changes within the same concept. Keep the subject and intent; vary composition, palette, styling, camera or layout choices.',
  high: 'Explore (high): clearly different concepts. Keep the brief satisfied, but explore a different idea, art direction, mood and colour in each take.',
};
const SYSTEM = `You plan variations for a creative generation tool. The user gives a prompt (and sometimes reference images) for an image, video, 3D model or web page, and asks for several outputs at once.

The prompt says what to make. Reference images are material to work from: the brand, product, subject, text or style. Decide what is being made from the prompt, for example logo explorations, a web design or UI screen, product photography, a portrait, a wallpaper, a floor plan, a poster or thumbnail, a character, a 3D object or an environment. A reference never changes that: if the prompt asks for logos and the reference is a web page, make logos for the brand on that page. Go by the references only when the prompt doesn't say. Prompts are often dictated, so read them for what the user meant.

Keep every name, word and fact from the prompt and references exactly as given: brand names, wordmarks, products and subjects. Never invent a brand name or swap one for another; when the references name the brand, use that name in each direction.

Then write one direction per output so that each one is a distinct, worthwhile take on that kind of work. For logos, vary the mark, lettering, construction and colour; for a web design, vary layout, hierarchy, typography and colour system; for photography, vary lighting, lens, angle, setting and styling; for a 3D object, vary form, materials and proportions; for a wallpaper, vary composition, palette and mood. The variation strength sets how far the takes differ from each other, never what is being made.

When earlier directions are listed, those takes already exist on this node: keep making the same kind of work and write new directions that don't repeat them.

Each direction is one or two sentences written as an instruction to append to the prompt. Don't restate the prompt, don't number the directions, and keep every direction compatible with the user's request and any custom direction.`;

const SCHEMA = {
  type: 'object',
  properties: {
    context: {
      type: 'string',
      description:
        'What is being made, in two to four words, for example "Northwind logo explorations".',
    },
    variations: { type: 'array', items: { type: 'string' } },
  },
  required: ['context', 'variations'],
  additionalProperties: false,
};

/** Directions for `count` outputs of `prompt` at `strength`. */
export async function planVariations({
  prompt,
  medium,
  count,
  strength,
  direction,
  previous = [],
  images = [],
}) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'variations');
  const ask = [
    `Medium: ${medium}.`,
    `Outputs: ${count}.`,
    `Variation strength — ${STRENGTH[strength] || STRENGTH.high}`,
    direction ? `Custom direction for the variations: ${direction}` : '',
    previous.length
      ? `Earlier directions on this node:\n${previous.map((d) => `- ${d}`).join('\n')}`
      : '',
    `Prompt:\n${prompt}`,
    `Write exactly ${count} directions.`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 4000,
    // Planning is a quick judgement, so keep thinking light.
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: await fitImages([
          ...images.slice(0, 4).map((url) => ({
            type: 'image',
            source: { type: 'url', url },
          })),
          { type: 'text', text: ask },
        ]),
      },
    ],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(new Error('Claude declined to plan variations.'), {
      safe: true,
    });
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  const out = JSON.parse(text);
  const list = (out.variations || [])
    .map((v) => String(v).trim().slice(0, 400))
    .filter(Boolean);
  if (!list.length) throw new Error('No variations were planned.');
  // Exactly `count`: repeat the plan if Claude returned too few.
  return {
    context: String(out.context || '').slice(0, 60),
    variations: Array.from({ length: count }, (_, i) => list[i % list.length]),
  };
}

/* Prompt ideas for a picture on a page (the Design tab's Regenerate):
   Claude Sonnet 5.5 reads what the picture shows now, the picture when
   there is one and the words around it, and writes a few complete prompts
   for a new picture in its place, each a different subject for the same
   spot in the same look. */
export const MAX_IDEAS = 4;
const IDEAS_SYSTEM = `You suggest prompts for a new picture on a web page. The user is replacing one picture and gives what it shows now (its description or alt text), often the picture itself, and sometimes the words around it on the page.

First work out the picture's job on the page (the product, idea or feeling it carries) and its look: the medium, art direction, palette and light. Then explore. Each prompt is a different subject that could do the same job, not the same subject posed, framed or lit another way. A ceramics studio's picture of a vase could become hands centring clay on a wheel, a kiln door opening on glowing pots, or a breakfast table set with the studio's bowls. Spread them out: one a neighbouring subject from the same world, the others further afield but still right for the page. No two share a main subject, and none is the current subject again.

Keep the look, so any of them would sit on the page as it is: an engraving stays an engraving, a product photo stays a product photo, a flat illustration stays flat, and the palette carries over. When the description or the words around it name a product, brand, person or place, keep it in every prompt and explore around it: who uses it, where, what it's part of, a detail of it. Keep every name and word of text exactly as given.

Each prompt stands alone as one or two concrete, visual sentences under 300 characters, written as a description of the picture. Don't number them, quote them, or mention the page, the reference or the earlier picture. When earlier ideas are listed, write new ones whose subjects none of them used.`;
const IDEAS_SCHEMA = {
  type: 'object',
  properties: { ideas: { type: 'array', items: { type: 'string' } } },
  required: ['ideas'],
  additionalProperties: false,
};

/** Claude's answer as at most `count` distinct prompts. */
export function ideasFrom(text, count, previous = []) {
  const seen = new Set(previous.map((p) => p.trim().toLowerCase()));
  const out = [];
  for (const v of JSON.parse(text).ideas || []) {
    const s = String(v)
      .trim()
      .replace(/^["'“]+|["'”]+$/g, '')
      .slice(0, 400);
    if (!s || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
    if (out.length === count) break;
  }
  if (!out.length) throw new Error('No ideas came back. Try again.');
  return out;
}

/** `count` prompts for a new picture in place of the one `prompt`
    describes (and `images` show), on a page that says `context` around it,
    none of them among `previous`. */
export async function suggestPrompts({
  prompt,
  count,
  previous = [],
  images = [],
  transparent = false,
  context = '',
}) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'picture-ideas');
  const ask = [
    prompt
      ? `What the picture shows now:\n${prompt}`
      : 'The picture is attached; nothing describes it yet.',
    context ? `Words around it on the page:\n${context}` : '',
    transparent
      ? 'The picture is a cutout on a transparent background: describe the subject alone, with no backdrop, setting or floor.'
      : '',
    previous.length
      ? `Earlier ideas:\n${previous.map((d) => `- ${d}`).join('\n')}`
      : '',
    `Write exactly ${count} prompts.`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 4000,
    // A quick suggestion: keep thinking light.
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: IDEAS_SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: IDEAS_SYSTEM,
    messages: [
      {
        role: 'user',
        content: await fitImages([
          ...images.slice(0, 1).map((url) => ({
            type: 'image',
            source: { type: 'url', url },
          })),
          { type: 'text', text: ask },
        ]),
      },
    ],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(
      new Error('Claude declined to suggest prompts for this picture.'),
      {
        safe: true,
      },
    );
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return { ideas: ideasFrom(text, count, previous) };
}
