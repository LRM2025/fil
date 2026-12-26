/* Small sound and video files made in memory, for tests of what's measured
   from a stored file (server/realLength.js). */

/** A WAV `seconds` long: 8 kHz, 8 bits, mono. `byteRate`: what it says. */
export function wavOf(seconds, { byteRate = 8000 } = {}) {
  const n = Math.round(seconds * 8000);
  const b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0, 'latin1');
  b.writeUInt32LE(36 + n, 4);
  b.write('WAVEfmt ', 8, 'latin1');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(byteRate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write('data', 36, 'latin1');
  b.writeUInt32LE(n, 40);
  return b;
}
/** An MP3 `seconds` long at 8 kbps, 8 kHz (72 ms a frame). `says`: the
    frames its header counts, when it has one. */
export function mp3Of(seconds, { says } = {}) {
  const frames = Math.round(seconds / 0.072);
  const b = Buffer.alloc(frames * 72);
  for (let i = 0; i < frames; i++) b.set([0xff, 0xe3, 0x18, 0xc0], i * 72);
  if (says) {
    b.write('Info', 13, 'latin1');
    b.writeUInt32BE(1, 17);
    b.writeUInt32BE(says, 21);
  }
  return b;
}
const box = (type, ...body) => {
  const inside = Buffer.concat(body);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + inside.length);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, inside]);
};
const words = (...n) => {
  const b = Buffer.alloc(n.length * 4);
  n.forEach((v, i) => b.writeUInt32BE(v, i * 4));
  return b;
};
// A silent AAC frame (one channel, no bands), as any encoder writes silence.
const QUIET = Buffer.from([0x01, 0x18, 0x20, 0x07]);
const AAC_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025,
  8000,
];
/** What an AAC track tells its decoder (esds): AAC LC at `rate`, mono. */
const aacAt = (rate) => {
  const part = (tag, ...body) => {
    const b = Buffer.concat(body);
    return Buffer.concat([Buffer.from([tag, b.length]), b]);
  };
  const asc = (2 << 11) | (AAC_RATES.indexOf(rate) << 7) | (1 << 3);
  return box(
    'esds',
    words(0),
    part(
      3,
      Buffer.from([0, 1, 0]),
      part(
        4,
        Buffer.from([0x40, 0x15, 0, 0, 0]),
        words(0, 0),
        part(5, Buffer.from([asc >> 8, asc & 255])),
      ),
      part(6, Buffer.from([2])),
    ),
  );
};
/** One of an MP4's tracks, numbered `id`: mp4Of's frames, or packets at
    `rate`, all in one chunk `at` in the file. */
function trackOf(id, seconds, frames, rate, at) {
  const kind = Buffer.from(rate ? 'soun' : 'vide', 'latin1');
  const entry = rate
    ? box(
        'mp4a',
        words(0, 1, 0, 0),
        Buffer.from([0, 1, 0, 16, 0, 0, 0, 0]),
        words(rate * 65536),
        aacAt(rate),
      )
    : box('avc1', Buffer.alloc(78));
  // (A picture's clock is one its frames fill exactly.)
  const scale = rate || Math.round((frames * 1000) / seconds),
    each = rate ? 1024 : 1000;
  return box(
    'trak',
    box('tkhd', words(0, 0, 0, id), Buffer.alloc(68)),
    box(
      'mdia',
      box('mdhd', words(0, 0, 0, scale, Math.round(seconds * scale), 0)),
      box('hdlr', words(0, 0), kind, Buffer.alloc(13)),
      box(
        'minf',
        box(
          'stbl',
          box('stsd', words(0, 1), entry),
          box('stts', words(0, 1, frames, each)),
          box('stsc', words(0, 1, 1, frames, 1)),
          box('stsz', words(0, rate ? QUIET.length : 1, frames)),
          box('stco', words(0, 1, at)),
        ),
      ),
    ),
  );
}
/** An MP4 of `frames` frames whose index says `seconds` (`talk`: with a sound
    track too), or an M4A (`rate` given) of `frames` AAC packets at that
    rate. A player finds every one where the index says: its sound is real
    silence, its pictures a byte each. */
export function mp4Of(
  seconds,
  { frames = Math.round(seconds * 30), rate = 0, talk = false } = {},
) {
  const spoken = talk ? Math.floor((seconds * 48000) / 1024) : 0;
  const top = box(
    'ftyp',
    Buffer.from(rate ? 'M4A ' : 'isom', 'latin1'),
    words(0),
  );
  const first = rate
    ? Buffer.alloc(frames * QUIET.length, QUIET)
    : Buffer.alloc(frames, 1);
  const index = (at) =>
    box(
      'moov',
      box(
        'mvhd',
        words(0, 0, 0, 1000, Math.round(seconds * 1000)),
        Buffer.alloc(80),
      ),
      trackOf(1, seconds, frames, rate, at),
      ...(talk ? [trackOf(2, seconds, spoken, 48000, at + first.length)] : []),
    );
  const at = top.length + index(0).length + 8;
  return Buffer.concat([
    top,
    index(at),
    box('mdat', first, Buffer.alloc(spoken * QUIET.length, QUIET)),
  ]);
}
/** `body` as storage answers a request for part of it (its Range). */
export function partOf(body, init = {}) {
  const m = /bytes=(\d+)-(\d+)/.exec(
    new Headers(init.headers).get('range') || '',
  );
  if (!m) return new Response(body);
  const part = body.subarray(Number(m[1]), Number(m[2]) + 1);
  return new Response(part, {
    status: 206,
    headers: {
      'content-range': `bytes ${m[1]}-${Number(m[1]) + part.length - 1}/${body.length}`,
    },
  });
}
