/* A video edit's file downloaded in parts, so it plays while the rest comes
   (fileCache.js, mediaStream.js): CHUNK bytes at a time, each kept on the
   disk (the browser's Cache Storage, a cache of its own for each file) as
   it arrives, so a reload, a link that ran out or another tab carries on
   from what's here and no byte is fetched twice. Once every part is here
   they're joined into the one file the disk keeps by asset id, as a file
   downloaded whole is, and the parts let go.

   What reads the file before then (a <video>, through the media worker,
   /fil-media/sw.js; its sound, read in its worker, sound.js) reads the parts
   here, waits for those still to come and asks for them (a `need` on CHANNEL).
   One tab downloads a file at a time (a lock all tabs share, fileCache.js), and
   fetches what's asked for first: the file's index, where a player is, then on
   from there, then the rest in order. The media worker keeps its own copy of
   these names. */

/** A part of a file, in bytes (its last is shorter). */
export const CHUNK = 2 * 1024 * 1024;
/** The cache whole files are kept in (fileCache.js). */
export const WHOLE = 'fil-media-v1';
/** A file's parts are kept in a cache of their own: this, and its id. */
export const PARTS = 'fil-part-v1 ';
/** What the tabs, the media worker and the sound worker say to each other:
    { need: id, k } (a reader waits for part k), { info: id, size, type }
    (a download began), { got: id, k, n } (part k is here, n in all),
    { done: id } (it's whole). */
export const CHANNEL = 'fil-media';
/** Where the media frame's <video>s play a file from (mediaStream.js). */
export const STREAM = '/fil-media/v/';

// Two downloads of a file at once at most: one where a player is, one for
// whatever else is asked (a clip readied ahead, the index at the file's end).
const STREAMS = 2;
// An ask stands this long (readers ask again each second while they wait).
const ASKED_MS = 2500;
// A download nothing has asked of for this long gives way to a newer ask
// (a reader waiting on it asks each ASK_MS).
const IDLE_MS = 1500;
// A download covers what's asked this many parts ahead of it.
// (Two: further, on a slow connection, it could be seconds away.)
const AHEAD = 2;
// Readers ask again this often while they wait, for ASK_FOR_MS at most (one
// a player gave up on, after a seek, would steer the download for nothing),
// and look again this often in case a word went astray; and stop waiting
// once nothing of the file has come for STALL_MS (its download failed: it's
// tried again, media.js).
const ASK_MS = 1000;
const ASK_FOR_MS = 4000;
const LOOK_MS = 500;
const STALL_MS = 120000;
// Players are told what was read this often (bytes), when a request ends,
// and as the page goes away.
const TELL_EVERY = 8 * 1024 * 1024;
// A request that drops, or whose answer can't be used, is tried again from
// where it got to after a pause that doubles each time, DROPS times running.
const DROPS = 3;
const PAUSE_MS = 1000;
// A reader keeps this many parts' bytes it read last.
const KEPT = 6;

const origin = () => globalThis.location?.origin || '';
const enc = encodeURIComponent;
/** The cache file `id`'s parts are kept in. */
export const partsName = (id) => PARTS + id;
/** Where the disk keeps whole file `id` (fileCache.js). */
export const wholeKey = (id) => `${origin()}/fil-media/${enc(id)}`;
const partKey = (id, k) => `${origin()}/fil-media/${enc(id)}/${k}`;
const infoKey = (id) => `${origin()}/fil-media/${enc(id)}/info`;
/** The link the media frame's <video>s play file `id` from. */
export const streamUrl = (id) => `${origin()}${STREAM}${enc(id)}`;
/** Whether `url` is one of those. */
export const isStream = (url) =>
  typeof url === 'string' && !!origin() && url.startsWith(origin() + STREAM);
/** How many parts a file of `size` bytes is in. */
export const partsIn = (size) => Math.ceil(size / CHUNK);
const lengthOf = (k, size) => Math.min(CHUNK, size - k * CHUNK);
// Part k, from the address it's kept at (null for its info).
const partOf = (url) => {
  const m = /\/(\d+)$/.exec(url);
  return m ? Number(m[1]) : null;
};
/** How long the file is that answer `res` (a 206) to bytes=`from`- is
    from, or 0 when it can't be told. Storage on another origin may not let
    the page read Content-Range, so the answer is taken to start where it
    was asked to, and to run to the file's end: Content-Length (any origin
    lets it be read) says where that is; `hint` (the file's size as its row
    has it) is the last resort. */
export function sizeOf(res, from, hint = 0) {
  const range = res.headers.get('content-range');
  if (range) {
    const m = /^bytes (\d+)-\d+\/(\d+)$/.exec(range.trim());
    return m && Number(m[1]) === from ? Number(m[2]) : 0;
  }
  const length = Number(res.headers.get('content-length'));
  if (length > 0) return from + length;
  return hint > from ? hint : 0;
}
// An answer that can't be used: tried again a few times, as a dropped
// connection is.
class Unusable extends Error {}

/** Whether answer `res` is a picture sent in a file's place, not the file:
    refused, as a 429 is. Kept as a video, it was read as one ("Input has an
    unsupported or unrecognizable format"); in parts, its 725 bytes said the
    file had another size. */
export const overBandwidth = (res) =>
  /\/bandwidth-limit\.svg$/.test(res?.url || '');
/** Whether `blob`, kept as a file, is that picture (kept before it was
    told apart). */
export async function isLimitPicture(blob) {
  if (blob?.type !== 'image/svg+xml' || blob.size > 4096) return false;
  return (await blob.text().catch(() => '')).includes(
    'Bandwidth limit reached',
  );
}
/** Whether `blob`, kept as a file, is Fil's own app page (index.html),
    which the site answers any unknown address with: a file fetched before
    it had a link was kept as that. */
export async function isAppPage(blob) {
  if (!/^text\/html/.test(blob?.type || '') || blob.size > 200000) return false;
  return (await blob.text().catch(() => '')).includes('<title>Fil AI · ');
}

/** What the disk has of file `id` in parts: { size, type, have (a Set of
    part numbers) }, or null. */
export async function partsHere(id) {
  try {
    if (!globalThis.caches || !(await caches.has(partsName(id)))) return null;
    const c = await caches.open(partsName(id));
    const res = await c.match(infoKey(id));
    if (!res) return null;
    const { size, type } = await res.json();
    if (!(size > 0)) return null;
    const have = new Set();
    for (const r of await c.keys()) {
      const k = partOf(r.url);
      if (k != null && k < partsIn(size)) have.add(k);
    }
    return { size, type: type || '', have };
  } catch {
    return null;
  }
}

/** Lets go of file `id`'s parts: each one, then their cache (a deleted
    cache's bytes stay on the disk while anything still holds it, a reader
    in a worker that hasn't been collected). */
export async function dropParts(id) {
  try {
    if (!(await caches.has(partsName(id)))) return false;
    const c = await caches.open(partsName(id));
    for (const r of await c.keys()) await c.delete(r);
    return await caches.delete(partsName(id));
  } catch {
    return false;
  }
}

/* Saying and hearing. A channel doesn't hear what it says itself, so each
   side has its own. */
let hear = null;
let say = null;
const heard = new Map(); // file id → Set of what wants to hear of it
const news = new Map(); // file id → when anything last came of it
function listen() {
  if (hear || typeof BroadcastChannel === 'undefined') return;
  hear = new BroadcastChannel(CHANNEL);
  hear.onmessage = ({ data: m }) => {
    const id = m?.got ?? m?.done ?? m?.info ?? m?.need;
    if (id == null) return;
    if (m.need == null) news.set(id, Date.now());
    for (const fn of heard.get(id) || []) fn(m);
  };
}
/** Says `m` (one of CHANNEL's) to every tab and worker. */
export function tell(m) {
  if (typeof BroadcastChannel === 'undefined') return;
  (say ||= new BroadcastChannel(CHANNEL)).postMessage(m);
}
/** Calls `fn(m)` with what's said of file `id`; the function it returns
    stops it. */
export function hearOf(id, fn) {
  listen();
  let set = heard.get(id);
  if (!set) heard.set(id, (set = new Set()));
  set.add(fn);
  return () => {
    set.delete(fn);
    if (!set.size && heard.get(id) === set) heard.delete(id);
  };
}

/** What reads file `id` (`size` bytes) as it downloads: `read(from, to)`
    gives those bytes (not `to`), from the whole file once it's on the disk,
    else from its parts, waiting for those still to come and asking for
    them first; `close()` stops what's waiting. What it throws when the
    parts stop coming (or it's closed) says `parts`, and so does `failed`
    after: the file isn't unreadable, it's still on its way. */
export function partReader(id, size) {
  let whole = null;
  let closed = false;
  const blobs = new Map(); // part → its bytes, the newest last (KEPT at most)
  const stops = new Set();
  const asked = new Map(); // part → when it was last asked for
  const box = { parts: null, whole: null, joined: false };
  const me = { failed: false };
  const fail = (why) => {
    me.failed = true;
    return Object.assign(new Error(why), { parts: true });
  };
  const open = async (name) => {
    if (!(await caches.has(name))) return null;
    return caches.open(name);
  };
  // Joined into the whole file: read from that, and the parts let go of
  // here (the browser keeps a deleted cache's bytes while it's held).
  const offDone = hearOf(id, (m) => {
    if (m.done !== id) return;
    box.joined = true;
    box.parts = null;
    blobs.clear();
  });
  // The whole file, if it's on the disk now.
  const wholeNow = async () => {
    box.whole ||= await open(WHOLE);
    const res = await box.whole?.match(wholeKey(id));
    if (!res) return null;
    whole = await res.blob();
    box.parts = null;
    blobs.clear();
    return whole;
  };
  // Part k's bytes, waited for. (Read as bytes, not kept as a Blob: one
  // keeps its part's place on the disk until it's collected, long after
  // the parts are let go.)
  const part = async (k) => {
    const had = blobs.get(k);
    if (had) {
      blobs.delete(k);
      blobs.set(k, had);
      return had;
    }
    const since = Date.now();
    for (;;) {
      if (closed) throw fail('No longer read.');
      if (box.joined && (await wholeNow())) return null;
      box.parts ||= await open(partsName(id));
      const res = await box.parts?.match(partKey(id, k));
      if (res) {
        const b = new Uint8Array(await res.arrayBuffer());
        if (box.joined) return b;
        blobs.set(k, b);
        for (const old of blobs.keys()) {
          if (blobs.size <= KEPT) break;
          blobs.delete(old);
        }
        return b;
      }
      // Joined into the whole file meanwhile.
      if (await wholeNow()) return null;
      if (Date.now() - Math.max(since, news.get(id) || 0) > STALL_MS)
        throw fail('This file stopped coming: Try again.');
      if (
        Date.now() - since < ASK_FOR_MS &&
        Date.now() - (asked.get(k) || 0) >= ASK_MS
      ) {
        asked.set(k, Date.now());
        tell({ need: id, k });
      }
      await new Promise((done) => {
        const end = () => {
          clearTimeout(t);
          off();
          stops.delete(end);
          done();
        };
        const off = hearOf(id, (m) => m.need == null && end());
        const t = setTimeout(end, LOOK_MS);
        stops.add(end);
      });
    }
  };
  const read = async (from, to) => {
    to = Math.min(to, size);
    if (whole) return new Uint8Array(await whole.slice(from, to).arrayBuffer());
    const out = new Uint8Array(Math.max(0, to - from));
    let at = from;
    while (at < to) {
      const k = Math.floor(at / CHUNK);
      const b = await part(k);
      if (!b) {
        out.set(
          new Uint8Array(await whole.slice(at, to).arrayBuffer()),
          at - from,
        );
        break;
      }
      const lo = at - k * CHUNK,
        hi = Math.min(b.length, to - k * CHUNK);
      if (hi <= lo) throw new Error('A part of this file is short.');
      out.set(b.subarray(lo, hi), at - from);
      at = k * CHUNK + hi;
    }
    return out;
  };
  return Object.assign(me, {
    read,
    close() {
      closed = true;
      offDone();
      for (const end of [...stops]) end();
      box.parts = null;
      blobs.clear();
    },
  });
}

/** File `id` downloaded in parts from `href()` (asked for when a request
    needs it, since links expire) onto the disk, what's asked for first: {
    blob } once every part is here, joined (a Blob, not yet kept whole), or
    { fallback: { res, size } } (a Response with the whole file from its
    start, and its size where it's said) when it can't be: Storage sent the
    whole file rather than a part, or `room(size)` says the disk hasn't room
    for it. `size` is the file's size as its row has it (for an
    answer that doesn't say), `onInfo({ size, type })` once its size is
    known, `progress(have, size)` as parts come, `told(bytes, first, link)`
    what each request read (`first`: its first telling), `stopped()` whether to
    stop. A request the server refuses throws with its `status`; one that keeps
    dropping, or whose answers can't be used, throws after DROPS tries. */
export async function fetchParts(
  id,
  href,
  { size: hint = 0, onInfo, progress, room, told, stopped = () => false } = {},
) {
  let here = await partsHere(id);
  // Parts kept for less than its row says: cut short (see beginAgain), so
  // begun again, past the browser's copy.
  const short = !!here && hint > here.size;
  if (short) {
    await dropParts(id);
    here = null;
  }
  // (Made once there's room for the file: a tidy in another tab lets go of
  // parts kept for no file it knows.)
  let c = here && (await caches.open(partsName(id)));
  let info = here && { size: here.size, type: here.type };
  const have = here?.have || new Set();
  // Carried on from what's here, room made for the rest where it can be:
  // what's here plays meanwhile, and stays, whatever room there is.
  if (info && room) await room(info.size);
  const asked = new Map();
  const runs = new Set();
  let link = null;
  let cursor = 0;
  let failure = null;
  let drops = 0;
  // No request starts before this (after one dropped).
  let pause = 0;
  // { res, size }: the whole file from its start, taken as it comes.
  let fallback = null;
  // Storage says the file is another size than its parts were kept for
  // (it was replaced, or a size its row gave was wrong): they're let go and
  // it's begun again, once.
  let stale = false;
  let begunAgain = false;
  // Once sizes have disagreed, every request skips the browser's own copy:
  // holding a file whole and compressed (a page Storage sent with br),
  // Chrome answers a range of it with a 206 that says the compressed length,
  // so a page came cut short or "another size" every time.
  let pastCache = short;
  let wake = null;
  const poke = () => {
    const w = wake;
    wake = null;
    w?.();
  };
  const off = hearOf(id, (m) => {
    if (m.need != null && Number.isInteger(m.k) && m.k >= 0) {
      asked.set(m.k, Date.now());
      poke();
    }
  });
  if (info) onInfo?.(info);
  const total = () => (info ? partsIn(info.size) : Infinity);
  const haveBytes = () =>
    [...have].reduce((n, k) => n + lengthOf(k, info.size), 0);
  // The first part not here at or after `k`, round to the start; or null.
  const missing = (k) => {
    const n = total();
    for (let i = 0; i < n; i++) {
      const j = (k + i) % n;
      if (!have.has(j)) return j;
    }
    return null;
  };
  // A link to fetch from: the one had, or (`fresh`) a new one. None yet
  // (its row or link still on its way) is tried again shortly, as a dropped
  // connection is: a fetch of "undefined" was answered by the site's own
  // page, a 200, and kept as the file.
  const linkNow = async (fresh) => {
    if (!link || fresh) link = await href();
    if (!link) throw new Error('This file isn’t available.');
    return link;
  };

  // What runs next: each part asked for that no download is about to
  // reach gets one, the newest asks first, the download asked of longest
  // ago giving way to a newer ask once nothing's asked of it for a moment;
  // with nothing asked, one goes on from where the last left off. Until its
  // size is known, only one from the start (it may be the whole file, taken
  // as it is).
  const plan = () => {
    const now = Date.now();
    if (now < pause) return;
    for (const [k, t] of asked)
      if (now - t > ASKED_MS || have.has(k) || k >= total()) asked.delete(k);
    const going = () => [...runs].filter((r) => !r.stop);
    for (const k of info
      ? [...asked.keys()].sort((a, b) => asked.get(b) - asked.get(a))
      : []) {
      const near = going().find((r) => k >= r.next && k < r.next + AHEAD);
      if (near) {
        near.asked = Math.max(near.asked, asked.get(k));
        continue;
      }
      if (going().length >= STREAMS) {
        const old = going().reduce((a, b) => (b.asked < a.asked ? b : a));
        if (now - old.asked <= IDLE_MS || old.asked >= asked.get(k)) break;
        old.stop = true;
        continue;
      }
      start(k, asked.get(k));
    }
    if (!runs.size) {
      const k = info ? missing(cursor) : 0;
      if (k != null) start(k, 0);
    }
  };
  const start = (k, asked) => {
    const r = {
      from: k,
      next: k,
      asked,
      stop: false,
      ended: false,
      ctl: new AbortController(),
    };
    runs.add(r);
    run(r)
      .catch((e) => {
        // (Stopped here, the download over.)
        if (r.ended) return;
        // A dropped connection, or an answer that can't be used, is tried
        // again from where it got to after a pause, a few times running; a
        // refusal is the file's end.
        if (e?.status || e?.message === 'Signed out.' || ++drops > DROPS)
          failure ||= e;
        else pause = Date.now() + PAUSE_MS * 2 ** (drops - 1);
      })
      .finally(() => {
        runs.delete(r);
        cursor = r.next;
        poke();
      });
  };

  // One request, from part `r.next` on, each part kept as it completes,
  // until it reaches a part that's here (or that another is fetching), the
  // end, or it's told to stop.
  const run = async (r) => {
    let res = null;
    const from = r.next * CHUNK;
    for (let tries = 0; ; tries++) {
      // (Again past the browser's kept redirect, which can lead to a Storage
      // link that has expired.)
      res = await fetch(await linkNow(tries > 0), {
        headers: { Range: `bytes=${from}-` },
        signal: r.ctl.signal,
        ...(tries || pastCache ? { cache: 'reload' } : {}),
      });
      if (overBandwidth(res)) {
        r.ctl.abort();
        throw Object.assign(new Error('Storage answered 429.'), {
          status: 429,
        });
      }
      if (res.ok) break;
      // A link that ran out: once more with a new one.
      if (tries === 0 && [400, 401, 403].includes(res.status)) continue;
      throw Object.assign(new Error(`Storage answered ${res.status}.`), {
        status: res.status,
      });
    }
    // The whole file rather than a part (Storage didn't read the range):
    // taken as it is, once, the download over.
    if (res.status === 200)
      return void (fallback = {
        res,
        size: Number(res.headers.get('content-length')) || 0,
      });
    // What it holds: from `from` to the file's end.
    const size = res.status === 206 ? sizeOf(res, from, info?.size || hint) : 0;
    if (!size) {
      r.ctl.abort();
      throw new Unusable(
        `Storage answered ${res.status} with what wasn’t asked for.`,
      );
    }
    if (info && size !== info.size) {
      r.ctl.abort();
      stale = true;
      return;
    }
    if (!info) {
      // (Never one from past the start: what it holds isn't the file.)
      if (from) return void r.ctl.abort();
      const got = { size, type: res.headers.get('content-type') || '' };
      if (room && !(await room(size))) return void (fallback = { res, size });
      c = await caches.open(partsName(id));
      await c.put(
        infoKey(id),
        new Response(JSON.stringify(got), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      info = got;
      onInfo?.(info);
      tell({ info: id, ...info });
    }
    const n = total();
    // (Fetched meanwhile by another: not again.)
    if (have.has(r.next)) return void r.ctl.abort();
    const reader = res.body.getReader();
    let buf = new Uint8Array(lengthOf(r.next, info.size)),
      fill = 0,
      read = 0,
      unsaid = 0,
      first = true;
    const report = () => {
      if (!unsaid) return;
      told?.(unsaid, first, link);
      first = false;
      unsaid = 0;
    };
    tellings.add(report);
    leaving();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done)
          throw new Error(
            'The connection dropped as it downloaded: Try again.',
          );
        let v = value;
        read += v.length;
        unsaid += v.length;
        if (unsaid >= TELL_EVERY) report();
        while (v.length) {
          const m = Math.min(v.length, buf.length - fill);
          buf.set(v.subarray(0, m), fill);
          fill += m;
          v = v.subarray(m);
          if (fill < buf.length) continue;
          // At the end, the answer is too, before its last part is kept:
          // more is the file another size (a size its row gave that was
          // wrong, a compressed length), never joined short.
          if (r.next === n - 1 && (v.length || !(await reader.read()).done)) {
            stale = true;
            reader.cancel().catch(() => {});
            return;
          }
          await c.put(
            partKey(id, r.next),
            new Response(buf, {
              headers: { 'Content-Type': 'application/octet-stream' },
            }),
          );
          // (Begun again meanwhile: not this file's part.)
          if (r.ended) return;
          have.add(r.next);
          drops = 0;
          tell({ got: id, k: r.next, n: have.size });
          progress?.(haveBytes(), info.size);
          r.next++;
          if (stopped()) throw new Error('Signed out.');
          if (
            r.stop ||
            r.next >= n ||
            have.has(r.next) ||
            [...runs].some((o) => o !== r && o.next === r.next)
          ) {
            reader.cancel().catch(() => {});
            return;
          }
          buf = new Uint8Array(lengthOf(r.next, info.size));
          fill = 0;
          poke();
        }
      }
    } finally {
      tellings.delete(report);
      report();
      r.read = read;
    }
  };

  // The parts let go, and the file begun again from its start, its size
  // as storage says (not its row's). The second time it fails, its parts
  // let go still: measured by a size that wasn't the file's, a try later
  // joined them as it (a scene's page cut short, drawn as nothing and left
  // out of the export without a word).
  const beginAgain = async () => {
    for (const r of runs) {
      r.stop = r.ended = true;
      r.ctl.abort();
    }
    await dropParts(id);
    if (begunAgain)
      throw new Error(
        'Storage keeps giving this file another size: Try again.',
      );
    begunAgain = pastCache = true;
    stale = false;
    c = info = null;
    have.clear();
    asked.clear();
    cursor = drops = pause = hint = 0;
  };

  try {
    for (let joins = 0; ; joins++) {
      for (;;) {
        if (stale) await beginAgain();
        if (info && have.size >= total()) break;
        if (fallback) return { fallback };
        if (failure) throw failure;
        plan();
        await new Promise((done) => {
          wake = done;
          setTimeout(done, LOOK_MS);
        });
      }
      // Every part here: joined, in order. One gone meanwhile (another tab
      // made room) is fetched again, once.
      const blobs = [];
      for (let k = 0; k < total(); k++) {
        const res = await c.match(partKey(id, k));
        if (res) blobs.push(await res.blob());
        else have.delete(k);
      }
      if (blobs.length === total())
        return { blob: new Blob(blobs, { type: info.type }), size: info.size };
      if (joins) throw new Error('This file couldn’t be kept.');
    }
  } finally {
    off();
    for (const r of runs) {
      r.stop = r.ended = true;
      r.ctl.abort();
    }
  }
}

// What each request has read and not yet told, told as the page goes away
// (a reload part way through), so what was sent is counted.
const tellings = new Set();
let saidBye = false;
function leaving() {
  if (saidBye || typeof addEventListener !== 'function') return;
  saidBye = true;
  addEventListener('pagehide', () => tellings.forEach((report) => report()));
}
