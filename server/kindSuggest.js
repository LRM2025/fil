import { claude } from './anthropic.js';
import { PLAN_KINDS } from './nodePlan.js';

/* As someone writes in a node's prompt, Claude Sonnet 5.6 reads it and says
   which kind of node makes what they're asking for (a website is a Code
   node, a clip is a Video node, several different things are a Prompt that
   plans them), and the node offers to switch to it. A helper call, like a
   post's suggestions: nothing that costs credits runs, and nothing changes
   until they click it. */

// What a node can be: a prompt, or a generation node of a kind.
export const SUGGEST_KINDS = ['prompt', ...PLAN_KINDS];
// What a Code node can make, as a suggestion picks it; a design system,
// site data, a React app and the board kinds are made on purpose.
export const SUGGEST_FORMATS = [
  'site',
  'website',
  'component',
  'deck',
  'article',
  'post',
  'brand',
  'motion',
  'svg',
  'three',
];
const TEXT_MAX = 4000;
const LABEL_MAX = 40;

const unsafe = (message) => Object.assign(new Error(message), { safe: true });

/** Whether a request's body is one this module takes: the words written
    (`text`), the node's kind now (`kind`, 'prompt' for a prompt) and its
    Code format, the kinds this server makes (`kinds`), and what's wired
    into it as counts (`references`). */
export function validKindSuggest(body) {
  const refs = body?.references;
  return (
    typeof body?.text === 'string' &&
    !!body.text.trim() &&
    body.text.length <= TEXT_MAX &&
    SUGGEST_KINDS.includes(body.kind) &&
    // (Any Code format it's on now, a React app's too.)
    (body.format == null ||
      (typeof body.format === 'string' && /^[a-z]{1,20}$/.test(body.format))) &&
    (refs == null ||
      (typeof refs === 'object' &&
        !Array.isArray(refs) &&
        Object.keys(refs).every((k) =>
          ['images', 'videos', 'docs', 'pages', 'models', 'sounds'].includes(k),
        ) &&
        Object.values(refs).every(
          (v) => Number.isInteger(v) && v >= 0 && v <= 50,
        )))
  );
}

const KIND_WAYS = {
  image:
    'image: a still picture of any kind: a photo, an illustration, a poster, a logo, an icon, a product shot, a portrait, or a change to a picture (restyle it, remove something, put it somewhere else).',
  video:
    'video: a moving clip of up to about fifteen seconds: a scene with motion or camera moves, a picture brought to life, an animation, an ad spot.',
  '3d': '3d: a 3D model of an object, a character or a prop, to turn around, rig or put in a scene.',
  code: 'code: anything built from code or written words: a website, a landing page, a component, a slide deck, an article, a social post’s text, a brand guide, motion design in HTML, an SVG illustration, a Three.js scene.',
  audio:
    'audio: a sound: words read aloud (a voiceover), music, or a sound effect.',
};
const FORMAT_WAYS = {
  site: 'site (a website or landing page, one page or several)',
  website: 'website (one simple self-contained HTML page)',
  component:
    'component (one piece of UI: a pricing table, a card, a hero section)',
  deck: 'deck (a slide deck in Fil’s Slides: a presentation, pitch deck, talk or lesson to edit, present and export)',
  article: 'article (a long piece of writing: a blog post, an essay, a guide)',
  post: 'post (a social post’s text, for X, LinkedIn, Instagram and the like)',
  brand: 'brand (a brand guide)',
  motion: 'motion (an animated motion-design piece made in HTML)',
  svg: 'svg (an SVG illustration, icon or diagram drawn in code)',
  three: 'three (an interactive 3D scene built with Three.js)',
};
const NOUN = {
  prompt: 'Prompt',
  image: 'Image',
  video: 'Video',
  '3d': '3D',
  code: 'Code',
  audio: 'Audio',
};

/** Claude's system and user message for `body`, offering only `kinds`. */
export function kindSuggestPrompt(body, kinds = PLAN_KINDS) {
  const offered = PLAN_KINDS.filter((k) => kinds.includes(k));
  const refs = Object.entries(body.references || {})
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${v} ${v === 1 ? k.replace(/s$/, '') : k}`);
  const system = [
    'You read what someone is writing into a node on a creative canvas and say which kind of node makes what they are asking for. The canvas then offers a button to switch the node to that kind; nothing changes unless they click it.',
    'The kinds:',
    ...offered.map((k) => `- ${KIND_WAYS[k]}`),
    '- prompt: a request for several different things at once, of more than one kind (say pictures and a video, or a site with its images), which is planned as separate nodes. Never for one thing.',
    `For code, also say the format: ${SUGGEST_FORMATS.map((f) => FORMAT_WAYS[f]).join('; ')}. For any other kind the format is "none".`,
    'The node is already a kind. Answer that same kind when it fits, or when the words are too short, vague or unfinished to tell: only a clear request for something the current kind cannot make should move it. A description of a scene is an image unless it asks for motion, sound or code.',
    'Things wired into the node count: a picture wired in with "make it move" is a video; a page wired in with "change the header" is code.',
    'label: what they are making, as a short noun phrase of one to four words starting with "a" or "an", in lower case, such as "a website", "an article", "a product shot", "a short clip", "a 3D model", "a voiceover", "a set of pieces". Answer in English.',
    'sure: true only when the words clearly ask for that kind.',
  ].join('\n');
  const content = [
    `The node is ${/^[AEIOU]/.test(NOUN[body.kind]) ? 'an' : 'a'} ${NOUN[body.kind]} node${body.kind === 'code' && body.format ? ` making ${body.format}` : ''}.`,
    refs.length
      ? `Wired into it: ${refs.join(', ')}.`
      : 'Nothing is wired into it.',
    'What they have written so far:',
    '<words>',
    body.text.trim(),
    '</words>',
  ].join('\n');
  return { system, content };
}

/** The schema of Claude's answer, offering only `kinds`. */
export function kindSuggestSchema(kinds = PLAN_KINDS) {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      kind: {
        type: 'string',
        enum: ['prompt', ...PLAN_KINDS.filter((k) => kinds.includes(k))],
      },
      format: { type: 'string', enum: ['none', ...SUGGEST_FORMATS] },
      label: { type: 'string' },
      sure: { type: 'boolean' },
    },
    required: ['kind', 'format', 'label', 'sure'],
  };
}

/** What the node is offered from Claude's answer `raw`: { kind, format,
    label } when it should be something else, or { kind: null } when it
    fits already, Claude isn't sure, or the answer makes no sense. */
export function resolveKindSuggest(raw, body, kinds = PLAN_KINDS) {
  const none = { kind: null };
  const kind = raw?.kind;
  if (
    !raw?.sure ||
    !(kind === 'prompt' || (PLAN_KINDS.includes(kind) && kinds.includes(kind)))
  )
    return none;
  const format =
    kind === 'code' && SUGGEST_FORMATS.includes(raw.format) ? raw.format : null;
  if (
    kind === body.kind &&
    (kind !== 'code' || !format || format === body.format)
  )
    return none;
  let label = String(raw.label ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?。]+$/, '')
    // ("A 3D model" keeps its 3D.)
    .replace(/^an?\b/i, (w) => w.toLowerCase());
  if (!/^an? \S/.test(label) || label.length > LABEL_MAX) label = '';
  return { kind, format, label };
}

async function askClaude(system, content, schema) {
  const client = claude({ timeout: 20000, maxRetries: 0 }, 'suggestion');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 400,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content }],
  });
  if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens')
    throw unsafe('No suggestion for this one.');
  return JSON.parse(
    message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(''),
  );
}

/** The kind node `body` is offered, among the `kinds` this server makes.
    `ask` is Claude, or a stand-in in tests. */
export async function suggestKind(body, kinds = PLAN_KINDS, ask = askClaude) {
  const { system, content } = kindSuggestPrompt(body, kinds);
  const raw = await ask(system, content, kindSuggestSchema(kinds));
  return resolveKindSuggest(raw, body, kinds);
}
