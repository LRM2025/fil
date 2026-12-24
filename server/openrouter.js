/* OpenRouter (openrouter.ai/docs), with OPENROUTER_API_KEY, for
   MAI-Image-2.6 and its Flash. Its Image API, POST /api/v1/images, answers
   only when the image is done, with each image as base64 (`data[].b64_json`
   and `media_type`) and the call's cost in USD (`usage.cost`), so runs go to
   the background. What a model takes is in its endpoint list
   (GET /api/v1/images/models/{model}/endpoints): MAI takes `aspect_ratio`
   (seven ratios), one image a request and up to five `input_references`,
   and no size. Requests go only to the provider the model names (`only`),
   Microsoft's Azure for MAI, with no fallback, so prompts and images reach
   no one else. Billing is all or nothing: a generation that fails, or that
   the caller stops waiting for, isn't charged, so a failed run gets its
   credits back at once. */

import { keyFor } from './keys.js';
import sharp from 'sharp';
import { MAI_IMAGE_USD, MAI_MAX_PX } from './models.js';

const BASE = 'https://openrouter.ai/api/v1/';
// The largest reference image read.
const REF_MAX = 30 * 1024 * 1024;
// An image takes a minute or so; this leaves room in the 15-minute function.
const IMAGE_TIMEOUT = 5 * 60 * 1000;
// Reference images it reads: pictures, never vector or document formats.
const RASTER = ['png', 'jpeg', 'webp', 'gif', 'avif', 'heif', 'tiff'];
// Errors OpenRouter types as a safety block (its typed error codes).
const BLOCKED = ['content_policy_violation', 'refusal'];

/** An OpenRouter API call, answered as JSON. A failure says what OpenRouter
    said, and is `blocked` when a safety filter refused the request. */
export async function openrouter(path, body, timeout = 25000) {
  const response = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${keyFor('openrouter')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  // A request the provider failed after OpenRouter accepted it is a 200
  // with an error body.
  const err = data?.error;
  if (!response.ok || err) {
    const status = response.ok ? Number(err?.code) || 502 : response.status;
    const meta = err?.metadata || {};
    const raw = err?.message;
    const detail = typeof raw === 'string' ? raw.slice(0, 160) : '';
    const blocked =
      BLOCKED.includes(meta.error_type) ||
      (status === 403 && Array.isArray(meta.reasons));
    const e = new Error(
      blocked
        ? 'The model’s safety filter blocked this prompt or image.'
        : `OpenRouter rejected the request (${status})` +
            (detail ? `: ${detail}` : '.'),
    );
    e.status = status;
    e.type = meta.error_type || null;
    if (blocked) e.blocked = true;
    throw e;
  }
  return data;
}

/** A reference image as a data URL: read from its signed link, turned
    upright, at most `maxPx` pixels (the model's largest image, so it costs
    no more than the run holds) and PNG or JPEG, the formats Microsoft's
    edits take. One already like that goes as it is. */
export async function referenceUrl(url, maxPx = MAI_MAX_PX) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('A reference image couldn’t be read.');
  const big = (n) => n > REF_MAX;
  if (big(Number(response.headers.get('content-length'))))
    throw new Error('A reference image is too large to send.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (big(bytes.byteLength))
    throw new Error('A reference image is too large to send.');
  const meta = await sharp(bytes)
    .metadata()
    .catch(() => ({}));
  const px = meta.width * meta.height;
  if (!RASTER.includes(meta.format) || !(px > 0))
    throw new Error('A reference image couldn’t be read.');
  const type = imageType(bytes);
  const upright = !meta.orientation || meta.orientation === 1;
  if (['image/png', 'image/jpeg'].includes(type) && px <= maxPx && upright)
    return `data:${type};base64,${bytes.toString('base64')}`;
  // Orientations 5 to 8 turn the image a quarter.
  const [w, h] =
    meta.orientation >= 5
      ? [meta.height, meta.width]
      : [meta.width, meta.height];
  const k = Math.min(1, Math.sqrt(maxPx / px));
  let image = sharp(bytes).rotate();
  if (k < 1)
    image = image.resize(Math.floor(w * k), Math.floor(h * k), {
      fit: 'inside',
    });
  const out = meta.hasAlpha
    ? await image.png().toBuffer()
    : await image.jpeg({ quality: 92 }).toBuffer();
  return `data:image/${meta.hasAlpha ? 'png' : 'jpeg'};base64,${out.toString('base64')}`;
}

/** An image's type from its first bytes: PNG, JPEG or WebP, else null. */
export function imageType(b) {
  if (b.length >= 8 && b.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return 'image/jpeg';
  if (
    b.length >= 12 &&
    b.toString('latin1', 0, 4) === 'RIFF' &&
    b.toString('latin1', 8, 12) === 'WEBP'
  )
    return 'image/webp';
  return null;
}

/** The Image API request: the prompt and ratio, the reference images (data
    URLs, the first the one an edit changes) and the provider it may go to. */
export function imageRequest(input, refs = []) {
  return {
    model: input.model,
    prompt: input.prompt,
    aspect_ratio: input.ar,
    ...(refs.length
      ? {
          input_references: refs.map((url) => ({
            type: 'image_url',
            image_url: { url },
          })),
        }
      : {}),
    ...(input.only?.length
      ? { provider: { only: input.only, allow_fallbacks: false } }
      : {}),
  };
}

/** What a call cost, in USD: the `usage.cost` OpenRouter reports, or else
    its tokens at the model's prices, every input token priced as image
    input, the dearer kind. Null when neither is given: the run is then
    charged what it held. */
export function imageUsage(model, u) {
  if (!u || typeof u !== 'object') return null;
  const tokens = {
    input_tokens: Number(u.prompt_tokens) || 0,
    output_tokens: Number(u.completion_tokens) || 0,
  };
  const cost = u.cost == null ? NaN : Number(u.cost);
  if (Number.isFinite(cost) && cost >= 0) return { ...tokens, usd: cost };
  const p = MAI_IMAGE_USD[model];
  if (!p || u.completion_tokens == null) return null;
  const usd = tokens.input_tokens * p.image + tokens.output_tokens * p.out;
  return { ...tokens, usd: Math.round(usd * 1e6) / 1e6 };
}

/** The images of a finished call, as bytes and their type. Only PNG, JPEG
    and WebP are kept. */
export function imagesOf(data) {
  const files = [];
  for (const d of data?.data || []) {
    if (typeof d?.b64_json !== 'string') continue;
    const bytes = Buffer.from(d.b64_json.replace(/^data:[^,]*,/, ''), 'base64');
    const mime = imageType(bytes);
    if (mime) files.push({ data: bytes, mime });
  }
  if (!files.length) throw new Error('OpenRouter returned no image.');
  return files;
}

/** Makes an image in the background: returns its file and what it
    cost. Every failure is final (OpenRouter bills only what it delivers),
    so the run is refunded at once rather than left unconfirmed. */
export async function openrouterImage(input) {
  try {
    const refs = await Promise.all(
      (input.images || []).map((u) => referenceUrl(u)),
    );
    const data = await openrouter(
      'images',
      imageRequest(input, refs),
      IMAGE_TIMEOUT,
    );
    return {
      files: imagesOf(data),
      usage: imageUsage(input.model, data.usage),
    };
  } catch (e) {
    if (e && typeof e === 'object') e.safe = true;
    throw e;
  }
}
