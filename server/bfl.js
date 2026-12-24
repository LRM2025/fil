/* Black Forest Labs' API (docs.bfl.ai) for FLUX 3 Image and FLUX 3 Video,
   on the global endpoint api.bfl.ai, the key in the x-key header. Requests
   are asynchronous: POST /v1/flux-3-image or /v1/flux-3-video returns an
   ID, a polling_url on the cluster that holds the task, and its cost in
   BFL credits (a cent each). The polling URL is what a run stores and polls
   (BFL asks for it rather than one built from the ID): Pending, Reasoning,
   Generating, Ready (result.sample, a signed link that lasts an hour for an
   image and about two for a video), Request Moderated, Content Moderated,
   Error or Task not found. A finished task reports its settled cost. The
   key is only ever sent to bfl.ai. */

import { keyFor } from './keys.js';
import { FLUX_3_VIDEO_RES } from './models.js';

const BASE = 'https://api.bfl.ai/v1/';

/** `value` as a link the key may go to: https on bfl.ai or a subdomain,
    without credentials or a port. Null otherwise. */
export function bflUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    return null;
  if (url.hostname !== 'bfl.ai' && !url.hostname.endsWith('.bfl.ai'))
    return null;
  return url.href;
}

/** What a BFL error body says: its message, or its validation errors. */
function detailOf(data = {}) {
  const d = data.detail ?? data.message ?? data.error;
  if (typeof d === 'string') return d.slice(0, 160);
  if (Array.isArray(d))
    return d
      .map((x) =>
        typeof x?.msg === 'string'
          ? (Array.isArray(x.loc) ? x.loc.slice(1).join('.') + ': ' : '') +
            x.msg
          : '',
      )
      .filter(Boolean)
      .join('; ')
      .slice(0, 160);
  return '';
}

/** A failed BFL response as an error that names what to fix. */
function bflError(status, data) {
  const detail = detailOf(data);
  const e = new Error(
    status === 401 || status === 403
      ? 'Black Forest Labs rejected the API key. Check your key in Settings › API keys.'
      : status === 402
        ? 'Black Forest Labs’ account is out of credit. Try another model.'
        : status === 429
          ? 'Black Forest Labs is running as many tasks as it allows. Try again in a minute.'
          : `Black Forest Labs rejected the request (${status})` +
            (detail ? `: ${detail}` : '.'),
  );
  e.status = status;
  return e;
}

async function call(url, method, body, timeout) {
  const response = await fetch(url, {
    method,
    headers: {
      'x-key': keyFor('bfl'),
      accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  // A task that failed can answer a poll with 503 and its status in the
  // body: that's its answer, not an outage.
  if (!response.ok && !(method === 'GET' && typeof data.status === 'string'))
    throw bflError(response.status, data);
  return data;
}

/** Starts a FLUX 3 task at `path` (flux-3-image or flux-3-video) and
    returns the link to poll it at, or null when BFL gave none. */
export async function bflSubmit(path, input) {
  const data = await call(BASE + path, 'POST', input, 25000);
  return (
    bflUrl(data.polling_url) ||
    (typeof data.id === 'string' && /^[\w-]{6,100}$/.test(data.id)
      ? `${BASE}get_result?id=${encodeURIComponent(data.id)}`
      : null)
  );
}

/** A task's state, read from the polling link the run stored. */
export async function bflPoll(stored) {
  const url = bflUrl(stored);
  if (!url) throw new Error('This run’s Black Forest Labs link isn’t valid.');
  return call(url, 'GET', undefined, 10000);
}

/** The request for a FLUX 3 image: the prompt, and up to ten images it
    edits or combines (it says how). `fit` keeps the first image's framing
    (the image editor's Original ratio). */
export function fluxImageRequest(model, { prompt, ar, res, images, fit }) {
  return {
    prompt,
    aspect_ratio: fit && images.length ? 'auto' : ar,
    resolution: res,
    ...(images.length ? { images } : {}),
  };
}

/** The request for a FLUX 3 clip, always with its sound: text alone, or
    one image as its first frame, pixel for pixel (the clip follows its
    shape). */
export function fluxVideoRequest(model, { prompt, ar, res, dur, images }) {
  const base = {
    prompt,
    duration: dur,
    resolution: FLUX_3_VIDEO_RES[res] || 'hd',
    generate_audio: true,
  };
  if (images.length)
    return {
      mode: 'i2v',
      ...base,
      keyframes: [images[0]],
      aspect_ratio: 'auto',
    };
  return { mode: 't2v', ...base, aspect_ratio: ar };
}

/** A FLUX 3 task in the studio's job vocabulary, with the cost BFL
    settled (credits, a cent each). `medium` names what it made. */
export function bflState(task = {}, medium = 'image') {
  const noun = medium === 'video' ? 'video' : 'image';
  const reasons = task.details?.['Moderation Reasons'];
  const why =
    Array.isArray(reasons) && reasons.length
      ? ` (${reasons
          .filter((r) => typeof r === 'string')
          .join(', ')
          .slice(0, 120)})`
      : '';
  switch (task.status) {
    case 'Ready': {
      const url = task.result?.sample;
      const credits = task.cost == null ? NaN : Number(task.cost);
      return {
        status: 'completed',
        files: typeof url === 'string' && url ? [{ url }] : [],
        ...(credits >= 0 ? { usage: { usd: credits / 100 } } : {}),
      };
    }
    case 'Pending':
      return { status: 'queued' };
    case 'Reasoning':
    case 'Generating':
      return { status: 'in_progress' };
    case 'Request Moderated':
      return {
        status: 'nsfw',
        error: `Black Forest Labs’ safety check rejected this request${why}.`,
      };
    case 'Content Moderated':
      return {
        status: 'nsfw',
        error: `Black Forest Labs’ safety check blocked this ${noun}${why}.`,
      };
    case 'Error':
      return {
        status: 'failed',
        error: `FLUX 3 couldn’t make this ${noun}. Try again.`,
      };
    case 'Task not found':
      return {
        status: 'failed',
        error: `The ${noun} request expired before it finished.`,
      };
  }
  return { status: null };
}
