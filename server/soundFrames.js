/* What sound is made of, read from its bytes: the frames of MP3, AAC, AC-3
   and FLAC, the packets of Opus and Vorbis, how long each plays and where it
   ends. For counting what a stored file really holds (soundCounters.js,
   mp4Counter.js): only a file whose every byte is one of these, or something
   known around them, has a length. */
import { ADTS_RATES, frameAt } from './mediaFiles.js';
import { aacFrames } from './aacFrames.js';

/** Thrown inside a counter for a file that isn't all accounted for. */
export const odd = () =>
  Object.assign(new Error('Its length can’t be told.'), { odd: true });

/** How many frames follow one another in b[p, to), up to `most`: `read(b,
    p)` is how long the one that starts at `p` is, or 0. */
export function run(b, p, to, read, most) {
  let n = 0;
  while (n < most && p < to) {
    const length = read(b, p);
    if (!length || p + length > to) break;
    n++;
    p += length;
  }
  return n;
}

/* ---------- MPEG (MP3, MP2) and AAC in ADTS ---------- */

/** What two MPEG frames of one sound agree on, as a number. */
export const mpegLike = (f) => f.version * 1e8 + f.layer * 1e7 + f.rate;
/** Reads MPEG frames like the first one it reads, for `run`. */
export const mpegRun = () => {
  let like = 0;
  return (b, p) => {
    const f = b[p] === 0xff ? frameAt(b, p) : null;
    if (!f || (like && mpegLike(f) !== like)) return 0;
    like = mpegLike(f);
    return f.length;
  };
};
/** The ADTS frame header at `p`: { rate, index (the rate's number), type,
    length, blocks (how many AAC frames it says it holds), at, end (where they
    are), layer }, or null. */
export function adtsAt(b, p) {
  if (b[p] !== 0xff || (b[p + 1] & 0xf0) !== 0xf0 || p + 7 > b.length)
    return null;
  const index = (b[p + 2] >> 2) & 15,
    length = ((b[p + 3] & 3) << 11) | (b[p + 4] << 3) | (b[p + 5] >> 5),
    head = b[p + 1] & 1 ? 7 : 9;
  if (index > 12 || length < head) return null;
  return {
    rate: ADTS_RATES[index],
    index,
    type: (b[p + 2] >> 6) + 1,
    length,
    blocks: (b[p + 6] & 3) + 1,
    at: p + head,
    end: p + length,
    layer: b[p + 1] & 6,
  };
}
/** Whether the ADTS frame headed `f` (adtsAt's) is one for certain: what it
    holds is sound in AAC, to its last bit. */
export const surelyAdts = (b, f) =>
  f.end <= b.length &&
  aacFrames(b, f.at, f.end, f.index, f.type, true) === f.blocks;
export const adtsRun = () => {
  let like = 0;
  return (b, p) => {
    const f = adtsAt(b, p);
    if (!f || f.layer || (like && f.rate !== like)) return 0;
    like = f.rate;
    return f.length;
  };
};

/* ---------- AC-3 and E-AC-3 ---------- */

const AC3_KBPS = [
  32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 448, 512,
  576, 640,
];
/** The AC-3 or E-AC-3 frame at `p`: { length, seconds (0 for one that goes
    with the frame before) }, or null. `swap`: its bytes are the other way
    round, two by two. */
export function ac3At(b, p, swap = 0) {
  const at = (i) => b[p + (i ^ swap)];
  if (at(0) !== 0x0b || at(1) !== 0x77 || p + 8 > b.length) return null;
  const kind = at(5) >> 3,
    speed = at(4) >> 6;
  if (kind > 16) return null;
  if (kind <= 10) {
    const code = at(4) & 63;
    if (speed === 3 || code > 37) return null;
    const kbps = AC3_KBPS[code >> 1],
      rate = [48000, 44100, 32000][speed];
    const half = Math.max(kind, 8) - 8;
    const length =
      2 *
      (speed === 1
        ? Math.floor((kbps * 1000 * 96) / 44100) + (code & 1)
        : kbps * (speed ? 3 : 2));
    return { length, seconds: 1536 / (rate >> half) };
  }
  const length = 2 * ((((at(2) & 7) << 8) | at(3)) + 1);
  const second = (at(4) >> 4) & 3;
  if (speed === 3 && second === 3) return null;
  const rate =
      speed === 3
        ? [24000, 22050, 16000][second]
        : [48000, 44100, 32000][speed],
    blocks = speed === 3 ? 6 : [1, 2, 3, 6][second];
  return { length, seconds: at(2) >> 6 === 1 ? 0 : (blocks * 256) / rate };
}

/* ---------- FLAC ---------- */

const crc8 = (b, from, to) => {
  let c = 0;
  for (let i = from; i < to; i++) {
    c ^= b[i];
    for (let k = 0; k < 8; k++)
      c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : c << 1;
  }
  return c;
};
const CRC16 = Uint16Array.from({ length: 256 }, (_, i) => {
  let c = i << 8;
  for (let k = 0; k < 8; k++) c = c & 0x8000 ? (c << 1) ^ 0x8005 : c << 1;
  return c;
});
const FLAC_RATES = [
  0, 88200, 176400, 192000, 8000, 16000, 22050, 24000, 32000, 44100, 48000,
  96000,
];
/** The FLAC frame that starts at `p`: { rate, seconds }, or null when none
    does (its header carries a checksum). `rate`: the stream's own, for a
    frame that leaves it out. */
export function flacAt(b, p, rate) {
  if (b[p] !== 0xff || (b[p + 1] & 0xfe) !== 0xf8 || p + 6 > b.length)
    return null;
  const size = b[p + 2] >> 4,
    speed = b[p + 2] & 15;
  if (
    !size ||
    speed === 15 ||
    b[p + 3] >> 4 > 10 ||
    ((b[p + 3] >> 1) & 7) === 3 ||
    b[p + 3] & 1
  )
    return null;
  // Its number, written as UTF-8 writes a letter's.
  let q = p + 4;
  const first = b[q];
  if (first & 0x80) {
    let n = 0;
    while (n < 8 && first & (0x80 >> n)) n++;
    if (n < 2 || n > 7) return null;
    for (let i = 1; i < n; i++) if ((b[q + i] & 0xc0) !== 0x80) return null;
    q += n;
  } else q++;
  if (q + 5 > b.length) return null;
  let samples =
    size === 1
      ? 192
      : size < 6
        ? 576 << (size - 2)
        : size > 7
          ? 256 << (size - 8)
          : 0;
  if (size === 6) samples = b[q++] + 1;
  if (size === 7) ((samples = b.readUInt16BE(q) + 1), (q += 2));
  let hz = FLAC_RATES[speed] || rate;
  if (speed === 12) hz = b[q++] * 1000;
  if (speed === 13) ((hz = b.readUInt16BE(q)), (q += 2));
  if (speed === 14) ((hz = b.readUInt16BE(q) * 10), (q += 2));
  return hz > 0 && crc8(b, p, q) === b[q]
    ? { rate: hz, seconds: samples / hz }
    : null;
}
/** FLAC's own account of its sound, `at` in its first block: its rate and
    the bytes a second it takes with nothing pressed. */
export function flacInfo(b, at) {
  const rate = (b[at + 10] << 12) | (b[at + 11] << 4) | (b[at + 12] >> 4),
    channels = ((b[at + 12] >> 1) & 7) + 1,
    depth = (((b[at + 12] & 1) << 4) | (b[at + 13] >> 4)) + 1;
  if (!rate) throw odd();
  return { rate, plain: rate * channels * Math.ceil(depth / 8) };
}
/** The frames of one FLAC sound, one after another: each ends where its
    checksum says so and the next begins. `take(b, p, last)`: how far into
    `b` it got, from `p`, where a frame starts. */
export function flacFrames(rate) {
  // The largest one: 65,535 samples of 8 channels of 32 bits, and some.
  const MOST = 65535 * 32 + 4096;
  let seconds = 0,
    strays = 0,
    bytes = 0;
  const at = (b, p) => {
    const f = flacAt(b, p, rate);
    if (f && f.rate !== rate) throw odd();
    return f;
  };
  return {
    take(b, p, last) {
      for (;;) {
        if (!last && p + 32 > b.length) return p;
        const f = at(b, p);
        if (!f) return p;
        const most = Math.min(b.length, p + MOST);
        let crc = 0,
          end = 0,
          // Frames that start inside this one, and what they'd play.
          n = 0,
          more = 0;
        for (let q = p; q < most; q++) {
          if (b[q] === 0xff && q > p && (last || q + 32 <= b.length)) {
            const g = flacAt(b, q, rate);
            if (g) {
              if (!crc) {
                end = q;
                break;
              }
              n++;
              more += g.seconds;
            }
          }
          crc = ((crc << 8) & 0xffff) ^ CRC16[(crc >> 8) ^ b[q]];
        }
        if (!end) {
          if (!last && most === b.length) return p;
          // The last: whole, cut short, or with a tag after it, whatever
          // starts like a frame in there counted. One that's broken, with
          // more after it, isn't a file to be priced by.
          if (most < b.length) throw odd();
          return ((seconds += f.seconds + more), b.length);
        }
        ((seconds += f.seconds + more), (strays += n), (bytes += end - p));
        // (By chance, one in some 20 million bytes.)
        if (strays > 3 + bytes / 2e6) throw odd();
        p = end;
      }
    },
    end: () => ({ seconds }),
  };
}

/* ---------- Opus and Vorbis ---------- */

// An Opus packet's length, by its first byte (RFC 6716, 3.1).
const OPUS_MS = [
  10, 20, 40, 60, 10, 20, 40, 60, 10, 20, 40, 60, 10, 20, 10, 20, 2.5, 5, 10,
  20, 2.5, 5, 10, 20, 2.5, 5, 10, 20, 2.5, 5, 10, 20,
];
export const opusMs = (b, p, end) => {
  if (p >= end) return 0;
  const n = [1, 2, 2, p + 1 < end ? b[p + 1] & 0x3f : 0][b[p] & 3];
  return OPUS_MS[b[p] >> 3] * n;
};
/** A Vorbis sound's packets: `ms(first)` how long the packet starting with
    byte `first` plays, from its first header (`id`, its rate and two block
    sizes) and its third (`setup`, which says which of its modes use the long
    block, after all its codebooks: read from its start, as a player does). */
export function vorbisMs(id, setup) {
  const rate = id.readUInt32LE(12),
    channels = id[11],
    short = 1 << (id[28] & 15),
    long = 1 << (id[28] >> 4);
  if (
    !rate ||
    !channels ||
    long < short ||
    setup.toString('latin1', 0, 7) !== '\x05vorbis'
  )
    throw odd();
  let at = 7 * 8;
  const end = setup.length * 8;
  const bits = (n) => {
    if (at + n > end) throw odd();
    let v = 0;
    for (let i = 0; i < n; i++, at++)
      v += ((setup[at >> 3] >> (at & 7)) & 1) * 2 ** i;
    return v;
  };
  const log = (v) => (v > 0 ? 32 - Math.clz32(v) : 0);
  const times = (n, each) => {
    for (let i = 0; i < n; i++) each(i);
  };
  // Its codebooks.
  times(bits(8) + 1, () => {
    if (bits(24) !== 0x564342) throw odd();
    const dimensions = bits(16),
      entries = bits(24);
    if (bits(1)) {
      bits(5);
      for (let n = 0; n < entries; ) n += bits(log(entries - n));
    } else {
      const sparse = bits(1);
      times(entries, () => (!sparse || bits(1)) && bits(5));
    }
    const lookup = bits(4);
    if (lookup > 2) throw odd();
    if (lookup) {
      (bits(32), bits(32));
      const each = bits(4) + 1;
      bits(1);
      let values = entries * dimensions;
      if (lookup === 1) {
        // The most that, to the power of its dimensions, still fits.
        values = Math.floor(entries ** (1 / Math.max(1, dimensions))) + 1;
        while (values > 0 && values ** dimensions > entries) values--;
      }
      if (at + values * each > end) throw odd();
      at += values * each;
    }
  });
  times(bits(6) + 1, () => bits(16));
  // Its floors, residues, mappings, and then its modes.
  times(bits(6) + 1, () => {
    if (!bits(16)) {
      (bits(8), bits(16), bits(16), bits(6), bits(8));
      return times(bits(4) + 1, () => bits(8));
    }
    const parts = [],
      sizes = [];
    times(bits(5), () => parts.push(bits(4)));
    times(Math.max(-1, ...parts) + 1, (c) => {
      sizes[c] = bits(3) + 1;
      const within = bits(2);
      if (within) bits(8);
      times(1 << within, () => bits(8));
    });
    bits(2);
    const range = bits(4);
    for (const c of parts) times(sizes[c], () => bits(range));
  });
  times(bits(6) + 1, () => {
    (bits(16), bits(24), bits(24), bits(24));
    const kinds = bits(6) + 1,
      passes = [];
    bits(8);
    times(kinds, () => {
      const low = bits(3);
      passes.push(low + (bits(1) ? bits(5) * 8 : 0));
    });
    for (const p of passes) times(8, (i) => p & (1 << i) && bits(8));
  });
  times(bits(6) + 1, () => {
    bits(16);
    const maps = bits(1) ? bits(4) + 1 : 1;
    if (bits(1))
      times(
        bits(8) + 1,
        () => (bits(log(channels - 1)), bits(log(channels - 1))),
      );
    bits(2);
    if (maps > 1) times(channels, () => bits(4));
    times(maps, () => (bits(8), bits(8), bits(8)));
  });
  const longs = [];
  times(bits(6) + 1, () => {
    longs.push(bits(1));
    (bits(16), bits(16), bits(8));
  });
  const mask = longs.length > 1 ? (1 << log(longs.length - 1)) - 1 : 0;
  let before = 0;
  return (first) => {
    if (first & 1) return 0;
    const now = longs[(first >> 1) & mask] !== 0 ? long : short;
    const was = before || now;
    before = now;
    return ((was + now) / 4 / rate) * 1000;
  };
}

/* ---------- A file that's another kind too ---------- */

/* Players go by what they find near a file's start, not by its first bytes
   alone: ffmpeg takes a NUT, an MXF, an NSV or a TiVo recording from the
   middle of a WAV or an MP3, and an MPEG program from between an MP3's
   frames. The kind counted is then not the one that's played. */
const LOOK = 1024 * 1024;
const hex = (s) => Buffer.from(s, 'hex');
const ELSE = [
  hex('4e4d7a561f5f04ad'),
  hex('060e2b34020501010d0102010102'),
  hex('f5467abd00000002'),
];
/** How many times `mark` is in `b`, where `ok(p)` says so, up to `most`. */
function times(b, mark, most, ok = () => true) {
  let n = 0;
  for (
    let p = b.indexOf(mark);
    p >= 0 && n < most;
    p = b.indexOf(mark, p + mark.length)
  )
    if (ok(p)) n++;
  return n;
}
/** Whether another kind of file starts inside `b`, a file's first bytes. */
export function anotherKind(b) {
  const a = b.subarray(0, LOOK);
  return (
    ELSE.some((x) => a.includes(x)) ||
    // (Four bytes alone say it only at the very start: they turn up in one
    // MP3 in four thousand.)
    a.toString('latin1', 0, 4) === 'NSVf' ||
    times(a, Buffer.from('NSVs'), 1, (p) =>
      /^[\x20-\x7e]{8}$/.test(a.toString('latin1', p + 4, p + 12)),
    ) > 0 ||
    times(
      a,
      hex('000001ba'),
      2,
      (p) => (a[p + 4] & 0xc4) === 0x44 || (a[p + 4] & 0xf1) === 0x21,
    ) > 1
  );
}
/** Whether an MPEG transport stream runs through `b`: its packets are 188
    bytes (192 or 204 with more around them), each starts with 0x47, and
    some say a piece of sound starts in them. */
export function transport(b) {
  const a = b.subarray(0, LOOK);
  for (const size of [188, 192, 204])
    for (
      let p = a.indexOf(0x47);
      p >= 0 && p + size * 8 <= a.length;
      p = a.indexOf(0x47, p + 1)
    ) {
      // (Part of one that was looked at from its start: each is, once.)
      if (a[p - size] === 0x47) continue;
      let n = 1;
      while (n < 8 && a[p + n * size] === 0x47) n++;
      if (n < 8) continue;
      for (let i = p; i < a.length && a[i] === 0x47; i += size)
        if (
          a[i + 1] & 0x40 &&
          a.subarray(i + 4, i + size).includes(hex('000001'))
        )
          return true;
    }
  return false;
}
/** Whether plain samples `b` (a WAV's first, `width` bytes each) are a sound
    of another kind, pressed: a WAV says "samples" of a DTS or Dolby disc's
    sound, and players look for it, as they do for MP3 and AAC in 16-bit
    ones. They take it for that when it starts with a few frames in a row
    (after silence too), or holds a long run of them, so that's what's looked
    for: a few in a row somewhere are in plenty of plain recordings. */
export function pressed(b, width = 2) {
  const to = b.length;
  // A disc's sound as it goes down a cable (IEC 61937 and SMPTE 337).
  if (
    ['72f81f4e', 'f8724e1f', '72f8961f4ea5', '20876ff0e154'].some(
      (x) => times(b, hex(x), 2) > 1,
    )
  )
    return true;
  if (width !== 2) return false;
  const loas = () => (x, p) =>
    x[p] === 0x56 && (x[p + 1] & 0xe0) === 0xe0
      ? (((x[p + 1] & 0x1f) << 8) | x[p + 2]) + 3
      : 0;
  const dolby = (swap) => () => (x, p) => ac3At(x, p, swap)?.length || 0;
  let first = 0;
  while (first < to && !b[first]) first++;
  const RUN = 50;
  for (const [mark, read] of [
    ['ff', mpegRun],
    ['ff', adtsRun],
    ['56', loas],
    ['0b77', dolby(0)],
    ['770b', dolby(1)],
  ]) {
    if (run(b, 0, to, read(), 3) === 3 || run(b, first, to, read(), 3) === 3)
      return true;
    const start = hex(mark);
    for (let p = b.indexOf(start); p >= 0; p = b.indexOf(start, p + 1))
      if (run(b, p, to, read(), RUN) === RUN) return true;
  }
  // DTS, in its four ways of being written, each with what follows its mark:
  // the mark alone is what a quiet recording's 31, -24, 7 says when it's
  // read a byte off, so only where a sample starts. And TrueHD.
  const dts = (mark, ok) =>
    times(b, hex(mark), 3, (p) => p % 2 === 0 && ok(p)) > 2;
  return (
    dts('7ffe8001', (p) => (b[p + 4] & 0xfc) === 0xfc) ||
    dts('fe7f0180', (p) => (b[p + 5] & 0xfc) === 0xfc) ||
    dts('1fffe80007', (p) => b[p + 5] >= 0xf0) ||
    dts('ff1f00e8', (p) => b[p + 5] === 7 && b[p + 4] >= 0xf0) ||
    dts('64582025', () => true) ||
    dts('58642520', () => true) ||
    ['f8726fba', 'f8726fbb'].some((x) => times(b, hex(x), 2) > 1)
  );
}
