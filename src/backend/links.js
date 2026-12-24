/* A link pasted on the canvas brings what it points to: a file comes in as
   if that file were pasted, and a web page as a text reference holding its
   content; Granola's shared notes come as a Markdown file of the notes. The
   browser fetches the link itself when the site allows it, and otherwise
   asks the server to (server/fetchLink.js). */

import { granolaNotes } from './pasteText.js';

// Files a link's name says more about than the type its server sends.
const TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
  glb: 'model/gltf-binary',
  pdf: 'application/pdf',
  md: 'text/markdown',
  markdown: 'text/markdown',
  txt: 'text/plain',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  xml: 'application/xml',
  yaml: 'text/yaml',
  yml: 'text/yaml',
};
const EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'model/gltf-binary': 'glb',
  'application/pdf': 'pdf',
  'text/markdown': 'md',
  'text/csv': 'csv',
  'application/json': 'json',
};
// Types that say nothing about the file.
const VAGUE = /^(|application\/octet-stream|binary\/octet-stream|text\/plain)$/;
// The largest file the browser fetches itself (as large as an upload).
const MAX = 100 * 1024 * 1024;

/** `text` when it's a single web address, else ''. */
export function linkOf(text) {
  const t = String(text || '').trim();
  if (!/^https?:\/\/\S+$/i.test(t) || t.length > 2048) return '';
  try {
    return new URL(t).href;
  } catch {
    return '';
  }
}

/** The address of the file itself for a link to a file's page on GitHub or
    GitLab: a SKILL.md's page links to its raw text. */
export function rawLink(href) {
  const url = new URL(href);
  const gh = /^\/([^/]+)\/([^/]+)\/blob\/(.+)$/.exec(url.pathname);
  if (url.hostname === 'github.com' && gh)
    return `https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${gh[3]}`;
  const gl = /^(\/.+)\/-\/blob\/(.+)$/.exec(url.pathname);
  if (url.hostname === 'gitlab.com' && gl)
    return `https://gitlab.com${gl[1]}/-/raw/${gl[2]}`;
  return href;
}

/** The name and type a fetched link comes in as: the name its server gave,
    else the last part of its address, else its host; and the type its
    name says, when the server's says little. */
export function linkFile({ url, name = '', type = '' }) {
  const u = new URL(url);
  let base = name;
  if (!base) {
    const last = u.pathname.split('/').filter(Boolean).pop() || '';
    try {
      base = decodeURIComponent(last);
    } catch {
      base = last;
    }
  }
  base = base.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ').trim();
  if (!base) base = u.hostname;
  const ext = /\.([a-z0-9]+)$/i.exec(base)?.[1]?.toLowerCase();
  const kind = (type || '').split(';')[0].trim().toLowerCase();
  const sure = VAGUE.test(kind) && TYPES[ext] ? TYPES[ext] : kind;
  if (!ext && EXT[sure]) base += '.' + EXT[sure];
  return { name: base.slice(0, 200), type: sure };
}

/** Fetches `href` in the browser, or through the server when the site
    doesn't allow that, into { body (a Blob), type, name, url, attachment }. */
async function fetchAny(href, workspaceId, api, canvasId) {
  try {
    const r = await fetch(href, {
      credentials: 'omit',
      signal: AbortSignal.timeout(15000),
    });
    if (r.ok && !(Number(r.headers.get('content-length')) > MAX)) {
      const disposition = r.headers.get('content-disposition') || '';
      const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition);
      const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition);
      let name = '';
      try {
        name = star ? decodeURIComponent(star[1]) : plain?.[1] || '';
      } catch {
        name = plain?.[1] || '';
      }
      return {
        body: await r.blob(),
        type: r.headers.get('content-type') || '',
        name,
        url: r.url || href,
        attachment: /^\s*attachment/i.test(disposition),
      };
    }
  } catch {
    // Most sites don't let other sites read them; the server can.
  }
  const got = await api('fetchLink', {
    url: href,
    workspaceId,
    ...(canvasId ? { canvasId } : {}),
  });
  const bytes = Uint8Array.from(atob(got.data), (c) => c.charCodeAt(0));
  return { ...got, body: new Blob([bytes]) };
}

/** An inline style's declarations, [[property, value]] in order (a ";"
    inside brackets or quotes, as in a data: address, stays in its value). */
export function declarations(style) {
  const s = String(style || '');
  const out = [];
  let depth = 0,
    quote = '',
    start = 0;
  for (let i = 0; i <= s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote && s[i - 1] !== '\\') quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (i === s.length || (c === ';' && !depth)) {
      const d = s.slice(start, i);
      start = i + 1;
      const k = d.indexOf(':');
      if (k > 0)
        out.push([d.slice(0, k).trim().toLowerCase(), d.slice(k + 1).trim()]);
    }
  }
  return out;
}

// An entrance's offset: moved, scaled or put in perspective, nothing else.
const OFFSET =
  /^\s*(none|((translate(3d|[xyz])?|scale(3d|[xyz])?|perspective)\([^()]*\)\s*)+)$/i;
// What shows on its own, without text.
const SHOWS = 'img,picture,video,svg,canvas,input,button,textarea,select';
// What's pointed at or pressed: a fade inside one is its hover.
const PRESSED =
  'a,button,label,summary,[role=button],[role=link],[role=menuitem],[role=tab]';

/** Whether inline transform `t` moves or scales what it's on (an offset an
    entrance starts from), not just leave it where it is. */
function moved(t) {
  if (!OFFSET.test(t)) return false;
  for (const [, fn, args] of t.matchAll(/([a-z0-9]+)\(([^()]*)\)/gi)) {
    const n = args
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(parseFloat);
    if (/^translate/i.test(fn) && n.some((x) => x !== 0)) return true;
    if (/^scale/i.test(fn) && n.some((x) => x !== 1)) return true;
  }
  return false;
}

/** What `doc`'s scripts bring in as it loads, shown as it ends up: Motion
    and the like render it at its start, an inline opacity of 0, often with a
    blur and an offset, and a snapshot runs no scripts. Framer marks its
    entrances (data-framer-appear-id, an opacity of 0.001) and hides its
    other states at 0, so on its pages only those show. What's hidden on
    purpose stays so: anything not to be pointed at or invisible, a closed
    menu or dialog, an empty layer, and, without an offset, a fade inside a
    link or button (its hover) or placed over the rest (an overlay). */
export function showEntrances(doc) {
  const framer = !!doc.querySelector(
    '[data-framer-appear-id],meta[name="generator"][content^="Framer"]',
  );
  for (const el of doc.querySelectorAll('[style*="opacity"]')) {
    const list = declarations(el.getAttribute('style'));
    const value = (p) => list.filter(([k]) => k === p).at(-1)?.[1] || '';
    const opacity = parseFloat(value('opacity'));
    if (!(opacity <= 0.01)) continue;
    if (
      /none/i.test(value('pointer-events')) ||
      /hidden|collapse/i.test(value('visibility'))
    )
      continue;
    if (el.closest('[inert],[data-state="closed"],[aria-expanded="false"] + *'))
      continue;
    if (
      !el.textContent.trim() &&
      !el.matches(SHOWS) &&
      !el.querySelector(SHOWS)
    )
      continue;
    const blur = /^(\s*blur\([^()]*\))+\s*$/i;
    const entrance =
      el.hasAttribute('data-framer-appear-id') ||
      opacity > 0 ||
      moved(value('transform')) ||
      (blur.test(value('filter')) &&
        !/blur\(\s*0[a-z]*\s*\)/i.test(value('filter')));
    if (!entrance) {
      if (framer || el.closest(PRESSED)) continue;
      if (
        /absolute|fixed/i.test(value('position')) ||
        /(^|\s)(absolute|fixed)(\s|$)/.test(el.getAttribute('class') || '')
      )
        continue;
    }
    const kept = list.filter(
      ([k, v]) =>
        k !== 'opacity' &&
        !(k === 'filter' && blur.test(v)) &&
        !(k === 'transform' && OFFSET.test(v)),
    );
    if (kept.length)
      el.setAttribute('style', kept.map(([k, v]) => `${k}:${v}`).join(';'));
    else el.removeAttribute('style');
  }
}

/** An intro that covers the page while it loads, as its script would take
    it away: a layer fixed over the whole window, above the page, that lets
    clicks through and has no words in it (kyma.framer.ai's hero was under
    a Framer preloader's). */
export function liftCurtains(doc) {
  for (const el of doc.querySelectorAll('[style*="fixed"]')) {
    const list = declarations(el.getAttribute('style'));
    const value = (p) =>
      (list.filter(([k]) => k === p).at(-1)?.[1] || '').trim();
    if (
      !/^fixed$/i.test(value('position')) ||
      !/^none$/i.test(value('pointer-events'))
    )
      continue;
    if (!(parseFloat(value('z-index')) > 0) || el.textContent.trim()) continue;
    const zero = (p) => /^0(px|%)?$/.test(value(p));
    const all = /^0(px|%)?$/.test(value('inset'));
    const wide =
      /^100(vw|%)$/.test(value('width')) ||
      all ||
      (zero('left') && zero('right'));
    const tall =
      /^100(d|s|l)?(vh|%)$/.test(value('height')) ||
      all ||
      (zero('top') && zero('bottom'));
    if (wide && tall) el.remove();
  }
}

// What a page shows while its scripts draw it, named in a class or an id:
// a spinner, a skeleton, a shimmer (Notion's initial-loading-spinner and
// startup-shimmer).
const LOADING =
  /(^|[\s_-])(spinner|loading|loader|preloader|skeleton|shimmer)([\s_-]|$)/i;
// Fewer of a page's own words than this is next to nothing.
const SHELL_WORDS = 60;

/** Whether page `doc` (parsed, its scripts not run) is only what it shows
    while its scripts draw it: next to nothing of its own (a few words, a
    logo at most) and a spinner or skeleton, a note that it needs
    JavaScript, or an empty root its scripts fill. Notion's public pages
    come so from its server: drawn, they're a picture of the spinner. */
export function loadingShell(doc) {
  const body = doc?.body;
  if (!body) return false;
  const needsScripts = [...body.querySelectorAll('noscript')].some((n) =>
    /javascript/i.test(n.textContent || ''),
  );
  const page = body.cloneNode(true);
  page
    .querySelectorAll('script,style,noscript,template')
    .forEach((n) => n.remove());
  const marked =
    !!page.querySelector('[role="progressbar"],[aria-busy="true"]') ||
    [...page.querySelectorAll('[class],[id]')].some(
      (n) =>
        LOADING.test(n.getAttribute('class') || '') ||
        LOADING.test(n.getAttribute('id') || ''),
    );
  page
    .querySelectorAll('[hidden],[aria-hidden="true"]')
    .forEach((n) => n.remove());
  // Its words, less what a spinner says.
  const words = (page.textContent || '')
    .replace(/\b(loading|please wait)\b[.…]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const shows = page.querySelectorAll('img,picture,video').length;
  if (words.length >= SHELL_WORDS || shows > 1) return false;
  return (
    marked ||
    needsScripts ||
    (!words &&
      !shows &&
      !page.querySelector('svg') &&
      !!doc.querySelector('script'))
  );
}

/** A web page as a snapshot the studio can show without running it: its
    own HTML with a base, so its styles and pictures load from the site, and
    without its scripts, frames, refreshes or security policy, which would
    block those in a frame of the studio's, or an intro covering it
    (liftCurtains). Its files are asked for as a
    page of any site may ask for them (a crossorigin or integrity check
    needs the site's leave, which a frame of the studio's doesn't have, and
    without it the file, often a whole style sheet, is dropped). What it
    shows to browsers without scripts (noscript) is shown, and what its
    scripts would fade in as it loads is shown as it ends up
    (showEntrances). */
export function snapshot(html, url) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const theirs = doc.querySelector('base[href]')?.getAttribute('href');
  let base = url;
  try {
    base = new URL(theirs || url, url).href;
  } catch {
    // Their base is broken: the page's own address stands in.
  }
  // The page and the shadow roots written in it (declarative), which a
  // selector on the page doesn't reach (a template's content, or its
  // children where a parser keeps them there).
  const parts = [doc];
  for (let i = 0; i < parts.length; i++)
    for (const t of parts[i].querySelectorAll('template'))
      parts.push(t, t.content);
  const all = (selector) =>
    parts.flatMap((p) => [...p.querySelectorAll(selector)]);
  all(
    'base,script,iframe,frame,frameset,object,embed,portal,meta[http-equiv],link[rel~="modulepreload"],link[rel~="preload"][as="script"]',
  ).forEach((n) => n.remove());
  // Parsed without scripting, noscript holds elements: show them.
  all('noscript').forEach((n) => n.replaceWith(...n.childNodes));
  for (const el of all('*'))
    for (const { name, value } of [...el.attributes])
      if (
        /^on/i.test(name) ||
        /^\s*javascript:/i.test(value) ||
        /^(crossorigin|integrity)$/i.test(name)
      )
        el.removeAttribute(name);
  liftCurtains(doc);
  showEntrances(doc);
  const b = doc.createElement('base');
  b.setAttribute('href', base);
  doc.head.prepend(b);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

/** `t` as a file's name. */
const safe = (t) =>
  t
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

/** What link `href` brings: { file } for a file, to add as a pasted one is,
    or { web } for a web page: { url, title, text, html, live, framed,
    shell }, its address, title, readable text, a snapshot to show
    (snapshot), whether the site lets itself be shown live in a frame
    (framed: the same, null when it isn't known), and whether it's only a
    loading screen (loadingShell). It's the page as its server sends it,
    its scripts not run. `htmlText` turns a page into text
    (src/backend/docs.js). `canvasId` names the canvas it's for. */
export async function fileFromLink(
  href,
  { workspaceId, canvasId, api, htmlText },
) {
  const got = await fetchAny(rawLink(href), workspaceId, api, canvasId);
  const { name, type } = linkFile(got);
  if (type !== 'text/html' || got.attachment)
    return { file: new File([got.body], name, { type }) };
  const html = await got.body.text();
  // Granola draws its notes in the browser; they come from the page's data.
  const notes =
    /(^|\.)granola\.ai$/i.test(new URL(got.url).hostname) && granolaNotes(html);
  if (notes)
    return {
      file: new File([notes.markdown], `${safe(notes.title)}.md`, {
        type: 'text/markdown',
      }),
    };
  return { web: webOf(html, got, htmlText) };
}

/** What a page's `html`, fetched as `got` (fetchAny's reply), brings as a
    web page. */
function webOf(html, got, htmlText) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Asked before its menus go: a loading screen is all some pages send.
  const shell = loadingShell(doc);
  const title = safe(
    doc.title.replace(/\s+/g, ' ').trim() || new URL(got.url).hostname,
  );
  // Its text for prompts: the page's own content, without its menus,
  // banners and footer.
  doc
    .querySelectorAll(
      'nav,header,footer,aside,form,dialog,template,style,script,noscript,[role=navigation],[role=banner],[role=contentinfo],[role=search],[aria-hidden=true],[hidden]',
    )
    .forEach((n) => n.remove());
  const main = doc.querySelector('main,[role=main],article') || doc.body || doc;
  return {
    url: got.url,
    title,
    text: `${got.url}\n\n${htmlText(`<title>${doc.querySelector('title')?.innerHTML || ''}</title>${main.innerHTML || ''}`)}`,
    html: snapshot(html, got.url),
    live: !!got.frameable,
    // Whether it's only the loading screen its scripts draw the page over
    // (loadingShell): no picture of it is the page.
    shell,
    // Whether its site lets other sites frame it, as far as is known
    // (null: read by the browser, which can't see what it says).
    framed: typeof got.frameable === 'boolean' ? got.frameable : null,
  };
}
