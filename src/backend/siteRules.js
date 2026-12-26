/* A site's pages as files: a page's address as written, and its own
   settings (title, description, social image, whether search engines may
   list it), read from its head and changed there. Plain functions over
   text, shared by the browser and the server. */

import { blocks, firstTag, openTags } from './tagScan.js';

/* ---------- pages' addresses ---------- */

/** A page path as written (about.html, /products/sunrise, index) in the
    form addresses use (about, products/sunrise, ""), or null when it
    isn't one. */
export function cleanPath(raw) {
  let p = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[?#].*$/, '')
    .replace(/^\.?\/+|\/+$/g, '')
    .replace(/\.html?$/, '');
  if (p === 'index' || p === 'home') return '';
  p = p.replace(/\/index$/, '');
  const parts = p ? p.split('/') : [];
  if (
    parts.length > 6 ||
    parts.some((x) => !/^[a-z0-9][a-z0-9._-]{0,79}$/.test(x) || x === '..')
  )
    return null;
  return parts.join('/');
}

/* ---------- reading a page ---------- */

const decode = (s) =>
  String(s || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
    .replace(/&amp;/g, '&');
const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Where a page's head is: [start of its content, its end]; null without one. */
function headOf(html) {
  const from = firstTag(html, 'head')?.end;
  if (!from) return null;
  const close = /<\/head\s*>/i.exec(html.slice(from));
  return close ? [from, from + close.index] : null;
}
const attr = (tag, name) => {
  const m = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    'i',
  ).exec(tag);
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? '') : null;
};

// The tags a page may say its own address with (the Pages panel writes
// one): <meta name="fil-path" content="about">.
const PATH_META = /^(fil-path|fil:path)$/i;

/** What a page says of itself in its head, its own settings: { title,
    description, image, noindex, path, lang }. `path` is null when it
    declares none, "" for the home page. */
export function pageFacts(html) {
  const s = String(html || '');
  const h = headOf(s);
  const head = h ? s.slice(h[0], h[1]) : s.slice(0, 20000);
  const title = blocks(head, 'title').next().value?.inner;
  let description = '',
    image = '',
    noindex = false,
    path = null;
  for (const { text: tag } of openTags(head, 'meta')) {
    const name = attr(tag, 'name') || '';
    const prop = attr(tag, 'property') || '';
    const content = attr(tag, 'content') || '';
    if (/^description$/i.test(name) && !description) description = content;
    else if (/^og:image(:url)?$/i.test(prop) && !image) image = content.trim();
    else if (/^(robots|googlebot)$/i.test(name) && /noindex/i.test(content))
      noindex = true;
    else if (PATH_META.test(name) && path == null) path = cleanPath(content);
  }
  const lang = attr(firstTag(s, 'html')?.text || '', 'lang') || '';
  return {
    title: decode(title || '')
      .replace(/\s+/g, ' ')
      .trim(),
    description: description.replace(/\s+/g, ' ').trim(),
    image,
    noindex,
    path,
    lang,
  };
}

/** What of a page's head shows each entry's own words, on a collection's
    detail page: { title, description }, the fields their data-fil-bind and
    data-fil-bind-content name, else null. */
export function pageHeadBound(html) {
  const s = String(html || '');
  const h = headOf(s);
  const head = h ? s.slice(h[0], h[1]) : '';
  const title = firstTag(head, 'title')?.text;
  const description = [...openTags(head, 'meta')]
    .map((t) => t.text)
    .find((t) => /^description$/i.test(attr(t, 'name') || ''));
  return {
    title: (title && attr(title, 'data-fil-bind')) || null,
    description:
      (description && attr(description, 'data-fil-bind-content')) || null,
  };
}

/** The title and meta tags in `head`, in order: { index, text }, a title
    with its words and its closing tag. */
function headTags(head) {
  const titles = [...blocks(head, 'title')].map((b) => ({
    index: b.index,
    end: b.end,
    text: head.slice(b.index, b.end),
  }));
  let i = 0;
  const metas = [...openTags(head, 'meta')].filter((t) => {
    while (titles[i]?.end <= t.index) i++;
    return !(titles[i]?.index <= t.index);
  });
  return [...titles, ...metas].sort((a, b) => a.index - b.index);
}

/** `html` with the settings in its head changed (`changes`: { title?,
    description?, image?, noindex? }) as Page settings change them on the
    open page (design/pageMeta.js metaOps), for a page changed where it
    isn't open (the MCP's set_site): a tag changed in place, added after
    the head's last title or meta tag (else first in it), or taken out
    when emptied; the rest of the file as it was. */
export function withPageHead(html, changes) {
  let s = String(html ?? '');
  if (!headOf(s)) {
    // A head where a browser would put one.
    const i =
      firstTag(s, 'html')?.end ||
      /^\s*<!doctype[^>]*>/i.exec(s)?.[0].length ||
      0;
    s = `${s.slice(0, i)}<head></head>${s.slice(i)}`;
  }
  const [from, to] = headOf(s);
  let head = s.slice(from, to);
  const insert = (tag) => {
    const last = headTags(head).at(-1);
    const i = last ? last.index + last.text.length : 0;
    // Indented as the tag before it is.
    const indent = last
      ? /(?:^|\n)([ \t]*)$/.exec(head.slice(0, last.index))?.[1] || ''
      : '';
    head = `${head.slice(0, i)}\n${indent}${tag}${head.slice(i)}`;
  };
  // Taken out with the space before it on its line.
  const remove = (m) => {
    let from = m.index;
    while (/[ \t]/.test(head[from - 1] || '')) from--;
    if (head[from - 1] === '\n') from--;
    head = head.slice(0, from) + head.slice(m.index + m.text.length);
  };
  const metaOf = (key, value) =>
    headTags(head).find(
      (m) =>
        /^<meta/i.test(m.text) &&
        (attr(m.text, key) || '').toLowerCase() === value,
    );
  const meta = (key, value, content) => {
    const m = metaOf(key, value);
    if (!content) return m && remove(m);
    if (!m)
      return insert(
        `<meta ${key}="${value}" content="${escapeHtml(content)}">`,
      );
    if (attr(m.text, 'content') === content) return;
    const says = `content="${escapeHtml(content)}"`;
    const end = /\/?>$/.exec(m.text)[0];
    const tag = /\scontent\s*=/i.test(m.text)
      ? m.text.replace(
          /\scontent\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i,
          () => ` ${says}`,
        )
      : `${m.text.slice(0, -end.length).trimEnd()} ${says}${end}`;
    head = head.slice(0, m.index) + tag + head.slice(m.index + m.text.length);
  };
  const clean = (v, max) =>
    String(v ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  if ('title' in changes) {
    const v = clean(changes.title, 300);
    const m = headTags(head).find((x) => /^<title/i.test(x.text));
    const words = escapeHtml(v).replace(/&quot;/g, '"');
    if (!m) v && insert(`<title>${words}</title>`);
    else if (!v) remove(m);
    else
      head =
        head.slice(0, m.index) +
        m.text.replace(
          /(<title\b[^>]*>)[\s\S]*?(<\/title\s*>)$/i,
          (_, open, close) => open + words + close,
        ) +
        head.slice(m.index + m.text.length);
  }
  if ('description' in changes)
    meta('name', 'description', clean(changes.description, 500));
  if ('image' in changes)
    meta('property', 'og:image', clean(changes.image, 2000));
  if ('noindex' in changes) {
    const rest = String(
      attr(metaOf('name', 'robots')?.text || '', 'content') || '',
    )
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x && !/^(noindex|index)$/i.test(x));
    meta(
      'name',
      'robots',
      (changes.noindex ? ['noindex', ...rest] : rest).join(', '),
    );
  }
  return s.slice(0, from) + head + s.slice(to);
}
