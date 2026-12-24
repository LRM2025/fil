/* BytePlus ModelArk (docs.byteplus.com/docs/ModelArk) for ByteDance's
   Seedance video and Seedream images, region Asia Pacific (Johor). Video is
   asynchronous: POST /contents/generations/tasks returns a task ID, and
   GET /contents/generations/tasks/{id} reports queued, running, succeeded
   (with a video link kept 24 hours), failed, cancelled or expired. Images
   answer POST /images/generations only when done, so they run in the background. Each model has to be activated in the ModelArk
   console first. */

import { keyFor } from './keys.js';
import sharp from 'sharp';
import {
  asksTransparent,
  byteplusUsd,
  seedreamUsd,
  seedreamLayersUsd,
  SEEDREAM_SIZES,
} from './models.js';
import { imageType } from './openrouter.js';

/** Seedance refused a real person's face (…SensitiveContentDetected.
    PrivacyInformation): it takes one only from the BytePlus account's own
    asset library. */
export const FACE_REFUSED =
  'Seedance on BytePlus doesn’t take a photo of a real person’s face. Try another picture or another model.';

export async function byteplus(path, method = 'GET', body, timeout = 25000) {
  const response = await fetch(
    'https://ark.ap-southeast.bytepluses.com/api/v3/' + path,
    {
      method,
      headers: {
        Authorization: `Bearer ${keyFor('byteplus')}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout),
      redirect: 'error',
    },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = String(data.error?.code || '');
    const raw = data.error?.message;
    const detail = typeof raw === 'string' ? raw.slice(0, 160) : '';
    const e = new Error(
      /PrivacyInformation/.test(code)
        ? FACE_REFUSED
        : /SensitiveContentDetected|PolicyViolation/.test(code)
          ? 'BytePlus’s safety check rejected this request.'
          : code === 'ModelNotOpen'
            ? 'This model isn’t activated on the BytePlus account yet.'
            : `BytePlus rejected the request (${response.status})` +
              (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    if (/SensitiveContentDetected|PolicyViolation/.test(code)) e.blocked = true;
    throw e;
  }
  return data;
}

/** The request for a Seedream image: the prompt, any reference images (up
    to ten), at the preset size for its ratio. Seedream 5.5 draws on
    transparency when asked (`background`), and `n` is how many images to
    make: BytePlus draws one per request, so seedreamRun keeps `n` back and
    sends that many. BytePlus's docs have the prompt itself ask for the
    transparent background, and without it a real run ("A teal
    ceramic mug, product shot") came back as the mug on a white studio card
    with a clear border: so a prompt that doesn't say it gets the docs' own
    sentence. */
export function seedreamRequest(
  model,
  { prompt, ar, res, images, n, background },
) {
  const clear = !!model.transparent && background === 'transparent';
  return {
    model: model.version,
    prompt:
      clear && !asksTransparent(prompt)
        ? `${String(prompt || '')
            .trim()
            .replace(/([^.!?…])$/, '$1.')} Set a transparent background.`.trim()
        : prompt,
    ...(images.length ? { image: images } : {}),
    size: (SEEDREAM_SIZES[res] || SEEDREAM_SIZES['2k'])[ar] || '2048x2048',
    output_format: 'png',
    ...(clear ? { background: 'transparent' } : {}),
    response_format: 'url',
    watermark: false,
    ...(n > 1 ? { n } : {}),
  };
}

const seedreamBlocked = (code = '') =>
  /SensitiveContentDetected|PolicyViolation/.test(code);

/** One Seedream request: its images and what BytePlus's price list says
    they cost. */
async function seedreamOnce(input) {
  const data = await byteplus('images/generations', 'POST', input, 300000);
  const done = (data.data || []).filter((d) => d.url);
  if (!done.length) {
    const failed = (data.data || []).find((d) => d.error)?.error;
    const e = new Error(
      seedreamBlocked(failed?.code)
        ? 'BytePlus’s safety check rejected this image.'
        : 'Seedream didn’t return an image. Try again.',
    );
    if (seedreamBlocked(failed?.code)) e.blocked = true;
    throw e;
  }
  const n = Number(data.usage?.generated_images) || done.length;
  const [w, h] = String(done[0].size || input.size)
    .split('x')
    .map(Number);
  return {
    files: done.map((d) => ({ url: d.url })),
    images: n,
    usd: seedreamUsd(input.model, w * h, input.image?.length || 0, n),
  };
}

/** Makes Seedream's images (in the background: BytePlus answers
    when done) and returns their links with the cost from its price list.
    `n` images are `n` requests at once; the ones that came back are kept
    and paid for, and the run fails only when none did. */
export async function seedreamRun({ n = 1, ...input }) {
  const made = await Promise.allSettled(
    Array.from({ length: Math.max(1, Math.min(4, Number(n) || 1)) }, () =>
      seedreamOnce(input),
    ),
  );
  const done = made.filter((m) => m.status === 'fulfilled').map((m) => m.value);
  if (!done.length) throw made[0].reason;
  const usd = done.reduce(
    (sum, d) => (d.usd == null ? sum : (sum ?? 0) + d.usd),
    null,
  );
  return {
    files: done.flatMap((d) => d.files),
    usage: {
      images: done.reduce((sum, d) => sum + d.images, 0),
      ...(usd != null ? { usd } : {}),
    },
  };
}

const image = (url, role) => ({ type: 'image_url', image_url: { url }, role });

/** The request for a Seedance job, always with sound: text alone, one image
    as the first frame (the clip takes its shape, which BytePlus requires as
    `adaptive`), or references (images and videos). A `draft` (Seedance
    2.5's draft mode) is a 480p preview, made final later from its task. */
export function seedanceRequest(
  model,
  { prompt, ar, res, dur, images, videos, draft },
) {
  const base = {
    model: model.version,
    resolution: res,
    duration: dur,
    generate_audio: true,
    watermark: false,
    ...(draft === 'on' && model.draft ? { draft: true } : {}),
  };
  const text = { type: 'text', text: prompt };
  if (images.length === 1 && !videos.length)
    return {
      ...base,
      ratio: 'adaptive',
      content: [text, image(images[0], 'first_frame')],
    };
  return {
    ...base,
    ratio: ar,
    content: [
      text,
      ...images.map((url) => image(url, 'reference_image')),
      ...videos.map((url) => ({
        type: 'video_url',
        video_url: { url },
        role: 'reference_video',
      })),
    ],
  };
}

/** The request for a final from a Seedance draft: only the draft's task,
    at `res`. BytePlus takes the prompt, pictures, clips, length, shape and
    sound from the draft, and refuses them sent again. */
export const seedanceFinalRequest = (model, { task, res }) => ({
  model: model.version,
  content: [{ type: 'draft_task', draft_task: { id: task } }],
  resolution: res,
  watermark: false,
});

/* A task with reference videos is billed at a lower rate per token, and the
   task doesn't say whether it had any, so its stored ID says so: v:<id>. A
   final made from a draft that had them (`video`) is billed as the draft. */
export const byteplusTaskId = (id, input, video = false) =>
  video || input.content.some((c) => c.type === 'video_url') ? `v:${id}` : id;

/** A BytePlus video task in the studio's job vocabulary, with its cost from
    the tokens it used. `stored` is the job's provider_request_id. */
export function byteplusState(task = {}, stored = '') {
  switch (task.status) {
    case 'succeeded': {
      const url = task.content?.video_url;
      const tokens = Number(task.usage?.completion_tokens);
      const seconds = Number(task.duration);
      return {
        status: 'completed',
        files: url ? [{ url }] : [],
        ...(tokens > 0
          ? {
              usage: {
                ...(seconds > 0 ? { seconds } : {}),
                usd: byteplusUsd(
                  tokens,
                  task.resolution,
                  stored.startsWith('v:'),
                  task.model,
                ),
              },
            }
          : {}),
      };
    }
    case 'queued':
      return { status: 'queued' };
    case 'running':
      return { status: 'in_progress' };
    case 'failed': {
      const code = String(task.error?.code || '');
      const why = task.error?.message;
      return {
        status: /SensitiveContentDetected/.test(code) ? 'nsfw' : 'failed',
        error: /PrivacyInformation/.test(code)
          ? FACE_REFUSED
          : 'Seedance couldn’t make this video' +
            (typeof why === 'string' && why ? `: ${why.slice(0, 160)}` : '.'),
      };
    }
    case 'cancelled':
      return { status: 'failed', error: 'BytePlus cancelled this video.' };
    case 'expired':
      return {
        status: 'failed',
        error: 'The video request expired before it finished.',
      };
  }
  return { status: null };
}

// The largest picture a split reads from the library.
const SPLIT_READ_MAX = 60 * 1024 * 1024;
// The largest PNG a split sends: BytePlus reads pictures up to 10 MB, and
// this keeps the data URL itself under that.
const SPLIT_SEND_MAX = 7.5 * 1024 * 1024;

/** The picture a layer split sends BytePlus. Its layer decomposition takes
    PNG and JPEG only (a WebP fails "image format is not supported"), so a
    PNG or JPEG goes as its link, and anything else (a WebP, AVIF or GIF from
    the library) as the same picture in PNG, upright, at its size with its
    clear parts kept, as a data URL; one too large is made smaller to fit
    (a split's layers fill the picture's frame whatever their size). */
export async function splitImage(url, { max = SPLIT_SEND_MAX } = {}) {
  const unread = (message) =>
    Object.assign(new Error(message), { status: 400, safe: true });
  let bytes;
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
    });
    if (
      !response.ok ||
      Number(response.headers.get('content-length')) > SPLIT_READ_MAX
    )
      throw new Error();
    bytes = Buffer.from(await response.arrayBuffer());
  } catch {
    throw unread('The picture couldn’t be read to split. Try again.');
  }
  if (['image/png', 'image/jpeg'].includes(imageType(bytes))) return url;
  try {
    const meta = await sharp(bytes).metadata();
    // Orientations 5 to 8 turn the picture a quarter.
    const [w, h] =
      meta.orientation >= 5
        ? [meta.height, meta.width]
        : [meta.width, meta.height];
    let png = await sharp(bytes).rotate().png().toBuffer();
    for (let k = 1; png.length > max && k > 0.05; ) {
      k *= Math.sqrt(max / png.length) * 0.95;
      png = await sharp(bytes)
        .rotate()
        .resize(
          Math.max(1, Math.round(w * k)),
          Math.max(1, Math.round(h * k)),
          { fit: 'fill' },
        )
        .png()
        .toBuffer();
    }
    return 'data:image/png;base64,' + png.toString('base64');
  } catch {
    throw unread('This picture’s format can’t be split. Try a PNG or JPEG.');
  }
}

/** A layer split with Seedream 5.0 Pro (in the background): the
    scene behind everything first, then each layer, bottom to top, each
    placed where it sits on a transparent picture the scene's size (Seedream
    sends a layer cropped to its box, often sharper than that box), named as
    Seedream names it. The cost is every image it returned, at the split's
    price. `on` hears how many images are coming (`total`) once Seedream
    answers, and each `file` as it's placed, so it can be saved at once. */
export async function seedreamLayersRun(input, on = {}) {
  const data = await byteplus(
    'images/generations',
    'POST',
    {
      model: input.model,
      prompt: input.prompt || '',
      image: await splitImage(input.image),
      layer_decomposition: true,
      size: 'auto',
      output_format: 'png',
      response_format: 'url',
      watermark: false,
    },
    300000,
  );
  const items = (data.data || [])
    .filter((d) => d.url)
    .sort((a, b) => (a.z_index || 0) - (b.z_index || 0));
  if (!items.length)
    throw new Error('Seedream didn’t return any layers. Try again.');
  const read = async (url) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error('A layer couldn’t be read. Try again.');
    return Buffer.from(await r.arrayBuffer());
  };
  const [base, ...layers] = items;
  await on.total?.(items.length);
  // The scene is opaque: a WebP keeps it light to work with.
  const sceneBytes = await read(base.url);
  const { width, height } = await sharp(sceneBytes).metadata();
  const scene = await sharp(sceneBytes).webp({ quality: 92 }).toBuffer();
  const files = [{ data: scene, mime: 'image/webp', name: 'Background' }];
  await on.file?.(files[0], 0);
  for (const [i, layer] of layers.entries()) {
    const box = layer.bounding_box?.absolute;
    let png = await read(layer.url);
    if (Array.isArray(box) && box.length === 4) {
      const [l, t, r, b] = box.map((v) => Math.round(Number(v) || 0));
      const w = Math.max(1, Math.min(width, r) - Math.max(0, l)),
        h = Math.max(1, Math.min(height, b) - Math.max(0, t));
      png = await sharp({
        create: {
          width,
          height,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .composite([
          {
            input: await sharp(png)
              .resize(w, h, { fit: 'fill' })
              .png()
              .toBuffer(),
            left: Math.max(0, l),
            top: Math.max(0, t),
          },
        ])
        .png()
        .toBuffer();
    }
    files.push({
      data: png,
      mime: 'image/png',
      name: String(layer.name || `Layer ${i + 1}`).slice(0, 120),
    });
    await on.file?.(files.at(-1), files.length - 1);
  }
  const sizes = items
    .map((d) =>
      String(d.size || '')
        .split('x')
        .map(Number),
    )
    .filter(([w, h]) => w && h);
  return {
    files,
    usage: {
      layers: layers.length,
      usd: seedreamLayersUsd(
        input.model,
        sizes.length ? sizes : [[width, height]],
      ),
    },
  };
}
