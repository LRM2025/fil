/* Sound read a stretch at a time with Mediabunny, for the video editor
   (media.js), never a whole file at once. It runs in a worker of its own
   (soundWorker.js), away from the editor's busy main thread: Mediabunny
   hands each decoded packet back on its own, and a long stretch is
   hundreds of them. `soundReader(mb)` answers what media.js asks: open
   (a file, by its key: its rate, channels and length), read (samples A
   to B as a WAV, for the browser's own decode to resample), peaks (its
   waveform, and where it's quiet, quiet.js, measured in the same pass),
   levels (its loudness all through, an export's) and close. Everything
   is as the browser decodes a whole file, to the sample: an MP3's encoder
   delay left out, an AAC file's priming
   heard before its start, an Opus file's packets kept to their times. A
   file still downloading is opened by its `parts` ({ id, size }) and read
   from what's arrived, the rest waited for and asked for (fileParts.js). */

import { meter, quietOf } from './quiet.js';
import { partReader } from './fileParts.js';

export const PEAKS_PER_S = 50;

/** What a reader with Mediabunny `mb` (its module) does with message
    `msg` ({ op, key, … }): [answer, its buffers to hand over]. Its open
    sounds are kept by key. Throws `Unreadable` when Mediabunny can't
    read a file (the browser then decodes it whole). */
export function soundReader(mb) {
  const sounds = new Map();
  const shut = (key) => {
    const s = sounds.get(key);
    s?.input.dispose();
    s?.parts?.close();
    sounds.delete(key);
  };
  return async ({ op, key, blob, parts, A, B }) => {
    if (op === 'open') {
      shut(key);
      const s = await openSound(mb, blob, parts);
      if (s) sounds.set(key, s);
      return [s && { rate: s.rate, channels: s.channels, len: s.len }];
    }
    if (op === 'close') {
      shut(key);
      return [null];
    }
    const s = sounds.get(key);
    if (!s) throw new Error('That sound isn’t open.');
    if (op === 'read') {
      const wav = wavOf(await readPcm(mb, s, A, B), s.rate);
      return [wav, [wav]];
    }
    if (op === 'peaks') {
      const out = await wavePeaks(mb, s);
      return [out, [out.peaks.buffer]];
    }
    if (op === 'levels') {
      const out = await soundLevels(mb, s);
      return [out, [out.buffer]];
    }
    throw new Error(`No ${op}.`);
  };
}

export class Unreadable extends Error {}

// File `blob`'s sound (or, still downloading, its `parts`'): { input,
// track, first (its first packet's time), grid (an Opus file's packets),
// rate and channels (as it decodes), skip (samples an MP3's encoder put
// before it, which the browser leaves out too), len (seconds) }; null when
// it has none.
async function openSound(mb, blob, parts = null) {
  if (typeof AudioDecoder === 'undefined')
    throw new Unreadable('No WebCodecs here.');
  let input = null;
  const from = parts && partReader(parts.id, parts.size);
  if (from) {
    // Read as a Blob would be (mp3Gap).
    blob = {
      size: parts.size,
      slice: (a, b = parts.size) => ({
        arrayBuffer: () =>
          from.read(a, Math.min(b, parts.size)).then((u) => u.buffer),
      }),
    };
  }
  try {
    const source = from
      ? new mb.CustomSource({
          getSize: () => parts.size,
          read: from.read,
          prefetchProfile: 'fileSystem',
        })
      : new mb.BlobSource(blob);
    input = new mb.Input({ source, formats: mb.ALL_FORMATS });
    const track = await input.getPrimaryAudioTrack();
    if (!track) {
      input.dispose();
      from?.close();
      return null;
    }
    if (!(await track.canDecode()))
      throw new Unreadable('Its sound can’t be decoded here.');
    // The rate and channels it decodes to (an AAC file's can say
    // otherwise), and an Opus file's packets' times as decoded from its
    // start (`grid`: where one starts, in samples, and how long each is).
    const it = new mb.AudioSampleSink(track).samples();
    const first = (await it.next()).value;
    const second =
      track.codec === 'opus' && first ? (await it.next()).value : null;
    await it.return();
    if (!first) {
      input.dispose();
      from?.close();
      return null;
    }
    const rate = first.sampleRate,
      channels = first.numberOfChannels;
    const grid = second
      ? { at: Math.round(second.timestamp * rate), n: second.numberOfFrames }
      : null;
    first.close();
    second?.close();
    const gap =
      (await input.getFormat()) === mb.MP3 ? await mp3Gap(blob) : null;
    const skip = gap?.skip || 0;
    let len = (await track.computeDuration()) - skip / rate;
    if (gap?.length) len = Math.min(len, gap.length / rate);
    if (!(len > 0)) {
      input.dispose();
      from?.close();
      return null;
    }
    return {
      input,
      track,
      first: await track.getFirstTimestamp(),
      grid,
      rate,
      channels,
      skip,
      len,
      parts: from,
    };
  } catch (e) {
    // (Its parts stopped coming: it isn't unreadable, it's still on its way.)
    const coming = !!(e?.parts || from?.failed);
    input?.dispose?.();
    from?.close();
    throw e instanceof Unreadable || coming
      ? e
      : new Unreadable(e?.message || 'Unreadable.');
  }
}

/** An MP3's gapless info, as its LAME (or FFmpeg) tag gives it, which the
    browser's own decode honours: the samples to `skip` at its start (the
    encoder's delay and the decoder's 529) and its `length` in samples. */
export async function mp3Gap(blob) {
  try {
    const h = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
    let at = 0;
    // Past an ID3 tag.
    if (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33)
      at =
        10 +
        (((h[6] & 127) << 21) |
          ((h[7] & 127) << 14) |
          ((h[8] & 127) << 7) |
          (h[9] & 127)) +
        (h[5] & 0x10 ? 10 : 0);
    return mp3GapIn(
      new Uint8Array(await blob.slice(at, at + 4096).arrayBuffer()),
    );
  } catch {
    return null;
  }
}
/** `mp3Gap()` of bytes `b`, from an MP3's first frame. */
export function mp3GapIn(b) {
  let i = 0;
  while (i + 4 < b.length && !(b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0))
    i++;
  if (i + 4 >= b.length || ((b[i + 1] >> 1) & 3) !== 1) return null;
  // MPEG-1 or 2 (2.5), stereo or mono: where the Xing/Info header is.
  const v1 = ((b[i + 1] >> 3) & 3) === 3,
    mono = ((b[i + 3] >> 6) & 3) === 3;
  let p = i + 4 + (v1 ? (mono ? 17 : 32) : mono ? 9 : 17);
  const word = (o) =>
    ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const tag = String.fromCharCode(...b.slice(p, p + 4));
  if (tag !== 'Xing' && tag !== 'Info') return null;
  const flags = word(p + 4);
  p += 8;
  let frames = 0;
  if (flags & 1) ((frames = word(p)), (p += 4));
  if (flags & 2) p += 4;
  if (flags & 4) p += 100;
  if (flags & 8) p += 4;
  if (
    p + 24 > b.length ||
    !/^(LAME|Lavf|Lavc)$/.test(String.fromCharCode(...b.slice(p, p + 4)))
  )
    return null;
  const d = (b[p + 21] << 16) | (b[p + 22] << 8) | b[p + 23];
  const start = d >> 12,
    end = d & 4095;
  return {
    skip: start + 529,
    length: frames ? frames * (v1 ? 1152 : 576) - start - end : 0,
  };
}

// Sound `s`'s decoded samples (AudioSamples) from `A` to `B` (sample
// counts at its rate), each with where it starts, each closed by whoever
// takes it. An Opus file decoded from partway through comes out off its
// packets' times (a WebM file keeps them to the millisecond; Chrome
// leaves out an Ogg file's pre-skip from wherever it starts), so its
// second packet is put back on them, and the rest with it.
async function* samplesIn(mb, s, A, B) {
  // From its start: from its first packet, before 0 in an AAC file (the
  // encoder's priming), which the first sound after it is made with.
  const from =
    A > 0 ? (A + s.skip) / s.rate : Math.min(s.first, s.skip / s.rate);
  const it = new mb.AudioSampleSink(s.track).samples(
    from,
    (B + s.skip) / s.rate,
  );
  const at = (x) => Math.round(x.timestamp * s.rate) - s.skip;
  let first = null,
    shift = s.grid ? null : 0;
  try {
    for await (const x of it) {
      if (shift === null) {
        if (!first) {
          first = x;
          // From the very start, it's as the whole file's decode has it.
          if (x.timestamp > s.first + 1e-4) continue;
          shift = 0;
          first = null;
        } else {
          const p = Math.round(x.timestamp * s.rate),
            g = s.grid;
          shift = g.at + Math.round((p - g.at) / g.n) * g.n - p;
          const f = first;
          first = null;
          yield [f, at(f) + shift];
        }
      }
      yield [x, at(x) + shift];
    }
    if (first) {
      const f = first;
      first = null;
      yield [f, at(f)];
    }
  } finally {
    first?.close();
  }
}

// Sound `s`'s samples `A` to `B` (at its own rate), each channel's.
async function readPcm(mb, s, A, B) {
  const n = Math.max(0, B - A);
  const out = Array.from({ length: s.channels }, () => new Float32Array(n));
  for await (const [x, from] of samplesIn(mb, s, A, B)) {
    try {
      const at = from - A;
      const i0 = Math.max(0, -at),
        i1 = Math.min(x.numberOfFrames, n - at);
      if (i1 > i0)
        for (let c = 0; c < s.channels; c++)
          x.copyTo(out[c].subarray(at + i0, at + i1), {
            planeIndex: Math.min(c, x.numberOfChannels - 1),
            format: 'f32-planar',
            frameOffset: i0,
            frameCount: i1 - i0,
          });
    } finally {
      x.close();
    }
  }
  return out;
}

/** Channels `pcm` (Float32Arrays) at `rate`, as a 32-bit float WAV. */
export function wavOf(pcm, rate) {
  const ch = pcm.length,
    n = pcm[0]?.length || 0;
  const bytes = new ArrayBuffer(44 + n * ch * 4);
  const v = new DataView(bytes);
  const str = (o, s) =>
    [...s].forEach((x, i) => v.setUint8(o + i, x.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * ch * 4, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 3, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * ch * 4, true);
  v.setUint16(32, ch * 4, true);
  v.setUint16(34, 32, true);
  str(36, 'data');
  v.setUint32(40, n * ch * 4, true);
  const out = new Float32Array(bytes, 44);
  for (let c = 0; c < ch; c++) {
    const d = pcm[c];
    for (let i = 0; i < n; i++) out[i * ch + c] = d[i];
  }
  return bytes;
}

// Sound `s`'s loudness as media.js peaksOf has it, decoded as it goes, and
// where it's quiet (quiet.js) from every sample: { peaks, quiet }.
async function wavePeaks(mb, s) {
  const total = Math.round(s.len * s.rate);
  const n = Math.max(1, Math.ceil(s.len * PEAKS_PER_S));
  const out = new Float32Array(n);
  const per = total / n;
  const level = meter(s.rate, total);
  let tmp = new Float32Array(4096);
  for await (const [x, at] of samplesIn(mb, s, 0, total)) {
    try {
      const m = x.numberOfFrames;
      if (tmp.length < m) tmp = new Float32Array(m);
      // Every fourth sample is plenty for a picture of it.
      let j = Math.max(0, -at);
      j += (4 - ((at + j) % 4)) % 4;
      for (let c = 0; c < Math.min(2, x.numberOfChannels); c++) {
        x.copyTo(tmp, { planeIndex: c, format: 'f32-planar', frameCount: m });
        for (let q = j; q < m && at + q < total; q += 4) {
          const i = Math.min(n - 1, Math.floor((at + q) / per));
          const v = Math.abs(tmp[q]);
          if (v > out[i]) out[i] = v;
        }
        level.add(c, tmp, at, 0, Math.min(m, total - at));
      }
    } finally {
      x.close();
    }
  }
  return { peaks: scalePeaks(out), quiet: quietOf(level.levels()) };
}
// Sound `s`'s loudness from every sample, as quiet.js meters it (dB every
// STEP s): an export's, measured once it's made (render.js madeHeard).
async function soundLevels(mb, s) {
  const total = Math.round(s.len * s.rate);
  const level = meter(s.rate, total);
  let tmp = new Float32Array(4096);
  for await (const [x, at] of samplesIn(mb, s, 0, total)) {
    try {
      const m = x.numberOfFrames;
      if (tmp.length < m) tmp = new Float32Array(m);
      for (let c = 0; c < Math.min(2, x.numberOfChannels); c++) {
        x.copyTo(tmp, { planeIndex: c, format: 'f32-planar', frameCount: m });
        level.add(c, tmp, at, 0, Math.min(m, total - at));
      }
    } finally {
      x.close();
    }
  }
  return level.levels();
}
/** Peaks scaled so the loudest is near the top. */
export function scalePeaks(out) {
  let top = 0;
  for (const v of out) if (v > top) top = v;
  if (top > 0)
    for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i] / top);
  return out;
}
