/* How long an MP4, M4A or MOV plays: what its index says of each track and
   its fragments, and what its sound's packets really hold. A counter as
   soundCounters.js's are, for realLength.js, which says why. */
import { ADTS_RATES, boxes, frameAt } from './mediaFiles.js';
import { aacFrames } from './aacFrames.js';
import {
  ac3At,
  flacAt,
  flacFrames,
  flacInfo,
  odd,
  opusMs,
} from './soundFrames.js';

// More packets than this isn't a recording: 14 hours of 10 ms ones.
const PACKETS_MAX = 5_000_000;

/* ---------- Its boxes ---------- */

// What may be in what. Players take a track, or a table, from wherever they
// come on it (inside a film's notes, beside its index), so each has its one
// place, and in anything that isn't here none may hide.
const HOLDS = {
  moov: ['mvhd', 'trak', 'mvex', 'iods'],
  trak: ['tkhd', 'mdia', 'edts', 'tref'],
  mdia: ['mdhd', 'hdlr', 'minf'],
  minf: [
    'vmhd',
    'smhd',
    'nmhd',
    'sthd',
    'hmhd',
    'gmhd',
    'hdlr',
    'dinf',
    'stbl',
  ],
  stbl: [
    'stsd',
    'stts',
    'ctts',
    'stsc',
    'stsz',
    'stz2',
    'stco',
    'co64',
    'cslg',
    'stss',
    'stps',
    'sdtp',
    'sgpd',
    'sbgp',
    'subs',
    'saiz',
    'saio',
  ],
  edts: ['elst'],
  mvex: ['mehd', 'trex', 'trep'],
  moof: ['mfhd', 'traf'],
  traf: [
    'tfhd',
    'tfdt',
    'trun',
    'sbgp',
    'sgpd',
    'subs',
    'saiz',
    'saio',
    'senc',
    'sdtp',
  ],
};
// Those of them that hold none, whatever a player looks for in there.
const HOLLOW = [
  'mvhd',
  'iods',
  'tkhd',
  'tref',
  'mdhd',
  'hdlr',
  'vmhd',
  'smhd',
  'nmhd',
  'sthd',
  'hmhd',
  'gmhd',
  'dinf',
  'mehd',
  'trep',
  'mfhd',
  'tfhd',
  'tfdt',
];
const MANY = [
  'trak',
  'traf',
  'trun',
  'trex',
  'sgpd',
  'sbgp',
  'subs',
  'saiz',
  'saio',
  'sdtp',
];
const HIDE = [
  'moov',
  'trak',
  'mdia',
  'minf',
  'stbl',
  'stsd',
  'stts',
  'ctts',
  'stsc',
  'stsz',
  'stz2',
  'stco',
  'co64',
  'edts',
  'elst',
  'mdhd',
  'mvhd',
  'tkhd',
  'mvex',
  'trex',
  'moof',
  'traf',
  'tfhd',
  'tfdt',
  'trun',
  'cmov',
  'rmra',
].map((x) => Buffer.from(x));
/** Throws when b[from, to) has one of the index's own boxes in it. */
function plain(b, from, to) {
  if (to - from < 8) return;
  const a = b.subarray(from, to);
  for (const name of HIDE)
    for (let p = a.indexOf(name); p >= 0; p = a.indexOf(name, p + 4)) {
      const size = p >= 4 ? a.readUInt32BE(p - 4) : 0;
      if (size === 1 || (size >= 8 && p - 4 + size <= a.length)) throw odd();
    }
}
/** The boxes of `type` box `box`, by their types: each one where it belongs,
    and one of each but for those there are many of. (Players skip what says
    it's free, where an editor may have left an older index.) */
function inside(b, box, type) {
  const out = {};
  let to = box.at;
  for (const x of boxes(b, box.at, box.end)) {
    if (HOLDS[type].includes(x.type)) {
      if (out[x.type] && !MANY.includes(x.type)) throw odd();
      if (HOLLOW.includes(x.type)) plain(b, x.at, x.end);
      (out[x.type] = out[x.type] || []).push(x);
    } else if (x.type !== 'free' && x.type !== 'skip') plain(b, x.at, x.end);
    to = x.end;
  }
  plain(b, to, box.end);
  return { all: (name) => out[name] || [], one: (name) => out[name]?.[0] };
}
const number = (b, at, long) =>
  long ? Number(b.readBigUInt64BE(at)) : b.readUInt32BE(at);
/** How many entries of `size` bytes table `box` says it has, `head` bytes in:
    a table that ends before they do is read on past its end. */
function rows(b, box, size, head = 8) {
  const n = b.readUInt32BE(box.at + head - 4);
  if (box.at + head + n * size > box.end) throw odd();
  return n;
}
/** A box's timescale and length (mvhd and mdhd alike): [scale, units]. */
const timeOf = (b, box) => {
  if (!box) throw odd();
  const long = b[box.at] === 1;
  const units = number(b, box.at + (long ? 24 : 16), long);
  return [
    b.readUInt32BE(box.at + (long ? 20 : 12)),
    units >= (long ? 2 ** 63 : 0xffffffff) ? 0 : units,
  ];
};

/* ---------- Its sounds ---------- */

// Plain samples, by the bytes one takes (0: as many as its entry says).
const PCM = {
  sowt: 0,
  twos: 0,
  'raw ': 0,
  NONE: 0,
  in24: 3,
  in32: 4,
  fl32: 4,
  fl64: 8,
  lpcm: 0,
  ipcm: 0,
  fpcm: 0,
  ulaw: 1,
  alaw: 1,
};
/** What the decoder of an 'mp4a' sound is told, from its descriptors (esds)
    in b[at, end): { kind (what sort of sound), type, index, rate, each }. */
function told(b, at, end) {
  let p = at;
  // One in another: the stream's, its decoder's, and what that is told.
  const open = (tag) => {
    if (b[p++] !== tag) return false;
    while (p < end && b[p] & 0x80) p++;
    p++;
    return p < end;
  };
  if (!open(3)) throw odd();
  const flags = b[p + 2];
  p += 3 + (flags & 0x80 ? 2 : 0) + (flags & 0x20 ? 2 : 0);
  if (flags & 0x40 || !open(4)) throw odd();
  const kind = b[p];
  p += 13;
  if (kind === 0x69 || kind === 0x6b) return { kind: 'mp3' };
  if (![0x40, 0x66, 0x67, 0x68].includes(kind)) return { kind: '' };
  if (!open(5)) return { kind: 'aac' };
  let k = 0;
  const bits = (n) => {
    let v = 0;
    while (n--) ((v = v * 2 + ((b[p + (k >> 3)] >> (7 - (k & 7))) & 1)), k++);
    return v;
  };
  const typeOf = () => {
    const t = bits(5);
    return t === 31 ? 32 + bits(6) : t;
  };
  const rateOf = () => {
    const index = bits(4);
    // (A rate written out, or one of the three with no meaning.)
    if (index > 12) throw odd();
    return index;
  };
  let type = typeOf(),
    index = rateOf();
  bits(4);
  // (HE-AAC says its doubled rate, then what's under it.)
  if (type === 5 || type === 29) {
    rateOf();
    type = typeOf();
  }
  const rate = ADTS_RATES[index];
  // LC and its like: 1,024 samples (960 is digital radio's, never a file's).
  if ([1, 2, 4].includes(type)) {
    if (bits(1)) throw odd();
    return { kind: 'aac', type, index, rate, each: 1024 };
  }
  // The low delay ones: half that.
  if (type === 23 || type === 39)
    return { kind: 'low', rate, each: bits(1) ? 480 : 512 };
  // xHE-AAC says its own rate, and how long a frame is.
  if (type === 42) {
    const own = bits(5),
      hz = own === 31 ? bits(24) : ADTS_RATES[own] || 0,
      each = [768, 1024, 2048, 2048, 4096][bits(3)];
    if (!each) throw odd();
    return { kind: 'low', rate: Math.min(rate, hz || rate), each };
  }
  return { kind: '' };
}
/** Sound entry b[entry, end): { codec, rate (its samples a second), each (how
    many a packet holds, 0 when that isn't known), most (bytes a second, at
    the most), ms(b, from, to) (how long the packet there really plays, NaN
    when it isn't that sound), pcm (the bytes of one plain sample, all its
    channels') }. */
function soundEntry(b, entry, end) {
  const codec = b.toString('latin1', entry + 4, entry + 8);
  plain(b, entry + 8, end);
  // (QuickTime's second version of it says the rate as a float.)
  const v2 = b.readUInt16BE(entry + 16) === 2 && entry + 72 <= end;
  const said =
    (entry + 36 <= end &&
      (v2 ? b.readDoubleBE(entry + 40) : b.readUInt32BE(entry + 32) / 65536)) ||
    0;
  const channels = v2 ? b.readUInt32BE(entry + 48) : b.readUInt16BE(entry + 24);
  /** Its one box of `type`, wherever it is in there, or -1. */
  const box = (type) => {
    const at = b.subarray(entry + 8, end).indexOf(type, 0, 'latin1');
    if (
      at >= 0 &&
      b.subarray(entry + 12 + at, end).indexOf(type, 0, 'latin1') >= 0 &&
      type === 'esds'
    )
      throw odd();
    return at < 0 ? -1 : entry + 12 + at;
  };
  if (codec in PCM) {
    let depth = v2 ? b.readUInt32BE(entry + 56) : b.readUInt16BE(entry + 26);
    const own = box('pcmC');
    if (own >= 0) depth = b[own + 5];
    const pcm = channels * (PCM[codec] || Math.ceil(depth / 8));
    // (Samples that come packed, so many to so many bytes, aren't plain.)
    if (
      !pcm ||
      said > 384_000 ||
      (b.readUInt16BE(entry + 16) === 1 && b.readUInt32BE(entry + 36) > 1)
    )
      throw odd();
    return { codec, rate: said, each: 1, pcm, most: said * pcm };
  }
  // Every packet of these says how long it plays (browsers with no AAC of
  // their own put Opus in an MP4).
  if (codec === 'Opus')
    return { codec, rate: 48000, each: 0, most: 160_000, ms: opusMs };
  if (codec === 'ac-3' || codec === 'ec-3')
    return { codec, rate: said, each: 1536, most: 800_000, ms: walk(ac3At) };
  if (codec === 'fLaC') {
    const at = box('dfLa');
    if (at < 0) throw odd();
    const info = flacInfo(b, at + 8);
    return {
      codec,
      rate: Math.min(said || Infinity, info.rate),
      each: b.readUInt16BE(at + 10),
      most: info.plain * 1.1,
      ms: (x, from, to) => {
        if (!flacAt(x, from, info.rate)) return NaN;
        const f = flacFrames(info.rate);
        f.take(x.subarray(from, to), 0, true);
        return f.end().seconds * 1000;
      },
    };
  }
  if (codec === 'alac') {
    // What its decoder is told: how long a frame is, and its rate.
    const at = b.subarray(entry + 36, end).indexOf('alac', 0, 'latin1');
    const p = entry + 36 + at + 8;
    const each = at < 0 ? 4096 : b.readUInt32BE(p),
      rate = at < 0 ? said : b.readUInt32BE(p + 20);
    if (!each || each > 65536) throw odd();
    return {
      codec,
      rate: Math.min(said || Infinity, rate || Infinity),
      each,
      most: 16_000_000,
    };
  }
  const mpeg = {
    each: said && said < 32000 ? 576 : 1152,
    most: 56_000,
    ms: walk((x, p) =>
      x[p] === 0xff
        ? ((f) => f && { length: f.length, seconds: f.samples / f.rate })(
            frameAt(x, p),
          )
        : null,
    ),
  };
  if (codec === '.mp3') return { codec, rate: said, ...mpeg };
  // Apple's spatial sound, which comes beside the plain one it's played as.
  if (codec === 'apac') return { codec, rate: said, each: 1024, most: 800_000 };
  if (codec !== 'mp4a') return { codec, rate: said, each: 0, most: Infinity };
  const at = box('esds');
  const d = at < 0 ? { kind: 'aac' } : told(b, at + 4, end);
  if (d.kind === 'mp3') return { codec, rate: said, ...mpeg };
  if (!d.kind) return { codec, rate: said, each: 0, most: Infinity };
  // (Its decoder goes by what it's told, and an entry has no room for 96 kHz:
  // it says 48 there.)
  const rate = d.rate || said,
    each = d.each || 1024;
  // (Not told: plain AAC at the rate its entry says.)
  const index = d.index ?? ADTS_RATES.indexOf(said),
    own = ADTS_RATES[index];
  return {
    codec,
    rate,
    each,
    most: 250_000,
    ms:
      d.kind === 'aac'
        ? (x, from, to) => {
            const n = aacFrames(x, from, to, index, d.type || 2);
            return n && n !== Infinity ? (n * 1024000) / own : NaN;
          }
        : undefined,
  };
}
/** How long the frames `read` finds one after another in a packet play. */
const walk = (read) => (b, from, to) => {
  let ms = 0;
  for (let p = from; p < to; ) {
    const f = read(b, p);
    if (!f || p + f.length > to) return NaN;
    ms += f.seconds * 1000;
    p += f.length;
  }
  return ms;
};
/** Where each packet of the sound whose table is `stbl` starts in its file,
    and its size: its chunks' places, and how many each holds. */
function packetsOf(b, stbl, count) {
  const stsz = stbl.one('stsz'),
    stsc = stbl.one('stsc'),
    far = stbl.one('co64'),
    stco = stbl.one('stco');
  const places = [],
    sizes = [];
  if (!count) return { places, sizes };
  if (!stsz || !stsc || !stco === !far || count > PACKETS_MAX) throw odd();
  const same = b.readUInt32BE(stsz.at + 4),
    at = (far || stco).at,
    chunks = rows(b, far || stco, far ? 8 : 4),
    runs = rows(b, stsc, 12);
  for (let c = 0, r = 0; c < chunks && places.length < count; c++) {
    while (r + 1 < runs && b.readUInt32BE(stsc.at + 8 + (r + 1) * 12) <= c + 1)
      r++;
    let p = number(b, at + 8 + c * (far ? 8 : 4), !!far);
    for (
      let i = b.readUInt32BE(stsc.at + 12 + r * 12);
      i > 0 && places.length < count;
      i--
    ) {
      const size = same || b.readUInt32BE(stsz.at + 12 + places.length * 4);
      places.push(p);
      sizes.push(size);
      p += size;
    }
  }
  // (Packets in no chunk aren't anywhere.)
  if (places.length < count) throw odd();
  return { places, sizes };
}

/* ---------- Its index and fragments ---------- */

// Codes that are only ever words, places and times, and those that only sound
// is written in: a player goes by the code, whatever its track says it is.
const DATA =
  /^(tmcd|mebx|meta|metx|mett|urim|text|tx3g|wvtt|stpp|sbtt|c608|c708|gpmd|fdsc|camm|djmd|dbgi|rtmd|CTMD|rtp |srtp)$/;
const SOUND =
  /^(mp4a|alac|fLaC|Opus|[ae]c-[34]|\.mp3|sowt|twos|raw |in24|in32|fl32|fl64|lpcm|[if]pcm|[ua]law|samr|sawb|ima4|MAC[36]|QDM[2C]|agsm|dts[cehlx-]|mlpa|enca|apac|ms..|m1a )$/s;
/** From when to when a track's samples are shown: `add(count, each, off)`,
    `count` more of them, `each` units long, shown `off` after their turn. */
const shown = () => {
  let at = 0,
    first = Infinity,
    last = 0;
  return {
    move: (to) => (at = to),
    add(count, each, off) {
      if (!count) return;
      first = Math.min(first, at + off);
      at += count * each;
      last = Math.max(last, at + off);
    },
    // `from`: the time it's said to start at.
    units: (from = 0) => (first < Infinity ? last - Math.min(first, from) : 0),
  };
};
/** The tracks in index `moov`, by their number, and the film's own length:
    { tracks, seconds }. */
function indexOf(b, moov) {
  const film = inside(b, moov, 'moov');
  const [scale, units] = timeOf(b, film.one('mvhd'));
  const tracks = new Map();
  for (const x of film.all('trak')) {
    const trak = inside(b, x, 'trak');
    const tkhd = trak.one('tkhd'),
      mdiaBox = trak.one('mdia');
    if (!tkhd || !mdiaBox) throw odd();
    const mdia = inside(b, mdiaBox, 'mdia');
    const hdlr = mdia.one('hdlr'),
      minfBox = mdia.one('minf');
    if (!hdlr || !minfBox) throw odd();
    const kind = b.toString('latin1', hdlr.at + 8, hdlr.at + 12);
    if (kind === 'm1a ') throw odd();
    const minf = inside(b, minfBox, 'minf');
    if (!minf.one('stbl')) throw odd();
    const stbl = inside(b, minf.one('stbl'), 'stbl');
    // (QuickTime's second handler says where its data is, never what it is.)
    const other = minf.one('hdlr');
    if (
      other &&
      /^(soun|vide|m1a )$/.test(
        b.toString('latin1', other.at + 8, other.at + 12),
      )
    )
      throw odd();
    const stsz = stbl.one('stsz'),
      stsd = stbl.one('stsd'),
      stts = stbl.one('stts'),
      ctts = stbl.one('ctts');
    if (stbl.one('stz2') || !stsd) throw odd();
    let count = 0,
      bytes = 0;
    if (stsz) {
      const same = b.readUInt32BE(stsz.at + 4);
      count = same ? b.readUInt32BE(stsz.at + 8) : rows(b, stsz, 4, 12);
      bytes = same * count;
      for (let i = 0; !same && i < count; i++)
        bytes += b.readUInt32BE(stsz.at + 12 + i * 4);
    }
    const t = {
      kind,
      codec: '',
      count,
      bytes,
      units: 0,
      ends: 0,
      edits: 0,
      open: 0,
      shown: shown(),
    };
    let entry = stsd.at + 8;
    for (
      let i = 0;
      i < Math.min(64, b.readUInt32BE(stsd.at + 4)) && entry + 8 <= stsd.end;
      i++
    ) {
      const end = entry + b.readUInt32BE(entry);
      if (end <= entry + 8 || end > stsd.end) throw odd();
      const codec = b.toString('latin1', entry + 4, entry + 8);
      if (i && codec !== t.codec) throw odd();
      if (kind === 'soun') {
        // Written in more ways than one, each as the first: the slowest.
        const e = soundEntry(b, entry, end);
        if (i && e.ms && (e.rate !== t.rate || e.each !== t.each)) throw odd();
        if (i && e.pcm !== t.pcm) throw odd();
        Object.assign(
          t,
          i
            ? { rate: Math.min(t.rate, e.rate), each: Math.max(t.each, e.each) }
            : e,
        );
      } else {
        t.codec = codec;
        if (SOUND.test(codec)) throw odd();
        plain(b, entry + 8, end);
      }
      entry = end;
    }
    const [own, long] = timeOf(b, mdia.one('mdhd'));
    const plays = !DATA.test(t.codec);
    if (!own && plays) throw odd();
    ((t.scale = own), (t.plays = plays));
    // Its samples' lengths, and how much later than its turn each is shown.
    let listed = 0,
      last = 0,
      lines = 0,
      o = 0,
      left = 0,
      off = 0;
    const offs = ctts ? rows(b, ctts, 8) : 0;
    const show = (n) => {
      while (n > 0) {
        while (!left && o < offs)
          ((left = b.readUInt32BE(ctts.at + 8 + o * 8)),
            (off = b.readInt32BE(ctts.at + 12 + o * 8)),
            o++);
        const some = left ? Math.min(n, left) : n;
        t.shown.add(some, last, left ? off : 0);
        if (left) left -= some;
        n -= some;
      }
    };
    if (stts) lines = rows(b, stts, 8);
    for (let i = 0; i < lines; i++) {
      const some = b.readUInt32BE(stts.at + 8 + i * 8);
      last = b.readUInt32BE(stts.at + 12 + i * 8);
      listed += some;
      t.units += some * last;
      if (plays) show(some);
    }
    // (Samples of a length of 1 are plain ones: of a pressed sound, a player
    // would take its packets from other places than its table says.)
    if (kind === 'soun' && !t.pcm && lines === 1 && last === 1) throw odd();
    // Samples its times leave out last as long as the one before.
    if (count > listed) {
      t.units += (count - listed) * last;
      if (plays) show(count - listed);
    }
    if (kind === 'soun') t.packets = () => packetsOf(b, stbl, count);
    t.count = Math.max(count, listed);
    t.units = Math.max(t.units, long);
    // Its edit list says which stretches play, in the film's own time, and
    // may play one over and over.
    const edts = trak.one('edts'),
      elst = edts && inside(b, edts, 'edts').one('elst');
    if (elst) {
      if (!scale) throw odd();
      const wide = b[elst.at] === 1,
        size = wide ? 20 : 12;
      for (
        let i = 0, n = rows(b, elst, size), p = elst.at + 8;
        i < n;
        i++, p += size
      ) {
        const plays = number(b, p, wide) / scale,
          place = wide ? Number(b.readBigInt64BE(p + 8)) : b.readInt32BE(p + 4);
        t.edits += plays;
        // (One with no length plays its track to the end, once that's known;
        // one from -1 shows nothing for as long as it says.)
        if (!plays && place >= 0) t.open++;
        if (place >= 0 && t.from == null) t.from = place;
      }
    }
    const id = b.readUInt32BE(tkhd.at + (b[tkhd.at] === 1 ? 20 : 12));
    if (tracks.has(id)) throw odd();
    tracks.set(id, t);
  }
  const mvex = film.one('mvex');
  for (const trex of mvex ? inside(b, mvex, 'mvex').all('trex') : []) {
    const t = tracks.get(b.readUInt32BE(trex.at + 4));
    if (!t || t.usual != null) throw odd();
    ((t.usual = b.readUInt32BE(trex.at + 12)),
      (t.usualSize = b.readUInt32BE(trex.at + 16)));
  }
  return { tracks, seconds: scale ? units / scale : 0 };
}
/** Fragment `moof`'s samples, added to `tracks`; `from`: where in the file
    it starts. */
function addFragment(b, moof, tracks, from = 0) {
  // Where data is counted from, when its track doesn't say.
  let next = from;
  for (const x of inside(b, moof, 'moof').all('traf')) {
    const traf = inside(b, x, 'traf');
    const tfhd = traf.one('tfhd'),
      tfdt = traf.one('tfdt');
    const t = tfhd && tracks.get(b.readUInt32BE(tfhd.at + 4));
    if (!t) throw odd();
    const flags = b.readUIntBE(tfhd.at + 1, 3);
    const q = tfhd.at + 8 + (flags & 0x1 ? 8 : 0) + (flags & 0x2 ? 4 : 0);
    const usual = flags & 0x8 ? b.readUInt32BE(q) : t.usual || 0;
    const usualSize =
      flags & 0x10
        ? b.readUInt32BE(q + (flags & 0x8 ? 4 : 0))
        : t.usualSize || 0;
    // Where its data is counted from, and got to.
    const base =
      flags & 0x1
        ? number(b, tfhd.at + 8, true)
        : flags & 0x20000
          ? from
          : next;
    const start = tfdt ? number(b, tfdt.at + 4, b[tfdt.at] === 1) : t.ends;
    let units = 0,
      place = base;
    t.shown.move(start);
    for (const trun of traf.all('trun')) {
      const f = b.readUIntBE(trun.at + 1, 3),
        count = b.readUInt32BE(trun.at + 4);
      // Each sample's fields: its length, its size, its flags, and how much
      // later than its turn it's shown.
      const per = 4 * [0x100, 0x200, 0x400, 0x800].filter((k) => f & k).length;
      let r = trun.at + 8 + (f & 0x1 ? 4 : 0) + (f & 0x4 ? 4 : 0);
      if (r + count * per > trun.end || t.count + count > PACKETS_MAX)
        throw odd();
      if (f & 0x1) place = base + b.readInt32BE(trun.at + 8);
      // (Players don't agree where a sound that doesn't say is.)
      else if (t.kind === 'soun') throw odd();
      t.count += count;
      if (t.kind === 'soun') t.list = t.list || { places: [], sizes: [] };
      for (let i = 0; i < count; i++, r += per) {
        const each = f & 0x100 ? b.readUInt32BE(r) : usual,
          size =
            f & 0x200 ? b.readUInt32BE(r + (f & 0x100 ? 4 : 0)) : usualSize;
        t.shown.add(1, each, f & 0x800 ? b.readInt32BE(r + per - 4) : 0);
        units += each;
        t.bytes += size;
        t.list?.places.push(place);
        t.list?.sizes.push(size);
        place += size;
      }
    }
    next = place;
    t.units += units;
    t.ends = Math.max(t.ends, start + units);
  }
}
/** When the fragments a `sidx` lists end, by what it says of them: a player
    goes by that before it has read them. */
function sidxEnd(b, { at, end }) {
  const long = b[at] === 1;
  const scale = b.readUInt32BE(at + 8);
  let units = number(b, at + 12, long);
  let p = at + (long ? 28 : 20);
  const n = b.readUInt16BE(p + 2);
  p += 4;
  if (p + n * 12 > end) throw odd();
  for (let i = 0; i < n; i++, p += 12) units += b.readUInt32BE(p + 4);
  return scale ? units / scale : 0;
}
/** How long track `t` plays at the most: by its own clock, its fragments',
    when its samples are shown, its packets or plain samples (a sound's), and
    its edits. */
const trackSeconds = (t) => {
  const clock = Math.max(t.units, t.ends, t.shown.units(t.from)) / t.scale;
  const held =
    t.kind === 'soun' && t.rate
      ? (t.pcm ? Math.max(t.count, t.bytes / t.pcm) : t.count * t.each) / t.rate
      : 0;
  return Math.max(clock, held, t.edits + t.open * clock);
};
/** The frames it plays: a stretch played again is sent again. */
const trackFrames = (t) => {
  const once = t.units / t.scale;
  return once && t.edits > once + 0.5
    ? Math.ceil((t.count * t.edits) / once)
    : t.count;
};

/* ---------- The counter ---------- */

// What a file holds beside its index that players pass over, whatever's in
// it. In anything else, no track may hide.
const PASSED = [
  'ftyp',
  'styp',
  'mdat',
  'free',
  'skip',
  'wide',
  'uuid',
  'ssix',
  'prft',
  'emsg',
  'mfra',
  'pdin',
  'pnot',
  'PICT',
  'junk',
  '\0\0\0\0',
];
// The most of its other boxes that's read, and the least of a film that is:
// from box to box, as its picture and sound are passed over.
const OTHER = 16 * 1024 * 1024;
export const HOP = 64 * 1024;
// Pictures kept whole, one by one, as cameras and editors do.
const WHOLE =
  /^(ap[4c]|AVd|AVp|mjp|jpeg|v210|2vuy|raw |CFHD|DX|png |tiff|br|aiv)/;
/** MP4, M4A and MOV. `end()` is as soundCounters.js's, with `frames` (its
    pictures', null when it's in fragments) and `sounds`: each one's { bytes,
    seconds, most }, and for one whose packets say how long they play,
    `packets()` where they are ({ places, sizes }), `ms` (soundEntry's) and
    `usual`, how long the index says each is. */
export const iso = (total) => {
  let index = null,
    fragments = false,
    planned = 0,
    passed = 0,
    aside = 0;
  const take = (b, last) => {
    let p = 0;
    while (p + 8 <= b.length) {
      let size = b.readUInt32BE(p),
        head = 8;
      const type = b.toString('latin1', p + 4, p + 8);
      if (size === 1) {
        if (p + 16 > b.length) return p || -16;
        size = Number(b.readBigUInt64BE(p + 8));
        head = 16;
      } else if (size === 0) size = total - passed - p;
      if (size < head) throw odd();
      if (!PASSED.includes(type)) {
        // (One that isn't all there can't be read as it was meant.)
        if (
          passed + p + size > total ||
          (type !== 'moov' && type !== 'moof' && size > OTHER)
        )
          throw odd();
        if (p + size > b.length) return p || -size;
        const box = { at: p + head, end: p + size };
        if (type === 'moov') {
          if (index || b.subarray(box.at, box.end).includes('mhlrMPEG'))
            throw odd();
          index = indexOf(b, box);
        } else if (type === 'moof') {
          // (Fragments before the index that explains them.)
          if (!index) throw odd();
          fragments = true;
          addFragment(b, box, index.tracks, passed + p);
        } else if (type === 'sidx')
          planned = Math.max(planned, sidxEnd(b, box));
        else if (HIDE.some((x) => x.equals(b.subarray(p + 4, p + 8))))
          throw odd();
        else plain(b, box.at, box.end);
      }
      if (type !== 'mdat') aside += size;
      p += size;
    }
    return last ? Math.max(p, b.length) : p || -16;
  };
  return {
    part: HOP,
    take: (b, last) => {
      const done = take(b, last);
      if (done > 0) passed += done;
      return done;
    },
    end: () => {
      const all = index ? [...index.tracks.values()] : [];
      const plays = all.filter((t) => t.plays);
      if (!plays.length) return { seconds: null, aside };
      const films = plays.filter((t) => t.kind !== 'soun');
      // The film is as long as it says, but for one that's only as long as its
      // words are: a clip cut from a longer one keeps all of its chapters.
      const words = Math.max(
        0,
        ...all.filter((t) => !t.plays && t.scale).map(trackSeconds),
      );
      const seconds = Math.max(
        words && words > index.seconds - 0.5 ? 0 : index.seconds,
        planned,
        ...plays.map(trackSeconds),
      );
      // Pictures that take no time to show.
      if (films.some((t) => t.count > 60 + seconds * 1000)) throw odd();
      const sounds = plays
        .filter((t) => t.kind === 'soun')
        .map((t) => ({
          bytes: t.bytes,
          seconds: trackSeconds(t),
          most: t.most,
          ms: t.ms,
          usual: t.each && t.rate ? (t.each / t.rate) * 1000 : 0,
          packets: () => join(t.packets(), t.list),
          known: t.each > 0 && t.rate > 0,
        }));
      const film = films.some((t) => t.count > 1);
      return {
        seconds,
        frames: fragments
          ? null
          : plays.reduce(
              (n, t) => n + (t.kind === 'vide' ? trackFrames(t) : 0),
              0,
            ),
        // (Of a sound whose packets say, that's for them to tell.)
        heard: sounds.every((t) => t.known || t.ms),
        sounds,
        // A cover picture is a track of its own, of one frame.
        aside: aside + (film ? 0 : films.reduce((n, t) => n + t.bytes, 0)),
        most: film
          ? films.some((t) => WHOLE.test(t.codec))
            ? 800e6
            : 100e6
          : sounds.reduce((n, t) => n + t.most, 0),
        film,
        // (Editors leave what they cut out in there.)
        spare: 1024 * 1024,
      };
    },
  };
};
const join = (a, b) =>
  b ? { places: a.places.concat(b.places), sizes: a.sizes.concat(b.sizes) } : a;
/** An MP4 or M4A's tracks: { kind ('soun', 'vide'), codec, rate, count },
    `count` the samples it holds, in its index and its fragments. */
export function isoCounts(b) {
  const top = boxes(b, 0, b.length);
  const moov = top.filter((x) => x.type === 'moov');
  if (!moov.length) return [];
  if (moov.length > 1) throw odd();
  const { tracks } = indexOf(b, moov[0]);
  for (const moof of top.filter((x) => x.type === 'moof'))
    addFragment(b, moof, tracks);
  return [...tracks.values()].map(({ kind, codec, rate, count }) => ({
    kind,
    codec,
    rate,
    count,
  }));
}
