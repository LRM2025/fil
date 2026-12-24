import { useEffect } from 'react';
import { RELAY_SCRIPT } from './pointerRelay.js';
import { PREVIEW_FORMS } from './siteForms.js';

/* Links in a page shown in a preview frame never take the frame away from
   the page: a link to a place on the page scrolls there, a form that would
   send the page somewhere stays, and any other link goes to the studio,
   which opens another page of the site in its place (about.html, /pricing)
   or another site in a new tab. A preview's frame has an opaque origin and
   its address is the studio's, so followed as they are, a relative link
   loaded the studio into the frame and another site's was refused. */

// Runs in the page's frame, first in its head.
function guard() {
  const post = (href) => parent.postMessage({ filPreview: 'link', href }, '*');
  addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0) return;
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (/^\s*javascript:/i.test(href)) return;
    e.preventDefault();
    // An app's own routes (#/about): followed in the frame, the one way
    // that keeps its page (a link there would load the studio's address).
    if (/^#[/!]/.test(href)) {
      location.hash = href;
      return;
    }
    if (href.charAt(0) === '#') {
      let id = href.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch (err) {}
      const to =
        id &&
        (document.getElementById(id) || document.getElementsByName(id)[0]);
      if (to) to.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else if (!id || id === 'top') scrollTo({ top: 0, behavior: 'smooth' });
      // A place the page doesn't have: the studio says so.
      else parent.postMessage({ filPreview: 'link', href, missing: true }, '*');
      return;
    }
    post(href);
  });
  addEventListener('submit', (e) => {
    if (!e.defaultPrevented) e.preventDefault();
  });
  // The studio sends the app to one of its pages (#about that is #/about),
  // or a page to a part of it (#pricing, from a link to this page there).
  addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== parent || !d) return;
    if (d.filPreview !== 'go' || typeof d.hash !== 'string') return;
    if (/^#[/!]/.test(d.hash)) location.hash = d.hash;
    else if (/^#./.test(d.hash)) {
      let id = d.hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch (err) {}
      const to =
        document.getElementById(id) || document.getElementsByName(id)[0];
      if (to)
        to.scrollIntoView({
          behavior: d.jump ? 'auto' : 'smooth',
          block: 'start',
        });
    }
  });
}
// With the pointer passed up to the studio while it records this tab
// (pointerRelay.js), and forms that send to Fil answering as if they had,
// sending nothing (siteForms.js).
const GUARD =
  `<script data-fil-guard>(${guard.toString()})();</script>` +
  RELAY_SCRIPT +
  PREVIEW_FORMS;

/** `html` with the link guard first in its head, for a preview frame. */
export function guardLinks(html) {
  const s = String(html || '');
  const head = /<head\b[^>]*>/i.exec(s);
  if (head)
    return (
      s.slice(0, head.index + head[0].length) +
      GUARD +
      s.slice(head.index + head[0].length)
    );
  const doc = /<html\b[^>]*>/i.exec(s);
  if (doc)
    return (
      s.slice(0, doc.index + doc[0].length) +
      GUARD +
      s.slice(doc.index + doc[0].length)
    );
  return GUARD + s;
}

/** Whether `href` is another site's (or an email or phone link): it opens
    in a new tab. */
export const isExternal = (href) =>
  /^(https?:)?\/\//i.test(href) || /^(mailto|tel|sms):/i.test(href);

/** The page a link names, as a slug: about.html, /about, ./about/ and
    about#team are all "about"; index.html and / are "". Null for another
    site's. */
export function linkSlug(href) {
  const h = String(href || '').trim();
  if (!h || isExternal(h) || /^[a-z][\w+.-]*:/i.test(h)) return null;
  const path = h.split(/[?#]/)[0].replace(/\/+$/, '');
  const last = path.split('/').pop() || '';
  const slug = pageSlug(last.replace(/\.html?$/i, ''));
  return slug === 'index' || slug === 'home' ? '' : slug;
}
/** A page's name as a link names it: "Pricing page" is "pricing-page". */
export const pageSlug = (name) =>
  String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/* ---------- a site's addresses ----------
   Each page of a site is at an address, its slug ("about" is about.html,
   "" the home page's index.html). A page's node may say which page is the
   home page (`home: true`) and where a page lives (`path`, set in its Page
   settings); without them the home page is the one named Home or Index,
   else the first, and the others are at their names' slugs. The studio,
   the canvas and the MCP all read addresses through siteSlug, so a page
   is at the same address everywhere. A page is {id or key, name, home?,
   path?} or a canvas node ({id, name, c: {home, path}}). */

// Names the home page goes by; a link to any of them is a link home.
const HOME_NAMES = ['home', 'index', 'home-page'];
const field = (p, k) => p?.[k] ?? p?.c?.[k];
const idOf = (p) => p?.id ?? p?.key;

/** A path as typed ("/Our menu/", "menu.html") as a page's slug ("our-menu",
    "menu"): one level, lower case, dashes; "" when nothing's left. */
export function cleanPath(v) {
  const s = String(v ?? '')
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.html?$/i, '')
    .replace(/\//g, '-');
  return pageSlug(s);
}

/** The page of `pages` that's the home page: the one marked so, else the
    one named Home or Index, else the first. */
export function homeOf(pages) {
  if (!pages?.length) return null;
  return (
    pages.find((p) => field(p, 'home')) ||
    pages.find((p) => HOME_NAMES.includes(pageSlug(p.name))) ||
    pages[0]
  );
}

/** Where page `p` lives when it isn't the home page: its own path, else
    its name's slug without "page" after it. Never an address a link reads
    as the home page's. */
export function ownSlug(p) {
  const path = cleanPath(field(p, 'path'));
  if (path && !['home', 'index'].includes(path)) return path;
  const s = pageSlug(p?.name).replace(/-page$/, '');
  if (!s) return 'page';
  return s === 'home' || s === 'index' ? `${s}-page` : s;
}

/** Page `p`'s address in its site `pages` (in canvas order): "" for the
    home page, else its own slug. */
export function siteSlug(pages, p) {
  const home = homeOf(pages);
  const same = home === p || (idOf(home) != null && idOf(home) === idOf(p));
  return same ? '' : ownSlug(p);
}

/** Every address a link may name and still open a page of `pages` (as
    pageFor finds them): each page's own, and for a page without a path of
    its own, its name's slugs; "@<collection>" for a collection's detail
    page, whose entries have pages of their own. */
export function siteAddresses(pages) {
  const out = new Set();
  for (const p of pages || []) {
    // A collection's detail page: its entries' pages (products/<slug>), as
    // "@products" (siteFinish.js deadLinks).
    if (p.detail) out.add('@' + p.detail);
    out.add(typeof p.slug === 'string' ? p.slug : siteSlug(pages, p));
    if (cleanPath(field(p, 'path'))) continue;
    const s = pageSlug(p.name);
    for (const v of [
      s,
      pageSlug(String(p.name || '').replace(/&/g, ' ')),
      s.replace(/-page$/, ''),
      s.replace(/^page-/, ''),
    ])
      if (v) out.add(v);
  }
  return out;
}

/** The page in `pages` ({name}, in canvas order) that a link opens: by
    its address (`slug`, when the list says, else siteSlug), else by its
    name's slug, with or without "page" after it; the home page for "". */
export function pageFor(href, pages) {
  const slug = linkSlug(href);
  if (slug == null || !pages?.length) return null;
  const at = (p) => (typeof p.slug === 'string' ? p.slug : siteSlug(pages, p));
  const exact = pages.find((p) => at(p) === slug);
  if (exact) return exact;
  if (slug === '') return homeOf(pages);
  const names = (p) => {
    const s = pageSlug(p.name);
    const bare = pageSlug(String(p.name || '').replace(/&/g, ' '));
    return [s, bare, s.replace(/-page$/, ''), s.replace(/^page-/, '')];
  };
  // By name only for a page that has no path of its own.
  return (
    pages.find(
      (p) => !cleanPath(field(p, 'path')) && names(p).includes(slug),
    ) || null
  );
}

/** Opens a link a preview sent: another site's in a new tab, another page
    of the site with `onPage(href)` (true when it opened one). Returns
    whether something opened. */
export function openLink(href, onPage) {
  if (isExternal(href)) {
    const url = /^\/\//.test(href) ? 'https:' + href : href;
    window.open(url, '_blank', 'noopener');
    return true;
  }
  return !!onPage?.(href);
}

/** Listens to the preview in `frame` (a ref) for its links: see openLink.
    `onMissing(href)` hears of a link that opened nothing: a page of the
    site it doesn't have, or a place on the page (#about) that isn't there. */
export function usePreviewLinks(frame, { onPage, onMissing } = {}) {
  useEffect(() => {
    const heard = (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      if (e.data?.filPreview !== 'link' || typeof e.data.href !== 'string')
        return;
      if (e.data.missing || !openLink(e.data.href, onPage))
        onMissing?.(e.data.href);
    };
    addEventListener('message', heard);
    return () => removeEventListener('message', heard);
  }, [frame, onPage, onMissing]);
}
