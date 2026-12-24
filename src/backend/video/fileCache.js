/* The files video edits play (media.js), each downloaded once: kept for
   the tab while any editor wants them, and on disk (the browser's Cache
   Storage) between visits, so opening an editor again, reloading the page
   or a renewed link fetches nothing already here. A library file never
   changes, so it's kept by its asset id. The disk keeps up to LIMIT, the
   files used longest ago let go first, and can be cleared (dropMedia).

   Downloads take turns, PARALLEL at a time (one on screen counts), so the
   files ranked first (nearest the playhead) arrive first instead of all of
   them slowly together; a file asked for `now` (on screen) starts at
   once. A file made here rather than downloaded (an HTML scene drawn as a
   video, media.js) is kept the same way, by a name for what it is, and
   takes its turn with the downloads, one at a time: drawn for minutes,
   they'd hold every turn and no file would come. A download goes straight
   onto the disk as it comes, where there's room, so the tab never holds a
   big recording's bytes (twice, as its pieces and then as one file).

   Where the editor can play a file as it comes (mediaStream.js), a library
   file is downloaded in parts instead (fileParts.js), kept as they come and
   joined once they're all here: what's on the disk plays meanwhile, a
   reload or a link that ran out carries on from there, and one tab
   downloads it at a time (a lock they share) while the others play what
   it's fetched and ask it for what they need. */

import {
  CHUNK,
  PARTS,
  WHOLE,
  dropParts,
  fetchParts,
  hearOf,
  isAppPage,
  isLimitPicture,
  overBandwidth,
  partsHere,
  tell as say,
} from './fileParts.js';

const NAME = WHOLE;
const INDEX = 'fil.media';
// More than the edits people make: what doesn't fit is downloaded again each
// visit, and tabs sharing the disk push out each other's files.
const LIMIT = 20 * 1024 ** 3;
const PARALLEL = 2;
// A file's parts are let go this long after they're joined (a player may be
// reading one).
const PARTS_GO_MS = 10000;
// One tab downloads a file in parts at a time: this, and its id.
const LOCK = 'fil-media ';

// Asset id → its record: { id, state: 'loading' | 'ready' | 'failed', got
// (0–1), promise (settles once it's here), blob, error, users, subs; parts
// ({ size, type }) once it can play as it comes, and playable (settles
// then, or once it's here or failed) }.
const tab = new Map();
// Records waiting their turn (the lowest `rank` goes first), and how many
// are downloading.
const line = [];
let running = 0;
let making = 0;
let soon = 0;
// Counts sign-outs, so a download that ends after one isn't kept.
let era = 0;

/** File `id`'s record, its bytes on their way: from the disk, else
    downloaded from `href()` (asked for when its turn comes, since links
    expire), or made by `make(progress)` (a Blob; `progress(0–1)` says how
    far it's got). `now` starts it ahead of the rest; `sub` hears each
    step; `parts` (a promise of whether it can) downloads it in parts, to
    play as it comes, `size` its size as its row has it. Each `want` is
    matched by a `release` when it's no longer needed. */
export function want(id, href, { now = false, sub, make, parts, size } = {}) {
  let f = tab.get(id);
  if (!f) {
    f = {
      id,
      state: 'loading',
      got: 0,
      users: 0,
      subs: new Set(),
      now,
      rank: Infinity,
      made: !!make,
      size,
    };
    f.playable = new Promise((done) => (f.canPlay = done));
    tab.set(id, f);
    f.promise = load(f, href, make, parts);
    f.promise.catch(() => {});
  } else if (now) hurry(f);
  f.users++;
  if (sub) f.subs.add(sub);
  return f;
}

/** File `id`'s bytes, here already (`blob`: what this person just
    uploaded), kept on the disk so no editor downloads them again. */
export async function keepHere(id, blob) {
  if (!id || !blob || tab.has(id)) return;
  await toDisk(id, blob);
}

/** Moves record `f` to the front: it's on screen. */
export function hurry(f) {
  f.now = true;
  if (f.run) start(f);
}

/** Record `f` isn't needed by whoever wanted it with `sub`. One no one
    wants any more stops waiting for its turn; one only in memory is let go. */
export function release(f, sub) {
  f.users = Math.max(0, f.users - 1);
  if (sub) f.subs.delete(sub);
  if (f.users) return;
  // (One waiting while another tab downloads it.)
  f.waiting?.abort();
  if (f.run) {
    if (line.includes(f)) line.splice(line.indexOf(f), 1);
    f.run = null;
    f.drop(new Error('No longer needed.'));
  } else if (f.state !== 'ready' || f.disk) return;
  if (tab.get(f.id) === f) tab.delete(f.id);
}

async function load(f, href, make, parts) {
  const at = era;
  try {
    const kept = await fromDisk(f.id, f.size);
    if (kept) {
      f.disk = true;
      // (Its parts gone too, if a tab closed as it joined them.)
      if (parts) dropParts(f.id);
      return ready(f, kept);
    }
    if (!f.users) throw new Error('No longer needed.');
    if (parts && !make && (await parts)) {
      if (!f.users) throw new Error('No longer needed.');
      return ready(f, await inParts(f, href, at));
    }
    const blob = await turn(f, async () =>
      make
        ? make((p) => {
            f.got = Math.min(0.99, p);
            tell(f, true);
          })
        : download(await href(), f, at),
    );
    ready(f, blob);
    // Then read back from the disk, so the tab holds a file there rather
    // than its bytes in memory (not one made that says not to keep it, nor
    // one that went there as it came).
    if (at !== era || blob.keep === false || f.disk) return;
    toDisk(f.id, blob).then((disk) => {
      if (disk && tab.get(f.id) === f) {
        f.blob = disk;
        f.disk = true;
      } else if (!f.users && tab.get(f.id) === f) tab.delete(f.id);
    });
  } catch (e) {
    f.state = 'failed';
    f.error = whyFailed(e);
    f.canPlay();
    tell(f);
    // Tried again the next time it's wanted.
    if (tab.get(f.id) === f) tab.delete(f.id);
    throw e;
  }
}

function ready(f, blob) {
  f.blob = blob;
  f.state = 'ready';
  f.got = 1;
  f.canPlay();
  tell(f);
}
// (`progress`: only how far it's got, each chunk or frame.)
const tell = (f, progress = false) => f.subs.forEach((s) => s(progress));

// Waits for a turn to run `run` (at once for one wanted now).
function turn(f, run) {
  return new Promise((done, fail) => {
    f.drop = fail;
    f.run = () => {
      running++;
      if (f.made) making++;
      run()
        .then(done, fail)
        .finally(() => {
          running--;
          if (f.made) making--;
          next();
        });
    };
    if (f.now) start(f);
    else {
      line.push(f);
      // A moment for the rest asked for with it to look at the disk and
      // take their ranks, so the first turn goes to the right one.
      clearTimeout(soon);
      soon = setTimeout(next, 30);
    }
  });
}
function start(f) {
  const i = line.indexOf(f);
  if (i >= 0) line.splice(i, 1);
  const run = f.run;
  f.run = null;
  run?.();
}
function next() {
  while (running < PARALLEL) {
    const can = making ? line.filter((f) => !f.made) : line;
    if (!can.length) return;
    start(can.reduce((a, b) => (b.rank < a.rank ? b : a)));
  }
}

/** Why a file couldn't be had (the stage lists each one): what the
    browser said (a dropped connection, a file too big for it to hold), in
    words. */
export function whyFailed(e) {
  if (
    e?.name === 'QuotaExceededError' ||
    /quota|out of memory|allocation failed/i.test(e?.message || '')
  )
    return 'It’s too big for this browser to hold: use a smaller copy of it.';
  // (Not a part of an older build gone, "Failed to fetch dynamically
  // imported module …", which Stage asks a reload for.)
  if (
    e?.name === 'TypeError' &&
    /^(failed to fetch|load failed|network ?error[^]*)$/i.test(e.message || '')
  )
    return 'The connection dropped as it downloaded: Try again.';
  return e?.message || 'This file couldn’t be loaded.';
}
// Why a download was answered `status`.
const STATUS_WHY = {
  400: 'Its link ran out: Try again.',
  401: 'Its link ran out: Try again.',
  403: 'Its link ran out: Try again.',
  404: 'It isn’t in storage any more.',
  429: 'Over this month’s bandwidth.',
};

async function download(href, f, at, keep = true) {
  if (!href) throw new Error('This file isn’t available.');
  let res = await fetch(href);
  // A link that ran out: once more past the browser's kept redirect, which
  // can lead to a Storage link that has expired.
  if ([400, 401, 403].includes(res.status))
    res = await fetch(href, { cache: 'reload' });
  // (A picture that says the file can't be sent, not the file.)
  if (overBandwidth(res)) throw new Error(STATUS_WHY[429]);
  if (!res.ok)
    throw new Error(
      STATUS_WHY[res.status] || `Storage answered ${res.status}: Try again.`,
    );
  return taken(res, href, f, at, keep);
}
// File `f` as answer `res` (from `href`) brings it, as download() keeps it.
async function taken(res, href, f, at, keep) {
  const total = Number(res.headers.get('content-length')) || 0;
  const type = res.headers.get('content-type') || '';
  if (
    !total ||
    !res.body?.pipeThrough ||
    typeof TransformStream === 'undefined'
  )
    return res.blob();
  // Counted as it comes.
  let n = 0;
  const body = res.body.pipeThrough(
    new TransformStream({
      transform(chunk, out) {
        n += chunk.length;
        f.got = Math.min(0.99, n / total);
        tell(f, true);
        out.enqueue(chunk);
      },
    }),
  );
  // Onto the disk as it comes, where it fits: the file there is the one
  // the tab holds.
  const kept = keep
    ? await streamToDisk(f.id, body, total, type, at).catch((e) => {
        if (at !== era) throw e;
        return false;
      })
    : null;
  if (kept) {
    f.disk = true;
    return kept;
  }
  // The disk turned it away part way (a private window's holds less than
  // it says, a long video brought in): downloaded again for the browser to
  // hold, and not offered to the disk again.
  if (kept === false) {
    const again = await download(href, f, at, false);
    again.keep = false;
    return again;
  }
  // No disk (or no room): the browser holds it, read as one.
  return new Response(body, { headers: { 'Content-Type': type } }).blob();
}

/* In parts (fileParts.js). */

// File `f` in parts: once its size is known it can play, and the tab tells
// whoever wants it. It's downloaded in its turn here, by the one tab that
// has its lock; while another tab has that, this one holds no turn for it
// and waits, hearing how far it's got (it carries on if that tab closes
// first). A player here waiting for a part of it hurries it to its turn.
async function inParts(f, href, at) {
  const off = hearOf(f.id, (m) => {
    if (m.info === f.id) canPlay(f, m);
    else if (m.got === f.id && f.parts && !f.fetching) {
      f.got = Math.min(0.99, (m.n * CHUNK) / f.parts.size);
      tell(f, true);
    } else if (m.need === f.id && !f.fetching) hurry(f);
  });
  try {
    const here = await partsHere(f.id);
    if (here) canPlay(f, here);
    for (;;) {
      const got = await turn(f, () =>
        navigator.locks.request(
          LOCK + f.id,
          { ifAvailable: true },
          async (lock) => {
            if (!lock) return null;
            // Joined by the tab that had it, meanwhile.
            const kept = await fromDisk(f.id, f.size);
            if (kept) {
              f.disk = true;
              return kept;
            }
            return partsOf(f, href, at);
          },
        ),
      );
      if (got) return got;
      f.waiting = new AbortController();
      await navigator.locks.request(
        LOCK + f.id,
        { signal: f.waiting.signal },
        () => {},
      );
      f.waiting = null;
      if (!f.users) throw new Error('No longer needed.');
      const kept = await fromDisk(f.id, f.size);
      if (kept) {
        f.disk = true;
        return kept;
      }
    }
  } finally {
    off();
    f.waiting = null;
  }
}
// File `f` can play as it comes: `info` its { size, type } (again, when
// storage says it's another size than its parts were kept for).
function canPlay(f, info) {
  if (f.parts?.size === info.size) return;
  f.parts = { size: info.size, type: info.type || '' };
  f.canPlay();
  tell(f);
}
// File `f` downloaded in parts by this tab, then kept whole.
async function partsOf(f, href, at) {
  f.fetching = true;
  let got;
  try {
    got = await fetchParts(f.id, href, {
      size: f.size,
      onInfo: (info) => canPlay(f, info),
      progress: (n, size) => {
        f.got = Math.min(0.99, n / size);
        tell(f, true);
      },
      // Room made for all of it, and it's in the index from the start.
      room: async (size) => {
        const c = await disk();
        if (!c || !(await makeRoom(c, f.id, size).catch(() => false)))
          return false;
        used(f.id, size);
        if (!tidied) tidied = tidy(c);
        return true;
      },
      stopped: () => at !== era,
    });
  } catch (e) {
    if (e?.status)
      throw new Error(
        STATUS_WHY[e.status] || `Storage answered ${e.status}: Try again.`,
      );
    throw e;
  } finally {
    f.fetching = false;
  }
  // It can't be had in parts (Storage sent all of it, or there's no room
  // for it): as it comes, as a file downloaded whole is. Its parts play
  // meanwhile, let go once it's here; one that came short isn't kept.
  if (got.fallback) {
    const link = await href();
    const blob = await taken(got.fallback.res, link, f, at, true);
    if (got.fallback.size && blob.size !== got.fallback.size) {
      await (await disk())?.delete(request(f.id)).catch(() => {});
      forget(f.id);
      throw new Error('The connection dropped as it downloaded: Try again.');
    }
    say({ done: f.id });
    setTimeout(() => dropParts(f.id), PARTS_GO_MS);
    return blob;
  }
  // Every part here: kept whole, as a file downloaded whole is, and the
  // parts let go a moment on. A disk too full to copy it whole (or gone)
  // keeps the parts, and the tab plays them joined.
  const c = await disk();
  let res = null;
  try {
    used(f.id, got.size);
    await c.put(
      request(f.id),
      new Response(got.blob, {
        headers: {
          'Content-Type': got.blob.type || 'application/octet-stream',
        },
      }),
    );
    res = await c.match(request(f.id));
  } catch {
    // (Kept in parts.)
  }
  if (at !== era) throw new Error('Signed out.');
  if (!res) return got.blob;
  say({ done: f.id });
  setTimeout(() => dropParts(f.id), PARTS_GO_MS);
  f.disk = true;
  return res.blob();
}

/* The disk. */
let box = null;
function disk() {
  return (box ||= (async () => {
    try {
      if (!globalThis.caches) return null;
      return await caches.open(NAME);
    } catch {
      // Storage is off (some private windows): files stay for the tab.
      return null;
    }
  })());
}
const request = (id) =>
  new Request(`${location.origin}/fil-media/${encodeURIComponent(id)}`);

// What Storage may send compressed: a page, words, an SVG.
const SQUEEZED = /^(text\/|image\/svg|application\/(json|javascript|xml))/;
// File `id` from the disk (`size`: its size as its row has it), or null.
async function fromDisk(id, size = 0) {
  const c = await disk();
  if (!c) return null;
  try {
    const res = await c.match(request(id));
    if (!res) return null;
    const blob = await res.blob();
    // A picture sent in the file's place (fileParts.js), a page kept cut short
    // at its compressed length, or Fil's own page, fetched before the file had
    // a link: let go, so the file comes again.
    if (
      (size > blob.size && SQUEEZED.test(blob.type)) ||
      (await isLimitPicture(blob)) ||
      (await isAppPage(blob))
    ) {
      await c.delete(request(id)).catch(() => {});
      forget(id);
      return null;
    }
    used(id, blob.size);
    return blob;
  } catch {
    return null;
  }
}

async function toDisk(id, blob) {
  const c = await disk();
  if (!c) return null;
  try {
    if (!(await makeRoom(c, id, blob.size))) return null;
    // In the index first, so a tidy meanwhile doesn't take it for lost.
    used(id, blob.size);
    if (!tidied) tidied = tidy(c);
    await c.put(
      request(id),
      new Response(blob, {
        headers: { 'Content-Type': blob.type || 'application/octet-stream' },
      }),
    );
    const res = await c.match(request(id));
    return res ? await res.blob() : null;
  } catch {
    // Full, or off: it stays in memory while it's wanted.
    forget(id);
    return null;
  }
}

// File `id` (`size` bytes of `type`) written onto the disk as `body`
// comes: the file there, or null (nothing read of `body`) when there's no
// disk or no room. Once it's begun, it's there or it throws (the download
// failed, tried again the next time it's wanted), and not kept past a clearing
// (`at`, the era it began in).
async function streamToDisk(id, body, size, type, at) {
  const c = await disk();
  if (!c || !(await makeRoom(c, id, size).catch(() => false))) return null;
  // In the index first, so a tidy meanwhile doesn't take it for lost.
  used(id, size);
  if (!tidied) tidied = tidy(c);
  try {
    await c.put(
      request(id),
      new Response(body, {
        headers: { 'Content-Type': type || 'application/octet-stream' },
      }),
    );
    if (at !== era) throw new Error('Signed out.');
    const res = await c.match(request(id));
    if (!res) throw new Error('This file couldn’t be kept.');
    return await res.blob();
  } catch (e) {
    forget(id);
    c.delete(request(id)).catch(() => {});
    throw e;
  }
}

// Lets go of the files used longest ago until `size` more fits. A file
// bigger than the whole allowance isn't kept.
async function makeRoom(c, id, size) {
  const limit = await allowance();
  if (size > limit) return false;
  const ix = index();
  let total = size;
  for (const [k, [n]] of Object.entries(ix)) if (k !== id) total += n;
  const old = Object.entries(ix)
    .filter(([k]) => k !== id && !tab.get(k)?.users)
    .sort((a, b) => a[1][1] - b[1][1]);
  for (const [k, [n]] of old) {
    if (total <= limit) break;
    total -= n;
    await c.delete(request(k)).catch(() => {});
    await dropParts(k);
    forget(k);
    const f = tab.get(k);
    if (f && !f.users) tab.delete(k);
  }
  return total <= limit;
}
let room = null;
const allowance = () =>
  (room ||= (navigator.storage?.estimate?.() || Promise.resolve({})).then(
    ({ quota }) => Math.min(LIMIT, quota ? quota * 0.3 : LIMIT),
    () => LIMIT,
  ));

// Once a visit, files whose place in the index was lost (another tab's
// write won) are let go, and parts of files no longer in it, or kept whole
// since (a tab that closed as it joined them).
let tidied = null;
async function tidy(c) {
  try {
    const whole = new Set();
    for (const r of await c.keys()) {
      const id = decodeURIComponent(new URL(r.url).pathname.split('/').pop());
      // Read each time: a file is in the index before it's on the disk.
      if (!index()[id]) await c.delete(r);
      else whole.add(id);
    }
    for (const name of (await caches.keys?.()) || []) {
      const id = name.startsWith(PARTS) && name.slice(PARTS.length);
      if (id && (!index()[id] || whole.has(id))) await caches.delete(name);
    }
  } catch {
    // Next visit.
  }
}

// What's on the disk: asset id → [bytes, when it was last used].
function index() {
  try {
    const ix = JSON.parse(localStorage.getItem(INDEX)) || {};
    for (const k in ix)
      if (!(Array.isArray(ix[k]) && ix[k][0] >= 0)) delete ix[k];
    return ix;
  } catch {
    return {};
  }
}
function setIndex(fn) {
  try {
    const ix = index();
    fn(ix);
    localStorage.setItem(INDEX, JSON.stringify(ix));
  } catch {
    // The disk's files are tidied away next visit.
  }
}
const used = (id, size) => setIndex((ix) => (ix[id] = [size, Date.now()]));
const forget = (id) => setIndex((ix) => delete ix[id]);
