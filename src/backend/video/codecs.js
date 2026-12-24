/* What a video file's picture is coded as, read from its own bytes, to
   say why the browser can't play it (media.js cantPlay, Stage's list of
   files that couldn't be used): ProRes plays in no browser, HEVC only in
   some. An MP4's or a MOV's sample description (its stsd box) names it,
   in its moov box, at the file's start or its end, so those are read; a
   WebM names it as text near its start.

   An HEVC video can carry a see-through background (Apple's HEVC with
   alpha, as Final Cut, Motion and avconvert make it): a second layer of
   pictures for its alpha, said in its sample description (a depth of 32,
   an 'almo' box, or the alpha channel's SEI message in its hvcC). Whether
   a browser shows it is measured, not guessed from its name: Safari 27
   plays it see-through but its decoder (WebCodecs, the export's) drops
   it; Chrome on a Mac does both. So a small one (PROBE) is played once a
   tab (showsSeeThrough) and read once (readsSeeThrough). */

const FOURCC = {
  ap4h: 'ProRes 4444',
  ap4x: 'ProRes 4444 XQ',
  apch: 'ProRes 422 HQ',
  apcn: 'ProRes 422',
  apcs: 'ProRes 422 LT',
  apco: 'ProRes 422 Proxy',
  hvc1: 'HEVC',
  hev1: 'HEVC',
  dvh1: 'Dolby Vision',
  dvhe: 'Dolby Vision',
  av01: 'AV1',
  vp09: 'VP9',
  avc1: 'H.264',
  avc3: 'H.264',
};
const WEBM = [
  ['V_VP9', 'VP9'],
  ['V_VP8', 'VP8'],
  ['V_AV1', 'AV1'],
  ['V_MPEGH/ISO/HEVC', 'HEVC'],
  ['V_MPEG4/ISO/AVC', 'H.264'],
];
const SPAN = 4 * 1024 * 1024;
/** HEVC with a see-through background, as codecIn names it. */
export const HEVC_ALPHA = 'HEVC with alpha';

const u32 = (b, i) =>
  ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const tag = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

/** Whether HEVC decoder configuration `hvcc` (an hvcC box's body, as a
    Uint8Array) carries the alpha channel's SEI message (payload 165),
    which HEVC with alpha puts there. */
export function hvccAlpha(hvcc) {
  const b = hvcc;
  if (!b || b.length < 23) return false;
  let i = 23;
  for (let n = b[22]; n > 0 && i + 3 <= b.length; n--) {
    const type = b[i] & 0x3f;
    let count = (b[i + 1] << 8) | b[i + 2];
    i += 3;
    for (; count > 0 && i + 2 <= b.length; count--) {
      const len = (b[i] << 8) | b[i + 1];
      // A prefix SEI (39): its first message's type after the two bytes
      // of its header, in bytes of 255 and the rest.
      if (type === 39 && len > 3) {
        let at = i + 4,
          payload = 0;
        while (b[at] === 0xff && at < i + 2 + len) payload += b[at++];
        if (payload + b[at] === 165) return true;
      }
      i += 2 + len;
    }
  }
  return false;
}

// Whether the HEVC sample entry at `at`, `size` bytes long, is see-through:
// its depth (after 82 bytes of its own) is 32, or a box after its first 86
// says so (an 'almo', or an hvcC with the alpha channel's message).
function entryAlpha(b, at, size) {
  const end = Math.min(b.length, at + size);
  if (at + 86 > end) return false;
  if (((b[at + 82] << 8) | b[at + 83]) === 32) return true;
  for (let i = at + 86; i + 8 <= end; ) {
    const n = u32(b, i);
    if (n < 8) break;
    const type = tag(b, i + 4);
    if (type === 'almo') return true;
    if (type === 'hvcC' && hvccAlpha(b.subarray(i + 8, Math.min(end, i + n))))
      return true;
    i += n;
  }
  return false;
}

/** The codec the picture in `bytes` (a Uint8Array) is in, by its name
    ("ProRes 4444", "HEVC", HEVC_ALPHA, "H.264"), or null. */
export function codecIn(bytes) {
  const b = bytes;
  for (let i = 0; i + 20 <= b.length; i++) {
    // 's' 't' 's' 'd', then its version, its count and its first entry's
    // size: the entry's type after.
    if (
      b[i] !== 0x73 ||
      b[i + 1] !== 0x74 ||
      b[i + 2] !== 0x73 ||
      b[i + 3] !== 0x64
    )
      continue;
    const type = tag(b, i + 16);
    if (FOURCC[type] === 'HEVC' && entryAlpha(b, i + 12, u32(b, i + 12)))
      return HEVC_ALPHA;
    if (FOURCC[type]) return FOURCC[type];
  }
  const text = new TextDecoder('latin1').decode(
    b.subarray(0, Math.min(b.length, 65536)),
  );
  return WEBM.find(([id]) => text.includes(id))?.[1] || null;
}

// An MP4's or a MOV's moov box, read from `blob` by walking its top level
// boxes (a few bytes each, wherever the moov is), or null for a file that
// isn't one, or a moov past `most` bytes.
async function moovOf(blob, most = 16 * 1024 * 1024) {
  let at = 0;
  for (let n = 0; n < 64 && at + 8 <= blob.size; n++) {
    const h = new Uint8Array(await blob.slice(at, at + 16).arrayBuffer());
    let size = u32(h, 0);
    const type = tag(h, 4);
    if (!/^[\x20-\x7e]{4}$/.test(type)) return null;
    if (size === 1) size = u32(h, 8) * 2 ** 32 + u32(h, 12);
    else if (size === 0) size = blob.size - at;
    if (size < 8) return null;
    if (type === 'moov')
      return size <= most
        ? new Uint8Array(await blob.slice(at, at + size).arrayBuffer())
        : null;
    at += size;
  }
  return null;
}

/** The codec video file `blob` is in (codecIn), from its moov, else from
    its start and its end. */
export async function videoCodec(blob) {
  const moov = await moovOf(blob).catch(() => null);
  const named = moov && codecIn(moov);
  if (named) return named;
  const parts =
    blob.size <= 2 * SPAN
      ? [blob]
      : [blob.slice(0, SPAN), blob.slice(blob.size - SPAN)];
  for (const part of parts) {
    const codec = codecIn(new Uint8Array(await part.arrayBuffer()));
    if (codec) return codec;
  }
  return null;
}

/** Whether video file `blob` has a see-through background in HEVC (read
    from its moov alone: cheap enough for every video an edit plays). */
export async function hevcSeeThrough(blob) {
  const moov = await moovOf(blob).catch(() => null);
  return !!moov && codecIn(moov) === HEVC_ALPHA;
}

const bytesOf = (d) =>
  d instanceof ArrayBuffer
    ? new Uint8Array(d)
    : ArrayBuffer.isView(d)
      ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
      : null;
/** Whether Mediabunny video track `track` can be see-through: Mediabunny
    knows a WebM's alpha and ProRes 4444's, not HEVC's, read here from its
    decoder configuration. */
export async function trackSeeThrough(track) {
  if (await track.canBeTransparent()) return true;
  if (track.codec !== 'hevc') return false;
  return hvccAlpha(
    bytesOf((await track.getDecoderConfig().catch(() => null))?.description),
  );
}

// HEVC with alpha a frame long, 64 × 64, white, its left half see-through
// (made by hevc_videotoolbox), to see what this browser does with one.
const PROBE =
  'AAAAHGZ0eXBpc29tAAACAGlzb21pc28ybXA0MQAAA5Ftb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAAAIgABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAC4HRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAAIgAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAQAAAAEAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAACIAAAAAAAEAAAAAAlhtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAADwAAAACAFXEAAAAAAAtaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAIDbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABw3N0YmwAAAFfc3RzZAAAAAAAAAABAAABT2h2YzEAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAQABAAEgAAABIAAAAAAAAAAEWTGF2YyBoZXZjX3ZpZGVvdG9vbGJveAAAAAAAAAAAAAAY//8AAADLaHZjQwEBYAAAALAAAAAAAB7wAPz9+PgAAA8EoAABAClAAQwR//8BYAAAAwCwAAADAAADAB4XBv8eCAAIMChTgFAAIFAMGPxekKEAAgApQgEBAWAAAAMAsAAAAwAAAwAeoBQgQcGPiBe5FkUv/Ln8T+sBagQEBAEAKkIJAQFgAAADALAAAAMAAAMAHkgFCBBwY+IF7kWRS/8ufxP6wFuBAQEgQKIAAgAHRAHAcvRTZAAIRAlIBjhopsgnAAEACU4BpQQQAH+QgAAAAApmaWVsAQAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAC4sAAAuLAAAAAYc3R0cwAAAAAAAAABAAAAAQAAAgAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAEAAAABAAAAFHN0c3oAAAAAAAAAxQAAAAEAAAAUc3RjbwAAAAAAAAABAAADvQAAAD11ZHRhAAAANW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAACGlsc3QAAAAIZnJlZQAAAM1tZGF0AAAAO04BBTJHVkrcXExDP5TvxRE80UOoAQAAAwABAwAAAwABAgAAhwALAAADAAADAAQGqgwDkSsBDf////+AAAAAHygBrzIsIOiF6G++0ua6lh/88P6qNQqKkXuaLpvceB8AAAA7TgkFMkdWStxcTEM/lO/FETzRQ6gBAAADAAMDAAADAAECAACHAAsAAAMAAAMABAa0DAORKwEN/////4AAAAAgKAmT6LGA7uT/4qRdgvyMn2L/BCS7QuXhmSfZfABPJkY=';
/** The probe's bytes. */
export const probeBytes = () =>
  Uint8Array.from(atob(PROBE), (ch) => ch.charCodeAt(0));
const probeFile = () => new Blob([probeBytes()], { type: 'video/mp4' });
// Whether `src` (a video or a canvas showing the probe) is see-through
// where it should be: its left half clear, its right half not.
function clearIn(src) {
  const c =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(64, 64)
      : Object.assign(document.createElement('canvas'), {
          width: 64,
          height: 64,
        });
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, 64, 64);
  const d = ctx.getImageData(0, 0, 64, 64).data;
  return d[(32 * 64 + 8) * 4 + 3] < 128 && d[(32 * 64 + 56) * 4 + 3] > 128;
}

let shows = null;
/** Whether this browser plays HEVC with alpha see-through (a <video>, as
    the stage draws it): true or false, or null when it couldn't be told
    (a hidden tab may show no frame), asked again the next time. */
export function showsSeeThrough() {
  if (typeof document === 'undefined') return Promise.resolve(null);
  shows ||= new Promise((done) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(probeFile());
    let over = false;
    const end = (yes) => {
      if (over) return;
      over = true;
      clearTimeout(wait);
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      if (yes == null) shows = null;
      done(yes);
    };
    const wait = setTimeout(() => end(null), 4000);
    v.muted = true;
    v.playsInline = true;
    // (One that can't play HEVC at all: the player says so, cantPlay.)
    v.onerror = () => end(false);
    // Read once a frame is shown: on loadeddata alone Chrome draws nothing.
    v.onloadeddata = () => {
      if (!v.requestVideoFrameCallback) return end(clearIn(v));
      v.requestVideoFrameCallback(() => end(clearIn(v)));
      v.play().catch(() => {});
    };
    v.src = url;
  });
  return shows;
}

let reads = null;
/** Whether this browser's decoder (WebCodecs, through Mediabunny `mb`)
    keeps HEVC with alpha see-through, as the export reads videos. */
export function readsSeeThrough(mb) {
  reads ||= (async () => {
    try {
      const input = new mb.Input({
        source: new mb.BlobSource(probeFile()),
        formats: mb.ALL_FORMATS,
      });
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) return false;
      const got = await new mb.CanvasSink(track, {
        width: 64,
        height: 64,
        fit: 'fill',
        alpha: true,
      }).getCanvas(0);
      return !!got && clearIn(got.canvas);
    } catch {
      return false;
    }
  })();
  return reads;
}

// Each codec a browser may or may not decode, as it's asked about.
const ASK = {
  HEVC: 'video/mp4; codecs="hvc1.1.6.L93.B0"',
  'Dolby Vision': 'video/mp4; codecs="dvh1.05.06"',
  AV1: 'video/mp4; codecs="av01.0.05M.08"',
  VP9: 'video/webm; codecs="vp9"',
  VP8: 'video/webm; codecs="vp8"',
};
/** Whether this browser decodes video in `codec` (videoCodec's): ProRes
    never; H.264, or a codec not told, taken as yes; the rest as it says. */
export function playsHere(codec) {
  if (!codec || codec === 'H.264') return true;
  if (!ASK[codec] || typeof document === 'undefined') return false;
  try {
    return document.createElement('video').canPlayType(ASK[codec]) !== '';
  } catch {
    return true;
  }
}

/** Why this browser can't play a video in `codec` (videoCodec's, or
    null), and what to do. */
export function whyCantPlay(codec) {
  if (/^ProRes 4444/.test(codec || ''))
    return `Its video is ${codec}, which no browser plays: export it as an MP4 (H.264), or as a WebM (VP9) to keep it see-through.`;
  if (/^ProRes/.test(codec || ''))
    return `Its video is ${codec}, which no browser plays: export it as an MP4 (H.264).`;
  if (codec === HEVC_ALPHA)
    return 'Its video is HEVC with a see-through background, which this browser can’t play: open it in Safari, or export it as a WebM (VP9) to keep it see-through.';
  if (codec === 'HEVC' || codec === 'Dolby Vision')
    return `Its video is ${codec}, which this browser can’t play: open it in Safari, or export it as an MP4 (H.264).`;
  if (codec && codec !== 'H.264')
    return `Its video is ${codec}, which this browser can’t play: export it as an MP4 (H.264).`;
  return 'This browser can’t play its video: export it as an MP4 (H.264).';
}

/** Why a video with a see-through background in HEVC shows on black
    here (showsSeeThrough said so), and what to do. */
export const ON_BLACK =
  'Its background is see-through (HEVC with alpha), which this browser shows on black: open the edit in Safari, or use a WebM (VP9) copy of it to keep it see-through everywhere.';
