/* Magnific (formerly Freepik), docs.magnific.com. Upscaling at 2x, Creative
   or Precision V2: submit returns a task ID and GET on the same path with
   /{id} reports CREATED, IN_PROGRESS, COMPLETED (with image links) or FAILED.
   Background removal (beta) answers at once with the cutout's links. */

const BASE = 'https://api.magnific.com/v1/ai/';
import { keyFor } from './keys.js';
import { canUpscale, EUR_USD, MAGNIFIC_CUTOUT_EUR } from './models.js';
/** Today's euro → dollar rate from the ECB's daily reference rates, for
    Magnific's euro prices. Cached for 12 hours; the last known rate stands
    in if the ECB can't be reached. */
let rate = { usd: EUR_USD, at: 0 };
export async function eurUsd() {
  if (Date.now() - rate.at < 12 * 3600e3) return rate.usd;
  try {
    const xml = await (
      await fetch(
        'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',
        {
          signal: AbortSignal.timeout(5000),
        },
      )
    ).text();
    const usd = Number(
      /currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/.exec(xml)?.[1],
    );
    if (usd > 0.5 && usd < 2) rate = { usd, at: Date.now() };
  } catch {
    rate.at = Date.now() - 11 * 3600e3; // try again in an hour
  }
  return rate.usd;
}

/** A request to the Magnific API. `body` is JSON, or URLSearchParams for the
    form-encoded endpoints. */
export async function magnific(path, method = 'GET', body, timeout = 25000) {
  const form = body instanceof URLSearchParams;
  const response = await fetch(BASE + path, {
    method,
    headers: {
      'x-magnific-api-key': keyFor('magnific'),
      'Content-Type': form
        ? 'application/x-www-form-urlencoded'
        : 'application/json',
      Accept: 'application/json',
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const raw = data.message ?? data.problem?.message ?? data.error;
    const detail = typeof raw === 'string' ? raw.slice(0, 160) : '';
    const e = new Error(
      `Magnific rejected the request (${response.status})` +
        (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    throw e;
  }
  // Most answers are wrapped in `data`; background removal's isn't.
  return data.data || data;
}

/** Width and height from a PNG, JPEG or WebP header, or null. */
export function imageDims(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47)
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: walk the markers to a start-of-frame segment.
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m))
        return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  if (
    b.toString('latin1', 0, 4) === 'RIFF' &&
    b.toString('latin1', 8, 12) === 'WEBP'
  ) {
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8X')
      return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (kind === 'VP8 ')
      return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (kind === 'VP8L') {
      const v = b.readUInt32LE(21);
      return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)];
    }
  }
  return null;
}

/** The [width, height] of the image at `url` from its first 64 KB, or from
    the whole file when the header lies further in; null if unreadable. */
export async function remoteDims(url) {
  try {
    const r = await fetch(url, {
      headers: { Range: 'bytes=0-65535' },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const dims = imageDims(Buffer.from(await r.arrayBuffer()));
    // A 200 is the whole file already.
    if (dims || r.status === 200) return dims;
    const all = await fetch(url, { signal: AbortSignal.timeout(8000) });
    return all.ok ? imageDims(Buffer.from(await all.arrayBuffer())) : null;
  } catch {
    return null;
  }
}

const FAITHFUL = 'magnific/image-upscaler-precision-v2';
// Upscale ×2, faithful. On a real camera frame these kept the
// face: eyes and brows within measuring error, stubble there, no earring,
// where Creative made brows 8 to 10% wider and added one. `smart_grain` stays
// off: at its default of 7 a flat wall came back ten times noisier.
const FAITHFUL_SETTINGS = {
  scale_factor: 2,
  flavor: 'photo',
  ultra_detail: 0,
  smart_grain: 0,
};

/** Where an upscale's task is on Magnific, from the run's stored endpoint. */
export const magnificTaskPath = (endpoint, id) =>
  `${endpoint === FAITHFUL ? FAITHFUL.split('/')[1] : 'image-upscaler'}/${encodeURIComponent(id)}`;

/** Starts a 2x upscale of the image at `input.image` on `endpoint`, the
    model's. Returns the task ID. */
export async function magnificSubmit(input, endpoint) {
  const r = await fetch(input.image, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('The image to upscale could not be read.');
  const bytes = Buffer.from(await r.arrayBuffer());
  const dims = imageDims(bytes);
  if (!dims) throw new Error('Magnific can upscale PNG, JPEG and WebP images.');
  if (!canUpscale(...dims))
    throw new Error('Magnific can only double images below 4K.');
  const image = bytes.toString('base64');
  const task =
    endpoint === FAITHFUL
      ? await magnific(FAITHFUL.split('/')[1], 'POST', {
          image,
          ...FAITHFUL_SETTINGS,
        })
      : await magnific('image-upscaler', 'POST', {
          image,
          scale_factor: '2x',
          optimized_for: 'standard',
          // Reusing the generation prompt guides the added detail.
          ...(input.prompt ? { prompt: input.prompt.slice(0, 1000) } : {}),
        });
  return task.task_id;
}

/** Cuts the subject of the image at `input.image` (a signed link; JPEG, PNG
    or WebP up to 20 MB) out onto a transparent PNG at full size, up to 25
    MP. Magnific's links last five minutes, so the file is saved at once. */
export async function magnificCutout(input) {
  const out = await magnific(
    'beta/remove-background',
    'POST',
    new URLSearchParams({ image_url: input.image }),
    120000,
  );
  const url = out.high_resolution || out.url;
  if (!url) throw new Error('Magnific returned no cutout.');
  return {
    files: [{ url }],
    usage: {
      usd: Math.round(MAGNIFIC_CUTOUT_EUR * (await eurUsd()) * 1e4) / 1e4,
    },
  };
}

/** A Magnific task in the studio's job vocabulary. */
export function magnificState(t) {
  switch (t.status) {
    case 'COMPLETED':
      return {
        status: 'completed',
        files: (t.generated || []).filter(Boolean).map((url) => ({ url })),
      };
    case 'CREATED':
      return { status: 'queued' };
    case 'IN_PROGRESS':
      return { status: 'in_progress' };
    case 'FAILED':
      return {
        status: 'failed',
        error: 'Magnific couldn’t upscale this image.',
      };
  }
  return { status: null };
}
