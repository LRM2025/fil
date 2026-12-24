import { createClient } from '@supabase/supabase-js';
import { uploadWith } from './uploadProgress.js';
import { uploadResumable } from './resumableUpload.js';
import { matchLinks } from './linkMatch.js';
// Fil's own server answers for its database, files and live updates, at this
// page's address (server/local/app.js).
const url = globalThis.location?.origin;
const key = 'local';
export const supabase = url
  ? createClient(url, key, {
      auth: { storageKey: 'fil.session', detectSessionInUrl: false },
    })
  : null;
export function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}
// Storage signs at most 1000 paths a request.
const SIGN_BATCH = 1000;
/** Links to `paths` in the library, in order, however many there are:
    [{ path, signedUrl, error }]. They're Fil's own addresses
    (server/files.js). `transform` ({ width, height, resize, quality }) makes
    them thumbnails. */
export async function signPaths(paths, expiresIn, { transform } = {}) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const parts = [];
  for (let i = 0; i < paths.length; i += SIGN_BATCH)
    parts.push(paths.slice(i, i + SIGN_BATCH));
  const signed = await Promise.all(
    parts.map(async (part) => {
      const response = await fetch('/f/sign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({ paths: part, expiresIn, transform }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.links))
        throw new Error(
          data?.error || 'Files couldn’t be shown. Try again shortly.',
        );
      // Each answer at its own path's place, never a neighbour's
      // (linkMatch.js).
      return matchLinks(part, data.links);
    }),
  );
  return signed.flat();
}
/** `body` uploaded to `path` in storage bucket `bucket`, telling
    `onProgress(sent, total)` as its bytes go (uploadProgress.js). */
export const uploadWithProgress = (bucket, path, body, options, onProgress) =>
  uploadWith(supabase, key, bucket, path, body, options, onProgress);
/** A large file (an imported video: `size` bytes of MIME `type`, read a
    piece at a time by `read(offset, length)`) uploaded to `path` in
    `bucket` a part at a time (resumableUpload.js); `onProgress(sent,
    total)`, `signal`. A stand-in
    client without Storage's address (a mock) takes it in one upload. */
export async function uploadLarge(
  bucket,
  path,
  { size, type, read },
  { onProgress, signal } = {},
) {
  const files = supabase.storage.from(bucket);
  if (!files.url) {
    const blob = new Blob([await read(0, size)], { type });
    onProgress?.(0, size);
    unwrap(await files.upload(path, blob, { contentType: type }));
    onProgress?.(size, size);
    return { path };
  }
  return uploadResumable({
    storageUrl: files.url,
    bucket,
    path,
    size,
    type,
    read,
    headers: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      return {
        authorization: `Bearer ${session?.access_token || key}`,
        apikey: key,
      };
    },
    onProgress,
    signal,
  });
}
/** One file's link (signPaths), or null. */
export async function signLink(path, expiresIn, options) {
  const [r] = await signPaths([path], expiresIn, options).catch(() => []);
  return r?.signedUrl || null;
}
export { allRows } from './allRows.js';
/** The studio's server action `action` with `payload`; `keepalive`: sent
    as the page goes away too. */
export async function api(action, payload = {}, { keepalive = false } = {}) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session)
    throw new Error('Fil isn’t ready yet. Reload the page and try again.');
  const response = await fetch('/api/studio', {
    method: 'POST',
    keepalive,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await response.json().catch(() => ({
    error: 'Fil’s server isn’t answering. Check that it’s still running.',
  }));
  if (!response.ok) {
    // (With the server's answer, for what else it says: a code.)
    throw Object.assign(new Error(data.error || 'Request failed.'), {
      status: response.status,
      body: data,
    });
  }
  return data;
}
