/* Files read as text (a page, site data, a design system), by asset,
   fetched once per session. */

// The most a file is read as text: a page's file is a few MB at most, and the
// browser's own limit for a text is far past this. A link that names a video by
// mistake stops at its first answer instead of filling the page's memory
// (linkMatch.js).
export const TEXT_MOST = 64 * 1024 * 1024;
// Types no page, data or design system is sent as.
const NOT_TEXT =
  /^(video|audio|font)\/|^image\/(?!svg)|^application\/(octet-stream|zip|pdf)/i;

/** The text at `url`, read only while it can be a file of text: a length
    over `max`, a type no text has, or more than `max` read stops it
    (rejecting, as a failed read does). */
export async function readText(
  url,
  { max = TEXT_MOST, fetch: get = fetch } = {},
) {
  const r = await get(url);
  if (!r.ok) throw new Error('page');
  const stop = () => {
    r.body?.cancel?.().catch?.(() => {});
    throw new Error('page');
  };
  const length = Number(r.headers?.get?.('content-length'));
  if (length > max || NOT_TEXT.test(r.headers?.get?.('content-type') || ''))
    stop();
  const reader = r.body?.getReader?.();
  if (!reader) {
    const text = await r.text();
    if (text.length > max) throw new Error('page');
    return text;
  }
  const decoder = new TextDecoder();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.byteLength;
    if (got > max) {
      reader.cancel().catch(() => {});
      throw new Error('page');
    }
    parts.push(decoder.decode(value, { stream: true }));
  }
  parts.push(decoder.decode());
  return parts.join('');
}

const pages = new Map();
/** The text of `asset` ({ id, url }), read once. */
export function pageText(asset) {
  // No link yet: nothing to read (and nothing kept for it).
  if (!asset?.url) return Promise.reject(new Error('page'));
  if (!pages.has(asset.id))
    pages.set(
      asset.id,
      readText(asset.url).catch((e) => {
        pages.delete(asset.id);
        throw e;
      }),
    );
  return pages.get(asset.id);
}
const kept = new Map();
/** Keeps `text` as the text of file `id`: a version just saved from the
    studio reads at once, without fetching what was just sent. */
export function keepText(id, text) {
  pages.set(id, Promise.resolve(text));
  kept.set(id, text);
}
/** The text kept for file `id` (keepText), there and then, or undefined:
    for a view's first frame, before a read could finish. */
export function keptText(id) {
  return kept.get(id);
}
