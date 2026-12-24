import { drawPage } from '../pageThumbs.js';
import { pdfOfJpeg, saveFile } from '../postExport.js';
import {
  scaleFor,
  exportName,
  cropOf,
  pdfSize,
  CANVAS_MOST,
} from './exportSizes.js';

export { scaleFor, exportName };

/* Export in the Design tab: a page, or a layer of it, as a picture or a PDF,
   drawn as it shows at the size being edited, by the same drawing a page's
   thumbnail is (pageThumbs.js). */

const canvasBlob = (c, type, q) =>
  new Promise((done, failed) =>
    c.toBlob(
      (b) => (b ? done(b) : failed(new Error('The picture couldn’t be made.'))),
      type,
      q,
    ),
  );

/** All of page `html` as a PNG (or a JPEG), `width` wide, its window `height`. */
export const pagePicture = (html, { width, height, scale, png = true }) =>
  drawPage(html, { whole: true, width, height, scale, png });

// A React app's copy is drawn once it has run (drawPage). An error that comes
// later, a fetch failing say, needn't stop it: only one that leaves nothing.
const NOTHING =
  'The app stops with an error, so there’s nothing to draw. Fix it first.';
export const APP_DRAW = {
  ready: (said) =>
    said?.filReact === 'ok'
      ? true
      : said?.filReact === 'error'
        ? NOTHING
        : null,
  blank: NOTHING,
};

/** All of a React app (`html`, its document at its window's height) as a PNG
    (or a JPEG) `width` wide, at twice its pixels if it's short enough, and
    the scale it was drawn at: { blob, scale }. */
export async function appPicture(html, { width, height, png = true }) {
  const blob = await drawPage(html(height), {
    whole: true,
    width,
    height,
    scale: 2,
    png,
    fit: CANVAS_MOST,
    ...APP_DRAW,
  });
  const bmp = await createImageBitmap(blob);
  const scale = bmp.width / width;
  bmp.close?.();
  return { blob, scale };
}

/** A page as pictures for Claude to look at, at a desktop's width and a
    phone's: `html`, or for a React app what gives its document at a window's
    height, with APP_DRAW as `app`. */
export async function pageShots(html, app = null) {
  const at = (height) => (typeof html === 'function' ? html(height) : html);
  const b64 = (blob) =>
    new Promise((done, fail) => {
      const r = new FileReader();
      r.onload = () => done(String(r.result).split(',')[1] || '');
      r.onerror = fail;
      r.readAsDataURL(blob);
    });
  const [desk, phone] = await Promise.all([
    drawPage(at(800), {
      whole: true,
      width: 1280,
      height: 800,
      scale: 0.5,
      most: 2400,
      ...app,
    }),
    drawPage(at(844), {
      whole: true,
      width: 390,
      height: 844,
      scale: 0.75,
      most: 1800,
      ...app,
    }),
  ]);
  return [
    {
      label: 'At a desktop’s width (1280 px), top to bottom',
      data: await b64(desk),
    },
    {
      label: 'At a phone’s width (390 px), from the top',
      data: await b64(phone),
    },
  ];
}

/** The part of `blob` (a page's picture at `scale`) that layer `rect` covers. */
export async function cropPicture(blob, rect, scale) {
  const bmp = await createImageBitmap(blob);
  const c = cropOf(rect, scale, bmp.width, bmp.height);
  if (!(c.w > 0 && c.h > 0))
    throw new Error('That layer has nothing to show here.');
  const canvas = document.createElement('canvas');
  canvas.width = c.w;
  canvas.height = c.h;
  canvas.getContext('2d').drawImage(bmp, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
  bmp.close?.();
  return canvasBlob(canvas, 'image/png');
}

/** Page picture `blob` (a JPEG at `scale`) as a one-page PDF. */
export async function pictureAsPdf(blob, scale) {
  const bmp = await createImageBitmap(blob);
  const { width: pw, height: ph } = bmp;
  bmp.close?.();
  const [w, h] = pdfSize(pw, ph, scale);
  return new Blob(
    [pdfOfJpeg(new Uint8Array(await blob.arrayBuffer()), pw, ph, w, h)],
    { type: 'application/pdf' },
  );
}

export const savePicture = (blob, name) => saveFile(blob, name);

/** A PNG on its way (`made`, a promise of it) on the clipboard. The browser
    wants that asked for in the click itself, so it's handed over unfinished. */
export const copyPicture = (made) =>
  navigator.clipboard.write([new ClipboardItem({ 'image/png': made })]);
