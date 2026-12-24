/* The pictures a generated page shows, in document order, and new versions
   of a page with some of them replaced. Shared by the studio, which lists
   and describes them, and the server, which saves a page with new pictures,
   so both count them the same way. A picture is an <img>; one whose src is
   SLOT is a spot the page left for a picture it didn't have (see
   HTML_SYSTEM in server/code.js). */

export const SLOT = 'facet:slot';
// What an image matched to a lead is told about its reference (the lead),
// ahead of its own prompt.
export const STYLE_GUIDE =
  'Use the reference image only as a style guide: match its colour palette, light, film grade and photographic style, so this looks like part of the same shoot. It shows a different subject; don’t copy its content.';
const STYLE_NOTE =
  /^\s*Use the reference image only as a style guide:.*?don['’]t copy its content\.\s*/is;
/** What a made picture shows, from the prompt it was made with: without the
    note on matching its lead, which is about how it was made and, read as
    what it's for, has a page leave the picture out. */
export const promptShows = (prompt) =>
  String(prompt || '').replace(STYLE_NOTE, '');
const IMG = /<img\b[^>]*>/gi;
const ASSET =
  /^facet:asset\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

const ENTITIES = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
};
const decode = (s) =>
  s.replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e) =>
    e[0] === '#'
      ? String.fromCodePoint(
          e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1),
        )
      : (ENTITIES[e.toLowerCase()] ?? m),
  );
/** An attribute's value in one tag, or null. */
function attr(tag, name) {
  const m = tag.match(
    new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'),
  );
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? '') : null;
}
/** Text without tags, scripts or styles, spaces collapsed. */
const plain = (html) =>
  decode(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();

/** Every <img> in `html`: its place, what it shows now (`empty` for a slot,
    `asset` for a library file by address, `external` for a link, `data`
    for an inline picture), its alt text and the words around it. */
export function pageImages(html = '') {
  const out = [];
  for (const m of html.matchAll(IMG)) {
    const tag = m[0];
    const src = (attr(tag, 'src') || '').trim();
    const asset = src.match(ASSET)?.[1] || null;
    // The nearest heading above it, and the text just after it.
    const before = html.slice(Math.max(0, m.index - 6000), m.index);
    const heads = [...before.matchAll(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/gi)];
    const after = plain(html.slice(m.index + tag.length, m.index + 2500));
    out.push({
      index: out.length,
      src,
      kind:
        !src || src === SLOT || src.startsWith(SLOT + '#')
          ? 'empty'
          : asset
            ? 'asset'
            : /^data:/i.test(src)
              ? 'data'
              : 'external',
      asset,
      alt: (attr(tag, 'alt') || '').trim().slice(0, 300),
      slot: attr(tag, 'data-slot'),
      heading: heads.length
        ? plain(heads[heads.length - 1][1]).slice(0, 120)
        : '',
      next: after.slice(0, 200),
    });
  }
  return out;
}

/** The page's title, from <title> or its first heading. */
export function pageTitle(html = '') {
  const t = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const h = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  return plain((t && t[1]) || (h && h[1]) || '').slice(0, 120);
}

/** Up to `max` colours the page's CSS uses most, as #rrggbb. */
export function pageColours(html = '', max = 6) {
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1])
    .join('\n');
  const n = new Map();
  for (const [, hex] of css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const h = (
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex
    ).toLowerCase();
    n.set(h, (n.get(h) || 0) + 1);
  }
  return [...n]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([h]) => '#' + h);
}

/** `html` with image `index`'s src set to `src`, for each replacement, and
    its srcset dropped so the new picture is the one shown. */
export function replacePageImages(html, replacements) {
  const want = new Map(replacements.map((r) => [r.index, r.src]));
  let i = -1;
  return html.replace(IMG, (tag) => {
    i++;
    if (!want.has(i)) return tag;
    const src = String(want.get(i))
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;');
    const t = tag.replace(/\ssrcset\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '');
    return /\ssrc\s*=/i.test(t)
      ? t.replace(
          /(\ssrc\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s>]+)/i,
          (_, a) => `${a}"${src}"`,
        )
      : t.replace(/^<img\b/i, `<img src="${src}"`);
  });
}
