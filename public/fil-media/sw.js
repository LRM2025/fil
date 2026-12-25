/* Fil's media worker: the video editor's files played while they download
   (src/backend/video/mediaStream.js). It looks after /fil-media/ only, so
   nothing else of Fil goes through it: the editor's <video>s are made in
   a hidden frame there (frame.html) and play /fil-media/v/<asset id>,
   which this answers, a range at a time, from what's on the disk: the
   whole file once it's there, else its parts as they come
   (src/backend/video/fileParts.js, whose names these are). A part still
   to come is waited for and asked for, so the tab downloading the file
   fetches it next. It never fetches a file itself.

   Only a player's: these are other people's files on Fil's own address, so
   one opened as a page (an SVG or HTML kept here, its address in a link)
   would run its scripts as Fil. An address opened in a tab or a frame is
   refused, and every answer says it's a video or a sound, or nothing. */

const CHUNK = 2 * 1024 * 1024;
const WHOLE = 'fil-media-v1';
const PARTS = 'fil-part-v1 ';
const CHANNEL = 'fil-media';
const STREAM = '/fil-media/v/';
// An answer from the parts holds this much at most, read as bytes (a Blob
// of a part would keep its place on the disk until it's collected, long
// after the parts are let go): the player asks on for the rest.
const MOST = 8 * 1024 * 1024;
// Asked again this often while waiting, for ASK_FOR_MS at most (a player
// that gave up on its request, after a seek, never says so here: it would
// steer the download for nothing), looked at again this often, and given
// up on after this long (the player asks again).
const ASK_MS = 1000;
const ASK_FOR_MS = 4000;
const LOOK_MS = 500;
const WAIT_MS = 4 * 60 * 1000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return;
  if (url.pathname === '/fil-media/ping') return e.respondWith(new Response('fil-media', { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } }));
  if (!url.pathname.startsWith(STREAM)) return;
  if (isPage(e.request)) return e.respondWith(new Response('This is a file for Fil’s video editor.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...SAFE } }));
  e.respondWith(answer(e.request, decodeURIComponent(url.pathname.slice(STREAM.length))));
});

/** Whether request `r` would open what it answers as a page: in a tab, a
    frame, an <object> or an <embed>. */
const isPage = (r) => r.mode === 'navigate' || ['document', 'iframe', 'frame', 'object', 'embed'].includes(r.destination);
// Were it opened as one all the same: no scripts.
const SAFE = { 'Content-Security-Policy': "default-src 'none'; sandbox" };
// Its type, a video's or a sound's; anything else is bytes alone.
const typed = (type) =>
  /^(video|audio)\/[\w.+-]+(;|$)/i.test(type || '') ? { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', ...SAFE } : { 'Content-Type': 'application/octet-stream', ...SAFE };

const enc = encodeURIComponent;
const wholeKey = (id) => `${location.origin}/fil-media/${enc(id)}`;
const partKey = (id, k) => `${location.origin}/fil-media/${enc(id)}/${k}`;
const infoKey = (id) => `${location.origin}/fil-media/${enc(id)}/info`;
const open = async (name) => ((await caches.has(name)) ? caches.open(name) : null);

// What's said of each file, for what waits on it.
let hear = null;
let say = null;
const waits = new Map(); // file id → Set of what waits
function listen() {
  if (hear) return;
  hear = new BroadcastChannel(CHANNEL);
  hear.onmessage = ({ data: m }) => {
    const id = m?.got ?? m?.done ?? m?.info;
    for (const fn of (id != null && waits.get(id)) || []) fn();
  };
}
// Until something's said of file `id`, or LOOK_MS.
function news(id) {
  listen();
  return new Promise((done) => {
    let set = waits.get(id);
    if (!set) waits.set(id, (set = new Set()));
    const end = () => {
      clearTimeout(t);
      set.delete(end);
      if (!set.size && waits.get(id) === set) waits.delete(id);
      done();
    };
    const t = setTimeout(end, LOOK_MS);
    set.add(end);
  });
}

// Bytes `a` to `b` of `size` (`b` null: to the end), as the request's
// Range header asks; null when it asks for none.
function rangeOf(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((h || '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) return { a: Math.max(0, size - Number(m[2])), b: size - 1 };
  return { a: Number(m[1]), b: m[2] ? Math.min(size - 1, Number(m[2])) : size - 1 };
}
const partial = (body, a, b, size, type) =>
  new Response(body, {
    status: 206,
    headers: { ...typed(type), 'Content-Length': String(b - a + 1), 'Content-Range': `bytes ${a}-${b}/${size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' },
  });
const refused = (size) => new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });

async function answer(req, id) {
  const since = Date.now();
  let asked = 0;
  for (;;) {
    // The whole file, once it's on the disk.
    const whole = await (await open(WHOLE))?.match(wholeKey(id));
    if (whole) {
      const blob = await whole.blob();
      const r = rangeOf(req.headers.get('range'), blob.size);
      if (!r) return new Response(blob, { headers: { ...typed(blob.type || whole.headers.get('content-type')), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' } });
      return r.a > r.b ? refused(blob.size) : partial(blob.slice(r.a, r.b + 1), r.a, r.b, blob.size, blob.type);
    }
    // Else its parts: from the first asked for, as many as are here in a row.
    const c = await open(PARTS + id);
    const info = await c?.match(infoKey(id));
    if (info) {
      const { size, type } = await info.json();
      const r = rangeOf(req.headers.get('range'), size) || { a: 0, b: size - 1 };
      if (r.a > r.b) return refused(size);
      const k0 = Math.floor(r.a / CHUNK);
      const got = [];
      let n = 0;
      for (let k = k0; k * CHUNK <= r.b && n < MOST; k++) {
        const res = await c.match(partKey(id, k));
        if (!res) break;
        const bytes = new Uint8Array(await res.arrayBuffer());
        const lo = k === k0 ? r.a - k * CHUNK : 0,
          hi = Math.min(bytes.length, r.b + 1 - k * CHUNK);
        got.push(bytes.subarray(lo, hi));
        n += hi - lo;
      }
      if (n) return partial(new Blob(got), r.a, r.a + n - 1, size, type);
      if (Date.now() - since < ASK_FOR_MS && Date.now() - asked >= ASK_MS) {
        asked = Date.now();
        (say ||= new BroadcastChannel(CHANNEL)).postMessage({ need: id, k: k0 });
      }
    }
    if (Date.now() - since > WAIT_MS) return new Response('This file hasn’t come yet.', { status: 504, headers: { 'Cache-Control': 'no-store' } });
    await news(id);
  }
}
