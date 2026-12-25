import {
  getPath,
  ownPath,
  entryKeys,
  refTo,
  refEntries,
  realPath,
  typeOfField,
} from '../siteData.js';
import {
  FILTER,
  FILTER_FIELD,
  FILTER_VALUE,
  FILTER_VALUES,
  filterPaths,
  filterList,
  filterValue,
  choicesFrom,
} from '../siteFilters.js';

/* Pages bound to their site's data (siteData.js). The page keeps what was
   filled in, so it stays ordinary HTML wherever it goes; filling in again,
   when the data changes, replaces only what's bound:
   - data-fil-bind="path" sets an element's text (an image's src, a
     field's value); data-fil-bind-html sets its contents from rich text or
     Markdown; data-fil-bind-<attr> sets that attribute (src, href, alt…).
   - data-fil-each="products" repeats its first child once per entry,
     where paths are the entry's own (name, photo) before the whole data's
     (site.title); "." is the entry itself. data-fil-where="featured" keeps
     entries where that field is set (several filters split by ";", all
     kept: "featured; price<20"; a value "@entry.category" is the entry
     the list is in, its detail page's, and "!@entry" leaves that entry
     out), data-fil-sort="price" (or "-price") orders them,
     data-fil-limit="3" keeps the first ones, data-fil-paged="6" shows them
     6 at a time (data-fil-page-at="2" the second 6; the page's
     [data-fil-pager] links between them). Each copy carries data-fil-i,
     its entry's place in the collection, so a change made on it goes back
     to that entry.
   - A reference (siteData.js) is followed: data-fil-bind="author.name" in
     a post, data-fil-each="tags" repeating for the entries a
     multi-reference names (their places in their own collection).
   - data-fil-entry="products" (on a detail page's <body>) shows one entry
     of a collection, the one data-fil-entry-at names by its slug (else the
     first): paths inside it, and in the page's head, are that entry's
     before the whole data's. Each entry gets a page of its own at
     products/<slug>.html (detailPages.js).
   - "@url" binds an entry's own address (data-fil-bind-href="@url" on a
     list's entry links it to its page).
   - A filter block (data-fil-filter="products", siteFilters.js) has its
     choices made from its list's values, and that list's entries carry
     the values its filters read (data-fil-v). */

export const EACH = 'data-fil-each';
export const ITEM = 'data-fil-i';
export const ENTRY = 'data-fil-entry';
export const ENTRY_AT = 'data-fil-entry-at';
/** A binding's path for an entry's own page (products/night-owl.html). */
export const ENTRY_URL = '@url';
/** The address of collection `key`'s entry known as `slug`, from the
    site's root. */
export const entryHref = (key, slug) =>
  `${String(key).trim()}/${encodeURIComponent(slug)}.html`;
/** The class of the link a list's entry is wrapped in to open its page. */
export const ENTRY_LINK = 'fil-entry-link';
const BIND_ATTRS = /^data-fil-bind(?:-([\w:-]+))?$/;
// The attributes a binding may set: content and links, never handlers,
// styles, frames or the studio's own marks.
const BIND_OK =
  /^(src|srcset|href|alt|title|aria-[\w-]+|placeholder|value|datetime|poster|content|width|height|lang|rel|target|download|cite|label|name|id|class|data-(?!fil-)[\w-]+)$/i;
const URL_ATTR = /^(src|srcset|href|poster|cite)$/i;

/** Whether `text` binds to data at all (to skip pages that don't). */
export const bindsData = (text) =>
  /\sdata-fil-(bind|each|entry|if)[\s=-]/.test(String(text || ''));
/** Shown only while its data says so: data-fil-if="featured" (a filter,
    as data-fil-where has them); `hidden` otherwise. */
export const SHOW_IF = 'data-fil-if';

/* ---------- values ---------- */

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
// A link a page may follow: not javascript: or data: (images aside),
// however it's spaced or hidden (java\tscript:, \u0001javascript:).
const safeUrl = (v, image) => {
  const s = String(v ?? '').trim();
  const bare = s.replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
  if (/^(javascript|vbscript):/.test(bare)) return '#';
  if (
    /^data:/.test(bare) &&
    !(image && /^data:image\/(png|jpe?g|gif|webp|avif);/.test(bare))
  )
    return '#';
  return s;
};
// What rich text may hold: text, its structure and formatting, links and
// pictures; their attributes by tag.
const RICH_TAGS = new Set(
  'a abbr b blockquote br caption cite code dd del div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q s small span strong sub sup table tbody td tfoot th thead tr u ul'.split(
    ' ',
  ),
);
const RICH_ATTRS = {
  a: ['href', 'title', 'target'],
  img: ['src', 'alt', 'width', 'height', 'title'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan', 'scope'],
};
const RICH_ANY = ['class', 'title', 'lang', 'dir'];
// Whole elements that never stay, with what's in them.
const DROP =
  /^(script|style|iframe|frame|frameset|object|embed|template|svg|math|form|input|button|textarea|select|link|meta|base|noscript|audio|video|source|track|canvas|portal|dialog)$/;
/** Rich text as HTML a page may hold: the tags and attributes text needs,
    nothing that runs (scripts, handlers, frames, SVG, forms) and no
    javascript: links. */
export function cleanHtml(html) {
  // Read in a document of its own, where nothing in it loads or runs (and
  // on the server too).
  const box = new DOMParser().parseFromString(
    '<!doctype html><html><head></head><body></body></html>',
    'text/html',
  ).body;
  box.innerHTML = String(html ?? '');
  const walk = (node) => {
    for (const el of [...node.children]) {
      const tag = el.localName;
      if (DROP.test(tag)) {
        el.remove();
        continue;
      }
      walk(el);
      // Any other tag gives way to what's in it.
      if (!RICH_TAGS.has(tag)) {
        el.replaceWith(...el.childNodes);
        continue;
      }
      for (const a of [...el.attributes]) {
        const n = a.name.toLowerCase();
        if (!(RICH_ATTRS[tag] || []).includes(n) && !RICH_ANY.includes(n))
          el.removeAttribute(a.name);
        else if (URL_ATTR.test(n))
          el.setAttribute(a.name, safeUrl(a.value, n !== 'href'));
      }
      if (tag === 'a' && el.getAttribute('target') === '_blank')
        el.setAttribute('rel', 'noopener noreferrer');
    }
  };
  walk(box);
  return richText(box);
}
// Written out here, not by the parser: only these tags and attributes, and
// every word coded, so it reads back the same whichever parser read it (a
// comment, or markup one parser takes as text, never stays).
const richText = (node) =>
  [...node.childNodes]
    .map((n) => {
      if (n.nodeType === 3)
        return esc(n.data)
          .replace(/&quot;/g, '"')
          .replace(/\u00a0/g, '&nbsp;');
      if (n.nodeType !== 1 || !RICH_TAGS.has(n.localName)) return '';
      const tag = n.localName;
      const open = `<${tag}${[...n.attributes].map((a) => ` ${a.name.toLowerCase()}="${esc(a.value).replace(/\u00a0/g, '&nbsp;')}"`).join('')}>`;
      return /^(br|hr|img)$/.test(tag)
        ? open
        : `${open}${richText(n)}</${tag}>`;
    })
    .join('');
/** A little Markdown as HTML: headings, paragraphs, lists, quotes, bold,
    italic, code and links. */
export function markdownHtml(md) {
  const inline = (s) =>
    esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(
        /\[([^\]]+)\]\(([^)\s]+)\)/g,
        (m, t, u) =>
          `<a href="${esc(safeUrl(u.replace(/&amp;/g, '&')))}">${t}</a>`,
      );
  const out = [];
  let list = null;
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const block of String(md ?? '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)) {
    const lines = block.split('\n');
    const h = /^(#{1,6})\s+(.*)$/.exec(block.trim());
    if (h && lines.length === 1) {
      close();
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    } else if (lines.every((l) => /^\s*([-*+]|\d+\.)\s+/.test(l))) {
      const kind = /^\s*\d+\./.test(lines[0]) ? 'ol' : 'ul';
      if (list !== kind) {
        close();
        list = kind;
        out.push(`<${kind}>`);
      }
      for (const l of lines)
        out.push(`<li>${inline(l.replace(/^\s*([-*+]|\d+\.)\s+/, ''))}</li>`);
    } else if (lines.every((l) => /^>\s?/.test(l))) {
      close();
      out.push(
        `<blockquote><p>${lines.map((l) => inline(l.replace(/^>\s?/, ''))).join('<br>')}</p></blockquote>`,
      );
    } else if (block.trim()) {
      close();
      out.push(`<p>${lines.map(inline).join('<br>')}</p>`);
    }
  }
  close();
  return out.join('\n');
}
/** Rich text typed on a page back as Markdown (as markdownHtml writes
    it): headings, lists, quotes, bold, italics, code and links. */
export function htmlMarkdown(html) {
  const box = new DOMParser().parseFromString(
    '<!doctype html><html><head></head><body></body></html>',
    'text/html',
  ).body;
  box.innerHTML = String(html ?? '');
  const inline = (n) =>
    [...n.childNodes]
      .map((c) => {
        if (c.nodeType === 3) return c.textContent.replace(/\s+/g, ' ');
        if (c.nodeType !== 1) return '';
        const t = c.localName;
        const inner = inline(c);
        if (t === 'br') return '\n';
        if (!inner.trim()) return inner;
        if (t === 'strong' || t === 'b') return `**${inner}**`;
        if (t === 'em' || t === 'i') return `*${inner}*`;
        if (t === 'code') return '`' + inner + '`';
        if (t === 'a' && c.getAttribute('href'))
          return `[${inner}](${c.getAttribute('href')})`;
        return inner;
      })
      .join('');
  const blocks = [];
  const loose = [];
  const flush = () => {
    const t = loose.join('').trim();
    if (t) blocks.push(t);
    loose.length = 0;
  };
  for (const c of box.childNodes) {
    const t = c.nodeType === 1 ? c.localName : null;
    if (/^h[1-6]$/.test(t || '')) {
      flush();
      blocks.push(`${'#'.repeat(Number(t[1]))} ${inline(c).trim()}`);
    } else if (t === 'ul' || t === 'ol') {
      flush();
      blocks.push(
        [...c.children]
          .filter((li) => li.localName === 'li')
          .map(
            (li, i) => `${t === 'ol' ? `${i + 1}.` : '-'} ${inline(li).trim()}`,
          )
          .join('\n'),
      );
    } else if (t === 'blockquote') {
      flush();
      blocks.push(
        inline(c)
          .trim()
          .split('\n')
          .map((l) => `> ${l.trim()}`)
          .join('\n'),
      );
    } else if (t === 'p' || t === 'div') {
      flush();
      const p = inline(c).trim();
      if (p)
        blocks.push(
          p
            .split('\n')
            .map((l) => l.trim())
            .join('\n'),
        );
    } else
      loose.push(
        c.nodeType === 1
          ? inline({ childNodes: [c] })
          : c.nodeType === 3
            ? c.textContent
            : '',
      );
  }
  flush();
  return blocks.join('\n\n');
}
/* Rich text typed in the data editor (RichText.jsx) is kept as the field
   has it: Markdown for a Markdown field or one written as text (plain
   paragraphs are Markdown too), else cleaned HTML. */
const TAGS = /<\/?[a-z][^>]*>/i;
/** Whether a rich text field's value `v` is kept as Markdown. */
export const keepsMarkdown = (v, type) =>
  type === 'markdown' ||
  (String(v ?? '').trim() !== '' && !TAGS.test(String(v)));
/** A rich text value as HTML to edit or show. */
export const richHtml = (v, type) =>
  keepsMarkdown(v, type) ? markdownHtml(String(v ?? '')) : cleanHtml(v);
/** HTML typed in a rich text editor, tidied as a page would hold it:
    <strong> and <em> for bold and italics, paragraphs for loose lines,
    no empty blocks, nothing that isn't text (cleanHtml). */
export function tidyRich(html) {
  const doc = new DOMParser().parseFromString(
    '<!doctype html><html><head></head><body></body></html>',
    'text/html',
  );
  const box = doc.body;
  box.innerHTML = cleanHtml(html);
  const rename = (el, tag) => {
    const n = doc.createElement(tag);
    for (const a of [...el.attributes]) n.setAttribute(a.name, a.value);
    n.append(...el.childNodes);
    el.replaceWith(n);
    return n;
  };
  for (const el of [...box.querySelectorAll('b')]) rename(el, 'strong');
  for (const el of [...box.querySelectorAll('i')]) rename(el, 'em');
  // Spans that only carry what an editor added go; their text stays.
  for (const el of [...box.querySelectorAll('span')])
    if (!el.attributes.length) el.replaceWith(...el.childNodes);
  // Loose lines at the top, and divs, as paragraphs.
  const BLOCK = /^(p|div|h[1-6]|ul|ol|blockquote|pre|figure|table|hr|dl)$/;
  let para = null;
  for (const n of [...box.childNodes]) {
    if (n.nodeType === 1 && BLOCK.test(n.localName)) {
      para = null;
      if (n.localName === 'div') rename(n, 'p');
      continue;
    }
    if (n.nodeType === 1 && n.localName === 'br') {
      para = null;
      n.remove();
      continue;
    }
    if (n.nodeType === 3 && !n.textContent.trim() && !para) {
      n.remove();
      continue;
    }
    if (!para) {
      para = doc.createElement('p');
      n.before(para);
    }
    para.append(n);
  }
  // A block's last <br> (an editor's placeholder), and blocks left empty.
  for (const el of [
    ...box.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote'),
  ]) {
    while (el.lastChild?.nodeType === 1 && el.lastChild.localName === 'br')
      el.lastChild.remove();
    if (!el.textContent.trim() && !el.querySelector('img')) el.remove();
  }
  for (const el of [...box.querySelectorAll('ul, ol')])
    if (!el.querySelector('li')) el.remove();
  // A space an editor kept as &nbsp; beside a word is a space.
  const walk = doc.createTreeWalker ? doc.createTreeWalker(box, 4) : null;
  const texts = [];
  if (walk) for (let n = walk.nextNode(); n; n = walk.nextNode()) texts.push(n);
  for (const t of texts)
    if (t.textContent.includes(' '))
      t.textContent = t.textContent.replace(/(?<![\s ]) (?![\s ])/g, ' ');
  return box.innerHTML.trim();
}
/** What a rich text editor's `html` is kept as, for a field of `type`
    whose value was `was` (Markdown stays Markdown). */
export function richValue(html, type, was) {
  const tidy = tidyRich(html);
  return keepsMarkdown(was, type) ? htmlMarkdown(tidy) : tidy;
}
/** Rich text as one line of plain text (a table cell). */
export const richPlain = (v) =>
  String(v ?? '')
    .replace(/<\/(p|h\d|li|blockquote|div)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/(^|\n)#{1,6}\s+/g, '$1')
    .replace(/\*\*([^*]+)\*\*|\*([^*]+)\*/g, '$1$2')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
const text = (v) =>
  v == null
    ? ''
    : Array.isArray(v)
      ? v.join(', ')
      : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v);
/** A value as the HTML rich text bound to it shows (data-fil-bind-html):
    Markdown made HTML, HTML cleaned. */
export const boundHtml = (v) =>
  looksMarkdown(text(v)) ? markdownHtml(text(v)) : cleanHtml(text(v));
export const looksMarkdown = (s) =>
  /(^|\n)(#{1,6}\s|[-*+]\s|\d+\.\s|>\s)|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)/.test(
    s,
  ) && !/<\/?[a-z][^>]*>/i.test(s);

/* ---------- filling in ---------- */

// An entry's value at `path`, "." being the entry itself.
const valueAt = (scope, path, root) =>
  path === '.' || path === '' ? scope : getPath(scope, path, root);

/** Sets what `el` binds, from `scope` (the entry it's in) and `root` (the
    whole data). A binding whose value isn't there is left as it is, but
    in a list's entry (`strict`) it shows nothing: never another entry's. */
function fill(el, scope, root, strict, ctx) {
  // Shown only while its condition holds.
  const cond = el.getAttribute?.(SHOW_IF);
  const ws =
    cond != null ? parseWheres(cond).filter((w) => w.path !== SELF) : [];
  if (ws.length) {
    const xs = ws.map((w) => valueAt(scope, w.path, root));
    if (xs.every((x) => x !== undefined) || strict)
      ws.every((w, i) => matches(xs[i], w, wanted(w, scope, root)))
        ? el.removeAttribute('hidden')
        : el.setAttribute('hidden', '');
  }
  for (const { name, value: path } of [...el.attributes]) {
    const m = BIND_ATTRS.exec(name);
    if (!m) continue;
    // An entry's own address, where there's an entry.
    let v =
      path.trim() === ENTRY_URL
        ? ctx
          ? entryHref(ctx.list, ctx.key)
          : undefined
        : valueAt(scope, path.trim(), root);
    if (v === undefined && !strict) continue;
    if (v === undefined) v = m[1] && m[1] !== 'html' ? null : '';
    const attr = m[1];
    if (!attr) {
      const tag = el.localName;
      // (No picture: no src, which would load the page itself.)
      if (tag === 'img' || tag === 'source' || tag === 'video')
        text(v).trim()
          ? el.setAttribute('src', safeUrl(text(v), true))
          : el.removeAttribute('src');
      else if (tag === 'input' || tag === 'textarea')
        el.setAttribute('value', text(v));
      else el.textContent = text(v);
    } else if (attr === 'html') el.innerHTML = boundHtml(v);
    else if (BIND_OK.test(attr)) {
      if (v === false || v == null) el.removeAttribute(attr);
      else
        el.setAttribute(
          attr,
          URL_ATTR.test(attr)
            ? safeUrl(text(v), attr !== 'href')
            : v === true
              ? ''
              : text(v),
        );
    }
  }
}

/** The entries a list shows (`items`, [{ v, i }] each with its place in
    its collection): its filters, sort and limit applied, then its page
    when it's paged. `self` is the entry it's in (its "@entry"), `root`
    the whole data. The array carries `paging` ({ page, pages, size }) when
    the list is paged. */
function entriesOf(
  list,
  items,
  self = null,
  root = null,
  { paged = true } = {},
) {
  let out = items.slice();
  for (const w of parseWheres(list.getAttribute('data-fil-where'))) {
    if (w.path === SELF) {
      // This entry left out (or only it kept), where there's one.
      if (self) out = out.filter(({ v }) => (v === self) === (w.op === 'set'));
      continue;
    }
    // "Same as this entry's": nothing to match where the list isn't in one.
    if (isMine(w.value) && !self) continue;
    const want = wanted(w, self, root);
    out = out.filter(({ v }) =>
      matches(valueAt(v, w.path, root || v), w, want),
    );
  }
  const sort = list.getAttribute('data-fil-sort');
  if (sort) {
    const desc = sort.startsWith('-');
    const path = sort.replace(/^-/, '');
    out.sort((a, b) => {
      const x = valueAt(a.v, path, root || a.v),
        y = valueAt(b.v, path, root || b.v);
      const r =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(text(x) ?? '').localeCompare(String(text(y) ?? ''));
      return desc ? -r : r;
    });
  }
  const limit = parseInt(list.getAttribute('data-fil-limit'), 10);
  if (limit > 0) out = out.slice(0, limit);
  const size = parseInt(list.getAttribute(PAGED), 10);
  if (!(size > 0) || !paged) return out;
  const pages = Math.max(1, Math.ceil(out.length / size));
  const page = Math.min(
    pages,
    Math.max(1, parseInt(list.getAttribute(PAGE_AT), 10) || 1),
  );
  const shown = out.slice((page - 1) * size, page * size);
  shown.paging = { page, pages, size, total: out.length };
  return shown;
}
/** What a list repeats for at `path` in `scope`: { items, keys, list }:
    its entries ([{ v, i }], i their places in their collection), each
    entry's key there, and that collection's path (for @url). A
    multi-reference's entries are those it names, from their own
    collection. Undefined when there's nothing at `path`. */
function listSource(scope, path, root) {
  const to =
    scope !== root && !path.includes('.') ? refTo(root, scope, path) : null;
  if (to) {
    const all = root[to];
    return {
      items: refEntries(root, to, scope[path]),
      keys: entryKeys(all),
      list: to,
    };
  }
  let all = valueAt(scope, path, root);
  // A collection of the site's, inside an entry that has no list of that
  // name (more products on a product's page).
  if (all === undefined && scope !== root) all = getPath(root, path);
  if (all === undefined) return undefined;
  const arr = Array.isArray(all) ? all : [];
  return {
    items: arr.map((v, i) => ({ v, i })),
    keys: entryKeys(arr),
    list: path,
  };
}

/** Whether a list's entry `el` is a component's instance (or the link
    around one that opens its page): each is an instance of its own, with
    its own changes (an illustration of its own), as in Figma. */
export const instanceEntry = (el) =>
  !!el &&
  (el.hasAttribute('data-fil-component') ||
    (el.localName === 'a' &&
      el.classList.contains(ENTRY_LINK) &&
      !!el.firstElementChild?.hasAttribute('data-fil-component')));
/** What copy `k` of list `list` shows of its entry: [path, value] for
    each value it binds (its text, picture or attribute), not those of a
    list inside it. */
function shownOf(k, list) {
  const out = [];
  for (const el of [k, ...k.querySelectorAll('*')]) {
    if (el !== k && el.parentElement.closest(`[${EACH}]`) !== list) continue;
    for (const { name, value } of [...el.attributes]) {
      const m = BIND_ATTRS.exec(name);
      const path = value.trim();
      if (!m || m[1] === 'html' || !path || path.startsWith('@')) continue;
      const attr = m[1];
      const tag = el.localName;
      const v = attr
        ? el.getAttribute(attr)
        : /^(img|source|video)$/.test(tag)
          ? el.getAttribute('src')
          : /^(input|textarea)$/.test(tag)
            ? el.getAttribute('value')
            : el.textContent;
      out.push([
        path,
        String(v ?? '')
          .replace(/\s+/g, ' ')
          .trim(),
      ]);
    }
  }
  return out;
}
/** Which of `olds` (a list's copies before it's filled in again) shows
    each of `entries` (entriesOf's): matched by what they show of their
    entry, the best matches first, so a copy stays with its entry when
    the data's order changes or an entry goes; a copy that binds nothing,
    by its place. A Map of entry index (in `entries`) → copy. */
function matchCopies(olds, entries, list, root) {
  const shown = new Map(olds.map((k) => [k, shownOf(k, list)]));
  const same = (v, [path, x]) =>
    x ===
    String(text(valueAt(v, path, root)) ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  const pairs = [];
  entries.forEach(({ v, i }, n) => {
    for (const k of olds) {
      const binds = shown.get(k);
      const score = binds.filter((b) => same(v, b)).length;
      const here = Number(k.getAttribute(ITEM)) === i;
      // Most of what it shows, or some of it in its own place.
      if (binds.length ? score > 0 && (score * 2 > binds.length || here) : here)
        pairs.push({ n, k, score, here });
    }
  });
  pairs.sort((a, b) => b.score - a.score || b.here - a.here || a.n - b.n);
  const out = new Map();
  const taken = new Set();
  for (const p of pairs) {
    if (out.has(p.n) || taken.has(p.k)) continue;
    out.set(p.n, p.k);
    taken.add(p.k);
  }
  return out;
}

/** A list filled in: its first child (the template) copied once per entry
    and filled from it. No entries keeps the template, hidden, for when
    there are. `fresh(copy)` readies each copy (new ids in the editor).
    Entries that are instances keep their copies (what's their own stays
    theirs); only a new entry is a new copy. */
function renderList(list, scope, root, fresh, opts) {
  const tpl = list.firstElementChild;
  if (!tpl) return;
  const src = listSource(scope, list.getAttribute(EACH).trim(), root);
  if (!src) return;
  const entries = entriesOf(
    list,
    src.items,
    scope !== root ? scope : null,
    root,
  );
  // The page's first paged list sets its pager.
  if (entries.paging && opts && !opts.paging) opts.paging = entries.paging;
  const { keys, list: path } = src;
  if (instanceEntry(tpl))
    return renderInstances(list, tpl, entries, keys, path, root, fresh, opts);
  const copies = entries.map(({ v, i }, n) => {
    const c = n === 0 ? tpl : fresh(tpl.cloneNode(true));
    c.setAttribute(ITEM, String(i));
    c.removeAttribute('hidden');
    renderIn(c, v, root, fresh, true, { list: path, key: keys[i] }, opts);
    markValues(c, v, root, list, opts);
    return c;
  });
  // What was there after the template goes; the copies follow it.
  for (const k of [...list.children]) if (k !== tpl) k.remove();
  if (!copies.length) {
    tpl.setAttribute('hidden', '');
    tpl.removeAttribute(ITEM);
    return;
  }
  let at = tpl;
  for (const c of copies.slice(1)) {
    at.after(c);
    at = c;
  }
}
/** renderList for a list whose entries are instances: each entry keeps
    the copy that showed it (matchCopies), filled in again; a new entry is
    a copy of the template as it was. */
function renderInstances(list, tpl, entries, keys, path, root, fresh, opts) {
  const olds = [...list.children];
  const found = matchCopies(olds, entries, list, root);
  // (Copied before the template is filled in for an entry of its own.)
  const proto = entries.length > found.size ? tpl.cloneNode(true) : null;
  const copies = entries.map(({ v, i }, n) => {
    const c = found.get(n) || fresh(proto.cloneNode(true));
    c.setAttribute(ITEM, String(i));
    c.removeAttribute('hidden');
    renderIn(c, v, root, fresh, true, { list: path, key: keys[i] }, opts);
    markValues(c, v, root, list, opts);
    return c;
  });
  if (!copies.length) {
    for (const k of olds) if (k !== tpl) k.remove();
    tpl.setAttribute('hidden', '');
    tpl.removeAttribute(ITEM);
    return;
  }
  // In the entries' order, where the template was; the copies no entry
  // shows go.
  let at = copies[0];
  if (at !== tpl) tpl.before(at);
  for (const c of copies.slice(1)) {
    at.after(c);
    at = c;
  }
  const kept = new Set(copies);
  for (const k of olds) if (!kept.has(k)) k.remove();
}

/** Fills in everything bound inside `el` (and `el` itself), lists first,
    from `scope` within `root`. */
function renderIn(
  el,
  scope,
  root,
  fresh,
  strict = false,
  ctx = null,
  opts = null,
) {
  if (el.hasAttribute?.(EACH)) {
    fill(el, scope, root, strict, ctx);
    return renderList(el, scope, root, fresh, opts);
  }
  fill(el, scope, root, strict, ctx);
  // A detail page's entry: what's in it is that entry's.
  const d = el.hasAttribute?.(ENTRY) ? detailEntry(el, scope, root) : null;
  if (d)
    for (const k of [...el.children])
      renderIn(k, d.entry, root, fresh, true, d.ctx, opts);
  else
    for (const k of [...el.children])
      renderIn(k, scope, root, fresh, strict, ctx, opts);
}

/** The entry detail page element `el` (data-fil-entry) shows: { entry,
    index, key, keys, list, path, ctx }, or null when its collection has
    none. */
export function detailEntry(el, scope, root = scope) {
  const path = String(el.getAttribute(ENTRY) || '').trim();
  if (!path) return null;
  let all = valueAt(scope, path, root);
  if (all === undefined && scope !== root) all = getPath(root, path);
  if (!Array.isArray(all) || !all.length) return null;
  const keys = entryKeys(all);
  const at = el.getAttribute(ENTRY_AT);
  const i = Math.max(0, at != null ? keys.indexOf(at) : 0);
  return {
    entry: all[i],
    index: i,
    key: keys[i],
    keys,
    list: all,
    path,
    ctx: { list: path, key: keys[i] },
  };
}
/** The element that makes `el` part of a detail page's entry: the nearest
    with data-fil-entry around it, or for the page's head, its body. */
export function detailHost(el) {
  for (let e = el; e && e.getAttribute; e = e.parentElement)
    if (e.hasAttribute(ENTRY)) return e;
  const doc = el?.ownerDocument;
  const head = doc?.head;
  return head && head.contains(el) && doc.body?.hasAttribute(ENTRY)
    ? doc.body
    : null;
}
/** The collection a detail page (its text or document) shows one entry
    of, or null for any other page. */
export function detailOf(page) {
  if (page && typeof page === 'object')
    return page.body?.getAttribute(ENTRY)?.trim() || null;
  return (
    /<body\b[^>]*\sdata-fil-entry\s*=\s*["']?([\w.$-]+)/i.exec(
      String(page || ''),
    )?.[1] || null
  );
}

/** Fills in the data a page binds, in place. `data` is plainOf(…).
    `fresh(el)` readies each new copy of a list's template (the Design tab
    gives it new layer ids). A whole page's pagers follow its first paged
    list: `here` is the page's own address ('' for the home page, blog for
    blog.html) for links to its other pages (blog/page/2.html), as it has
    when it leaves the studio; without it they're #page-2. */
export function renderData(
  root,
  data,
  fresh = (el) => el,
  all = data,
  { here = null } = {},
) {
  // A whole page's filters: what its lists' entries carry for them. (A
  // part of a page leaves its entries' values as they are.)
  const opts = {
    paging: null,
    filters:
      root.localName === 'html'
        ? filterPaths(root.ownerDocument || root)
        : null,
  };
  // A detail page shows its entry in its head too: its title, its
  // description.
  const kids = root.localName === 'html' ? [...root.children] : [];
  const body = kids.find((k) => k.localName === 'body');
  const head = kids.find((k) => k.localName === 'head');
  const d = body?.hasAttribute(ENTRY) ? detailEntry(body, data, all) : null;
  if (d && head) {
    renderIn(head, d.entry, all, fresh, false, d.ctx);
    renderIn(body, data, all, fresh, false, null, opts);
  } else renderIn(root, data, all, fresh, false, null, opts);
  if (root.localName === 'html') {
    fillPagers(root, opts.paging, here);
    fillFilters(root, d ? d.entry : data, all, fresh);
  }
  return root;
}

/* ---------- pages of a list ---------- */

/** A paged list's entries per page (data-fil-paged="6"), and the page it
    shows (data-fil-page-at="2", else the first). */
export const PAGED = 'data-fil-paged';
export const PAGE_AT = 'data-fil-page-at';
/** A pager: Previous and Next links ([data-fil-pager-prev],
    [data-fil-pager-next]), "Page 2 of 4" ([data-fil-pager-at], its value
    the words with {page} and {pages}), or a Load more link
    ([data-fil-more]) that adds the next page's entries where the site's
    kept. */
export const PAGER = 'data-fil-pager';
/** Page `n`'s address of the page at `here` (from the site's top), or
    #page-n in the studio (no `here`). */
export const pageHref = (here, n) =>
  here == null
    ? `#page-${n}`
    : n <= 1
      ? `${here || 'index'}.html`
      : `${here ? here + '/' : ''}page/${n}.html`;
/** The page's first paged list, or null. */
export const pagedList = (doc) =>
  doc?.querySelector?.(`[${EACH}][${PAGED}]`) || null;
// Each pager on page `root` set for `paging` (its first paged list's): its
// links to the pages before and after, the page it's on, hidden where
// there's one page.
// In the studio (no `here`) it all shows, to be designed.
function fillPagers(root, paging, here) {
  const studio = here == null;
  const one = !paging || paging.pages <= 1;
  const show = (el, on) =>
    on || studio ? el.removeAttribute('hidden') : el.setAttribute('hidden', '');
  for (const p of root.querySelectorAll(`[${PAGER}]`)) {
    show(p, !one);
    const { page, pages } = paging || { page: 1, pages: 1 };
    for (const a of p.querySelectorAll('[data-fil-pager-prev]')) {
      show(a, page > 1);
      a.setAttribute('href', pageHref(here, Math.max(1, page - 1)));
    }
    for (const a of p.querySelectorAll(
      '[data-fil-pager-next], [data-fil-more]',
    )) {
      show(a, page < pages);
      a.setAttribute('href', pageHref(here, Math.min(pages, page + 1)));
    }
    for (const t of p.querySelectorAll('[data-fil-pager-at]'))
      t.textContent = (
        t.getAttribute('data-fil-pager-at') || 'Page {page} of {pages}'
      )
        .replace(/\{page\}/g, String(page))
        .replace(/\{pages\}/g, String(pages));
  }
}
/** How list `list` (its attributes as they are) shows its entries in
    `scope` a page at a time: { page, pages, size, total }, or null when
    it isn't paged. */
export function listPaging(list, scope, root) {
  const src = listSource(scope, list.getAttribute(EACH).trim(), root);
  return src
    ? entriesOf(list, src.items, scope !== root ? scope : null, root).paging ||
        null
    : null;
}
/** How many pages page `text` (or a document) has: its first paged list's
    (1 when it has none). */
export function pageCount(page, data) {
  const doc =
    typeof page === 'string'
      ? new DOMParser().parseFromString(
          page.replace(/(<\/html\s*>)\s+$/i, '$1'),
          'text/html',
        )
      : page;
  if (!pagedList(doc)) return 1;
  const opts = { paging: null };
  renderIn(
    doc.documentElement.cloneNode(true),
    data,
    data,
    (el) => el,
    false,
    null,
    opts,
  );
  return opts.paging?.pages || 1;
}

/* ---------- filters visitors use ---------- */

/** The values entry `v` (a copy `c` of `list`) carries for the page's
    filters of that list (data-fil-v): those its filters read, for a whole
    page (opts.filters); none when nothing filters it. */
function markValues(c, v, root, list, opts) {
  if (!opts?.filters) return;
  const paths = opts.filters.get(list.getAttribute(EACH).trim());
  if (!paths?.size || !topOf(list))
    return void c.removeAttribute(FILTER_VALUES);
  c.setAttribute(FILTER_VALUES, valuesJson(v, paths, root));
}
const topOf = (list) => !list.parentElement?.closest(`[${EACH}]`);
function valuesJson(v, paths, root) {
  const out = {};
  for (const p of paths) {
    const x = filterValue(valueAt(v, p, root));
    if (x != null) out[p] = x;
  }
  return JSON.stringify(out);
}
/** The entries filter block `f`'s list shows, every page of them, and the
    scope it's in: { list, entries }, or null. */
function filtered(f, scope, root) {
  const list = filterList(f);
  if (!list) return null;
  const src = listSource(scope, list.getAttribute(EACH).trim(), root);
  return src
    ? {
        list,
        entries: entriesOf(
          list,
          src.items,
          scope !== root ? scope : null,
          root,
          { paged: false },
        ),
      }
    : null;
}
// Each filter block's choices made from its list's values: a copy of its
// first choice for each value (one it has kept as it is, its words its
// own), the "all" ones (value "") left where they are.
function fillFilters(doc, scope, root, fresh) {
  for (const f of doc.querySelectorAll(`[${FILTER}]`)) {
    const at = filtered(f, scope, root);
    if (!at) continue;
    for (const g of f.querySelectorAll(`[${FILTER_FIELD}]`)) {
      const path = String(g.getAttribute(FILTER_FIELD) || '').trim();
      if (!path) continue;
      const values = choicesFrom(
        at.entries.map(({ v }) => filterValue(valueAt(v, path, root))),
      );
      if (g.localName === 'select')
        fillChoices(
          g,
          [...g.querySelectorAll('option')],
          values,
          (o) => o.getAttribute('value') ?? o.textContent,
          (o, x) => o.setAttribute('value', x),
          fresh,
        );
      else
        fillChoices(
          g,
          [...g.querySelectorAll(`[${FILTER_VALUE}]`)].filter(
            (b) => b.closest(`[${FILTER_FIELD}]`) === g,
          ),
          values,
          (b) => b.getAttribute(FILTER_VALUE),
          (b, x) => {
            b.setAttribute(FILTER_VALUE, x);
            b.setAttribute('aria-pressed', 'false');
          },
          fresh,
        );
    }
  }
}
function fillChoices(g, kids, values, valueOf, setValue, fresh) {
  const own = kids.filter((k) => String(valueOf(k) ?? '') !== '');
  const tpl = own[0];
  if (!tpl) return;
  const same =
    own.length === values.length &&
    own.every((k, i) => valueOf(k) === values[i] && !k.hasAttribute('hidden'));
  if (same) return;
  const proto = tpl.cloneNode(true);
  const kept = new Map();
  for (const k of own)
    if (!kept.has(valueOf(k)) && values.includes(valueOf(k)))
      kept.set(valueOf(k), k);
  const made = values.map((x) => {
    const k = kept.get(x);
    if (k) {
      k.removeAttribute('hidden');
      return k;
    }
    const c = fresh(proto.cloneNode(true));
    c.removeAttribute('hidden');
    setValue(c, x);
    const label = c.querySelector('[data-fil-filter-label]');
    if (label) label.textContent = x;
    else if (!c.firstElementChild) c.textContent = x;
    return c;
  });
  // No values: its first choice kept, hidden, for when there are.
  if (!made.length) {
    tpl.setAttribute('hidden', '');
    for (const k of own) if (k !== tpl) k.remove();
    return;
  }
  const mark = g.ownerDocument.createComment('');
  tpl.before(mark);
  for (const k of made) mark.before(k);
  mark.remove();
  const used = new Set(made);
  for (const k of own) if (!used.has(k)) k.remove();
}
/** The values each entry of list `list` carries for filters reading
    `paths`: [[copy, data-fil-v]] (the Design tab marks them as a filter
    comes). */
export function entryValues(list, data, paths) {
  const host = detailHost(list);
  const scope = (host && detailEntry(host, data, data)?.entry) || data;
  const src = listSource(scope, list.getAttribute(EACH).trim(), data);
  if (!src) return [];
  const set = new Set(paths);
  return [...list.children]
    .filter(
      (k) => k.hasAttribute(ITEM) && src.items[Number(k.getAttribute(ITEM))],
    )
    .map((k) => [
      k,
      valuesJson(src.items[Number(k.getAttribute(ITEM))].v, set, data),
    ]);
}
const wordsOf = (k) =>
  String(k)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
const NAME = /^(name|title|label|heading)$/i;
const KIND =
  /^(categor(y|ies)|topics?|kinds?|types?|tags?|collections?|groups?|sections?|genres?|styles?|series|flavou?rs?|departments?|areas?)$/i;
/** What a filter could do for each of the page's own lists, the one `el`
    is in (or the first) first: [{ list, key, name, count, choices: [{
    path, label, values }], sorts: [{ value, label }] }]. Choices are a
    field whose values repeat (a topic, a kind, tags, a reference's name);
    sorts a date (newest or oldest first), a price, a name. */
export function filterLists(doc, data, el = null) {
  const lists = [...doc.querySelectorAll(`[${EACH}]`)].filter(topOf);
  const mine = el && lists.find((l) => l.contains(el));
  const out = [];
  for (const list of mine
    ? [mine, ...lists.filter((l) => l !== mine)]
    : lists) {
    const key = list.getAttribute(EACH).trim();
    if (out.some((x) => x.key === key)) continue;
    const host = detailHost(list);
    const scope = (host && detailEntry(host, data, data)?.entry) || data;
    const src = listSource(scope, key, data);
    if (!src?.items.length) continue;
    const entries = entriesOf(
      list,
      src.items,
      scope !== data ? scope : null,
      data,
      { paged: false },
    );
    const fields = [];
    for (const { v } of entries)
      if (v && typeof v === 'object')
        for (const k of Object.keys(v))
          if (
            !k.startsWith('$') &&
            !/^(slug|id)$/i.test(k) &&
            !fields.includes(k)
          )
            fields.push(k);
    const choices = [];
    const sorts = [];
    for (const k of fields) {
      const raw = entries.map(({ v }) => v?.[k]);
      const type = typeOfField(k, raw);
      // A reference: its entries by their names.
      const to = refTo(data, entries[0].v, k);
      const nameKey =
        to && Array.isArray(data[to])
          ? Object.keys(data[to][0] || {}).find((x) => NAME.test(x))
          : null;
      const path = to ? (nameKey ? `${k}.${nameKey}` : null) : k;
      if (!path) continue;
      const values = choicesFrom(
        entries.map(({ v }) => filterValue(valueAt(v, path, data))),
      );
      const many = entries
        .map(({ v }) => filterValue(valueAt(v, path, data)))
        .filter((x) => x != null)
        .flat().length;
      if (
        (to || type === 'tags' || type === 'option' || type === 'text') &&
        !NAME.test(k) &&
        values.length >= 2 &&
        values.length <= 12 &&
        values.length < many
      )
        choices.push({ path, label: wordsOf(k), values });
      if (type === 'date')
        sorts.push(
          { at: 0, value: '-' + k, label: 'Newest first' },
          { at: 0, value: k, label: 'Oldest first' },
        );
      else if (type === 'number' && /price|cost|amount/i.test(k))
        sorts.push(
          { at: 1, value: k, label: 'Price, low to high' },
          { at: 1, value: '-' + k, label: 'Price, high to low' },
        );
      else if (NAME.test(k) && type === 'text')
        sorts.push({ at: 2, value: k, label: 'A to Z' });
    }
    // A topic, a kind or tags before any other field whose values repeat.
    const rank = (c) =>
      KIND.test(c.path.split('.')[0])
        ? 0
        : refTo(data, entries[0].v, c.path.split('.')[0])
          ? 1
          : 2;
    choices.sort((a, b) => rank(a) - rank(b));
    // Dates first, then prices, then names.
    const order = sorts
      .sort((a, b) => a.at - b.at)
      .map(({ value, label }) => ({ value, label }));
    out.push({
      list,
      key,
      name: wordsOf(key).toLowerCase(),
      count: entries.length,
      choices,
      sorts: order.slice(0, 6),
    });
  }
  return out;
}

/* ---------- a list's filter ---------- */

const OPS = { '=': 'eq', '!=': 'ne', '>': 'gt', '<': 'lt' };
/** The entry a list is in, in a filter: "!@entry" leaves it out,
    "category=@entry.category" keeps those with its category. */
export const SELF = '@entry';
const isMine = (v) =>
  typeof v === 'string' && (v === SELF || v.startsWith(SELF + '.'));
// A value as a filter holds it: ";" and "%" written %3B and %25, so
// several filters split at ";".
const unescWhere = (v) => v.replace(/%3B/gi, ';').replace(/%25/g, '%');
const escWhere = (v) => String(v).replace(/%/g, '%25').replace(/;/g, '%3B');
/** A list's filter (data-fil-where) as { path, op, value }: "featured"
    (set), "!featured" (not set), "tag=coffee" (equals; for tags, has it),
    "tag!=coffee", "price>15", "price<15". Null for none. */
export function parseWhere(s) {
  const t = String(s ?? '').trim();
  if (!t) return null;
  const m = /^([^!=<>]+?)\s*(!=|=|>|<)\s*([\s\S]*)$/.exec(t);
  if (m)
    return { path: m[1].trim(), op: OPS[m[2]], value: unescWhere(m[3].trim()) };
  if (t.startsWith('!')) return { path: t.slice(1).trim(), op: 'unset' };
  return { path: t, op: 'set' };
}
/** A list's filters, all of which an entry passes: data-fil-where's terms
    split at ";", each as parseWhere has it. */
export const parseWheres = (s) =>
  String(s ?? '')
    .split(';')
    .map(parseWhere)
    .filter(Boolean);
/** A filter as data-fil-where has it (parseWhere's reverse), or null. */
export function whereText(w) {
  if (!w?.path) return null;
  if (w.op === 'set') return w.path;
  if (w.op === 'unset') return '!' + w.path;
  const sym = Object.entries(OPS).find(([, o]) => o === w.op)?.[0];
  return sym ? `${w.path}${sym}${escWhere(w.value ?? '')}` : null;
}
/** Filters as data-fil-where has them (parseWheres' reverse), or null for
    none. */
export const wheresText = (ws) =>
  (ws || []).map(whereText).filter(Boolean).join('; ') || null;
/** Whether condition `cond` (data-fil-if's) holds for `scope`. */
export function holds(scope, cond, root = scope) {
  return parseWheres(cond)
    .filter((w) => w.path !== SELF)
    .every((w) =>
      matches(valueAt(scope, w.path, root), w, wanted(w, scope, root)),
    );
}
// What filter `w` compares with: its value, or the entry's own at
// "@entry.path".
function wanted(w, self, root) {
  if (!isMine(w.value)) return w.value;
  if (!self || self === root) return undefined;
  return w.value === SELF
    ? self
    : valueAt(self, w.value.slice(SELF.length + 1), root);
}
function matches(x, w, want = w.value) {
  const set = !!x && !(Array.isArray(x) && !x.length);
  if (w.op === 'set') return set;
  if (w.op === 'unset') return !set;
  // Several on either side (tags, a multi-reference): one in common.
  const xs = (Array.isArray(x) ? x : [x]).map((v) => String(v ?? ''));
  const ws = (Array.isArray(want) ? want : [want]).map((v) => String(v ?? ''));
  const eq =
    Array.isArray(x) || Array.isArray(want)
      ? xs.some((v) => ws.includes(v))
      : xs[0] === ws[0];
  if (w.op === 'eq') return eq;
  if (w.op === 'ne') return !eq;
  const one = ws[0];
  const a = Number(x),
    b = Number(one);
  const numbers =
    (typeof x === 'number' ||
      (String(x ?? '').trim() !== '' && Number.isFinite(a))) &&
    one.trim() !== '' &&
    Number.isFinite(b);
  const r = numbers ? a - b : String(x ?? '').localeCompare(one);
  return w.op === 'gt' ? r > 0 : w.op === 'lt' ? r < 0 : true;
}

/* ---------- entries linked to their pages ---------- */

/** Whether list `list`'s entries link to their own pages. */
export const linksEntries = (list) => {
  const k = list?.firstElementChild;
  return (
    !!k &&
    k.localName === 'a' &&
    k.getAttribute('data-fil-bind-href') === ENTRY_URL
  );
};
/** List `list`'s entries made links to their pages (`on`): each wrapped
    in a link bound to its address (one that's a link already, bound), or
    no longer. Changes `list` in place; fill it in after. */
export function linkEntries(list, on) {
  const doc = list.ownerDocument;
  for (const k of [...list.children]) {
    const linked =
      k.localName === 'a' && k.getAttribute('data-fil-bind-href') === ENTRY_URL;
    if (on && !linked) {
      if (k.localName === 'a') {
        k.setAttribute('data-fil-bind-href', ENTRY_URL);
        continue;
      }
      const a = doc.createElement('a');
      a.className = ENTRY_LINK;
      a.setAttribute('data-name', 'Entry link');
      a.setAttribute('data-fil-bind-href', ENTRY_URL);
      // A grid of one cell: the entry fills the link, as tall as its row.
      a.setAttribute(
        'style',
        'display: grid; color: inherit; text-decoration: none',
      );
      for (const n of [ITEM, 'hidden']) {
        if (!k.hasAttribute(n)) continue;
        a.setAttribute(n, k.getAttribute(n));
        k.removeAttribute(n);
      }
      k.replaceWith(a);
      a.append(k);
    } else if (!on && linked) {
      if (!k.classList.contains(ENTRY_LINK)) {
        k.removeAttribute('data-fil-bind-href');
        continue;
      }
      const inner = k.firstElementChild;
      if (inner)
        for (const n of [ITEM, 'hidden'])
          if (k.hasAttribute(n)) inner.setAttribute(n, k.getAttribute(n));
      k.replaceWith(...k.childNodes);
    }
  }
  return list;
}

/** A page's text with its data filled in again (a data file was saved).
    The same text when it binds nothing. `here`, the page's own address,
    as renderData has it. */
export function syncData(pageText, data, { here = null } = {}) {
  const s = String(pageText || '');
  if (!bindsData(s)) return s;
  // The line after </html> would land in the body, one more each time.
  const doc = new DOMParser().parseFromString(
    s.replace(/(<\/html\s*>)\s+$/i, '$1'),
    'text/html',
  );
  // Its head too: a title or a description from the data.
  renderData(
    doc.documentElement,
    data,
    (el) => {
      for (const e of [el, ...el.querySelectorAll('[id]')])
        if (e.id) e.removeAttribute('id');
      return el;
    },
    data,
    { here },
  );
  // What's before <html> and after it (the doctype, comments) as it was.
  const at = s.search(/<html[\s>]/i);
  const end = s.toLowerCase().lastIndexOf('</html>');
  const before =
    at > 0
      ? s.slice(0, at)
      : (/^\s*<!doctype[^>]*>/i.exec(s)?.[0] || '<!doctype html>') + '\n';
  const after = end >= 0 && at >= 0 ? s.slice(end + 7) : '\n';
  return before + doc.documentElement.outerHTML + (after || '\n');
}

/* ---------- reading what's bound ---------- */

/** The full path of `path` bound on `el`, through each list copy it's in
    (by its entry's place, data-fil-i): a path its entry has is the
    entry's, any other the whole data's. */
export function fullPath(el, path, data) {
  const chain = [];
  for (let e = el; e && e.getAttribute; e = e.parentElement) {
    const i = e.getAttribute(ITEM);
    if (i != null && e.parentElement?.hasAttribute?.(EACH))
      chain.unshift({ each: e.parentElement.getAttribute(EACH).trim(), i });
  }
  // A detail page's entry, around all of them.
  const host = detailHost(el);
  const d = host && detailEntry(host, data, data);
  if (d) chain.unshift({ each: d.path, i: String(d.index) });
  let scope = data,
    at = '';
  for (const { each, i } of chain) {
    // The entries a multi-reference names, by their places in their own
    // collection; a list of the entry's own (its tags); else the whole
    // data's.
    const to = at && !each.includes('.') ? refTo(data, scope, each) : null;
    const own = !to && at && getPath(scope, each) !== undefined;
    const listPath = to || (own ? `${at}.${each}` : each);
    const list = to
      ? data[to]
      : own
        ? getPath(scope, each)
        : getPath(data, each);
    at = `${listPath}.${i}`;
    scope = Array.isArray(list) ? list[Number(i)] : undefined;
  }
  // Through a reference: the value in the entry it names (author.name in
  // a post is that author's name).
  const real = (p) => (p.includes('.') ? (realPath(data, p) ?? p) : p);
  if (!at) return real(path);
  if (path === '.' || path === '') return at;
  if (path === ENTRY_URL) return `${at}.${path}`;
  return scope != null &&
    typeof scope === 'object' &&
    ownPath(scope, path, data) !== undefined
    ? real(`${at}.${path}`)
    : real(path);
}
