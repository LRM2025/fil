/* A design system's changes not yet saved, shown on the pages and React
   apps it feeds while they're open in the Design tab (DesignStudio.jsx
   hands them the system editor's text). What a page would show is worked
   out here as CSS that goes over the page where it runs: an adopted
   stylesheet in a page's frame (bridge.js `look`), a <style> in an app's
   running copy. The page's own file, its undo and its save never see it;
   saving the system is what changes the pages (components.js syncPage).
   Plain functions on text, no DOM. */
import { tokensOf, tokensToCss, fontLinks, cleanCss } from '../designSystem.js';
import { mainsOf } from './components.js';

/** What `draft` (a system's file as it is in its editor) changes on the
    pages it feeds, against `saved` (the file as saved): {css, fonts, tokens,
    components}, or null when nothing a page shows differs.
    - css: the tokens changed or added, on :root, then the CSS of the
      components whose CSS changed (a new component isn't on any page yet)
    - fonts: the Google Fonts stylesheets the draft loads, for its type
    - tokens, components: how many of each changed
    A page without a tokens block doesn't take the system's tokens when
    it's saved, so `tokens: false` leaves them out. Tokens taken out of the
    draft are left as the page has them. */
export function draftLook(saved, draft, { tokens: withTokens = true } = {}) {
  if (!draft || draft === saved) return null;
  const was = new Map(tokensOf(saved).map((t) => [t.name, t.value]));
  const changed = withTokens
    ? tokensOf(draft).filter((t) => was.get(t.name) !== t.value)
    : [];
  const before = new Map(mainsOf(saved).map((m) => [m.key, m.css]));
  const comps = mainsOf(draft).filter(
    (m) => before.has(m.key) && before.get(m.key) !== m.css,
  );
  if (!changed.length && !comps.length) return null;
  return {
    css: [
      changed.length ? tokensToCss(changed, { comments: false }) : '',
      ...comps.map((m) => m.css),
    ]
      .filter(Boolean)
      .join('\n\n'),
    fonts: fontLinks(draft),
    tokens: changed.length,
    components: comps.length,
  };
}

const TOKENS_BLOCK = /<style\b[^>]*\bdata-fil-tokens\b[^>]*>[\s\S]*?<\/style>/i;

/** `html` (an app as it runs, never its file) with `look` over it: the
    fonts it doesn't load yet and the CSS, right after its tokens block,
    where the system's new values would be once saved (else at the end of
    its head). */
export function withLook(html, look) {
  const s = String(html ?? '');
  if (!look?.css || !s) return s;
  const have = new Set(fontLinks(s));
  const links = (look.fonts || [])
    .filter(
      (f) => /^https:\/\/fonts\.googleapis\.com\//.test(f) && !have.has(f),
    )
    .map(
      (f) =>
        `<link rel="stylesheet" href="${f.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" data-fil-look>`,
    );
  const block = [
    ...links,
    `<style data-fil-look>\n${cleanCss(look.css)}\n</style>`,
  ].join('\n');
  const m = TOKENS_BLOCK.exec(s);
  if (m)
    return (
      s.slice(0, m.index + m[0].length) +
      '\n' +
      block +
      s.slice(m.index + m[0].length)
    );
  const head = s.search(/<\/head>/i);
  return head >= 0
    ? s.slice(0, head) + block + '\n' + s.slice(head)
    : block + '\n' + s;
}
