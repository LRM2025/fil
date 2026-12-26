/* How long a stored sound or video really runs, for what's priced by the
   second. The length on a library row is what the browser that added the
   file said, and a file's own header can be wrong too. So a priced file is
   measured from what's stored, counted by what a player would play (its
   frames, packets or samples), and of everything it says about its length
   the longest is taken.

   A length is said only when the whole file is accounted for: every byte is
   a frame, a tag or a box that belongs where it is, every track is one
   that's read, and every packet holds as much sound as its index says. Of
   any other file the length "can't be told", and what's priced by it says
   so. Below that is a floor that understands nothing (plausible): no second
   of sound is half a megabyte of MP3, however it's put together. The
   counters are in soundCounters.js and mp4Counter.js. What a run checks
   before it sends a file is in runLength.js. */
import { HEAD, recordedLength, sniffMedia, sniffRange } from './mediaFiles.js';
import { storedRanges } from './canvasRead.js';
import { aac, flac, mp3, ogg, wav, webm } from './soundCounters.js';
import { HOP, iso } from './mp4Counter.js';
import { odd } from './soundFrames.js';
export { isoCounts } from './mp4Counter.js';

// The largest sound read whole to be counted while someone waits: over 30
// minutes of the largest MP3 (320 kbps), the longest a talking photo says.
const COUNT_MAX = 80 * 1024 * 1024;
// A file is read in parts this large, an MP4 in small ones from box to box
// (its picture and sound are passed over), at most this many while someone
// waits (a run in the background reads it to its end).
const PART = 8 * 1024 * 1024;
const HOPS = 120;
const WAIT_MS = 12_000;
// The most of a file that must be in hand at once: an MP4's index.
const HOLD_MAX = 64 * 1024 * 1024;

const COUNT = {
  mp3,
  aac,
  wav,
  flac,
  ogg,
  opus: ogg,
  weba: webm,
  webm,
  m4a: iso,
  mp4: iso,
  mov: iso,
};

/* The floor under the count, which knows nothing of how a file is made: a
   second of each kind of sound takes so many bytes at the most (`most`, with
   room above the largest anyone makes), so a file with far more than its
   seconds could take holds more than was counted. This much more is let be:
   a short one's own tables and padding. */
const SPARE = 256 * 1024;
const FILM_SPARE = 16 * 1024 * 1024;
/** Whether `all` (a counter's, of a file of `total` bytes) could be all
    there is in it. */
const plausible = (total, all) =>
  total - (all.aside || 0) <=
    (all.most || 0) * all.seconds +
      (all.film ? FILM_SPARE : all.spare || SPARE) &&
  (all.sounds || []).every(
    (s) => s.bytes <= s.most * Math.max(s.seconds, all.seconds) + SPARE,
  );

/* What a sound's packets hold. An index says "one frame" of a packet that
   may hold a hundred, and players play them all, so where the packets say
   it they're asked: all of them before a run sends its file, or when it's
   small; of a large one, while someone waits, some from all over it. */
// Packets this close are read together, in pieces of a part at the most.
const GAP = 128 * 1024;
const ASK_MAX = 32 * 1024 * 1024;
const ASK_PIECES = 64;
const ASK_SOME = 24;
/** The pieces of a file its packets are in: { from, to, first, last } each,
    `first` to `last` of them in `order`. */
function piecesOf({ places, sizes }, order, total) {
  const out = [];
  for (let i = 0; i < order.length; i++) {
    const from = places[order[i]],
      to = Math.min(total, from + sizes[order[i]]);
    // (Past the file's end: it was cut short, and they don't play.)
    if (from >= total) break;
    const piece = out.at(-1);
    if (piece && from <= piece.to + GAP && to - piece.from <= PART)
      ((piece.to = Math.max(piece.to, to)), (piece.last = i));
    else out.push({ from, to, first: i, last: i });
  }
  return out;
}
/** Sound `s`'s packets in the pieces `list` says, `b(piece)` giving its
    bytes: { ms (how long they play), said (what the index says they do) }.
    Throws when they aren't what the index says they are. */
function hear(s, { places, sizes }, order, piece, b, sum) {
  for (let i = piece.first; i <= piece.last; i++) {
    const at = places[order[i]] - piece.from,
      to = at + sizes[order[i]];
    if (!sizes[order[i]]) continue;
    // (Cut short by the end of the file, like what's after it.)
    if (to > b.length) continue;
    const ms = s.ms(b, at, to);
    sum.n++;
    sum.said += s.usual;
    if (ms >= 0) sum.ms += ms;
    else ((sum.ms += s.usual), sum.unread++);
  }
  // One or two may be broken, never one in fifty.
  if (sum.unread > 2 + sum.n / 50) throw odd();
}
const inOrder = (places) => {
  const order = Array.from(places, (_, i) => i);
  for (let i = 1; i < places.length; i++)
    if (places[i] < places[i - 1])
      return order.sort((a, b) => places[a] - places[b]);
  return order;
};
/** How long sound `s` of a file (`read`, `total`) plays by its packets, in
    seconds, or null when only some were asked (`whole`: all are). */
async function heardSeconds(read, total, s, whole, stop) {
  const list = s.packets(),
    order = inOrder(list.places);
  let pieces = piecesOf(list, order, total);
  const bytes = pieces.reduce((n, p) => n + p.to - p.from, 0);
  const some = !whole && (bytes > ASK_MAX || pieces.length > ASK_PIECES);
  // (Packets whose index doesn't say how long they are, all or nothing.)
  if (some && !s.usual) return null;
  if (some)
    pieces = pieces.filter(
      (_, i) =>
        Math.floor((i * ASK_SOME) / pieces.length) !==
          Math.floor(((i - 1) * ASK_SOME) / pieces.length) ||
        i === pieces.length - 1,
    );
  const sum = { ms: 0, said: 0, n: 0, unread: 0 };
  let next = 0;
  const worker = async () => {
    while (next < pieces.length) {
      const p = pieces[next++];
      if (stop(p.to - p.from)) return ((sum.stopped = true), (next = Infinity));
      const b = await read(p.from, p.to - 1);
      if (b.length < p.to - p.from)
        throw new Error('Storage sent less than the file holds.');
      hear(s, list, order, p, b, sum);
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, pieces.length) }, worker));
  if (sum.stopped) return null;
  if (!some) return sum.ms / 1000;
  if (sum.ms > sum.said * 1.02 + 100) throw odd();
  return null;
}

/** Counts the file `read(start, end)` gives (`total` bytes, `format` its
    bytes say) to its end: { seconds, frames, heard }, null when it can't be
    told, or `more` when it would take more than `bytes` to read, `hops`
    reads or `ms` of time. `sound`: its sound's own packets are asked too,
    where they say how long they are. */
async function countFile(
  read,
  total,
  format,
  { bytes = Infinity, hops = Infinity, ms = Infinity, sound = false } = {},
) {
  const c = COUNT[format]?.(total);
  if (!c) return null;
  const until = Date.now() + ms;
  const part = c.part || PART;
  // What was counted so far, of a file that's more than that.
  const more = () => ({ ...c.end(), more: true });
  try {
    let got = 0;
    for (let at = 0, size = part, n = 0; at < total; n++) {
      // (Its fragments close together, a second each: many at once.)
      if (size === HOP && n >= 40 && at < n * PART) size = PART;
      const end = Math.min(total, at + size);
      got += end - at;
      if (got > bytes || n >= hops || Date.now() > until) return more();
      const b = await read(at, end - 1);
      if (b.length < end - at)
        throw new Error('Storage sent less than the file holds.');
      const done = c.take(b, end === total);
      if (done > 0) ((at += done), (size = part));
      else if (end === total) break;
      // It needs more in hand: all of that at once.
      else if ((size = Math.max(size * 2, -done)) > HOLD_MAX) return null;
    }
    const all = c.end();
    if (sound && all.heard)
      for (const s of (all.sounds || []).filter((x) => x.ms)) {
        const seconds = await heardSeconds(
          read,
          total,
          s,
          bytes === Infinity,
          (n) => (got += n) > bytes || Date.now() > until,
        );
        if (seconds != null)
          ((s.seconds = Math.max(s.seconds, seconds)),
            (all.seconds = Math.max(all.seconds, seconds)));
        else if (!s.usual) return { ...all, more: true };
      }
    return all.seconds > 0 && plausible(total, all) ? all : null;
  } catch (e) {
    // A file made to be read two ways, or cut short inside its index.
    if (e.odd || e instanceof RangeError) return null;
    throw e;
  }
}

/** How many frames stored video `path` holds, by its index; null when it
    has none that says (in fragments, or not an MP4). */
export async function storedFrames(admin, path) {
  const s = await storedRanges(admin, path);
  if (!s?.total) return null;
  const got = await countFile(s.read, s.total, 'mp4', { hops: 64 });
  return (!got?.more && got?.frames) || null;
}

/** The seconds of sound file `body` really holds, or null for one that
    can't be counted. Its header may say longer, never less. */
export function soundSeconds(body) {
  const b = Buffer.isBuffer(body) ? body : Buffer.from(body || []);
  const info = sniffMedia(b);
  const c = info?.kind === 'audio' && COUNT[info.format]?.(b.length);
  if (!c) return null;
  try {
    for (let at = 0; at < b.length; ) {
      const done = c.take(b.subarray(at), true);
      if (!(done > 0)) break;
      at += done;
    }
    const all = c.end();
    if (all.heard === false) return null;
    for (const s of (all.sounds || []).filter((x) => x.ms)) {
      const list = s.packets(),
        order = inOrder(list.places),
        sum = { ms: 0, said: 0, n: 0, unread: 0 };
      for (const p of piecesOf(list, order, b.length))
        hear(s, list, order, p, b.subarray(p.from, p.to), sum);
      ((s.seconds = Math.max(s.seconds, sum.ms / 1000)),
        (all.seconds = Math.max(all.seconds, sum.ms / 1000)));
    }
    return all.seconds > 0 && plausible(b.length, all)
      ? Math.max(all.seconds, info.format === 'm4a' ? 0 : info.duration || 0)
      : null;
  } catch {
    // (Cut short or made up: not counted.)
    return null;
  }
}

/** What stored file `path` really runs: { format, kind, seconds } from its
    own bytes, `seconds` null when it can't be told, or null when it's no
    sound or video. Throws when storage doesn't give it: that says nothing
    of the file. `sound`: it's priced by its sound, so
    one in a codec that can't be counted has no length. `whole`: read to its
    end, however long that takes (in the background, before a run sends
    it); else a very long one is taken at what it says of itself,
    which that count then holds it to. */
export async function measured(admin, path, options = {}) {
  const s = await storedRanges(admin, path);
  if (!s?.total)
    throw Object.assign(
      new Error(
        'A file this run needs couldn’t be read. Try again in a moment.',
      ),
      { status: 502 },
    );
  return lengthIn(s, options);
}
/** As measured, of a file in hand, `b`, read to its end. */
export const lengthOfBytes = (b) =>
  lengthIn(
    { total: b.length, read: async (from, to) => b.subarray(from, to + 1) },
    { sound: true, whole: true },
  );
/** As measured, of a file read in ranges ({ read, total }). */
export async function lengthIn(
  s,
  { sound = false, whole = false, bytes = COUNT_MAX } = {},
) {
  const head = await s.read(0, Math.min(s.total, HEAD) - 1);
  // (An hours-long film's index can be larger than sniffRange reads. And a
  // browser that records H.264 into a WebM, as Chrome does, names the file
  // after what a WebM is made from, Matroska: it's counted as one all the
  // same, by every rule.)
  const mkv =
    head.toString('latin1', 0, 4) === '\x1aE\xdf\xa3' &&
    head.subarray(0, 64).includes('matroska');
  const info =
    (await sniffRange(s.read, s.total)) ||
    (mkv
      ? { format: 'webm', kind: 'video', duration: null }
      : head.toString('latin1', 4, 8) === 'ftyp'
        ? { format: 'mp4', kind: 'video', duration: null }
        : null);
  if (!info) return null;
  const asked = sound || info.kind === 'audio';
  const got = await countFile(
    s.read,
    s.total,
    info.format,
    whole ? { sound: asked } : { bytes, hops: HOPS, ms: WAIT_MS, sound: asked },
  );
  if (mkv && got?.film === false) info.kind = 'audio';
  if (!got || (got.heard === false && asked))
    return { format: info.format, kind: info.kind, seconds: null };
  // (What an MP4 says of itself was counted with the rest of it.)
  let seconds = Math.max(
    got.seconds || 0,
    (got.more || COUNT[info.format] !== iso) && info.duration
      ? info.duration
      : 0,
  );
  // Said only of a recording's first part, its end says the rest: as much as
  // a file its size could be of.
  if (got.more) {
    seconds = Math.max(
      seconds,
      (await recordedLength(
        s.read,
        s.total,
        head,
        { weba: 'webm', m4a: 'mp4' }[info.format] || info.format,
      ).catch(() => 0)) || 0,
    );
    if (got.most && !plausible(s.total, { ...got, seconds })) seconds = 0;
  }
  return {
    format: info.format,
    kind: info.kind,
    seconds: seconds || null,
    ...(got.more ? { more: true } : {}),
  };
}

// What's been measured in this instance, by the file itself: another put at
// the same path later is another object, with an id of its own, so it's
// never taken for the one before. (Where storage doesn't say, nothing is
// remembered.)
const known = new Map();
async function stampOf(admin, path) {
  const cut = path.lastIndexOf('/');
  const name = path.slice(cut + 1);
  try {
    const { data } = await admin.storage
      .from('library')
      .list(path.slice(0, cut), { search: name, limit: 10 });
    const f = data?.find((x) => x.name === name);
    return f?.id && f.updated_at ? `${f.id}:${f.updated_at}` : null;
  } catch {
    return null;
  }
}
/** How long library file `a` (its `storage_path` and `kind`) really runs,
    in ms, measured from what's stored; null when it can't be told.
    `counted`: a sound by what it holds alone, null for one that's too large
    to count while someone waits, or isn't a sound. `sure`: null too for a
    video that large. `sound`: as measured. */
export async function realMs(
  admin,
  a,
  { counted = false, sound = false, sure = false } = {},
) {
  // Asked before it's read: a file swapped in between is another's stamp.
  const stamp = await stampOf(admin, a.storage_path);
  const key =
    stamp &&
    `${counted ? 'c' : sure ? 'v' : sound ? 's' : 'h'}:${a.storage_path}:${stamp}`;
  if (key && known.has(key)) return known.get(key);
  const m = await measured(admin, a.storage_path, { sound: sound || counted });
  const ms =
    m?.seconds &&
    !((counted || sure) && m.more) &&
    !(counted && m.kind !== 'audio')
      ? Math.round(m.seconds * 1000)
      : null;
  if (key) {
    if (known.size > 2000) known.clear();
    known.set(key, ms);
  }
  return ms;
}
// A row's length stands when its file says about the same: players leave out
// the silence an encoder adds at either end.
const agree = (said, real) =>
  said > 0 && Math.abs(said - real) <= 500 + real * 0.02;
/** Sound row `a`'s length for a run its maker bills by the second, in
    `duration_ms`, in place: counted (soundSeconds), or an error saying what
    to do when it can't be. */
export async function countLength(admin, a) {
  let ms = null;
  try {
    ms = await realMs(admin, a, { counted: true });
  } catch {
    throw Object.assign(
      new Error('The sound couldn’t be read. Try again in a moment.'),
      { status: 502 },
    );
  }
  if (!ms)
    throw Object.assign(
      new Error(
        'This sound’s length can’t be checked, so it can’t be priced. Save it as an MP3, WAV or M4A and add that one.',
      ),
      { status: 400 },
    );
  if (!agree(a.duration_ms, ms)) a.duration_ms = ms;
  return a;
}
/** Library rows `rows` with the length their files really run (realMs) in
    `duration_ms`, in place, for a price: null for one whose file can't be
    told, whatever its row says. What a row said stays where its file agrees,
    or storage doesn't answer. */
export async function withRealLengths(admin, rows) {
  rows = rows || [];
  await Promise.all(
    rows
      .filter(
        (a) =>
          a && (a.kind === 'audio' || a.kind === 'video') && a.storage_path,
      )
      .map(async (a) => {
        let ms;
        try {
          ms = await realMs(admin, a, { sound: true });
        } catch {
          // (Its run measures the file again, and stops if it
          // can't: what its row says, this once.)
          return;
        }
        if (!ms || !agree(a.duration_ms, ms)) a.duration_ms = ms;
      }),
  );
  return rows;
}
