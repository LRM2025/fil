/* The data: URLs in a page, found the same way where an edit packs them
   out of what its model reads (server/pagePack.js) and where the Design
   tab prices that edit before asking (DesignEditor.jsx). */

// Base64 a model can't read is packed from 1 KB. Words it can read and
// change (an SVG written out) only when they're too long to be worth it.
export const PACK_MIN = 1024;
export const PACK_WORDS_MIN = 8 * 1024;
// A placeholder's length after its URL's header: "fil-data-" and 10 hex.
const TOKEN_LENGTH = 19;

// A data: URL's header, up to its comma: its type and parameters.
const HEAD =
  /(?<![\w-])data:(?:[\w.+-]*\/[\w.+-]*)?(?:;[\w.+-]+(?:=[\w.+-]+)?)*,/gi;
// Its data, base64; or words, which go on to the quote it's in (", ' or
// &quot;) on the same line, or else to where an unquoted url() or
// attribute ends.
const BASE64 = /[A-Za-z0-9+/=]*/y;
const BARE = /[^"'\s()<>]*/y;
/** Where the words of a data: URL that starts at `start`, its data at
    `at`, end; -1 when its quote doesn't close on its line. */
function wordsEnd(text, start, at) {
  const quote = text.endsWith('&quot;', start)
    ? '&quot;'
    : `"'`.includes(text[start - 1])
      ? text[start - 1]
      : null;
  if (!quote) {
    BARE.lastIndex = at;
    return at + BARE.exec(text)[0].length;
  }
  const end = text.indexOf(quote, at);
  const line = text.indexOf('\n', at);
  return end < 0 || (line >= 0 && line < end) ? -1 : end;
}

/** Each data: URL in `text`, as `fn` gives it back ({ url, head }, its
    header with the comma): what it returns goes in its place, or the URL
    stays when it returns null. */
export function eachUrl(text, fn) {
  let out = '',
    from = 0;
  for (const m of text.matchAll(HEAD)) {
    if (m.index < from) continue;
    const at = m.index + m[0].length;
    BASE64.lastIndex = at;
    const end = /;base64,$/i.test(m[0])
      ? at + BASE64.exec(text)[0].length
      : wordsEnd(text, m.index, at);
    if (end < 0) continue;
    const put = fn({ url: text.slice(m.index, end), head: m[0] });
    if (put == null) continue;
    out += text.slice(from, m.index) + put;
    from = end;
  }
  return from ? out + text.slice(from) : text;
}

/** Whether data: URL `url` (header `head`) is long enough to pack. */
export const packable = (url, head) =>
  url.length >= (/;base64,$/i.test(head) ? PACK_MIN : PACK_WORDS_MIN);

/** How long `text` is with its long data: URLs packed, as an edit's
    model reads it. */
export function packedLength(text) {
  let n = String(text || '').length;
  eachUrl(String(text || ''), ({ url, head }) => {
    if (packable(url, head)) n -= url.length - head.length - TOKEN_LENGTH;
    return null;
  });
  return n;
}
