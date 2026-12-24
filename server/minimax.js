/* MiniMax's own API (platform.minimax.io) for MiniMax H3 Max video. Requests
   are asynchronous: POST /v2/video_generation returns a task ID, and
   GET /v2/query/video_generation/{id} reports queued, running, succeeded
   (with a temporary video link), failed or cancelled. Tasks can be queried
   for seven days. */

import { keyFor } from './keys.js';
import { minimaxUsd } from './models.js';

export async function minimax(path, method = 'GET', body, timeout = 25000) {
  const response = await fetch('https://api.minimax.io/' + path, {
    method,
    headers: {
      Authorization: `Bearer ${keyFor('minimax')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const raw = data.error?.message ?? data.message;
    const detail = typeof raw === 'string' ? raw.slice(0, 160) : '';
    const e = new Error(
      response.status === 422
        ? 'MiniMax’s safety check rejected this request.'
        : `MiniMax rejected the request (${response.status})` +
            (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    throw e;
  }
  return data;
}

const image = (url, role) => ({ type: 'image_url', image_url: { url }, role });

/** The request for a MiniMax job: text alone, one image as the first frame
    (the clip takes its shape, so no ratio is sent), or references (images
    and videos). */
export function minimaxRequest(
  model,
  { prompt, ar, res, dur, images, videos },
) {
  const base = {
    model: model.version,
    resolution: res.toUpperCase(),
    duration: dur,
  };
  const text = { type: 'text', text: prompt };
  if (images.length === 1 && !videos.length)
    return { ...base, content: [text, image(images[0], 'first_frame')] };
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

/** A MiniMax video task in the studio's job vocabulary. MiniMax reports the
    seconds and images it used but not the cost, which comes from its price
    list. */
export function minimaxState(task = {}) {
  switch (task.status) {
    case 'succeeded': {
      const url = task.content?.url;
      const u = task.usage || {};
      const seconds = Number(u.output_seconds);
      return {
        status: 'completed',
        files: url ? [{ url }] : [],
        ...(seconds > 0
          ? {
              usage: {
                seconds,
                usd: minimaxUsd(
                  String(task.resolution).toLowerCase(),
                  seconds,
                  Number(u.input_image_count) || 0,
                  Number(u.input_seconds) || 0,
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
      const why = task.error?.message;
      return {
        status: 'failed',
        error:
          'MiniMax couldn’t make this video' +
          (typeof why === 'string' && why ? `: ${why.slice(0, 160)}` : '.'),
      };
    }
    case 'cancelled':
      return { status: 'failed', error: 'MiniMax cancelled this video.' };
  }
  return { status: null };
}
