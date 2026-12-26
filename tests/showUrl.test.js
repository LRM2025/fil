import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { showUrl } from '../src/backend/svg.js';

/* Someone else's SVG or page, read to be shown here, never gets an address
   that opens as a page of Fil's: its scripts would run with what Fil can
   reach. */

const EVIL =
  '<svg xmlns="http://www.w3.org/2000/svg"><script>steal(localStorage)</script></svg>';

test('an SVG is shown from a data: address, whatever its type is written like', async () => {
  for (const type of [
    'image/svg+xml',
    'IMAGE/SVG+XML',
    'image/svg+xml;charset=utf-8',
  ]) {
    const url = await showUrl(new Blob([EVIL], { type }));
    assert.match(url, /^data:image\/svg\+xml/);
    assert.equal(await (await fetch(url)).text(), EVIL);
  }
});

test('a page, or XML that could be one, keeps its words and not its type', async () => {
  for (const type of [
    'text/html',
    'application/xhtml+xml',
    'text/xml',
    'application/xml',
  ]) {
    const url = await showUrl(new Blob([EVIL], { type }));
    assert.match(url, /^blob:/);
    const r = await fetch(url);
    assert.equal(r.headers.get('content-type'), 'text/plain');
    assert.equal(await r.text(), EVIL);
    URL.revokeObjectURL(url);
  }
});

test('pictures, sounds and PDFs keep their type', async () => {
  for (const type of [
    'image/png',
    'video/mp4',
    'audio/mpeg',
    'application/pdf',
  ]) {
    const url = await showUrl(new Blob(['x'], { type }));
    assert.equal((await fetch(url)).headers.get('content-type'), type);
    URL.revokeObjectURL(url);
  }
});

test('nothing in the studio makes an address of its own for an SVG or a page', () => {
  // A Drive's file, and what a save in Design leaves in View.
  const media = readFileSync(
    new URL('../src/backend/media.jsx', import.meta.url),
    'utf8',
  );
  assert.match(media, /driveBlob\(asset\)\.then\(showUrl\)/);
  const editor = readFileSync(
    new URL('../src/backend/ImageEditor.jsx', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(editor, /new Blob\(\[text\], \{ type: [^}]*(html|svg)/);
});

test('undo in a document takes its marks off a copy, never out of its markup', () => {
  // (Cut out of the markup, a document's own words took a piece of the next
  // tag with them.)
  const doc = readFileSync(
    new URL('../src/backend/DocEditor.jsx', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(doc, /innerHTML\.replace/);
  assert.match(
    doc,
    /const html = \(\) => \{\s*const copy = box\.current\.cloneNode\(true\);/,
  );
});
