import { claude } from './anthropic.js';
import sharp from 'sharp';

/* The words in a picture, for the Edit text tool: Claude reads them once, each
   line with the box it sits in, so someone can retype a line and only that
   box changes. */

const SYSTEM = `You read the words in a picture so someone can change them.

List each line of text you can read, top to bottom. A line is words set together on one baseline: a headline wrapped over two rows is two lines. Keep separate things separate, such as a title and its subtitle, or two labels side by side.

For each line:
- text: exactly as it's written, with its capitals and punctuation. Don't correct it.
- x, y, width, height: the tight box around that line's letters, as shares of the picture's width and height from its top left, each from 0 to 1. Measure carefully: the box should touch the letters on all sides, and hold nothing else.

Skip text too small or blurred to read for certain, and anything that's only a pattern. If there's no text, give an empty list.`;

const LINE = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    x: { type: 'number' },
    y: { type: 'number' },
    width: { type: 'number' },
    height: { type: 'number' },
  },
  required: ['text', 'x', 'y', 'width', 'height'],
  additionalProperties: false,
};
const SCHEMA = {
  type: 'object',
  properties: { lines: { type: 'array', items: LINE } },
  required: ['lines'],
  additionalProperties: false,
};
// As a picture goes to Claude at its sharpest, and the most lines a picture lists.
const READ_PX = 1568;
const MOST_LINES = 40;
// Sonnet 5.6 list prices, USD per million tokens.
const PRICE = { in: 2, out: 10 };

/** Claude's answer, kept to boxes that are on the picture and hold something. */
export function cleanLines(lines) {
  const share = (v) => Math.min(1, Math.max(0, Number(v) || 0));
  return (Array.isArray(lines) ? lines : [])
    .map((l) => {
      const x = share(l?.x),
        y = share(l?.y);
      return {
        text: String(l?.text || '')
          .trim()
          .slice(0, 300),
        x,
        y,
        width: Math.min(1 - x, share(l?.width)),
        height: Math.min(1 - y, share(l?.height)),
      };
    })
    .filter((l) => l.text && l.width > 0.001 && l.height > 0.001)
    .slice(0, MOST_LINES);
}

/** The lines of text in picture `image` (its bytes): { lines, usage }. */
export async function readPictureText({ image }) {
  const client = claude({ timeout: 90000, maxRetries: 1 }, 'picture-text');
  const shown = await sharp(image)
    .rotate()
    .resize(READ_PX, READ_PX, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 90 })
    .toBuffer();
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 4000,
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: shown.toString('base64'),
            },
          },
          { type: 'text', text: 'List the lines of text in this picture.' },
        ],
      },
    ],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(new Error('Claude declined to read this picture.'), {
      status: 400,
    });
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  const u = message.usage || {};
  return {
    lines: cleanLines(JSON.parse(text).lines),
    usage: {
      input: u.input_tokens || 0,
      output: u.output_tokens || 0,
      usd:
        Math.round(
          (((u.input_tokens || 0) * PRICE.in +
            (u.output_tokens || 0) * PRICE.out) /
            1e6) *
            1e6,
        ) / 1e6,
    },
  };
}

const FIND_SYSTEM = `You find one thing in a picture so that only it gets edited.

Give the tight box around what's asked for, including all of it and nothing else that isn't touching it, as shares of the picture's width and height from its top left, each from 0 to 1.

If it isn't in the picture, say found: false, with the box all zeros.`;
const FIND_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean' },
    x: { type: 'number' },
    y: { type: 'number' },
    width: { type: 'number' },
    height: { type: 'number' },
  },
  required: ['found', 'x', 'y', 'width', 'height'],
  additionalProperties: false,
};
// How much room a found box gets on each side, as a share of its own size.
const FIND_ROOM = 0.06;

/** Claude's box round something, with a little room, kept on the picture; null
    if it isn't there. */
export function foundBox(answer) {
  if (!answer?.found) return null;
  const share = (v) => Math.min(1, Math.max(0, Number(v) || 0));
  const x = share(answer.x),
    y = share(answer.y),
    w = Math.min(1 - x, share(answer.width)),
    h = Math.min(1 - y, share(answer.height));
  if (w < 0.002 || h < 0.002) return null;
  const left = Math.max(0, x - w * FIND_ROOM),
    top = Math.max(0, y - h * FIND_ROOM);
  return {
    x: left,
    y: top,
    width: Math.min(1 - left, w * (1 + FIND_ROOM * 2)),
    height: Math.min(1 - top, h * (1 + FIND_ROOM * 2)),
  };
}

/** Where `what` is in picture `image` (its bytes): { box, usage }, `box` in
    shares, or null if it isn't there. */
export async function findInPicture({ image, what }) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'picture-find');
  const shown = await sharp(image)
    .rotate()
    .resize(READ_PX, READ_PX, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 90 })
    .toBuffer();
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 400,
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: FIND_SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: FIND_SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: shown.toString('base64'),
            },
          },
          { type: 'text', text: `Find: ${String(what).slice(0, 200)}` },
        ],
      },
    ],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(new Error('Claude declined to look at this picture.'), {
      status: 400,
    });
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  const u = message.usage || {};
  return {
    box: foundBox(JSON.parse(text)),
    usage: {
      usd:
        Math.round(
          (((u.input_tokens || 0) * PRICE.in +
            (u.output_tokens || 0) * PRICE.out) /
            1e6) *
            1e6,
        ) / 1e6,
    },
  };
}
