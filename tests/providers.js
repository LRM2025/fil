import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

/* Pretend providers: every request Fil sends to an AI provider is answered
   here instead, with a picture, a voice, a page or words made on the spot.
   Nothing reaches the network and nothing is spent.

   The tests use it, and `npm run pretend` starts Fil on it, to see how
   everything looks and works without a key. Any key is taken, except one
   with “wrong” in it, which every provider turns down. As the real ones
   would, they turn down a link to a file on this computer: they couldn't
   open it. */

const PAPER = [
  ['#1d2b3a', '#d98a52', '#f3dcc0'],
  ['#20332c', '#7fae8a', '#eef0dc'],
  ['#3a2430', '#c9657a', '#f6dfd8'],
  ['#222a4a', '#7c93d6', '#e6ebf7'],
];
const escape = (s) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
let made = 0;

/** A picture `w` by `h`: hills under a sun, with the words it was asked for. */
export async function picture(
  words = '',
  { w = 1024, h = 1024, format = 'png' } = {},
) {
  const [dark, mid, light] = PAPER[made++ % PAPER.length];
  const line = escape(String(words).replace(/\s+/g, ' ').trim().slice(0, 48));
  const size = Math.round(Math.min(w, h) / 26);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${mid}"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <circle cx="${w * 0.7}" cy="${h * 0.32}" r="${Math.min(w, h) * 0.11}" fill="${light}"/>
    <path d="M0 ${h * 0.62} C ${w * 0.25} ${h * 0.45} ${w * 0.4} ${h * 0.7} ${w * 0.62} ${h * 0.56} S ${w * 0.9} ${h * 0.5} ${w} ${h * 0.6} V ${h} H 0Z" fill="${mid}"/>
    <path d="M0 ${h * 0.78} C ${w * 0.3} ${h * 0.62} ${w * 0.55} ${h * 0.88} ${w} ${h * 0.7} V ${h} H 0Z" fill="${dark}"/>
    <text x="${w * 0.05}" y="${h * 0.94}" font-family="sans-serif" font-size="${size}" fill="${light}">${line}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).toFormat(format).toBuffer();
}

/** `seconds` of a quiet tone, as a WAV. */
export function tone(seconds = 2, rate = 22050) {
  const n = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + n * 2, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const edge = Math.min(1, t * 8, (seconds - t) * 8);
    out.writeInt16LE(
      Math.round(
        Math.sin(2 * Math.PI * (220 + 40 * Math.sin(t * 5)) * t) * 5000 * edge,
      ),
      44 + i * 2,
    );
  }
  return out;
}

// Written as a real site's page is (SITE_RULES in server/code.js), so the
// canvas takes it apart into a page, its design system and its data.
const HOURS = [
  { slug: 'weekdays', day: 'Weekdays', open: '8 to 6' },
  { slug: 'saturday', day: 'Saturday', open: '9 to 4' },
  { slug: 'sunday', day: 'Sunday', open: 'Closed' },
];
const PAGE = (title) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fieldnote — ${escape(title)}</title>
<style data-fil-tokens>
  :root { --color-ink: #1d2b3a; --color-paper: #f7f1e6; --color-clay: #b85c38; --font-display: Georgia, serif; --font-text: Georgia, serif; --radius-button: 8px; }
</style>
<style data-fil-css="nav-bar">
  .fc-nav-bar { display: flex; justify-content: space-between; max-width: 1040px; margin: 0 auto; padding: 32px 24px; }
  .fc-nav-bar a { color: var(--color-ink); }
</style>
<style data-fil-css="button">
  .fc-button { display: inline-block; margin-top: 16px; padding: 12px 20px; border-radius: var(--radius-button); color: var(--color-paper); background: var(--color-clay); text-decoration: none; }
</style>
<style data-fil-css="day-card">
  .fc-day-card { padding-top: 16px; border-top: 1px solid var(--color-ink); }
</style>
<script type="application/json" data-fil-data>${JSON.stringify({ site: { name: 'Fieldnote' }, hours: HOURS })}</script>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 18px/1.6 var(--font-text); color: var(--color-ink); background: var(--color-paper); }
  section, footer { max-width: 1040px; margin: 0 auto; padding: 32px 24px; }
  h1 { font: 700 clamp(40px, 7vw, 84px)/1.02 var(--font-display); margin: 8vh 0 16px; max-width: 14ch; }
  .three { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 24px; }
</style>
</head>
<body>
<header class="fc-nav-bar" data-fil-component="nav-bar"><strong data-fil-bind="site.name">Fieldnote</strong><nav><a href="index.html" aria-current="page">Home</a></nav></header>
<section><h1>${escape(title)}</h1><p>A pretend page, made without a provider, to see how Fil works with one.</p><a class="fc-button" data-fil-component="button" data-fil-part="p1" href="#hours">See the hours</a></section>
<section class="three" id="hours" data-fil-each="hours">${HOURS.map((h, i) => `<article class="fc-day-card" data-fil-component="day-card" data-fil-i="${i}"><h2 data-fil-part="p1" data-fil-bind="day">${h.day}</h2><p data-fil-part="p2" data-fil-bind="open">${h.open}</p></article>`).join('')}</section>
<footer data-fil-bind="site.name">Fieldnote</footer>
</body>
</html>`;

const LINES = {
  reply: 'This is a pretend reply: no model was asked, and nothing was spent.',
  text: 'This is a pretend reply: no model was asked, and nothing was spent.',
  summary:
    'The prompt says what it wants clearly. One or two details would help.',
  question: 'Which way should it go?',
  title: 'A quiet morning',
  label: 'Warmer light',
  prompt:
    'The same scene in warm morning light, seen from a little further back',
  actions: '[]',
};
/** Something that fits JSON schema `s`, as a reply would. */
function fill(s, name = '') {
  if (!s) return null;
  if (s.const !== undefined) return s.const;
  if (s.enum)
    return s.enum.includes(null)
      ? null
      : s.enum.includes('improve')
        ? 'improve'
        : s.enum[0];
  if (s.anyOf || s.oneOf) {
    const any = s.anyOf || s.oneOf;
    return any.some((x) => x.type === 'null') ? null : fill(any[0], name);
  }
  const type = Array.isArray(s.type)
    ? s.type.includes('null')
      ? 'null'
      : s.type[0]
    : s.type;
  if (type === 'object')
    return Object.fromEntries(
      (s.required || Object.keys(s.properties || {})).map((k) => [
        k,
        fill(s.properties[k], k),
      ]),
    );
  if (type === 'array')
    return ['options', 'ideas', 'variations', 'titles'].includes(name)
      ? [fill(s.items, name), fill(s.items, name)]
      : [];
  if (type === 'string') return LINES[name] ?? '';
  if (type === 'integer' || type === 'number') return s.minimum ?? 0;
  if (type === 'boolean') return false;
  return null;
}

const wordsOf = (content) =>
  typeof content === 'string'
    ? content
    : (content || [])
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n');

const HEADLINE = (asked) =>
  /coffee|bakery|cafe/i.test(asked)
    ? 'Coffee, from seven'
    : 'Open early, close late';
const page = (asked) => '```html\n' + PAGE(HEADLINE(asked)) + '\n```';

// Slides, as DECK_SYSTEM (server/code.js) asks for them.
const deck = (asked) =>
  JSON.stringify({
    title: HEADLINE(asked),
    theme: 'paper',
    slides: [
      {
        layout: 'title',
        label: 'Fieldnote',
        title: HEADLINE(asked),
        subtitle: 'A small bar on a quiet street.',
        notes: 'Say who it is for first.',
      },
      {
        layout: 'agenda',
        title: 'Agenda',
        items: [
          { title: 'The street' },
          { title: 'The bar' },
          { title: 'The first month' },
        ],
      },
      {
        layout: 'cards',
        label: 'The bar',
        title: 'Three things, made well',
        items: [
          { title: 'Filter', text: 'One roast, changed each week.' },
          { title: 'Espresso', text: 'Short, with a glass of water.' },
          { title: 'Toast', text: 'Bread from two doors down.' },
        ],
      },
      {
        layout: 'timeline',
        label: 'The first month',
        title: 'Open early, then listen',
        items: [
          {
            label: 'Week 1',
            title: 'Doors',
            text: 'Open at seven for neighbours.',
          },
          {
            label: 'Week 2',
            title: 'Hours',
            text: 'Keep the ones people use.',
          },
          { label: 'Week 4', title: 'Menu', text: 'Drop what nobody orders.' },
        ],
      },
      {
        layout: 'closing',
        title: 'See you at seven.',
        subtitle: 'The door is on the left.',
      },
    ],
  });

/** What Claude says to `body`: JSON when a shape is asked for, words in a
    chat with tools, slides when it's told to make slides, else a page. */
function claudeText(body) {
  const shape = body.output_config?.format?.schema;
  if (shape) return JSON.stringify(fill(shape));
  if (body.tools?.length) return LINES.reply;
  if (/^You make slide decks/.test(wordsOf(body.system)))
    return deck(wordsOf(body.messages?.at(-1)?.content));
  return page(wordsOf(body.messages?.at(-1)?.content));
}

/** `events`, sent one by one as they'd be written. */
const stream = (events) =>
  new Response(
    new ReadableStream({
      async start(to) {
        const say = new TextEncoder();
        for (const [type, data] of events) {
          to.enqueue(
            say.encode(
              (type ? `event: ${type}\n` : '') +
                `data: ${JSON.stringify(data)}\n\n`,
            ),
          );
          await new Promise((done) => setTimeout(done, 12));
        }
        to.close();
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
const parts = (text) => text.match(/[\s\S]{1,160}/g);

function claude(body) {
  const text = claudeText(body);
  const usage = {
    input_tokens: 1200,
    output_tokens: Math.ceil(text.length / 4),
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
  };
  const message = {
    id: 'msg_pretend',
    type: 'message',
    role: 'assistant',
    model: body.model,
    content: [{ type: 'text', text }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage,
  };
  if (!body.stream) return Response.json(message);
  return stream(
    [
      [
        'message_start',
        {
          message: {
            ...message,
            content: [],
            stop_reason: null,
            usage: { ...usage, output_tokens: 1 },
          },
        },
      ],
      [
        'content_block_start',
        { index: 0, content_block: { type: 'text', text: '' } },
      ],
      ...parts(text).map((part) => [
        'content_block_delta',
        { index: 0, delta: { type: 'text_delta', text: part } },
      ]),
      ['content_block_stop', { index: 0 }],
      [
        'message_delta',
        {
          delta: { stop_reason: 'end_turn', stop_sequence: null },
          usage: { output_tokens: usage.output_tokens },
        },
      ],
      ['message_stop', {}],
    ].map(([type, data]) => [type, { type, ...data }]),
  );
}

/** A page from a chat completion (Grok, Kimi, MiniMax, Muse Spark). */
function completion(body) {
  const text = page(wordsOf(body.messages?.at(-1)?.content));
  const usage = {
    prompt_tokens: 1200,
    completion_tokens: 900,
    total_tokens: 2100,
  };
  return stream([
    ...parts(text).map((content) => [
      '',
      { choices: [{ index: 0, delta: { content } }] },
    ]),
    ['', { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage }],
  ]);
}

const shapeOf = (ratio, side = 1024) => {
  const [a, b] = String(ratio || '1:1')
    .split(':')
    .map(Number);
  if (!(a > 0 && b > 0)) return { w: side, h: side };
  return a >= b
    ? { w: side, h: Math.round((side * b) / a / 16) * 16 }
    : { w: Math.round((side * a) / b / 16) * 16, h: side };
};
const TOKENS = {
  total_input_tokens: 400,
  output_tokens_by_modality: [{ modality: 'image', tokens: 1120 }],
};
// What's being made, by its id: the words asked for and the picture's size.
const tasks = new Map();
const task = (what) => {
  const id = `pretend-${randomUUID()}`;
  tasks.set(id, { ...what, asked: 0 });
  return id;
};
const known = (id) => tasks.get(id);
// Asked after once while it's being made, then done.
const done = (id) => known(id) && known(id).asked++ > 0;
const gone = () =>
  Response.json(
    { error: { message: 'No such task.' }, message: 'No such task.' },
    { status: 404 },
  );
const file = (data, type) =>
  new Response(data, {
    headers: { 'content-type': type, 'content-length': String(data.length) },
  });

const askedFor = new Map(); // a run's key → what it asked for
const own = (path) => readFile(new URL(path, import.meta.url));
const clip = async (t) =>
  file(
    await own(`./files/clip-${t?.h > t?.w ? 'tall' : 'wide'}.mp4`),
    'video/mp4',
  );
const model = async () =>
  file(await own('../public/templates/3d/char-fox.glb'), 'model/gltf-binary');
// Something on a provider's file server: a picture, a clip, a sound or a model.
const at = (host, id, kind) => `https://${host}/pretend/${id}.${kind}`;
const b64 = async (words, size) =>
  (await picture(words, size)).toString('base64');
const SPOKEN = 'This is a pretend recording, said word by word.'
  .split(' ')
  .map((text, i) => ({
    text,
    type: 'word',
    start: i * 0.32,
    end: i * 0.32 + 0.28,
  }));

// Each provider's address, and what it says there.
const ROUTES = [
  // Files, wherever they're kept.
  [
    /\/pretend\/([\w-]+)\.(png|mp4|wav|glb)$/,
    async ({ match: [, id, kind] }) => {
      const t = known(id) || {};
      if (kind === 'mp4') return clip(t);
      if (kind === 'wav') return file(tone(3), 'audio/wav');
      if (kind === 'glb') return model();
      return file(await picture(t.words, t), 'image/png');
    },
  ],

  // A place a provider gave for a file: taken, and there at its address after.
  [
    /\/pretend-upload\/([\w-]+)/,
    async ({ sent, match: [, id] }) => {
      if (!known(id) || !(sent.byteLength > 0)) return gone();
      known(id).kept = true;
      return new Response(null, { status: 200 });
    },
  ],

  [
    /^https:\/\/api\.anthropic\.com\/v1\/messages/,
    async ({ json }) => claude(json),
  ],

  // OpenAI: pictures, voices, pages and transcripts.
  [
    /^https:\/\/api\.openai\.com\/v1\/images\/(generations|edits)$/,
    async ({ json, form }) => {
      const asked = json || Object.fromEntries(form);
      const [w, h] = /^\d+x\d+$/.test(asked.size || '')
        ? asked.size.split('x').map(Number)
        : [1024, 1024];
      const format =
        asked.output_format === 'jpeg' ? 'jpeg' : asked.output_format || 'png';
      const data = await Promise.all(
        Array.from({ length: Number(asked.n) || 1 }, async () => ({
          b64_json: await b64(asked.prompt, { w, h, format }),
        })),
      );
      return Response.json({
        data,
        usage: {
          input_tokens: 60,
          output_tokens: 1300,
          total_tokens: 1360,
          input_tokens_details: { text_tokens: 60, image_tokens: 0 },
        },
      });
    },
  ],
  [
    /^https:\/\/api\.openai\.com\/v1\/audio\/speech/,
    async () => file(tone(), 'audio/wav'),
  ],
  [
    /^https:\/\/api\.openai\.com\/v1\/responses$/,
    async ({ json }) => {
      const text = page(json.input?.[0]?.content?.at(-1)?.text || '');
      const id = task({ text, model: json.model, metadata: json.metadata });
      return stream([
        [
          'response.created',
          { type: 'response.created', response: { id, status: 'in_progress' } },
        ],
        ...parts(text).map((delta) => [
          'response.output_text.delta',
          { type: 'response.output_text.delta', delta },
        ]),
        [
          'response.completed',
          { type: 'response.completed', response: { id, status: 'completed' } },
        ],
      ]);
    },
  ],
  [
    /^https:\/\/api\.openai\.com\/v1\/responses\/([\w-]+)$/,
    async ({ match: [, id] }) => {
      const t = known(id);
      if (!t) return gone();
      return Response.json({
        id,
        status: 'completed',
        model: t.model,
        metadata: t.metadata,
        output: [
          { type: 'message', content: [{ type: 'output_text', text: t.text }] },
        ],
        usage: { input_tokens: 1200, output_tokens: 900 },
      });
    },
  ],

  // Google: pictures, clips, transcripts, pages, voices and music.
  [
    /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/interactions/,
    async ({ json }) => {
      const words = Array.isArray(json.input)
        ? json.input.find((b) => b.type === 'text')?.text
        : json.input;
      if (json.generation_config?.transcription_config)
        return Response.json({
          status: 'completed',
          steps: [
            {
              content: [
                {
                  type: 'text',
                  annotations: SPOKEN.map((w) => ({
                    type: 'word_info',
                    text: w.text,
                    start_offset: `${w.start}s`,
                    end_offset: `${w.end}s`,
                  })),
                },
              ],
            },
          ],
        });
      if (json.response_format?.type === 'image') {
        const type = json.response_format.mime_type;
        const data = await b64(words, {
          ...shapeOf(json.response_format.aspect_ratio),
          format: type === 'image/png' ? 'png' : 'jpeg',
        });
        return Response.json({
          status: 'completed',
          steps: [{ content: [{ type: 'image', mime_type: type, data }] }],
          usage: TOKENS,
        });
      }
      const shape = shapeOf(json.response_format?.aspect_ratio || '16:9');
      return Response.json({
        status: 'completed',
        steps: [
          {
            content: [
              {
                type: 'video',
                mime_type: 'video/mp4',
                data: Buffer.from(
                  await (await clip(shape)).arrayBuffer(),
                ).toString('base64'),
              },
            ],
          },
        ],
        usage: {
          total_input_tokens: 400,
          output_tokens_by_modality: [{ modality: 'video', tokens: 29000 }],
        },
      });
    },
  ],
  [
    /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/([\w.-]+):(stream)?[gG]enerateContent/,
    async ({ json, match }) => {
      const usageMetadata = {
        promptTokenCount: 1200,
        candidatesTokenCount: 900,
      };
      const said = (list, more) => ({
        candidates: [{ content: { parts: list }, ...more }],
        usageMetadata,
      });
      if (json.generationConfig?.responseModalities?.includes('AUDIO'))
        return Response.json(
          said([
            {
              inlineData: {
                mimeType: 'audio/wav',
                data: tone(3).toString('base64'),
              },
            },
          ]),
        );
      if (!match[2])
        return Response.json(
          said([
            {
              text: JSON.stringify(
                fill(json.generationConfig?.responseJsonSchema) || {},
              ),
            },
          ]),
        );
      return stream([
        ...parts(page(json.contents?.[0]?.parts?.at(-1)?.text || '')).map(
          (text) => ['', said([{ text }])],
        ),
        ['', said([], { finishReason: 'STOP' })],
      ]);
    },
  ],

  // ElevenLabs: voices, sounds, music, captions and dubbing.
  [
    /^https:\/\/api\.elevenlabs\.io\/v1\/(text-to-speech|sound-generation|music)/,
    async () => file(tone(3), 'audio/wav'),
  ],
  [
    /^https:\/\/api\.elevenlabs\.io\/v1\/(speech-to-text|forced-alignment)/,
    async () =>
      Response.json({
        language_code: 'eng',
        text: SPOKEN.map((w) => w.text).join(' '),
        words: SPOKEN,
      }),
  ],
  // (No pass is given: with one, the page would send ElevenLabs its sound.)
  [
    /^https:\/\/api\.elevenlabs\.io\/v1\/single-use-token\//,
    async () =>
      Response.json(
        { detail: { message: 'Pretend providers don’t listen.' } },
        { status: 503 },
      ),
  ],
  [
    /^https:\/\/api\.elevenlabs\.io\/v1\/dubbing\/([\w-]+)\/audio/,
    async () => file(tone(4), 'audio/wav'),
  ],
  [
    /^https:\/\/api\.elevenlabs\.io\/v1\/dubbing\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json({
        dubbing_id: id,
        status: done(id) ? 'dubbed' : 'dubbing',
      }),
  ],
  [
    /^https:\/\/api\.elevenlabs\.io\/v1\/dubbing$/,
    async () =>
      Response.json({ dubbing_id: task({}), expected_duration_sec: 4 }),
  ],

  // xAI: pictures, clips, voices, captions and pages.
  [
    /^https:\/\/api\.x\.ai\/v1\/(chat\/completions)$/,
    async ({ json }) => completion(json),
  ],
  [/^https:\/\/api\.x\.ai\/v1\/tts$/, async () => file(tone(3), 'audio/wav')],
  [
    /^https:\/\/api\.x\.ai\/v1\/stt$/,
    async () => Response.json({ words: SPOKEN }),
  ],
  [
    /^https:\/\/api\.x\.ai\/v1\/images\/(generations|edits)$/,
    async ({ json }) => {
      const data = await Promise.all(
        Array.from({ length: json.n || 1 }, async () => ({
          b64_json: await b64(json.prompt, {
            ...shapeOf(json.aspect_ratio),
            format: 'jpeg',
          }),
        })),
      );
      return Response.json({
        data,
        usage: { cost_in_usd_ticks: 2e8 * data.length },
      });
    },
  ],
  [
    /^https:\/\/api\.x\.ai\/v1\/videos\/(generations|edits|extensions)$/,
    async ({ json }) =>
      Response.json({ request_id: task(shapeOf(json.aspect_ratio || '16:9')) }),
  ],
  [
    /^https:\/\/api\.x\.ai\/v1\/videos\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json(
        done(id)
          ? {
              status: 'done',
              video: { url: at('vidgen.x.ai', id, 'mp4'), duration: 5 },
              usage: { cost_in_usd_ticks: 25e8 },
            }
          : { status: 'pending' },
      ),
  ],

  // Black Forest Labs.
  [
    /^https:\/\/api\.bfl\.ai\/v1\/flux-3-(image|video)$/,
    async ({ json, match }) => {
      const id = task({
        words: json.prompt,
        kind: match[1],
        ...shapeOf(json.aspect_ratio),
      });
      return Response.json({
        id,
        polling_url: `https://api.bfl.ai/v1/get_result?id=${id}`,
        cost: 4,
      });
    },
  ],
  [
    /^https:\/\/api\.bfl\.ai\/v1\/get_result/,
    async ({ url }) => {
      const id = url.searchParams.get('id');
      if (!known(id))
        return Response.json({ id, status: 'Task not found' }, { status: 404 });
      const kind = known(id).kind === 'video' ? 'mp4' : 'png';
      return Response.json(
        done(id)
          ? {
              id,
              status: 'Ready',
              result: { sample: at('delivery.eu.bfl.ai', id, kind) },
              cost: 4,
            }
          : { id, status: 'Generating', progress: 0.5 },
      );
    },
  ],

  // BytePlus: Seedream and Seedance.
  [
    /^https:\/\/ark\.ap-southeast\.bytepluses\.com\/api\/v3\/images\/generations$/,
    async ({ json }) => {
      const [w, h] = /^\d+x\d+$/.test(json.size || '')
        ? json.size.split('x').map(Number)
        : [1024, 1024];
      const id = task({ words: json.prompt, w, h });
      return Response.json({
        data: [
          {
            url: at('ark-content.tos-ap-southeast-1.volces.com', id, 'png'),
            size: `${w}x${h}`,
          },
        ],
        usage: { generated_images: 1 },
      });
    },
  ],
  [
    /^https:\/\/ark\.ap-southeast\.bytepluses\.com\/api\/v3\/contents\/generations\/tasks$/,
    async ({ json }) =>
      Response.json({
        id: task({
          ...shapeOf(json.ratio || '16:9'),
          model: json.model,
          resolution: json.resolution,
        }),
      }),
  ],
  [
    /^https:\/\/ark\.ap-southeast\.bytepluses\.com\/api\/v3\/contents\/generations\/tasks\/([\w-]+)$/,
    async ({ match: [, id] }) => {
      if (!known(id)) return gone();
      const { model: name, resolution } = known(id);
      return Response.json(
        done(id)
          ? {
              id,
              model: name,
              status: 'succeeded',
              content: {
                video_url: at(
                  'ark-content.tos-ap-southeast-1.volces.com',
                  id,
                  'mp4',
                ),
              },
              resolution,
              duration: 5,
              usage: { completion_tokens: 108000 },
            }
          : { id, status: 'running' },
      );
    },
  ],

  // Kling.
  [
    /^https:\/\/api-singapore\.klingai\.com\/tasks/,
    async ({ url }) => {
      const id = url.searchParams.get('task_ids');
      return Response.json({
        code: 0,
        data: [
          done(id)
            ? {
                id,
                status: 'succeeded',
                outputs: [
                  {
                    type: 'video',
                    url: at('v1.klingai.com', id, 'mp4'),
                    duration: '5',
                  },
                ],
              }
            : { id, status: 'processing' },
        ],
      });
    },
  ],
  [
    /^https:\/\/api-singapore\.klingai\.com\/(text|image)-to-video/,
    async ({ json }) =>
      Response.json({
        code: 0,
        data: { id: task(shapeOf(json.settings?.aspect_ratio || '16:9')) },
      }),
  ],

  // MiniMax.
  [
    /^https:\/\/api\.minimax\.io\/v1\/files\/upload$/,
    async ({ form }) =>
      Response.json(
        form.get('purpose') === 'video_generation_input' &&
          form.get('file')?.size
          ? { file: { file_id: task({}) }, base_resp: { status_code: 0 } }
          : { base_resp: { status_code: 2013, status_msg: 'invalid params' } },
      ),
  ],
  [
    /^https:\/\/api\.minimax\.io\/v1\/chat\/completions/,
    async ({ json }) => completion(json),
  ],
  [
    /^https:\/\/api\.minimax\.io\/v2\/query\/video_generation\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json({
        task: done(id)
          ? {
              status: 'succeeded',
              content: { url: at('cdn.hailuoai.com', id, 'mp4') },
              resolution: known(id).resolution,
              usage: { output_seconds: 5 },
            }
          : { status: 'running' },
      }),
  ],
  [
    /^https:\/\/api\.minimax\.io\/v2\/video_generation$/,
    async ({ json }) =>
      Response.json({
        task_id: task({
          ...shapeOf(json.ratio || '16:9'),
          resolution: json.resolution,
        }),
      }),
  ],

  // Moonshot AI.
  [
    /^https:\/\/api\.moonshot\.ai\/v1\/chat\/completions/,
    async ({ json }) => completion(json),
  ],

  // Meta.
  [
    /^https:\/\/api\.meta\.ai\/v1\/files$/,
    async ({ form }) =>
      form.get('file')?.size ? Response.json({ id: `file-${task({})}` }) : null,
  ],
  [
    /^https:\/\/api\.meta\.ai\/v1\/chat\/completions/,
    async ({ json }) => completion(json),
  ],
  [
    /^https:\/\/api\.meta\.ai\/v1\/images\/(generations|edits)$/,
    async ({ json }) => {
      const [w, h] = json.size.split('x').map(Number);
      return Response.json({
        data: await Promise.all(
          Array.from({ length: json.n || 1 }, async () => ({
            b64_json: await b64(json.prompt, { w, h }),
          })),
        ),
      });
    },
  ],
  [
    /^https:\/\/api\.meta\.ai\/v1\/videos$/,
    async ({ json }) =>
      Response.json({
        id: task(shapeOf(json.ratio || '16:9')),
        status: 'queued',
      }),
  ],
  [
    /^https:\/\/api\.meta\.ai\/v1\/videos\/([\w-]+)\/content$/,
    async ({ match: [, id] }) => clip(known(id)),
  ],
  [
    /^https:\/\/api\.meta\.ai\/v1\/videos\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json(
        done(id)
          ? { id, status: 'completed', seconds: 5 }
          : { id, status: 'in_progress' },
      ),
  ],

  // HeyGen.
  [
    /^https:\/\/api\.heygen\.com\/v3\/assets$/,
    async ({ form }) =>
      form.get('file')?.size
        ? Response.json({
            data: {
              asset_id: task({}),
              mime_type: form.get('file').type,
              size_bytes: form.get('file').size,
            },
          })
        : null,
  ],
  [
    /^https:\/\/api\.heygen\.com\/v3\/avatars$/,
    async () => Response.json({ data: { avatar_item: { id: task({}) } } }),
  ],
  [
    /^https:\/\/api\.heygen\.com\/v3\/avatars\/looks\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json({
        data: {
          id,
          status: done(id) ? 'completed' : 'processing',
          supported_engines: ['avatar_iv', 'avatar_v'],
        },
      }),
  ],
  [
    /^https:\/\/api\.heygen\.com\/v3\/videos$/,
    // Asked again with a run's key, it's the same video; with another request, it's refused.
    async ({ json, headers }) => {
      const key = headers.get('idempotency-key') || randomUUID();
      const had = askedFor.get(key);
      if (had && had.body !== JSON.stringify(json))
        return Response.json(
          { error: { message: 'This key was used for another request.' } },
          { status: 422 },
        );
      if (!had)
        askedFor.set(key, {
          body: JSON.stringify(json),
          id: task(shapeOf(json.aspect_ratio || '16:9')),
        });
      return Response.json({ data: { video_id: askedFor.get(key).id } });
    },
  ],
  [
    /^https:\/\/api\.heygen\.com\/v3\/videos\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json({
        data: done(id)
          ? {
              status: 'completed',
              video_url: at('files2.heygen.ai', id, 'mp4'),
              duration: 5,
            }
          : { status: 'processing' },
      }),
  ],

  // Higgsfield: any model, by its path.
  [
    /^https:\/\/api\.higgsfield\.ai\/files\/generate-upload-url$/,
    async ({ json }) => {
      const id = task({});
      return Response.json({
        public_url: at('pretend.cloudfront.net', id, 'png'),
        upload_url: `https://uploads.higgsfield.ai/pretend-upload/${id}`,
        content_type: json.content_type,
        upload_headers: { 'Content-Type': json.content_type },
      });
    },
  ],
  [
    /^https:\/\/api\.higgsfield\.ai\/requests\/([\w-]+)\/status$/,
    async ({ match: [, id] }) => {
      if (!known(id)) return gone();
      return Response.json(
        done(id)
          ? {
              status: 'completed',
              images: [{ url: at('pretend.cloudfront.net', id, 'png') }],
              video: { url: at('pretend.cloudfront.net', id, 'mp4') },
            }
          : { status: 'in_progress' },
      );
    },
  ],
  [
    /^https:\/\/api\.higgsfield\.ai\/[\w./-]+$/,
    async ({ json }) =>
      json
        ? Response.json({
            request_id: task({
              words: json.prompt,
              ...shapeOf(json.aspect_ratio),
            }),
          })
        : null,
  ],

  // Ideogram.
  [
    /^https:\/\/api\.ideogram\.ai\/v2\/generations\/([\w-]+)$/,
    async ({ match: [, id] }) => {
      if (!known(id)) return gone();
      return Response.json(
        done(id)
          ? {
              status: 'completed',
              data: Array.from({ length: known(id).n }, () => ({
                url: at('ideogram.ai', id, 'png'),
                is_image_safe: true,
              })),
            }
          : { status: 'in_progress' },
      );
    },
  ],
  [
    /^https:\/\/api\.ideogram\.ai\/v1\/remove-background$/,
    async () =>
      Response.json({
        data: [
          {
            url: at('ideogram.ai', task({ words: 'Cut out' }), 'png'),
            is_image_safe: true,
          },
        ],
      }),
  ],
  [
    /^https:\/\/api\.ideogram\.ai\/v2\/[\w/-]+$/,
    async ({ form }) => {
      const [w, h] = /^\d+x\d+$/.test(form.get('size') || '')
        ? form.get('size').split('x').map(Number)
        : [1024, 1024];
      return Response.json({
        generation_id: task({
          words: form.get('prompt'),
          w,
          h,
          n: Number(form.get('num_images')) || 1,
        }),
      });
    },
  ],

  // Magnific.
  [
    /^https:\/\/api\.magnific\.com\/v1\/ai\/uploads\/request-url$/,
    async ({ json }) =>
      Response.json({
        files: json.files.map(() =>
          ((id) => ({
            file_id: id,
            upload_url: `https://uploads.magnific.com/pretend-upload/${id}`,
            headers: {},
            asset_url: at('cdn.magnific.com', id, 'png'),
          }))(task({})),
        ),
      }),
  ],
  [
    /^https:\/\/api\.magnific\.com\/v1\/ai\/beta\/remove-background$/,
    async () =>
      Response.json({
        high_resolution: at(
          'cdn.magnific.com',
          task({ words: 'Cut out' }),
          'png',
        ),
      }),
  ],
  [
    /^https:\/\/api\.magnific\.com\/v1\/ai\/image-upscaler[\w-]*\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json({
        data: done(id)
          ? {
              status: 'COMPLETED',
              generated: [at('cdn.magnific.com', id, 'png')],
            }
          : { status: 'IN_PROGRESS', generated: [] },
      }),
  ],
  [
    /^https:\/\/api\.magnific\.com\/v1\/ai\/image-upscaler[\w-]*$/,
    async () =>
      Response.json({
        data: {
          task_id: task({ words: 'Twice the size', w: 2048, h: 2048 }),
          status: 'CREATED',
        },
      }),
  ],

  // OpenRouter, for Microsoft's pictures.
  [
    /^https:\/\/openrouter\.ai\/api\/v1\/images$/,
    async ({ json }) =>
      Response.json({
        data: [
          { b64_json: await b64(json.prompt, shapeOf(json.aspect_ratio)) },
        ],
        usage: { cost: 0.03 },
      }),
  ],

  // 3D: Meshy and Tripo.
  [
    /^https:\/\/api\.meshy\.ai\/openapi\/v[12]\/[\w-]+$/,
    async ({ json }) => (json ? Response.json({ result: task({}) }) : null),
  ],
  [
    /^https:\/\/api\.meshy\.ai\/openapi\/v[12]\/([\w-]+)\/([\w-]+)$/,
    async ({ match: [, kind, id] }) => {
      if (!done(id))
        return Response.json({ id, status: 'IN_PROGRESS', progress: 50 });
      const glb = at('assets.meshy.ai', id, 'glb');
      const result = {
        rigged_character_glb_url: glb,
        basic_animations: { walking_glb_url: glb, running_glb_url: glb },
        animation_glb_url: glb,
      };
      return Response.json({
        id,
        status: 'SUCCEEDED',
        consumed_credits: 5,
        model_urls: { glb },
        thumbnail_url: at('assets.meshy.ai', id, 'png'),
        ...(/rig|anim/.test(kind) ? { result } : {}),
      });
    },
  ],
  [
    /^https:\/\/openapi\.tripo3d\.ai\/v3\/files$/,
    async () => Response.json({ code: 0, data: { file_token: task({}) } }),
  ],
  [
    /^https:\/\/openapi\.tripo3d\.ai\/v3\/tasks\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json({
        code: 0,
        data: done(id)
          ? {
              task_id: id,
              status: 'success',
              credits_consumed: 20,
              output: {
                model_url: at('tripo-data.tripo3d.ai', id, 'glb'),
                rendered_image_url: at('tripo-data.tripo3d.ai', id, 'png'),
                generated_image_url: at('tripo-data.tripo3d.ai', id, 'png'),
                riggable: true,
                rig_type: 'biped',
              },
            }
          : { task_id: id, status: 'running' },
      }),
  ],
  [
    /^https:\/\/openapi\.tripo3d\.ai\/v3\/[\w/-]+$/,
    async ({ json }) =>
      json
        ? Response.json({
            code: 0,
            data: { task_id: task({ words: json.prompt }) },
          })
        : null,
  ],

  // fal: finer edges for a person cut out of a clip.
  [
    /^https:\/\/rest\.fal\.ai\/storage\/upload\/initiate/,
    async () =>
      ((id) =>
        Response.json({
          upload_url: `https://v3.fal.media/pretend-upload/${id}`,
          file_url: at('v3.fal.media', id, 'mp4'),
        }))(task({})),
  ],
  [
    /^https:\/\/queue\.fal\.run\/.+\/requests\/([\w-]+)\/status$/,
    async ({ match: [, id] }) =>
      Response.json({ status: done(id) ? 'COMPLETED' : 'IN_PROGRESS' }),
  ],
  [
    /^https:\/\/queue\.fal\.run\/.+\/requests\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json({
        video: { url: at('v3.fal.media', id, 'mp4') },
        images: [{ url: at('v3.fal.media', id, 'png') }],
      }),
  ],
  [
    /^https:\/\/queue\.fal\.run\/(.+)$/,
    async ({ match: [, path] }) => {
      const id = task({});
      const link = `https://queue.fal.run/${path}/requests/${id}`;
      return Response.json({
        request_id: id,
        status_url: `${link}/status`,
        response_url: link,
      });
    },
  ],

  // Cleanvoice.
  [
    /^https:\/\/api\.cleanvoice\.ai\/v2\/upload\?/,
    async () =>
      ((id) =>
        Response.json({
          signedUrl: `https://uploads.cleanvoice.ai/pretend-upload/${id}?signature=pretend`,
        }))(task({})),
  ],
  [
    /^https:\/\/api\.cleanvoice\.ai\/v2\/edits\/([\w-]+)$/,
    async ({ match: [, id] }) =>
      Response.json(
        done(id)
          ? {
              status: 'SUCCESS',
              result: { download_url: at('cleanvoice.ai', id, 'wav') },
            }
          : { status: 'STARTED' },
      ),
  ],
  [
    /^https:\/\/api\.cleanvoice\.ai\/v2\/edits$/,
    async () => Response.json({ id: task({}) }),
  ],

  // The euro's rate, for Magnific's prices: there's a fallback for a day without it.
  [
    /^https:\/\/www\.ecb\.europa\.eu\//,
    async () => new Response('', { status: 503 }),
  ],
];

// The free request each provider answers to say whether a key works.
const CHECKS =
  /\/v1\/models(\?|$)|\/v1beta\/models\?|\/models\/usage$|\/generations\/tasks\?page_num|\/requests\/0{8}-|\/api-key$|get_voice$|\/credits$|upscaler-precision-v2$|\/api\/v1\/key$|\/balance$|remaining_quota$/;

/** Answers `fetch(input, init)` as the provider it's for would. */
export async function pretend(input, init = {}) {
  const asked =
    input instanceof Request
      ? input
      : new Request(input, {
          ...init,
          signal: undefined,
          ...(init.body &&
          !(init.body instanceof FormData) &&
          typeof init.body !== 'string'
            ? { duplex: 'half' }
            : {}),
        });
  const url = new URL(asked.url);
  await new Promise((done) => setTimeout(done, 40));
  const said = [...asked.headers].map(([, v]) => v).join(' ');
  if (/wrong/i.test(said))
    return Response.json(
      { error: { message: 'Invalid API key' } },
      { status: 401 },
    );
  if (
    CHECKS.test(asked.url) &&
    (asked.method === 'GET' || /get_voice$/.test(asked.url))
  )
    return Response.json({ data: [], credits: 100 });
  const type = asked.headers.get('content-type') || '';
  const bytes =
    !/multipart/.test(type) && asked.body ? await asked.arrayBuffer() : null;
  const text =
    bytes && /json|urlencoded|text/.test(type)
      ? new TextDecoder().decode(bytes)
      : '';
  if (
    /https?:(?:\/\/|%2F%2F)(?:127\.0\.0\.1|localhost)[^"\s]*?(?:\/|%2F)storage(?:\/|%2F)/i.test(
      text,
    )
  )
    return Response.json(
      {
        error: {
          message:
            'A link in this request can’t be opened: it’s on your own computer.',
        },
        code: 400,
        message: 'A link in this request can’t be opened.',
      },
      { status: 400 },
    );
  const got = {
    url,
    headers: asked.headers,
    sent: bytes,
    json:
      /json/.test(type) || /^\s*\{/.test(text)
        ? JSON.parse(text || 'null')
        : null,
    form: /multipart/.test(type) ? await asked.formData() : null,
  };
  for (const [address, answer] of ROUTES) {
    const match = address.exec(asked.url);
    if (!match) continue;
    const out = await answer({ ...got, match });
    if (out) return out;
  }
  return Response.json(
    {
      error: {
        message: `There’s no pretend answer for ${url.hostname} yet (tests/providers.js).`,
      },
    },
    { status: 501 },
  );
}
