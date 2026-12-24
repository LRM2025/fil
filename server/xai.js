/* xAI Imagine API (docs.x.ai) for Grok Imagine video. Requests are
   asynchronous: submit returns a request ID; GET /videos/{id} reports
   pending, done (with a temporary video URL), failed or expired. */

import { keyFor } from './keys.js';

export async function xai(path, method = 'GET', body, timeout = 25000) {
  const response = await fetch('https://api.x.ai/v1/' + path, {
    method,
    headers: {
      Authorization: `Bearer ${keyFor('xai')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const raw = data.error?.message ?? data.error ?? data.message;
    const detail = typeof raw === 'string' ? raw.slice(0, 160) : '';
    const e = new Error(
      `xAI rejected the request (${response.status})` +
        (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    throw e;
  }
  return data;
}

/** The video request for a Grok Imagine job. One image is the first frame (the
    clip keeps that image's shape); several guide the clip as references,
    which xAI caps at 720p. */
export function videoRequest(model, { prompt, ar, res, dur, images }) {
  const base = { model: model.version, prompt, duration: dur };
  if (images.length === 1)
    return { ...base, image: { url: images[0] }, resolution: res };
  if (images.length > 1)
    return {
      ...base,
      reference_images: images.map((url) => ({ url })),
      aspect_ratio: ar,
      resolution: res === '1080p' ? '720p' : res,
    };
  return { ...base, aspect_ratio: ar, resolution: res };
}

/** An xAI video request in the studio's job vocabulary, with the cost xAI
    reports for it (in ticks of 1e-10 USD). */
export function xaiState(r) {
  switch (r.status) {
    case 'done': {
      const url = r.video?.url;
      const seconds = Number(r.video?.duration);
      const ticks = Number(r.usage?.cost_in_usd_ticks);
      return {
        status: 'completed',
        files: url ? [{ url }] : [],
        ...(seconds > 0 || ticks > 0
          ? {
              usage: {
                ...(seconds > 0 ? { seconds } : {}),
                ...(ticks > 0 ? { usd: ticks / 1e10 } : {}),
              },
            }
          : {}),
      };
    }
    case 'pending':
      return { status: 'in_progress' };
    case 'expired':
      return {
        status: 'failed',
        error: 'The video request expired before it finished.',
      };
    case 'failed':
      return {
        status: 'failed',
        error: 'Grok Imagine couldn’t make this video.',
      };
  }
  return { status: null };
}
