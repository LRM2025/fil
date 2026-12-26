/* How many AAC frames a piece of a sound file really holds.

   An M4A's index and an ADTS header both say "one frame", and players decode
   whatever is there, one frame after another. Nothing but the frame's own
   bits says where it ends, so it's read as a decoder reads it (ISO/IEC
   14496-3, 4.4.2: AAC Main, LC and LTP, with SBR and PS in its fill),
   without making the sound. */

/* The standard's twelve codebooks (its tables 4.A.1 to 4.A.12), each as the
   lengths of its codewords from the lowest up, which is all that finding
   the end takes. Codebooks 3, 4 and 7 to 11 say after each length how many
   sign bits follow the codeword, plus 5 for each value written out in full
   (codebook 11's escapes). The last is the scalefactors'. */
const LEAVES = [
  '155555555777777777777777777777777999999999999999999999999aaaaaaaabbbbbbbbbbbbbbbb',
  '345555555666666666666666666666666777777777777777888888888888888888899999999999999',
  '104141414152526262626362637473738181828283929392939391929291929294939394a3a2a3a2a4a4a3a3a2a3a3a3a2a2a3b2b4b3b3b4b4b2b3c3c3c3c3c3c4c4c4c4d2d2d3e3e4e3f4' +
    'f4f4f3f2g3g3',
  '444343434341424042425252515251517474747473737373738383838383838382828282828282828282828281819191949494949494a3a3a3a3a3a3a3a3a3a4a3a3a3a4b4b4b2b2b2b2b2' +
    'b2b4b3b3c3c3',
  '1444455557777888888888888999999999999aaaaaaaaaaaabbbbbbbbbbbbbbbbbbccccccccccdddd',
  '444444444666666666666666677777777777778888888899999999999999999999999aaaaaaaabbbb',
  '10313142626261617272727171828282828282828281819292929192919292929292929292a2a1a1a2a2a2a2a2a2a2a2a2a2a2a2b1b1b2b2b2b2b2b2c2c2c2c2',
  '324241424142505151525252526262626262616162626272727272727272717271727272728282828182818282828282828282829292919291929292a2a1a1a2',
  '103131426262616172727281818282828282829292919192929292929292a1a2a1a2a2a2a2a2a2a2a2a1a2a2a2a2a2a2a2a2b1b2b2b2b1b2b2b2b2b1b2b2b2b2b1b1b2b2b2b2b2b2b2b2b2' +
    'b2b2b2b2b1b2c2c2c1c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c1c2c2c1c2c2c2c2c2c2c2c1c2c2c2d2d2d2d2d2d2d2d2d2d2d2d2d1d2d2d1d2d2d2d2d1d2d2d2d2d2d2d2d2d2d2' +
    'd2e2e2e2e2e2e2e2e2e2e2e2e2e2e2f2f2f2f2',
  '424242525151525252525261616262626260626261616262627272727272727272727172717272727272828282828282828182818282828282828282828282828282829292929192929292' +
    '9291929292929292929292929292929292929291929192a2a2a2a2a2a2a1a2a2a2a2a2a2a1a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a1a2a1a2a1a2a2a2a2a2b2b2b2b2b2b2b2b2b2b2b1' +
    'b2b1b2b2b2b1b2b2b2b1b2c2c2c2c2c2c1c2c2',
  '40425c515152525262626261626162727272727272717172727272727272728282828282828287878787878287818281878287878787828282828287878282878787828287828787878287' +
    '82828787828282818787828282828192979792929792979292929292929297929291929292929292919292929292929292929292929292919292929292929292929292969292a2a2a2a2a6' +
    'a2a1a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a1a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a1a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2' +
    'a2a2a2a2a1a1a2a2a2a2a2a2a2a2a2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b1b2b2b1b2b1b2b2b2b1b2b2b2b2b2b1b1b2b2b2b2b1b2b2b1b2c1c1c2c1c1c2',
];
const SCALE_LEAVES =
  '13444556666777888889999aaaaaabbbbbbccccccdddddeeeeeeeeffffggggggghhhiiiiiiijjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj';
// Which codebooks write their signs after the codeword, and how many of a
// frame's values each codeword holds.
const SIGNED_AFTER = [3, 4, 7, 8, 9, 10, 11];
const PEEK = 16;
const SCALE_PEEK = 19;

/** Codewords looked up by the next `peek` bits: their length and sign bits
    together, plus 32 for each value written out in full. */
function lookup(leaves, peek, pairs) {
  const t = new Uint8Array(1 << peek);
  let at = 0;
  for (let i = 0; i < leaves.length; i += pairs ? 2 : 1) {
    const length = parseInt(leaves[i], 36),
      more = pairs ? parseInt(leaves[i + 1], 36) : 0;
    const next = at + (1 << (peek - length));
    t.fill(length + (more % 5) + 32 * Math.floor(more / 5), at, next);
    at = next;
  }
  return t;
}
let books = null,
  scale = null;
const ready = () => {
  books = [
    null,
    ...LEAVES.map((x, i) => lookup(x, PEEK, SIGNED_AFTER.includes(i + 1))),
  ];
  scale = lookup(SCALE_LEAVES, SCALE_PEEK, false);
};

// Where each band of a frame's 1,024 values ends (its tables 4.129 to
// 4.147), and of a short block's 128, by the sampling rate's number.
const from = (start, step, times) =>
  Array.from({ length: times }, (_, i) => start + i * step);
const BAND = {
  96: [
    0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 64, 72, 80, 88, 96,
    108, 120, 132, 144, 156, 172, 188, 212, 240, 276, 320, 384, 448, 512, 576,
    640, 704, 768, 832, 896, 960, 1024,
  ],
  64: [
    0,
    4,
    8,
    12,
    16,
    20,
    24,
    28,
    32,
    36,
    40,
    44,
    48,
    52,
    56,
    64,
    72,
    80,
    88,
    100,
    112,
    124,
    140,
    156,
    172,
    192,
    216,
    240,
    268,
    304,
    344,
    ...from(384, 40, 17),
  ],
  48: [
    0,
    4,
    8,
    12,
    16,
    20,
    24,
    28,
    32,
    36,
    40,
    48,
    56,
    64,
    72,
    80,
    88,
    96,
    108,
    120,
    132,
    144,
    160,
    176,
    196,
    216,
    240,
    264,
    292,
    ...from(320, 32, 20),
    1024,
  ],
  32: [
    0,
    4,
    8,
    12,
    16,
    20,
    24,
    28,
    32,
    36,
    40,
    48,
    56,
    64,
    72,
    80,
    88,
    96,
    108,
    120,
    132,
    144,
    160,
    176,
    196,
    216,
    240,
    264,
    292,
    ...from(320, 32, 23),
  ],
  24: [
    0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 52, 60, 68, 76, 84, 92, 100,
    108, 116, 124, 136, 148, 160, 172, 188, 204, 220, 240, 260, 284, 308, 336,
    364, 396, 432, 468, 508, 552, 600, 652, 704, 768, 832, 896, 960, 1024,
  ],
  16: [
    0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 100, 112, 124, 136, 148, 160,
    172, 184, 196, 212, 228, 244, 260, 280, 300, 320, 344, 368, 396, 424, 456,
    492, 532, 572, 616, 664, 716, 772, 832, 896, 960, 1024,
  ],
  8: [
    0, 12, 24, 36, 48, 60, 72, 84, 96, 108, 120, 132, 144, 156, 172, 188, 204,
    220, 236, 252, 268, 288, 308, 328, 348, 372, 396, 420, 448, 476, 508, 544,
    580, 620, 664, 712, 764, 820, 880, 944, 1024,
  ],
};
const SHORT = {
  96: [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 92, 128],
  48: [0, 4, 8, 12, 16, 20, 28, 36, 44, 56, 68, 80, 96, 112, 128],
  24: [0, 4, 8, 12, 16, 20, 24, 28, 36, 44, 52, 64, 76, 92, 108, 128],
  16: [0, 4, 8, 12, 16, 20, 24, 28, 32, 40, 48, 60, 72, 88, 108, 128],
  8: [0, 4, 8, 12, 16, 20, 24, 28, 36, 44, 52, 60, 72, 88, 108, 128],
};
const LONG_OF = [96, 96, 64, 48, 48, 32, 24, 24, 16, 16, 16, 8, 8];
const SHORT_OF = [96, 96, 96, 48, 48, 48, 24, 24, 16, 16, 16, 8, 8];
const PREDICTED = [33, 33, 38, 40, 40, 40, 41, 41, 37, 37, 37, 34, 34];

/** Thrown where the bits aren't AAC's. */
const NOT = new Error('Not an AAC frame.');
// What's being read (one piece at a time, start to end, nothing waits).
let b = null,
  at = 0,
  stop = 0;
const peek = (n) => {
  const p = at >> 3;
  return (
    (((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) <<
      (at & 7)) >>>
    (32 - n)
  );
};
const bits = (n) => {
  const v = peek(n);
  at += n;
  return v;
};
const align = () => (at = (at + 7) & ~7);

/** One channel's frame. `shared`: how its window is cut, said once for both
    of a pair. */
function channel(index, type, shared) {
  at += 8;
  const w = shared || windows(index, type, false);
  // Which codebook each band is written in.
  const cb = [];
  const long = w.short ? 3 : 5,
    escape = (1 << long) - 1;
  for (let g = 0; g < w.groups.length; g++)
    for (let k = 0; k < w.bands; ) {
      const book = bits(4);
      if (book === 12) throw NOT;
      let run = 0,
        more;
      do run += more = bits(long);
      while (more === escape && at < stop);
      if (k + run > w.bands || at > stop) throw NOT;
      for (; run > 0; run--, k++) cb.push(book);
    }
  let noise = false;
  for (const book of cb) {
    if (!book) continue;
    if (book === 13 && !noise) ((noise = true), (at += 9));
    else at += scale[peek(SCALE_PEEK)];
  }
  // Pulses, noise shaping, and gain control (which only SSR has).
  if (bits(1)) {
    if (w.short) throw NOT;
    const n = bits(2) + 1;
    at += 6 + 9 * n;
  }
  if (bits(1))
    for (let i = 0; i < (w.short ? 8 : 1); i++) {
      const filters = bits(w.short ? 1 : 2);
      const size = filters ? 3 + bits(1) : 0;
      for (let f = 0; f < filters; f++) {
        at += w.short ? 4 : 6;
        const order = bits(w.short ? 3 : 5);
        if (!order) continue;
        at += 1;
        const each = size - bits(1);
        at += order * each;
      }
    }
  if (bits(1)) throw NOT;
  // The sound itself.
  for (let g = 0, i = 0; g < w.groups.length; g++)
    for (let k = 0; k < w.bands; k++, i++) {
      const book = cb[i];
      if (!book || book > 11) continue;
      const t = books[book];
      let n = (w.ends[k + 1] - w.ends[k]) * w.groups[g];
      for (n /= book < 5 ? 4 : 2; n > 0; n--) {
        const v = t[peek(PEEK)];
        at += v & 31;
        for (let full = v >> 5; full > 0; full--) {
          let ones = 0;
          while (bits(1)) if (++ones > 8) throw NOT;
          at += ones + 4;
        }
      }
      if (at > stop) throw NOT;
    }
  if (at > stop) throw NOT;
}
/** How a frame's window is cut: { short, bands, groups (how many windows
    each holds), ends }. */
function windows(index, type, pair) {
  at += 1;
  const short = bits(2) === 2;
  at += 1;
  if (short) {
    const bands = bits(4),
      together = bits(7),
      groups = [1];
    for (let i = 6; i >= 0; i--)
      if (together & (1 << i)) groups[groups.length - 1]++;
      else groups.push(1);
    const ends = SHORT[SHORT_OF[index]];
    if (bands >= ends.length) throw NOT;
    return { short, bands, groups, ends };
  }
  const bands = bits(6),
    ends = BAND[LONG_OF[index]];
  if (bands >= ends.length) throw NOT;
  if (bits(1)) {
    if (type === 1) {
      if (bits(1)) at += 5;
      at += Math.min(bands, PREDICTED[index]);
    } else if (type === 4) {
      const past = () => bits(1) && (at += 14 + Math.min(bands, 40));
      past();
      if (pair) past();
    } else throw NOT;
  }
  return { short, bands, groups: [1], ends };
}
/** Reads one frame, and says whether there's a channel of sound in it. */
function frame(index, type) {
  let sounds = false;
  for (;;) {
    if (at + 3 > stop) throw NOT;
    const kind = bits(3);
    if (kind === 7) return sounds;
    if (kind === 0 || kind === 3) {
      at += 4;
      sounds = true;
      channel(index, type, null);
    } else if (kind === 1) {
      at += 4;
      sounds = true;
      let shared = null;
      if (bits(1)) {
        shared = windows(index, type, true);
        const mid = bits(2);
        if (mid === 3) throw NOT;
        if (mid === 1) at += shared.groups.length * shared.bands;
      }
      channel(index, type, shared);
      channel(index, type, shared);
    } else if (kind === 2) {
      // A coupling channel: hardly any encoder writes one, so a file with
      // one has no length.
      throw NOT;
    } else if (kind === 4) {
      at += 4;
      const even = bits(1);
      let n = bits(8);
      if (n === 255) n += bits(8);
      if (even) align();
      at += n * 8;
    } else if (kind === 5) {
      at += 10;
      const n = bits(4) + bits(4) + bits(4);
      const low = bits(2),
        data = bits(3),
        joined = bits(4);
      if (bits(1)) at += 4;
      if (bits(1)) at += 4;
      if (bits(1)) at += 3;
      at += n * 5 + low * 4 + data * 4 + joined * 5;
      align();
      const words = bits(8);
      at += words * 8;
    } else {
      let n = bits(4);
      if (n === 15) n += bits(8) - 1;
      at += n * 8;
    }
    if (at > stop) throw NOT;
  }
}
/** How many AAC frames `bytes`[from, to) holds, one after another, at the
    sampling rate numbered `index` (ADTS_RATES) and of object type `type`:
    0 when it doesn't start with one, and Infinity when something is left
    after them that isn't one. (Zeros after the last are padding.) `sounding`:
    only ones with sound in them, for telling whether bytes are AAC at all:
    an empty one is a few bytes, and random ones look like it. */
export function aacFrames(bytes, from, to, index, type = 2, sounding = false) {
  if (!(index >= 0 && index <= 12)) return 0;
  if (!books) ready();
  b = bytes;
  at = from * 8;
  stop = to * 8;
  let n = 0;
  try {
    for (;;) {
      if (!frame(index, type) && sounding) throw NOT;
      align();
      if (at > stop) return n;
      n++;
      let p = at >> 3;
      while (p < to && !b[p]) p++;
      if (p >= to) return n;
    }
  } catch (e) {
    if (e !== NOT) throw e;
    return n ? Infinity : 0;
  } finally {
    b = null;
  }
}
