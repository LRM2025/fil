/* Ideogram API v2 (developer.ideogram.ai). Generation runs with `async`, so
   submit returns a generation ID and GET /v2/generations/{id} reports
   pending, completed (with temporary image links) or failed. Background
   removal (v1) answers at once with the cutout's link. */

import { keyFor } from './keys.js';
import { IDEOGRAM_CUTOUT_USD } from './models.js';

const BASE = 'https://api.ideogram.ai/v2/';

// Exact sizes must be Ideogram presets; these match each aspect ratio.
export const IDEOGRAM_SIZES = {
  '1k': {
    '4:3': '1152x864',
    '1:1': '1024x1024',
    '3:4': '864x1152',
    '16:9': '1280x720',
    '9:16': '720x1280',
    '3:2': '1248x832',
    '2:3': '832x1248',
  },
  '2k': {
    '4:3': '2304x1728',
    '1:1': '2048x2048',
    '3:4': '1728x2304',
    '16:9': '2560x1440',
    '9:16': '1440x2560',
    '3:2': '2496x1664',
    '2:3': '1664x2496',
  },
};

/** A request to the Ideogram API: `path` is under v2/, or from the root when
    it starts with a slash. */
export async function ideogram(path, method = 'GET', body, timeout = 25000) {
  const response = await fetch(new URL(path, BASE), {
    method,
    headers: { 'Api-Key': keyFor('ideogram') },
    body,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const raw = data.error ?? data.message ?? data.detail;
    const detail = typeof raw === 'string' ? raw.slice(0, 160) : '';
    const e = new Error(
      response.status === 422
        ? 'Ideogram’s safety check rejected this prompt.'
        : `Ideogram rejected the request (${response.status})` +
            (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    throw e;
  }
  return data;
}

/** Starts an Ideogram generation. Source images are fetched from their signed
    links and uploaded; the first is edited and the rest guide it. Returns the
    generation ID. */
export async function ideogramSubmit(path, input) {
  const form = new FormData();
  form.append('prompt', input.prompt);
  form.append('size', input.size);
  form.append('quality', input.quality);
  form.append('num_images', String(input.num_images));
  form.append('async', 'true');
  for (let i = 0; i < input.images.length; i++) {
    const r = await fetch(input.images[i], {
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error('A reference image could not be read.');
    const type = (r.headers.get('content-type') || 'image/png').split(';')[0];
    form.append(
      'images',
      new Blob([await r.arrayBuffer()], { type }),
      `reference-${i}.${type.split('/')[1] || 'png'}`,
    );
  }
  const data = await ideogram(path, 'POST', form);
  return data.generation_id;
}

/** Cuts the subject of the image at `input.image` (a signed link; JPEG, PNG
    or WebP up to 25 MB) out onto a transparent PNG at its size. Ideogram
    answers when done with a temporary link, so the file is saved at once. */
export async function ideogramCutout(input) {
  const r = await fetch(input.image, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('The image could not be read.');
  const type = (r.headers.get('content-type') || 'image/png').split(';')[0];
  const form = new FormData();
  form.append(
    'image',
    new Blob([await r.arrayBuffer()], { type }),
    `image.${type.split('/')[1] || 'png'}`,
  );
  const out = (await ideogram('/v1/remove-background', 'POST', form, 120000))
    .data?.[0];
  if (out?.is_image_safe === false) {
    const e = new Error('Ideogram’s safety check rejected this image.');
    e.blocked = true;
    throw e;
  }
  if (!out?.url) throw new Error('Ideogram returned no cutout.');
  return { files: [{ url: out.url }], usage: { usd: IDEOGRAM_CUTOUT_USD } };
}

/** An Ideogram generation in the studio's job vocabulary, with its cost. */
export function ideogramState(r) {
  switch (r.status) {
    case 'completed': {
      const list = r.data || [];
      const files = list.filter((x) => x?.url).map((x) => ({ url: x.url }));
      if (!files.length && list.length)
        return {
          status: 'nsfw',
          error: 'Ideogram’s safety check withheld these images.',
        };
      const micros = Number(r.usage_cost_usd_micros);
      return {
        status: 'completed',
        files,
        ...(micros > 0 ? { usage: { usd: micros / 1e6 } } : {}),
      };
    }
    case 'pending':
      return { status: 'in_progress' };
    case 'failed':
      return {
        status:
          r.failure_reason === 'content_policy_violation' ? 'nsfw' : 'failed',
        error:
          r.failure_reason === 'content_policy_violation'
            ? 'Ideogram’s safety check rejected this prompt.'
            : 'Ideogram couldn’t make this image.',
      };
  }
  return { status: null };
}
