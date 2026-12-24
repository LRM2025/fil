import {
  syncData,
  detailOf,
  pageCount,
  pagedList,
  ENTRY,
  ENTRY_AT,
  PAGE_AT,
} from './design/dataBind.js';
import { entryKeys, nameFieldOf } from './siteData.js';
import { tokensOf } from './designSystem.js';

/* A collection's detail page, as Framer's CMS has one: a page of the site
   (data-fil-entry="products" on its <body>) designed once, which shows
   one entry at a time in the studio and becomes a page per entry when the site
   is downloaded: products/<slug>.html, each with that entry's content and its
   links still finding the site's other pages from one folder down. Plain
   functions on text for the browser and the server (server/siteDom.js withDom
   gives it a DOMParser there). */

export { detailOf };

const read = (s) =>
  new DOMParser().parseFromString(
    String(s).replace(/(<\/html\s*>)\s+$/i, '$1'),
    'text/html',
  );
// A document written back as the text it came from was: what's before
// <html> (the doctype) and after it kept.
function written(s, doc) {
  const at = s.search(/<html[\s>]/i);
  const end = s.toLowerCase().lastIndexOf('</html>');
  const before =
    at > 0
      ? s.slice(0, at)
      : (/^\s*<!doctype[^>]*>/i.exec(s)?.[0] || '<!doctype html>') + '\n';
  const after = end >= 0 && at >= 0 ? s.slice(end + 7) : '\n';
  return before + doc.documentElement.outerHTML + (after || '\n');
}
const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
const escAttr = (v) => esc(v).replace(/"/g, '&quot;');

/** Detail page `text` set to show the entry known as `key`. */
export function withEntry(text, key) {
  const s = String(text || '');
  return s.replace(/<body\b[^>]*>/i, (tag) => {
    const v = ` ${ENTRY_AT}="${escAttr(key)}"`;
    return new RegExp(`\\s${ENTRY_AT}\\s*=`, 'i').test(tag)
      ? tag.replace(
          new RegExp(`\\s${ENTRY_AT}\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)`, 'i'),
          v,
        )
      : tag.replace(/\s*\/?>$/, (end) => v + end);
  });
}

/** The pages detail page `text` makes from `plain` (the site's data, as
    plainOf reads it): one per entry of its collection, [{ path, html, key,
    index, collection }], each at products/<key>.html with that entry
    filled in. `relink` (on unless asked) points the page's own links and
    pictures (index.html, images/…) one folder up, as they are from there;
    leave it off to change the pages' addresses first (their pictures as
    files) and relink them after with relinkAt. Nothing for a page that
    isn't a detail page, or a collection with no entries. */
export function detailPages(text, plain, { relink = true } = {}) {
  const key = detailOf(text);
  const list = key ? plain?.[key] : null;
  if (!Array.isArray(list) || !list.length) return [];
  return entryKeys(list).map((k, i) => {
    let html = syncData(withEntry(text, k), plain);
    if (relink) html = relinkAt(html);
    return {
      path: `${key}/${k}.html`,
      html,
      key: k,
      index: i,
      collection: key,
    };
  });
}

/* ---------- a list's pages ---------- */

/** The pages page `text` (at `here`, its address from the site's top: ''
    for the home page, blog) makes beyond its first from `plain`: one for
    each page of its first paged list after the first ([{ path, html, n
    }], at blog/page/2.html), each with that page's entries and its pager
    linking to the others. Nothing for a page with one page, or a detail
    page (one per entry already). Their links are written from the site's
    top: relink them (relinkAt) once they're where they go. */
export function pagedPages(text, plain, here) {
  const s = String(text || '');
  if (!/\sdata-fil-paged\s*=/.test(s) || detailOf(s)) return [];
  const doc = read(s);
  const list = pagedList(doc);
  const pages = list ? pageCount(doc, plain || {}) : 1;
  const out = [];
  for (let n = 2; n <= pages; n++) {
    list.setAttribute(PAGE_AT, String(n));
    const html = syncData(written(s, doc), plain || {}, { here });
    out.push({
      path: `${here ? here + '/' : ''}page/${n}.html`,
      html: withLoadMore(html),
      n,
    });
  }
  return out;
}
/** Page `html` with what makes its Load more add the next page's entries
    in place (fetching that page), where it has one. */
export function withLoadMore(html) {
  const s = String(html || '');
  if (
    !/\sdata-fil-more[\s=>]/.test(s) ||
    /<script\b[^>]*\sdata-fil-more-js/.test(s)
  )
    return s;
  const tag = `<script data-fil-more-js>${LOAD_MORE}</script>`;
  return /<\/body\s*>/i.test(s)
    ? s.replace(/<\/body\s*>(?![\s\S]*<\/body\s*>)/i, `${tag}\n</body>`)
    : s + tag;
}
// Load more: the next page fetched, its list's entries added after these
// (their links and pictures read from where they came from; one the page
// shows already isn't, and one its filters fetched and keep hidden comes
// back as it's added), and the link pointed at the page after, or gone on
// the last. Followed as a link where it can't be fetched.
const LOAD_MORE = `(function(){var L='[data-fil-each][data-fil-paged]';function abs(el,base){['src','href','poster'].forEach(function(n){[].forEach.call(el.querySelectorAll('['+n+']'),function(x){var v=x.getAttribute(n);if(v&&!/^(#|[a-z][\\w+.-]*:)/i.test(v))try{x.setAttribute(n,new URL(v,base).href)}catch(e){}})});[].forEach.call(el.querySelectorAll('[srcset]'),function(x){x.setAttribute('srcset',x.getAttribute('srcset').split(',').map(function(p){var t=p.trim().split(/\\s+/);try{t[0]=new URL(t[0],base).href}catch(e){}return t.join(' ')}).join(', '))})}document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('[data-fil-more]');var list=document.querySelector(L);if(!a||!list||!a.href||e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();if(a.getAttribute('aria-busy'))return;a.setAttribute('aria-busy','true');var base=a.href;fetch(base).then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(t){var d=new DOMParser().parseFromString(t,'text/html');var l=d.querySelector(L);if(!l)throw 0;[].slice.call(l.children).forEach(function(k){if(k.hasAttribute('hidden'))return;var i=k.getAttribute('data-fil-i'),o=i!=null&&[].find.call(list.children,function(x){return x.getAttribute('data-fil-i')===i});if(o){if(!o.hasAttribute('data-fil-out'))return;o.remove()}abs(k,base);list.appendChild(document.importNode(k,true))});var m=d.querySelector('[data-fil-more]');if(m&&!m.hasAttribute('hidden')&&m.getAttribute('href'))a.href=new URL(m.getAttribute('href'),base).href;else(a.closest('[data-fil-pager]')||a).setAttribute('hidden','');a.removeAttribute('aria-busy')}).catch(function(){location.href=base})})})();`;

/** A pager for a paged list, styled with `tokens` (the page's colours):
    Previous, "Page 1 of 3" and Next (`style` 'pages'), or a Load more
    button ('more'), filled in for `paging` (listPaging's). */
export function pagerHtml(style, paging, tokens = []) {
  const l = looks(tokens || []);
  const pages = paging?.pages || 1;
  if (style === 'more')
    return `<div data-fil-pager data-name="Load more" style="display: flex; justify-content: center; margin: 48px auto 0">
<a data-fil-more data-name="Load more button" href="#page-2" style="display: inline-block; padding: 12px 24px; border: 1px solid ${l.border}; border-radius: 999px; color: ${l.heading}; font-size: 15px; text-decoration: none">Load more</a>
</div>`;
  return `<nav data-fil-pager data-name="Pager" aria-label="Pages" style="display: flex; align-items: center; justify-content: center; gap: 28px; margin: 48px auto 0; font-size: 15px">
<a data-fil-pager-prev data-name="Previous" href="#page-1" style="color: ${l.accent}; text-decoration: none">← Previous</a>
<span data-fil-pager-at="Page {page} of {pages}" data-name="Page" style="color: ${l.muted}">Page 1 of ${pages}</span>
<a data-fil-pager-next data-name="Next" href="#page-2" style="color: ${l.accent}; text-decoration: none">Next →</a>
</nav>`;
}

// An address on the site itself, from where the page is (not another
// site's, the site's root, the page itself or a studio picture).
const local = (u) => {
  const s = String(u ?? '').trim();
  return !!s && !/^([a-z][\w+.-]*:|\/|#|\?|\{\{)/i.test(s);
};
const URL_ATTRS = ['href', 'src', 'poster', 'action', 'cite', 'data-src'];
/** Page `html` read from `prefix` ("../", one folder down): its links,
    pictures, scripts and stylesheets on the site, and url()s in its CSS. */
export function relinkAt(html, prefix = '../') {
  const s = String(html || '');
  const doc = read(s);
  const fix = (u) =>
    local(u) ? prefix + String(u).trim().replace(/^\.\//, '') : u;
  const css = (t) =>
    t.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) =>
      local(u) ? `url(${q}${fix(u)}${q})` : m,
    );
  for (const el of doc.querySelectorAll('*')) {
    for (const n of URL_ATTRS) {
      const v = el.getAttribute(n);
      if (v != null && local(v)) el.setAttribute(n, fix(v));
    }
    const set = el.getAttribute('srcset');
    if (set)
      el.setAttribute(
        'srcset',
        set
          .split(',')
          .map((p) => {
            const [u, ...rest] = p.trim().split(/\s+/);
            return [fix(u), ...rest].join(' ');
          })
          .join(', '),
      );
    const st = el.getAttribute('style');
    if (st && /url\(/i.test(st)) el.setAttribute('style', css(st));
    if (el.localName === 'style' && /url\(/i.test(el.textContent))
      el.textContent = css(el.textContent);
  }
  return written(s, doc);
}

/** The entry page a link names (products/night-owl.html, from a page at
    the root or one folder down): { collection, key }, or null. */
export function entryLinkOf(href) {
  const h = String(href || '')
    .trim()
    .split(/[?#]/)[0];
  if (!h || /^([a-z][\w+.-]*:|\/\/)/i.test(h)) return null;
  const parts = h
    .replace(/^\/+/, '')
    .split('/')
    .filter((p) => p && p !== '.' && p !== '..');
  if (
    parts.length !== 2 ||
    (!/\.html?$/i.test(parts[1]) && !/^[\w~-][\w.~-]*$/.test(parts[1]))
  )
    return null;
  let key = parts[1].replace(/\.html?$/i, '');
  try {
    key = decodeURIComponent(key);
  } catch {
    /* as it's written */
  }
  return key ? { collection: parts[0], key } : null;
}

/* ---------- a new detail page ---------- */

const SKIP = /^(slug|id|key|uuid|_id)$/i;
// The page's colours and type, as its tokens name them.
function looks(tokens) {
  const find = (re, type) =>
    tokens.find((t) => t.type === type && re.test(t.name.slice(2)));
  const use = (t, fallback) => (t ? `var(${t.name})` : fallback);
  const fams = tokens.filter((t) => t.type === 'fontFamily');
  return {
    head: use(
      fams.find((t) => /head|display|serif|title/i.test(t.name)) || null,
      'inherit',
    ),
    heading: use(
      find(
        /(^|-)(heading|headings|title|ink|fg|text|foreground)(-|$)/i,
        'color',
      ),
      'inherit',
    ),
    muted: use(
      find(/(^|-)(muted|subtle|secondary|soft|dim|quiet)(-|$)/i, 'color'),
      'currentColor',
    ),
    border: use(
      find(/(^|-)(border|line|rule|divider|stroke|hairline)(-|$)/i, 'color'),
      'rgba(127, 127, 127, 0.25)',
    ),
    surface: use(
      find(/(^|-)(surface|card|panel|raised|paper)(-|$)/i, 'color'),
      'rgba(127, 127, 127, 0.08)',
    ),
    accent: use(
      find(/(^|-)(accent|primary|brand|link)(-|$)/i, 'color'),
      'inherit',
    ),
    radius: use(find(/radius|round/i, 'dimension'), '12px'),
  };
}
function entryCss(l) {
  return `
.fil-entry { max-width: 1120px; margin: 0 auto; padding: 48px 48px 112px; }
.fil-entry-back { display: inline-block; margin: 0 0 40px; color: ${l.muted}; text-decoration: none; font-size: 15px; }
.fil-entry-back:hover { color: ${l.accent}; }
.fil-entry-in { display: grid; gap: 56px; align-items: start; max-width: 760px; }
.fil-entry-in.has-img { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); max-width: none; }
.fil-entry-img { display: block; width: 100%; aspect-ratio: 4 / 5; object-fit: cover; border-radius: ${l.radius}; background: ${l.surface}; }
.fil-entry-kicker { margin: 0 0 14px; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: ${l.muted}; }
.fil-entry-h { margin: 0 0 18px; font-family: ${l.head}; font-size: clamp(40px, 5vw, 64px); line-height: 1.05; letter-spacing: -0.02em; color: ${l.heading}; }
.fil-entry-lead { margin: 0 0 36px; max-width: 52ch; font-size: 20px; line-height: 1.5; color: ${l.muted}; }
.fil-entry-facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 0 24px; margin: 0 0 36px; padding: 0; }
.fil-entry-facts > div { padding: 12px 0 14px; border-top: 1px solid ${l.border}; }
.fil-entry-facts dt { margin: 0 0 4px; font-size: 13px; color: ${l.muted}; }
.fil-entry-facts dd { margin: 0; font-size: 18px; }
.fil-entry-facts a { color: ${l.accent}; }
.fil-entry-body { max-width: 64ch; font-size: 17px; line-height: 1.7; }
.fil-entry-body > :first-child { margin-top: 0; }
.fil-entry-body h2, .fil-entry-body h3 { font-family: ${l.head}; color: ${l.heading}; line-height: 1.2; }
.fil-entry-body a { color: ${l.accent}; }
@media (max-width: 760px) {
  .fil-entry { padding: 28px 20px 72px; }
  .fil-entry-in.has-img { grid-template-columns: 1fr; gap: 28px; }
}
`;
}
const isHeader = (k) =>
  /^(header|nav)$/.test(k.localName) ||
  /(^|-)(nav|navbar|navigation|header|menu|top-?bar)(-|$)/i.test(
    k.getAttribute('data-fil-component') || '',
  ) ||
  /^(banner|navigation)$/.test(k.getAttribute('role') || '');
const isFooter = (k) =>
  k.localName === 'footer' ||
  /(^|-)footer(-|$)/i.test(k.getAttribute('data-fil-component') || '') ||
  k.getAttribute('role') === 'contentinfo';
const KEEP = /^(script|style|template|noscript|link|meta)$/;

/** A new detail page for `collection` ({ key, name, fields }, a list
    of the site's data, as readData has it), made from page `text` (the
    page it's added from): its head, header and footer kept, the rest one
    entry laid out by its fields (its picture, name, first text, the
    others as facts, rich text as its body), bound to the entry it shows;
    its title and description that entry's. `tokens` are the colours and
    type it's styled with (else the page's own); `back` ({ href, label })
    a link back to the page that lists them. Fill it in with syncData. */
export function detailTemplate({
  text,
  collection,
  tokens = null,
  back = null,
  at = null,
}) {
  const { key, name, fields = [] } = collection;
  const doc = read(text);
  for (const el of doc.querySelectorAll(
    'script[data-fil-data], script[data-fil-guard], script[data-fil-forms], script[data-fil-studio], style[data-fil-entry-css]',
  ))
    el.remove();
  const nameKey =
    nameFieldOf(fields) ||
    fields.find((f) => f.type === 'text' && !SKIP.test(f.key))?.key ||
    null;
  const img = fields.find((f) => f.type === 'image');
  const lead = fields.find(
    (f) => f.type === 'text' && f.key !== nameKey && !SKIP.test(f.key),
  );
  const rich = fields.filter(
    (f) => f.type === 'richtext' || f.type === 'markdown',
  );
  const facts = fields.filter(
    (f) =>
      f !== lead &&
      f.key !== nameKey &&
      !SKIP.test(f.key) &&
      (['number', 'date', 'tags', 'link'].includes(f.type) ||
        (f.type === 'text' && f !== lead)),
  );
  const label = (f) => f.name || f.key;
  // Its head: the entry's title and description.
  const head = doc.head;
  let title = head.querySelector('title');
  if (!title) {
    title = doc.createElement('title');
    head.prepend(title);
  }
  if (nameKey) title.setAttribute('data-fil-bind', nameKey);
  if (lead) {
    let meta = head.querySelector('meta[name="description"]');
    if (!meta) {
      meta = doc.createElement('meta');
      meta.setAttribute('name', 'description');
      title.after(meta);
    }
    meta.setAttribute('data-fil-bind-content', lead.key);
  }
  const style = doc.createElement('style');
  style.setAttribute('data-fil-entry-css', '');
  style.textContent = entryCss(looks(tokens?.length ? tokens : tokensOf(text)));
  head.append(style);
  // Its body: the header and footer stay, the entry goes between.
  const body = doc.body;
  body.setAttribute(ENTRY, key);
  if (at != null) body.setAttribute(ENTRY_AT, at);
  let after = null;
  let placed = false;
  for (const k of [...body.children]) {
    if (KEEP.test(k.localName)) continue;
    if (!placed && isHeader(k)) {
      after = k;
      continue;
    }
    if (isFooter(k)) {
      placed = true;
      continue;
    }
    placed = true;
    k.remove();
  }
  const b = (k) => `data-fil-bind="${escAttr(k)}"`;
  const main = `<main class="fil-entry" data-name="${escAttr(name)} entry">
${back ? `<a class="fil-entry-back" href="${escAttr(back.href)}" data-name="Back link">← ${esc(back.label)}</a>\n` : ''}<article class="fil-entry-in${img ? ' has-img' : ''}" data-name="Entry">
${img ? `<img class="fil-entry-img" ${b(img.key)}${nameKey ? ` data-fil-bind-alt="${escAttr(nameKey)}"` : ''} src="" alt="">\n` : ''}<div class="fil-entry-text" data-name="Text">
<p class="fil-entry-kicker">${esc(name)}</p>
${nameKey ? `<h1 class="fil-entry-h" ${b(nameKey)}></h1>\n` : ''}${lead ? `<p class="fil-entry-lead" ${b(lead.key)}></p>\n` : ''}${
    facts.length
      ? `<dl class="fil-entry-facts" data-name="Facts">${facts
          .map(
            (f) =>
              `<div><dt>${esc(label(f))}</dt><dd${f.type === 'link' ? '' : ' ' + b(f.key)}>${f.type === 'link' ? `<a data-fil-bind-href="${escAttr(f.key)}" ${b(f.key)}></a>` : ''}</dd></div>`,
          )
          .join('')}</dl>\n`
      : ''
  }${rich.map((f) => `<div class="fil-entry-body" data-fil-bind-html="${escAttr(f.key)}"></div>\n`).join('')}</div>
</article>
</main>`;
  const box = doc.createElement('div');
  box.innerHTML = main;
  const m = box.firstElementChild;
  if (after) after.after(m);
  else body.prepend(m);
  return written(String(text || ''), doc);
}
