/* An X profile a social post can be posted as (the post's full view,
   postEditor.jsx): its name, handle, photo and badge, read from the public
   profile by FxTwitter's API (X itself shows a profile only signed in).
   The studio copies the photo into the library, so the post keeps it
   when the profile changes. Only that one host is asked, for a handle
   checked first. A post on X a social post quotes is read the same way
   (xPost), from its link. */

import { quotedPost, xHandle } from '../src/backend/posts.js';

const HOST = 'https://api.fxtwitter.com/';
const TIMEOUT = 8000;

const safe = (message) => Object.assign(new Error(message), { safe: true });

/** The X profile `handle` is: { name, handle, avatar (its photo's address,
    full size), verified (false, true, 'gold' or 'gray', as posts.js reads
    it) }. Throws an error marked `safe` when there's no
    such public profile or it can't be read now. */
export async function xProfile(handle, { fetchImpl = fetch } = {}) {
  const h = xHandle(handle);
  if (!h) throw safe('That isn’t an X handle. Try @name or a profile’s link.');
  let r;
  try {
    r = await fetchImpl(HOST + encodeURIComponent(h), {
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch {
    throw safe(
      'X profiles can’t be read right now. Try again, or upload a picture.',
    );
  }
  // A handle with no profile is sent elsewhere.
  if (r.status === 404 || (r.status >= 300 && r.status < 400))
    throw safe(`There’s no X profile @${h}.`);
  if (!r.ok)
    throw safe(
      'X profiles can’t be read right now. Try again, or upload a picture.',
    );
  const u = (await r.json().catch(() => null))?.user;
  if (!u?.screen_name) throw safe(`There’s no X profile @${h}.`);
  // The photo at its largest: X names its sizes in the address.
  const photo =
    typeof u.avatar_url === 'string' &&
    /^https:\/\/pbs\.twimg\.com\//.test(u.avatar_url)
      ? u.avatar_url.replace(/_(normal|bigger|mini)(\.\w+)$/, '_400x400$2')
      : null;
  return {
    name: String(u.name || u.screen_name).slice(0, 50),
    handle: String(u.screen_name).slice(0, 30),
    avatar: photo,
    // X's badges: gold for a business, gray for a government, else blue.
    verified: !u.verification?.verified
      ? false
      : u.verification.type === 'business'
        ? 'gold'
        : u.verification.type === 'government'
          ? 'gray'
          : true,
  };
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
/** When a post was made, as X dates one past a day: "Oct 13", with its
    year when that isn't this one. */
const dated = (at, now) => {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return null;
  const day = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return d.getUTCFullYear() === new Date(now).getUTCFullYear()
    ? day
    : `${day}, ${d.getUTCFullYear()}`;
};
const xImage = (u) =>
  typeof u === 'string' && /^https:\/\/pbs\.twimg\.com\//.test(u) ? u : null;
const xVideo = (u) =>
  typeof u === 'string' && /^https:\/\/video\.twimg\.com\//.test(u) ? u : null;
const clock = (s) =>
  Number.isFinite(s) && s > 0
    ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
    : null;

/** The post on X `link` points to, as a social post quotes it (posts.js):
    { name, handle, avatar, verified, text, media, time, url }. Its
    pictures and videos stay X's own (a video at 720p or less, with its
    picture); an X Article is its title, first lines and cover. Throws an
    error marked `safe` when the link isn't to a post or the post can't be
    read. */
export async function xPost(
  link,
  { fetchImpl = fetch, now = Date.now() } = {},
) {
  const on = quotedPost({
    url: /^https?:\/\//i.test(String(link ?? '').trim())
      ? String(link).trim()
      : `https://${String(link ?? '').trim()}`,
  });
  if (!on) throw safe('That isn’t a link to a post on X.');
  let r;
  try {
    r = await fetchImpl(`${HOST}status/${on.id}`, {
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch {
    throw safe('Posts on X can’t be read right now. Try again.');
  }
  const gone = safe(
    'That post can’t be read: it may be deleted, or its account private.',
  );
  if (r.status === 404 || (r.status >= 300 && r.status < 400)) throw gone;
  if (!r.ok) throw safe('Posts on X can’t be read right now. Try again.');
  const t = (await r.json().catch(() => null))?.tweet;
  const u = t?.author;
  if (!t?.id || !u?.screen_name) throw gone;
  const article = t.article && typeof t.article === 'object' ? t.article : null;
  const text = article
    ? [article.title, article.preview_text]
        .filter((s) => typeof s === 'string' && s.trim())
        .join('\n\n')
    : String(t.text || '');
  const media = [];
  for (const m of t.media?.all || []) {
    if (m?.type === 'photo' && xImage(m.url))
      media.push({
        src: xImage(m.url),
        type: 'image',
        ...(m.altText ? { alt: String(m.altText).slice(0, 1000) } : {}),
      });
    else if (m?.type === 'video' || m?.type === 'gif') {
      // The largest MP4 up to 720p (its sizes listed with the videos),
      // else the one it names.
      const full =
        (t.media.videos || []).find(
          (v) => v && (v.url === m.url || (v.id && v.id === m.id)),
        ) || m;
      const mp4 = [...(full.formats || []), ...(full.variants || [])].filter(
        (f) =>
          (f?.container === 'mp4' || f?.content_type === 'video/mp4') &&
          xVideo(f.url) &&
          /\/(\d+)x(\d+)\//.test(f.url),
      );
      const fit = mp4
        .filter(
          (f) =>
            Math.min(
              ...f.url
                .match(/\/(\d+)x(\d+)\//)
                .slice(1)
                .map(Number),
            ) <= 720,
        )
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      const src = xVideo(fit?.url) || xVideo(m.url);
      if (!src) continue;
      const poster = xImage(m.thumbnail_url);
      const length = clock(m.duration);
      media.push({
        src,
        type: 'video',
        ...(poster ? { poster } : {}),
        ...(length ? { duration: length } : {}),
      });
    }
  }
  const cover = xImage(article?.cover_media?.media_info?.original_img_url);
  if (cover && !media.length) media.push({ src: cover, type: 'image' });
  const time = t.created_timestamp
    ? dated(t.created_timestamp * 1000, now)
    : dated(t.created_at, now);
  return {
    name: String(u.name || u.screen_name).slice(0, 50),
    handle: String(u.screen_name).slice(0, 30),
    avatar:
      xImage(u.avatar_url)?.replace(
        /_(normal|bigger|mini|200x200)(\.\w+)$/,
        '_400x400$2',
      ) || null,
    verified: !u.verification?.verified
      ? false
      : u.verification.type === 'business'
        ? 'gold'
        : u.verification.type === 'government'
          ? 'gray'
          : true,
    text: text.slice(0, 4000),
    media: media.slice(0, 4),
    ...(time ? { time } : {}),
    url: `https://x.com/${u.screen_name}/status/${t.id}`,
  };
}
