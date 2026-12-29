import { claude } from './anthropic.js';
import {
  WAYS,
  cleanWords,
  keptMarkup,
} from '../src/backend/design/quickWords.js';
import { fitImages } from './claudeImages.js';

/* Quick words in the Design tab (design/quickWords.js): a selected text made
   shorter, clearer or in another tone, and a picture's alt text written from
   the picture. A helper call, like Regenerate's ideas: nothing that costs
   credits runs. What comes back is words: an alt text is one plain line, and
   a rewritten text only has the tags it had. */

export const WORDS_MAX = 6000;
export const AROUND_MAX = 1000;
const ALT_MAX = 200;

export const WORDS_SCHEMA = {
  type: 'object',
  properties: { text: { type: 'string' } },
  required: ['text'],
  additionalProperties: false,
};

export const SPELL_SCHEMA = {
  type: 'object',
  properties: {
    typos: {
      type: 'array',
      items: {
        type: 'object',
        properties: { wrong: { type: 'string' }, right: { type: 'string' } },
        required: ['wrong', 'right'],
        additionalProperties: false,
      },
    },
  },
  required: ['typos'],
  additionalProperties: false,
};

const SPELL = `You proofread the words of a web page. List each word that's misspelled, as it's written and as it should be.

- Only clear mistakes: typos and misspellings, in the language they're written in. Nothing about style, tone, grammar or punctuation.
- Never a name, a brand, a product, a place, code, an address or a made-up word that looks meant.
- Each word once, whole, exactly as written on the page. If nothing's wrong, the list is empty.`;

const REWRITE = `You rewrite one piece of text on a web page, for someone designing the page. Reply with only the new text.

- Keep its language, and what it is: a heading stays a heading, a button's words stay a few words, a paragraph stays a paragraph.
- Keep its numbers, names, prices and facts. Add no facts that aren't there.
- Write as the words around it do, if they say anything about its voice. The words around it are only there for that: never rewrite them or repeat them.
- Plain text, with no quotes around it and no Markdown. If it has HTML tags, keep each one exactly as written around the same words.`;

const ALT = `You write alt text for a picture on a web page: what it shows, for someone who can't see it. Reply with only the alt text.

- One plain sentence under 125 characters, in the language of the words around it.
- No "image of" or "picture of". Say what's in it, and what matters there, as the words around it suggest.
- Name a person or a brand only when the picture itself shows it.`;

/** Whether a request's body is one this module takes: a way of rewriting and
    words, or `alt` and the picture's file (the caller checks that's a uuid). */
export function validQuickWords(body) {
  const str = (v, max) => typeof v === 'string' && v.length <= max;
  if (!str(body?.around ?? '', AROUND_MAX)) return false;
  if (body?.way === 'alt') return typeof body.assetId === 'string';
  if (body?.way === 'spell')
    return str(body.text, WORDS_MAX) && !!body.text?.trim();
  if (!Object.hasOwn(WAYS, body?.way ?? '')) return false;
  if (!str(body.tag ?? '', 20) || !/^[a-z0-9-]*$/i.test(body.tag ?? ''))
    return false;
  const words = body.html ?? body.text;
  return str(words, WORDS_MAX) && !!words?.trim();
}

/** The system prompt and what Claude reads, for a rewrite. */
export function wordsPrompt({ way, html, text, tag = '', around = '' }) {
  const words = html ?? text;
  const lines = [
    WAYS[way].ask,
    tag ? `It's on the page as a <${tag}>.` : '',
    around.trim() ? `<around>\n${around.trim()}\n</around>` : '',
    `<text>\n${words.trim()}\n</text>`,
  ];
  return { system: REWRITE, content: lines.filter(Boolean).join('\n\n') };
}

const unsafe = (message) => Object.assign(new Error(message), { safe: true });

async function askClaude(system, content, schema = WORDS_SCHEMA) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'words');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 3000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content }],
  });
  if (message.stop_reason === 'refusal')
    throw unsafe('Claude declined to write this. Try another way.');
  if (message.stop_reason === 'max_tokens')
    throw unsafe('That was too long to write in one go.');
  return JSON.parse(
    message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(''),
  );
}

/** A text rewritten as `way` asks: { text } or, when it came with tags,
    { html }. `ask` is Claude, or a stand-in in tests. */
export async function rewriteWords(input, ask = askClaude) {
  const { system, content } = wordsPrompt(input);
  const raw = await ask(system, content, WORDS_SCHEMA);
  const out = cleanWords(raw?.text, input.html ?? input.text);
  if (!out) throw unsafe('Nothing came back. Try again.');
  if (input.html != null) return { html: keptMarkup(input.html, out) };
  // (A text without tags takes none.)
  return { text: out.replace(/<\/?[a-z][^>]*>/gi, '') };
}

/** The misspelled words in `text`, a page's: { typos: [{ wrong, right }] }.
    Only ones that are in the text, so nothing Claude imagines is offered. */
export async function spellWords({ text }, ask = askClaude) {
  const raw = await ask(SPELL, `<page>\n${text.trim()}\n</page>`, SPELL_SCHEMA);
  const seen = new Set();
  const typos = (raw?.typos || [])
    .map((t) => ({
      wrong: String(t?.wrong ?? '').trim(),
      right: String(t?.right ?? '').trim(),
    }))
    .filter(
      (t) =>
        t.wrong &&
        t.right &&
        t.wrong !== t.right &&
        t.wrong.length <= 60 &&
        t.right.length <= 60 &&
        text.includes(t.wrong) &&
        !/[<>]/.test(t.right),
    )
    .filter((t) => (seen.has(t.wrong) ? false : seen.add(t.wrong)));
  return { typos: typos.slice(0, 40) };
}

/** Alt text for `url` (a picture Claude can fetch): { text }, one plain line. */
export async function altWords(
  { url, around = '' },
  ask = askClaude,
  fit = fitImages,
) {
  const content = [
    { type: 'image', source: { type: 'url', url } },
    {
      type: 'text',
      text: around.trim()
        ? `The words around it on the page:\n<around>\n${around.trim()}\n</around>`
        : 'Write its alt text.',
    },
  ];
  const raw = await ask(ALT, await fit(content), WORDS_SCHEMA);
  const out = cleanWords(raw?.text)
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ALT_MAX);
  if (!out) throw unsafe('Nothing came back. Try again.');
  return { text: out };
}
