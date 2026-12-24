import { keyFor } from './keys.js';
import sharp from 'sharp';
import { imageSize, keptFrame, GPT_IMAGE_USD } from './models.js';
import { onlyErases } from '../src/backend/editPrompt.js';
import { imageDims } from './magnific.js';
import { keepOriginal, lossless } from './outpaint.js';
import { keepDetail } from './relight.js';

/* OpenAI: the Image API for GPT Image 2.5 and the Responses API for HTML. */

/** A request to the OpenAI API. `body` is JSON, or FormData for uploads. With
    `stream` the response itself is returned once OpenAI accepts the request. */
export async function openai(
  path,
  method = 'GET',
  body,
  timeout = 25000,
  stream = false,
) {
  const form = typeof FormData !== 'undefined' && body instanceof FormData;
  const response = await fetch('https://api.openai.com/v1/' + path, {
    method,
    headers: {
      Authorization: `Bearer ${keyFor('openai')}`,
      ...(form ? {} : { 'Content-Type': 'application/json' }),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  if (stream && response.ok) return response;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      typeof data.error?.message === 'string'
        ? data.error.message.slice(0, 160)
        : '';
    const e = new Error(
      `OpenAI rejected the request (${response.status})` +
        (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    e.code = data.error?.code;
    throw e;
  }
  return data;
}

// WebP keeps 2K and 4K files small; a cutout is a transparent PNG.
const FORMAT = { output_format: 'webp', output_compression: 92 };
/** The Image API request for a GPT Image job: a generation, or an edit when
    reference images are attached. `size` overrides the ratio's (a cutout
    takes its image's shape). */
export function imageRequest(input, size) {
  return {
    model: input.model,
    prompt: input.prompt,
    size: size || imageSize(input.ar, input.res),
    quality: input.quality,
    n: input.n || 1,
    ...(input.background
      ? { background: input.background, output_format: 'png' }
      : FORMAT),
  };
}
/** The edits endpoint's mask for an image `dims` in size: the editor's mask
    (transparent where the image should change) at exactly that size, as a
    PNG with an alpha channel, as OpenAI requires. Hard-edged: the model may
    change all the mask's soft edge, which keepOutside then fades away. */
export async function fitMask(bytes, [width, height]) {
  const { data, info } = await sharp(bytes)
    .resize(width, height, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] === 255 ? 255 : 0;
  return sharp(data, { raw: { width, height, channels: info.channels } })
    .png()
    .toBuffer();
}

// How far apart a result's shape and its original's can be and still line up
// (GPT Image's sizes go in steps of 16 pixels).
const SAME_SHAPE = 0.02;
/** `result` with everything a mask keeps put back from `original`, since a
    masked edit can redraw the whole picture: the original where `mask` is
    opaque, the result where it's transparent, and a mix of them in its soft
    edge. At the original's size, as an outpaint is: GPT Image's sizes stop
    short of a large picture, which came back 7% smaller, and run past a small
    one, whose kept pixels came back scaled up. Lossless, since anything else
    would change what's kept. Gives { data,
    mime }, `result` as it was when they aren't the same shape (another ratio
    was picked) or can't be read: it's been paid for. */
export async function keepOutside(
  result,
  original,
  mask,
  { output_format: format },
) {
  const mime = `image/${format}`;
  try {
    const made = await sharp(result).metadata();
    const o = await sharp(original).metadata();
    const [ow, oh] =
      o.orientation >= 5 ? [o.height, o.width] : [o.width, o.height];
    if (Math.abs(made.width / made.height / (ow / oh) - 1) > SAME_SHAPE)
      return { data: result, mime };
    const own = keptFrame(ow, oh, [0, 0, 0, 0]);
    const [width, height] = [own.w, own.h];
    const pixels = (bytes, turn) =>
      (turn ? sharp(bytes).rotate() : sharp(bytes))
        .resize(width, height, { fit: 'fill' })
        .ensureAlpha()
        .raw()
        .toBuffer();
    const [drawn, kept, marks] = await Promise.all([
      pixels(result),
      pixels(original, true),
      pixels(mask),
    ]);
    for (let i = 0; i < kept.length; i += 4) {
      const stays = marks[i + 3];
      if (stays === 255) continue;
      for (let c = 0; c < 4; c++)
        kept[i + c] = Math.round(
          (kept[i + c] * stays + drawn[i + c] * (255 - stays)) / 255,
        );
    }
    const out = sharp(kept, { raw: { width, height, channels: 4 } });
    return format === 'webp'
      ? await lossless(out, width * height)
      : { data: await out.png().toBuffer(), mime };
  } catch (e) {
    console.warn('Could not keep what a mask keeps', e.message);
    return { data: result, mime };
  }
}

// An outpaint's frame is sent at most this long a side, as GPT Image reads
// it; the original keeps this share of its shorter side unmarked at each
// edge it meets new space, so the fill blends into it.
const PAD_SIDE = 2048;
const PAD_BLEND = 0.02;
/** An outpaint's image and mask: `bytes` placed in a frame `pad` larger
    (shares of its width and height: left, top, right, bottom), the new
    space transparent, all at most PAD_SIDE a side (the image is made
    smaller first, so a large frame never takes much memory); the mask is
    transparent there too, and just inside the original's edges. Returns
    PNGs and the frame's size. */
export async function padImage(bytes, [l, t, r, b]) {
  // As it's seen: a phone's photo, turned as its camera says.
  const m = await sharp(bytes).metadata();
  const [width, height] =
    m.orientation >= 5 ? [m.height, m.width] : [m.width, m.height];
  const W = width * (1 + l + r),
    H = height * (1 + t + b);
  if (Math.max(W / H, H / W) > 3)
    throw new Error('That frame is too long and thin: keep it within 3:1.');
  const k = Math.min(1, PAD_SIDE / Math.max(W, H));
  const w = Math.max(1, Math.round(width * k)),
    h = Math.max(1, Math.round(height * k));
  const px = [l * w, t * h, r * w, b * h].map(Math.round);
  const size = [w + px[0] + px[2], h + px[1] + px[3]];
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  const image = await sharp(bytes)
    .rotate()
    .resize(w, h)
    .ensureAlpha()
    .extend({
      left: px[0],
      top: px[1],
      right: px[2],
      bottom: px[3],
      background: clear,
    })
    .png()
    .toBuffer();
  // What stays: the original, inset where it meets new space.
  const blend = Math.round(Math.min(w, h) * PAD_BLEND);
  const inset = px.map((p) => (p > 0 ? blend : 0));
  const keep = {
    width: Math.max(1, w - inset[0] - inset[2]),
    height: Math.max(1, h - inset[1] - inset[3]),
  };
  const mask = await sharp({
    create: { width: size[0], height: size[1], channels: 4, background: clear },
  })
    .composite([
      {
        input: {
          create: {
            ...keep,
            channels: 4,
            background: { r: 0, g: 0, b: 0, alpha: 1 },
          },
        },
        left: px[0] + inset[0],
        top: px[1] + inset[1],
      },
    ])
    .png()
    .toBuffer();
  return { image, mask, size };
}

// The most images a GPT Image edit takes (models.js GPT_IMAGE).
const MOST_IMAGES = 16;

/** Generates `n` images. Reference images are fetched from their signed links
    and uploaded to the edits endpoint; with `fit` the output takes the first
    one's shape, and a `mask` asks for the change in its transparent area of
    the first (guidance, OpenAI says: GPT Image may not keep to its exact
    shape, so what the mask keeps is put back afterwards). A `pad` (an outpaint) frames the first in new space to fill,
    and it comes back in that frame, itself as it was (keepOriginal). Returns
    the files and token usage. With `keepDetail` (Relight), only its light is
    taken, on the first image's own pixels (relight.js). */
export async function openaiImage(input) {
  let result,
    keep = null,
    around = null,
    firstImage = null,
    fields = imageRequest(input);
  if (!input.images.length)
    result = await openai('images/generations', 'POST', fields, 10 * 60e3);
  else {
    const blobs = [];
    let padMask = null;
    for (let i = 0; i < input.images.length; i++) {
      const r = await fetch(input.images[i], {
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) throw new Error('A reference image could not be read.');
      let type = (r.headers.get('content-type') || 'image/png').split(';')[0];
      let bytes = Buffer.from(await r.arrayBuffer());
      if (input.pad && i === 0) {
        around = bytes;
        const padded = await padImage(bytes, input.pad);
        bytes = padded.image;
        type = 'image/png';
        padMask = padded.mask;
      }
      if (i === 0) firstImage = bytes;
      const dims = input.fit && i === 0 && imageDims(bytes);
      if (dims)
        fields = imageRequest(input, imageSize(dims.join(':'), input.res));
      blobs.push([
        new Blob([bytes], { type }),
        `reference-${i}.${type.split('/')[1] || 'png'}`,
      ]);
    }
    // A mask applies only to the first image, and on real runs a large marked
    // area came back black wherever the words didn't describe it, as if the
    // model can't see under the mask. The picture again as another image
    // shows it what's there. An outpaint's new space has nothing under it.
    // Except to erase, where it hands back what was to go (editPrompt.js).
    if (input.mask && !onlyErases(input.prompt) && blobs.length < MOST_IMAGES)
      blobs.push([blobs[0][0], `again-${blobs[0][1]}`]);
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
    for (const [blob, name] of blobs) form.append('image[]', blob, name);
    if (input.mask) {
      const r = await fetch(input.mask, { signal: AbortSignal.timeout(20000) });
      if (!r.ok)
        throw new Error('The marked area could not be read. Mark it again.');
      const first = Buffer.from(await blobs[0][0].arrayBuffer());
      const { width, height } = await sharp(first).metadata();
      const marks = Buffer.from(await r.arrayBuffer());
      keep = { first, marks };
      form.append(
        'mask',
        new Blob([await fitMask(marks, [width, height])], {
          type: 'image/png',
        }),
        'mask.png',
      );
    } else if (padMask)
      form.append(
        'mask',
        new Blob([padMask], { type: 'image/png' }),
        'mask.png',
      );
    result = await openai('images/edits', 'POST', form, 10 * 60e3);
  }
  const files = [];
  for (const x of (result.data || []).filter((y) => y?.b64_json)) {
    const data = Buffer.from(x.b64_json, 'base64');
    const mime = `image/${fields.output_format}`;
    if (around) {
      const kept = await keepOriginal(data, around, input.pad, mime);
      files.push({ data: kept.data, mime: kept.mime });
    } else if (input.keepDetail && !keep && firstImage)
      files.push(await keepDetail(data, firstImage, mime));
    else
      files.push(
        keep
          ? await keepOutside(data, keep.first, keep.marks, fields)
          : { data, mime },
      );
  }
  if (!files.length) throw new Error('OpenAI returned no image.');
  const u = result.usage || {};
  // Priced per kind of token. Without a breakdown, all input is priced as
  // image input, the dearer kind, so a run is never charged below cost.
  const d = u.input_tokens_details || {};
  const p = GPT_IMAGE_USD;
  const usd =
    u.input_tokens == null
      ? null
      : ((d.text_tokens != null
          ? d.text_tokens * p.text +
            (d.image_tokens || 0) * p.image +
            (d.cached_tokens || 0) * p.cached
          : u.input_tokens * p.image) +
          (u.output_tokens || 0) * p.out) /
        1e6;
  return {
    files,
    usage:
      u.input_tokens != null
        ? {
            input_tokens: u.input_tokens,
            output_tokens: u.output_tokens || 0,
            usd: Math.round(usd * 1e6) / 1e6,
          }
        : null,
  };
}
