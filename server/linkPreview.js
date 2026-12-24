import { fetchLink } from './fetchLink.js';

/* What the page behind a link says of itself: its title, a line, its
   picture, its site and icon; for a picture, the picture; for a YouTube or
   Vimeo video, the video. Pages are fetched by fetchLink.js (public
   addresses only, never more than the start of a page) and read as text,
   never run. */

// The start of a page read for what it says of itself.
const HEAD_BYTES = 768 * 1024;
// How long a link may take to answer.
const WAIT = 7000;

const clip = (s, n) => {
  const t = String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
};

/** The video `href` plays, on YouTube or Vimeo: { provider, id }, or null. */
export function videoOf(href) {
  let u;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  const yt = /^[\w-]{11}$/;
  if (host === 'youtu.be') {
    const id = u.pathname.split('/')[1];
    return yt.test(id) ? { provider: 'youtube', id } : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = u.searchParams.get('v');
    if (u.pathname === '/watch' && yt.test(v || ''))
      return { provider: 'youtube', id: v };
    const m = /^\/(shorts|embed|live)\/([\w-]{11})/.exec(u.pathname);
    return m ? { provider: 'youtube', id: m[2] } : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = /^\/(?:video\/)?(\d{4,12})(?:\/|$)/.exec(u.pathname);
    return m ? { provider: 'vimeo', id: m[1] } : null;
  }
  return null;
}

const NAMED = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
};
/** `s` with its HTML entities written out. */
export function unescapeHtml(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
    if (e[0] === '#') {
      const n =
        e[1] === 'x' || e[1] === 'X'
          ? parseInt(e.slice(2), 16)
          : parseInt(e.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
    }
    return NAMED[e.toLowerCase()] ?? all;
  });
}

// A tag's attributes, by lower-cased name.
function attrsOf(tag) {
  const out = {};
  for (const m of tag.matchAll(
    /([a-zA-Z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g,
  ))
    out[m[1].toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? '';
  return out;
}

/** `href` from page `base` as an https address, or ''. */
function httpsUrl(href, base) {
  if (!href) return '';
  try {
    const u = new URL(unescapeHtml(href).trim(), base);
    return u.protocol === 'https:' && u.href.length <= 2000 ? u.href : '';
  } catch {
    return '';
  }
}

/** What page `html` (at `base`) says of itself: { title, text, image,
    site, icon }, each '' when it says nothing. */
export function pageMeta(html, base) {
  const end = html.search(/<\/head\s*>/i);
  const head = html.slice(0, end > 0 ? end : 400000);
  const meta = new Map();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrsOf(m[0]);
    const key = (a.property || a.name || a.itemprop || '').toLowerCase();
    if (key && a.content != null && !meta.has(key))
      meta.set(key, unescapeHtml(a.content));
  }
  const pick = (...keys) =>
    keys.map((k) => meta.get(k)).find((v) => v && v.trim()) || '';
  const tag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head);
  let icon = '';
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrsOf(m[0]);
    if (
      /(^|\s)(icon|shortcut icon|apple-touch-icon)(\s|$)/i.test(a.rel || '') &&
      a.href
    ) {
      icon = httpsUrl(a.href, base);
      if (icon) break;
    }
  }
  const host = (() => {
    try {
      return new URL(base).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  })();
  return {
    title: clip(
      pick('og:title', 'twitter:title') || (tag ? unescapeHtml(tag[1]) : ''),
      200,
    ),
    text: clip(
      pick('og:description', 'twitter:description', 'description'),
      300,
    ),
    image: httpsUrl(
      pick(
        'og:image:secure_url',
        'og:image',
        'og:image:url',
        'twitter:image',
        'twitter:image:src',
      ),
      base,
    ),
    site: clip(pick('og:site_name', 'application-name') || host, 80),
    icon,
  };
}

/** `body` (bytes) as text, in `charset` or the one its page names. */
function textOf(body, charset) {
  const name =
    charset ||
    (/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(
      body.subarray(0, 4096).toString('latin1'),
    ) || [])[1] ||
    'utf-8';
  try {
    return new TextDecoder(name.toLowerCase()).decode(body);
  } catch {
    return body.toString('utf8');
  }
}

/** A video's preview, from what its site's oEmbed says of it. */
async function videoPreview(url, { provider, id }, read) {
  const ask =
    provider === 'youtube'
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
      : `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`;
  let o = {};
  try {
    o = JSON.parse(
      (await read(ask, { max: 64 * 1024, timeout: WAIT })).body.toString(
        'utf8',
      ),
    );
  } catch {
    /* The video still plays without its title. */
  }
  return {
    url,
    kind: 'video',
    provider,
    id,
    title: clip(o.title, 200),
    text: clip(o.author_name, 120),
    site: provider === 'youtube' ? 'YouTube' : 'Vimeo',
    image:
      httpsUrl(o.thumbnail_url, ask) ||
      (provider === 'youtube'
        ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
        : ''),
  };
}

/** The preview of one link, or null when it has nothing to show. `read`
    is fetchLink (a stand-in in tests). */
export async function previewOf(url, read = fetchLink) {
  const video = videoOf(url);
  if (video) return videoPreview(url, video, read);
  const got = await read(url, {
    max: HEAD_BYTES,
    cut: true,
    pageOnly: true,
    timeout: WAIT,
  });
  if (/^image\/(png|jpe?g|gif|webp|avif)$/.test(got.type)) {
    const image = httpsUrl(got.url);
    if (!image) return null;
    const host = new URL(got.url).hostname.replace(/^www\./, '');
    return {
      url,
      kind: 'image',
      image,
      site: host,
      title: clip(
        decodeURIComponent(new URL(got.url).pathname.split('/').pop() || ''),
        200,
      ),
    };
  }
  if (!got.body.length) return null;
  const meta = pageMeta(textOf(got.body, got.charset), got.url);
  if (!meta.title && !meta.text && !meta.image) return null;
  return { url, kind: 'page', ...meta };
}

/* ---------- a link's title (a calculator's links) ---------- */

// The most asked for at once, and titles kept (a day; an hour for a page
// that said nothing, which may only have been slow).
export const TITLES = 8;
const KEPT = 2000;
const kept = new Map();

/** What each of `urls` (web addresses, up to TITLES) calls itself:
    { [url]: { title, site } }, `title` '' for one that says nothing or
    can't be read. A calculator shows a link written as its address by
    this (src/backend/calcView.jsx). `read` is fetchLink (a stand-in in
    tests). */
export async function linkTitles(
  urls,
  { read = fetchLink, now = Date.now() } = {},
) {
  const list = [
    ...new Set(
      (Array.isArray(urls) ? urls : []).filter(
        (u) =>
          typeof u === 'string' &&
          u.length <= 2000 &&
          /^https?:\/\/[^/?#\s]/i.test(u),
      ),
    ),
  ].slice(0, TITLES);
  const out = {};
  await Promise.all(
    list.map(async (url) => {
      const had = kept.get(url);
      if (had && now < had.until) return void (out[url] = had.v);
      const p = await previewOf(url, read).catch(() => null);
      const v = { title: clip(p?.title, 120), site: clip(p?.site, 80) };
      kept.delete(url);
      kept.set(url, { v, until: now + (v.title ? 24 : 1) * 3600e3 });
      if (kept.size > KEPT) kept.delete(kept.keys().next().value);
      out[url] = v;
    }),
  );
  return out;
}
