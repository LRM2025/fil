/* A web page pasted on the canvas is kept as its HTML with a <base href>
   to its site first in its <head> (links.js snapshot), which tells it from
   a page Fil made or an HTML file dropped in. It's a copy of what a site
   builder made, often megabytes of generated markup (Framer draws each
   section once for each screen size, with a rule for nearly every
   element), so a Code node makes a page from what it shows rather than
   editing it (server/pastedPages.js): its outline, its look and a picture
   of all of it, top to bottom, kept beside it (pageThumbs.js
   drawWholePage). */

// The most read of a pasted page.
export const PASTED_MAX = 48 * 1024 * 1024;
// What a run reads of one, for its price before it's asked: its outline
// (KYMA's is 16 KB, server/pastedPages.js) and the pictures of it in what
// room the model has for images, at most this many.
export const PASTED_BYTES = 24 * 1024;
export const PASTED_PICTURES = 3;
// That picture: a JPEG beside the file, named as a video's poster is, so
// deleting the file forever (delete_files) takes it too.
export const PAGE_PICTURE = '.jpg';

/** The address page `html` was pasted from, or null when it's not a
    pasted page. */
export function pastedFrom(html) {
  const m =
    /^\s*(?:<!doctype html[^>]*>\s*)?<html\b[^>]*>\s*<head\b[^>]*>\s*<base\s+href="(https?:\/\/[^"]+)"\s*\/?>/i.exec(
      String(html ?? '').slice(0, 4096),
    );
  return m ? m[1].replace(/&amp;/g, '&') : null;
}
