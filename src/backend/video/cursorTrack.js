/* A screen take's cursor: where the pointer was, what it looked like and where
   it clicked, recorded with the take (cursorRec.js) and kept inside its MP4, in
   a top-level `uuid` box at the end (players skip boxes they don't know), so it
   goes wherever the file goes: copies, downloads, other canvases. Read back
   once a tab from the file's bytes (media.js) and kept here by asset, for
   drawing (screenFx.js) on the stage and in the export alike.

   The data: { v: 1, w, h (the recorded area, CSS pixels), dpr, hidden
   (whether the page's own cursor was hidden, so it's drawn by Fil; else
   it's in the video), pts: [t, x, y, ...] (ms from the take's start, and
   the area's width and height in 1/10000ths), shapes: [[t, shape], ...],
   clicks: [[t, x, y, button], ...], ups: [t, ...] }. */

// The box's id: "fil cursor v1".
const UUID = new Uint8Array([
  0x66, 0x69, 0x6c, 0x2d, 0x63, 0x75, 0x72, 0x73, 0x6f, 0x72, 0x2d, 0x76, 0x31,
  0x00, 0x00, 0x01,
]);
const sameId = (a) => a.length === 16 && UUID.every((b, i) => a[i] === b);

async function gzip(text) {
  const s = new Blob([text])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function gunzip(bytes) {
  const s = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).text();
}

/** MP4 bytes `buf` (an ArrayBuffer or Uint8Array) with cursor `data` added
    at the end, as a Blob of `type`. */
export async function withCursor(buf, data, type = 'video/mp4') {
  const body = await gzip(JSON.stringify(data));
  const head = new Uint8Array(24);
  const v = new DataView(head.buffer);
  v.setUint32(0, 24 + body.length);
  head.set([0x75, 0x75, 0x69, 0x64], 4); // 'uuid'
  head.set(UUID, 8);
  return new Blob([buf, head, body], { type });
}

/** The cursor kept in MP4 `blob`, or null: its top-level boxes walked from
    the start (a few small reads, however big the file). */
export async function readCursor(blob) {
  let at = 0;
  const end = blob.size;
  for (let n = 0; n < 64 && at + 8 <= end; n++) {
    const h = new DataView(await blob.slice(at, at + 32).arrayBuffer());
    let size = h.getUint32(0);
    const type = String.fromCharCode(
      h.getUint8(4),
      h.getUint8(5),
      h.getUint8(6),
      h.getUint8(7),
    );
    let head = 8;
    if (size === 1) {
      size = Number(h.getBigUint64(8));
      head = 16;
    } else if (size === 0) size = end - at;
    if (size < head) return null;
    if (
      type === 'uuid' &&
      h.byteLength >= head + 16 &&
      sameId(new Uint8Array(h.buffer, head, 16))
    ) {
      try {
        return norm(
          JSON.parse(
            await gunzip(
              new Uint8Array(
                await blob.slice(at + head + 16, at + size).arrayBuffer(),
              ),
            ),
          ),
        );
      } catch {
        return null;
      }
    }
    at += size;
  }
  return null;
}

/** Cursor data as read, checked and filled in (or null). */
export function norm(d) {
  if (!d || typeof d !== 'object' || d.v !== 1 || !Array.isArray(d.pts))
    return null;
  const pts = d.pts.filter((n) => Number.isFinite(n));
  return {
    v: 1,
    w: d.w > 0 ? d.w : 1920,
    h: d.h > 0 ? d.h : 1080,
    dpr: d.dpr > 0 ? d.dpr : 1,
    hidden: !!d.hidden,
    pts: pts.slice(0, pts.length - (pts.length % 3)),
    shapes: Array.isArray(d.shapes)
      ? d.shapes.filter(
          (s) =>
            Array.isArray(s) &&
            Number.isFinite(s[0]) &&
            typeof s[1] === 'string',
        )
      : [],
    clicks: Array.isArray(d.clicks)
      ? d.clicks.filter(
          (c) => Array.isArray(c) && c.slice(0, 3).every(Number.isFinite),
        )
      : [],
    ups: Array.isArray(d.ups) ? d.ups.filter(Number.isFinite) : [],
  };
}

/* Read once a tab, by asset. */
const cursors = new Map(); // asset → { data, promise }
// How many cursors have been read here: what's made from them (click
// sounds, clickSounds.js) is made again when this changes.
let read = 0;
/** A number that changes whenever another take's cursor is read. */
export const cursorsRead = () => read;
/** Asset `id`'s cursor if it's been read (null: none, or not yet). */
export const cursorNow = (id) => cursors.get(id)?.data || null;
/** Asset `id`'s cursor, read from its bytes through media store `store`
    (once a tab): its data, or null for a take without one. */
export function loadCursor(store, id) {
  let r = cursors.get(id);
  if (r) return r.promise;
  r = { data: null, promise: null };
  r.promise = store
    .blob(id)
    .then(
      (blob) => (/webm/.test(blob.type) ? null : readCursor(blob)),
      // The file not had (a dropped connection, its editor closed while it
      // waited): read again next time, not none for the rest of the tab.
      () => {
        if (cursors.get(id) === r) cursors.delete(id);
        return null;
      },
    )
    .catch(() => null)
    .then((data) => {
      r.data = data;
      if (data) read++;
      return data;
    });
  cursors.set(id, r);
  return r.promise;
}
/** Cursor `data` for asset `id`, known already (a take just made). */
export function keepCursor(id, data) {
  cursors.set(id, { data, promise: Promise.resolve(data) });
  if (data) read++;
}
