import { ID } from './designDoc.js';

/* A page's settings that live in its own <head>, as standard tags, so a
   download or an export reads them as any browser, search engine or link
   preview would:
   - title:       <title>
   - description: <meta name="description">
   - image:       <meta property="og:image"> (a library picture is its
                  facet:asset/… address, as the page's images are)
   - noindex:     <meta name="robots" content="noindex">
   The Design tab changes them as ops on the page (ops.js), so they're
   undone, saved and versioned with the rest of it. */

const TAGS = {
  description: { attr: 'name', key: 'description' },
  image: { attr: 'property', key: 'og:image' },
  robots: { attr: 'name', key: 'robots' },
};
const metaEl = (doc, { attr, key }) =>
  [...(doc.head?.querySelectorAll('meta') || [])].find(
    (m) => (m.getAttribute(attr) || '').toLowerCase() === key,
  );
const clean = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');

/** The settings in `doc`'s head: { title, description, image, noindex }. */
export function readMeta(doc) {
  const robots = metaEl(doc, TAGS.robots)?.getAttribute('content') || '';
  return {
    title: clean(doc.head?.querySelector('title')?.textContent, 300),
    description: metaEl(doc, TAGS.description)?.getAttribute('content') || '',
    image: metaEl(doc, TAGS.image)?.getAttribute('content') || '',
    noindex: /\bnoindex\b/i.test(robots),
  };
}

/** The ops that set `changes` ({ title?, description?, image?, noindex? })
    in the head of `d` (designDoc's open page): a tag changed in place,
    added after the head's other title and meta tags, or taken out when
    emptied. Empty when nothing changes. */
export function metaOps(d, changes) {
  const doc = d.doc;
  const head = doc.head;
  const headId = head?.getAttribute(ID);
  if (!headId) return [];
  const ops = [];
  // New tags go after the last title or meta tag (before the stylesheets),
  // else first in the head.
  const tags = [...head.children].filter((e) =>
    /^(title|meta)$/i.test(e.localName),
  );
  const after = tags.at(-1);
  let before = after ? after.nextElementSibling : head.firstElementChild;
  while (before && !before.getAttribute(ID)) before = before.nextElementSibling;
  const beforeId = before?.getAttribute(ID) || null;
  const insert = (html) =>
    ops.push({
      t: 'insert',
      parent: headId,
      before: beforeId,
      ws: '\n',
      h: html.replace(/^<(\w+)/, `<$1 ${ID}="${d.next()}"`),
    });
  const meta = (tag, value) => {
    const el = metaEl(doc, tag);
    if (!value) {
      if (el?.getAttribute(ID))
        ops.push({ t: 'remove', id: el.getAttribute(ID), ws: true });
      return;
    }
    if (el?.getAttribute(ID)) {
      if (el.getAttribute('content') !== value)
        ops.push({
          t: 'attr',
          id: el.getAttribute(ID),
          n: 'content',
          v: value,
        });
    } else
      insert(`<meta ${tag.attr}="${tag.key}" content="${escAttr(value)}">`);
  };
  if ('title' in changes) {
    const v = clean(changes.title, 300);
    const el = head.querySelector('title');
    if (el?.getAttribute(ID)) {
      if (!v) ops.push({ t: 'remove', id: el.getAttribute(ID), ws: true });
      // (Replaced whole, so its words are read as a page's title is.)
      else if (el.textContent !== v)
        ops.push({
          t: 'replace',
          id: el.getAttribute(ID),
          h: `<title ${ID}="${d.next()}">${esc(v)}</title>`,
        });
    } else if (v) insert(`<title>${esc(v)}</title>`);
  }
  if ('description' in changes)
    meta(TAGS.description, clean(changes.description, 500));
  if ('image' in changes) meta(TAGS.image, clean(changes.image, 2000));
  if ('noindex' in changes) {
    const el = metaEl(doc, TAGS.robots);
    const rest = String(el?.getAttribute('content') || '')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x && !/^(noindex|index)$/i.test(x));
    meta(
      TAGS.robots,
      (changes.noindex ? ['noindex', ...rest] : rest).join(', '),
    );
  }
  return ops;
}

/** How long a title or description reads in search results: Google shows
    about 60 characters of a title and 160 of a description. */
export const SERP = { title: 60, description: 160 };
