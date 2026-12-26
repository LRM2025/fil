/* How long a sound or a WebM plays, counted from its bytes: MP3, AAC, WAV,
   FLAC, Ogg and WebM (an MP4 is mp4Counter.js). For realLength.js, which
   says why.

   Each counter is made for one file, `total` bytes long, and given it part
   by part: `take(b, last)` counts what it can of `b` and answers how many
   bytes it's done with: more than `b` holds when what follows can be passed
   over, or how many it needs, negative, when `b` holds too few. It throws
   `odd` for a file it can't account for all of: what it would pass over, a
   player may play. `end()` is what it counted: { seconds, aside (bytes that
   are tags and tables, not sound), most (bytes a second its kind of sound
   takes, at the most) } and, for a video, `heard`: whether its sound was
   understood. */
import { afterId3, ebmlId, ebmlSize, frameAt } from './mediaFiles.js';
import { aacFrames } from './aacFrames.js';
import {
  adtsAt,
  adtsRun,
  anotherKind,
  flacAt,
  flacFrames,
  flacInfo,
  mpegLike,
  mpegRun,
  odd,
  opusMs,
  pressed,
  run,
  surelyAdts,
  transport,
  vorbisMs,
} from './soundFrames.js';

// How much of a file's start says what kind it is, to a player.
const START = 1024 * 1024;

/** The length of the tag at `p` in a sound that's under way, or 0: ID3 (each
    part of a stream has one, and so does each of two files joined), APE, and
    the 128 bytes many end with. */
function tagAt(b, p) {
  if (b[p] === 0x49) return afterId3(b.subarray(p, p + 10));
  if (b[p] === 0x54 && b.toString('latin1', p, p + 3) === 'TAG') return 128;
  if (b[p] === 0x41 && b.toString('latin1', p, p + 8) === 'APETAGEX')
    return 32 + (b[p + 23] & 0x20 ? b.readUInt32LE(p + 12) : 0);
  return 0;
}
/** Past the ID3 tags a sound starts with, before `take` is given the rest.
    Players pass over them, so they're looked through first: a tag holds
    words and pictures, never a run of sound. `aside(bytes)` is told how much
    they take. */
const afterTags = (take, aside) => {
  let begun = false;
  return (b, last) => {
    if (begun) return take(b, last);
    const p = afterId3(b);
    // (Another tag may follow the one that ends past what's in hand.)
    if (!last && p + START > b.length) return -(p + START);
    const tag = b.subarray(0, p),
      rest = b.subarray(p);
    for (let q = tag.indexOf(0xff); q >= 0; q = tag.indexOf(0xff, q + 1))
      if (
        run(tag, q, tag.length, mpegRun(), 6) === 6 ||
        run(tag, q, tag.length, adtsRun(), 6) === 6
      )
        throw odd();
    if (anotherKind(rest) || transport(rest)) throw odd();
    begun = true;
    aside(p);
    return p || take(rest, last);
  };
};
// Bytes that are neither a frame, a tag nor padding: at most this many, and
// one in a hundred. What an old tag left behind, the end of a frame cut in
// two where files were joined.
const JUNK = 8 * 1024;
/** A sound that's frames, one after another (MP3, AAC). `read(b, p)`: the
    frame that starts at `p`, { length, seconds, like }, or null. `longest`:
    the longest there is. `within(b, p, f)`: looks inside one that counts.
    Frames unlike the rest, and those in what isn't one, count too: a player
    that lost its way plays the next it finds. */
const framed = (read, longest, most, within) => {
  let seconds = 0,
    like = null,
    junk = 0,
    sound = 0,
    aside = 0,
    // What's left of the tag it's in, how many bytes of tags there were, and
    // what looked like frames in them.
    tag = 0,
    tags = 0,
    strays = 0;
  return {
    take: afterTags(
      (b, last) => {
        let p = 0;
        const stop = last ? b.length : b.length - longest * 2 - 64;
        if (stop <= 0) return last ? b.length : -(longest * 8);
        while (p < stop) {
          if (tag) {
            // A tag in the middle, or at the end: a player reads on through
            // it, so what's there that's like the rest counts.
            const to = Math.min(stop, p + tag),
              q = b.indexOf(0xff, p);
            const f = q >= 0 && q < to ? read(b, q) : null;
            if (f?.like === like) seconds += f.seconds;
            if (f) strays++;
            const past = q >= 0 && q < to ? q + 1 : to;
            ((tag -= past - p), (p = past));
            continue;
          }
          const f = b[p] === 0xff ? read(b, p) : null;
          // The first is one another like it follows, or the file's last.
          if (
            f &&
            like === null &&
            (p + f.length + 4 > b.length
              ? last
              : read(b, p + f.length)?.like === f.like)
          )
            like = f.like;
          if (f && f.like === like) {
            within(b, p, f);
            seconds += f.seconds;
            sound += f.length;
            p += f.length;
            continue;
          }
          if (!b[p]) {
            p++;
            continue;
          }
          if (f) seconds += f.seconds;
          else if ((tag = tagAt(b, p))) {
            tags += tag;
            continue;
          }
          p++;
          if (++junk > JUNK + sound / 100) throw odd();
        }
        return p;
      },
      (n) => (aside += n),
    ),
    end: () => {
      // Random bytes (a picture's) look like a frame's start about once in
      // 5,000, seldom like this sound's own. More than that are frames.
      if (strays > 10 + tags / 2500) throw odd();
      return { seconds, aside: aside + tags, most };
    },
  };
};
/** Counts frames of another kind of sound inside a frame of this one: a player
    told the file is of that kind (by its name, or how it's served) plays
    those. `at(b, q)`: how long the one that starts at `q` is, or 0; `whole(b,
    q)`: whether it's one for certain. By chance there's none, or one. */
const hidden = (at, whole = () => false) => {
  let n = 0;
  return (b, from, to) => {
    for (
      let q = b.indexOf(0xff, from);
      q >= 0 && q < Math.min(to, b.length);
      q = b.indexOf(0xff, q + 1)
    ) {
      const length = at(b, q);
      if (length && (at(b, q + length) || whole(b, q)) && ++n > 2) throw odd();
    }
  };
};
export const mp3 = () => {
  const adts = hidden(
    (b, q) => {
      const a = adtsAt(b, q);
      return a && !a.layer ? a.length : 0;
    },
    (b, q) => surelyAdts(b, adtsAt(b, q)),
  );
  // (The longest is MPEG-2.5 Layer II at 160 kbps; the most, Layer I's 448.)
  return framed(
    (b, p) => {
      const f = frameAt(b, p);
      return f && f.length >= 24
        ? { length: f.length, seconds: f.samples / f.rate, like: mpegLike(f) }
        : null;
    },
    2888,
    56_000,
    (b, p, f) => adts(b, p + 4, p + f.length),
  );
};
export const aac = () => {
  let n = 0,
    unread = 0;
  const mpeg = hidden((b, q) => frameAt(b, q)?.length || 0);
  return framed(
    (b, p) => {
      const f = adtsAt(b, p);
      return (
        f && {
          ...f,
          seconds: (f.blocks * 1024) / f.rate,
          like: f.rate * 10 + f.layer,
        }
      );
    },
    8191,
    100_000,
    (b, p, f) => {
      // (Players read past the layer, which is always 0, whatever it says.)
      if (f.layer) throw odd();
      const to = p + f.length;
      n++;
      // It holds what it says it does, to the last bit.
      if (to <= b.length) {
        const held = aacFrames(b, f.at, to, f.index, f.type);
        if (held > f.blocks) throw odd();
        if (!held && ++unread > 2 + n / 50) throw odd();
      }
      mpeg(b, f.at, to);
    },
  );
};

// The end of the name an extensible WAV says its kind in, for the kinds that
// are plain samples: anything else could be a pressed sound of any length.
const KIND_TAIL = '000000001000800000aa00389b71';
// How much of a WAV's samples a player looks through for a pressed sound.
const SAMPLES = 5 * 1024 * 1024;
/** Plain samples only, by their own size, whatever byte rate it says: whole
    numbers, floats, and the telephone's two. The rest of its sound isn't
    read: the file's own size says how much there is. */
export const wav = (total) => {
  let each = 0,
    width = 0,
    // Where `b` starts, where its sound does and how much of it there is,
    // and what else the file holds.
    at = 0,
    start = 0,
    data = 0,
    other = 0;
  const take = (b, last) => {
    let p = at ? 0 : 12;
    if (!at && anotherKind(b)) throw odd();
    while (p + 8 <= b.length) {
      const id = b.toString('latin1', p, p + 4),
        size = b.readUInt32LE(p + 4),
        q = p + 8;
      // After its sound: more of what a WAV says of itself, to the end of
      // the file. Whatever isn't that counts as sound.
      if (start && (!/^[\x20-\x7e]{4}$/.test(id) || at + q + size > total)) {
        data = total - start;
        return total - at;
      }
      if (id === 'fmt ') {
        if (q + Math.min(size, 40) > b.length && !last) return p || -(q + 40);
        if (each || start) throw odd();
        let kind = b.readUInt16LE(q);
        if (kind === 0xfffe) {
          if (size < 40 || b.toString('hex', q + 26, q + 40) !== KIND_TAIL)
            throw odd();
          kind = b.readUInt16LE(q + 24);
        }
        // Whole numbers of 1 to 4 bytes or 8, floats of 4 or 8, and the
        // telephone's of 1: another size is played as something else.
        width = Math.ceil(b.readUInt16LE(q + 14) / 8);
        if (
          !{ 1: [1, 2, 3, 4, 8], 3: [4, 8], 6: [1], 7: [1] }[kind]?.includes(
            width,
          )
        )
          throw odd();
        // A sample's bytes as said twice: the fewer play for longer.
        const frame = b.readUInt16LE(q + 2) * width,
          rate = b.readUInt32LE(q + 4);
        each = rate * Math.min(frame, b.readUInt16LE(q + 12) || frame);
        if (!each || rate > 384_000 || each > 16_000_000) throw odd();
      }
      if (id === 'data') {
        if (!each || start) throw odd();
        if (!last && q + SAMPLES > b.length) return p || -(q + SAMPLES);
        if (pressed(b.subarray(q, q + SAMPLES), width)) throw odd();
        start = at + q;
        // (A stream's header leaves the size open: 0, or all ones.)
        data = size && start + size <= total ? size : total - start;
        p = q + data + (data & 1);
        continue;
      }
      other += 8 + size;
      p = q + size + (size & 1);
    }
    return p;
  };
  return {
    take: (b, last) => {
      const done = take(b, last);
      if (done > 0) at += done;
      return done;
    },
    end: () => {
      if (!start) throw odd();
      // Words and pictures take little beside the sound; more isn't words.
      if (other > 4 * 1024 * 1024 + data / 10) data += other;
      return { seconds: data / each, aside: other, most: each };
    },
  };
};

/** FLAC: what it says of itself (its tags, its picture), then its frames. */
export const flac = () => {
  let sound = null,
    frames = null,
    inside = false,
    aside = 0;
  return {
    take: afterTags(
      (b, last) => {
        let p = 0;
        if (!sound) {
          if (b.length < 42) return last ? b.length : -42;
          if (b[4] & 0x7f || b.readUIntBE(5, 3) !== 34) throw odd();
          sound = flacInfo(b, 8);
          frames = flacFrames(sound.rate);
          p = 4;
        }
        while (!inside) {
          if (p + 4 > b.length) break;
          inside = !!(b[p] & 0x80);
          p += 4 + b.readUIntBE(p + 1, 3);
        }
        aside += p;
        if (!inside || p >= b.length)
          return last ? Math.max(p, b.length) : p || -4;
        const to = frames.take(b, p, last);
        // (Where it stopped, a frame starts that ends past what's in hand.)
        if (
          to < b.length &&
          (last || (to + 32 <= b.length && !flacAt(b, to, sound.rate)))
        )
          throw odd();
        return to || -b.length * 2;
      },
      (n) => (aside += n),
    ),
    end: () => ({
      seconds: frames?.end().seconds || 0,
      aside,
      most: (sound?.plain || 0) * 1.1,
    }),
  };
};

/* ---------- Ogg ---------- */

const CRC32 = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i << 24;
  for (let k = 0; k < 8; k++)
    c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
  return c >>> 0;
});
/** Whether the Ogg page b[p, end) is what its checksum says (which counts
    its own four bytes as 0). */
function pageHolds(b, p, end) {
  let c = 0;
  for (let i = p; i < end; i++)
    c =
      ((c << 8) ^
        CRC32[(c >>> 24) ^ (i >= p + 22 && i < p + 26 ? 0 : b[i])]) >>>
      0;
  return c === b.readUInt32LE(p + 22);
}
// The longest a page is.
const PAGE = 65307;
/** Ogg: every packet of every stream in it (Opus, Vorbis or FLAC), its pages
    one after another. */
export const ogg = () => {
  const streams = new Map();
  let ms = 0,
    aside = 0,
    most = 0,
    begun = false;
  const packet = (s, b, at, end) => {
    if (s.kind === 'opus') ms += opusMs(b, at, end);
    else if (s.kind === 'vorbis') ms += at < end ? s.ms(b[at]) : 0;
    else {
      // A FLAC packet is one frame; its checksum says there's no other.
      const f = flacFrames(s.rate);
      if (!flacAt(b, at, s.rate)) return;
      f.take(b.subarray(at, end), 0, true);
      ms += f.end().seconds * 1000;
    }
  };
  /** A stream's first packets, whole, which say what it is. */
  const head = (s) => {
    const [a] = s.heads;
    if (!s.kind) {
      if (a.toString('latin1', 0, 8) === 'OpusHead')
        ((s.kind = 'opus'), (most = Math.max(most, 160_000)));
      else if (a.toString('latin1', 0, 7) === '\x01vorbis' && a.length >= 30)
        ((s.kind = 'vorbis'), (most = Math.max(most, 160_000)));
      else if (a.toString('latin1', 0, 5) === '\x7fFLAC' && a.length >= 51) {
        const info = flacInfo(a, 17);
        ((s.kind = 'flac'),
          (s.rate = info.rate),
          (most = Math.max(most, info.plain * 1.1)));
      } else throw odd();
      // (FLAC says how many follow; one that isn't a frame counts nothing.)
      s.need = s.kind === 'opus' ? 2 : s.kind === 'vorbis' ? 3 : 1;
    }
    const n = s.heads.length;
    if (
      s.kind === 'opus' &&
      n === 2 &&
      s.heads[1].toString('latin1', 0, 8) !== 'OpusTags'
    )
      throw odd();
    if (s.kind === 'vorbis' && n === 3) s.ms = vorbisMs(a, s.heads[2]);
    aside += s.heads[n - 1].length;
  };
  return {
    take: (b, last) => {
      let p = 0;
      for (;;) {
        if (p >= b.length) return p;
        if (!last && p + PAGE > b.length) return p || -PAGE * 2;
        // (After the last page, what isn't one: a tag, or padding.)
        const page =
          b.toString('latin1', p, p + 4) === 'OggS' && b[p + 4] === 0;
        if (!page || p + 27 > b.length) {
          if (
            begun &&
            last &&
            b.length - p < PAGE &&
            b.indexOf('OggS', p + 1, 'latin1') < 0
          )
            return b.length;
          throw odd();
        }
        begun = true;
        const n = b[p + 26],
          serial = b.readUInt32LE(p + 14);
        let at = p + 27 + n,
          end = at;
        for (let i = 0; i < n; i++) end += b[p + 27 + i] || 0;
        // The last page may be cut short: then nothing follows it.
        const cut = end > b.length;
        if (
          cut ? b.indexOf('OggS', p + 4, 'latin1') >= 0 : !pageHolds(b, p, end)
        )
          throw odd();
        if (b[p + 5] & 2) {
          if (streams.get(serial)?.going) throw odd();
          streams.set(serial, { heads: [], part: [], need: 1, going: false });
        }
        const s = streams.get(serial);
        // Carried on from the page before, when both say so.
        if (!s || s.going !== !!(b[p + 5] & 1)) throw odd();
        for (let i = 0, from = at; i < n && from < b.length; i++) {
          at += b[p + 27 + i];
          const whole = b[p + 27 + i] < 255;
          if (!whole && i < n - 1) continue;
          const to = Math.min(at, b.length);
          // (A packet that's part of its stream's head, or FLAC, is needed
          // whole; of another, its first bytes say how long it plays.)
          if (s.heads.length < s.need || s.kind === 'flac') {
            s.part.push(Buffer.from(b.subarray(from, to)));
            if (whole) {
              const all = Buffer.concat(s.part);
              s.part = [];
              if (s.heads.length < s.need) (s.heads.push(all), head(s));
              else packet(s, all, 0, all.length);
            }
          } else if (!s.going) packet(s, b, from, to);
          s.going = !whole;
          from = at;
        }
        p = end;
      }
    },
    end: () => ({ seconds: ms / 1000, aside, most }),
  };
};

/* ---------- WebM ---------- */

/** Where each sound laced into WebM block b[at, end) starts and ends, its
    flags at `at` - 1. */
function laces(b, at, end) {
  const how = (b[at - 1] >> 1) & 3;
  if (!how) return [[at, end]];
  const n = b[at++] + 1;
  const sizes = [];
  if (how === 2) {
    if ((end - at) % n) throw odd();
    for (let i = 0; i < n; i++) sizes.push((end - at) / n);
  } else {
    let all = 0;
    for (let i = 0; i < n - 1; i++) {
      let size = 0;
      if (how === 1) {
        do size += b[at];
        while (b[at++] === 255 && at < end);
      } else {
        const v = ebmlSize(b, at);
        if (!v) throw odd();
        at += v.n;
        // The first as it is, the others by how much they differ.
        size = i ? sizes[i - 1] + v.v - (2 ** (7 * v.n - 1) - 1) : v.v;
      }
      if (!(size >= 0)) throw odd();
      sizes.push(size);
      all += size;
    }
    if (at + all > end) throw odd();
    sizes.push(end - at - all);
  }
  return sizes.map((s) => [at, (at += s)]);
}
const HEADER = 0x1a45dfa3,
  SEGMENT = 0x18538067,
  CLUSTER = 0x1f43b675,
  INFO = 0x1549a966,
  TRACKS = 0x1654ae6b;
// What may be in what: anything else, a player looks through for the next
// cluster. (Void, 0xec, and a checksum, 0xbf, may be anywhere.)
const FILE_HOLDS = new Set([HEADER, SEGMENT, 0xec, 0xbf]);
const SEGMENT_HOLDS = new Set([
  CLUSTER,
  INFO,
  TRACKS,
  0x114d9b74,
  0x1c53bb6b,
  0x1941a469,
  0x1043a770,
  0x1254c367,
  0xec,
  0xbf,
]);
const CLUSTER_HOLDS = new Set([
  0xe7, 0x5854, 0xa7, 0xab, 0xa3, 0xa0, 0xec, 0xbf,
]);
const GROUP_HOLDS = new Set([
  0xa1, 0x75a1, 0x9b, 0xfa, 0xfb, 0xfd, 0xa4, 0x75a2, 0x8e, 0xc8, 0xec, 0xbf,
]);
const mark = (v) =>
  Buffer.from([v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]);
const MARKS = [HEADER, SEGMENT, CLUSTER, TRACKS].map(mark);
/** WebM: every block of every cluster, its sizes said or not. */
export const webm = (total) => {
  const tracks = new Map();
  // What it's inside of, from the file down: what that may hold, and where
  // it ends (Infinity: not said).
  const inside = [{ holds: FILE_HOLDS, end: total }];
  const seen = new Set();
  let at = 0,
    scale = 1e6,
    tick = 0,
    latest = 0,
    said = 0,
    group = 0,
    aside = 0;
  const uint = (b, p, n) =>
    n > 0 && n <= 8
      ? b.readUIntBE(p, Math.min(n, 6)) * (n > 6 ? 256 ** (n - 6) : 1) +
        (n > 6 ? b.readUIntBE(p + 6, n - 6) : 0)
      : 0;
  /** The elements in b[p, end), each one whole. */
  const parts = (b, p, end, each) => {
    while (p < end) {
      const id = ebmlId(b, p),
        size = id && ebmlSize(b, p + id.n);
      if (!size || p + id.n + size.n + size.v > end) throw odd();
      const from = p + id.n + size.n;
      p = from + size.v;
      each(id.v, from, size.v);
    }
  };
  /** What a track says of its plain samples: { rate, channels, depth }. */
  const plainOf = (b, at) => {
    const out = {};
    if (!at) throw odd();
    parts(b, ...at, (what, q, n) => {
      // (A rate to play it at, beside its own: the slower counts.)
      const name = {
        0xb5: 'rate',
        0x78b5: 'rate',
        0x9f: 'channels',
        0x6264: 'depth',
      }[what];
      if (!name) return;
      const v =
        name === 'rate'
          ? n === 4
            ? b.readFloatBE(q)
            : n === 8
              ? b.readDoubleBE(q)
              : 0
          : uint(b, q, n);
      if (!(v > 0) || (out[name] && name !== 'rate')) throw odd();
      out[name] = Math.min(out[name] || Infinity, v);
    });
    return out;
  };
  const track = (b, p, end) => {
    const t = { ms: 0, frames: 0, bytes: 0, codec: '' },
      once = new Set();
    let id = 0;
    parts(b, p, end, (what, from, n) => {
      // Said twice, a player could take either.
      if ([0xd7, 0x83, 0x86, 0x63a2, 0xe1].includes(what)) {
        if (once.has(what)) throw odd();
        once.add(what);
      }
      if (what === 0xd7) id = uint(b, from, n);
      if (what === 0x83) t.type = uint(b, from, n);
      if (what === 0x86)
        t.codec = b.toString('latin1', from, from + n).replace(/\0+$/, '');
      if (what === 0x63a2) t.setup = Buffer.from(b.subarray(from, from + n));
      if (what === 0xe1) t.audio = [from, from + n];
      // Its blocks pressed, or their first bytes left out (6d80); its clock
      // run at another speed (23314f); made of other tracks (e2).
      if (what === 0x6d80 || what === 0xe2) throw odd();
      if (
        what === 0x23314f &&
        !(n === 4
          ? b.readFloatBE(from) === 1
          : n === 8 && b.readDoubleBE(from) === 1)
      )
        throw odd();
    });
    if (
      (/^A_/.test(t.codec) && t.type !== 2) ||
      (/^V_/.test(t.codec) && t.type !== 1)
    )
      throw odd();
    if (t.type === 2) {
      if (/^A_OPUS/.test(t.codec)) t.each = opusMs;
      // Its three headers in one, their sizes first, as Xiph writes them.
      else if (t.codec === 'A_VORBIS' && t.setup?.[0] === 2) {
        let q = 1;
        const sizes = [0, 0].map(() => {
          let n = 0;
          while (t.setup[q] === 255) ((n += 255), q++);
          return n + t.setup[q++];
        });
        const ms = vorbisMs(
          t.setup.subarray(q, q + sizes[0]),
          t.setup.subarray(q + sizes[0] + sizes[1]),
        );
        t.each = (x, from, to) => (from < to ? ms(x[from]) : 0);
      }
      // Plain samples, as Chrome records them when it's asked to: as long as
      // the bytes they take.
      else if (t.codec === 'A_PCM/FLOAT/IEEE' || t.codec === 'A_PCM/INT/LIT') {
        const { rate = 8000, channels = 1, depth } = plainOf(b, t.audio);
        const each = rate * channels * (depth / 8);
        if (
          !(t.codec === 'A_PCM/INT/LIT' ? [8, 16, 24, 32] : [32, 64]).includes(
            depth,
          ) ||
          !(each > 0) ||
          rate > 384_000 ||
          each > 16_000_000
        )
          throw odd();
        t.most = each;
        t.each = (x, from, to) => ((to - from) * 1000) / each;
      }
    }
    if (tracks.has(id)) throw odd();
    tracks.set(id, t);
  };
  const block = (b, from, end) => {
    const of = ebmlSize(b, from),
      t = of && tracks.get(of.v);
    if (!t || from + of.n + 3 > end) throw odd();
    const first = from + of.n + 3;
    const time = tick + b.readInt16BE(from + of.n);
    latest = Math.max(latest, time);
    group = time;
    t.bytes += end - first;
    const each = laces(b, first, end);
    t.frames += each.length;
    if (t.each) for (const [x, y] of each) t.ms += t.each(b, x, y);
  };
  const take = (b, last) => {
    let p = 0;
    while (p < b.length) {
      const here = at + p;
      while (inside.length > 1 && here >= inside.at(-1).end) inside.pop();
      const id = ebmlId(b, p),
        size = id && ebmlSize(b, p + id.n);
      if (!size) {
        if (!last && p + 12 > b.length) return p || -b.length * 2;
        // (Cut short inside an element's first bytes.)
        if (last && p + 12 > b.length && inside.length > 1) return b.length;
        throw odd();
      }
      // A cluster that doesn't say where it ends goes on to the next.
      if (
        inside.at(-1).end === Infinity &&
        inside.length > 2 &&
        SEGMENT_HOLDS.has(id.v) &&
        !CLUSTER_HOLDS.has(id.v)
      )
        inside.pop();
      const { holds, end: until } = inside.at(-1);
      const from = p + id.n + size.n,
        end = at + from + size.v;
      if (!holds.has(id.v) || (end > until && until < total)) throw odd();
      if (id.v === HEADER || id.v === SEGMENT) {
        if (seen.has(id.v)) throw odd();
        seen.add(id.v);
      }
      if (id.v === SEGMENT || id.v === CLUSTER) {
        inside.push({
          holds: id.v === SEGMENT ? SEGMENT_HOLDS : CLUSTER_HOLDS,
          end,
        });
        if (id.v === CLUSTER) seen.delete(0xe7);
        p = from;
        continue;
      }
      if (size.v === Infinity) throw odd();
      if (id.v === 0xa0) {
        inside.push({ holds: GROUP_HOLDS, end });
        p = from;
        continue;
      }
      // The file's last element, cut short: nothing else starts in it.
      const cut = end > total;
      if (cut) {
        if (!last) return p || -b.length * 2;
        if (MARKS.some((m) => b.includes(m, p + 4))) throw odd();
      }
      const read = [INFO, TRACKS, 0xa3, 0xa1, 0xe7, 0x9b].includes(id.v);
      if (read && at + b.length < Math.min(total, end))
        return p || -(from + size.v);
      const to = Math.min(b.length, from + size.v);
      if (cut && id.v !== 0xa3 && id.v !== 0xa1) return b.length;
      if (id.v === INFO)
        parts(b, from, to, (what, q, n) => {
          if (what === 0x2ad7b1) scale = uint(b, q, n) || scale;
          // How long it says it is, in its own ticks.
          if (what === 0x4489)
            said =
              (n === 4 ? b.readFloatBE(q) : n === 8 ? b.readDoubleBE(q) : 0) ||
              0;
        });
      else if (id.v === TRACKS)
        parts(b, from, to, (what, q, n) => what === 0xae && track(b, q, q + n));
      else if (id.v === 0xe7) {
        // Each cluster's time once, and never back.
        const now = uint(b, from, size.v);
        if (seen.has(0xe7) || now < tick) throw odd();
        seen.add(0xe7);
        tick = now;
      } else if (id.v === 0x9b)
        latest = Math.max(latest, group + uint(b, from, size.v));
      else if (id.v === 0xa3 || id.v === 0xa1) {
        // (Cut inside its first bytes, or its laces: it doesn't play.)
        if (!cut || to >= from + 12) {
          try {
            block(b, from, to);
          } catch (e) {
            if (!cut) throw e;
          }
        }
      } else if (id.v !== 0xec) aside += to - p;
      p = from + size.v;
    }
    return p;
  };
  return {
    take: (b, last) => {
      const done = take(b, last);
      if (done > 0) at += done;
      return done;
    },
    end: () => {
      const all = [...tracks.values()],
        sounds = all.filter((t) => t.type === 2);
      const seconds = Math.max(
        (latest * scale) / 1e9,
        ((said < Infinity ? said : 0) * scale) / 1e9,
        ...sounds.map((t) => t.ms / 1000),
      );
      // Pictures that take no time to show.
      if (all.some((t) => t.type === 1 && t.frames > 60 + seconds * 1000))
        throw odd();
      const film = all.some((t) => t.type === 1);
      return {
        seconds,
        heard: sounds.every((t) => t.each),
        aside,
        film,
        most: film
          ? 100e6
          : Math.max(160_000, ...sounds.map((t) => t.most || 0)),
        sounds: sounds.map((t) => ({
          bytes: t.bytes,
          seconds,
          most: t.most || 160_000,
        })),
      };
    },
  };
};
