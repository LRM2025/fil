import { claude } from './anthropic.js';
import {
  COMMENT_LIMITS,
  LIMITS,
  PLATFORMS,
  PLATFORM_LABEL,
  THREADED,
  partName,
  postLength,
  textParts,
} from '../src/backend/posts.js';

/* Claude's suggestions for one item of a social post (the full view's
   post editor, postView.jsx): hashtags that fit it on its platform, or
   three rewrites of it, each a light edit making its own correction (a
   stronger first line, a tighter sentence, a clearer ask), or both at
   once (`auto`, what the editor asks for by itself when an item is
   picked: three edits and five hashtags). The editor offers them to
   accept or dismiss, the hashtags to click in. A helper call, like Ask
   Claude on a document: nothing that costs credits runs. */

export const SUGGEST_MODES = ['hashtags', 'rewrite', 'auto'];
export const REWRITES = 3;
export const TAGS_MAX = 8;
// The hashtags offered with the edits.
export const AUTO_TAGS = 5;
const TEXT_MAX = 25000;
const THREAD_MAX = 50;
const INSTRUCTION_MAX = 1000;

const unsafe = (message) => Object.assign(new Error(message), { safe: true });
const clean = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Whether a request's body is one this module takes: a mode, the
    platform, the item's place in the post (`index`) and its words (a
    video's `title` too), the other items' words (`thread`) and what
    should change (`instruction`). Rewrites need words to rewrite. */
export function validPostSuggest(body) {
  const text = (v, max) => typeof v === 'string' && v.length <= max;
  const opt = (v, max) => v == null || text(v, max);
  return (
    SUGGEST_MODES.includes(body?.mode) &&
    PLATFORMS.includes(body.platform) &&
    Number.isInteger(body.index ?? 0) &&
    (body.index ?? 0) >= 0 &&
    (body.index ?? 0) < THREAD_MAX &&
    text(body.text, TEXT_MAX) &&
    opt(body.title, 300) &&
    opt(body.instruction, INSTRUCTION_MAX) &&
    (body.thread == null ||
      (Array.isArray(body.thread) &&
        body.thread.length <= THREAD_MAX &&
        body.thread.every((t) => text(t, TEXT_MAX)))) &&
    (body.mode === 'rewrite'
      ? !!body.text.trim()
      : !!(body.text.trim() || body.title?.trim()))
  );
}

// How each platform takes hashtags, said to Claude.
const TAG_WAYS = {
  x: 'On X a post does best with one hashtag at most, used as a word in the sentence or at the end, so suggest ones worth that single place.',
  threads:
    'Threads takes one topic tag per post, so suggest topics people follow there.',
  linkedin: 'LinkedIn posts carry up to three hashtags at the end.',
  instagram: 'An Instagram caption carries up to five hashtags at the end.',
  tiktok: 'A TikTok caption carries three to five hashtags at the end.',
  youtube:
    "A YouTube video's description carries up to three hashtags; the first three show above its title.",
  'youtube-short':
    'A YouTube Short carries #shorts and up to two more hashtags.',
  'youtube-post': 'A YouTube community post carries up to three hashtags.',
};

// How each platform's words are written, for rewrites.
const WAYS = {
  x: 'X: at most 280 characters, a link counting as 23 and an emoji as 2; the first line is the hook.',
  threads: 'Threads: at most 500 characters, conversational.',
  linkedin:
    'LinkedIn: the first line or two (about 200 characters, before "…more") carry the hook; short paragraphs with a blank line between them.',
  instagram:
    'Instagram: a caption whose first line carries the hook (two lines show before "… more"); links aren\'t clickable, so it points to the link in bio; hashtags at the end. A caption that opens with a comment keyword ("Comment WORD and I\'ll send you …") keeps that line first, word for word.',
  tiktok:
    'TikTok: a caption of a few short lines; hashtags at the end; links aren\'t clickable. A caption that opens with a comment keyword ("Comment WORD and I\'ll send you …") keeps that line first, word for word.',
  youtube:
    'YouTube: a video\'s description, its first two lines carrying the hook and any must-have link (they show before "...more"), then what the video covers, links and its chapters as "0:00 Title" lines; a comment is the pinned one.',
  'youtube-short': 'YouTube Shorts: a title that reads over the video.',
  'youtube-post':
    'A YouTube community post: a few sentences for the channel, ending on a question.',
};

/** The most characters item `index` of a post on `platform` may have: a
    comment's own limit where it isn't a thread. */
const limitOf = (platform, index) =>
  index && !THREADED.includes(platform)
    ? COMMENT_LIMITS[platform]
    : LIMITS[platform];

/** How item `index` is written: the platform's way for a post or a
    thread's reply, else as the author's own comment under it. */
function wayOf(platform, index) {
  if (!index || THREADED.includes(platform)) return WAYS[platform];
  const bio = platform === 'instagram' || platform === 'tiktok';
  return `${PLATFORM_LABEL[platform]}: the author's own comment under their post, short and useful; ${bio ? "links aren't clickable there, so it points to the link in bio" : 'links written out in full'}.`;
}

/** The post's other items, around the one asked about, for context. */
function threadOf(thread = [], index, platform) {
  return thread
    .map((t, i) =>
      i === index || !String(t).trim()
        ? ''
        : `<item name="${partName(platform, i)}">\n${String(t).trim()}\n</item>`,
    )
    .filter(Boolean)
    .join('\n');
}

/** How Claude suggests `n` hashtags for a post on `platform`. */
const tagRules = (platform, n) => `${TAG_WAYS[platform]}

Suggest ${n === TAGS_MAX ? `up to ${n}` : n} hashtags, most useful first: tags people on ${PLATFORM_LABEL[platform]} really follow and search for on this post's subject, the specific before the broad, and the product's or brand's own tag when it has one. Never a made-up phrase glued into one tag, never a tag already in the post, and follow what they want if they say.`;
const TAGS_FIELD =
  'tags: each { tag: without the #, in the case people write it, such as ClaudeCode or gamedev; why: what it reaches, in under eight words, lower case, no full stop }.';
/** How Claude rewrites item `index` on `platform`. */
function rewriteRules(platform, index, instruction) {
  const limit = limitOf(platform, index);
  return `Give ${REWRITES} rewrites of their words. Each is a light edit, not a new post: keep their voice, every fact, figure and name, every link, @mention, hashtag, emoji that carries meaning and [bracket] still to be filled in, and change only what its one correction needs. Make each a different correction, chosen for what these words need most: such as a stronger first line, a clearer or shorter sentence, a sharper ask at the end, fixing grammar or a typo, cutting filler or a cliché, or fitting the platform's limit. ${instruction.trim() ? 'Every one also does what they want.' : ''}

Write for the platform. ${wayOf(platform, index)}${limit ? ` Every rewrite fits in ${limit.toLocaleString('en-US')} characters${platform === 'x' ? ' as X counts them' : ''}.` : ''} Plain text with line breaks as they'd type it: no Markdown, no ** or # headings, and their own line breaks kept unless the correction is about them.`;
}
const OPTIONS_FIELD =
  'options: each { text: the whole item rewritten; note: its correction in two to five words, starting with a capital and with no full stop, such as "Stronger first line" or "Tighter second sentence" }.';

/** The system prompt and what Claude reads, for `mode` on item `index`. */
export function postSuggestPrompt({
  mode,
  platform,
  index = 0,
  text = '',
  title = '',
  thread = [],
  instruction = '',
}) {
  const label = PLATFORM_LABEL[platform];
  const part = partName(platform, index);
  const around = threadOf(thread, index, platform);
  const tag = mode === 'rewrite' ? 'words' : 'post';
  const lines = [
    `Platform: ${label}`,
    `This is the ${part.toLowerCase()}${index ? '' : ' of the post'}.`,
    title.trim() ? `Its title: ${clean(title, 300)}` : '',
    around ? `The rest of the post, for context:\n${around}` : '',
    instruction.trim()
      ? `What they want: ${clean(instruction, INSTRUCTION_MAX)}`
      : '',
    `<${tag}>\n${text.trim() || '(no words yet)'}\n</${tag}>`,
  ];
  const content = lines.filter(Boolean).join('\n\n');
  if (mode === 'hashtags')
    return {
      system: `You suggest hashtags for one social post on ${label}. ${tagRules(platform, TAGS_MAX)}

${TAGS_FIELD}
advice: one sentence under 100 characters on how many of these to add here, counting the hashtags the post already has against that number, or which to swap in.`,
      content,
    };
  if (mode === 'auto')
    return {
      system: `You suggest edits and hashtags for one item of someone's social post on ${label}, in their voice: they wrote it and will post it as their own.

${text.trim() ? rewriteRules(platform, index, instruction) : 'It has no words yet, so give no rewrites.'}

Then hashtags for it, for them to pick from. ${tagRules(platform, AUTO_TAGS)}

${OPTIONS_FIELD}
${TAGS_FIELD}`,
      content,
    };
  return {
    system: `You suggest edits to one item of someone's social post on ${label}, in their voice: they wrote it and will post it as their own.

${rewriteRules(platform, index, instruction)}

${OPTIONS_FIELD}`,
    content,
  };
}

export const SUGGEST_SCHEMAS = {
  hashtags: {
    type: 'object',
    properties: {
      tags: {
        type: 'array',
        items: {
          type: 'object',
          properties: { tag: { type: 'string' }, why: { type: 'string' } },
          required: ['tag', 'why'],
          additionalProperties: false,
        },
      },
      advice: { type: 'string' },
    },
    required: ['tags', 'advice'],
    additionalProperties: false,
  },
  rewrite: {
    type: 'object',
    properties: {
      options: {
        type: 'array',
        items: {
          type: 'object',
          properties: { text: { type: 'string' }, note: { type: 'string' } },
          required: ['text', 'note'],
          additionalProperties: false,
        },
      },
    },
    required: ['options'],
    additionalProperties: false,
  },
};
SUGGEST_SCHEMAS.auto = {
  type: 'object',
  properties: {
    options: SUGGEST_SCHEMAS.rewrite.properties.options,
    tags: SUGGEST_SCHEMAS.hashtags.properties.tags,
  },
  required: ['options', 'tags'],
  additionalProperties: false,
};

const TAG_RE = /^[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*$/u;
/** Claude's answer kept to what the editor can offer. Hashtags: { tags:
    [{ tag, why }], advice }. Rewrites: { options: [{ text, note }] }.
    Both (`auto`): { options, tags }, up to AUTO_TAGS of them. */
export function resolvePostSuggest(
  raw,
  { mode, platform, index = 0, text = '', title = '' },
) {
  if (mode === 'auto') {
    // Both, as many of each as hold up; an error only when neither does.
    const got = (f) => {
      try {
        return f();
      } catch {
        return null;
      }
    };
    const tags =
      got(() => tagsOf(raw, platform, text, title).slice(0, AUTO_TAGS)) || [];
    const options = text.trim()
      ? got(() => rewritesOf(raw, platform, index, text)) || []
      : [];
    if (!tags.length && !options.length)
      throw unsafe('Claude had nothing to suggest for this one. Try again.');
    return { options, tags };
  }
  if (mode === 'hashtags') {
    const tags = tagsOf(raw, platform, text, title);
    const advice = clean(raw?.advice, 200);
    // A sentence cut short ends at a word.
    return {
      tags,
      advice:
        advice.length > 160
          ? advice.slice(0, 159).replace(/\s+\S*$/, '') + '…'
          : advice,
    };
  }
  return { options: rewritesOf(raw, platform, index, text) };
}
/** Claude's hashtags, each a real tag once, none the post has. */
function tagsOf(raw, platform, text, title) {
  const have = new Set(
    textParts(`${title}\n${text}`, platform)
      .filter((p) => p.type === 'tag')
      .map((p) => p.text.slice(1).toLowerCase()),
  );
  const tags = [];
  for (const t of Array.isArray(raw?.tags) ? raw.tags : []) {
    const tag = String(t?.tag ?? '')
      .trim()
      .replace(/^#+/, '')
      .replace(/\s+/g, '');
    if (!TAG_RE.test(tag) || tag.length > 60 || have.has(tag.toLowerCase()))
      continue;
    have.add(tag.toLowerCase());
    tags.push({ tag, why: clean(t.why, 80).replace(/[.。]$/, '') });
    if (tags.length === TAGS_MAX) break;
  }
  if (!tags.length)
    throw unsafe(
      'Claude had no hashtags to add to this one. Try again, or say what it’s about.',
    );
  return tags;
}
/** Claude's rewrites, each different from the words and each other,
    within the platform's limit when the words were. */
function rewritesOf(raw, platform, index, text) {
  const limit = limitOf(platform, index);
  const fits = (s) =>
    !limit ||
    postLength(s, platform) <= limit ||
    postLength(text, platform) > limit;
  const was = text.replace(/\s+$/, '');
  const seen = new Set([was]);
  const options = [];
  for (const o of Array.isArray(raw?.options) ? raw.options : []) {
    let t = String(o?.text ?? '')
      .replace(/\r\n?/g, '\n')
      .replace(/^\s*\n|\s+$/g, '');
    const fenced = /^```[a-z]*\n([\s\S]*?)\n```$/i.exec(t);
    if (fenced) t = fenced[1].trim();
    if (!t || seen.has(t) || !fits(t)) continue;
    seen.add(t);
    options.push({
      text: t.slice(0, TEXT_MAX),
      note: clean(o.note, 60).replace(/[.。]$/, '') || 'Rewritten',
    });
    if (options.length === REWRITES) break;
  }
  if (!options.length)
    throw unsafe('Claude’s rewrites didn’t fit this post. Try again.');
  return options;
}

async function askClaude(system, content, schema) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'post-ideas');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 8000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content }],
  });
  if (message.stop_reason === 'refusal')
    throw unsafe('Claude declined to suggest changes to this post.');
  if (message.stop_reason === 'max_tokens')
    throw unsafe('This post is too long for suggestions in one go.');
  return JSON.parse(
    message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(''),
  );
}

/** Hashtags, rewrites or both for item `index` of a post: what the editor
    offers. `ask` is Claude, or a stand-in in tests. */
export async function suggestPost(body, ask = askClaude) {
  const { system, content } = postSuggestPrompt(body);
  const raw = await ask(system, content, SUGGEST_SCHEMAS[body.mode]);
  return resolvePostSuggest(raw, body);
}
