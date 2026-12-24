/* Meta's Model API (dev.meta.ai) for Muse Image and Muse Video. Its OpenAI-compatible
   images endpoints answer only when the image is done (Muse Image may first
   search the web for references and facts, and lay out charts in code), so
   it runs in the background: POST /v1/images/generations draws
   from a prompt, and /v1/images/edits edits or combines up to ten images,
   sent as links in Meta's JSON form. Images come back as base64. Muse
   Wonder and Muse Spark pages are chat completions on the same API
   (server/chatApi.js).
   Fil uses Meta's standard tier, which doesn't train on what it's sent. */

import { keyFor } from './keys.js';
import { createHash } from 'node:crypto';
import { MUSE_IMAGE_USD, museVideoUsd } from './models.js';

async function metaResponse(path, body, timeout) {
  const response = await fetch('https://api.meta.ai/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${keyFor('meta')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const err = data.error || {};
    const detail =
      typeof err.message === 'string'
        ? err.message.replace(/https?:\/\/\S+/gi, '[reference]').slice(0, 160)
        : '';
    const blocked = err.code === 'content_policy_violation';
    const e = new Error(
      blocked
        ? 'Meta’s safety check rejected this request.'
        : response.status === 401 || response.status === 403
          ? 'Meta rejected the API key. Check your key in Settings › API keys.'
          : response.status === 402
            ? 'Your Meta account is out of credit. Top it up there, or try another model.'
            : response.status === 429
              ? 'Meta is busy or out of quota. Try again shortly.'
              : `Meta rejected the request (${response.status})` +
                (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    if (blocked) e.blocked = true;
    throw e;
  }
  return response;
}

export async function meta(path, body, timeout = 10 * 60 * 1000) {
  return (await metaResponse(path, body, timeout)).json();
}

/** Muse takes signed URLs in JSON. @PreviousVideo names the first attached
    clip as the shot to extend. Any remaining clips are numbered from @Video1. */
export function museVideoRequest(
  model,
  { prompt, ar, res, dur, images, videos, audios },
) {
  const extend = videos.length && /@PreviousVideo\b/.test(prompt);
  const clips = extend ? videos.slice(1) : videos;
  return {
    model: model.version,
    prompt: extend
      ? prompt.replaceAll(/@PreviousVideo\b/g, 'the previous video')
      : prompt,
    duration: dur,
    ratio: ar,
    resolution: res,
    ...(images.length && {
      reference_images: images.map((image_url) => ({ image_url })),
    }),
    ...(extend && { previous_video: { video_url: videos[0] } }),
    ...(clips.length && {
      reference_videos: clips.map((video_url) => ({ video_url })),
    }),
    ...(audios.length && {
      reference_audios: audios.map((audio_url) => ({ audio_url })),
    }),
  };
}

export async function museVideoSubmit(input, userId) {
  const job = await meta(
    'videos',
    {
      ...input,
      ...(userId && {
        safety_identifier: createHash('sha256')
          .update('fil:meta:' + userId)
          .digest('hex'),
      }),
    },
    25000,
  );
  return job.id;
}

// Poll and download only from Meta's authenticated endpoints. No signed
// input links or provider credentials are stored in the job.
function videoPath(id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Invalid Meta video id.');
  return 'videos/' + id;
}
export const museVideoContent = (id) =>
  metaResponse(videoPath(id) + '/content', undefined, 60000);

export async function museVideoPoll(id, kept) {
  const job = await meta(videoPath(id), undefined, 10000);
  if (job.status === 'completed') {
    const seconds = Number(job.seconds) || kept?.dur;
    const refs = kept?.refs || [];
    const input = refs.reduce((sum, s) => sum + s, 0);
    return {
      status: 'completed',
      ...(seconds > 0 && {
        usage: {
          usd: museVideoUsd(seconds, input),
          museVideo: { dur: seconds, refs },
        },
      }),
    };
  }
  if (job.status === 'failed') {
    if (job.error?.code === 'content_policy_violation')
      return {
        status: 'nsfw',
        error: 'Meta’s safety check rejected this video.',
      };
    return {
      status: 'failed',
      error:
        'Muse Video 2 couldn’t make this clip. Check your prompt and references.',
    };
  }
  return {
    status: ['queued', 'in_progress'].includes(job.status) ? job.status : null,
  };
}

/** Muse Image's `size` for a ratio: only its shape counts (it draws at its
    own resolution), so the ratio itself, scaled to about 1,024 px. */
export function museSize(ar = '1:1') {
  const [w, h] = ar.split(':').map(Number);
  const k = Math.floor(1024 / Math.max(w, h)) || 1;
  return `${w * k}x${h * k}`;
}

/** The request for Muse Image: `n` images from the prompt, editing or
    combining any images given. `effort` is its reasoning strength: high
    refines over several passes, low draws once. The price is the same. */
export function museImageRequest(model, { prompt, ar, n, effort, images }) {
  return {
    model: model.version,
    prompt,
    n: n || 1,
    size: museSize(ar),
    reasoning_strength: effort || 'high',
    response_format: 'b64_json',
    output_format: 'png',
    ...(images.length
      ? { images: images.map((image_url) => ({ image_url })) }
      : {}),
  };
}

/** An image's type from its first bytes: PNG, JPEG or WebP, else null. */
function imageType(bytes) {
  const head = bytes.subarray(0, 12);
  if (head.subarray(0, 4).toString('hex') === '89504e47') return 'image/png';
  if (head.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (
    head.subarray(0, 4).toString('latin1') === 'RIFF' &&
    head.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'image/webp';
  return null;
}

/** Makes Muse Image's images (in the background: it answers when
    done) and returns them with their cost: $0.01 each, for the images it
    returned. */
export async function museImageRun(input) {
  const data = await meta(
    input.images ? 'images/edits' : 'images/generations',
    input,
  );
  const files = (data.data || [])
    .filter((d) => typeof d?.b64_json === 'string' && d.b64_json)
    .map((d) => {
      const bytes = Buffer.from(d.b64_json, 'base64');
      return { data: bytes, mime: imageType(bytes) };
    })
    .filter((f) => f.mime);
  if (!files.length)
    throw new Error('Muse Image didn’t return an image. Try again.');
  return {
    files,
    usage: { images: files.length, usd: files.length * MUSE_IMAGE_USD },
  };
}

/** A failed Muse Image run, in words. */
export function museImageError(e) {
  if (e.blocked || e.safe || (e.status && e.status < 500)) return e.message;
  if (e.name === 'TimeoutError')
    return 'Muse Image took too long to answer. Try again.';
  return 'Muse Image couldn’t make this image. Try again.';
}
