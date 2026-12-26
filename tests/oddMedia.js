/* Sounds and films whose headers and contents say different things, for
   tests/realLength.test.js.

   `ODD` lists them: { name, make() → bytes, plays: seconds ffmpeg 8 plays,
   says: what Fil says, seconds, or null when it can't be told }. What each
   plays was measured once and is written here, so the tests need no ffmpeg.
   `HONEST` lists ordinary files that only look unusual. */
import { readFileSync } from 'node:fs';
import { frameAt } from '../server/mediaFiles.js';
import { mp3Of, wavOf } from './mediaBytes.js';

export const media = (f) =>
  readFileSync(new URL(`./fixtures/media/${f}`, import.meta.url));
const latin = (s) => Buffer.from(s, 'latin1');
const u32 = (...n) => {
  const b = Buffer.alloc(n.length * 4);
  n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4));
  return b;
};
const u16 = (...n) => {
  const b = Buffer.alloc(n.length * 2);
  n.forEach((v, i) => b.writeUInt16BE(v & 65535, i * 2));
  return b;
};
const groups = (list, n) =>
  Array.from({ length: Math.ceil(list.length / n) }, (_, i) =>
    list.slice(i * n, i * n + n),
  );
const times = (b, n) => Buffer.concat(Array(n).fill(b));

/* MP4 */
export const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([u32(body.length + 8), latin(type), body]);
};
// A silent AAC frame, whole in itself.
const QUIET = Buffer.from([0x01, 0x18, 0x20, 0x07]);
const RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025,
  8000,
];
const esds = (kind, ...setup) => {
  const part = (tag, ...p) => {
    const b = Buffer.concat(p);
    return Buffer.concat([Buffer.from([tag, b.length]), b]);
  };
  return box(
    'esds',
    u32(0),
    part(
      3,
      Buffer.from([0, 1, 0]),
      part(
        4,
        Buffer.from([kind, 0x15, 0, 0, 0]),
        u32(0, 0),
        ...setup.map((s) => part(5, s)),
      ),
      part(6, Buffer.from([2])),
    ),
  );
};
const aacSetup = (rate) => {
  const v = (2 << 11) | (RATES.indexOf(rate) << 7) | (1 << 3);
  return Buffer.from([v >> 8, v & 255]);
};
/** One track of `packets`: its clock `rate`, each packet `each` ticks.
    `at`: where they are in the file. */
function track(
  packets,
  {
    id = 1,
    rate = 16000,
    said = rate,
    each = 1024,
    entry = 'mp4a',
    codec = esds(0x40, aacSetup(rate)),
    handler = 'soun',
    stts,
    sizes,
    chunks,
    edits,
    place,
    data = [],
    refs = [],
    header = 'tkhd',
  } = {},
  at = 0,
) {
  const n = packets.length,
    units = n * each;
  const about = box(
    entry,
    u32(0, 1, 0, 0),
    u16(1, 16, 0, 0),
    u32(said * 65536),
    codec,
  );
  const table = box(
    'stbl',
    box('stsd', u32(0, 1), about),
    box('stts', stts || u32(0, 1, n, each)),
    box('stsc', chunks || u32(0, 1, 1, n, 1)),
    box('stsz', sizes || u32(0, 0, n, ...packets.map((p) => p.length))),
    box('stco', place || u32(0, 1, at)),
  );
  return box(
    'trak',
    box(
      header,
      u32(7, 0, 0, id, 0, Math.round((units / rate) * 1000)),
      Buffer.alloc(60),
    ),
    ...refs,
    ...(edits
      ? [box('edts', box('elst', u32(0, edits.length, ...edits.flat())))]
      : []),
    box(
      'mdia',
      box('mdhd', u32(0, 0, 0, rate, stts ? 1 : units, 0)),
      box('hdlr', u32(0, 0), latin(handler), Buffer.alloc(13)),
      box(
        'minf',
        box('smhd', u32(0, 0)),
        box('dinf', box('dref', u32(0, 1), box('url ', u32(1))), ...data),
        table,
      ),
    ),
  );
}
/** A sound file of these tracks, [packets, options] each. `movie(at)`: more
    in its index, given where the next bytes after its own go; `after`: what
    those are; `top(at)`: more beside its index; `clock`: its film's. */
function m4a(
  tracks,
  {
    brand = 'M4A ',
    says = 1000,
    clock = 1000,
    movie = () => [],
    top = () => [],
    after = [],
  } = {},
) {
  const head = box('ftyp', latin(brand), u32(0), latin('isommp42'));
  const datas = tracks.map(([packets]) => Buffer.concat(packets));
  const index = (at) => {
    let q = at;
    const each = tracks.map(([packets, o = {}], i) => {
      const t = track(packets, { id: i + 1, ...o }, q);
      q += datas[i].length;
      return t;
    });
    // (Past those, a `mdat` of its own holds what's after.)
    return Buffer.concat([
      box(
        'moov',
        box(
          'mvhd',
          u32(0, 0, 0, clock, says, 0x10000),
          Buffer.alloc(72),
          u32(9),
        ),
        ...each,
        ...movie(q + 8),
      ),
      ...top(q + 8),
    ]);
  };
  const at = head.length + index(0).length + 8;
  return Buffer.concat([
    head,
    index(at),
    box('mdat', ...datas),
    ...(after.length ? [box('mdat', ...after)] : []),
  ]);
}
const quiet = (seconds, rate = 16000) =>
  Array(Math.round((seconds * rate) / 1024)).fill(QUIET);
const LONG = quiet(600),
  SHORT = quiet(1);
/** A second of sound, and ten minutes of it said only where `how` puts it:
    how(track) → m4a's options, or the short track's own (`own`). */
const hidden = (how, own) => {
  const long = (at) => track(LONG, { id: 2 }, at);
  let at = 0;
  // (Its place moves with the index, which it's in: built twice.)
  const once = () =>
    m4a([[SHORT, own ? own(long(at)) : {}]], {
      ...(own ? {} : how((p) => long(p))),
      after: LONG,
    });
  if (own) at = once().length - LONG.length * QUIET.length;
  return once();
};
/** An M4A in fragments, as a browser records one: `each(i)` says of the
    i-th what a player isn't to trust: { time, ticks, id }. */
function pieces(seconds, each = () => ({})) {
  const list = groups(quiet(seconds), 78);
  const head = m4a(
    [[[], { stts: u32(0, 0), chunks: u32(0, 0), place: u32(0, 0) }]],
    {
      says: 0,
      movie: () => [box('mvex', box('trex', u32(0, 1, 1, 1024, 0, 0)))],
    },
  );
  const start = head.subarray(0, head.length - 8);
  return Buffer.concat([
    start,
    ...list.map((packets, i) => {
      const { time = i * 78 * 1024, ticks = 1024, id = 1 } = each(i);
      const moof = (at) =>
        box(
          'moof',
          box('mfhd', u32(0, i + 1)),
          box(
            'traf',
            box('tfhd', u32(0x02000a, id, 1, ticks)),
            box('tfdt', u32(0, time)),
            box(
              'trun',
              u32(0x201, packets.length, at, ...packets.map((p) => p.length)),
            ),
          ),
        );
      return Buffer.concat([moof(moof(0).length + 8), box('mdat', ...packets)]);
    }),
  ]);
}

/* WAV */
const chunk = (id, body) => {
  const h = Buffer.alloc(8);
  h.write(id, 0, 'latin1');
  h.writeUInt32LE(body.length, 4);
  return Buffer.concat([h, body, Buffer.alloc(body.length & 1)]);
};
export function wav(
  data,
  {
    rate = 48000,
    channels = 2,
    bits = 16,
    kind = 1,
    before = [],
    after = [],
  } = {},
) {
  const f = Buffer.alloc(16);
  f.writeUInt16LE(kind, 0);
  f.writeUInt16LE(channels, 2);
  f.writeUInt32LE(rate, 4);
  f.writeUInt32LE((rate * channels * bits) / 8, 8);
  f.writeUInt16LE((channels * bits) / 8, 12);
  f.writeUInt16LE(bits, 14);
  const body = Buffer.concat([
    latin('WAVE'),
    ...before,
    chunk('fmt ', f),
    chunk('data', data),
    ...after,
  ]);
  const h = Buffer.alloc(8);
  h.write('RIFF', 0, 'latin1');
  h.writeUInt32LE(body.length, 4);
  return Buffer.concat([h, body]);
}
/** Dolby's sound as it goes down a cable (IEC 61937): each frame in a burst
    as long as it plays, its bytes in pairs, turned. */
function cable(frames, burst = 6144) {
  return Buffer.concat(
    frames.map((f) => {
      const b = Buffer.alloc(burst);
      b.set([
        0x72,
        0xf8,
        0x1f,
        0x4e,
        0x01,
        0x00,
        (f.length * 8) & 255,
        (f.length * 8) >> 8,
      ]);
      Buffer.from(f).swap16().copy(b, 8);
      return b;
    }),
  );
}

/* MP3 and AAC */
const mp3s = (b) => {
  const out = [];
  for (let p = 0, f; p + 4 < b.length && (f = frameAt(b, p)); p += f.length)
    out.push(b.subarray(p, p + f.length));
  return out;
};
/** MP3 frames at 320 kbps, `inside` in place of their sound. */
const inFrames = (inside) => {
  const out = [];
  for (let p = 0; p < inside.length; p += 1400) {
    const f = Buffer.alloc(1440);
    f.set([0xff, 0xfb, 0xe8, 0xc4]);
    inside.copy(f, 40, p, p + 1400);
    out.push(f);
  }
  return Buffer.concat(out);
};
/** A frame of AAC on its own (ADTS) at 16 kHz, `body` in it. */
const adts = (body, { layer = 0 } = {}) => {
  const n = body.length + 7;
  return Buffer.concat([
    Buffer.from([
      0xff,
      0xf1 | (layer << 1),
      0x60,
      0x40 | (n >> 11),
      (n >> 3) & 255,
      ((n & 7) << 5) | 31,
      0xfc,
    ]),
    body,
  ]);
};
const id3 = (size) =>
  Buffer.concat([
    latin('ID3'),
    Buffer.from([
      4,
      0,
      0,
      (size >> 21) & 127,
      (size >> 14) & 127,
      (size >> 7) & 127,
      size & 127,
    ]),
  ]);
const ape = (body) => {
  const h = Buffer.alloc(32);
  h.write('APETAGEX', 0, 'latin1');
  h.writeUInt32LE(2000, 8);
  h.writeUInt32LE(body.length, 12);
  h.writeUInt32LE(1, 16);
  h.writeUInt32LE(0xa0000000, 20);
  return Buffer.concat([h, body]);
};

/* FLAC */
const crcs = (bits, poly) => (b, from, to) => {
  let c = 0;
  const top = 1 << (bits - 1);
  for (let p = from; p < to; p++) {
    c ^= b[p] << (bits - 8);
    for (let k = 0; k < 8; k++) c = c & top ? (c << 1) ^ poly : c << 1;
  }
  return c & ((1 << bits) - 1);
};
const crc8 = crcs(8, 0x07),
  crc16 = crcs(16, 0x8005);
/** Silence, `seconds` of it: a frame of `size` samples each, every one the
    same. `rate`: what the file says; `code`: what its frames say of theirs
    (0: as the file does). */
function flac(
  seconds,
  { rate = 8000, size = 4096, code = 0, samples = true } = {},
) {
  const n = Math.round((seconds * rate) / size);
  const about = Buffer.alloc(34);
  about.writeUInt16BE(size, 0);
  about.writeUInt16BE(size, 2);
  about.writeUIntBE((rate << 4) >>> 0, 10, 3);
  about[13] = 0xf0;
  if (samples) about.writeUInt32BE(n * size, 14);
  const frames = [];
  for (let i = 0; i < n; i++) {
    const number =
      i < 128
        ? [i]
        : i < 2048
          ? [0xc0 | (i >> 6), 0x80 | (i & 63)]
          : [0xe0 | (i >> 12), 0x80 | ((i >> 6) & 63), 0x80 | (i & 63)];
    const h = Buffer.from([0xff, 0xf8, 0xc0 | code, 0x08, ...number, 0]);
    h[h.length - 1] = crc8(h, 0, h.length - 1);
    const f = Buffer.concat([h, Buffer.from([0, 0, 0, 0, 0])]);
    f.writeUInt16BE(crc16(f, 0, f.length - 2), f.length - 2);
    frames.push(f);
  }
  return {
    head: Buffer.concat([latin('fLaC'), Buffer.from([0x80, 0, 0, 34]), about]),
    sound: Buffer.concat(frames),
  };
}

/* Ogg */
const oggSum = (b) => {
  let c = 0;
  for (const x of b) {
    c ^= x << 24;
    for (let k = 0; k < 8; k++)
      c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
  }
  return c >>> 0;
};
const laced = (n) => [...Array(Math.floor(n / 255)).fill(255), n % 255];
function page(packets, { seq = 0, flags = 0, granule = 0, serial = 7 } = {}) {
  const lace = packets.flatMap((p) => laced(p.length));
  const h = Buffer.alloc(27 + lace.length);
  h.write('OggS', 0, 'latin1');
  h[5] = flags;
  h.writeUInt32LE(granule, 6);
  h.writeUInt32LE(serial, 14);
  h.writeUInt32LE(seq, 18);
  h[26] = lace.length;
  h.set(lace, 27);
  const b = Buffer.concat([h, ...packets]);
  b.writeUInt32LE(oggSum(b), 22);
  return b;
}
const pages = (list, o = {}) =>
  list.map((p, i) => page(p, { seq: i, flags: i ? 0 : 2, ...o }));
const packetsOf = (b) => {
  const out = [];
  let part = [];
  for (let p = 0; p + 27 <= b.length; ) {
    const n = b[p + 26];
    let at = p + 27 + n;
    for (let i = 0; i < n; i++) {
      const s = b[p + 27 + i];
      part.push(b.subarray(at, at + s));
      at += s;
      if (s < 255) (out.push(Buffer.concat(part)), (part = []));
    }
    p = at;
  }
  return out;
};
const OPUS_HEAD = Buffer.concat([
  latin('OpusHead'),
  Buffer.from([1, 1, 0, 0, 0x80, 0xbb, 0, 0, 0, 0, 0]),
]);
const OPUS_TAGS = Buffer.concat([latin('OpusTags'), Buffer.alloc(8)]);
// 20 ms of nothing, in one packet.
const HUSH = Buffer.from([0xf8, 0xff, 0xfe]);
const hush = (seconds) => Array(seconds * 50).fill(HUSH);
const opus = (seconds) =>
  pages([[OPUS_HEAD], [OPUS_TAGS], ...groups(hush(seconds), 50)]);

/* WebM */
const el = (id, ...parts) => {
  const body = Buffer.concat(parts);
  const size = Buffer.alloc(8);
  size.writeBigUInt64BE(BigInt(body.length) | (1n << 56n));
  return Buffer.concat([Buffer.from(id, 'hex'), size, body]);
};
const uint = (v, n = 4) => {
  const b = Buffer.alloc(n);
  b.writeUIntBE(v, 0, n);
  return b;
};
const float = (v) => {
  const b = Buffer.alloc(8);
  b.writeDoubleBE(v);
  return b;
};
const HEAD = (kind) =>
  el(
    '1a45dfa3',
    el('4286', uint(1, 1)),
    el('42f7', uint(1, 1)),
    el('42f2', uint(4, 1)),
    el('42f3', uint(8, 1)),
    el('4282', latin(kind)),
    el('4287', uint(4, 1)),
    el('4285', uint(2, 1)),
  );
const opusTrack = (n, ...more) =>
  el(
    'ae',
    el('d7', uint(n, 1)),
    el('73c5', uint(n, 1)),
    el('83', uint(2, 1)),
    el('86', latin('A_OPUS')),
    el('63a2', OPUS_HEAD),
    el('e1', el('b5', float(48000)), el('9f', uint(1, 1))),
    ...more,
  );
const film = (tracks, clusters, { kind = 'webm', says } = {}) =>
  Buffer.concat([
    HEAD(kind),
    el(
      '18538067',
      el(
        '1549a966',
        el('2ad7b1', uint(1e6)),
        ...(says ? [el('4489', float(says * 1000))] : []),
        el('4d80', latin('x')),
        el('5741', latin('x')),
      ),
      el('1654ae6b', ...tracks),
      ...clusters,
    ),
  ]);
const block = (n, t, body, flags = 0x80) =>
  el('a3', Buffer.from([0x80 | n]), u16(t), Buffer.from([flags]), body);
const cluster = (t, ...blocks) => el('1f43b675', el('e7', uint(t)), ...blocks);
/** `list`, 20 ms each, in clusters of a second that start `at(i)` ms in. */
const clusters = (n, list, at = (i) => i * 1000) =>
  groups(list, 50).map((g, i) =>
    cluster(at(i), ...g.map((d, k) => block(n, k * 20, d))),
  );
/** Plain samples in a WebM, as Chrome records them when asked for `pcm`. */
export const pcmWebm = (
  seconds,
  { rate = 48000, depth = 32, codec = 'A_PCM/FLOAT/IEEE', rates = [rate] } = {},
) => {
  const part = Buffer.alloc((rate * depth) / 80);
  const about = el(
    'ae',
    el('d7', uint(1, 1)),
    el('73c5', uint(1, 1)),
    el('83', uint(2, 1)),
    el('86', latin(codec)),
    el(
      'e1',
      ...rates.map((r, i) => el(i ? '78b5' : 'b5', float(r))),
      el('9f', uint(1, 1)),
      el('6264', uint(depth, 1)),
    ),
  );
  return film(
    [about],
    groups(Array(seconds * 10).fill(part), 10).map((g, i) =>
      cluster(i * 1000, ...g.map((d, k) => block(1, k * 100, d))),
    ),
    { kind: 'webm' },
  );
};

const ALAW = (seconds) => Buffer.alloc(seconds * 8000, 0xd5);
const mov = (packets, o = {}, more = {}) =>
  m4a(
    [[packets, { rate: 8000, entry: 'alaw', codec: Buffer.alloc(0), ...o }]],
    { brand: 'qt  ', ...more },
  );
/** `file`'s bytes, again and again, as the samples of a WAV. */
const asSamples = (file, n = 200, o) => wav(times(media(file), n), o);

export const ODD = [
  // Its packets hold more than they say.
  {
    name: 'AAC: 150 frames in each packet',
    make: () => m4a([[groups(LONG, 150).map((g) => Buffer.concat(g))]]),
    plays: 600,
    says: 600,
  },
  {
    name: 'AAC: 150 frames in each frame of a stream',
    make: () =>
      Buffer.concat(groups(LONG, 150).map((g) => adts(Buffer.concat(g)))),
    plays: 600,
    says: null,
  },
  {
    name: 'AAC: packets with a rate of their own in front',
    make: () =>
      m4a([[LONG.map((f) => adts(f)), { rate: 96000 }]], { says: 100000 }),
    plays: 600,
    says: null,
  },
  {
    name: 'AAC: a layer no player reads',
    make: () =>
      Buffer.concat([
        ...SHORT.map((f) => adts(f)),
        ...LONG.map((f) => adts(f, { layer: 1 })),
      ]),
    plays: 601,
    says: null,
  },
  {
    name: 'MP3 in an M4A: 40 frames in each packet',
    make: () =>
      m4a([
        [
          groups(mp3s(mp3Of(600)), 40).map((g) => Buffer.concat(g)),
          { rate: 8000, each: 576, codec: esds(0x6b) },
        ],
      ]),
    plays: 600,
    says: 600,
  },
  // Its times are nothing, or its tables say two things.
  {
    name: 'M4A: packets of no time',
    make: () => m4a([[LONG, { stts: u32(0, 1, LONG.length, 0) }]]),
    plays: 600,
    says: 600,
  },
  {
    name: 'M4A: packets of 1 tick',
    make: () => m4a([[LONG, { stts: u32(0, 1, LONG.length, 1) }]]),
    plays: 0,
    says: null,
  },
  {
    name: 'MOV: one sample of ten minutes',
    make: () => mov([ALAW(600)], { each: 8000 }),
    plays: 600,
    says: 600,
  },
  {
    name: 'M4A: one second, 600 times over, by its edits',
    make: () =>
      m4a(
        [
          [
            SHORT,
            { edits: Array.from({ length: 600 }, () => [1, 0, 0x10000]) },
          ],
        ],
        { clock: 1, says: 1 },
      ),
    plays: 614,
    says: 600,
  },
  // Ten more minutes, where only a player looks.
  {
    name: 'M4A: a track in its words',
    make: () => hidden((t) => ({ movie: (at) => [box('udta', t(at))] })),
    plays: 1,
    says: null,
  },
  {
    name: 'M4A: a track beside its index',
    make: () => hidden((t) => ({ top: (at) => [t(at)] })),
    plays: 600,
    says: null,
  },
  {
    name: 'M4A: a track in its notes',
    make: () =>
      hidden((t) => ({
        movie: (at) => [
          box(
            'meta',
            u32(0),
            box('hdlr', u32(0, 0), latin('mdta'), Buffer.alloc(13)),
            t(at),
          ),
        ],
      })),
    plays: 1,
    says: null,
  },
  {
    name: 'M4A: a track in where its data is',
    make: () => hidden(null, (t) => ({ data: [t] })),
    plays: 1,
    says: null,
  },
  {
    name: 'M4A: a track in what it goes with',
    make: () => hidden(null, (t) => ({ refs: [box('tref', t)] })),
    plays: 1,
    says: null,
  },
  {
    name: 'M4A: a track of a kind no list has',
    make: () => m4a([[SHORT], [LONG, { handler: 'soux' }]]),
    plays: 600,
    says: null,
  },
  {
    name: 'M4A: a track with no head',
    make: () => m4a([[SHORT], [LONG, { header: 'free' }]]),
    plays: 600,
    says: null,
  },
  {
    name: 'M4A: a second index',
    make: () => Buffer.concat([m4a([[LONG]]), m4a([[SHORT]]).subarray(24)]),
    plays: 600,
    says: null,
  },
  // In fragments.
  {
    name: 'M4A in fragments, all at 0',
    make: () => pieces(600, () => ({ time: 0 })),
    plays: 5,
    says: 600,
  },
  {
    name: 'M4A in fragments, of 1 tick a packet',
    make: () => pieces(600, () => ({ time: 0, ticks: 1 })),
    plays: 5,
    says: 600,
  },
  {
    name: 'M4A in fragments, of a track it hasn’t',
    make: () => pieces(600, (i) => (i ? { id: 2 } : {})),
    plays: 0,
    says: null,
  },
  // A WAV whose samples are another sound.
  ...[
    ['MP3', 'tone-plain.mp3', 266],
    ['AAC', 'tone.aac', 268],
    ['AC-3', 'tone.ac3', 83],
    ['E-AC-3', 'tone.eac3', 83],
    ['LATM', 'tone.loas', 85],
    ['DTS', 'tone.dts', 25.6],
    ['TrueHD', 'tone.thd', 80],
  ].map(([kind, file, plays]) => ({
    name: `WAV: its samples are ${kind}`,
    make: () => asSamples(file),
    plays,
    says: null,
  })),
  {
    name: 'WAV: Dolby’s sound as it goes down a cable',
    make: () =>
      wav(
        cable(
          groups([...media('tone.ac3')], 384)
            .map((x) => Buffer.from(x))
            .slice(0, 12),
        ),
        { rate: 6_000_000 },
      ),
    plays: 0.4,
    says: null,
  },
  {
    name: 'WAV: its floats are a file of their own',
    make: () => asSamples('tone.nut', 1, { rate: 192000, bits: 32, kind: 3 }),
    plays: 0.4,
    says: null,
  },
  {
    name: 'WAV: a telephone’s samples of 64 bits',
    make: () => wav(ALAW(600), { rate: 8000, channels: 1, bits: 64, kind: 6 }),
    plays: 600,
    says: null,
  },
  {
    name: 'WAV: a second run of samples',
    make: () =>
      wav(ALAW(1), {
        rate: 8000,
        channels: 1,
        bits: 8,
        kind: 6,
        after: [chunk('data', ALAW(600))],
      }),
    plays: 600,
    says: null,
  },
  {
    name: 'WAV: more, in a part no list has',
    make: () =>
      wav(ALAW(1), {
        rate: 8000,
        channels: 1,
        bits: 8,
        kind: 6,
        before: [chunk('abcd', ALAW(600))],
      }),
    plays: 1,
    says: null,
  },
  // An MP3 with more in it than its frames.
  {
    name: 'MP3: its frames hold AAC',
    make: () => inFrames(Buffer.concat(LONG.map((f) => adts(f)))),
    plays: 272,
    says: null,
  },
  {
    name: 'MP3: its frames hold a file of another kind',
    make: () => inFrames(Buffer.concat([media('tone.mpg'), media('tone.mpg')])),
    plays: 0.4,
    says: null,
  },
  {
    name: 'MP3: frames of two rates, turn about',
    make: () =>
      Buffer.concat([
        mp3Of(1),
        ...Array.from({ length: 2000 }, () => [mp3Of(0.072), OTHER]).flat(),
      ]),
    plays: 285,
    says: null,
  },
  {
    name: 'MP3: frames of another rate in the tag at its end',
    make: () =>
      Buffer.concat([
        mp3Of(1),
        ape(
          Buffer.concat(
            Array(2000).fill(Buffer.concat([OTHER, Buffer.alloc(2000, 32)])),
          ),
        ),
      ]),
    plays: 73,
    says: null,
  },
  {
    name: 'MP3: a tag in the middle that’s really sound',
    make: () => Buffer.concat([mp3Of(1), id3(72 * 8000), mp3Of(576)]),
    plays: 577,
    says: null,
  },
  {
    name: 'MP3: sound in the tag at its start',
    make: () => Buffer.concat([id3(72 * 8000), mp3Of(576), mp3Of(1)]),
    plays: 1,
    says: null,
  },
  // Files joined, and frames that say otherwise than their file.
  {
    name: 'FLAC: a second file after the first',
    make: () =>
      Buffer.concat([...Object.values(flac(1)), ...Object.values(flac(600))]),
    plays: 601,
    says: 601,
  },
  {
    name: 'FLAC: more sound after a tag',
    make: () =>
      Buffer.concat([
        ...Object.values(flac(1)),
        latin('TAG'),
        Buffer.alloc(125),
        flac(600).sound,
      ]),
    plays: 600,
    says: 601,
  },
  {
    name: 'FLAC: frames that say 192 kHz',
    make: () =>
      Buffer.concat(Object.values(flac(600, { code: 3, samples: false }))),
    plays: 25,
    says: null,
  },
  {
    name: 'Ogg: a second file after the first',
    make: () =>
      Buffer.concat([
        ...opus(1),
        ...pages([[OPUS_HEAD], [OPUS_TAGS], ...groups(hush(600), 50)], {
          serial: 8,
        }),
      ]),
    plays: 601,
    says: 601,
  },
  {
    name: 'Ogg: pages in a page that’s broken',
    make: () => brokenOgg(600),
    plays: 600,
    says: null,
  },
  {
    name: 'Ogg: Vorbis whose sizes are said twice',
    make: () => twiceVorbis(),
    plays: 1.25,
    says: 1.25,
  },
  // A WebM whose clock and blocks say little.
  {
    name: 'WebM: every cluster at 0',
    make: () =>
      film(
        [opusTrack(1)],
        clusters(1, hush(600), () => 0),
      ),
    plays: 600,
    says: 600,
  },
  {
    name: 'WebM: 200 packets to a block',
    make: () =>
      film(
        [opusTrack(1)],
        [
          cluster(
            0,
            ...groups(hush(600), 200).map((g, i) =>
              block(
                1,
                i,
                Buffer.concat([
                  Buffer.from([g.length - 1]),
                  Buffer.from(g.slice(1).map((x) => x.length)),
                  ...g,
                ]),
                0x82,
              ),
            ),
          ),
        ],
      ),
    plays: 600,
    says: 600,
  },
  {
    name: 'WebM: the first byte of each packet left out',
    make: () =>
      film(
        [
          opusTrack(
            1,
            el(
              '6d80',
              el(
                '6240',
                el('5031', uint(0, 1)),
                el('5032', uint(1, 1)),
                el('5033', uint(0, 1)),
                el(
                  '5034',
                  el('4254', uint(3, 1)),
                  el('4255', Buffer.from([0xf8])),
                ),
              ),
            ),
          ),
        ],
        clusters(
          1,
          hush(600).map((x) => x.subarray(1)),
        ),
      ),
    plays: 600,
    says: null,
  },
  {
    name: 'WebM: a clock 600 times slower',
    make: () =>
      film([opusTrack(1, el('23314f', float(600)))], clusters(1, hush(1))),
    plays: 1,
    says: null,
  },
  {
    name: 'WebM: a track named after its blocks',
    make: () =>
      film(
        [opusTrack(1)],
        [
          ...clusters(1, hush(1)),
          ...clusters(2, hush(600)),
          el('1654ae6b', opusTrack(2)),
        ],
      ),
    plays: 1,
    says: null,
  },
  {
    name: 'WebM: clusters in what’s to be passed over',
    make: () =>
      film(
        [opusTrack(1)],
        [...clusters(1, hush(1)), el('ec', ...clusters(1, hush(600)))],
      ),
    plays: 1,
    says: null,
  },
  {
    name: 'WebM: one bad byte between clusters',
    make: () =>
      film(
        [opusTrack(1)],
        [
          ...clusters(1, hush(1)),
          Buffer.alloc(1),
          ...clusters(1, hush(600), (i) => (i + 1) * 1000),
        ],
      ),
    plays: 601,
    says: null,
  },
  {
    name: 'WebM: a second film after the first',
    make: () =>
      Buffer.concat([
        film([opusTrack(1)], clusters(1, hush(1))),
        film([opusTrack(1)], clusters(1, hush(600))),
      ]),
    plays: 601,
    says: null,
  },
  {
    name: 'WebM: one packet shown for ten minutes',
    make: () =>
      film(
        [opusTrack(1)],
        [
          cluster(
            0,
            el(
              'a0',
              el('a1', Buffer.from([0x81]), u16(0), Buffer.from([0]), HUSH),
              el('9b', uint(600000)),
            ),
          ),
        ],
      ),
    plays: 0.02,
    says: 600,
  },
  {
    name: 'WebM: only its head says ten minutes',
    make: () => film([opusTrack(1)], clusters(1, hush(1)), { says: 600 }),
    plays: 1,
    says: 600,
  },
  {
    name: 'WebM: plain samples, at a faster rate than their own',
    make: () => pcmWebm(60, { rate: 8000, rates: [8000, 96000] }),
    plays: 5,
    says: 60,
  },
];

// An MP3 frame at another rate: 16 kHz, 8 kbps, 36 ms of 72 bytes more or less.
const OTHER = (() => {
  const b = Buffer.alloc(36);
  b.set([0xff, 0xf3, 0x18, 0xc0]);
  return times(b, 2);
})();
/** Every page of a sound inside a few pages whose sum is wrong: a player
    passes over the broken one, and reads what's in it. */
function brokenOgg(seconds) {
  const all = opus(seconds),
    out = all.slice(0, 3);
  for (const g of groups(all.slice(3), 250)) {
    const inside = Buffer.concat(g),
      whole = page([Buffer.concat([Buffer.alloc(1), inside])], { seq: 9 });
    whole[22] ^= 1;
    out.push(whole);
  }
  return Buffer.concat([
    ...out,
    page([HUSH], { seq: 10, flags: 4, granule: 48000 }),
  ]);
}
/** A real Vorbis sound whose setup is followed by what reads, from its end,
    as another list of sizes: every packet the short one. */
function twiceVorbis() {
  const pk = packetsOf(media('tone.ogg')),
    bits = [];
  const put = (v, n) => {
    for (let i = 0; i < n; i++) bits.push((v >> i) & 1);
  };
  put(0, 7);
  put(1, 6);
  for (let k = 0; k < 2; k++) (put(0, 1), put(0, 16), put(0, 16), put(0, 8));
  put(1, 1);
  while (bits.length % 8) bits.unshift(0);
  const tail = Buffer.alloc(bits.length / 8);
  bits.forEach((v, i) => (tail[i >> 3] |= v << (i & 7)));
  return Buffer.concat(
    pages([
      pk.slice(0, 1),
      [pk[1], Buffer.concat([pk[2], tail])],
      ...groups(pk.slice(3), 40),
    ]),
  );
}

/* Real kinds of file that look unusual: these must read right too. */
export const HONEST = [
  // The size of what plays is what the decoder is told, 96 kHz, which the
  // entry has no room for: it says 48 (Apple's own writers do this).
  {
    name: 'M4A at 96 kHz',
    make: () =>
      m4a([[quiet(20, 96000), { rate: 96000, said: 48000 }]], { says: 20000 }),
    plays: 20,
  },
  // A clip cut from a long talk, its chapters left as they were.
  {
    name: 'M4A with the chapters of what it was cut from',
    make: () =>
      m4a(
        [
          [quiet(20)],
          [
            [Buffer.from([0, 1, 65])],
            {
              handler: 'text',
              entry: 'text',
              rate: 1000,
              each: 600000,
              codec: Buffer.alloc(0),
            },
          ],
        ],
        { says: 600000 },
      ),
    plays: 20,
  },
  {
    name: 'M4A of two tracks',
    make: () => m4a([[quiet(1)], [quiet(60)]], { says: 60000 }),
    plays: 60,
  },
  { name: 'M4A in fragments', make: () => pieces(60), plays: 60 },
  {
    name: 'MP3 with NSVf in its sound',
    make: () =>
      (([b]) => (b.write('NSVf', 72 * 9 + 20, 'latin1'), b))([mp3Of(60)]),
    plays: 60,
  },
  {
    name: 'MP3 with a tag at each end',
    make: () =>
      Buffer.concat([
        id3(5000),
        Buffer.alloc(5000, 32),
        mp3Of(60),
        latin('TAG'),
        Buffer.alloc(125),
      ]),
    plays: 60,
  },
  {
    name: 'AAC as a stream',
    make: () => Buffer.concat(quiet(60).map((f) => adts(f))),
    plays: 60,
  },
  {
    name: 'WAV of a telephone',
    make: () =>
      wav(ALAW(60), {
        rate: 8000,
        channels: 1,
        bits: 8,
        kind: 6,
        after: [chunk('LIST', latin('INFO'))],
      }),
    plays: 60,
  },
  { name: 'WebM of plain floats', make: () => pcmWebm(10), plays: 10 },
  {
    name: 'WebM of plain 16-bit samples',
    make: () => pcmWebm(10, { rate: 16000, depth: 16, codec: 'A_PCM/INT/LIT' }),
    plays: 10,
  },
  {
    name: 'FLAC',
    make: () => Buffer.concat(Object.values(flac(60))),
    plays: 60,
  },
  { name: 'Ogg', make: () => Buffer.concat(opus(60)), plays: 60 },
  {
    name: 'WebM',
    make: () => film([opusTrack(1)], clusters(1, hush(60))),
    plays: 60,
  },
  {
    name: 'WAV of a quiet room',
    make: () => wav(room(20), { rate: 16000, channels: 1 }),
    plays: 20,
  },
  { name: 'WAV of 8 bits', make: () => wavOf(20), plays: 20 },
];
/** A quiet room, 16 kHz: small numbers in a row, the same each time, which
    now and then read as the start of a pressed sound. */
function room(seconds) {
  const b = Buffer.alloc(seconds * 32000);
  let v = 1;
  for (let p = 0; p < b.length; p += 2) {
    v = (v * 1103515245 + 12345) & 0x7fffffff;
    b.writeInt16LE((v >> 16) % 48, p);
  }
  return b;
}
