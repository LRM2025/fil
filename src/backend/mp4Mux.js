/* A small MP4 writer for one H.264 video track as the browser's
   VideoEncoder makes it (AVC format: each sample's units length-prefixed,
   the decoder's setup as an avcC record): ftyp, then moov, so it plays as
   it loads, then every sample in one mdat. Frames go at a steady rate, in
   order (no B-frames), with no sound. */

const TIMESCALE = 90000;

function join(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
const u16 = (n) => new Uint8Array([(n >>> 8) & 255, n & 255]);
const u32 = (n) =>
  new Uint8Array([
    (n >>> 24) & 255,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
  ]);
const ascii = (s) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
const zeros = (n) => new Uint8Array(n);
function box(type, ...parts) {
  const body = join(parts.flat());
  return join([u32(8 + body.length), ascii(type), body]);
}
const full = (type, version, flags, ...parts) =>
  box(
    type,
    new Uint8Array([
      version,
      (flags >>> 16) & 255,
      (flags >>> 8) & 255,
      flags & 255,
    ]),
    ...parts,
  );
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32);

/** An MP4 file (bytes) of `samples` ({ data: bytes, key: a keyframe }, in
    order), `width` × `height`, `fps` frames a second, with the encoder's
    avcC `description`. */
export function muxMp4({ width, height, fps, description, samples }) {
  if (!samples.length) throw new Error('There are no frames to write.');
  if (!description?.length) throw new Error('The encoder gave no H.264 setup.');
  const n = samples.length;
  const delta = Math.round(TIMESCALE / fps);
  const dur = delta * n;
  const ms = Math.round((dur / TIMESCALE) * 1000);
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const ftyp = box(
    'ftyp',
    ascii('isom'),
    u32(0x200),
    ascii('isom'),
    ascii('iso2'),
    ascii('avc1'),
    ascii('mp41'),
  );
  const moovAt = (offset) =>
    box(
      'moov',
      full(
        'mvhd',
        0,
        0,
        u32(0),
        u32(0),
        u32(1000),
        u32(ms),
        u32(0x10000),
        u16(0x100),
        zeros(10),
        ...MATRIX,
        zeros(24),
        u32(2),
      ),
      box(
        'trak',
        full(
          'tkhd',
          0,
          3,
          u32(0),
          u32(0),
          u32(1),
          u32(0),
          u32(ms),
          zeros(8),
          zeros(8),
          ...MATRIX,
          u32(width * 0x10000),
          u32(height * 0x10000),
        ),
        box(
          'mdia',
          full(
            'mdhd',
            0,
            0,
            u32(0),
            u32(0),
            u32(TIMESCALE),
            u32(dur),
            u16(0x55c4),
            u16(0),
          ),
          full(
            'hdlr',
            0,
            0,
            u32(0),
            ascii('vide'),
            zeros(12),
            ascii('VideoHandler'),
            zeros(1),
          ),
          box(
            'minf',
            full('vmhd', 0, 1, zeros(8)),
            box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
            box(
              'stbl',
              full(
                'stsd',
                0,
                0,
                u32(1),
                box(
                  'avc1',
                  zeros(6),
                  u16(1),
                  zeros(16),
                  u16(width),
                  u16(height),
                  u32(0x480000),
                  u32(0x480000),
                  u32(0),
                  u16(1),
                  zeros(32),
                  u16(0x18),
                  u16(0xffff),
                  box('avcC', description),
                  box('pasp', u32(1), u32(1)),
                ),
              ),
              full('stts', 0, 0, u32(1), u32(n), u32(delta)),
              // Every frame a keyframe: no stss at all.
              keys.length < n
                ? full('stss', 0, 0, u32(keys.length), ...keys.map(u32))
                : zeros(0),
              full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)),
              full(
                'stsz',
                0,
                0,
                u32(0),
                u32(n),
                ...samples.map((s) => u32(s.data.length)),
              ),
              full('stco', 0, 0, u32(1), u32(offset)),
            ),
          ),
        ),
      ),
    );
  // The samples start after the moov and mdat's own header.
  const moov = moovAt(ftyp.length + moovAt(0).length + 8);
  const data = join(samples.map((s) => s.data));
  return join([ftyp, moov, u32(8 + data.length), ascii('mdat'), data]);
}
