import * as D from '../decks.js';

/* A deck's PDF (exportDeck.js), written by hand: a page a slide, each a
   picture of it with its things' links over it. Plain functions on data. */

// A string in a PDF: its backslashes and brackets escaped (a link is
// ASCII, as URL writes one).
const pdfStr = (s) =>
  '(' +
  String(s)
    .replace(/[\\()]/g, (c) => '\\' + c)
    .replace(/[^\x20-\x7e]/g, encodeURIComponent) +
  ')';

/** A PDF of pages `w` × `h` points, each showing a JPEG over all of it
    ({ bytes, px, py, links }), its `links` ([{ x, y, w, h, url }], in
    points from the top left) opening their pages when clicked. */
export function pdfOfPages(pages, w, h) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let size = 0;
  const put = (x) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    size += b.length;
  };
  const obj = (n, body) => {
    offsets[n] = size;
    put(`${n} 0 obj\n`);
    for (const b of [].concat(body)) put(b);
    put('\nendobj\n');
  };
  const count = pages.length;
  const pageId = (i) => 3 + i * 3;
  // The links' own objects, after the pages'.
  let linkN = 3 + count * 3;
  const linkIds = pages.map((p) => (p.links || []).map(() => linkN++));
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(
    2,
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] /Count ${count} >>`,
  );
  pages.forEach((p, i) => {
    const id = pageId(i);
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    const annots = linkIds[i].length
      ? ` /Annots [${linkIds[i].map((n) => `${n} 0 R`).join(' ')}]`
      : '';
    obj(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R${annots} >>`,
    );
    obj(id + 1, [
      `<< /Type /XObject /Subtype /Image /Width ${p.px} /Height ${p.py} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`,
      p.bytes,
      '\nendstream',
    ]);
    obj(id + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });
  pages.forEach((p, i) =>
    (p.links || []).forEach((l, j) => {
      const r = [l.x, h - l.y - l.h, l.x + l.w, h - l.y].map(
        (v) => Math.round(v * 100) / 100,
      );
      obj(
        linkIds[i][j],
        `<< /Type /Annot /Subtype /Link /Rect [${r.join(' ')}] /Border [0 0 0] /A << /S /URI /URI ${pdfStr(l.url)} >> >>`,
      );
    }),
  );
  const total = linkN;
  const xref = size;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let n = 1; n < total; n++)
    table += String(offsets[n]).padStart(10, '0') + ' 00000 n \n';
  put(
    `${table}trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  const out = new Uint8Array(size);
  let at = 0;
  for (const b of parts) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

/** Slide `s`'s links on its page of the PDF, `w` points wide: where each
    linked thing shows (turned as it is), in points from the top left. */
export function pageLinks(s, w) {
  const k = w / D.DECK_W;
  return s.els
    .filter((e) => D.elLink(e))
    .map((e) => ({ ...D.linkBox(e), url: D.elLink(e) }))
    .filter((b) => b.w > 0 && b.h > 0)
    .map((b) => ({
      x: b.x * k,
      y: b.y * k,
      w: b.w * k,
      h: b.h * k,
      url: b.url,
    }));
}
