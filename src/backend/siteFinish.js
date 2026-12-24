import {
  readData,
  writeData,
  keyOf,
  mergeData,
  plainOf,
  getPath,
  setPath,
  fieldValue,
  slugOf,
  uniqueSlug,
  nameFieldOf,
} from './siteData.js';
import {
  EACH,
  ITEM,
  ENTRY,
  fullPath,
  bindsData,
  cleanHtml,
  htmlMarkdown,
  looksMarkdown,
} from './design/dataBind.js';
import {
  buildSystem,
  withComponent,
  cssToTokens,
  fontFaces,
  fontLinks,
  componentsOf,
  seedScales,
  tokensToCss,
  tokensOf,
  mergeTokens,
  withGuide,
} from './designSystem.js';
import { isReactText, dataOf } from './reactApp.js';
import {
  COMPONENT,
  PART,
  OVERRIDE,
  CHASH,
  mainsOf,
  partEls,
  nestedIn,
  markOwnChanges,
  copiedFromNow,
} from './design/components.js';
import { linkSlug, pageSlug } from './previewLinks.js';
import { entryLinkOf } from './detailPages.js';

/* A site run's page taken apart (SITE_RULES in server/code.js). The model
   writes one page with everything marked in it: the site's content as
   <script data-fil-data>, each component's CSS as <style data-fil-css>
   and its instances as data-fil-component. Here they become what the
   canvas keeps apart: a design system (the page's tokens and those
   components), site data (that content), and the page, one of their
   pages. A page made with a system or data already feeding it adds to
   them instead. Runs in the browser (it reads the page as a document). */

const label = (key) =>
  key.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** `text` without its <script data-fil-data>, and that script's JSON
    ({ rest, json }; json null when there's none, or it doesn't read): it
    ends at the first "</script>" after which what's inside reads as JSON. */
function takeData(text) {
  const open = /<script\b[^>]*\bdata-fil-data\b[^>]*>/i.exec(text);
  if (!open) return { rest: text, json: null };
  const from = open.index + open[0].length;
  const close = /<\/script\s*>/gi;
  close.lastIndex = from;
  for (let m; (m = close.exec(text)); ) {
    const inside = text.slice(from, m.index);
    try {
      JSON.parse(inside);
      return {
        rest: text.slice(0, open.index) + text.slice(m.index + m[0].length),
        json: inside,
      };
    } catch {
      /* a "</script>" in a value: the next one */
    }
  }
  return { rest: text, json: null };
}

/** A component's main from its first use: its markup without what's this
    use's own (its place in a list, overrides, hash), its parts numbered. */
function mainMarkup(el) {
  const copy = el.cloneNode(true);
  for (const e of [copy, ...copy.querySelectorAll('*')]) {
    if (nestedIn(copy, e)) continue;
    e.removeAttribute(OVERRIDE);
    e.removeAttribute(CHASH);
  }
  copy.removeAttribute('data-fil-i');
  // Which page is the current one is each page's own (currentLinks).
  for (const a of copy.querySelectorAll('[aria-current]'))
    a.removeAttribute('aria-current');
  if (!copy.querySelector(`[${PART}]`))
    partEls(copy).forEach((e, i) => e.setAttribute(PART, `p${i + 1}`));
  return copy.outerHTML;
}

/** `text`, a site run's page, taken apart. `name` names what's new
    ("Mossa system", "Mossa data"); `systemText` and `data` ({ text, kind })
    are what already feeds the page. Returns { page, system, data,
    dataIssue }: system and data are null, or { text, created } for a new
    file or { text, added } for what was added to the one feeding it;
    dataIssue says why there's no data when the page shows some
    ('unreadable', 'empty', 'missing'). */
export function splitSite(
  text,
  { name = 'Site', systemText = null, data = null } = {},
) {
  // The content, taken out before the page is read: a "</script>" in a
  // value would end it early, and the rest show on the page.
  const taken = takeData(String(text));
  const doc = new DOMParser().parseFromString(
    taken.rest.replace(/(<\/html\s*>)\s+$/i, '$1'),
    'text/html',
  );
  let dataOut = null,
    dataIssue = null;
  const script = doc.querySelector('script[data-fil-data]');
  if (taken.json != null || script) {
    let v = null;
    try {
      v = JSON.parse(taken.json ?? script.textContent);
    } catch {
      /* not data after all: the page's values stay as they are */
      dataIssue = 'unreadable';
    }
    // Data that doesn't read stays where it was, to be put right there.
    if (!dataIssue) script?.remove();
    // A list on its own is the site's entries.
    if (Array.isArray(v)) v = v.length ? { items: v } : null;
    if (v && typeof v === 'object') {
      if (data?.text) {
        // Only collections the data doesn't have yet.
        try {
          const cur = readData(data.text, data.kind || 'json');
          const fresh = readData(JSON.stringify(v), 'json').collections.filter(
            (c) =>
              c.key !== '$top' && !cur.collections.some((x) => x.key === c.key),
          );
          if (
            fresh.length &&
            (data.kind || 'json') !== 'csv' &&
            data.kind !== 'md'
          )
            dataOut = {
              text: writeData({
                ...cur,
                collections: [...cur.collections, ...fresh],
              }),
              added: fresh.map((c) => c.key),
            };
        } catch {
          /* the data feeding it doesn't read: left as it is */
        }
      } else
        dataOut = { text: JSON.stringify(v, null, 2) + '\n', created: true };
    } else if (!dataIssue) dataIssue = 'empty';
  } else if (
    !data?.text &&
    doc.querySelector('[data-fil-bind],[data-fil-each],[data-fil-bind-html]')
  )
    dataIssue = 'missing';
  // The components, from their CSS and first use. Keys as a system has
  // them ("Product card" is product-card), on both.
  const keyFor = (k) => keyOf(k || '').replace(/_/g, '-');
  for (const el of doc.body.querySelectorAll(`[${COMPONENT}]`)) {
    const k = keyFor(el.getAttribute(COMPONENT));
    if (k) el.setAttribute(COMPONENT, k);
  }
  const comps = [];
  for (const st of [...doc.querySelectorAll('style[data-fil-css]')]) {
    const key = keyFor(st.getAttribute('data-fil-css'));
    const css = st.textContent.trim();
    const had = comps.find((c) => c.key === key);
    const first =
      key && !had && doc.body.querySelector(`[${COMPONENT}="${key}"]`);
    // A second block for one component is more of its CSS.
    if (had) {
      if (css) had.css += '\n' + css;
      st.remove();
      continue;
    }
    // CSS for a component the page doesn't use stays the page's own.
    if (!first) {
      st.removeAttribute('data-fil-css');
      continue;
    }
    st.remove();
    comps.push({ key, name: label(key), markup: mainMarkup(first), css });
  }
  // The design system: new, or added to.
  let sysOut = null;
  const tokensEl = doc.querySelector('style[data-fil-tokens]');
  if (systemText) {
    const have = new Set(componentsOf(systemText).map((c) => c.key));
    let s = systemText;
    const added = [];
    for (const c of comps)
      if (!have.has(c.key)) {
        s = withComponent(s, c);
        added.push(c.key);
      }
    if (added.length) sysOut = { text: s, added };
  } else if (comps.length || tokensEl) {
    // With text styles and spacing and radius scales, the page's too, so
    // it's in step with its system from the start.
    const tokens = tokensEl
      ? seedScales(cssToTokens(tokensEl.textContent))
      : [];
    if (tokensEl && tokens.length)
      tokensEl.textContent = '\n' + tokensToCss(tokens) + '\n';
    sysOut = {
      text: buildSystem({
        name: `${name} system`,
        tokens,
        components: comps,
        fonts: fontLinks(text),
        faces: fontFaces(text),
      }),
      created: true,
    };
  }
  // Each use of a component marked with what's its own.
  const sys = sysOut?.text || systemText;
  const mains = new Map(sys ? mainsOf(sys).map((m) => [m.key, m]) : []);
  for (const el of doc.body.querySelectorAll(`[${COMPONENT}]`)) {
    const m = mains.get(el.getAttribute(COMPONENT));
    // Each use not inside another (whose own marks cover it), copied from
    // its main as it is: what it has of its own, a drawing of its own
    // among them, stays when it's brought up to its main.
    if (m && !nestedIn(doc.body, el.parentElement) && copiedFromNow(el, m))
      markOwnChanges(doc, el, m);
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(text)?.[0] || '<!doctype html>';
  return {
    page: doctype + '\n' + doc.documentElement.outerHTML + '\n',
    system: sysOut,
    data: dataOut,
    dataIssue,
    components: comps.map((c) => c.key),
  };
}

/** `text` (a page) with its links to itself marked as the current page
    (aria-current="page") and no others: `slug` is the page's, "" for the
    home page. A link to a part of a page (index.html#pricing) isn't one.
    The same text when they already are. */
export function currentLinks(text, slug) {
  const s = String(text || '');
  if (slug == null || !/<a\b/i.test(s)) return s;
  const doc = new DOMParser().parseFromString(
    s.replace(/(<\/html\s*>)\s+$/i, '$1'),
    'text/html',
  );
  let changed = false;
  for (const a of doc.body.querySelectorAll('a[href]')) {
    const here =
      linkSlug(a.getAttribute('href')) === slug &&
      !/#/.test(a.getAttribute('href'));
    if (here && a.getAttribute('aria-current') !== 'page') {
      a.setAttribute('aria-current', 'page');
      changed = true;
    } else if (!here && a.hasAttribute('aria-current')) {
      a.removeAttribute('aria-current');
      changed = true;
    }
  }
  if (!changed) return s;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(s)?.[0] || '<!doctype html>';
  return doctype + '\n' + doc.documentElement.outerHTML + '\n';
}

/** `text` (a page or a design system) with its links to the page at
    `from` (its slug, "" for the home page) going to `to` instead, and the
    text of those that said its old name (`fromName`) saying `toName`. The
    same text when it has none. */
export function renameLinks(text, { from, to, fromName = '', toName = '' }) {
  const s = String(text || '');
  // (At the same address, only its name changes: the words of the links
  // that said it follow, Pages.)
  const words = !!fromName && !!toName && fromName.trim() !== toName.trim();
  if (from == null || to == null || (from === to && !words) || !/<a\b/i.test(s))
    return s;
  const doc = new DOMParser().parseFromString(
    s.replace(/(<\/html\s*>)\s+$/i, '$1'),
    'text/html',
  );
  let changed = false;
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (/^#/.test(href) || linkSlug(href) !== from) continue;
    const hash = /#.*$/.exec(href)?.[0] || '';
    if (from !== to) {
      a.setAttribute('href', `${to || 'index'}.html${hash}`);
      changed = true;
    }
    // Its words, when they were the page's name.
    if (words && a.textContent.trim() === fromName.trim()) {
      const leaf =
        [a, ...a.querySelectorAll('*')]
          .reverse()
          .find((e) =>
            [...e.childNodes].some(
              (c) => c.nodeType === 3 && c.textContent.trim(),
            ),
          ) || a;
      for (const c of [...leaf.childNodes])
        if (c.nodeType === 3 && c.textContent.trim())
          c.textContent = c.textContent.replace(c.textContent.trim(), toName);
      changed = true;
    }
  }
  if (!changed) return s;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(s)?.[0] || '<!doctype html>';
  return doctype + '\n' + doc.documentElement.outerHTML + '\n';
}

/* ---------- pages moved, made home or deleted (Pages, Page settings) ---------- */

/** `text` with several pages' links moved at once (`moves`: [{ from, to,
    fromName, toName }], as renameLinks takes one), so two pages trading
    addresses (a new home page and the old one) don't end up at one. */
export function moveLinks(text, moves) {
  const list = (moves || []).filter(
    (m) =>
      m &&
      m.from != null &&
      m.to != null &&
      (m.from !== m.to || (m.fromName && m.toName && m.fromName !== m.toName)),
  );
  if (list.length < 2)
    return list.length ? renameLinks(text, list[0]) : String(text || '');
  // Each to a stand-in first, then on to where it goes.
  const via = (i) => `fil-moving-${i}-x`;
  let out = String(text || '');
  list.forEach(
    (m, i) => (out = renameLinks(out, { from: m.from, to: via(i) })),
  );
  list.forEach(
    (m, i) =>
      (out = renameLinks(out, {
        from: via(i),
        to: m.to,
        fromName: m.fromName,
        toName: m.toName,
      })),
  );
  return out;
}

const docOf = (s) =>
  new DOMParser().parseFromString(
    String(s || '').replace(/(<\/html\s*>)\s+$/i, '$1'),
    'text/html',
  );
const written = (s, doc) =>
  (/^\s*<!doctype[^>]*>/i.exec(s)?.[0] || '<!doctype html>') +
  '\n' +
  doc.documentElement.outerHTML +
  '\n';
// A link in a site's navigation: in a nav, header or footer, or in a
// component (a nav bar's main, or its instance on a page).
const inNav = (a) =>
  !!a.closest('nav, header, footer, [data-fil-component], [data-fil-main]');
const linksToSlug = (doc, slug) =>
  [...doc.querySelectorAll('a[href]')].filter(
    (a) =>
      !/^#/.test(a.getAttribute('href')) &&
      linkSlug(a.getAttribute('href')) === slug,
  );

/** The links in `text` to the page at `slug`: { nav, other }, how many are
    in its navigation (see removeLinks) and how many elsewhere. */
export function linksTo(text, slug) {
  const s = String(text || '');
  if (slug == null || !/<a\b/i.test(s)) return { nav: 0, other: 0 };
  const all = linksToSlug(docOf(s), slug);
  const nav = all.filter(inNav).length;
  return { nav, other: all.length - nav };
}

/** `text` (a page or a design system) without its navigation's links to
    the page at `slug`: those in a nav, header, footer or component, with
    the space before each, and a list item left empty. Links in the page's
    own content stay (they're pointed out as leading nowhere). The same text
    when it has none. */
export function removeLinks(text, slug) {
  const s = String(text || '');
  if (slug == null || !/<a\b/i.test(s)) return s;
  const doc = docOf(s);
  const gone = linksToSlug(doc, slug).filter(inNav);
  if (!gone.length) return s;
  for (const a of gone) {
    const li =
      a.parentElement?.localName === 'li' &&
      a.parentElement.children.length === 1
        ? a.parentElement
        : null;
    const el = li || a;
    const ws = el.previousSibling;
    if (ws?.nodeType === 3 && !ws.textContent.trim()) ws.remove();
    el.remove();
  }
  return written(s, doc);
}

/** The links in `text` (a page, or its document) that lead nowhere: to a
    page of the site whose addresses are `slugs` (a Set; "" the home page)
    it doesn't have, or to a place on the page (#team) the page doesn't
    have. Each once: [{ href, text, slug, hash, ids }], slug null for a
    place on the page; ids, the Design tab's ids of the links (data-fil-id)
    when the document has them. */
export function deadLinks(text, slugs) {
  let doc = text;
  if (typeof text !== 'object' || !text?.querySelectorAll) {
    const s = String(text || '');
    if (!/<a\b/i.test(s)) return [];
    doc = docOf(s);
  }
  const out = new Map();
  for (const a of (doc.body || doc).querySelectorAll('a[href]')) {
    const href = (a.getAttribute('href') || '').trim();
    const fid = a.getAttribute('data-fil-id');
    if (out.has(href)) {
      if (fid) out.get(href).ids.push(fid);
      continue;
    }
    if (!href || /^\s*javascript:/i.test(href)) continue;
    const words = a.textContent.replace(/\s+/g, ' ').trim().slice(0, 60);
    const ids = fid ? [fid] : [];
    if (href.charAt(0) === '#') {
      let id = href.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        /* as written */
      }
      if (!id || id === 'top' || /^[/!]/.test(id)) continue;
      const there = [...doc.querySelectorAll('[id],[name]')].some(
        (e) => e.getAttribute('id') === id || e.getAttribute('name') === id,
      );
      if (!there)
        out.set(href, { href, text: words, slug: null, hash: id, ids });
      continue;
    }
    const slug = linkSlug(href);
    if (slug == null || slugs.has(slug)) continue;
    // An entry's own page (products/night-owl.html), made by its
    // collection's detail page.
    const entry = entryLinkOf(href);
    if (entry && slugs.has('@' + entry.collection)) continue;
    out.set(href, { href, text: words, slug, hash: null, ids });
  }
  return [...out.values()];
}

/** `text` (a page) with its <title> saying `to` when it said `from` (a
    page renamed: its title, while it was its name, follows it). The same
    text otherwise. */
export function renameTitle(text, from, to) {
  const s = String(text || '');
  const m = /<title\b([^>]*)>([\s\S]*?)<\/title\s*>/i.exec(s);
  if (!m || !from || !to) return s;
  const said = m[2]
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  if (said !== String(from).trim()) return s;
  const esc = String(to)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return (
    s.slice(0, m.index) +
    `<title${m[1]}>${esc}</title>` +
    s.slice(m.index + m[0].length)
  );
}

const pageLinks = (root) =>
  [...root.querySelectorAll('a[href]')].filter(
    (a) =>
      linkSlug(a.getAttribute('href')) != null &&
      !/^#/.test(a.getAttribute('href')),
  );
// Links to parts of the page it's on ("#philosophy"), as a one-page
// site's navigation has them.
const partLinks = (root) =>
  [...root.querySelectorAll('a[href]')].filter((a) =>
    /^#./.test(a.getAttribute('href').trim()),
  );
const isFooter = (m, root) =>
  /(^|-)(footer|site-footer)(-|$)/.test(m.key) ||
  root.localName === 'footer' ||
  [...root.children].some((c) => c.localName === 'footer');
// A component's links to parts of a page (made on the home page) going to
// them there, so they lead somewhere from every page (#geometry is
// index.html#geometry; #top stays each page's own). How many changed.
const toHome = (root) => {
  let n = 0;
  for (const a of partLinks(root)) {
    const href = a.getAttribute('href').trim();
    if (/^#(top$|[/!])/i.test(href)) continue;
    a.setAttribute('href', `index.html${href}`);
    n++;
  }
  return n;
};

/** A system's navigation ({ main, root, links }), or null: the component
    linking to most pages, a <nav> or <header> (or one named so) before
    others, a footer last. `doc` makes elements. `parts`: counting links
    to parts of a page too, for a one-page site's. */
function navOf(sysText, doc, { parts = false } = {}) {
  let best = null;
  // The system's own markup (not as pages read it, with its breakpoint
  // classes renamed).
  for (const m of componentsOf(sysText)) {
    const box = doc.createElement('div');
    box.innerHTML = m.markup;
    const root = box.firstElementChild;
    if (!root) continue;
    const links = parts
      ? [...pageLinks(root), ...partLinks(root)]
      : pageLinks(root);
    const navLike =
      /^(nav|header)$/i.test(root.localName) ||
      !!root.querySelector('nav') ||
      /(^|-)(nav|navbar|navigation|header|topbar|menu-bar)(-|$)/.test(m.key);
    if (links.length < (navLike ? 1 : 2)) continue;
    const score =
      links.length + (navLike ? 100 : 0) - (isFooter(m, root) ? 50 : 0);
    if (!best || score > best.score) best = { main: m, root, links, score };
  }
  return best;
}
const blankDoc = () =>
  new DOMParser().parseFromString(
    '<!doctype html><html><head></head><body></body></html>',
    'text/html',
  );

/** A system's text with a link to page `name` (`slug`.html) added to its
    navigation, after its other page links, as a part of its own; or, when
    it links to a part of a page by that name already ("Philosophy" to
    #philosophy, as a one-page site does), that link to the page instead.
    Its other links to parts of a page (made on the home page) go to them
    there, so they lead somewhere from every page (#geometry is
    index.html#geometry). Null when it has no navigation, or one that links
    there already. */
export function withNavLink(sysText, { name, slug }) {
  const doc = blankDoc();
  const best = navOf(sysText, doc) || navOf(sysText, doc, { parts: true });
  return best ? linkIn(sysText, doc, best, { name, slug }) : null;
}

/** A system's footer ({ main, root, links }), or null: the footer
    component with the most links (to pages, or to parts of one). */
function footerOf(sysText, doc) {
  let best = null;
  for (const m of componentsOf(sysText)) {
    const box = doc.createElement('div');
    box.innerHTML = m.markup;
    const root = box.firstElementChild;
    if (!root || !isFooter(m, root)) continue;
    const links = [...pageLinks(root), ...partLinks(root)];
    if (links.length && (!best || links.length > best.links.length))
      best = { main: m, root, links };
  }
  return best;
}
/** A system's text with a link to page `name` (`slug`.html) added to its
    footer, as withNavLink adds one to its navigation; null when it has no
    footer component with links, or one that links there already. */
export function withFooterLink(sysText, { name, slug }) {
  const doc = blankDoc();
  const best = footerOf(sysText, doc);
  return best ? linkIn(sysText, doc, best, { name, slug }) : null;
}
/** Whether the system's footer links to page `slug` already. */
export function footerLinks(sysText, slug) {
  const best = footerOf(sysText, blankDoc());
  return (
    !!best &&
    pageLinks(best.root).some((a) => linkSlug(a.getAttribute('href')) === slug)
  );
}

/** `best` (a component's root and links, navOf or footerOf) with a link to
    page `name`, as withNavLink says; the system's text with it, or null. */
function linkIn(sysText, doc, best, { name, slug }) {
  const { main, root } = best;
  const links = pageLinks(root);
  if (links.some((a) => linkSlug(a.getAttribute('href')) === slug)) return null;
  const named = slug
    ? partLinks(root).find((a) => {
        const to = pageSlug(a.getAttribute('href').trim().slice(1)).replace(
          /-page$/,
          '',
        );
        const words = pageSlug(
          a.textContent.replace(/\s+/g, ' ').trim(),
        ).replace(/-page$/, '');
        return words === slug || to === slug;
      })
    : null;
  if (named) {
    named.setAttribute('href', `${slug}.html`);
    toHome(root);
    return withComponent(sysText, { ...main, markup: root.outerHTML });
  }
  // After the last of the links that sit together (the menu's, not the
  // logo or a button apart from them), as one of them: a menu of list items
  // (each link in an <li>) is the list's, and gets an item of its own.
  const all = [...root.querySelectorAll('a[href]')].filter(
    (a) => links.includes(a) || /^#./.test(a.getAttribute('href').trim()),
  );
  const itemOf = (a) =>
    a.parentElement?.localName === 'li' &&
    a.parentElement.querySelectorAll('a[href]').length === 1
      ? a.parentElement
      : a;
  const groups = new Map();
  for (const a of all) {
    const at = itemOf(a).parentElement;
    groups.set(at, [...(groups.get(at) || []), a]);
  }
  // The biggest; of two as big, the one linking more pages (a footer's
  // Navigation column over its Editions), else the later.
  const pagesIn = (g) => g.filter((a) => links.includes(a)).length;
  const lastLink =
    [...groups.values()]
      .reduce(
        (m, g) =>
          g.length > m.length ||
          (g.length === m.length && pagesIn(g) >= pagesIn(m))
            ? g
            : m,
        [],
      )
      .at(-1) || all.at(-1);
  if (!lastLink) return null;
  const last = itemOf(lastLink);
  const item = last.cloneNode(true);
  const link = last === lastLink ? item : item.querySelector('a[href]');
  link.setAttribute('href', `${slug || 'index'}.html`);
  link.removeAttribute('aria-current');
  // Its text: the page's name, in the link's innermost text.
  const leaf =
    [link, ...link.querySelectorAll('*')]
      .reverse()
      .find((e) =>
        [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()),
      ) || link;
  leaf.textContent = name;
  const parts = [...root.querySelectorAll(`[${PART}]`)].map(
    (e) => Number(/^p(\d+)$/.exec(e.getAttribute(PART))?.[1]) || 0,
  );
  if (link.hasAttribute(PART) || parts.length)
    link.setAttribute(PART, `p${Math.max(0, ...parts) + 1}`);
  last.after(item);
  // The whitespace between links, as theirs.
  const gap =
    last.previousSibling?.nodeType === 3
      ? last.previousSibling.textContent
      : null;
  if (gap != null) last.after(doc.createTextNode(gap));
  toHome(root);
  return withComponent(sysText, { ...main, markup: root.outerHTML });
}

/** A system's text with its footer's links to parts of a page going to
    them on the home page (index.html#philosophy), as its navigation's do
    once the site has another page (withNavLink): a footer is on every
    page, and the sections were the home page's. Null when it has none. */
export function withFooterHome(sysText) {
  const best = footerOf(sysText, blankDoc());
  return best && toHome(best.root)
    ? withComponent(sysText, { ...best.main, markup: best.root.outerHTML })
    : null;
}

/** The places on page `text` a link can go to (#early-access): its
    elements' ids and names. */
export const placesOf = (text) =>
  new Set(
    [...docOf(text).querySelectorAll('[id],[name]')]
      .flatMap((e) => [e.getAttribute('id'), e.getAttribute('name')])
      .filter(Boolean),
  );

/** `text` (a page made new for a site) with its own links to parts of a
    page it doesn't have going to them on the home page, where they are
    (`home`: placesOf the home page): #early-access becomes
    index.html#early-access, as the navigation's links do. Links in its
    components' instances are their mains' (withNavLink, withFooterHome).
    The same text when there are none. */
export function homeLinks(text, home) {
  const s = String(text || '');
  if (!home?.size || !/<a\b[^>]*\bhref\s*=\s*["']?#./i.test(s)) return s;
  const doc = docOf(s);
  const here = placesOf(s);
  let changed = false;
  for (const a of partLinks(doc.body)) {
    if (a.closest(`[${COMPONENT}]`)) continue;
    const href = a.getAttribute('href').trim();
    let id = href.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      /* as written */
    }
    if (/^[/!]/.test(id) || id === 'top' || here.has(id) || !home.has(id))
      continue;
    a.setAttribute('href', `index.html${href}`);
    changed = true;
  }
  return changed ? written(s, doc) : s;
}

/** `text` (a new page) with its site's navigation first in its body and
    its footer last, as instances of the system's (`sysText`) components,
    when the system has them and the page doesn't use them yet; their CSS
    and hash come with the page brought into step (syncPage), as for any
    instance. The same text when there's nothing to add. */
export function withSiteChrome(text, sysText) {
  const s = String(text || '');
  if (!sysText) return s;
  const scratch = blankDoc();
  const nav = navOf(sysText, scratch);
  const footer = componentsOf(sysText).find((m) => {
    if (m.key === nav?.main.key) return false;
    const box = scratch.createElement('div');
    box.innerHTML = m.markup;
    const root = box.firstElementChild;
    return !!root && isFooter(m, root);
  });
  if (!nav && !footer) return s;
  const doc = docOf(s);
  const uses = (m) => !!doc.body.querySelector(`[${COMPONENT}="${m.key}"]`);
  const add = (m, first) => {
    const box = doc.createElement('div');
    box.innerHTML = m.markup.trim();
    const el = box.firstElementChild;
    if (!el) return false;
    // Which page is the current one is each page's own (currentLinks).
    for (const a of [el, ...el.querySelectorAll('[aria-current]')])
      a.removeAttribute('aria-current');
    if (first) doc.body.insertBefore(el, doc.body.firstChild);
    else doc.body.appendChild(el);
    doc.body.insertBefore(
      doc.createTextNode('\n'),
      first ? el.nextSibling : el,
    );
    return true;
  };
  let changed = false;
  if (nav && !uses(nav.main)) changed = add(nav.main, true) || changed;
  if (footer && !uses(footer)) changed = add(footer, false) || changed;
  return changed ? written(s, doc) : s;
}

/** Whether a page still has parts for splitSite to take apart. */
export const hasSiteParts = (text) =>
  /<(script|style)\b[^>]*\bdata-fil-(data|css)\b/i.test(String(text || ''));

/** The tokens block of `page` naming system node `node` (data-system), so
    the page takes the system's tokens from now on. */
export const nameSystem = (page, node) =>
  String(page).replace(
    /<style\b([^>]*\bdata-fil-tokens\b)(?![^>]*data-system)([^>]*)>/i,
    `<style$1$2 data-system="${node}">`,
  );

/** What an edit run (the agent's, a steer) changed in its page's parts,
    put into them, so bringing the page in step with them afterwards keeps
    the edit instead of undoing it. `source` is the page the run started
    from and `text` the page it left. The tokens it changed or added (a
    value or its dark one) go into the design system (`systemText`); what
    it changed in a React app's data goes into the data (`data`: { text,
    kind, name }), value by value, with anything changed there meanwhile
    kept and field types as the data has them. Entries and fields it took
    out go; a collection it took out stays. A collection it added goes in
    only with `adds` (the app's first data, when it's JSON), so data fed
    by several files takes each change in the file it came from. A page
    bound to its data takes the words, pictures and entries the edit
    changed on it (boundEdits).
    { system, data }: each the part's new text, or null when it stays. */
export function editedParts(
  text,
  source,
  { systemText = null, data = null, adds = true } = {},
) {
  const out = { system: null, data: null };
  if (systemText) {
    // A value as written: the same whatever its spacing, quotes or case.
    const said = (t) =>
      [t.value, t.dark ?? '']
        .map((v) =>
          String(v)
            .replace(/\s+/g, ' ')
            .replace(/"/g, "'")
            .trim()
            .toLowerCase(),
        )
        .join('|');
    const was = new Map(tokensOf(source).map((t) => [t.name, said(t)]));
    const cur = tokensOf(systemText);
    const now = new Map(cur.map((t) => [t.name, said(t)]));
    const changed = tokensOf(text).filter(
      (t) => was.get(t.name) !== said(t) && now.get(t.name) !== said(t),
    );
    if (changed.length)
      out.system = withGuide(systemText, mergeTokens(cur, changed));
  }
  const after = data?.text && isReactText(text) ? dataOf(text) : null;
  const before = after && dataOf(source);
  if (after && JSON.stringify(after) !== JSON.stringify(before ?? {})) {
    try {
      const theirs = readData(data.text, data.kind || 'json', data.name);
      const own = new Map(theirs.collections.map((c) => [c.key, c]));
      // Read as the data reads them, so only values differ.
      const typed = (d) => ({
        ...d,
        collections: d.collections.map((c) => {
          const t = own.get(c.key);
          return t
            ? {
                ...t,
                list: c.list,
                items: c.items,
                fields: c.fields.map(
                  (f) => t.fields.find((x) => x.key === f.key) || f,
                ),
              }
            : c;
        }),
      });
      const base = typed(readData(JSON.stringify(before ?? {}), 'json'));
      const mine = typed(readData(JSON.stringify(after), 'json'));
      const merged = new Map(
        mergeData(base, mine, theirs).data.collections.map((c) => [c.key, c]),
      );
      const had = new Set(base.collections.map((c) => c.key));
      // A collection it made is the data's too, when the file can hold more
      // than one; one that came from other data feeding the app stays there.
      // (A SQL table is a list: an entry or a value at the top isn't one.)
      const added =
        adds && theirs.kind === 'json'
          ? [...merged.values()].filter(
              (c) => !own.has(c.key) && !had.has(c.key),
            )
          : [];
      const next = writeData({
        ...theirs,
        collections: [
          ...theirs.collections.map((c) => merged.get(c.key) || c),
          ...added,
        ],
      });
      if (next !== writeData(theirs)) out.data = next;
    } catch {
      /* data that doesn't read keeps what it has */
    }
  } else if (data?.text && !isReactText(text) && bindsData(text))
    out.data = boundEdits(text, source, data);
  return out;
}

/* A page's words and pictures bound to its data (dataBind.js) are written
   into the page as the data has them, so what an edit changed there is
   what the page shows now and didn't before. */
const BINDING = /^data-fil-bind(?:-([\w:-]+))?$/;
const flat = (v) =>
  String(v ?? '')
    .replace(/>\s+</g, '><')
    .replace(/\s+/g, ' ')
    .trim();
/** What `el` shows for its binding to `attr`, as filling it in sets it. */
const shownBy = (el, attr) =>
  attr === 'text'
    ? /^(img|source|video)$/.test(el.localName)
      ? el.getAttribute('src') || ''
      : /^(input|textarea)$/.test(el.localName)
        ? el.getAttribute('value') || ''
        : el.textContent
    : attr === 'html'
      ? el.innerHTML
      : (el.getAttribute(attr) ?? '');
/** The list copy `el` is in (the nearest), or null. */
const copyOf = (el) => {
  for (let e = el; e?.parentElement; e = e.parentElement)
    if (e.parentElement.hasAttribute(EACH)) return e;
  return null;
};
/** Every bound place on page `doc` that the data has (`plain`), by its full
    path (posts.2.title): { attr, value }. A place in a list entry the data
    doesn't have yet isn't one. */
function boundPlaces(doc, plain) {
  const out = new Map();
  for (const el of doc.querySelectorAll('*'))
    for (const a of el.attributes) {
      const m = BINDING.exec(a.name);
      const path = a.value.trim();
      if (!m || !path || path === '.' || path.startsWith('@')) continue;
      const full = fullPath(el, path, plain);
      if (
        full === path &&
        (copyOf(el) || el.ownerDocument.body?.hasAttribute(ENTRY)) &&
        !(path.includes('.') && getPath(plain, path) !== undefined)
      )
        continue;
      if (getPath(plain, full) === undefined || out.has(full)) continue;
      out.set(full, {
        attr: m[1] || 'text',
        value: shownBy(el, m[1] || 'text'),
      });
    }
  return out;
}
/** `data` with `value` at `full`, typed as its field is (a number stays a
    number); the same data when the file doesn't hold it. */
function setTyped(data, full, value) {
  const [key, i, field] = full.split('.');
  const c = data.collections.find((x) => x.key === key);
  const top =
    !c &&
    data.collections.find((x) => x.key === '$top' && key in (x.items[0] || {}));
  if (!c && !top) return data;
  const f = c
    ? c.fields.find((x) => x.key === (c.list ? field : i))
    : top.fields.find((x) => x.key === key);
  return setPath(
    data,
    full,
    f && full.split('.').length === (c?.list ? 3 : 2)
      ? fieldValue(value, f.type)
      : value,
  );
}
/** The top-level lists of page `doc` (data-fil-each on the data's own
    collections, outside any other list), by collection: one each, so a
    collection shown twice is left alone. */
function topLists(doc, plain) {
  const by = new Map();
  for (const list of doc.querySelectorAll(`[${EACH}]`)) {
    const key = list.getAttribute(EACH).trim();
    if (
      copyOf(list) ||
      !Array.isArray(getPath(plain, key)) ||
      key.includes('.')
    )
      continue;
    by.set(key, by.has(key) ? null : list);
  }
  return by;
}
/** The data an edit of a bound HTML page changed, put into its data file
    (editedParts' `data`), so filling the page in again keeps the edit:
    each bound value it changed, typed as its field is; in a list showing
    every entry, entries in the order it left them and those it took out
    gone; entries it added (a copy with no place of its own) at the end.
    What changed in the data meanwhile stays. The file's new text, or null. */
function boundEdits(text, source, data) {
  let theirs;
  try {
    theirs = readData(data.text, data.kind || 'json', data.name);
  } catch {
    return null;
  }
  const plain = plainOf(theirs);
  const after = docOf(text),
    before = docOf(source);
  const was = boundPlaces(before, plain);
  let next = theirs;
  for (const [full, v] of boundPlaces(after, plain)) {
    const b = was.get(full);
    if (!b || flat(b.value) === flat(v.value)) continue;
    const cur = getPath(plain, full);
    // Rich text from Markdown goes back as Markdown.
    const value =
      v.attr === 'html'
        ? looksMarkdown(String(cur ?? ''))
          ? htmlMarkdown(v.value)
          : cleanHtml(v.value)
        : v.value;
    if (flat(value) !== flat(cur)) next = setTyped(next, full, value);
  }
  const lists = topLists(after, plain);
  const listsBefore = topLists(before, plain);
  for (const [key, list] of lists) {
    const c = next.collections.find((x) => x.key === key && x.list);
    const old = listsBefore.get(key);
    if (!c || !list || !old) continue;
    const n = c.items.length;
    const seen = new Set();
    const order = [];
    const fresh = [];
    for (const copy of list.children) {
      if (copy.hasAttribute('hidden')) continue;
      const i = Number(copy.getAttribute(ITEM));
      if (
        copy.hasAttribute(ITEM) &&
        Number.isInteger(i) &&
        i >= 0 &&
        i < n &&
        !seen.has(i)
      ) {
        seen.add(i);
        order.push(i);
        continue;
      }
      // A copy the edit added: an entry of its own, from what it binds.
      const entry = {};
      for (const el of [copy, ...copy.querySelectorAll('*')])
        for (const a of el.attributes) {
          const m = BINDING.exec(a.name);
          const path = a.value.trim();
          if (
            !m ||
            !path ||
            path.includes('.') ||
            path.startsWith('@') ||
            path in entry ||
            copyOf(el) !== copy
          )
            continue;
          const f = c.fields.find((x) => x.key === path);
          entry[path] = f
            ? fieldValue(shownBy(el, m[1] || 'text'), f.type)
            : shownBy(el, m[1] || 'text');
        }
      if (Object.keys(entry).length) fresh.push(entry);
    }
    let items = c.items;
    // A list showing every entry is the collection: its order, and what it
    // left out goes. One showing some (a limit, a filter) only adds.
    const all =
      !list.hasAttribute('data-fil-limit') &&
      !list.hasAttribute('data-fil-where') &&
      !old.hasAttribute('data-fil-limit') &&
      !old.hasAttribute('data-fil-where');
    const shown = [...old.children].filter(
      (k) => !k.hasAttribute('hidden') && k.hasAttribute(ITEM),
    ).length;
    if (
      all &&
      shown === n &&
      order.length &&
      (order.length < n || order.some((v, k) => v !== k))
    )
      items = order.map((i) => items[i]);
    if (fresh.length) {
      const taken = new Set(items.map((x) => String(x?.slug ?? '')));
      const slugs =
        c.fields.some((f) => f.key === 'slug') ||
        items.some((x) => x && 'slug' in x);
      const name = nameFieldOf(c.fields);
      items = [
        ...items,
        ...fresh.map((e) => {
          if (!slugs || e.slug) return e;
          const slug = uniqueSlug(slugOf(name && e[name]) || 'entry', taken);
          taken.add(slug);
          return { slug, ...e };
        }),
      ];
    }
    if (items !== c.items)
      next = {
        ...next,
        collections: next.collections.map((x) =>
          x === c ? { ...c, items } : x,
        ),
      };
  }
  const t = writeData(next);
  return t !== writeData(theirs) ? t : null;
}
