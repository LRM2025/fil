/* Audio and video files as their bytes say they are, never as their names
   or senders say: WAV (RIFF/WAVE), MP3 (an ID3 tag or MPEG frames), AAC
   (ADTS frames), M4A, MP4 and MOV (ISO boxes from `ftyp`), Ogg (Vorbis, Opus
   or FLAC inside), FLAC (`fLaC`) and WebM (EBML). Each comes with its length
   when the file says it, for the library and for agents. Images are read by
   sharp instead (server/mcpTools.js). */

import { FILE_MAX } from '../src/data/fileSizes.js';

// What one file may be. Files over 4 MB reach storage directly
// (upload_file's direct address).
export const AUDIO_MAX = FILE_MAX;
export const VIDEO_MAX = FILE_MAX;
export const mediaMax = (kind) => (kind === 'video' ? VIDEO_MAX : AUDIO_MAX);

export const MEDIA_FORMATS = {
  wav: { kind: 'audio', mime: 'audio/wav', ext: 'wav', label: 'WAV' },
  mp3: { kind: 'audio', mime: 'audio/mpeg', ext: 'mp3', label: 'MP3' },
  aac: { kind: 'audio', mime: 'audio/aac', ext: 'aac', label: 'AAC' },
  m4a: { kind: 'audio', mime: 'audio/mp4', ext: 'm4a', label: 'M4A' },
  ogg: { kind: 'audio', mime: 'audio/ogg', ext: 'ogg', label: 'OGG' },
  opus: { kind: 'audio', mime: 'audio/ogg', ext: 'opus', label: 'Opus' },
  flac: { kind: 'audio', mime: 'audio/flac', ext: 'flac', label: 'FLAC' },
  weba: { kind: 'audio', mime: 'audio/webm', ext: 'weba', label: 'WebM' },
  mp4: { kind: 'video', mime: 'video/mp4', ext: 'mp4', label: 'MP4' },
  mov: { kind: 'video', mime: 'video/quicktime', ext: 'mov', label: 'MOV' },
  webm: { kind: 'video', mime: 'video/webm', ext: 'webm', label: 'WebM' },
};
/** The MIME type a file's name suggests, for sending it to storage. */
export function mimeForName(name = '') {
  const ext = /\.(\w{2,5})$/.exec(name)?.[1]?.toLowerCase();
  if (ext === 'oga') return 'audio/ogg';
  const f = Object.values(MEDIA_FORMATS).find((x) => x.ext === ext);
  return f ? f.mime : 'application/octet-stream';
}
/** "WAV" for a stored file's MIME type (and name, where types are shared). */
export function formatLabel(mime = '', name = '') {
  if (/\.opus$/i.test(name)) return 'Opus';
  const m = String(mime).split(';')[0].toLowerCase();
  if (m === 'audio/x-wav' || m === 'audio/wave') return 'WAV';
  if (m === 'audio/mp3') return 'MP3';
  if (m === 'audio/x-m4a') return 'M4A';
  if (m === 'audio/x-flac') return 'FLAC';
  const f = Object.values(MEDIA_FORMATS).find((x) => x.mime === m);
  return f ? f.label : m.split('/')[1]?.toUpperCase() || '';
}
/** "1.2 s", "1:05": a length in seconds, as the studio writes it. */
export function lengthLabel(seconds) {
  if (typeof seconds !== 'number' || !(seconds >= 0)) return '';
  if (seconds < 60) return `${+seconds.toFixed(seconds < 10 ? 2 : 1)} s`;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const ascii = (b, at, n) =>
  at >= 0 && at + n <= b.length ? b.toString('latin1', at, at + n) : '';
const known = (s) => (Number.isFinite(s) && s > 0 ? s : null);
const result = (format, info = {}) => ({
  ...MEDIA_FORMATS[format],
  format,
  duration: known(info.duration),
  rate: info.rate || null,
  channels: info.channels || null,
});

/** What an audio or video file is, from its bytes: its kind, format, MIME
    type and extension, and its length in seconds (null when it doesn't
    say), sample rate and channels where read, and for an MP4, MOV or WebM
    video whether it has a sound track (`audio`). Null for anything else,
    whatever its name says. `body` may be only the file's start when
    `total` gives its whole size (see sniffRange). */
export function sniffMedia(body, { total } = {}) {
  const b = Buffer.isBuffer(body) ? body : Buffer.from(body || []);
  if (b.length < 12) return null;
  const size = Math.max(b.length, total || 0);
  try {
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WAVE')
      return wav(b, size);
    if (ascii(b, 4, 4) === 'ftyp') return isoMedia(b);
    if (ascii(b, 0, 4) === 'OggS') return ogg(b);
    if (b.readUInt32BE(0) === 0x1a45dfa3) return webm(b);
    // FLAC, MP3 and AAC may follow ID3 tags.
    const start = afterId3(b);
    if (ascii(b, start, 4) === 'fLaC') return flac(b, start);
    return mpeg(b, start, size) || adts(b, start, size);
  } catch {
    return null;
  }
}

// How much of a stored file sniffRange reads: its start, its last Ogg page,
// and at most this much of an MP4's index.
export const HEAD = 512 * 1024;
const TAIL = 64 * 1024;
const INDEX_MAX = 8 * 1024 * 1024;
/** sniffMedia for a file read in ranges (`read(start, end)` gives bytes
    start to end, inclusive), `total` bytes long: its start; an MP4's index
    (moov) wherever it is; an Ogg stream's last page. A stored upload is
    checked without moving the whole file. A video whose index says no
    length (a browser's recording) is measured from its end (recordedLength). */
export async function sniffRange(read, total, { first = HEAD } = {}) {
  const head = await read(0, Math.min(total, first) - 1);
  const info = await sniffStart(read, total, head, first);
  if (!info || info.duration || info.kind !== 'video') return info;
  return {
    ...info,
    duration: known(
      await recordedLength(read, total, head, info.format).catch(() => null),
    ),
  };
}
async function sniffStart(read, total, head, first) {
  if (head.length >= total) return sniffMedia(head);
  if (ascii(head, 4, 4) === 'ftyp') {
    // Box by box from the start, reading headers past what's read, to
    // the index; then the file is its ftyp and its moov.
    let ftyp = null;
    for (let p = 0, step = 0; p + 8 <= total && step < 64; step++) {
      const h =
        p + 16 <= head.length
          ? head.subarray(p, p + 16)
          : await read(p, Math.min(total, p + 16) - 1);
      let size = h.readUInt32BE(0);
      const type = ascii(h, 4, 4);
      if (size === 1 && h.length >= 16) size = Number(h.readBigUInt64BE(8));
      else if (size === 0) size = total - p;
      if (size < 8) return null;
      if (type === 'ftyp' && p + size <= head.length)
        ftyp = head.subarray(p, p + size);
      if (type === 'moov') {
        if (!ftyp || size > INDEX_MAX) return null;
        const moov =
          p + size <= head.length
            ? head.subarray(p, p + size)
            : await read(p, p + size - 1);
        return sniffMedia(Buffer.concat([ftyp, moov]));
      }
      p += size;
    }
    return null;
  }
  if (ascii(head, 0, 4) === 'OggS')
    return sniffMedia(
      Buffer.concat([
        head,
        await read(Math.max(head.length, total - TAIL), total - 1),
      ]),
    );
  // A large ID3 tag (cover art) can run past what's read: then the audio
  // after it, measured against what's left.
  if (ascii(head, 0, 3) === 'ID3') {
    const start = afterId3(head);
    if (start > head.length - 1024 && start < total)
      return sniffMedia(await read(start, Math.min(total, start + first) - 1), {
        total: total - start,
      });
  }
  return sniffMedia(head, { total });
}

/* ---------- WAV ---------- */

function wav(b, total) {
  let fmt = null;
  for (let p = 12; p + 8 <= b.length; ) {
    const id = ascii(b, p, 4),
      size = b.readUInt32LE(p + 4),
      at = p + 8;
    if (id === 'fmt ' && size >= 16 && at + 16 <= b.length)
      fmt = {
        channels: b.readUInt16LE(at + 2),
        rate: b.readUInt32LE(at + 4),
        byteRate: b.readUInt32LE(at + 8),
      };
    if (id === 'data') {
      if (!fmt?.channels || !fmt.rate || !fmt.byteRate) return null;
      // A stream's header may leave the size open (0 or all ones).
      const data =
        size && size !== 0xffffffff ? Math.min(size, total - at) : total - at;
      return result('wav', {
        duration: data / fmt.byteRate,
        rate: fmt.rate,
        channels: fmt.channels,
      });
    }
    p = at + size + (size & 1);
  }
  return null;
}

/* ---------- ID3, MP3 and AAC ---------- */

/** Where audio starts after any ID3v2 tags. Only the tags there are
    (versions 2 to 4, their size in 7-bit bytes): players look past one of
    no known version for the sound in it, so it's never skipped as a tag. */
export function afterId3(b) {
  let p = 0;
  while (ascii(b, p, 3) === 'ID3' && p + 10 <= b.length) {
    if (b[p + 3] < 2 || b[p + 3] > 4 || b[p + 4] === 0xff) break;
    if ((b[p + 6] | b[p + 7] | b[p + 8] | b[p + 9]) & 0x80) break;
    const size =
      ((b[p + 6] & 0x7f) << 21) |
      ((b[p + 7] & 0x7f) << 14) |
      ((b[p + 8] & 0x7f) << 7) |
      (b[p + 9] & 0x7f);
    p += 10 + size + (b[p + 5] & 0x10 ? 10 : 0);
  }
  return p;
}
const KBPS = {
  '1-1': [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  '1-2': [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  '1-3': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '2-1': [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  '2-2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
KBPS['2-3'] = KBPS['2-2'];
const MPEG_RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000] };
MPEG_RATES[0] = [11025, 12000, 8000];
/** An MPEG audio frame header at `p`, or null. */
export function frameAt(b, p) {
  if (p + 4 > b.length || b[p] !== 0xff || (b[p + 1] & 0xe0) !== 0xe0)
    return null;
  const version = (b[p + 1] >> 3) & 3, // 3: MPEG-1, 2: MPEG-2, 0: MPEG-2.5
    layer = 4 - ((b[p + 1] >> 1) & 3), // 1, 2 or 3
    index = b[p + 2] >> 4,
    rateIndex = (b[p + 2] >> 2) & 3;
  if (version === 1 || layer === 4 || index === 0 || index === 15) return null;
  if (rateIndex === 3) return null;
  const v = version === 3 ? 1 : 2;
  const kbps = KBPS[`${v}-${layer}`][index],
    rate = MPEG_RATES[version][rateIndex],
    pad = (b[p + 2] >> 1) & 1;
  const length =
    layer === 1
      ? Math.floor((12 * kbps * 1000) / rate + pad) * 4
      : Math.floor(((layer === 3 && v === 2 ? 72 : 144) * kbps * 1000) / rate) +
        pad;
  const samples = layer === 1 ? 384 : layer === 3 && v === 2 ? 576 : 1152;
  const channels = b[p + 3] >> 6 === 3 ? 1 : 2;
  return { version, layer, kbps, rate, length, samples, channels };
}
/** MP3 (or MP2): three frames in a row that agree, near the start. */
function mpeg(b, start, total) {
  const end = Math.min(b.length - 4, start + 8192);
  for (let p = start; p < end; p++) {
    const f = frameAt(b, p);
    if (!f || f.length < 24) continue;
    let q = p,
      ok = 0;
    while (ok < 3) {
      const g = frameAt(b, q);
      if (!g || g.version !== f.version || g.layer !== f.layer) break;
      if (g.rate !== f.rate) break;
      ok++;
      q += g.length;
      if (q >= b.length) break;
    }
    // A clip only a frame or two long is nothing but its frames: they start
    // where its audio does and end where the whole file does. (One header
    // found anywhere ends exactly at the end of about 1 in 6,000 random
    // 4 KB files.)
    const clip =
      ok >= 1 && p === start && total === b.length && q === b.length - tail(b);
    if (ok < 3 && !clip) continue;
    return result('mp3', {
      duration: mpegLength(b, p, f, total),
      rate: f.rate,
      channels: f.channels,
    });
  }
  return null;
}
/** An ID3v1 tag's 128 bytes at the end, if there is one. */
const tail = (b) => (ascii(b, b.length - 128, 3) === 'TAG' ? 128 : 0);
function mpegLength(b, p, f, total) {
  // A Xing or Info header (VBR, and LAME's CBR) counts the frames; so does
  // Fraunhofer's VBRI.
  const side =
    f.version === 3 ? (f.channels === 1 ? 17 : 32) : f.channels === 1 ? 9 : 17;
  const x = p + 4 + side;
  const tag = ascii(b, x, 4);
  if ((tag === 'Xing' || tag === 'Info') && b.readUInt32BE(x + 4) & 1) {
    const flags = b.readUInt32BE(x + 4);
    let samples = b.readUInt32BE(x + 8) * f.samples;
    // LAME's tag after it says how much silence the encoder added at
    // either end (12 bits each), which players skip.
    const lame =
      x +
      12 +
      (flags & 2 ? 4 : 0) +
      (flags & 4 ? 100 : 0) +
      (flags & 8 ? 4 : 0);
    if (
      /^(LAME|Lavc|Lavf|L3.9)/.test(ascii(b, lame, 4)) &&
      lame + 24 <= b.length
    ) {
      const d = (b[lame + 21] << 4) | (b[lame + 22] >> 4),
        pad = ((b[lame + 22] & 0xf) << 8) | b[lame + 23];
      if (d + pad < samples) samples -= d + pad;
    }
    return samples / f.rate;
  }
  if (ascii(b, p + 36, 4) === 'VBRI')
    return (b.readUInt32BE(p + 36 + 14) * f.samples) / f.rate;
  const end = total > b.length ? total : b.length - tail(b);
  return ((end - p) * 8) / (f.kbps * 1000);
}
export const ADTS_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025,
  8000, 7350,
];
/** Raw AAC: ADTS frames, all counted for the length (or, when only the
    file's start was read, those counted spread over its size). */
function adts(b, start, total) {
  let p = start,
    frames = 0,
    blocks = 0,
    rate = 0,
    channels = 0;
  while (p + 7 <= b.length) {
    if (b[p] !== 0xff || (b[p + 1] & 0xf6) !== 0xf0) break;
    const ri = (b[p + 2] >> 2) & 0xf;
    const len = ((b[p + 3] & 3) << 11) | (b[p + 4] << 3) | (b[p + 5] >> 5);
    if (ri > 12 || len < 7) break;
    if (frames && ADTS_RATES[ri] !== rate) break;
    rate = ADTS_RATES[ri];
    channels = ((b[p + 2] & 1) << 2) | (b[p + 3] >> 6);
    blocks += (b[p + 6] & 3) + 1;
    frames++;
    p += len;
  }
  if (frames < 3 && !(frames && p === b.length)) return null;
  const read = (blocks * 1024) / rate;
  return result('aac', {
    duration: total > b.length ? (read * (total - start)) / (p - start) : read,
    rate,
    channels,
  });
}

/* ---------- FLAC and Ogg ---------- */

/** FLAC's STREAMINFO, at `at`: sample rate, channels, total samples. */
function streamInfo(b, at) {
  if (at + 18 > b.length) return null;
  const rate = (b[at + 10] << 12) | (b[at + 11] << 4) | (b[at + 12] >> 4);
  const channels = ((b[at + 12] >> 1) & 7) + 1;
  const total = (b[at + 13] & 0xf) * 2 ** 32 + b.readUInt32BE(at + 14);
  return rate ? { rate, channels, total } : null;
}
function flac(b, start) {
  // The first metadata block is STREAMINFO (type 0).
  if ((b[start + 4] & 0x7f) !== 0) return null;
  const s = streamInfo(b, start + 8);
  if (!s) return null;
  return result('flac', {
    duration: s.total / s.rate,
    rate: s.rate,
    channels: s.channels,
  });
}
function ogg(b) {
  // The first page opens the stream, and its first packet says the codec.
  if (b[4] !== 0 || !(b[5] & 2)) return null;
  const serial = b.readUInt32LE(14),
    segments = b[26];
  const at = 27 + segments;
  if (at + 8 > b.length) return null;
  let format,
    rate,
    channels,
    skip = 0;
  if (b[at] === 1 && ascii(b, at + 1, 6) === 'vorbis') {
    format = 'ogg';
    channels = b[at + 11];
    rate = b.readUInt32LE(at + 12);
  } else if (ascii(b, at, 8) === 'OpusHead') {
    format = 'opus';
    channels = b[at + 9];
    skip = b.readUInt16LE(at + 10);
    rate = 48000;
  } else if (b[at] === 0x7f && ascii(b, at + 1, 4) === 'FLAC') {
    format = 'ogg';
    const s = streamInfo(b, at + 17);
    if (!s) return null;
    ({ rate, channels } = s);
  } else if (ascii(b, at, 8) === 'Speex   ') {
    format = 'ogg';
    rate = b.readUInt32LE(at + 36);
    channels = b.readUInt32LE(at + 48);
  } else return null; // Theora (video) and others aren't taken
  if (!rate) return null;
  // The last page of this stream says how many samples there were.
  let granule = null;
  for (let p = b.length - 27; p >= 0 && granule == null; p--) {
    if (b[p] !== 0x4f || ascii(b, p, 4) !== 'OggS') continue;
    if (b.readUInt32LE(p + 14) !== serial) continue;
    const g = b.readBigInt64LE(p + 6);
    if (g >= 0n) granule = Number(g);
  }
  return result(format, {
    duration: granule != null ? (granule - skip) / rate : null,
    rate: format === 'opus' ? b.readUInt32LE(at + 12) || 48000 : rate,
    channels,
  });
}

/* ---------- MP4, M4A and MOV ---------- */

/** The boxes in b[from, to): type, where its body starts and ends. */
export function boxes(b, from, to) {
  const out = [];
  for (let p = from; p + 8 <= to; ) {
    let size = b.readUInt32BE(p),
      head = 8;
    const type = ascii(b, p + 4, 4);
    if (size === 1) {
      if (p + 16 > to) break;
      size = Number(b.readBigUInt64BE(p + 8));
      head = 16;
    } else if (size === 0) size = to - p;
    if (size < head) break;
    out.push({ type, at: p + head, end: Math.min(p + size, to) });
    p += size;
  }
  return out;
}
const child = (b, box, type) =>
  box && boxes(b, box.at, box.end).find((x) => x.type === type);
const AUDIO_BRANDS = ['M4A ', 'M4B ', 'M4P ', 'F4A ', 'F4B '];
function isoMedia(b) {
  const brand = ascii(b, 8, 4);
  const top = boxes(b, 0, b.length);
  const moov = top.find((x) => x.type === 'moov');
  // Without its index a file can't play; HEIC and AVIF pictures have none.
  if (!moov) return null;
  let duration = null;
  const mvhd = child(b, moov, 'mvhd');
  if (mvhd) {
    const v1 = b[mvhd.at] === 1;
    const scale = b.readUInt32BE(mvhd.at + (v1 ? 20 : 12));
    const units = v1
      ? Number(b.readBigUInt64BE(mvhd.at + 24))
      : b.readUInt32BE(mvhd.at + 16);
    if (scale && units !== 0xffffffff) duration = units / scale;
  }
  const handlers = boxes(b, moov.at, moov.end)
    .filter((x) => x.type === 'trak')
    .map((t) => {
      const hdlr = child(b, child(b, t, 'mdia'), 'hdlr');
      return hdlr ? ascii(b, hdlr.at + 8, 4) : '';
    });
  const video = handlers.includes('vide'),
    audio = handlers.includes('soun');
  if (!video && !audio) return null;
  if (video && !AUDIO_BRANDS.includes(brand))
    return { ...result(brand === 'qt  ' ? 'mov' : 'mp4', { duration }), audio };
  return audio ? result('m4a', { duration }) : null;
}

/* ---------- WebM ---------- */

/** An EBML element ID at `p`: its value with the marker, and length. */
export function ebmlId(b, p) {
  const first = b[p];
  const n =
    first >= 0x80
      ? 1
      : first >= 0x40
        ? 2
        : first >= 0x20
          ? 3
          : first >= 0x10
            ? 4
            : 0;
  if (!n || p + n > b.length) return null;
  let v = 0;
  for (let i = 0; i < n; i++) v = v * 256 + b[p + i];
  return { v, n };
}
/** An EBML size at `p`: its value (Infinity when unknown), and length. */
export function ebmlSize(b, p) {
  const first = b[p];
  let n = 1;
  while (n <= 8 && !(first & (0x80 >> (n - 1)))) n++;
  if (n > 8 || p + n > b.length) return null;
  let v = first & (0xff >> n),
    ones = v === 0xff >> n;
  for (let i = 1; i < n; i++) {
    v = v * 256 + b[p + i];
    if (b[p + i] !== 0xff) ones = false;
  }
  return { v: ones ? Infinity : v, n };
}
/** The elements in b[from, to): id, where its body starts and ends. */
function elements(b, from, to) {
  const out = [];
  for (let p = from; p < to; ) {
    const id = ebmlId(b, p);
    const size = id && ebmlSize(b, p + id.n);
    if (!size) break;
    const at = p + id.n + size.n;
    const end = Math.min(size.v === Infinity ? to : at + size.v, to);
    out.push({ id: id.v, at, end });
    // Media data: everything needed comes before it.
    if (id.v === 0x1f43b675) break;
    p = end;
  }
  return out;
}
const uintOf = (b, e) => {
  let v = 0;
  for (let p = e.at; p < e.end; p++) v = v * 256 + b[p];
  return v;
};
function webm(b) {
  const [head, segment] = elements(b, 0, b.length);
  const doc = elements(b, head.at, head.end).find((e) => e.id === 0x4282);
  if (!doc || ascii(b, doc.at, doc.end - doc.at) !== 'webm') return null;
  if (!segment || segment.id !== 0x18538067) return null;
  const parts = elements(b, segment.at, segment.end);
  let duration = null,
    scale = 1e6;
  const types = new Set();
  for (const part of parts) {
    if (part.id === 0x1549a966)
      for (const e of elements(b, part.at, part.end)) {
        if (e.id === 0x2ad7b1) scale = uintOf(b, e) || scale;
        if (e.id === 0x4489)
          duration =
            e.end - e.at === 4 ? b.readFloatBE(e.at) : b.readDoubleBE(e.at);
      }
    if (part.id === 0x1654ae6b)
      for (const track of elements(b, part.at, part.end))
        for (const e of elements(b, track.at, track.end))
          if (e.id === 0x83) types.add(uintOf(b, e));
  }
  if (!types.has(1) && !types.has(2)) return null;
  const found = result(types.has(1) ? 'webm' : 'weba', {
    duration: duration != null ? (duration * scale) / 1e9 : null,
  });
  return types.has(1) ? { ...found, audio: types.has(2) } : found;
}

/* ---------- A recording's length, from its end ---------- */

// A browser's MediaRecorder writes MP4 in fragments, its index saying no
// length, and WebM with no Duration: either runs to where its last fragment
// (moof) or cluster ends, found in this much of its end, then more.
const END_READS = [1, 4, 16].map((mb) => mb * 1024 * 1024);
/** How long recorded video `format` (`total` bytes, `head` its start, `read`
    as sniffRange's) runs, in seconds, from its last fragment or cluster;
    null when none is found. */
export async function recordedLength(read, total, head, format) {
  const iso = format === 'mp4' || format === 'mov';
  if (!iso && format !== 'webm') return null;
  const tracks = iso ? isoTracks(head) : null;
  if (iso && !tracks.size) return null;
  const scale = iso ? 0 : webmScale(head);
  for (const n of END_READS) {
    const start = Math.max(0, total - n);
    const tail = head.length >= total ? head : await read(start, total - 1);
    const end = iso
      ? lastFragmentEnd(tail, tracks)
      : lastClusterEnd(tail, scale);
    if (end) return end;
    if (!start || head.length >= total) break;
  }
  return null;
}
/** An MP4's tracks from the index in `b` (its start): track ID → its
    timescale, default sample length (trex) and whether it's the picture. */
function isoTracks(b) {
  const out = new Map();
  const moov = boxes(b, 0, b.length).find((x) => x.type === 'moov');
  if (!moov) return out;
  const inMoov = boxes(b, moov.at, moov.end);
  for (const trak of inMoov.filter((x) => x.type === 'trak')) {
    const tkhd = child(b, trak, 'tkhd'),
      mdhd = child(b, child(b, trak, 'mdia'), 'mdhd');
    if (!tkhd || !mdhd || mdhd.end - mdhd.at < 24) continue;
    const id = b.readUInt32BE(tkhd.at + (b[tkhd.at] === 1 ? 20 : 12));
    const scale = b.readUInt32BE(mdhd.at + (b[mdhd.at] === 1 ? 20 : 12));
    const hdlr = child(b, child(b, trak, 'mdia'), 'hdlr');
    if (scale)
      out.set(id, {
        scale,
        each: 0,
        video: !!hdlr && ascii(b, hdlr.at + 8, 4) === 'vide',
      });
  }
  const mvex = inMoov.find((x) => x.type === 'mvex');
  for (const trex of mvex
    ? boxes(b, mvex.at, mvex.end).filter((x) => x.type === 'trex')
    : []) {
    const t = out.get(b.readUInt32BE(trex.at + 4));
    if (t) t.each = b.readUInt32BE(trex.at + 12);
  }
  return out;
}
/** Where the last whole fragment in `t` ends, in seconds: its start (tfdt)
    and samples (trun), the picture's where there is one (a sound's padding
    runs on past it), else the longest track's. */
function lastFragmentEnd(t, tracks) {
  const picture = [...tracks.values()].some((x) => x.video);
  for (
    let p = t.lastIndexOf('moof');
    p >= 4;
    p = t.lastIndexOf('moof', p - 1)
  ) {
    const at = p - 4,
      size = t.readUInt32BE(at);
    if (size < 16 || at + size > t.length) continue;
    let end = 0;
    for (const traf of boxes(t, at + 8, at + size).filter(
      (x) => x.type === 'traf',
    )) {
      const tfhd = child(t, traf, 'tfhd'),
        tfdt = child(t, traf, 'tfdt');
      if (!tfhd || !tfdt) continue;
      const flags = t.readUIntBE(tfhd.at + 1, 3);
      const track = tracks.get(t.readUInt32BE(tfhd.at + 4));
      if (!track || (picture && !track.video)) continue;
      const q = tfhd.at + 8 + (flags & 0x1 ? 8 : 0) + (flags & 0x2 ? 4 : 0);
      const each = flags & 0x8 ? t.readUInt32BE(q) : track.each;
      let units =
        t[tfdt.at] === 1
          ? Number(t.readBigUInt64BE(tfdt.at + 4))
          : t.readUInt32BE(tfdt.at + 4);
      for (const trun of boxes(t, traf.at, traf.end).filter(
        (x) => x.type === 'trun',
      )) {
        const f = t.readUIntBE(trun.at + 1, 3),
          count = t.readUInt32BE(trun.at + 4);
        if (!(f & 0x100)) {
          units += count * each;
          continue;
        }
        // Each sample's fields, its length first.
        const per =
          4 * [0x100, 0x200, 0x400, 0x800].filter((k) => f & k).length;
        let r = trun.at + 8 + (f & 0x1 ? 4 : 0) + (f & 0x4 ? 4 : 0);
        for (let i = 0; i < count && r + 4 <= trun.end; i++, r += per)
          units += t.readUInt32BE(r);
      }
      end = Math.max(end, units / track.scale);
    }
    if (end > 0) return end;
  }
  return null;
}
/** A WebM's timecode scale (ns per tick) from its start `b`. */
function webmScale(b) {
  const segment = elements(b, 0, b.length).find((e) => e.id === 0x18538067);
  const info =
    segment &&
    elements(b, segment.at, segment.end).find((e) => e.id === 0x1549a966);
  const e =
    info && elements(b, info.at, info.end).find((x) => x.id === 0x2ad7b1);
  return (e && uintOf(b, e)) || 1e6;
}
/** Where the last cluster in `t` ends, in seconds (`scale` ns a tick): its
    timecode and its latest block's. */
function lastClusterEnd(t, scale) {
  const CLUSTER = Buffer.from([0x1f, 0x43, 0xb6, 0x75]);
  for (
    let p = t.lastIndexOf(CLUSTER);
    p >= 0;
    p = p > 0 ? t.lastIndexOf(CLUSTER, p - 1) : -1
  ) {
    const size = ebmlSize(t, p + 4);
    if (!size) continue;
    const at = p + 4 + size.n;
    const parts = elements(
      t,
      at,
      size.v === Infinity ? t.length : Math.min(at + size.v, t.length),
    );
    // A cluster starts with its timecode; anything else is block data.
    if (parts[0]?.id !== 0xe7) continue;
    const base = uintOf(t, parts[0]);
    let latest = 0;
    for (const e of parts) {
      const block =
        e.id === 0xa3
          ? e
          : e.id === 0xa0
            ? elements(t, e.at, e.end).find((x) => x.id === 0xa1)
            : null;
      const track = block && ebmlSize(t, block.at);
      if (track && block.at + track.n + 2 <= block.end)
        latest = Math.max(latest, t.readInt16BE(block.at + track.n));
    }
    return ((base + latest) * scale) / 1e9 || null;
  }
  return null;
}
