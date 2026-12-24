/* Kling's own API (kling.ai/document-api), new design standard: the model is
   in the path and an API key is the Bearer token. Requests are
   asynchronous: POST /text-to-video/kling-3.0 or /image-to-video/kling-3.0
   returns a task ID, and GET /tasks?task_ids={id} reports submitted,
   processing, succeeded (with the video's link, kept 30 days) or failed. */

import { keyFor } from './keys.js';
import { KLING_3_USD } from './models.js';

export async function kling(path, method = 'GET', body, timeout = 25000) {
  const response = await fetch('https://api-singapore.klingai.com/' + path, {
    method,
    headers: {
      Authorization: `Bearer ${keyFor('kling')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.code !== 0) {
    const detail =
      typeof data.message === 'string' ? data.message.slice(0, 160) : '';
    const e = new Error(
      // 1300 and 1301: blocked by Kling's content policy.
      [1300, 1301].includes(data.code)
        ? 'Kling’s safety check rejected this prompt.'
        : `Kling rejected the request (${data.code || response.status})` +
            (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    throw e;
  }
  return data;
}

/** The request for a Kling 3.0 job, with sound made to match or, with
    `sound` off, none: text alone, or one image as the first frame (the clip
    takes its shape). Returns the path to post it to. */
export function klingRequest(model, { prompt, ar, res, dur, sound, images }) {
  const settings = {
    audio: sound === 'off' ? 'off' : 'native',
    resolution: res,
    duration: dur,
  };
  if (images.length)
    return {
      path: `image-to-video/${model.version}`,
      input: {
        contents: [
          { type: 'prompt', text: prompt },
          { type: 'first_frame', url: images[0] },
        ],
        settings,
      },
    };
  return {
    path: `text-to-video/${model.version}`,
    input: { prompt, settings: { ...settings, aspect_ratio: ar } },
  };
}

/** What a Kling task cost in USD, from its billing: a resource package's
    units, or a USD balance's deduction. Null when it can't be told. */
function klingUsd(billing) {
  if (!Array.isArray(billing) || !billing.length) return null;
  let usd = 0;
  for (const b of billing) {
    const amount = Number(b.amount);
    if (!(amount >= 0)) return null;
    if (b.charge_type === 'unit' && b.package_type === 'video')
      usd += amount * KLING_3_USD.unit;
    else if (b.charge_type === 'cash' && b.currency === 'USD') usd += amount;
    else return null;
  }
  return usd;
}

/** A Kling task in the studio's job vocabulary. */
export function klingState(task = {}) {
  switch (task.status) {
    case 'succeeded': {
      const video = (task.outputs || []).find((o) => o.type === 'video');
      const seconds = Number(video?.duration);
      const usd = klingUsd(task.billing);
      return {
        status: 'completed',
        files: video?.url ? [{ url: video.url }] : [],
        ...(seconds > 0 || usd != null
          ? {
              usage: {
                ...(seconds > 0 ? { seconds } : {}),
                ...(usd != null ? { usd } : {}),
              },
            }
          : {}),
      };
    }
    case 'submitted':
      return { status: 'queued' };
    case 'processing':
      return { status: 'in_progress' };
    case 'failed':
      return {
        status: 'failed',
        error:
          'Kling couldn’t make this video' +
          (typeof task.message === 'string' && task.message
            ? `: ${task.message.slice(0, 160)}`
            : '.'),
      };
  }
  return { status: null };
}
