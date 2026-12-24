/* PDFs from agents (upload_file, add_file): known by their bytes, kept
   whole as the studio keeps one dropped on a canvas (kind 'pdf', stored as
   bytes: server/models.js), and read for their text with pdf.js as the
   studio reads one (src/backend/docs.js), so the document node a PDF
   becomes feeds prompts. Its cover, its first page as a JPEG, is drawn by
   the studio the first time the library is open (src/backend/pageThumbs.js):
   a function has no canvas to draw one on. */

import { PDF_PAGES, tidy } from '../src/backend/docs.js';
import { DOC_BYTES, bytesOf } from '../src/backend/longDocs.js';

// A PDF's header may start anywhere in its first KB, as readers allow.
const LEAD = 1024;

/** Whether `buf` (a file's start) is a PDF. */
export const isPdfBytes = (buf) =>
  Buffer.from(
    buf.buffer,
    buf.byteOffset,
    Math.min(buf.length, LEAD + 5),
  ).includes('%PDF-');

// pdf.js's Node build, its worker's code run in this thread (a function has
// no worker threads to start it in). Loaded once, the first time.
let lib = null;
const pdfjs = () =>
  (lib ||= Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.mjs'),
  ]).then(
    ([pdf, worker]) => {
      globalThis.pdfjsWorker ||= worker;
      return pdf;
    },
    (e) => {
      lib = null;
      throw e;
    },
  ));

/** PDF `data` read as the studio reads a dropped one: { text, pages, read,
    ratio }, the text of its first pages (up to PDF_PAGES, and as much as a
    document holds), how many pages it has, how many were read and its
    first page's height over its width. Pages stop being read at `until`
    (a time), keeping those read. Throws when it isn't a PDF pdf.js opens
    (damaged, or locked with a password). */
export async function readPdf(data, { until = Infinity, text = true } = {}) {
  const { getDocument } = await pdfjs();
  // A copy: pdf.js takes over the bytes it's given.
  const task = getDocument({
    data: new Uint8Array(data),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    const first = (await doc.getPage(1)).getViewport({ scale: 1 });
    const read = [];
    let size = 0;
    for (
      let i = 1;
      text && i <= Math.min(doc.numPages, PDF_PAGES) && Date.now() < until;
      i++
    ) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      page.cleanup();
      const words = items.map((x) => x.str).join(' ');
      size += bytesOf(words) + 2;
      if (size > DOC_BYTES) break;
      read.push(words);
    }
    return {
      text: tidy(read.join('\n\n')),
      pages: doc.numPages,
      read: read.length,
      ratio: first.height / first.width,
    };
  } finally {
    await task.destroy();
  }
}
