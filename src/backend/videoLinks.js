/* Videos brought in from a link (shared by the studio and the server). A
   Dropbox, Google Drive or plain video link is fetched by the server
   (server/videoImport.js); a YouTube or Vimeo link shows its title and
   still, and waits for its file to be uploaded. Either way it becomes a
   library video like an upload, with `source` saying where it came from,
   held to IMPORT_MAX rather than an upload's size. */

// The most one imported video may be: 5 GB (an hour of 1080p is 1–2 GB).
export const IMPORT_MAX = 5 * 1024 ** 3;
export const IMPORT_MODEL = 'fil/video-import';
/** The most a trim of an imported video of `size` bytes may be: a copy of
    a part is never larger than the video it came from but for its index, so
    a tenth and 64 MB over it, within IMPORT_MAX. */
export const trimMax = (size) =>
  Math.min(IMPORT_MAX, Math.ceil((Number(size) || 0) * 1.1) + 64 * 1024 ** 2);

export const FROM_LABEL = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  dropbox: 'Dropbox',
  drive: 'Google Drive',
  link: 'Link',
  file: 'Upload',
};
// Links the server can't fetch the video of: its file is uploaded instead.
export const BY_FILE = ['youtube', 'vimeo'];

const VIDEO_EXT = /\.(mp4|m4v|mov|webm)$/i;
const YT_ID = /^[\w-]{11}$/;

/** The video link `href` is, or null for anything else: `from` (youtube,
    vimeo, dropbox, drive or link: a plain video file), its `id` where it
    has one (and a Vimeo unlisted video's `hash`), and `url`, the link as
    it's kept. */
export function videoLink(href) {
  let u;
  try {
    u = new URL(String(href || '').trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
  const parts = u.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be') {
    const id = parts[0];
    return YT_ID.test(id || '')
      ? { from: 'youtube', id, url: `https://www.youtube.com/watch?v=${id}` }
      : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = u.searchParams.get('v');
    const id =
      u.pathname === '/watch' && YT_ID.test(v || '')
        ? v
        : ['shorts', 'embed', 'live', 'v'].includes(parts[0]) &&
            YT_ID.test(parts[1] || '')
          ? parts[1]
          : null;
    return id
      ? { from: 'youtube', id, url: `https://www.youtube.com/watch?v=${id}` }
      : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    // vimeo.com/123, vimeo.com/123/abcdef (unlisted), player.vimeo.com/video/123?h=abcdef,
    // vimeo.com/channels/staff/123, vimeo.com/showcase/1/video/123.
    const at = parts.findLastIndex((p) => /^\d{4,12}$/.test(p));
    if (at < 0) return null;
    const id = parts[at];
    const hash =
      (/^[0-9a-f]{6,20}$/i.test(parts[at + 1] || '')
        ? parts[at + 1]
        : u.searchParams.get('h')) || null;
    return {
      from: 'vimeo',
      id,
      ...(hash ? { hash } : {}),
      url: `https://vimeo.com/${id}${hash ? '/' + hash : ''}`,
    };
  }
  if (host === 'dropbox.com' || host === 'dl.dropboxusercontent.com') {
    if (!parts.length || !VIDEO_EXT.test(decodeURIComponent(parts.at(-1))))
      return null;
    return { from: 'dropbox', url: u.href };
  }
  if (
    host === 'drive.google.com' ||
    host === 'drive.usercontent.google.com' ||
    host === 'docs.google.com'
  ) {
    const id =
      (parts[0] === 'file' && parts[1] === 'd' ? parts[2] : null) ||
      u.searchParams.get('id');
    return id && /^[\w-]{20,}$/.test(id)
      ? { from: 'drive', id, url: `https://drive.google.com/file/d/${id}/view` }
      : null;
  }
  if (VIDEO_EXT.test(u.pathname)) return { from: 'link', url: u.href };
  return null;
}

/** Where the server downloads link `v` (videoLink's) from: Dropbox's file
    itself, Drive's download of a file anyone with the link can see, a
    plain link as it is; null for one it doesn't fetch (BY_FILE). */
export function fetchUrl(v) {
  if (v?.from === 'dropbox') {
    const u = new URL(v.url);
    u.searchParams.delete('raw');
    u.searchParams.set('dl', '1');
    return u.href;
  }
  if (v?.from === 'drive')
    return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(v.id)}&export=download&confirm=t`;
  if (v?.from === 'link') return v.url;
  return null;
}

/** A still of link `v`'s video to show while it comes, where one can be
    had without asking anyone (YouTube's). */
export const thumbOf = (v) =>
  v?.from === 'youtube' && v.id
    ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`
    : null;

/** A file name for a video called `title`, as storage keeps names. */
export function videoName(title, fallback = 'video') {
  const base =
    String(title || '')
      .normalize('NFKD')
      .replace(/[^\w .-]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || fallback;
  return /\.(mp4|mov|webm|m4v)$/i.test(base) ? base : `${base}.mp4`;
}

/** Where a video coming into node content `c` is (its `imp`, set while
    it comes): `status` (file: waiting for its file; queued, getting, joining, uploading;
    failed; stopped) and why it stopped. One that
    hasn't said how far it's got for a while has stopped: whoever was
    bringing it in went away. */
export const IMPORT_STALE = 90e3;
export function importState(c, now = Date.now()) {
  const imp = c?.imp;
  const st = imp?.status || 'file';
  if (
    ['queued', 'getting', 'joining', 'uploading'].includes(st) &&
    imp.at &&
    now - Date.parse(imp.at) > IMPORT_STALE
  )
    return {
      status: 'stopped',
      why:
        imp.via === 'upload'
          ? 'The upload stopped.'
          : 'This stopped coming in.',
    };
  return { status: st, why: imp?.err || '' };
}
