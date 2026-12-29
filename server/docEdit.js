import { claude } from './anthropic.js';
import { TEXT_BYTES } from '../src/backend/docs.js';
import { splitFront, textBytes } from '../src/backend/docEdit.js';

/* Ask Claude, on a selected Markdown document (canvasNodes.jsx DocAsk):
   someone says what should change, or what should come next, and Claude
   Sonnet 5.6 either rewrites the whole document as they ask (Rewrite) or
   adds to it in its own structure and voice (Add to it: a story's numbered
   beats go on from the last). The canvas saves what comes back as one step
   to undo. A helper call, like a workflow's friendly start: nothing that
   costs credits runs. What comes back keeps to the document's limit
   (TEXT_BYTES), keeps a skill's front matter as it was, and, when adding,
   keeps everything that was there. */

export const DOC_EDIT_MODES = ['rewrite', 'continue'];
export const INSTRUCTION_MAX = 2000;
const NAME_MAX = 200;
const FEEDS_MAX = 12;

export const DOC_EDIT_SCHEMA = {
  type: 'object',
  properties: { text: { type: 'string' }, summary: { type: 'string' } },
  required: ['text', 'summary'],
  additionalProperties: false,
};

const ABOUT = `You edit a Markdown document on someone's canvas in Fil, a node-based creative canvas. Documents there are briefs, stories, scripts, shot lists, notes and skills; the image, video, 3D and code nodes a document is wired into read it as part of their prompt, so it must stay clear and specific. Write in the document's own language, voice and format: its headings, lists, numbering, labels and bold stay as they are.`;

const SYSTEMS = {
  rewrite: `${ABOUT}

Rewrite the whole document as their instruction asks. Keep its structure and everything the instruction doesn't ask to change, word for word where you can. With no instruction, make it clearer, tighter and more vivid without changing what it says. Leave [brackets] still to be filled in as they are, unless they ask you to fill them.`,
  continue: `${ABOUT}

Add to the document: new material in its own structure and voice, as their instruction asks, or with no instruction, what naturally comes next. Return the whole document with every line already there kept exactly as it is, in the same order, and the new material where it belongs: a numbered list goes on from its last number (a story's beats after its last beat), a section gains new entries, or new sections go after the last one. Never change, reorder or remove what is already there.`,
};

const OUTPUT = (budget) =>
  `text: the whole document as Markdown, without front matter and not wrapped in a code block, under ${budget.toLocaleString('en-US')} characters in all.
summary: what you did, in under ten words, starting in lower case with no full stop, such as "added beats 5 to 7" or "tightened the tone and named the lead".`;

const clean = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Whether a request's body is one this module takes: a mode, an
    instruction, the document's text (within its limit) and name, and the
    names of the nodes it feeds. Something to go on: text or words. */
export function validDocEdit(body) {
  const str = (v, max) => typeof v === 'string' && v.length <= max;
  return (
    DOC_EDIT_MODES.includes(body?.mode) &&
    str(body.instruction ?? '', INSTRUCTION_MAX) &&
    typeof body.text === 'string' &&
    textBytes(body.text) <= TEXT_BYTES &&
    str(body.name ?? '', NAME_MAX) &&
    (body.feeds == null ||
      (Array.isArray(body.feeds) &&
        body.feeds.length <= FEEDS_MAX &&
        body.feeds.every((f) => str(f, 120)))) &&
    (!!body.text.trim() || !!String(body.instruction ?? '').trim())
  );
}

/** The system prompt and what Claude reads for document `text`. */
export function docEditPrompt({
  name = '',
  text = '',
  mode,
  instruction = '',
  feeds = [],
}) {
  const { front, body } = splitFront(text);
  // Room for the Markdown, in characters as this document writes them.
  const room = TEXT_BYTES - textBytes(front) - 64;
  const perChar = body ? textBytes(body) / body.length : 1;
  const budget = Math.max(
    200,
    Math.floor(room / Math.max(1, perChar) / 100) * 100,
  );
  const lines = [
    `Document: ${clean(name, NAME_MAX) || 'Untitled.md'}`,
    feeds.length
      ? `It feeds: ${feeds.map((f) => clean(f, 120)).join(', ')}`
      : '',
    front
      ? `It's a skill; its front matter stays as it is:\n${front.trim()}`
      : '',
    `Their instruction: ${clean(instruction, INSTRUCTION_MAX) || (mode === 'continue' ? '(none: add what comes next)' : '(none: improve the writing)')}`,
    `<document>\n${body.trim() || '(empty)'}\n</document>`,
  ];
  return {
    system: `${SYSTEMS[mode]}\n\n${OUTPUT(budget)}`,
    content: lines.filter(Boolean).join('\n\n'),
  };
}

const unsafe = (message) => Object.assign(new Error(message), { safe: true });
const lineSet = (s) =>
  String(s)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
/** How much of `was`'s lines `now` keeps, in order (0 to 1). */
export function keptShare(was, now) {
  const a = lineSet(was),
    b = lineSet(now);
  if (!a.length) return 1;
  let j = 0,
    kept = 0;
  for (const line of a) {
    const at = b.indexOf(line, j);
    if (at >= 0) {
      kept++;
      j = at + 1;
    }
  }
  return kept / a.length;
}

/** Claude's answer for document `text`, kept to what the canvas can save:
    { text, summary }. Its Markdown unwrapped from a code block if it came
    in one, the document's front matter (and none of Claude's) before it,
    and its line end as it was. Adding keeps what was there; a document
    that would pass its limit is trimmed at a paragraph only where that
    cuts nothing that was there, else refused. */
export function resolveDocEdit(raw, { text = '', mode, name = '' }) {
  const { front, body } = splitFront(text);
  let out = String(raw?.text ?? '').replace(/\r\n?/g, '\n');
  const fenced = /^\s*```(?:markdown|md)?[ \t]*\n([\s\S]*?)\n```\s*$/i.exec(
    out,
  );
  if (fenced) out = fenced[1];
  if (front) out = splitFront(out).body;
  out = out.replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '');
  if (!out.trim())
    throw unsafe('Claude sent back an empty document. Try again.');
  const was = body.replace(/\s+$/, '');
  const adding = mode === 'continue';
  if (adding && was && (keptShare(was, out) < 0.9 || out.length <= was.length))
    throw unsafe(
      'Claude changed what was there instead of adding to it. Try again, or use Rewrite.',
    );
  const end = /\n$/.test(text) || !text ? '\n' : '';
  const whole = (md) => front + md + end;
  if (textBytes(whole(out)) > TEXT_BYTES) {
    const tooLong = unsafe(
      `That would make ${clean(name, 80) || 'it'} longer than ${TEXT_BYTES.toLocaleString('en-US')} bytes, more than Claude writes in one go. Ask for less, or shorten it first.`,
    );
    // Only what was added can be left out.
    if (!adding) throw tooLong;
    const parts = out.split(/\n{2,}/);
    while (
      parts.length > 1 &&
      textBytes(whole(parts.join('\n\n'))) > TEXT_BYTES
    )
      parts.pop();
    const cut = parts.join('\n\n');
    if (
      textBytes(whole(cut)) > TEXT_BYTES ||
      keptShare(was, cut) < keptShare(was, out) ||
      cut.length <= was.length
    )
      throw tooLong;
    out = cut;
  }
  const summary =
    clean(raw?.summary, 120).replace(/[.。]$/, '') ||
    (adding ? 'added to it' : 'rewritten');
  return { text: whole(out), summary };
}

async function askClaude(system, content) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'document-edit');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 8000,
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: DOC_EDIT_SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content }],
  });
  if (message.stop_reason === 'refusal')
    throw unsafe(
      'Claude declined to change this document. Try saying it another way.',
    );
  if (message.stop_reason === 'max_tokens')
    throw unsafe('That was too long to write in one go. Ask for less.');
  return JSON.parse(
    message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(''),
  );
}

/** Document `text` (named `name`, feeding `feeds`) rewritten or added to
    as `instruction` asks: { text, summary }. `ask` is Claude, or a stand-in
    in tests. */
export async function editDoc(
  { name = '', text = '', mode, instruction = '', feeds = [] },
  ask = askClaude,
) {
  const { system, content } = docEditPrompt({
    name,
    text,
    mode,
    instruction,
    feeds,
  });
  const raw = await ask(system, content);
  return resolveDocEdit(raw, { text, mode, name });
}
