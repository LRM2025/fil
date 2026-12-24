/* Export's sums (exportPicture.js): sizes a browser can draw and a PDF can
   hold, a layer's part of a page's picture, and file names. */

// A browser's canvas stops somewhere past this on its longest side; a PDF's
// page at 14,400 points.
export const CANVAS_MOST = 16000;
const PDF_MOST = 14400;
const POINTS_PER_PX = 0.75;

/** The scale a page `h` px tall is drawn at: `want`, or what fits. */
export const scaleFor = (h, want = 2) =>
  Math.min(want, CANVAS_MOST / Math.max(h, 1));

/** A file's name for what's exported: "home-phone.png". */
export function exportName(page, size, ext) {
  const part = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '');
  return `${[part(page) || 'page', part(size)].filter(Boolean).join('-')}.${ext}`;
}

/** Where `rect` (a layer's, in the page's px) falls in a picture drawn at
    `scale`, whole pixels, kept inside it. */
export function cropOf(rect, scale, pw, ph) {
  const x = Math.max(0, Math.round(rect[0] * scale));
  const y = Math.max(0, Math.round(rect[1] * scale));
  return {
    x,
    y,
    w: Math.min(pw - x, Math.round(rect[2] * scale)),
    h: Math.min(ph - y, Math.round(rect[3] * scale)),
  };
}

/** A PDF page's size in points for a picture `pw` × `ph` drawn at `scale`:
    the page's own size, shrunk to what a PDF can hold. */
export function pdfSize(pw, ph, scale) {
  const w = (pw / scale) * POINTS_PER_PX;
  const h = (ph / scale) * POINTS_PER_PX;
  const k = Math.min(1, PDF_MOST / Math.max(w, h));
  return [Math.round(w * k), Math.round(h * k)];
}
