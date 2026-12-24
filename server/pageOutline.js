import { DOMParser } from 'linkedom';
import { wholeDocument } from './siteDom.js';
import { isReactText, modulesOf, dataOf } from '../src/backend/reactApp.js';
import { isSystemText, SYSTEM_MIME } from '../src/backend/designSystem.js';
import { DATA_MIMES } from '../src/backend/siteData.js';

/* What the pre-run review (server/review.js) reads of a page it's asked to
   change: an outline, not the file. Its title, its look in a line, then
   its headings and visible words in order, with what each picture, figure
   and drawing shows (an image's alt, a role="img" label, an SVG's title or
   the comment naming it, the comments naming a Three.js or canvas scene in
   its code), so a rewrite of "make this an explainer for a camera" knows
   the page has drawings of Linear's slabs to replace, and "keep the copy"
   knows what the copy is. Cut to `max` characters, headings and pictures
   kept before words. It names the page's parts (a section, the header) as
   they come, says words the page repeats right after themselves once, and
   gives a Framer page as it shows on a wide screen, not once for each
   screen size. A page pasted from the web is made again from a longer one,
   with each picture's address (server/pastedPages.js). */

export const OUTLINE_MAX = 6000;
// A line of copy as the outline gives it, and shorter when the page is long.
const LINE_MAX = 220;
const SHORT_LINE = 90;

const squash = (s) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** A picture's file name, when it says something: not a site builder's
    hash (Framer's "b8GYCtlRdaH9wVoJQGeXmk0HM5k.jpg") nor written-in data. */
const fileOf = (src) => {
  if (/^\s*data:/i.test(src)) return '';
  const file = squash(String(src).split(/[?#]/)[0].split('/').pop());
  return /^[A-Za-z0-9_-]{16,}\.\w+$/.test(file) &&
    !/[a-z]{3,}[-_][a-z]{3,}/i.test(file)
    ? ''
    : file;
};
const SKIP = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'HEAD',
  'META',
  'LINK',
  'TITLE',
]);
// The parts of a page the outline names as they begin.
const PARTS = {
  SECTION: 'Section',
  HEADER: 'Header',
  FOOTER: 'Footer',
  NAV: 'Navigation',
};
const INLINE = new Set([
  'A',
  'ABBR',
  'B',
  'BDI',
  'BDO',
  'CITE',
  'CODE',
  'DATA',
  'DFN',
  'EM',
  'I',
  'KBD',
  'LABEL',
  'MARK',
  'Q',
  'S',
  'SAMP',
  'SMALL',
  'SPAN',
  'STRONG',
  'SUB',
  'SUP',
  'TIME',
  'U',
  'VAR',
  'BUTTON',
  'OUTPUT',
  'BR',
  'WBR',
]);
// Comments in a scene's code that say what it draws, read first.
const SCENE_WORDS =
  /\b(scene|fig(ure)?|hero|section|illustration|drawing|draws?|model|mesh|logo|emblem|character|creature|background|sky|terrain|object|product|icon|shape|card|camera|lens|map|globe|head|book)\b/i;

/** The page's look in a line: its fonts and its most used colours. */
function lookOf(css) {
  const fonts = [];
  for (const m of css.matchAll(
    /(?:font-family|--font[\w-]*)\s*:\s*([^;}{]+)/gi,
  ))
    for (const f of m[1].split(',')) {
      const name = f.trim().replace(/^['"]|['"]$/g, '');
      if (
        name &&
        !/^(var\(|inherit|initial|sans-serif|serif|monospace|system-ui|-apple-system|ui-|BlinkMacSystemFont)/i.test(
          name,
        ) &&
        !fonts.includes(name)
      )
        fonts.push(name);
    }
  const count = new Map();
  // Written as hex or rgb(); a see-through rgba() isn't a colour the page
  // shows as such.
  for (const m of css.matchAll(
    /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b|rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)/gi,
  )) {
    if (m[4] != null && +m[4] < (m[5] ? 100 : 1)) continue;
    const c =
      m[1] != null
        ? `#${[m[1], m[2], m[3]].map((n) => Math.min(255, +n).toString(16).padStart(2, '0')).join('')}`
        : m[0].toLowerCase();
    count.set(c, (count.get(c) || 0) + 1);
  }
  const colours = [...count]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([c]) => c);
  const parts = [
    fonts.length && `fonts ${fonts.slice(0, 4).join(', ')}`,
    colours.length && `colours ${colours.join(', ')}`,
  ].filter(Boolean);
  return parts.length ? `Look: ${parts.join('; ')}` : '';
}

/** The comments in `code` (a script, a module) that name what it draws,
    the ones that sound like it first, in order. */
function sceneNotes(code, most = 14) {
  const all = [];
  for (const m of String(code).matchAll(
    /\/\*([\s\S]*?)\*\/|(?:^|[^:\\])\/\/([^\n]*)/g,
  )) {
    const s = squash(
      (m[1] ?? m[2] ?? '')
        .replace(/^[*=\-\s]+|[*=\-\s]+$/g, '')
        .replace(/\n\s*\*/g, ' '),
    );
    if (
      s.length < 8 ||
      s.length > 160 ||
      !/[a-z]{3}/i.test(s) ||
      /^(eslint|@ts-|prettier|https?:)/i.test(s)
    )
      continue;
    if (!all.includes(s)) all.push(s);
  }
  const named = all.filter((s) => SCENE_WORDS.test(s));
  return [...named, ...all.filter((s) => !named.includes(s))]
    .slice(0, most)
    .sort((a, b) => all.indexOf(a) - all.indexOf(b));
}

/** What a picture-like element shows, as the page says; with `at`, a
    picture's address too (where it has one on the web). */
function shows(el, before, at) {
  const tag = el.tagName;
  const label = squash(
    el.getAttribute('aria-label') ||
      el.getAttribute('alt') ||
      el.getAttribute('title'),
  );
  if (tag === 'IMG') {
    const src = el.getAttribute('src') || '';
    const link = at?.(src);
    if (link) return `[Picture: ${label || 'no description'} — ${link}]`;
    const file = fileOf(src);
    return `[Picture: ${label || (file ? `no description (${cut(file, 60)})` : 'no description')}]`;
  }
  if (tag === 'SVG') {
    const own = squash(
      el.querySelector?.('title')?.textContent ||
        el.querySelector?.('desc')?.textContent,
    );
    const words = squash(
      [...(el.querySelectorAll?.('text') || [])]
        .map((t) => t.textContent)
        .join(' · '),
    );
    const name = label || own || before;
    // Small unnamed icons say little; a named one, or one with words, does.
    if (!name && !words) return '';
    return `[Drawing (SVG): ${name || 'unnamed'}${words ? `; its words: ${cut(words, 120)}` : ''}]`;
  }
  if (tag === 'CANVAS')
    return `[Canvas drawing: ${label || before || 'drawn by the page’s script'}]`;
  if (tag === 'VIDEO')
    return `[Video: ${label || squash((el.getAttribute('src') || '').split('/').pop()) || 'no description'}]`;
  if (tag === 'IFRAME')
    return `[Embedded frame: ${label || squash(el.getAttribute('src'))}]`;
  // Anything else labelled as an image is a figure its code draws.
  return `[Drawing: ${label || 'no description'}]`;
}

/** A live drawing's line: what drew it, whether it moves, what it shows. */
const liveLine = (el) => {
  const about = squash(el.getAttribute('data-fil-live-about'));
  return `[Live: ${cut(squash(el.getAttribute('data-fil-live')), 80)}${el.hasAttribute('data-fil-live-moving') ? ', moving' : ''}${about ? ` — ${cut(about, 500)}` : ''}]`;
};
/** What a page `text`'s scripts drew live (written on the stills that took
    their places): each { engine, about, moving,
    shader }, at most `most`. */
export function liveParts(text, most = 4) {
  const s = String(text ?? '');
  if (!s.includes('data-fil-live')) return [];
  const doc = new DOMParser().parseFromString(wholeDocument(s), 'text/html');
  return [...doc.querySelectorAll('[data-fil-live]')]
    .slice(0, most)
    .map((el) => ({
      engine: cut(squash(el.getAttribute('data-fil-live')), 80),
      about: cut(squash(el.getAttribute('data-fil-live-about')), 800),
      moving: el.hasAttribute('data-fil-live-moving'),
      shader: String(el.getAttribute('data-fil-live-shader') || '').slice(
        0,
        8000,
      ),
    }));
}

/** An HTML page's lines: its parts, headings, words and pictures in
    order, each { text, keep } (keep: a part, a heading or a picture, kept
    when cut); `at` gives pictures' addresses (shows). */
function htmlLines(doc, at) {
  const lines = [];
  const seenBg = new Set();
  let buffer = '';
  const flush = () => {
    const s = squash(buffer);
    buffer = '';
    if (s && /[\p{L}\p{N}]/u.test(s)) lines.push({ text: s, keep: false });
  };
  const walk = (node) => {
    let comment = '';
    for (const child of node.childNodes || []) {
      if (child.nodeType === 8) {
        const s = squash(child.textContent);
        comment = s.length >= 3 && s.length <= 100 ? s : '';
        continue;
      }
      if (child.nodeType === 3) {
        // As it reads: a word split into letters (an animated title) stays
        // one word.
        buffer += child.textContent;
        continue;
      }
      if (child.nodeType !== 1) continue;
      const tag = child.tagName.toUpperCase();
      const before = comment;
      comment = '';
      if (SKIP.has(tag)) continue;
      if (child.getAttribute('hidden') != null) continue;
      // What the page's scripts drew live, kept as a still with what drew
      // it: said as live, with what it shows.
      if (child.getAttribute('data-fil-live')) {
        flush();
        lines.push({ text: liveLine(child), keep: true });
        continue;
      }
      const role = child.getAttribute('role');
      if (
        ['IMG', 'SVG', 'CANVAS', 'VIDEO', 'IFRAME', 'PICTURE'].includes(tag) ||
        role === 'img'
      ) {
        if (tag === 'PICTURE') {
          const img = child.querySelector?.('img');
          if (img) {
            flush();
            lines.push({ text: shows(img, before, at), keep: true });
          }
          continue;
        }
        const s = shows(child, before, at);
        // An unnamed icon says nothing.
        if (s) {
          flush();
          lines.push({ text: s, keep: true });
        }
        continue;
      }
      const heading = /^H([1-6])$/.exec(tag);
      if (heading) {
        flush();
        const s = squash(child.textContent);
        if (s)
          lines.push({ text: `${'#'.repeat(+heading[1])} ${s}`, keep: true });
        // A heading's own pictures (rare) still show.
        for (const el of child.querySelectorAll?.('img,[role="img"]') || [])
          lines.push({ text: shows(el, '', at), keep: true });
        continue;
      }
      if (PARTS[tag]) {
        flush();
        const name = squash(
          child.getAttribute('data-framer-name') ||
            child.getAttribute('aria-label') ||
            child.getAttribute('id'),
        );
        lines.push({
          text: `[${PARTS[tag]}${name ? `: ${cut(name, 60)}` : ''}]`,
          keep: true,
          part: true,
        });
        walk(child);
        flush();
        continue;
      }
      // A background picture, said once: a texture the page repeats isn't
      // news each time, and one written in as data (an inline SVG) is decoration.
      let bg = /background(?:-image)?\s*:[^;]*url\(\s*['"]?([^'")]+)/i.exec(
        child.getAttribute('style') || '',
      );
      if (bg && (/^\s*data:/i.test(bg[1]) || seenBg.has(bg[1]))) bg = null;
      if (bg) seenBg.add(bg[1]);
      if (INLINE.has(tag)) {
        if (tag === 'BR') buffer += ' ';
        if (bg)
          buffer += ` [background picture${fileOf(bg[1]) ? `: ${fileOf(bg[1])}` : ''}] `;
        walk(child);
        continue;
      }
      flush();
      if (bg) {
        const said = at?.(bg[1]) || cut(fileOf(bg[1]), 60);
        lines.push({
          text: `[Background picture${said ? `: ${said}` : ''}]`,
          keep: true,
        });
      }
      walk(child);
      flush();
    }
  };
  walk(doc.body || doc);
  flush();
  // A part with nothing in it says nothing; words the page repeats right
  // after themselves (drawn twice, one over the other) are said once, and
  // pictures that read alike in a row are counted.
  const out = [];
  const words = (t) => t.replace(/^#+ /, '');
  lines.forEach((l, i) => {
    if (l.part && (!lines[i + 1] || lines[i + 1].part)) return;
    const last = out.at(-1);
    if (!last || l.part || words(l.text) !== words(last.base))
      return out.push({ ...l, base: l.text, n: 1 });
    if (l.text.startsWith('[')) last.text = `${l.text} ×${++last.n}`;
  });
  return out;
}

/** `doc` as it shows on a wide screen: a Framer page draws a section once
    for each screen size, and its data-framer-breakpoint-css hides the
    copies each size doesn't show, so those hidden at the widest go. */
function widestOnly(doc) {
  const css =
    doc.querySelector('style[data-framer-breakpoint-css]')?.textContent || '';
  const hidden = new Set();
  for (const m of css.matchAll(
    /@media\s*([^{]*)\{\s*\.([\w-]+)\s*\{\s*display\s*:\s*none[^}]*\}\s*\}/gi,
  ))
    if (/min-width/i.test(m[1]) && !/max-width/i.test(m[1])) hidden.add(m[2]);
  if (hidden.size)
    for (const el of doc.querySelectorAll(
      [...hidden].map((c) => `.${c}`).join(','),
    ))
      el.remove();
}

/** A React app's lines: the words its components write, what its
    pictures show, and its data's text. */
function reactLines(text) {
  const lines = [];
  const seen = new Set();
  const add = (s, keep = false) => {
    s = squash(s);
    if (!s || seen.has(s) || !/[\p{L}\p{N}]/u.test(s)) return;
    seen.add(s);
    lines.push({ text: s, keep });
  };
  // A class list or a path is code, not words.
  const codeLike = (s) =>
    /^[\w:\-/[\].#%!@=]+( [\w:\-/[\].#%!@=]+)*$/.test(s) &&
    (/[-/[\]:]/.test(s) || /^[a-z]+([A-Z][a-z]*)*$/.test(s)) &&
    s === s.toLowerCase();
  for (const m of modulesOf(text)) {
    if (m.style) continue;
    lines.push({ text: `(${m.path})`, keep: true });
    const code = m.code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
    for (const a of code.matchAll(
      /\b(?:alt|aria-label|title)\s*=\s*["']([^"']{3,})["']/g,
    ))
      add(`[Picture: ${a[1]}]`, true);
    for (const h of code.matchAll(/<h([1-6])\b[^>]*>([^<{]+)</g))
      add(`${'#'.repeat(+h[1])} ${h[2]}`, true);
    for (const t of code.matchAll(/>([^<>{}]*[\p{L}][^<>{}]*)</gu))
      if (!/[=;()]/.test(t[1])) add(t[1]);
    for (const s of code.matchAll(/(["'`])((?:(?!\1)[^\\\n$]){2,160})\1/g)) {
      const v = squash(s[2]);
      if (
        v.length > 1 &&
        /\p{L}/u.test(v) &&
        !codeLike(v) &&
        !/^(\.{0,2}\/|https?:|#[0-9a-f]{3,8}$|react|@)/i.test(v) &&
        !/[{};=]/.test(v)
      )
        add(v);
    }
    for (const n of sceneNotes(m.code, 6))
      if (SCENE_WORDS.test(n)) add(`[Scene note: ${n}]`, true);
  }
  const data = dataOf(text);
  if (data) {
    const words = [];
    const visit = (v) => {
      if (typeof v === 'string') {
        if (/\p{L}/u.test(v) && !/^(https?:|facet:|#[0-9a-f]{3,8}$)/i.test(v))
          words.push(squash(v));
      } else if (v && typeof v === 'object') Object.values(v).forEach(visit);
    };
    visit(data);
    for (const w of words) add(w);
  }
  return lines;
}

/** Lines cut to fit `max`: headings and pictures stay whole, words are
    shortened (to `lineMax`, then shorter), then dropped from the end, and
    then anything from the end, with a note of how many lines were left
    out. */
function fit(head, lines, tail, max, lineMax = LINE_MAX) {
  const fixed = [...head, ...tail].join('\n').length;
  let list = lines.map((l) => ({ ...l, text: cut(l.text, lineMax) }));
  // Each line's length with its line break.
  const total = (ls) => ls.reduce((n, l) => n + l.text.length + 1, fixed);
  if (total(list) > max)
    list = list.map((l) =>
      l.keep ? l : { ...l, text: cut(l.text, SHORT_LINE) },
    );
  let size = total(list);
  if (size > max) {
    // Room for the note.
    const room = max - 40;
    const out = new Set();
    for (let i = list.length - 1; size > room && i >= 0; i--)
      if (!list[i].keep) {
        out.add(i);
        size -= list[i].text.length + 1;
      }
    list = list.filter((_, i) => !out.has(i));
    while (size > room && list.length) size -= list.pop().text.length + 1;
  }
  const dropped = lines.length - list.length;
  return [
    ...head,
    ...list.map((l) => l.text),
    ...(dropped
      ? [`(… ${dropped} more line${dropped > 1 ? 's' : ''} not shown)`]
      : []),
    ...tail,
  ]
    .join('\n')
    .slice(0, max);
}

/** An outline of a page or app file (`text`, of `mime`) for the review,
    at most `max` characters, each line of words at most `lineMax`; with
    `links`, each of an HTML page's pictures with its address on the web
    (resolved by its <base>). */
export function pageOutline(
  text,
  {
    mime = 'text/html',
    max = OUTLINE_MAX,
    links = false,
    lineMax = LINE_MAX,
  } = {},
) {
  // Pictures and fonts written into the file as data say nothing here, and
  // a page can hold megabytes of them.
  const s = String(text ?? '')
    .replace(/<style\b[^>]*data-fil-fonts[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/(data:[\w/+.-]+(?:;[\w=-]+)*,)[^"')\s]{256,}/g, '$1');
  if (mime === SYSTEM_MIME || isSystemText(s))
    return 'A design system (the colours, type and components of a site’s pages).';
  if (Object.values(DATA_MIMES).includes(mime))
    return `Site data:\n${s.slice(0, Math.min(max, 1200))}`;
  // Words (an article, a skill, plain text, a post or a plan) as written.
  if (!/^\s*</.test(s)) return cut(s.trim(), max);
  if (isReactText(s)) {
    const title = squash(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(s)?.[1]);
    const css =
      modulesOf(s)
        .filter((m) => m.style)
        .map((m) => m.code)
        .join('\n') +
      (/<style\b[^>]*data-fil-tokens[^>]*>([\s\S]*?)<\/style>/i.exec(s)?.[1] ||
        '');
    const head = [
      `A React app${title ? `: ${title}` : ''}`,
      lookOf(css),
    ].filter(Boolean);
    return fit(head, reactLines(s), [], max);
  }
  const doc = new DOMParser().parseFromString(wholeDocument(s), 'text/html');
  widestOnly(doc);
  const base = doc.querySelector('base[href]')?.getAttribute('href');
  const at = links
    ? (src) => {
        try {
          const u = new URL(String(src).trim(), base || undefined);
          return /^https?:$/.test(u.protocol) ? u.href : '';
        } catch {
          return '';
        }
      }
    : null;
  const title = squash(doc.querySelector('title')?.textContent);
  // Its rules and inline styles, without the pictures written into them
  // (an SVG mask's colours aren't the page's).
  const css = (
    [...doc.querySelectorAll('style')].map((x) => x.textContent).join('\n') +
    [...doc.querySelectorAll('[style]')]
      .map((x) => x.getAttribute('style'))
      .join(';')
  ).replace(/url\(\s*(["'])data:(?:\\.|(?!\1)[^\\])*\1\s*\)/g, 'url()');
  const scripts = [...doc.querySelectorAll('script')]
    .filter(
      (x) =>
        !/json|fil-data|fil-packages/i.test(
          `${x.getAttribute('type') || ''} ${[...x.attributes].map((a) => a.name).join(' ')}`,
        ),
    )
    .map((x) => x.textContent)
    .join('\n');
  const three =
    /\bTHREE\.|from\s+['"][^'"]*three|three(\.module)?(\.min)?\.js/i.test(s);
  const drawn = three || /getContext\(\s*['"](2d|webgl)/i.test(scripts);
  // At most a quarter of the outline.
  const notes = [];
  for (const n of drawn ? sceneNotes(scripts) : [])
    if ([...notes, n].join('\n').length < max / 4) notes.push(n);
  const head = [
    title && `Title: ${title}`,
    lookOf(css),
    three && 'Drawn with Three.js (a real-time 3D scene).',
  ].filter(Boolean);
  const tail = notes.length
    ? [`What its code draws, by its comments:`, ...notes.map((n) => `- ${n}`)]
    : [];
  return fit(head, htmlLines(doc, at), tail, max, lineMax);
}
