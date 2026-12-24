/* Pages on slides (a `page` element, or a browser frame showing a Fil
   page): their HTML by library file (facet:asset/<id>), fetched once and
   kept for the session, so a page is drawn live the moment its slide
   comes. Fetched as its slide came, a page showed its picture first and
   then started over as the page (SlideView.jsx usePageHtml). */

const ASSET = /^facet:asset\/[0-9a-f-]{36}$/i;

// The text, or its promise while it's on its way (never drawn as the page).
const pageHtml = new Map();

// A page's frame (sandboxed, in a process of its own) gets its size a
// moment after the page starts. A page that sized itself then read
// nothing, and when the size came before the frame's first paint it heard
// no resize: its stage stayed at no size, a black slide. It hears one
// once the frame has its size, if it hasn't.
const SIZE_KICK =
  '<script>(()=>{const w=innerWidth,h=innerHeight;let heard=false;addEventListener("resize",()=>{heard=true},true);' +
  'const kick=()=>{if(heard||(innerWidth===w&&innerHeight===h))return;heard=true;dispatchEvent(new Event("resize"))};' +
  'requestAnimationFrame(()=>requestAnimationFrame(kick));addEventListener("load",()=>setTimeout(kick,0))})()</script>';

/** Page `html` as its frame draws it: hearing its size (above), after its
    doctype so it stays in standards mode. */
export function sized(html) {
  const m = /^\s*<!doctype[^>]*>/i.exec(html);
  return m ? m[0] + SIZE_KICK + html.slice(m[0].length) : SIZE_KICK + html;
}

/** Page `src`'s HTML, once it's here. */
export const htmlOf = (src) => {
  const t = pageHtml.get(src);
  return typeof t === 'string' ? t : null;
};

/** Page `src`'s HTML from `url`, by `get` (fetch): the text, or null when
    it couldn't be fetched (it's asked again next time). */
export function fetchPage(src, url, get = globalThis.fetch) {
  if (!pageHtml.has(src))
    pageHtml.set(
      src,
      Promise.resolve()
        .then(() => get(url))
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error('page'))))
        .then(sized)
        .then(
          (t) => (pageHtml.set(src, t), t),
          () => (pageHtml.delete(src), null),
        ),
    );
  return Promise.resolve(pageHtml.get(src));
}

/** The pages on `slides`, from slide `at` on and round to the first, each
    once. */
export function pagesFrom(slides, at = 0) {
  const order = [...slides.slice(at), ...slides.slice(0, at)];
  const srcs = order.flatMap((s) =>
    (s.els || []).map((e) =>
      e.type === 'page'
        ? e.src
        : e.type === 'browser' && ASSET.test(e.url || '')
          ? e.url
          : null,
    ),
  );
  return [...new Set(srcs.filter(Boolean))];
}

/** Fetches every page on `slides` (a show's) not here yet, from slide
    `at` on, `n` at a time, by their links from `pic(src, 'url')`. */
export async function preloadPages(slides, pic, at = 0, { n = 3, get } = {}) {
  const todo = pagesFrom(slides, at).filter((src) => !pageHtml.has(src));
  const next = async () => {
    for (let src; (src = todo.shift()); ) {
      const url = pic?.(src, 'url');
      if (url) await fetchPage(src, url, get);
    }
  };
  await Promise.all(Array.from({ length: n }, next));
}
