/* A post's video clipped for each platform it goes to: plain functions on
   the post file (posts.js), for the browser and the server alike.

   A post file's `clips` hold each platform's part of each video:

     clips: { <platform>: { <video src>: { start, end, made } } }

   - `start` and `end` are seconds into the video. A platform without its
     own range for a video takes the first part that fits it (clipOf).
   - `made` is the clip made and kept in the Library for it, ready to
     download and post: { src (facet:asset/…), start, end (the range it
     was made for), from (where it really starts: the key frame at or
     before `start`, as a copy can only start on one), size, how }.
   - `how` is 'copy' when the clip's picture and sound are copied as they
     are (nothing re-encoded, as ffmpeg's -c copy cuts), 'smaller' when a
     copy would be over what the platform takes and the clip is made again
     at 1080p (SMALLER). */

const MB = 1024 ** 2;
const GB = 1024 ** 3;

/** What each platform takes in a video, from each one's developer documents
    (`docs`): `seconds` the longest, `bytes` the largest, `least` the shortest;
    X takes longer and larger from Premium and verified accounts (`premium`,
    `premiumBytes`; "Limits follow the authenticated user", not the developer
    plan). Threads asks for MP4 with its index (moov) first and no edit lists: a
    clip starts on a key frame, so its picture has none. `kinds`: the files each
    takes (MP4, and MOV on X and Threads); a WebM or any other is refused, so an
    MP4 copy goes in its place. Every platform not here takes a post's video
    whole. */
const MP4 = 'video/mp4';
const MOV = 'video/quicktime';
export const VIDEO_LIMITS = {
  x: {
    seconds: 20 * 60,
    premium: 125 * 60,
    bytes: 8 * GB,
    premiumBytes: 16 * GB,
    least: 0.5,
    kinds: [MP4, MOV],
    docs: 'https://docs.x.com/x-api/media/quickstart/best-practices',
  },
  threads: {
    seconds: 5 * 60,
    bytes: 1 * GB,
    least: 0,
    kinds: [MP4, MOV],
    docs: 'https://developers.facebook.com/docs/threads/posts',
  },
  linkedin: {
    seconds: 30 * 60,
    bytes: 500 * MB,
    least: 3,
    kinds: [MP4],
    docs: 'https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api',
  },
};
/** A video file's kind in words: "WebM", "MOV", "MKV". */
export const kindWords = (mime) =>
  ({
    'video/webm': 'WebM',
    [MOV]: 'MOV',
    [MP4]: 'MP4',
    'video/x-matroska': 'MKV',
    'video/ogg': 'Ogg',
    'video/x-msvideo': 'AVI',
  })[String(mime || '').toLowerCase()] ||
  String(mime || '')
    .replace(/^video\/(x-)?/i, '')
    .toUpperCase() ||
  'video';
/** Whether `platform` takes a video file of kind `mime` as it is (true
    when the kind isn't known, or the platform isn't one of these). */
export const takesKind = (platform, mime) =>
  !mime ||
  !VIDEO_LIMITS[platform]?.kinds ||
  VIDEO_LIMITS[platform].kinds.includes(
    String(mime).toLowerCase().split(';')[0].trim(),
  );
/** What `platform` takes, in words: "MP4 or MOV". */
export const kindsWords = (platform) =>
  (VIDEO_LIMITS[platform]?.kinds || []).map(kindWords).join(' or ');
/** The platforms whose clips are set in the editor. */
export const CLIPPED = Object.keys(VIDEO_LIMITS);
/** The largest video a post's clip is made at. */
export const SEND_MAX = 512 * MB;
/** A clip made again because its copy is too large: 1080p H.264 (1920 on
    its long side) at 6 Mb/s, AAC sound; `rate` its bytes a second, with room
    for the file's index. */
export const SMALLER = {
  side: 1920,
  bitrate: 6e6,
  sound: 128e3,
  rate: ((6e6 + 128e3) / 8) * 1.03,
};
/** A copy made because the platform doesn't take the file's kind (a WebM
    for X) or can't play what's in it: H.264 and AAC in an MP4 at the
    video's own size (3840 on its long side at most) and frame rate, so a
    4K60 video stays 4K60. `bitrate(width, height, fps)`: 6 Mb/s at 1080p30,
    more with the picture's size and above 30 frames a second, 25 Mb/s for
    4K60; `rate` the most bytes a second it's counted on to make (a
    browser's encoder went 1.7 times over on a test pattern: `over`). */
export const CONVERT = {
  side: 3840,
  sound: 128e3,
  bitrate: (width, height, fps = 30) =>
    Math.round(
      Math.min(
        25.5e6,
        Math.max(
          2e6,
          SMALLER.bitrate *
            Math.pow((width * height) / (1920 * 1080), 0.75) *
            (fps > 31 ? 1.5 : 1),
        ),
      ) / 1e5,
    ) * 1e5,
  over: 1.75,
  rate: ((25.5e6 * 1.75 + 128e3) / 8) * 1.03,
};
// Clips are made to land under this share of a limit: sizes are estimated
// before the clip is made.
const ROOM = 0.95;
// Seconds closer than this are the same place in a video.
const NEAR = 0.05;

const num = (v) =>
  typeof v === 'number'
    ? v
    : typeof v === 'string' && v.trim()
      ? Number(v)
      : NaN;
const r3 = (n) => Math.round(n * 1000) / 1000;

/** "4:59", "1:02:03", or with tenths ("4:59.5") when `tenths` and it has
    them. */
export function clipTime(s, { tenths = false } = {}) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const t = tenths ? Math.round(s * 10) / 10 : Math.floor(s + 1e-6);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  const ss = (
    tenths && sec % 1 ? sec.toFixed(1) : String(Math.floor(sec))
  ).padStart(tenths && sec % 1 ? 4 : 2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
/** Seconds from a time written as "299", "4:59", "4:59.5" or "1:02:03";
    null when it isn't one. */
export function readTime(v) {
  const s = String(v ?? '').trim();
  if (!/^\d+(?::[0-5]?\d){0,2}(?:\.\d+)?$/.test(s)) return null;
  const n = s.split(':').reduce((sum, x) => sum * 60 + Number(x), 0);
  return Number.isFinite(n) ? r3(n) : null;
}

/** Media item `m`'s length in seconds, when known: its own, else its
    m:ss. */
export function videoLength(m) {
  const own = num(m?.length);
  if (Number.isFinite(own) && own > 0) return own;
  const d = String(m?.duration || '');
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(d))
    return d.split(':').reduce((sum, x) => sum * 60 + Number(x), 0) || null;
  return null;
}

/** The videos post file `file` shows anywhere, by address. */
export function videoSrcs(file) {
  const out = new Set();
  for (const p of [
    ...(file?.posts || []),
    ...Object.values(file?.variants || {}).flatMap((v) => v?.posts || []),
  ])
    for (const m of p.media || []) if (m.type === 'video') out.add(m.src);
  return out;
}

function readMade(v) {
  if (!v || typeof v !== 'object') return null;
  const src = /^facet:asset\/[0-9a-f-]{36}$/i.test(String(v.src || ''))
    ? String(v.src).toLowerCase()
    : '';
  const start = num(v.start);
  const end = num(v.end);
  if (!src || !(start >= 0) || !(end > start)) return null;
  const out = { src, start: r3(start), end: r3(end) };
  const from = num(v.from);
  if (from >= 0 && from <= start) out.from = r3(from);
  const size = num(v.size);
  if (size > 0) out.size = Math.round(size);
  if (v.how === 'copy' || v.how === 'smaller' || v.how === 'convert')
    out.how = v.how;
  return out;
}
/** A file's `clips` (see the top), mended: only platforms, only the
    videos `srcs` it shows, each range inside 0–24 h with its end after its
    start; null when none is left. */
export function readClips(v, srcs, platforms) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const [p, by] of Object.entries(v)) {
    if (
      !platforms.includes(p) ||
      !by ||
      typeof by !== 'object' ||
      Array.isArray(by)
    )
      continue;
    const own = {};
    for (const [src, c] of Object.entries(by)) {
      if (!srcs.has(src) || !c || typeof c !== 'object') continue;
      const start = num(c.start);
      const end = num(c.end);
      if (!(start >= 0) || !(end > start) || end > 86400) continue;
      const one = { start: r3(start), end: r3(end) };
      const made = readMade(c.made);
      if (made) one.made = made;
      own[src] = one;
    }
    if (Object.keys(own).length) out[p] = own;
  }
  return Object.keys(out).length ? out : null;
}

const near = (a, b) => Math.abs(a - b) < NEAR;

/** What `platform` takes from a video (VIDEO_LIMITS'), for an account
    with X Premium or not (`premium`, null when not known: Premium's then,
    as X itself refuses a video too long for the account; `strict` is the length
    without it), with files kept up to `fileMax` bytes. */
export function limitsOf(platform, premium = null, fileMax = null) {
  const L = VIDEO_LIMITS[platform];
  const room = Math.min(SEND_MAX, fileMax > 0 ? fileMax : Infinity);
  if (!L)
    return {
      seconds: Infinity,
      strict: Infinity,
      bytes: room,
      platformBytes: SEND_MAX,
      least: 0,
      clipped: false,
      kinds: null,
    };
  const pro = premium !== false && !!L.premium;
  return {
    seconds: pro ? L.premium : L.seconds,
    strict: L.seconds,
    // What's made is kept in the Library first: no larger than a file there can
    // be (`fileMax`).
    bytes: Math.min(pro ? L.premiumBytes || L.bytes : L.bytes, room),
    platformBytes: pro ? L.premiumBytes || L.bytes : L.bytes,
    least: L.least || 0,
    clipped: true,
    kinds: L.kinds || null,
  };
}

/** Video `m`'s clip for `platform` in post file `file`, worked out:

     { start, end, set, whole, over, length, size, seconds, bytes, least,
       how, estimate, need, made, stale }

   `set` when the file holds its own range, else the first part that fits:
   from 0, as long as the platform takes (its `seconds`), and short enough
   that the clip is under the bytes it can be (`bytes`: the platform's most,
   SEND_MAX and the Library's), copied when it'll fit (`size`, the video's
   bytes, makes the estimate), else made smaller. `length`: the video's seconds
   when the post doesn't say (its Library file's). `over` when the video is
   longer than the platform takes; `need` when a clip has to be made and posted
   in its place (part of it, or one too large to go as it is); `made` the
   Library's clip for this very range, `stale` one made for another. `mime` is
   the Library file's kind: one the platform doesn't take (`wrong`, a WebM for
   X) is made again as an MP4 at its own size and frame rate (`how` 'convert')
   where that fits, else smaller. */
export function clipOf(
  file,
  platform,
  m,
  {
    premium = null,
    size = null,
    length: known = null,
    fileMax = null,
    mime: given = null,
  } = {},
) {
  const L = limitsOf(platform, premium, fileMax);
  const mime = String(given || '').toLowerCase() || null;
  const wrong = L.clipped && !takesKind(platform, mime);
  const length = videoLength(m) ?? (known > 0 ? known : null);
  const bytesOf =
    Number.isFinite(num(size)) && num(size) > 0 ? num(size) : null;
  const stored = L.clipped ? file?.clips?.[platform]?.[m.src] : null;
  const rate = bytesOf && length ? bytesOf / length : null;
  // The longest clip from `s` that fits: the platform's length, then its
  // size, copied where a copy's small enough, else made smaller.
  const fitEnd = (s) => {
    let e = length == null ? null : length;
    if (!L.clipped) return e;
    if (e == null) return null;
    e = Math.min(e, s + L.seconds);
    const per = rate ? Math.min(rate, SMALLER.rate) : SMALLER.rate;
    const most = (L.bytes * ROOM) / per;
    if ((rate || bytesOf) && e - s > most) e = s + Math.floor(most);
    return r3(e);
  };
  let start = 0;
  let end = fitEnd(0);
  if (stored) {
    start = stored.start;
    end = length != null ? Math.min(stored.end, length) : stored.end;
    if (end <= start) [start, end] = [0, fitEnd(0)];
  }
  const span = end != null ? end - start : length;
  const whole =
    start <= NEAR && (length == null || end == null || end >= length - NEAR);
  const copyBytes = rate && span != null ? rate * span : whole ? bytesOf : null;
  // Copied unless a copy would be over what's sent to the platform; a kind
  // it doesn't take can't be copied: made again at its own size where the
  // most that could come to fits, else smaller.
  const how = wrong
    ? span != null && CONVERT.rate * span > L.bytes * ROOM
      ? 'smaller'
      : 'convert'
    : L.clipped && copyBytes != null && copyBytes > L.bytes * ROOM
      ? 'smaller'
      : 'copy';
  // A copy made at its own size isn't sized before it's made.
  const estimate =
    how === 'smaller'
      ? span != null
        ? Math.round(SMALLER.rate * span)
        : null
      : how === 'convert'
        ? null
        : copyBytes != null
          ? Math.round(copyBytes)
          : null;
  const need = L.clipped && (!whole || how !== 'copy');
  const made =
    stored?.made &&
    near(stored.made.start, start) &&
    end != null &&
    near(stored.made.end, end)
      ? stored.made
      : null;
  return {
    start: r3(start),
    end: end == null ? null : r3(end),
    set: !!stored,
    whole,
    over: L.clipped && length != null && length > L.seconds + NEAR,
    length,
    size: bytesOf,
    seconds: L.seconds,
    strict: L.strict,
    bytes: L.bytes,
    least: L.least,
    clipped: L.clipped,
    how,
    estimate,
    need,
    mime,
    wrong,
    made,
    stale: !made && stored?.made ? stored.made : null,
  };
}

/** Post file `file` with video `src`'s range on `platform` set to
    [`start`, `end`], or its own range dropped (`range` null) so it takes
    the first part that fits. A clip made before is kept: it's used again
    if the range comes back to it. */
export function withClip(file, platform, src, range) {
  const all = { ...(file.clips || {}) };
  const own = { ...(all[platform] || {}) };
  const was = own[src];
  if (!range) delete own[src];
  else {
    const start = r3(Math.max(0, range.start));
    const end = r3(Math.max(start + 0.1, range.end));
    own[src] = { start, end, ...(was?.made ? { made: was.made } : {}) };
  }
  if (Object.keys(own).length) all[platform] = own;
  else delete all[platform];
  const out = { ...file, clips: all };
  if (!Object.keys(all).length) delete out.clips;
  return out;
}

/** Post file `file` knowing clip `made` ({ src, start, end, from, size,
    how }) of video `src` for `platform`: its range set to the one made. */
export function withMade(file, platform, src, made) {
  const all = { ...(file.clips || {}) };
  all[platform] = {
    ...(all[platform] || {}),
    [src]: { start: made.start, end: made.end, made },
  };
  return { ...file, clips: all };
}

/** "312 MB", "1.4 GB". */
export function sizeWords(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= GB) return `${(n / GB).toFixed(n >= 10 * GB ? 0 : 1)} GB`;
  if (n >= MB) return `${Math.max(1, Math.round(n / MB))} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** "5:00", "2:05:00": a platform's longest video in words. */
export const limitWords = (seconds) =>
  Number.isFinite(seconds) ? clipTime(seconds) : '';
