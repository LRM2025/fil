import { hasKey } from './keys.js';
import { claude } from './anthropic.js';
import sharp from 'sharp';
import { MODEL_THUMB, rasterPath } from './models.js';
import { take } from './jobs.js';

/* Canvas covers. A canvas's first generation names it, when it still has its
   default name, and gives it a cover: that output shrunk to a 64 px WebP and
   stored on the canvas row. An output with no still (a video, a page) leaves
   the canvas its colour. It goes on after the request that asked for it has
   answered, as the generation runs in code.js do. */

export const UNTITLED = /^Untitled canvas( \d+)?$/;
// A claim older than this may be run again, in case a run died.
export const COVER_RETRY = 5 * 60 * 1000;
const COVER_PX = 64;
// Matches the canvases.cover check in server/db/schema.sql.
export const COVER_MAX = 12000;

/** The part of a job prompt the user wrote: variation directions are dropped. */
const ownPrompt = (prompt = '') => prompt.split('\n\nVariation: ')[0].trim();

/** A model's title tidied for the sidebar: one line, no quotes or end
    punctuation, at most 48 characters, starting with a capital. */
export function cleanTitle(raw) {
  let t = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”‘’`*]+|["'“”‘’`*.!?,;:]+$/g, '')
    .trim();
  if (t.length > 48) t = t.slice(0, 48).replace(/\s+\S*$/, '');
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

const LEAD =
  /^(a|an|the|please|create|generate|make|design|draw|render|build|give|me|of|some|image|photo|picture)$/i;
const TAIL = /^(a|an|the|of|with|and|in|on|for|to|at|by|from)$/i;
/** A title from the prompt alone, for when Claude can't name the canvas:
    the first words of its first clause, without leading requests and
    articles. */
export function titleFromPrompt(prompt) {
  const words = ownPrompt(prompt)
    .split(/[\n,.;:!?]/)[0]
    .replace(/[^\p{L}\p{N}'’&+\- ]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  while (words.length > 1 && LEAD.test(words[0])) words.shift();
  const title = words.slice(0, 5);
  while (title.length > 1 && TAIL.test(title[title.length - 1])) title.pop();
  return cleanTitle(title.join(' '));
}

const TITLE_SYSTEM = `You name canvases in a creative studio where people generate images, videos, 3D models and web pages. You are given the prompt behind the first thing made on a canvas and, when there is one, the result.

Reply with a short name for the canvas: two to four words that say what is being made, the way a designer would name a file, for example "Northwind logo explorations", "Desert rover concept" or "Bakery landing page". Prompts are often dictated, so name what the user meant.

Use sentence case. Keep brand, product and character names exactly as written. Leave out quotation marks, emoji, end punctuation and generic words such as canvas, image, generation or untitled.`;
const TITLE_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Two to four words, for example "Desert rover concept".',
    },
  },
  required: ['title'],
  additionalProperties: false,
};
const MEDIUM = {
  image: 'an image',
  video: 'a video',
  '3d': 'a 3D model',
  code: 'a web page',
};

/** Claude Sonnet 5.6's name for a canvas whose first output is `kind`, made
    from `prompt`; `image` is a still of it (WebP bytes), when there is one. */
export async function canvasTitle({ prompt, kind, image }) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'canvas-name');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 4000,
    // Naming is a quick judgement, so keep thinking light.
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: TITLE_SCHEMA },
    },
    // A declined request is re-run on Anthropic's recommended fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: TITLE_SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          ...(image
            ? [
                {
                  type: 'image',
                  source: {
                    type: 'base64',
                    media_type: 'image/webp',
                    data: image.toString('base64'),
                  },
                },
              ]
            : []),
          {
            type: 'text',
            // A name needs only the start of the prompt.
            text: `The first output is ${MEDIUM[kind] || 'an image'}.\n\nPrompt:\n${String(prompt).slice(0, 4000)}`,
          },
        ],
      },
    ],
  });
  if (message.stop_reason !== 'end_turn') return '';
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return cleanTitle(JSON.parse(text).title);
}

/** `still` shrunk to the cover: a 64 px square WebP data URL that fits the
    column, or null. */
export async function tinyCover(still) {
  for (const quality of [72, 50, 30]) {
    const webp = await sharp(still)
      .resize(COVER_PX, COVER_PX, {
        fit: 'cover',
        position: sharp.strategy.attention,
      })
      .webp({ quality })
      .toBuffer();
    const url = 'data:image/webp;base64,' + webp.toString('base64');
    if (url.length <= COVER_MAX) return url;
  }
  return null;
}

/** The output's own still: the image, or a model's preview render. */
async function stillOf(admin, asset) {
  const path =
    asset.kind === 'image'
      ? rasterPath(asset)
      : asset.kind === '3d'
        ? asset.storage_path + MODEL_THUMB
        : null;
  if (!path) return null;
  const { data, error } = await admin.storage.from('library').download(path);
  return error || !data ? null : Buffer.from(await data.arrayBuffer());
}

/** `title`, numbered when another canvas in the workspace already has it. */
export async function freeName(admin, workspaceId, title) {
  const names = new Set(
    take(
      await admin
        .from('canvases')
        .select('name')
        .eq('workspace_id', workspaceId),
    ).map((c) => c.name),
  );
  let name = title,
    i = 2;
  while (names.has(name)) name = `${title} ${i++}`;
  return name;
}

/** Names canvas `cover` from output `asset` and gives it a cover, once. The
    API has already checked the caller can edit both and claimed the run.
    Without `ask` the name comes from the prompt, and Claude isn't asked. */
export async function runCover(
  admin,
  { cover: canvasId, asset: assetId, ask = true },
) {
  const canvas = take(
    await admin
      .from('canvases')
      .select('id,workspace_id,name,cover')
      .eq('id', canvasId)
      .maybeSingle(),
  );
  const asset = take(
    await admin
      .from('assets')
      .select('id,workspace_id,kind,storage_path,mime_type,prompt')
      .eq('id', assetId)
      .maybeSingle(),
  );
  if (!canvas || !asset || asset.workspace_id !== canvas.workspace_id) return;
  const prompt = ownPrompt(asset.prompt);
  const still = canvas.cover
    ? null
    : await stillOf(admin, asset).catch(() => null);
  const fields = {};
  const [url, title] = await Promise.all([
    still
      ? tinyCover(still).catch((e) => {
          console.warn('Could not shrink a canvas cover', canvasId, e?.message);
          return null;
        })
      : null,
    UNTITLED.test(canvas.name)
      ? (async () => {
          // Claude reads a 512 px copy of the output alongside the prompt.
          const look =
            still &&
            (await sharp(still)
              .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
              .webp({ quality: 80 })
              .toBuffer()
              .catch(() => null));
          const named =
            ask &&
            hasKey('anthropic') &&
            (await canvasTitle({ prompt, kind: asset.kind, image: look }).catch(
              (e) => {
                console.warn('Could not name canvas', canvasId, e?.message);
                return '';
              },
            ));
          return named || titleFromPrompt(prompt);
        })()
      : '',
  ]);
  if (url) fields.cover = url;
  if (title) {
    fields.name = await freeName(admin, canvas.workspace_id, title);
    // Renamed only while it still has its default name.
    const renamed = take(
      await admin
        .from('canvases')
        .update(fields)
        .eq('id', canvas.id)
        .eq('name', canvas.name)
        .select('id'),
    );
    if (renamed.length) return;
    delete fields.name;
  }
  if (fields.cover)
    take(
      await admin
        .from('canvases')
        .update(fields)
        .eq('id', canvas.id)
        .is('cover', null),
    );
}
