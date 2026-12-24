/* A large file into Storage a piece at a time, through its resumable
   uploads (the tus protocol: https://tus.io/protocols/resumable-upload), so
   an hour of video (1–2 GB) goes up without one request carrying it all,
   says how far it's got, and carries on after a dropped connection from
   where Storage says it got to. Used for imported videos, in the studio
   (videoLinks.js) and on the server (server/videoImport.js). */

// Storage takes a resumable upload in pieces of exactly 6 MB (the last
// may be shorter).
export const PIECE = 6 * 1024 * 1024;
const TRIES = 6;
const wait = (ms, signal) =>
  new Promise((done, fail) => {
    const t = setTimeout(done, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      fail(signal.reason || new DOMException('Stopped', 'AbortError'));
    });
  });
const b64 = (s) =>
  typeof btoa === 'function'
    ? btoa(unescape(encodeURIComponent(s)))
    : Buffer.from(s, 'utf8').toString('base64');

/** Uploads `size` bytes, read a piece at a time by `read(offset, length)`
    (bytes: a Uint8Array, ArrayBuffer or Blob), to `path` in `bucket` at
    Storage's address `storageUrl` (…/storage/v1), as `headers()` says who
    sends it (authorization and apikey, asked again for every piece, so a
    session that renews itself carries on). `type`: the file's MIME type.
    `onProgress(sent, size)` hears each piece land; `signal` stops it.
    `resume`: an upload's address from before (`onStart` hears it), to go
    on from where Storage got to. Resolves to { path }; throws with a
    `status` when Storage refuses it. `fetch` stands in for the global one. */
export async function uploadResumable({
  storageUrl,
  bucket,
  path,
  size,
  type,
  read,
  headers,
  onProgress,
  onStart,
  signal,
  resume,
  fetch: get = globalThis.fetch,
}) {
  const base = String(storageUrl).replace(/\/$/, '');
  const tus = async (extra = {}) => ({
    'Tus-Resumable': '1.0.0',
    ...(await headers()),
    ...extra,
  });
  const refused = async (res, what) => {
    let message = '';
    try {
      const body = await res.json();
      message = body?.message || body?.error || '';
    } catch {
      /* no body */
    }
    return Object.assign(
      new Error(message || `Storage refused the ${what} (${res.status}).`),
      { status: res.status },
    );
  };
  // Where the upload is kept: made once (or the one from before).
  let at = resume || null;
  if (!at) {
    const meta = [
      ['bucketName', bucket],
      ['objectName', path],
      ['contentType', type || 'application/octet-stream'],
      ['cacheControl', '3600'],
    ]
      .map(([k, v]) => `${k} ${b64(v)}`)
      .join(',');
    const res = await get(`${base}/upload/resumable`, {
      method: 'POST',
      headers: await tus({
        'Upload-Length': String(size),
        'Upload-Metadata': meta,
        'x-upsert': 'false',
      }),
      signal,
    });
    if (res.status !== 201) throw await refused(res, 'upload');
    const loc = res.headers.get('location');
    if (!loc) throw new Error('Storage didn’t say where the upload goes.');
    at = new URL(loc, base + '/').href;
    onStart?.(at);
  }
  // How far Storage has it (after a dropped piece, or resuming).
  const offsetNow = async () => {
    const res = await get(at, { method: 'HEAD', headers: await tus(), signal });
    if (!res.ok) throw await refused(res, 'upload');
    return Number(res.headers.get('upload-offset')) || 0;
  };
  let sent = resume ? await offsetNow() : 0;
  onProgress?.(sent, size);
  let tries = 0;
  while (sent < size) {
    signal?.throwIfAborted?.();
    const length = Math.min(PIECE, size - sent);
    let res = null;
    try {
      const bytes = await read(sent, length);
      res = await get(at, {
        method: 'PATCH',
        headers: await tus({
          'Upload-Offset': String(sent),
          'Content-Type': 'application/offset+octet-stream',
        }),
        body: bytes,
        signal,
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      res = null;
    }
    if (res && (res.status === 204 || res.status === 200)) {
      sent = Number(res.headers.get('upload-offset')) || sent + length;
      tries = 0;
      onProgress?.(sent, size);
      continue;
    }
    // A refusal that won't change by trying again (too large, not allowed,
    // gone) ends it; anything else is tried again from where Storage has it.
    if (res && [400, 401, 403, 404, 410, 413].includes(res.status))
      throw await refused(res, 'upload');
    if (++tries > TRIES)
      throw res
        ? await refused(res, 'upload')
        : new Error(
            'The upload kept dropping. Check your connection and try again.',
          );
    await wait(Math.min(15000, 500 * 2 ** tries), signal);
    try {
      sent = await offsetNow();
    } catch (e) {
      if (e.status && [403, 404, 410].includes(e.status)) throw e;
    }
  }
  return { path };
}

/** uploadResumable for a Blob or File `file`, read from it piece by piece. */
export const blobReader = (file) => async (offset, length) =>
  new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
