import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import * as D from '../decks.js';
import { SlideView, deckFontsReady } from './SlideView.jsx';
import { saveFile } from '../postExport.js';
import { pptxOf } from './pptx.js';
import { pdfOfPages, pageLinks } from './pdf.js';

/* A deck exported (DeckEditor.jsx's Export): a PDF, a page a slide as it
   shows with everything built in; a PowerPoint file (which Keynote opens
   as a Keynote deck) with its words as real text boxes, its shapes as
   shapes, its pictures, notes, transitions and builds, and each slide's
   ground (the theme's decoration, a picture) as its background; each
   thing's link a link in both. Slides are drawn off screen with the same drawing the editor shows, and taken
   as pictures with modern-screenshot. */

const fileName = (deck, ext) =>
  `${
    (deck.title || 'Slides')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .trim()
      .slice(0, 80) || 'Slides'
  }.${ext}`;

/** Slide `slide` of `deck` drawn as a canvas, `scale` times 1920 × 1080.
    `ground`: only its ground, for a background; `only`: one element,
    alone on a clear ground. */
export async function slideCanvas(
  deck,
  slide,
  pic,
  { scale = 1, ground = false, only = null } = {},
) {
  await deckFontsReady(deck);
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    left: '-30000px',
    top: '0',
    width: `${D.DECK_W}px`,
    height: `${D.DECK_H}px`,
    pointerEvents: 'none',
    zIndex: '-1',
  });
  document.body.append(host);
  const root = createRoot(host);
  const s = ground
    ? { ...slide, els: [] }
    : only
      ? { ...slide, bg: { color: 'transparent' }, deco: false, els: [only] }
      : slide;
  try {
    flushSync(() =>
      root.render(
        createElement(SlideView, {
          deck,
          slide: s,
          width: D.DECK_W,
          pic,
          still: true,
        }),
      ),
    );
    const frame = host.firstChild;
    if (only) {
      frame.querySelector('.dk-slide').style.background = 'transparent';
      frame.querySelector('.dk-ground').style.background = 'transparent';
    }
    // Its pictures loaded, its fonts drawn.
    await Promise.all(
      [...host.querySelectorAll('img')].map((img) =>
        img.complete
          ? null
          : new Promise(
              (ok) => (
                (img.onload = ok),
                (img.onerror = ok),
                setTimeout(ok, 8000)
              ),
            ),
      ),
    );
    await new Promise((ok) =>
      requestAnimationFrame(() => requestAnimationFrame(ok)),
    );
    const { domToCanvas } = await import('modern-screenshot');
    return await domToCanvas(frame, {
      scale,
      width: D.DECK_W,
      height: D.DECK_H,
      backgroundColor: only ? null : undefined,
      fetch: { requestInit: { mode: 'cors' }, bypassingCache: false },
    });
  } finally {
    root.unmount();
    host.remove();
  }
}

const blobOf = (canvas, type = 'image/jpeg', q = 0.92) =>
  new Promise((ok, no) =>
    canvas.toBlob((b) => (b ? ok(b) : no(new Error('picture'))), type, q),
  );
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

/** The deck as a PDF, a page a slide (not the skipped), saved. Returns its
    file's name. */
export async function exportPdf(deck, pic, { scale = 1.5 } = {}) {
  // Slide numbers as things on their slides, drawn and kept like the rest.
  deck = D.withNumbers(deck);
  const pages = [];
  for (const s of D.shownSlides(deck)) {
    const c = await slideCanvas(deck, s, pic, { scale });
    pages.push({
      bytes: await bytesOf(await blobOf(c, 'image/jpeg', 0.9)),
      px: c.width,
      py: c.height,
      links: pageLinks(s, 960),
    });
  }
  if (!pages.length)
    throw Object.assign(
      new Error('There are no slides to export: every slide is skipped.'),
      { plain: true },
    );
  const name = fileName(deck, 'pdf');
  saveFile(
    new Blob([pdfOfPages(pages, 960, 540)], { type: 'application/pdf' }),
    name,
  );
  return name;
}

/** A picture's bytes as PNG or JPEG, and its size, from the link it shows
    by; null when it can't be read. */
async function pictureFile(url) {
  if (!url) return null;
  try {
    const r = await fetch(url, { mode: 'cors' });
    if (!r.ok) return null;
    const blob = await r.blob();
    const bmp = await createImageBitmap(blob);
    const size = [bmp.width, bmp.height];
    if (blob.type === 'image/png' || blob.type === 'image/jpeg') {
      bmp.close?.();
      return {
        bytes: await bytesOf(blob),
        ext: blob.type === 'image/png' ? 'png' : 'jpeg',
        size,
      };
    }
    // Others (WebP, AVIF, SVG) as PNG, which every app reads.
    const c = document.createElement('canvas');
    [c.width, c.height] = size;
    c.getContext('2d').drawImage(bmp, 0, 0);
    bmp.close?.();
    return {
      bytes: await bytesOf(await blobOf(c, 'image/png')),
      ext: 'png',
      size,
    };
  } catch {
    return null;
  }
}

/** The deck as a PowerPoint file, saved. `keynote`: named for opening in
    Keynote. Returns its file's name. */
export async function exportPptx(deck, pic, { keynote = false } = {}) {
  deck = D.withNumbers(deck);
  const grounds = new Map();
  const media = {
    // The slide's ground as a picture, once per look of ground.
    ground: async (slide) => {
      const t = D.themeOf(deck);
      const plain =
        !slide.bg?.image && (slide.deco === false || t.deco === 'none');
      if (plain) return null;
      const key = JSON.stringify([
        slide.bg || null,
        slide.deco !== false && t.deco,
      ]);
      if (!grounds.has(key))
        grounds.set(
          key,
          slideCanvas(deck, slide, pic, { ground: true })
            .then((c) => blobOf(c, 'image/jpeg', 0.9))
            .then(bytesOf),
        );
      return { bytes: await grounds.get(key), ext: 'jpeg', key };
    },
    // A picture's file; with `part` 'thumb', a video's, page's or 3D
    // model's saved picture.
    picture: (src, part) => pictureFile(pic(src, part)),
    // An element PowerPoint has no shape for (dots, ruled lines, a
    // chart, a browser), as a picture of itself, `scale` times its size,
    // `pad` around it (a shadow).
    drawn: async (slide, el, scale = 1, pad = 8) => {
      const c = await slideCanvas(deck, slide, pic, {
        scale,
        only: { ...el, rot: undefined, opacity: undefined, build: undefined },
      });
      const x = Math.max(0, Math.floor(el.x - pad)),
        y = Math.max(0, Math.floor(el.y - pad));
      const w = Math.min(D.DECK_W - x, Math.ceil(el.w + pad * 2)),
        h = Math.min(D.DECK_H - y, Math.ceil(el.h + pad * 2));
      const crop = document.createElement('canvas');
      crop.width = Math.max(1, Math.round(w * scale));
      crop.height = Math.max(1, Math.round(h * scale));
      crop
        .getContext('2d')
        .drawImage(
          c,
          x * scale,
          y * scale,
          w * scale,
          h * scale,
          0,
          0,
          crop.width,
          crop.height,
        );
      return {
        bytes: await bytesOf(await blobOf(crop, 'image/png')),
        ext: 'png',
        box: { x, y, w, h },
      };
    },
  };
  const bytes = await pptxOf(deck, media);
  const name = keynote
    ? fileName({ title: `${deck.title || 'Slides'} (for Keynote)` }, 'pptx')
    : fileName(deck, 'pptx');
  saveFile(
    new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    }),
    name,
  );
  return name;
}
