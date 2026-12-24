import sharp from 'sharp';
import { claudeSource } from './claudeImages.js';
import { keyFor } from './keys.js';
import { sniffMedia } from './mediaFiles.js';

/* Files on their way to a provider.

   Fil's server hands a run its files as links to its own storage, which only
   this computer can open. So before a request leaves for a provider, each of
   those links is swapped for the file itself, in the form that provider's
   documentation names: inside the request, or uploaded to it first. It
   happens in the one place every request goes out through (server/local/
   app.js), so a link to this computer never reaches anyone. */

const MB = 1024 * 1024;
const LINK = '/storage/v1/';
// The most of one request that's files kept inside it: below the smallest
// limit a provider names (64 MB), once they're written as text.
const INSIDE = 40 * MB;
// How long a request that takes files with it may take.
const PATIENCE = 10 * 60_000;

const refuse = (message) =>
  Object.assign(new Error(message), { status: 400, safe: true });
const inside = (file) =>
  `data:${file.type};base64,${file.body.toString('base64')}`;

/** A picture a provider takes: `file` as it is when its format is one of
    `types` and it's at most `most` bytes, else a copy that is. */
async function picture(file, types, most) {
  const { format, hasAlpha } = await sharp(file.body)
    .metadata()
    .catch(() => {
      throw refuse(`A picture couldn’t be read, so it wasn’t sent.`);
    });
  if (types.includes(format) && file.body.length <= most)
    return { ...file, type: `image/${format}`, format };
  const as = hasAlpha ? 'png' : 'jpeg';
  for (const side of [8192, 4096, 3072, 2048, 1536]) {
    const body = await sharp(file.body)
      .rotate()
      .resize(side, side, { fit: 'inside', withoutEnlargement: true })
      .toFormat(as, { quality: 92 })
      .toBuffer();
    if (body.length <= most)
      return { ...file, body, type: `image/${as}`, format: as };
  }
  throw refuse('A picture is too large to send. Use a smaller one.');
}
const PLAIN = ['jpeg', 'png'];
const ANY = [...PLAIN, 'webp'];

/** An answer's JSON, or an error naming `name` and what it said. */
async function answered(response, name) {
  const data = await response.json().catch(() => ({}));
  if (response.ok && !(data.base_resp?.status_code > 0) && !(data.code > 0))
    return data;
  const raw =
    data.error?.message ??
    data.message ??
    data.base_resp?.status_msg ??
    data.detail ??
    data.error;
  throw Object.assign(
    new Error(
      `${name} didn’t take the file (${response.status})${typeof raw === 'string' && raw ? `: ${raw.slice(0, 160)}` : '.'}`,
    ),
    {
      status: response.ok ? 400 : response.status,
      safe: true,
    },
  );
}
const post = (url, headers, body) =>
  fetch(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(PATIENCE),
    body: body instanceof FormData ? body : JSON.stringify(body),
    headers: {
      ...headers,
      ...(body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
    },
  });
/** Puts `file` at an address a provider gave for it. The address is the
    permission, so no key goes with it. */
async function put(url, file, headers, name) {
  if (!/^https:\/\//.test(url || ''))
    throw refuse(`${name} gave no place for the file.`);
  const response = await fetch(url, {
    method: 'PUT',
    redirect: 'error',
    signal: AbortSignal.timeout(PATIENCE),
    body: file.body,
    headers: { 'Content-Type': file.type, ...headers },
  });
  if (!response.ok)
    throw refuse(`${name} didn’t take the file (${response.status}).`);
}
const ENDS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/mp4': 'm4a',
  'model/gltf-binary': 'glb',
};
const named = (file) => `${file.kind}.${ENDS[file.type] || 'bin'}`;
const form = (fields, file) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  f.set('file', new Blob([file.body], { type: file.type }), named(file));
  return f;
};
/** `file`, when it's a clip `name` reads. */
const clip = (file, name, types = ['video/mp4', 'video/quicktime']) => {
  if (file.kind === 'video' && !types.includes(file.type))
    throw refuse(
      `${name} takes ${types.length > 1 ? 'MP4 and MOV' : 'MP4'} clips, and this one is ${(ENDS[file.type] || 'another kind').toUpperCase()}.`,
    );
  return file;
};

/* How each provider takes a file: `put(file, at, most)` changes the request
   where the link was. `at` is that place: { in: its object or list, key }.
   `most` is this file's share of what fits inside one request. */
const swap = (value) => (at) => (at.in[at.key] = value);
const WAYS = {
  // Claude: base64, in a source of its own shape.
  'api.anthropic.com': async (file, at) => {
    if (at.key !== 'url' || at.in.type !== 'url')
      throw refuse('Claude can’t open this file.');
    delete at.in.url;
    Object.assign(at.in, await claudeSource(file.body));
  },
  'api.openai.com': async (file, at, most) =>
    swap(inside(await picture(file, ANY, Math.min(most, 20 * MB))))(at),
  'api.x.ai': async (file, at, most) =>
    swap(
      inside(
        file.kind === 'image'
          ? await picture(file, ANY, Math.min(most, 20 * MB))
          : clip(file, 'xAI'),
      ),
    )(at),
  // BytePlus: pictures inside; a clip only from the web.
  'ark.ap-southeast.bytepluses.com': async (file, at, most) => {
    if (file.kind !== 'image')
      throw refuse(
        'BytePlus reads clips only from the web, and this one is on your computer. Use a picture, or another model.',
      );
    swap(inside(await picture(file, ANY, Math.min(most, 20 * MB))))(at);
  },
  // Kling and Black Forest Labs: bare base64.
  'api-singapore.klingai.com': async (file, at, most) =>
    swap(
      (await picture(file, PLAIN, Math.min(most, 20 * MB))).body.toString(
        'base64',
      ),
    )(at),
  'api.bfl.ai': async (file, at, most) =>
    swap(
      (await picture(file, ANY, Math.min(most, 20 * MB))).body.toString(
        'base64',
      ),
    )(at),
  'api.meshy.ai': async (file, at, most) => {
    if (file.kind === 'image')
      return swap(inside(await picture(file, ANY, Math.min(most, 20 * MB))))(
        at,
      );
    if (file.body.length > 100 * MB)
      throw refuse('This model is too large for Meshy.');
    swap(inside(file))(at);
  },
  // MiniMax and Meta: pictures and sounds inside, clips uploaded.
  'api.minimax.io': async (file, at, most) => {
    if (file.kind === 'image')
      return swap(inside(await picture(file, ANY, Math.min(most, 20 * MB))))(
        at,
      );
    if (file.kind === 'audio') return swap(inside(file))(at);
    const { file: kept } = await answered(
      await post(
        'https://api.minimax.io/v1/files/upload',
        { Authorization: `Bearer ${keyFor('minimax')}` },
        form({ purpose: 'video_generation_input' }, clip(file, 'MiniMax')),
      ),
      'MiniMax',
    );
    swap(`mm_file://${kept.file_id}`)(at);
  },
  'api.meta.ai': async (file, at, most) => {
    if (file.kind === 'image')
      return swap(inside(await picture(file, ANY, Math.min(most, 20 * MB))))(
        at,
      );
    if (file.kind === 'audio') return swap(inside(file))(at);
    const kept = await answered(
      await post(
        'https://api.meta.ai/v1/files',
        { Authorization: `Bearer ${keyFor('meta')}` },
        form(
          {
            purpose: 'user_data',
            'expires_after[anchor]': 'created_at',
            'expires_after[seconds]': '86400',
          },
          clip(file, 'Meta'),
        ),
      ),
      'Meta',
    );
    delete at.in[at.key];
    at.in.file_id = kept.id;
  },
  'api.heygen.com': async (file, at) => {
    const sent =
      file.kind === 'image' ? await picture(file, ANY, 30 * MB) : file;
    const { data } = await answered(
      await post(
        'https://api.heygen.com/v3/assets',
        { 'x-api-key': keyFor('heygen') },
        form({}, sent),
      ),
      'HeyGen',
    );
    if (at.key === 'audio_url') {
      delete at.in.audio_url;
      at.in.audio_asset_id = data.asset_id;
    } else {
      delete at.in.url;
      Object.assign(at.in, { type: 'asset_id', asset_id: data.asset_id });
    }
  },
  'api.higgsfield.ai': async (file, at) => {
    const sent =
      file.kind === 'image'
        ? await picture(file, ANY, 20 * MB)
        : clip(file, 'Higgsfield', ['video/mp4']);
    const to = await answered(
      await post(
        'https://api.higgsfield.ai/files/generate-upload-url',
        { Authorization: `Key ${keyFor('higgsfield')}` },
        { content_type: sent.type },
      ),
      'Higgsfield',
    );
    await put(to.upload_url, sent, to.upload_headers, 'Higgsfield');
    swap(to.public_url)(at);
  },
  'openapi.tripo3d.ai': async (file, at) => {
    const { tripoUpload } = await import('./tripo.js');
    const sent =
      file.kind === 'image' ? await picture(file, PLAIN, 20 * MB) : file;
    swap(await tripoUpload(sent.body, named(sent), ENDS[sent.type] || 'glb'))(
      at,
    );
  },
  'api.magnific.com': async (file, at) => {
    const sent = await picture(file, ANY, 20 * MB);
    const data = await answered(
      await post(
        'https://api.magnific.com/v1/ai/uploads/request-url',
        { 'x-magnific-api-key': keyFor('magnific') },
        { files: [{ content_type: sent.type }] },
      ),
      'Magnific',
    );
    const to = (data.files || data.data?.files || [])[0] || {};
    await put(to.upload_url, sent, to.headers, 'Magnific');
    swap(to.asset_url)(at);
  },
  'queue.fal.run': async (file, at) => {
    const to = await answered(
      await post(
        'https://rest.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3',
        {
          Authorization: `Key ${keyFor('fal')}`,
          'X-Fal-Object-Lifecycle-Preference': JSON.stringify({
            expiration_duration_seconds: 3600,
          }),
        },
        { file_name: named(file), content_type: file.type },
      ),
      'fal',
    );
    await put(to.upload_url, file, {}, 'fal');
    swap(to.file_url)(at);
  },
  'api.cleanvoice.ai': async (file, at) => {
    const to = await answered(
      await fetch(
        `https://api.cleanvoice.ai/v2/upload?filename=${named(file)}`,
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(PATIENCE),
          headers: { 'X-API-Key': keyFor('cleanvoice') },
        },
      ),
      'Cleanvoice',
    );
    await put(to.signedUrl, file, {}, 'Cleanvoice');
    swap(to.signedUrl.split('?')[0])(at);
  },
};
// Their own clients' waits: a stream is stopped by whoever reads it.
const OWN_CLOCK = ['api.anthropic.com', 'api.openai.com'];

/** The places in `value` that hold a link to a file here, whole. */
function linksIn(value, isLink, found = []) {
  if (value && typeof value === 'object')
    for (const key of Object.keys(value)) {
      if (isLink(value[key])) found.push({ in: value, key, link: value[key] });
      else linksIn(value[key], isLink, found);
    }
  return found;
}

let here = null; // { origin, read }
/** Where this Fil's files are (server/local/app.js): the `origin` their
    links start with, and `read`, which fetches one. */
export const connectFiles = (at) => (here = at);
const isLink = (v) =>
  typeof v === 'string' && v.startsWith(here.origin + LINK) && !/\s/.test(v);

/** Swaps each link to a file here in `body`, a request for the provider at
    `to`, for the file. Whether it had any. */
export async function sendFiles(to, body) {
  const links = here ? linksIn(body, isLink) : [];
  if (!links.length) return false;
  const way = WAYS[new URL(to).hostname];
  if (!way) throw refuse('This provider can’t read files from your computer.');
  // Each file read once, however often it's named.
  const files = new Map();
  const fileAt = async (link) => {
    if (!files.has(link)) {
      const response = await here.read(link);
      if (!response.ok)
        throw refuse('A file this needs couldn’t be read from your library.');
      const bytes = Buffer.from(await response.arrayBuffer());
      const said = (response.headers.get('content-type') || '')
        .split(';')[0]
        .trim();
      const type = /^(image|video|audio|model)\//.test(said)
        ? said
        : sniffMedia(bytes)?.mime || said || 'application/octet-stream';
      files.set(link, { body: bytes, type, kind: type.split('/')[0] });
    }
    return files.get(link);
  };
  for (const at of links)
    await way(await fileAt(at.link), at, Math.floor(INSIDE / links.length));
  return true;
}

/** `init` (fetch's) for a request to `to`, with the files it names in it;
    `init` itself when it names none. */
export async function outgoing(to, init) {
  const fields = init?.body instanceof URLSearchParams;
  if (!here || (!fields && typeof init?.body !== 'string')) return init;
  if (!fields && !init.body.includes(here.origin + LINK)) return init;
  let body;
  try {
    body = fields ? Object.fromEntries(init.body) : JSON.parse(init.body);
  } catch {
    return init;
  }
  if (!(await sendFiles(to, body))) return init;
  return {
    ...init,
    body: fields ? new URLSearchParams(body) : JSON.stringify(body),
    ...(OWN_CLOCK.includes(new URL(to).hostname)
      ? {}
      : { signal: AbortSignal.timeout(PATIENCE) }),
  };
}
