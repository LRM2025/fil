import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pageImages,
  pageTitle,
  pageColours,
  replacePageImages,
  SLOT,
} from '../../server/pageImages.js';
import { resolveImagePrompts } from '../../server/pageImagePlan.js';

const ID = '0d4c8f2a-1b2c-4d3e-8f90-123456789abc';
const PAGE = `<!doctype html><html><head><title>Dune &amp; Co</title>
<style>:root{--sand:#E3D6C1;--ink:#1f1a16} body{color:#1f1a16} .x{background:#fff}</style></head>
<body><header><img src="facet:asset/${ID}" alt="A dome in the &quot;desert&quot;" srcset="a.jpg 1x"></header>
<h2>Projects</h2><figure><img alt='Courtyard at dusk' src='${SLOT}' data-slot="project"><figcaption>Mirage House</figcaption></figure>
<img src=https://example.com/a.jpg alt=Logo>
<script>const t = "<p>not text</p>";</script>
<img src="data:image/png;base64,AAA" alt="">
</body></html>`;

test('a page lists its pictures in order, with what they show now', () => {
  const imgs = pageImages(PAGE);
  assert.deepEqual(
    imgs.map((x) => [x.index, x.kind, x.alt]),
    [
      [0, 'asset', 'A dome in the "desert"'],
      [1, 'empty', 'Courtyard at dusk'],
      [2, 'external', 'Logo'],
      [3, 'data', ''],
    ],
  );
  assert.equal(imgs[0].asset, ID);
  assert.equal(imgs[1].slot, 'project');
  assert.equal(imgs[1].heading, 'Projects');
  assert.match(imgs[1].next, /^Mirage House/);
  assert.equal(pageTitle(PAGE), 'Dune & Co');
  assert.deepEqual(pageColours(PAGE).slice(0, 2), ['#1f1a16', '#e3d6c1']);
});

test('replacing a picture keeps the rest of the page as it was', () => {
  const NEW = '1e5d9f3b-2c3d-4e4f-9a01-23456789abcd';
  const out = replacePageImages(PAGE, [
    { index: 0, src: `facet:asset/${NEW}` },
    { index: 1, src: 'https://cdn.example/b.jpg?x=1&y=2' },
    { index: 2, src: `facet:asset/${ID}` },
  ]);
  const imgs = pageImages(out);
  assert.equal(imgs[0].asset, NEW);
  assert.doesNotMatch(out, /srcset/);
  assert.equal(imgs[1].src, 'https://cdn.example/b.jpg?x=1&y=2');
  assert.match(out, /src="https:\/\/cdn\.example\/b\.jpg\?x=1&amp;y=2"/);
  assert.equal(imgs[2].asset, ID);
  assert.equal(imgs[3].kind, 'data');
  assert.equal(
    out.replace(/<img\b[^>]*>/g, ''),
    PAGE.replace(/<img\b[^>]*>/g, ''),
  );
});

test('an <img> without a src gets one', () => {
  const out = replacePageImages('<p><img alt="x"></p>', [
    { index: 0, src: SLOT },
  ]);
  assert.equal(out, `<p><img src="${SLOT}" alt="x"></p>`);
});

test('image prompts come back for the pictures asked, with one lead', () => {
  const r = resolveImagePrompts(
    {
      style: 'Warm low sun',
      images: [
        { index: 2, name: 'Card', prompt: 'A card', shape: '4:3', lead: false },
        {
          index: 0,
          name: 'Hero',
          prompt: 'A hero',
          shape: '21:9',
          lead: false,
        },
        { index: 0, name: 'Again', prompt: 'Twice', shape: '1:1', lead: true },
        {
          index: 9,
          name: 'Extra',
          prompt: 'Not asked',
          shape: '1:1',
          lead: true,
        },
        {
          index: 3,
          name: 'Odd',
          prompt: 'Odd shape',
          shape: '5:4',
          lead: false,
        },
      ],
    },
    [0, 2, 3],
  );
  assert.deepEqual(
    r.images.map((x) => [x.index, x.ar, x.lead]),
    [
      [0, '21:9', true],
      [2, '4:3', false],
      [3, '4:3', false],
    ],
  );
  assert.equal(r.style, 'Warm low sun');
  assert.throws(() => resolveImagePrompts({ images: [] }, [0]), /No image/);
});
