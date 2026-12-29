/* Google's Gemini API (ai.google.dev), with GEMINI_API_KEY. Gemini Omni
   Flash makes video and Nano Banana 3.0 images through the Interactions API,
   each in one synchronous call that returns the file, so they run in the background. Images go inline as base64; the API doesn't fetch
   links. Veo is not used: the Gemini API retires every Veo model on October
   22, 2026. */

import { keyFor } from './keys.js';
import { GEMINI_OMNI_USD, NANO_BANANA_USD } from './models.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
const IMAGE_MAX = 20 * 1024 * 1024;

/** A Gemini API call, answered as JSON; with `stream`, the response itself
    once Google accepts the request (its body is server-sent events). */
export async function gemini(path, body, timeout = 25000, stream = false) {
  const response = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'x-goog-api-key': keyFor('google'),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  if (stream && response.ok) return response;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const raw = data.error?.message;
    const detail = typeof raw === 'string' ? raw.slice(0, 160) : '';
    const e = new Error(
      `Google rejected the request (${response.status})` +
        (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    throw e;
  }
  return data;
}

/** A reference image's bytes, base64, and type. The links are the server's
    own signed storage URLs; the download is capped and must be an image. */
export async function imageData(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('A reference image couldn’t be read.');
  const mime = (response.headers.get('content-type') || '').split(';')[0];
  if (!/^image\/(png|jpeg|webp|gif)$/.test(mime))
    throw new Error('Gemini takes PNG, JPEG, WebP or GIF images.');
  const buf = Buffer.from(await response.arrayBuffer());
  if (buf.byteLength > IMAGE_MAX)
    throw new Error('A reference image is too large for Gemini.');
  return { data: buf.toString('base64'), mime };
}
/** A reference image as an Interactions input block. */
async function inlineImage(url) {
  const { data, mime } = await imageData(url);
  return { type: 'image', data, mime_type: mime };
}

/** The Interactions request for a clip: one image is the first frame. */
export async function omniRequest({
  model,
  prompt,
  ar,
  res,
  dur,
  images = [],
}) {
  const blocks = await Promise.all(images.map(inlineImage));
  return {
    model,
    input: blocks.length ? [...blocks, { type: 'text', text: prompt }] : prompt,
    response_format: {
      type: 'video',
      aspect_ratio: ar,
      resolution: res,
      duration: `${dur || 10}s`,
      // 720p clips of up to 10 s stay under the 4 MB inline limit.
      delivery: 'inline',
    },
    ...(blocks.length
      ? { generation_config: { video_config: { task: 'image_to_video' } } }
      : {}),
    store: false,
  };
}

/** Tokens a usage block reports for one output modality. */
function modalityTokens(list, name) {
  if (Array.isArray(list))
    return list
      .filter((x) => String(x.modality || '').toLowerCase() === name)
      .reduce((n, x) => n + (Number(x.tokens ?? x.token_count) || 0), 0);
  return Number(list?.[name]) || 0;
}
/** What a finished interaction cost, in USD, from the tokens it reports. */
export function omniUsd(usage = {}) {
  const video = modalityTokens(usage.output_tokens_by_modality, 'video');
  if (!video) return null;
  const input = Number(usage.total_input_tokens) || 0;
  const text =
    (Number(usage.total_thought_tokens) || 0) +
    modalityTokens(usage.output_tokens_by_modality, 'text');
  return (
    input * GEMINI_OMNI_USD.input +
    text * GEMINI_OMNI_USD.text +
    video * GEMINI_OMNI_USD.video
  );
}

/** The video block of a finished interaction. */
export function omniVideo(interaction) {
  if (interaction.status === 'failed') {
    const err = interaction.errors?.[0] || {};
    throw new Error(
      typeof err.message === 'string' && err.message
        ? `Google couldn’t make this clip: ${err.message.slice(0, 160)}`
        : 'Google couldn’t make this clip.',
    );
  }
  for (const step of interaction.steps || [])
    for (const block of step.content || [])
      if (block?.type === 'video' && (block.data || block.uri)) return block;
  if (interaction.output_video?.data || interaction.output_video?.uri)
    return interaction.output_video;
  // A safety block finishes without a video.
  const e = new Error(
    'Google returned no video. Its safety filters may have blocked this prompt or image.',
  );
  e.blocked = true;
  throw e;
}

/** The Interactions request for one Nano Banana image: the prompt, then the
    reference images (the first is the one an edit changes). Nano Banana 3
    draws on transparency with `background: 'transparent'`, as a PNG with
    alpha (a real run: a mug 63% clear with clean edges, at the
    usual tokens); 2.1 returns only JPEGs. */
export async function imageRequest({
  model,
  prompt,
  ar,
  res,
  effort,
  background,
  images = [],
}) {
  const blocks = await Promise.all(images.map(inlineImage));
  const clear = background === 'transparent';
  return {
    model,
    input: [{ type: 'text', text: prompt }, ...blocks],
    response_format: {
      type: 'image',
      mime_type: clear ? 'image/png' : 'image/jpeg',
      aspect_ratio: ar,
      // Upper case only: "2k" is refused.
      image_size: String(res || '2k').toUpperCase(),
      ...(clear ? { background: 'transparent' } : {}),
    },
    generation_config: { thinking_level: effort || 'medium' },
    store: false,
  };
}

/** What a finished Nano Banana image cost, in USD, from its tokens. */
export function imageUsd(usage = {}) {
  const image = modalityTokens(usage.output_tokens_by_modality, 'image');
  if (!image) return null;
  const p = NANO_BANANA_USD;
  return (
    (Number(usage.total_input_tokens) || 0) * p.input +
    ((Number(usage.total_thought_tokens) || 0) +
      modalityTokens(usage.output_tokens_by_modality, 'text')) *
      p.text +
    image * p.image
  );
}

/** The image block of a finished interaction. */
export function imageBlock(interaction) {
  if (interaction.status === 'failed') {
    const err = interaction.errors?.[0] || {};
    throw new Error(
      typeof err.message === 'string' && err.message
        ? `Google couldn’t make this image: ${err.message.slice(0, 160)}`
        : 'Google couldn’t make this image.',
    );
  }
  for (const step of interaction.steps || [])
    for (const block of step.content || [])
      if (block?.type === 'image' && block.data) return block;
  if (interaction.output_image?.data) return interaction.output_image;
  // A safety block finishes without an image.
  const e = new Error(
    'Google returned no image. Its safety filters may have blocked this prompt or image.',
  );
  e.blocked = true;
  throw e;
}

/** Makes `n` Nano Banana images, one call each, side by side. The images are
    read once and sent with every call. Any that fail are dropped; with none
    made, the first failure is the run's. */
async function nanoImages(input) {
  const body = await imageRequest(input);
  const runs = await Promise.allSettled(
    Array.from({ length: input.n || 1 }, () =>
      gemini('interactions', body, 5 * 60 * 1000),
    ),
  );
  const files = [];
  let usd = 0,
    priced = true,
    failure = null;
  for (const r of runs) {
    try {
      if (r.status === 'rejected') throw r.reason;
      const block = imageBlock(r.value);
      files.push({
        data: Buffer.from(block.data, 'base64'),
        mime: block.mime_type || 'image/jpeg',
      });
      const cost = imageUsd(r.value.usage);
      if (cost == null) priced = false;
      else usd += cost;
    } catch (e) {
      failure ||= e;
    }
  }
  if (!files.length) throw failure;
  return {
    files,
    usage: priced ? { usd: Math.round(usd * 1e6) / 1e6 } : undefined,
  };
}

/** Downloads a video Google returned as a file link, with the key. */
async function downloadVideo(uri) {
  const url = new URL(uri);
  if (url.protocol !== 'https:' || url.hostname !== new URL(BASE).hostname)
    throw new Error('Unexpected Google file link.');
  const response = await fetch(url, {
    headers: { 'x-goog-api-key': keyFor('google') },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error('The Google video download failed.');
  return Buffer.from(await response.arrayBuffer());
}

/** Runs a Google job in the background: returns files and usage. */
export async function googleRun(input, medium) {
  if (medium === 'image') return nanoImages(input);
  if (medium !== 'video') throw new Error('This medium is not available.');
  const interaction = await gemini(
    'interactions',
    await omniRequest(input),
    10 * 60 * 1000,
  );
  const block = omniVideo(interaction);
  const data = block.data
    ? Buffer.from(block.data, 'base64')
    : await downloadVideo(block.uri);
  const usd = omniUsd(interaction.usage);
  return {
    files: [{ data, mime: block.mime_type || 'video/mp4' }],
    usage: usd != null ? { usd } : undefined,
  };
}
