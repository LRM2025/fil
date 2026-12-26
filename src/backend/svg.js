/* SVGs arrive as files or, copied from a design tool, as markup. Storage
   keeps raster images only (and an SVG can carry scripts), so an SVG is
   drawn to a PNG before it's uploaded. */

// The PNG's longer side. Vectors scale without loss, so a small icon comes
// out sharp enough to use as a reference.
const LONG_SIDE = 2048;
// An SVG document: an optional XML declaration, comments and doctype, then
// the <svg> element.
const SVG_DOC =
  /^(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i;

// The largest SVG kept: the studio holds each one in memory to show it.
export const SVG_MAX = 10 * 1024 * 1024;

/** SVG markup as a link an <img> can show. An SVG shown as an image runs no
    scripts and loads nothing, and browsers won't open a data: link as a
    page, so this is safe for any markup. */
export const svgDataUrl = (text) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);

/** An address for `blob` (a file, or a file's bytes) to show it from. One made
    with URL.createObjectURL belongs to this site: an SVG or a page opened on
    its own from there ("Open image in new tab") is a page of Fil's, and its
    scripts run with what Fil can reach. So an SVG gets a data: address,
    which no browser opens as a page, and a page is given as plain text,
    which is how it's read here. */
export async function showUrl(blob) {
  const type = String(blob?.type || '').toLowerCase();
  if (type.startsWith('image/svg')) return svgDataUrl(await blob.text());
  return URL.createObjectURL(
    /html|xml/.test(type) ? new Blob([blob], { type: 'text/plain' }) : blob,
  );
}

/** Whether `file` is an SVG. */
export const isSvg = (f) =>
  f?.type === 'image/svg+xml' || /\.svg$/i.test(f?.name || '');

/** `text` when it's an SVG document, such as Figma's "Copy as SVG", or ''. */
export function svgMarkup(text) {
  const t = String(text || '').trim();
  return SVG_DOC.test(t) && /<\/svg\s*>/i.test(t) ? t : '';
}

// Markup starts with "<" (after a byte-order mark and white space); a video,
// a picture or a zip doesn't.
const MARKUP_START = /^﻿?\s*</;

/** The markup of the SVG at `url`, or null when what's there isn't one or
    is larger than `max` bytes. A library file is read this way when its row
    says it's an SVG, and a row can say so of a video: read whole as text, a
    160 MB video grows past what a page can hold and stops it. So it stops
    reading as soon as the file's length, its type, its first bytes or its
    size so far say it isn't a small SVG. */
export async function readSvg(url, { max = SVG_MAX, fetch: get = fetch } = {}) {
  const r = await get(url);
  if (!r.ok) return null;
  const length = Number(r.headers?.get?.('content-length'));
  const type = r.headers?.get?.('content-type') || '';
  const stop = () => {
    r.body?.cancel?.().catch?.(() => {});
    return null;
  };
  if (
    length > max ||
    /^(video|audio|font)\/|^application\/(octet-stream|zip|pdf)/i.test(type)
  )
    return stop();
  const reader = r.body?.getReader?.();
  let text = '';
  if (!reader) {
    text = await r.text();
    if (text.length > max) return null;
  } else {
    const decoder = new TextDecoder();
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.byteLength;
      if (got > max) {
        reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
      if (!MARKUP_START.test(text) && text.trim()) {
        reader.cancel().catch(() => {});
        return null;
      }
    }
    text += decoder.decode();
  }
  return MARKUP_START.test(text) && /<svg[\s>]/i.test(text) ? text : null;
}

// A length in pixels, or 0 for none or one in other units ("100%", "2em").
const px = (v) =>
  /^\s*\d*\.?\d+\s*(px)?\s*$/.test(v || '') ? parseFloat(v) : 0;
const boxOf = (viewBox) => {
  const b = String(viewBox || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return b.length === 4 && b[2] > 0 && b[3] > 0 ? b : null;
};

/** The coordinates SVG `markup` draws in, as [x, y, width, height]: its
    viewBox, or else its width and height in pixels; null when it has
    neither. */
export function svgViewBox(markup) {
  const tag = String(markup || '').match(/<svg\b[^>]*>/i)?.[0] || '';
  const attr = (name) =>
    tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1];
  const box = boxOf(attr('viewBox'));
  if (box) return box;
  const w = px(attr('width')),
    h = px(attr('height'));
  return w && h ? [0, 0, w, h] : null;
}

/** The size an SVG with these attributes is drawn at: its own proportions,
    from its width and height or else its viewBox, at LONG_SIDE on the
    longer side. Without either it's 300 × 150, as browsers show it. */
export function svgSize({ width, height, viewBox } = {}) {
  const box = boxOf(viewBox);
  let w = px(width),
    h = px(height);
  if (box && !(w && h)) {
    if (w) h = (w * box[3]) / box[2];
    else if (h) w = (h * box[2]) / box[3];
    else [w, h] = [box[2], box[3]];
  }
  if (!(w && h)) [w, h] = [w || 300, h || 150];
  const r = w / h;
  return r >= 1
    ? [LONG_SIDE, Math.max(1, Math.round(LONG_SIDE / r))]
    : [Math.max(1, Math.round(LONG_SIDE * r)), LONG_SIDE];
}

/** SVG `file` as a PNG file of the same name, transparent where it is. */
export async function svgToPng(file) {
  const unreadable = () =>
    new Error(`${file.name} couldn’t be read as an SVG. Try a PNG instead.`);
  const doc = new DOMParser().parseFromString(
    await file.text(),
    'image/svg+xml',
  );
  const svg = doc.documentElement;
  if (svg.localName !== 'svg' || doc.querySelector('parsererror'))
    throw unreadable();
  const attrs = {
    width: svg.getAttribute('width'),
    height: svg.getAttribute('height'),
    viewBox: svg.getAttribute('viewBox'),
  };
  const [w, h] = svgSize(attrs);
  // Without a viewBox the drawing wouldn't scale with its new size, so it
  // gets one covering the size it had.
  if (!boxOf(attrs.viewBox))
    svg.setAttribute(
      'viewBox',
      `0 0 ${px(attrs.width) || 300} ${px(attrs.height) || 150}`,
    );
  svg.setAttribute('width', w);
  svg.setAttribute('height', h);
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(svg)], {
      type: 'image/svg+xml',
    }),
  );
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw unreadable();
    });
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    const png = await new Promise((resolve) => {
      try {
        canvas.toBlob(resolve, 'image/png');
      } catch {
        resolve(null);
      }
    });
    if (!png) throw unreadable();
    const name = file.name.replace(/\.svg$/i, '') || 'SVG';
    return new File([png], `${name}.png`, { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
