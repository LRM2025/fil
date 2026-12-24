import { createHash } from 'node:crypto';
import { eachUrl, packable } from '../src/backend/pageData.js';

/* A page's long data: URLs packed out of what a model reads when it edits
   the page. A page pasted from the web carries its pictures and fonts in
   itself, as data: URLs, and
   a Design agent edit that read them whole paid for every byte: a 122 KB
   pasted page with two stills cost $0.51 for a one-line request. Each goes
   as a short placeholder instead, its own header kept
   (data:image/jpeg;base64,fil-data-3f2a9c1b0d), named by its data, so the
   page its conversation began from (code.js pageBase) and the page now pack
   alike; and its data goes back, byte for byte, wherever the placeholder is
   in what the edit wrote, moved or repeated. Which URLs, and where each
   ends: src/backend/pageData.js. */

const STEM = 'fil-data-';
const PLACED =
  /(?:(?<![\w-])data:[^,"'\s()<>]*,)?fil-data-([0-9a-f]{10,64})(?![0-9a-f])/g;
const headOf = (url) => url.slice(0, url.indexOf(',') + 1);

/** `text` with its long data: URLs as placeholders, each one's data kept
    in `packs` (token → URL) to put back (unpackData). */
export function packData(text, packs) {
  return eachUrl(String(text), ({ url, head }) => {
    if (!packable(url, head)) return null;
    const hash = createHash('sha256').update(url).digest('hex');
    let n = 10;
    while (
      packs.has(STEM + hash.slice(0, n)) &&
      packs.get(STEM + hash.slice(0, n)) !== url
    )
      n += 2;
    const token = STEM + hash.slice(0, n);
    packs.set(token, url);
    return head + token;
  });
}

/** `text` with every placeholder of `packs` in it, wherever it is and
    however often, its data: URL again. A placeholder the model wrote
    without its header, or with another, gets its own URL whole. */
export const unpackData = (text, packs) =>
  packs?.size && text != null
    ? String(text).replace(PLACED, (m, hex) => packs.get(STEM + hex) ?? m)
    : text;

/** `text`, words about the page quoting part of it (the layer selected in
    Design, cut short at 2,500 characters), with each data: URL that begins
    one of the page's packed URLs as that one's placeholder, so it reads as
    the page does. */
export const packQuoted = (text, packs) =>
  packs?.size && text
    ? eachUrl(String(text), ({ url, head }) => {
        if (url.length - head.length < 64) return null;
        for (const [token, real] of packs)
          if (real.startsWith(url)) return headOf(real) + token;
        return null;
      })
    : text;
