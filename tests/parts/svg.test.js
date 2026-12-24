import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSvg,
  svgMarkup,
  svgSize,
  svgDataUrl,
  readSvg,
} from '../../src/backend/svg.js';
import { isSvgAsset, rasterPath, SVG_PNG } from '../../server/models.js';

const ICON =
  '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 12h16" stroke="black"/></svg>';

test('SVG markup is recognised as copied from design tools and editors', () => {
  assert.equal(svgMarkup(ICON), ICON);
  assert.equal(svgMarkup(`\n  ${ICON}\n`), ICON);
  const file = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generator: Illustrator -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n${ICON}`;
  assert.equal(svgMarkup(file), file);
});

test('other text is not taken for an SVG', () => {
  assert.equal(svgMarkup('A fox in soft light'), '');
  assert.equal(svgMarkup('<div><svg></svg></div>'), '');
  assert.equal(svgMarkup('<svgfoo></svgfoo>'), '');
  assert.equal(svgMarkup('<svg viewBox="0 0 24 24"><path d="M4'), '');
  assert.equal(svgMarkup(''), '');
  assert.equal(svgMarkup(undefined), '');
});

test('SVG files are known by type or name', () => {
  assert.ok(isSvg({ type: 'image/svg+xml', name: 'logo' }));
  assert.ok(isSvg({ type: '', name: 'Logo.SVG' }));
  assert.ok(!isSvg({ type: 'image/png', name: 'logo.png' }));
});

test('SVGs are drawn at 2048 px on the longer side, in their proportions', () => {
  assert.deepEqual(svgSize({ width: '24', height: '24' }), [2048, 2048]);
  assert.deepEqual(svgSize({ width: '200px', height: '100px' }), [2048, 1024]);
  assert.deepEqual(svgSize({ viewBox: '0 0 100 400' }), [512, 2048]);
  assert.deepEqual(
    svgSize({ width: '300', height: '100', viewBox: '0 0 10 10' }),
    [2048, 683],
  );
  assert.deepEqual(
    svgSize({ width: '50', viewBox: '0,0,100,50' }),
    [2048, 1024],
  );
  assert.deepEqual(
    svgSize({ width: '100%', height: '100%', viewBox: '0 0 16 9' }),
    [2048, 1152],
  );
  assert.deepEqual(svgSize({}), [2048, 1024]);
  assert.deepEqual(svgSize({ viewBox: '0 0 0 0' }), [2048, 1024]);
});

test('an SVG is kept as code and read in pixels from its PNG', () => {
  const svg = {
    kind: 'image',
    mime_type: 'image/svg+xml',
    storage_path: 'w/u/logo.svg',
  };
  const png = {
    kind: 'image',
    mime_type: 'image/png',
    storage_path: 'w/u/a.png',
  };
  assert.ok(isSvgAsset(svg));
  assert.ok(!isSvgAsset(png));
  assert.equal(rasterPath(svg), 'w/u/logo.svg' + SVG_PNG);
  assert.equal(rasterPath(png), 'w/u/a.png');
  const url = svgDataUrl('<svg><text>#1 & "50%"</text></svg>');
  assert.match(url, /^data:image\/svg\+xml;charset=utf-8,/);
  assert.equal(
    decodeURIComponent(url.split(',')[1]),
    '<svg><text>#1 & "50%"</text></svg>',
  );
});

function served(chunks, headers = {}) {
  const seen = { reads: 0, cancelled: false };
  const count = Array.isArray(chunks) ? chunks.length : chunks.count;
  const at = (i) => (Array.isArray(chunks) ? chunks[i] : chunks.make());
  let i = 0;
  const body = new ReadableStream(
    {
      pull(c) {
        if (i >= count) return c.close();
        seen.reads++;
        const part = at(i++);
        c.enqueue(
          typeof part === 'string' ? new TextEncoder().encode(part) : part,
        );
      },
      cancel() {
        seen.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { response: new Response(body, { headers }), seen };
}
const fetchOf = (response) => async () => response;
const mp4Part = () => {
  const b = new Uint8Array(1024 * 1024).fill(7);
  b.set([
    0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0,
  ]);
  return b;
};

test('readSvg reads an SVG from the library, in parts or whole', async () => {
  const { response } = served([ICON.slice(0, 30), ICON.slice(30)], {
    'content-type': 'text/plain',
  });
  assert.equal(await readSvg('x', { fetch: fetchOf(response) }), ICON);
  const declared = `<?xml version="1.0"?>\n${ICON}`;
  assert.equal(
    await readSvg('x', { fetch: fetchOf(new Response('\uFEFF' + declared)) }),
    declared,
  );
  assert.equal(
    await readSvg('x', { fetch: fetchOf(new Response('', { status: 404 })) }),
    null,
  );
});

test('readSvg stops at the first bytes of a video a row calls an SVG', async () => {
  const { response, seen } = served(
    { count: 160, make: mp4Part },
    { 'content-type': 'text/plain' },
  );
  assert.equal(await readSvg('x', { fetch: fetchOf(response) }), null);
  assert.ok(seen.reads <= 2, `read ${seen.reads} MB of it`);
  assert.ok(seen.cancelled);
});

test('readSvg never reads one its length or type rules out', async () => {
  const big = served([ICON], { 'content-length': String(160 * 1024 * 1024) });
  assert.equal(await readSvg('x', { fetch: fetchOf(big.response) }), null);
  assert.equal(big.seen.reads, 0);
  const video = served([ICON], { 'content-type': 'video/mp4' });
  assert.equal(await readSvg('x', { fetch: fetchOf(video.response) }), null);
  assert.equal(video.seen.reads, 0);
});

test('readSvg gives up on markup past its size, and on text that is not an SVG', async () => {
  const long = served([
    '<svg>',
    ...Array.from({ length: 40 }, () => '<g/>'.repeat(1000)),
  ]);
  assert.equal(
    await readSvg('x', { fetch: fetchOf(long.response), max: 10_000 }),
    null,
  );
  assert.ok(long.seen.reads < 10);
  assert.equal(
    await readSvg('x', {
      fetch: fetchOf(new Response('<html><body>Hi</body></html>')),
    }),
    null,
  );
  assert.equal(
    await readSvg('x', { fetch: fetchOf(new Response('A fox in soft light')) }),
    null,
  );
});
