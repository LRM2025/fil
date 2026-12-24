/* Social posts: a Code format kept as data, a JSON file Fil shows as the
   post itself (postView.jsx), drawn the way X, Threads, LinkedIn,
   Instagram, TikTok or YouTube (a video, a Short or a post) draw it: its
   words, links, mentions and hashtags, pictures and videos, link cards,
   quoted posts, polls and the thread it makes.

   { title, platform, theme, paidPartnership, author: { verified, handle,
     headline }, posts: [{ id, title, text, media: [{ src, type, alt,
     duration }], tags: [{ handle, name }], credit: { name, handle, avatar,
     verified, url, video },
     link: { url, title, description, image, domain }, quote: { name,
     handle, avatar, verified, text, media, time, url }, poll: { options,
     votes, ends }, stats: { replies, reposts, likes, views, comments },
     time, suggestions: [{ id, text, note, by: { name }, ai, batch, at }]
     }], variants: { <platform>: { posts: [...] } }, clips: { <platform>:
     { <video src>: { start, end, made } } } }

   - `platform` is one of PLATFORMS; `theme` light or dark, or none to
     follow the studio's.
   - Each post after the first continues it: a thread on X and Threads,
     the author's own comments everywhere else.
   - A YouTube video's or Short's `title` is the first post's; its text is
     the description (a TikTok's and an Instagram post's, the caption).
   - A picture, a video or an avatar is a library file by address
     (facet:asset/…) or an https link.
   - A video's `length` is its seconds, for its clips.
   - `clips` are each platform's part of each video, and the clip made of it in
     the Library (postClips.js).
   - A quote's `url` is the quoted post's own link: posted to X, a quote with a
     link to a post there quotes it. In the full view, a link to a post on X
     pasted in an item's words can be made its quote (xPostLinks; the post read
     by server/postProfile.js), and the editor's Quoted post changes its link
     and the words it shows here.
   - `tags` are the people tagged in an item on X, by their handles there
     (`name` as their profile showed it when they were added): X tags them
     in its pictures, and where it has none (a video, a GIF, only words)
     they're @mentioned at the end of its words.
   - `credit` is the post on X an item's video comes from there, in place
     of its own pictures and video: X names who posted it on the video,
     which it does only for a video shown from their own post. `url` is
     that post's link (`creditLink`); `video` its video as X serves it, for
     showing it here.
   - `paidPartnership`: the post is a paid partnership, which X labels
     "Paid partnership" under it (and TikTok's tab turns on Branded
     content for).
   - `suggestions` are changes to a post's words someone proposed or
     Claude offered (a rewrite, `ai`, those asked for together sharing a
     `batch`), each with what it corrects (`note`), until they're accepted
     or dismissed.
   - `variants` are platforms' own posts, edited there in the full view:
     every other platform shows `posts`, and `platform` is only the one
     it opens on (forPlatform). An edit on one platform stays there until
     it's spread to the others (spreadEdit).
   - A post is always by the person: their full name and photo as the
     studio shows them. `author` only says whether they're verified, their
     handle where their profile has no link for the platform, and
     LinkedIn's headline under their name.

   Plain functions on text, for the browser and the server alike. */

import { readClips, videoSrcs } from './postClips.js';

export const POST_MIME = 'application/vnd.fil.post+json';
export const isPostAsset = (a) =>
  a?.kind === 'code' && a.mime_type === POST_MIME;
export const POST_MAX = 1024 * 1024;

export const PLATFORMS = [
  'x',
  'threads',
  'linkedin',
  'instagram',
  'tiktok',
  'youtube',
  'youtube-short',
  'youtube-post',
];
export const PLATFORM_LABEL = {
  x: 'X',
  threads: 'Threads',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  'youtube-short': 'YouTube Shorts',
  'youtube-post': 'YouTube post',
};
/** What one post is called on each platform. */
export const POST_NOUN = {
  x: 'X post',
  threads: 'Threads post',
  linkedin: 'LinkedIn post',
  instagram: 'Instagram post',
  tiktok: 'TikTok video',
  youtube: 'YouTube video',
  'youtube-short': 'YouTube Short',
  'youtube-post': 'YouTube post',
};
/** The network each platform is on: its logo, and the profile link its
    handle comes from. YouTube has three: a video, a Short and a post. */
export const NETWORK = {
  x: 'x',
  threads: 'threads',
  linkedin: 'linkedin',
  instagram: 'instagram',
  tiktok: 'tiktok',
  youtube: 'youtube',
  'youtube-short': 'youtube',
  'youtube-post': 'youtube',
};
export const NETWORKS = [
  'x',
  'threads',
  'linkedin',
  'instagram',
  'tiktok',
  'youtube',
];
export const YOUTUBE_KINDS = ['youtube', 'youtube-short', 'youtube-post'];
/** Where a thread's later posts reply to it; everywhere else they're the
    author's own comments under it. */
export const THREADED = ['x', 'threads'];
// Words a file may use for a platform, as the platform.
const PLATFORM_WORDS = {
  twitter: 'x',
  tweet: 'x',
  'x.com': 'x',
  'threads.net': 'threads',
  'threads.com': 'threads',
  'linked in': 'linkedin',
  li: 'linkedin',
  ig: 'instagram',
  insta: 'instagram',
  reel: 'instagram',
  reels: 'instagram',
  'instagram reel': 'instagram',
  'tik tok': 'tiktok',
  yt: 'youtube',
  'youtube video': 'youtube',
  'youtube long': 'youtube',
  short: 'youtube-short',
  shorts: 'youtube-short',
  'youtube short': 'youtube-short',
  'youtube shorts': 'youtube-short',
  'community post': 'youtube-post',
  'youtube community': 'youtube-post',
  'youtube community post': 'youtube-post',
  'youtube post': 'youtube-post',
};
/** How long each post may be, as the platform counts it (postLength): a
    caption or a description. A YouTube post has no limit we know of. */
export const LIMITS = {
  x: 280,
  threads: 500,
  linkedin: 3000,
  instagram: 2200,
  tiktok: 4000,
  youtube: 5000,
  'youtube-short': 5000,
};
/** How long a comment (a thread's later posts) may be, where they're
    comments. */
export const COMMENT_LIMITS = {
  linkedin: 1250,
  instagram: 2200,
  tiktok: 150,
  youtube: 10000,
  'youtube-short': 10000,
  'youtube-post': 10000,
};
export const LINKEDIN_COMMENT = COMMENT_LIMITS.linkedin;
// A YouTube video's or Short's title.
export const TITLE_MAX = 100;
/** The most pictures and videos a post can carry on each platform. */
export const MEDIA_MAX = {
  x: 4,
  threads: 20,
  linkedin: 20,
  instagram: 20,
  tiktok: 35,
  youtube: 1,
  'youtube-short': 1,
  'youtube-post': 5,
};
/** The shape (width / height) of an Instagram post's media in the feed,
    from its first slide's own: from 4:5 to 1.91:1, and a video taller
    than that down to 3:4, the middle of a 9:16 Reel that the feed and the
    grid show (y 240 to 1680 of 1080 × 1920). */
export const instagramFrame = (shape, video = false) =>
  Math.max(video ? 3 / 4 : 4 / 5, Math.min(1.91, shape));
export const THEMES = ['light', 'dark'];

const plain = (message) => Object.assign(new Error(message), { plain: true });
const str = (v, max) =>
  typeof v === 'string'
    ? v.trim().slice(0, max)
    : typeof v === 'number'
      ? String(v)
      : '';
/** Text kept as written, its lines too, only its ends trimmed. */
const words = (v, max) =>
  typeof v === 'string'
    ? v
        .replace(/\r\n?/g, '\n')
        .replace(/^\s*\n|\s+$/g, '')
        .slice(0, max)
    : '';

/** A picture's or video's address as a post may hold it: a library file
    (facet:asset/<id>) or an https link; else ''. */
export function srcOf(v) {
  const s = str(v, 2000);
  if (/^facet:asset\/[0-9a-f-]{36}$/i.test(s)) return s.toLowerCase();
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return '';
}
/** A link a post may hold: http or https only. */
export function urlOf(v) {
  let s = str(v, 2000);
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.')
      ? u.href
      : '';
  } catch {
    return '';
  }
}
/** "example.com" for a link. */
export const domainOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
/** A link as X and Threads show it: no scheme or www, cut to `max`
    characters with an ellipsis. */
export function shortUrl(url, max = 26) {
  const s = String(url)
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}
const count = (v) => {
  const n = typeof v === 'string' ? Number(v.replace(/[, ]/g, '')) : v;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};
/** 1234 as each platform writes it: 1.2K, 12K, 1.2M. */
export function compact(n) {
  if (n == null) return '';
  if (n < 1000) return String(n);
  const [d, s] = n < 1e6 ? [1e3, 'K'] : n < 1e9 ? [1e6, 'M'] : [1e9, 'B'];
  const v = n / d;
  return (
    (v < 10 ? Math.floor(v * 10) / 10 : Math.floor(v))
      .toString()
      .replace(/\.0$/, '') + s
  );
}

function readMedia(list) {
  const raw = Array.isArray(list) ? list : list ? [list] : [];
  return raw
    .map((m) => {
      if (typeof m === 'string') m = { src: m };
      if (!m || typeof m !== 'object') return null;
      const src = srcOf(m.src ?? m.url ?? m.image ?? m.video);
      if (!src) return null;
      const t = str(m.type ?? m.kind, 10).toLowerCase();
      const out = {
        src,
        type:
          t === 'video' || (!t && m.video)
            ? 'video'
            : t === 'gif'
              ? 'gif'
              : 'image',
      };
      const alt = str(m.alt, 1000);
      if (alt) out.alt = alt;
      const poster = srcOf(m.poster);
      if (poster) out.poster = poster;
      const d = str(m.duration, 8);
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(d)) out.duration = d;
      const length = typeof m.length === 'number' ? m.length : Number(m.length);
      if (
        out.type === 'video' &&
        Number.isFinite(length) &&
        length > 0 &&
        length < 86400
      )
        out.length = Math.round(length * 1000) / 1000;
      return out;
    })
    .filter(Boolean)
    .slice(0, 20);
}
function readLink(l) {
  if (typeof l === 'string') l = { url: l };
  if (!l || typeof l !== 'object') return null;
  const url = urlOf(l.url ?? l.href);
  if (!url) return null;
  const out = { url };
  for (const [k, max] of [
    ['title', 300],
    ['description', 500],
    ['domain', 100],
  ]) {
    const v = str(l[k], max);
    if (v) out[k] = v;
  }
  const image = srcOf(l.image);
  if (image) out.image = image;
  return out;
}
function readStats(s) {
  if (!s || typeof s !== 'object') return null;
  const out = {};
  for (const k of [
    'replies',
    'reposts',
    'likes',
    'views',
    'comments',
    'quotes',
    'shares',
    'bookmarks',
    'saves',
    'subscribers',
  ]) {
    const n = count(
      s[k] ??
        (k === 'reposts'
          ? s.retweets
          : k === 'replies'
            ? s.comments
            : undefined),
    );
    if (n != null) out[k] = n;
  }
  return Object.keys(out).length ? out : null;
}
function readPoll(p) {
  if (!p || typeof p !== 'object') return null;
  const options = (
    Array.isArray(p.options)
      ? p.options
      : Array.isArray(p.choices)
        ? p.choices
        : []
  )
    .map((o) => str(typeof o === 'object' ? (o?.label ?? o?.text) : o, 60))
    .filter(Boolean)
    .slice(0, 4);
  if (options.length < 2) return null;
  const out = { options };
  const votes = (
    Array.isArray(p.votes)
      ? p.votes
      : Array.isArray(p.options)
        ? p.options.map((o) => o?.votes)
        : []
  ).map(count);
  if (votes.length === options.length && votes.every((v) => v != null))
    out.votes = votes;
  const ends = str(p.ends ?? p.left, 40);
  if (ends) out.ends = ends;
  return out;
}
/** Who wrote a post or a quoted one, mended; null when nothing's said. */
function readAuthor(a) {
  if (typeof a === 'string') a = { name: a };
  if (!a || typeof a !== 'object') return null;
  const out = {};
  const name = str(a.name ?? a.displayName, 50);
  if (name) out.name = name;
  const handle = str(a.handle ?? a.username, 40).replace(/^@+/, '');
  if (/^[A-Za-z0-9._]{1,30}$/.test(handle)) out.handle = handle;
  const avatar = srcOf(a.avatar ?? a.photo);
  if (avatar) out.avatar = avatar;
  const v =
    typeof a.verified === 'string' ? a.verified.toLowerCase() : a.verified;
  if (v === 'gold' || v === 'gray' || v === 'grey')
    out.verified = v === 'grey' ? 'gray' : v;
  else if (v === true || v === 'blue') out.verified = true;
  const headline = str(a.headline ?? a.title ?? a.bio, 160);
  if (headline) out.headline = headline;
  return Object.keys(out).length ? out : null;
}
/** Who a post is posted as instead of the person ({ name, handle,
    avatar, verified }, each optional), as they chose it. */
function readAs(v) {
  if (!v || typeof v !== 'object') return null;
  const out = {};
  const name = str(v.name, 50);
  if (name) out.name = name;
  const handle = str(v.handle, 40).replace(/^@+/, '');
  if (/^[A-Za-z0-9._]{1,30}$/.test(handle)) out.handle = handle;
  const avatar = srcOf(v.avatar);
  if (avatar) out.avatar = avatar;
  // Its badge, as an X profile has it (false: none).
  const b =
    typeof v.verified === 'string' ? v.verified.toLowerCase() : v.verified;
  if (b === 'gold' || b === 'gray') out.verified = b;
  else if (b === true || b === false) out.verified = b;
  return Object.keys(out).length ? out : null;
}
/** `post` posted as `as` ({ name, handle, avatar, verified }, over what
    it's posted as now; an empty or null field is the person's own again). */
export function postedAs(post, as) {
  const author = { ...(post.author || {}) };
  const next = readAs(
    Object.fromEntries(
      Object.entries({ ...(author.as || {}), ...as }).filter(
        ([, v]) => v != null && v !== '',
      ),
    ),
  );
  if (next) author.as = next;
  else delete author.as;
  const out = { ...post, author };
  if (!Object.keys(author).length) delete out.author;
  return out;
}
function readQuote(q) {
  if (!q || typeof q !== 'object') return null;
  const text = words(q.text, 4000);
  const media = readMedia(q.media ?? q.images);
  const url = urlOf(
    q.url ?? q.href ?? (typeof q.link === 'string' ? q.link : q.link?.url),
  );
  if (!text && !media.length && !url) return null;
  const out = { ...(readAuthor(q.author ?? q) || {}) };
  // Its author's handle, from its link when it isn't said.
  const by = quotedPost({ url })?.handle;
  if (!out.handle && by) out.handle = by;
  if (text) out.text = text;
  if (media.length) out.media = media;
  if (url) out.url = url;
  const time = str(q.time, 30);
  if (time) out.time = time;
  return out;
}
/** The post on X quote `q` links to ({ id, handle, url }, its link made
    plain), or null when its link isn't one. */
export function quotedPost(q) {
  const m =
    /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:i\/web|([A-Za-z0-9_]{1,15}))\/status(?:es)?\/(\d{1,19})(?:[/?#]|$)/i.exec(
      q?.url || '',
    );
  if (!m) return null;
  const handle = m[1] && m[1].toLowerCase() !== 'i' ? m[1] : null;
  return {
    id: m[2],
    handle,
    url: `https://x.com/${handle || 'i'}/status/${m[2]}`,
  };
}
/** The post on X an item's video comes from (`credit`), mended: who posted
    it, its link and, when known, its video. */
function readCredit(c) {
  if (!c || typeof c !== 'object') return null;
  const on = quotedPost({ url: urlOf(c.url) });
  if (!on) return null;
  const { headline: _, ...by } = readAuthor(c) || {};
  if (!by.handle && on.handle) by.handle = on.handle;
  const [video] = readMedia(c.video).filter((m) => m.type === 'video');
  return { ...by, url: on.url, ...(video ? { video } : {}) };
}
/** The link that, in an X post's words, shows credit `c`'s video. */
export const creditLink = (c) => `${quotedPost(c).url}/video/1`;
/** The links to posts on X in `text`, each once, in order: { link (as
    written), id, handle, url }. */
export function xPostLinks(text = '') {
  const out = [];
  for (const p of textParts(text, 'x')) {
    const on = p.type === 'url' ? quotedPost({ url: p.href }) : null;
    if (on && !out.some((x) => x.id === on.id))
      out.push({ link: p.text, ...on });
  }
  return out;
}
/** `text` without `link` (as written in it), the line it was alone on
    gone with it. */
export function dropLink(text = '', link = '') {
  const at = link ? text.indexOf(link) : -1;
  if (at < 0) return text;
  return (
    text.slice(0, at).replace(/[ \t]+$/, '') +
    (/^[ \t]*(\n|$)/.test(text.slice(at + link.length)) ? '' : ' ') +
    text.slice(at + link.length).replace(/^[ \t]+/, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
/** People tagged on X, as many as it takes (TAGS_MAX). */
export const TAGS_MAX = 10;
/** `raw` as an X handle (from "@name", "name" or a profile's address), or
    '' when it isn't one. */
export function xHandle(raw) {
  let s = String(raw ?? '').trim();
  const link =
    /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#\s]+)/i.exec(
      s,
    );
  if (link) s = link[1];
  s = s.replace(/^@+/, '');
  return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : '';
}
/** An item's people tagged on X, mended: each by handle once, up to TAGS_MAX. */
function readTags(v) {
  const out = [];
  for (let t of Array.isArray(v) ? v : []) {
    if (typeof t === 'string') t = { handle: t };
    const handle = xHandle(t?.handle ?? t?.username);
    if (
      !handle ||
      out.some((x) => x.handle.toLowerCase() === handle.toLowerCase())
    )
      continue;
    const name = str(t.name, 50);
    out.push({ handle, ...(name ? { name } : {}) });
  }
  return out.slice(0, TAGS_MAX);
}
function readOne(p) {
  if (typeof p === 'string') p = { text: p };
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const out = {};
  const id = str(p.id, 60);
  if (id) out.id = id;
  const title = str(p.title, 300);
  if (title) out.title = title;
  const text = words(
    p.text ?? p.body ?? p.content ?? p.caption ?? p.description,
    25000,
  );
  if (text) out.text = text;
  const media = readMedia(
    p.media ?? p.images ?? p.attachments?.filter?.((x) => x?.type !== 'link'),
  );
  if (media.length) out.media = media;
  const tags = readTags(p.tags);
  if (tags.length) out.tags = tags;
  const credit = readCredit(p.credit);
  if (credit) out.credit = credit;
  const link = readLink(p.link ?? p.card);
  if (link) out.link = link;
  const quote = readQuote(p.quote);
  if (quote) out.quote = quote;
  const poll = readPoll(p.poll);
  if (poll) out.poll = poll;
  const stats = readStats(p.stats ?? p.metrics);
  if (stats) out.stats = stats;
  const time = str(p.time, 30);
  if (time) out.time = time;
  const suggestions = readSuggestions(p.suggestions);
  if (suggestions.length) out.suggestions = suggestions;
  return out.text ||
    out.title ||
    out.media ||
    out.link ||
    out.quote ||
    out.poll ||
    out.credit
    ? out
    : null;
}
export const SUGGESTIONS_MAX = 12;
/** A post's suggestions: each with words, its id unique, the newest
    SUGGESTIONS_MAX kept. */
function readSuggestions(v) {
  if (!Array.isArray(v)) return [];
  const list = v
    .map((x) => {
      if (typeof x === 'string') x = { text: x };
      if (!x || typeof x !== 'object') return null;
      const text = words(x.text, 25000);
      if (!text) return null;
      const out = { id: str(x.id, 40), text };
      const note = str(x.note ?? x.label, 120);
      if (note) out.note = note;
      const name = str(typeof x.by === 'string' ? x.by : x.by?.name, 80);
      if (name) out.by = { name };
      if (x.ai === true) out.ai = true;
      const batch = str(x.batch, 40);
      if (batch) out.batch = batch;
      const at = str(x.at, 40);
      if (at) out.at = at;
      return out;
    })
    .filter(Boolean)
    .slice(-SUGGESTIONS_MAX);
  const seen = new Set();
  return list.map((x, i) => {
    let id = x.id;
    if (!id || seen.has(id)) {
      let k = i + 1;
      while (seen.has(`s${k}`)) k++;
      id = `s${k}`;
    }
    seen.add(id);
    return { ...x, id };
  });
}
/** Ids unique within the post: its own, else made from its place. */
function uniqueIds(list) {
  const seen = new Set();
  return list.map((x, i) => {
    let id = x.id;
    if (!id || seen.has(id)) {
      let k = i + 1;
      while (seen.has(`p${k}`)) k++;
      id = `p${k}`;
    }
    seen.add(id);
    return id;
  });
}
/** The platform a file names, else X. */
export function platformOf(v) {
  const s = str(v, 30)
    .toLowerCase()
    .replace(/[\s_]+/g, ' ');
  if (PLATFORMS.includes(s.replace(/ /g, '-'))) return s.replace(/ /g, '-');
  return PLATFORM_WORDS[s] || 'x';
}

/** A post's text, read into its model (see the top of this file), with
    whatever a file or a model got slightly wrong mended: a list alone is
    its posts, a lone post's fields at the top are that post, an unknown
    platform is X, and every post gets an id. Throws an error marked
    `plain` when it isn't one. */
export function readPost(text) {
  let v;
  try {
    v = JSON.parse(String(text ?? '').replace(/^﻿/, ''));
  } catch {
    throw plain('This post isn’t valid JSON.');
  }
  if (Array.isArray(v)) v = { posts: v };
  if (!v || typeof v !== 'object')
    throw plain('A post is a JSON object with a list of posts.');
  const raw =
    v.posts ??
    v.thread ??
    v.items ??
    (v.text || v.media || v.link ? [v] : null);
  if (!Array.isArray(raw)) throw plain('A post needs a list of posts.');
  const posts = raw.map(readOne).filter(Boolean).slice(0, 50);
  if (!posts.length)
    throw plain('A post needs some words, a picture or a link.');
  const ids = uniqueIds(posts);
  const out = {};
  const title = str(v.title ?? v.name, 120);
  if (title) out.title = title;
  out.platform = platformOf(v.platform ?? v.network);
  const theme = str(v.theme, 10).toLowerCase();
  if (THEMES.includes(theme)) out.theme = theme;
  if (v.paidPartnership === true) out.paidPartnership = true;
  // Only what a profile may not say: a name or photo written in isn't
  // the person's, so it's left out, unless the person chose who it's
  // posted as (`as`, from its full view's editor).
  const a = readAuthor(v.author ?? v.user) || {};
  const author = Object.fromEntries(
    Object.entries(a).filter(([k]) =>
      ['verified', 'handle', 'headline'].includes(k),
    ),
  );
  const as = readAs(v.author?.as);
  if (as) author.as = as;
  if (Object.keys(author).length) out.author = author;
  out.posts = posts.map((p, i) => ({ id: ids[i], ...p, id: ids[i] }));
  // Each platform's own, when it differs from the posts every other shows.
  const variants = {};
  const same = JSON.stringify(out.posts);
  for (const [k, x] of Object.entries(
    v.variants && typeof v.variants === 'object' && !Array.isArray(v.variants)
      ? v.variants
      : {},
  )) {
    if (!PLATFORMS.includes(k)) continue;
    const own = (Array.isArray(x) ? x : x?.posts)
      ?.map?.(readOne)
      .filter(Boolean)
      .slice(0, 50);
    if (!own?.length) continue;
    const vids = uniqueIds(own);
    const list = own.map((q, i) => ({ id: vids[i], ...q, id: vids[i] }));
    if (JSON.stringify(list) !== same) variants[k] = { posts: list };
  }
  if (Object.keys(variants).length) out.variants = variants;
  // Each platform's part of its videos, only of videos it shows.
  const clips = readClips(v.clips, videoSrcs(out), PLATFORMS);
  if (clips) out.clips = clips;
  return out;
}

/** `post` as `platform` shows it (the one it opens on, else): that
    platform's own posts, else the ones every platform shares; without
    the other platforms'. */
export function forPlatform(post, platform = post.platform) {
  const { variants, ...rest } = post;
  return {
    ...rest,
    platform,
    posts: variants?.[platform]?.posts || post.posts,
  };
}
/** `file` (a whole post) with `post`, one platform's as forPlatform gives
    it and changed: its posts that platform's own, the rest the file's. */
export function withPlatform(file, post) {
  const { posts, platform, variants: _, ...rest } = post;
  return {
    ...file,
    ...rest,
    platform,
    variants: { ...(file.variants || {}), [platform]: { posts } },
  };
}

const SPREAD = ['title', 'text', 'media', 'link', 'quote', 'poll'];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Where `del` (between `pre` and `post` in the words it came from) is in
    `x`, from `from` on: found by as much of the words around it as `x`
    still has; -1 when it isn't there. */
function placeOf(x, from, pre, del, post) {
  for (const [n, m] of [
    [40, 40],
    [40, 0],
    [0, 40],
    [16, 16],
    [16, 0],
    [0, 16],
    [6, 6],
    [6, 0],
    [0, 6],
    [0, 0],
  ]) {
    const a = pre.slice(-n || pre.length),
      b = post.slice(0, m);
    const left = n ? a : '';
    // Words added with nothing around them to place them by aren't placed.
    if (!del && !left && !b) continue;
    if (!del && (left + b).trim().length < 3) continue;
    const at = x.indexOf(left + del + b, from);
    if (at >= 0) return at + left.length;
  }
  return -1;
}
/** Words `x` (another platform's for the same post) with the change from
    `a` to `b` made in them too: each changed run where the words around
    it are; one that can't be placed is left out. */
export function patchText(x = '', a = '', b = '') {
  if (x === a || !x) return b;
  const runs = diffWords(a, b);
  let out = x,
    from = 0;
  for (let k = 0; k < runs.length; k++) {
    if (runs[k].type === 'same') continue;
    const pre = runs[k - 1]?.type === 'same' ? runs[k - 1].text : '';
    let del = '',
      add = '';
    while (k < runs.length && runs[k].type !== 'same') {
      if (runs[k].type === 'del') del += runs[k].text;
      else add += runs[k].text;
      k++;
    }
    const post = runs[k]?.type === 'same' ? runs[k].text : '';
    k--;
    const at = placeOf(out, from, pre, del, post);
    if (at < 0) continue;
    out = out.slice(0, at) + add + out.slice(at + del.length);
    from = at + add.length;
  }
  return out;
}
/** Posts `target` (another platform's) with the edit from `before` to
    `after` (one platform's) made in them too, post by post (the same ids):
    words changed where they are, pictures, links, quotes and polls as
    edited, posts added beside the ones before them, removed and moved. */
export function applyEdit(target, before, after) {
  const was = new Map(before.map((x) => [x.id, x]));
  const now = new Map(after.map((x) => [x.id, x]));
  let out = target.filter((x) => !was.has(x.id) || now.has(x.id));
  out = out.map((x) => {
    const a = was.get(x.id),
      b = now.get(x.id);
    if (!a || !b) return x;
    let y = x;
    for (const f of SPREAD) {
      if (same(a[f], b[f]) || same(x[f], b[f])) continue;
      const v =
        (f === 'text' || f === 'title') && !same(x[f], a[f])
          ? patchText(x[f], a[f], b[f])
          : b[f];
      y = { ...y };
      if (v == null || v === '') delete y[f];
      else y[f] = v;
    }
    return y;
  });
  // Moved: the posts both keep, in the edit's order, in the places they hold.
  const rank = new Map(after.map((x, i) => [x.id, i]));
  const order = (list) =>
    list.map((x) => x.id).filter((id) => was.has(id) && rank.has(id));
  if (order(before).join() !== order(after).join()) {
    const slots = out.flatMap((x, i) =>
      was.has(x.id) && rank.has(x.id) ? [i] : [],
    );
    const moving = slots
      .map((i) => out[i])
      .sort((p, q) => rank.get(p.id) - rank.get(q.id));
    out = [...out];
    slots.forEach((at, k) => (out[at] = moving[k]));
  }
  after.forEach((b, i) => {
    if (was.has(b.id) || out.some((x) => x.id === b.id)) return;
    const prev = after
      .slice(0, i)
      .reverse()
      .find((y) => out.some((x) => x.id === y.id));
    const at = prev ? out.findIndex((x) => x.id === prev.id) + 1 : 0;
    const { suggestions: _, ...add } = b;
    out = [...out.slice(0, at), add, ...out.slice(at)];
  });
  return out.length ? out.slice(0, 50) : target;
}
/** `file` with the edit made on `platform` (its posts from `before` to
    what they are now) made on every other platform too. */
export function spreadEdit(file, platform, before) {
  const after = forPlatform(file, platform).posts;
  const variants = Object.fromEntries(
    Object.entries(file.variants || {}).map(([k, v]) => [
      k,
      k === platform ? v : { posts: applyEdit(v.posts, before, after) },
    ]),
  );
  return { ...file, posts: applyEdit(file.posts, before, after), variants };
}
/** A post as its file's text. */
export const writePost = (post) => JSON.stringify(post, null, 2) + '\n';
/** Why `text` can't be a post's file, or null when it can. */
export function postProblem(text) {
  if (new TextEncoder().encode(String(text)).length > POST_MAX)
    return 'A post can be up to 1 MB.';
  try {
    readPost(text);
    return null;
  } catch (e) {
    return e.message;
  }
}
/** What a post's file is called: its title, else its first words. */
export function postName(text) {
  try {
    const p = readPost(text);
    if (p.title) return p.title;
    if (p.posts[0].title) return p.posts[0].title.slice(0, 120);
    const first = (p.posts[0].text || '').replace(/\s+/g, ' ').trim();
    if (!first) return POST_NOUN[p.platform];
    return first.length > 60
      ? first.slice(0, 59).replace(/\s+\S*$/, '') + '…'
      : first;
  } catch {
    return 'Post';
  }
}

/* ---------- text ---------- */

// A link written out (with its scheme, www., or a bare domain with a
// path), a mention, a hashtag and a cashtag.
const URL_RE =
  /\b(?:https?:\/\/|www\.)[^\s<>"]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|ai|co|dev|app|design|so|xyz|me|gg|tv|ly)(?:\/[^\s<>"]*)?/gi;
const MENTION_RE = /(^|[^\w@/.])@([A-Za-z0-9_]{1,30}(?:\.[A-Za-z0-9_]+)*)/g;
const TAG_RE = /(^|[^\w&/#])#([\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*)/gu;
const TIME_RE = /(^|[^\w:/.])((?:\d{1,2}:)?\d{1,2}:[0-5]\d)(?![\w:])/g;
const CASH_RE = /(^|[^\w$])\$([A-Za-z]{1,6})(?![\w])/g;
// What ends a sentence after a link, rather than being part of it.
const TRAIL = /[.,:;!?)\]'"’”]+$/;

/** `text` in runs, each { type, text, href }: text, a url (with `show`,
    as `platform` shows it), a mention, a hashtag or a cashtag. */
export function textParts(text = '', platform = 'x') {
  const marks = [];
  for (const m of String(text).matchAll(URL_RE)) {
    let raw = m[0];
    const trail = TRAIL.exec(raw);
    if (trail) raw = raw.slice(0, -trail[0].length);
    if (!raw) continue;
    // An email address isn't a link.
    if (m.index > 0 && text[m.index - 1] === '@') continue;
    const href = urlOf(raw);
    if (href)
      marks.push({
        at: m.index,
        end: m.index + raw.length,
        type: 'url',
        text: raw,
        href,
      });
  }
  const free = (at, end) => !marks.some((k) => at < k.end && end > k.at);
  const add = (re, type, sigil) => {
    for (const m of String(text).matchAll(re)) {
      const at = m.index + m[1].length;
      const end = at + 1 + m[2].length;
      if (free(at, end)) marks.push({ at, end, type, text: sigil + m[2] });
    }
  };
  // YouTube links each time in a description or comment to that moment.
  if (platform === 'youtube')
    for (const m of String(text).matchAll(TIME_RE)) {
      const at = m.index + m[1].length;
      const end = at + m[2].length;
      if (free(at, end)) marks.push({ at, end, type: 'time', text: m[2] });
    }
  add(MENTION_RE, 'mention', '@');
  add(TAG_RE, 'tag', '#');
  if (platform === 'x') add(CASH_RE, 'cash', '$');
  marks.sort((a, b) => a.at - b.at);
  const out = [];
  let at = 0;
  for (const k of marks) {
    if (k.at > at) out.push({ type: 'text', text: text.slice(at, k.at) });
    out.push(
      k.type === 'url'
        ? {
            type: 'url',
            text: k.text,
            href: k.href,
            show:
              platform === 'x' || platform === 'threads'
                ? shortUrl(k.text)
                : k.text,
          }
        : { type: k.type, text: k.text },
    );
    at = k.end;
  }
  if (at < text.length) out.push({ type: 'text', text: text.slice(at) });
  return out;
}

/** Where a mention, hashtag or cashtag (`text` with its @, # or $) goes on
    `platform`, as the site links it; '' where it isn't a link there
    (LinkedIn's mentions are names, not handles). */
export function pageFor(platform, type, text) {
  const v = encodeURIComponent(String(text).slice(1));
  const low = v.toLowerCase();
  const net = NETWORK[platform] || platform;
  if (type === 'mention')
    return (
      {
        x: `https://x.com/${v}`,
        threads: `https://www.threads.com/@${v}`,
        instagram: `https://www.instagram.com/${v}/`,
        tiktok: `https://www.tiktok.com/@${v}`,
        youtube: `https://www.youtube.com/@${v}`,
      }[net] || ''
    );
  if (type === 'tag')
    return (
      {
        x: `https://x.com/hashtag/${v}`,
        threads: `https://www.threads.com/search?q=${v}&serp_type=tags`,
        linkedin: `https://www.linkedin.com/feed/hashtag/${low}/`,
        instagram: `https://www.instagram.com/explore/tags/${low}/`,
        tiktok: `https://www.tiktok.com/tag/${low}`,
        youtube: `https://www.youtube.com/hashtag/${low}`,
      }[net] || ''
    );
  if (type === 'cash' && net === 'x') return `https://x.com/search?q=%24${v}`;
  return '';
}

/** What the `i`th item of a post on `platform` is called: a thread's
    original post and its replies; elsewhere the post (or video) and the
    comments under it, the first of them the pinned one where a site pins
    it, or LinkedIn's first comment. */
export function partName(platform, i) {
  if (THREADED.includes(platform)) return i ? `Reply ${i}` : 'Original post';
  if (!i)
    return (
      { tiktok: 'Video', youtube: 'Video', 'youtube-short': 'Short' }[
        platform
      ] || 'Post'
    );
  if (i === 1 && platform === 'linkedin') return 'First comment';
  if (i === 1) return 'Pinned comment';
  return `Comment ${i}`;
}
/** Item `i` named in a sentence: "the original post", "the pinned
    comment", but "reply 2". */
export function partRef(platform, i) {
  const name = partName(platform, i);
  return (
    (/\d$/.test(name) ? '' : 'the ') +
    name.charAt(0).toLowerCase() +
    name.slice(1)
  );
}
/** `post` with item `from` moved to place `to` (counted after it's
    taken out). */
export function moveItem(post, from, to) {
  const posts = [...post.posts];
  if (from === to || from < 0 || from >= posts.length) return post;
  const [x] = posts.splice(from, 1);
  posts.splice(Math.max(0, Math.min(to, posts.length)), 0, x);
  return { ...post, posts };
}
/** `post` with item `from`'s picture or video `at` moved to item `to`,
    before its one at `before` (or last), as `before` counts them now;
    null when `to` already holds as many as its platform takes. */
export function moveMedia(post, from, at, to, before = null) {
  const list = post.posts.map((x) => ({ ...x, media: [...(x.media || [])] }));
  const m = list[from]?.media[at];
  if (!m || !list[to]) return post;
  if (to !== from && list[to].media.length >= (MEDIA_MAX[post.platform] || 20))
    return null;
  list[from].media.splice(at, 1);
  let place = before == null ? list[to].media.length : before;
  if (to === from && before != null && before > at) place--;
  list[to].media.splice(
    Math.max(0, Math.min(place, list[to].media.length)),
    0,
    m,
  );
  for (const x of list) if (!x.media.length) delete x.media;
  return { ...post, posts: list };
}
/** `post` without item `k`'s picture or video `at`. */
export function dropMedia(post, k, at) {
  const posts = post.posts.map((x, i) => {
    if (i !== k) return x;
    const y = { ...x, media: (x.media || []).filter((_, j) => j !== at) };
    if (!y.media.length) delete y.media;
    return y;
  });
  return { ...post, posts };
}

/** How `b` differs from `a`, word by word: runs of { type: 'same', 'add'
    or 'del', text }, a change of several words in a row shown as one (the
    spaces between them with it). Texts too long to compare word by word
    show as one change. */
export function diffWords(a = '', b = '') {
  const A = String(a).match(/\s+|\S+/g) || [];
  const B = String(b).match(/\s+|\S+/g) || [];
  let start = 0;
  while (start < A.length && start < B.length && A[start] === B[start]) start++;
  let ea = A.length,
    eb = B.length;
  while (ea > start && eb > start && A[ea - 1] === B[eb - 1]) {
    ea--;
    eb--;
  }
  const runs = [];
  const push = (type, text) => {
    if (!text) return;
    const last = runs[runs.length - 1];
    if (last?.type === type) last.text += text;
    else runs.push({ type, text });
  };
  push('same', A.slice(0, start).join(''));
  const a2 = A.slice(start, ea),
    b2 = B.slice(start, eb);
  const n = a2.length,
    m = b2.length;
  if (n * m > 4e6) {
    push('del', a2.join(''));
    push('add', b2.join(''));
  } else {
    // The longest run of words both keep, from the end.
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        dp[i][j] =
          a2[i] === b2[j]
            ? dp[i + 1][j + 1] + 1
            : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0,
      j = 0;
    while (i < n && j < m) {
      if (a2[i] === b2[j]) {
        push('same', a2[i++]);
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) push('del', a2[i++]);
      else push('add', b2[j++]);
    }
    while (i < n) push('del', a2[i++]);
    while (j < m) push('add', b2[j++]);
  }
  push('same', A.slice(ea).join(''));
  // Changes with only spaces kept between them read as one change.
  const out = [];
  for (let k = 0; k < runs.length; ) {
    if (runs[k].type === 'same') {
      out.push(runs[k++]);
      continue;
    }
    let del = '',
      add = '';
    while (k < runs.length) {
      const r = runs[k];
      if (
        r.type === 'same' &&
        !(/^\s+$/.test(r.text) && runs[k + 1] && runs[k + 1].type !== 'same')
      )
        break;
      if (r.type !== 'add') del += r.text;
      if (r.type !== 'del') add += r.text;
      k++;
    }
    if (del) out.push({ type: 'del', text: del });
    if (add) out.push({ type: 'add', text: add });
  }
  return out;
}

/** Where place `at` in `shown` (a post's words as drawn: links shortened,
    a fold's "more" at the end) is in `source` (its words as written): the
    same place in words both have; in words drawn otherwise, the same place
    in what they start with, else as far into the words written. */
export function placeIn(shown = '', source = '', at = 0) {
  if (shown === source) return Math.max(0, Math.min(at, source.length));
  const runs = diffWords(shown, source);
  let r = 0,
    t = 0;
  for (let k = 0; k < runs.length; k++) {
    const x = runs[k];
    const n = x.text.length;
    if (x.type === 'add') {
      t += n;
      continue;
    }
    if (at <= r + n) {
      const d = at - r;
      if (x.type === 'same') return t + d;
      const add = runs[k + 1]?.type === 'add' ? runs[k + 1].text : '';
      let c = 0;
      while (c < n && c < add.length && x.text[c] === add[c]) c++;
      return (
        t +
        (d <= c
          ? d
          : c + Math.round(((d - c) / Math.max(1, n - c)) * (add.length - c)))
      );
    }
    r += n;
    if (x.type === 'same') t += n;
  }
  return source.length;
}

/** Hashtag `tag` added to `text` as `platform` places one: at the end of
    the last line on X and Threads, else with the hashtags on its last
    line, or on a line of its own after a blank one. */
export function withTag(text, tag, platform) {
  const t = String(text || '').replace(/\s+$/, '');
  const add = '#' + String(tag).replace(/^#+/, '');
  if (!t) return add;
  const last = t.split('\n').pop();
  if (THREADED.includes(platform) || /^(?:#[\p{L}\p{N}_]+\s*)+$/u.test(last))
    return `${t} ${add}`;
  return `${t}\n\n${add}`;
}

/** Seconds in a time written "2:03" or "1:02:03". */
export const seconds = (t = '') =>
  String(t)
    .split(':')
    .reduce((sum, x) => sum * 60 + Number(x), 0);
/** A YouTube description's chapters as YouTube takes them: lines starting
    with a time, the first at 0:00, at least three, each later than the one
    before; else none. */
export function chaptersOf(text = '') {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m =
      /^\s*((?:\d{1,2}:)?\d{1,2}:[0-5]\d)\s+(?:[-–—:·|]\s*)?(\S.*)$/.exec(line);
    if (m) out.push({ at: seconds(m[1]), title: m[2].trim() });
  }
  if (
    out.length < 3 ||
    out[0].at !== 0 ||
    out.some((c, i) => i && c.at <= out[i - 1].at)
  )
    return [];
  return out;
}

/* X counts most characters as 1 and the rest (CJK, emoji) as 2, and every
   link as 23 (twitter-text's weightedLength). */
const LIGHT = [
  [0, 4351],
  [8192, 8205],
  [8208, 8223],
  [8242, 8247],
];
const weight = (cp) => (LIGHT.some(([a, b]) => cp >= a && cp <= b) ? 1 : 2);
/** How long `text` is as `platform` counts it against LIMITS. */
export function postLength(text = '', platform = 'x') {
  const s = String(text).normalize('NFC');
  if (platform !== 'x') return [...s].length;
  let n = 0;
  let rest = s;
  for (const p of textParts(s, 'x')) if (p.type === 'url') n += 23;
  for (const p of textParts(s, 'x'))
    if (p.type === 'url') rest = rest.replace(p.text, '');
  // An emoji sequence (a skin tone, a family joined with ZWJ) counts once.
  const seg =
    typeof Intl !== 'undefined' && Intl.Segmenter
      ? [
          ...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(
            rest,
          ),
        ].map((g) => g.segment)
      : [...rest];
  for (const g of seg)
    n += /\p{Extended_Pictographic}/u.test(g) ? 2 : weight(g.codePointAt(0));
  return n;
}
/** The posts over their platform's limit: [{ id, length, limit }], a
    video's title too ({ …, title: true }). */
export function overLimit(post) {
  const out = [];
  const pl = post.platform;
  post.posts.forEach((p, i) => {
    const limit =
      i > 0 && !THREADED.includes(pl) ? COMMENT_LIMITS[pl] : LIMITS[pl];
    const length = postLength(p.text || '', pl);
    if (limit && length > limit) out.push({ id: p.id, length, limit });
    if (
      i === 0 &&
      p.title &&
      (pl === 'youtube' || pl === 'youtube-short') &&
      [...p.title].length > TITLE_MAX
    )
      out.push({
        id: p.id,
        length: [...p.title].length,
        limit: TITLE_MAX,
        title: true,
      });
  });
  return out;
}
/** "Thread · 4 posts" or "Post", and anything over a limit. */
export function postSummary(post) {
  const n = post.posts.length;
  const pl = post.platform;
  const what =
    n === 1
      ? POST_NOUN[pl]
      : THREADED.includes(pl)
        ? `${PLATFORM_LABEL[pl]} thread · ${n} posts`
        : `${POST_NOUN[pl]} · ${n - 1} comment${n > 2 ? 's' : ''}`;
  const over = overLimit(post);
  if (!over.length) return what;
  const title = over.find((o) => o.title);
  const rest = over.filter((o) => !o.title);
  return [
    what,
    title && `title over ${TITLE_MAX} characters`,
    rest.length &&
      `${rest.length} over ${rest[0].limit.toLocaleString('en')} characters`,
  ]
    .filter(Boolean)
    .join(' · ');
}
/** Who a post shows as its author on `platform`: you (`me`: { name, photo }),
    with the handle its file gives, unless you chose to post it as someone
    else (the file's `author.as`: a name, handle or photo of its own, else
    `me.postAs`, who all your posts show). The file says whether they're
    verified and LinkedIn's headline. */
export function authorFor(post, platform, me = {}) {
  const a = post?.author || {};
  // Who the person chose to post it as, over who their posts show by
  // default (their profile's postAs), over their own.
  const as = { ...(me.postAs || {}), ...(a.as || {}) };
  const name = as.name || me.name || 'You';
  const handle =
    as.handle ||
    a.handle ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 15) ||
    'you';
  return {
    name,
    handle,
    avatar: as.avatar || me.photo || null,
    verified: as.verified ?? (a.verified || false),
    headline: a.headline || '',
  };
}
/** The library files a post shows by address (its pictures, videos,
    avatars and card images). */
export function postAssetIds(post) {
  const ids = new Set();
  const take = (s) => {
    const m = /^facet:asset\/([0-9a-f-]{36})$/.exec(s || '');
    if (m) ids.add(m[1]);
  };
  take(post.author?.as?.avatar);
  for (const p of [
    ...post.posts,
    ...Object.values(post.variants || {}).flatMap((v) => v.posts),
  ]) {
    for (const m of p.media || []) (take(m.src), take(m.poster));
    take(p.link?.image);
    take(p.quote?.avatar);
    for (const m of p.quote?.media || []) take(m.src);
  }
  return [...ids];
}
