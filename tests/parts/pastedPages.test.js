import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { pastedFrom } from '../../src/backend/pastedPage.js';
import { pageOutline } from '../../server/pageOutline.js';
import { stripSheets } from '../../server/pastedPages.js';
import { prepareRefs, PAGE_MAX } from '../../server/jobs.js';
import { claudeContent, geminiRequest } from '../../server/code.js';
import { claudeImage } from '../../server/claudeImages.js';

const FRAMER = `<!doctype html>
<html lang="en"><head><base href="https://studio.framer.ai/"><meta charset="utf-8"><title>STUDIO</title>
<style data-framer-breakpoint-css="">@media(min-width: 1200px){.hidden-desk{display:none!important}}@media(min-width: 810px) and (max-width: 1199.98px){.hidden-tab{display:none!important}}@media(max-width: 809.98px){.hidden-phone{display:none!important}}</style>
<style data-fil-fonts="">@font-face{font-family:'Kept';src:url(data:font/woff2;base64,${'A'.repeat(4000)})}</style>
<style>:root{--token-a:rgb(209, 255, 0)} body{background:#f4f4e8;font-family:'TASA Orbiter', sans-serif} .framer-x{-webkit-mask:url("data:image/svg+xml,<svg fill=\\"#123456\\"></svg>")}</style>
</head><body><div id="main">
<header data-framer-name="Top Bar">AI Automation Specialists</header>
<section data-framer-name="Hero">
  <div class="ssr-variant hidden-tab hidden-phone"><h1>Scale your operations without hiring people.</h1></div>
  <div class="ssr-variant hidden-desk hidden-phone"><h1>Scale your operations without hiring people.</h1></div>
  <div class="ssr-variant hidden-desk hidden-tab"><h1>Scale your operations without hiring people.</h1></div>
  <p><span>E</span><span>l</span><span>i</span><span>m</span>inate your bottleneck</p>
  <div style="background-image:url(&quot;https://framerusercontent.com/images/texture.svg?width=126&quot;)">x</div>
  <div style="background-image:url(&quot;https://framerusercontent.com/images/texture.svg?width=126&quot;)">y</div>
  <div style="background-image:url(&quot;data:image/svg+xml,%3Csvg%3E%3C/svg%3E&quot;)">z</div>
  <img src="/images/b8GYCtlRdaH9wVoJQGeXmk0HM5k.jpg?width=1856">
  <img src="https://framerusercontent.com/images/ADzzP2ffltBL8xXs0bcwap1FtlM.png" alt="">
  <img src="https://framerusercontent.com/images/ADzzP2ffltBL8xXs0bcwap1FtlM.png" alt="">
</section>
<section data-framer-name="Empty"></section>
<section data-framer-name="Pricing"><h2>Flexible pricing for any scale.</h2><p>Flexible pricing for any scale.</p></section>
</div></body></html>`;

test('a pasted page is told by the <base> first in its head', () => {
  assert.equal(pastedFrom(FRAMER), 'https://studio.framer.ai/');
  assert.equal(
    pastedFrom(
      '<!doctype html>\n<html><head><base href="https://a.test/?x=1&amp;y=2"><title>t</title></head></html>',
    ),
    'https://a.test/?x=1&y=2',
  );
  assert.equal(
    pastedFrom(
      '<!doctype html><html><head><meta charset="utf-8"><base href="https://a.test/"></head></html>',
    ),
    null,
  );
  assert.equal(
    pastedFrom('<html><head><title>Mine</title></head></html>'),
    null,
  );
  assert.equal(pastedFrom(''), null);
});

test('a Framer page is outlined once, as it shows on a wide screen, by its parts', () => {
  const o = pageOutline(FRAMER);
  assert.equal(o.match(/# Scale your operations/g).length, 1, o);
  assert.match(
    o,
    /\[Header: Top Bar\]\nAI Automation Specialists\n\[Section: Hero\]\n# Scale your operations/,
  );
  assert.match(o, /\nEliminate your bottleneck\n/);
  assert.equal(o.match(/\[Background picture/g).length, 1, o);
  assert.match(o, /\[Picture: no description\] ×3/);
  assert.doesNotMatch(o, /b8GYCtl/);
  assert.doesNotMatch(o, /Empty/);
  assert.equal(o.match(/Flexible pricing/g).length, 1, o);
  assert.match(o, /Look: fonts TASA Orbiter; colours [^\n]*#d1ff00/);
  assert.doesNotMatch(o, /Kept|#123456/);
});

test('the rebuild’s outline gives each picture’s address on its site', () => {
  const o = pageOutline(FRAMER, { links: true, max: 24000, lineMax: 600 });
  assert.match(
    o,
    /\[Picture: no description — https:\/\/studio\.framer\.ai\/images\/b8GYCtlRdaH9wVoJQGeXmk0HM5k\.jpg\?width=1856\]/,
  );
  assert.match(
    o,
    /\[Background picture: https:\/\/framerusercontent\.com\/images\/texture\.svg\?width=126\]/,
  );
});

const tall = (height) =>
  sharp({ create: { width: 640, height, channels: 3, background: '#eeeeee' } })
    .jpeg()
    .toBuffer();
const dims = async (url) =>
  sharp(Buffer.from(url.split(',')[1], 'base64')).metadata();

test('a long page’s picture comes as strips side by side, in the room there is', async () => {
  let { images, shown } = await stripSheets(await tall(5000), 3);
  assert.equal(images.length, 1);
  assert.equal(shown, 1);
  let m = await dims(images[0]);
  assert.deepEqual([m.width, m.height], [4 * 640 + 3 * 24, 1280]);
  ({ images, shown } = await stripSheets(await tall(11346), 3));
  assert.equal(images.length, 3);
  assert.equal(shown, 1);
  m = await dims(images[0]);
  assert.equal(m.width, 3 * 640 + 2 * 24);
  ({ images, shown } = await stripSheets(await tall(11346), 1));
  assert.equal(images.length, 1);
  assert.ok(shown > 0.4 && shown < 0.5, String(shown));
  assert.deepEqual(await stripSheets(await tall(5000), 0), {
    images: [],
    shown: 0,
  });
});

const adminWith = (files) => ({
  storage: {
    from: () => ({
      createSignedUrls: async (paths) => ({
        data: paths.map((p) => ({ signedUrl: `https://signed.test/${p}` })),
        error: null,
      }),
      download: async (path) =>
        files.has(path)
          ? { data: new Blob([files.get(path)]), error: null }
          : { data: null, error: { message: 'Object not found' } },
    }),
  },
});
const row = (id, kind, extra = {}) => ({
  id,
  kind,
  name: `${id}.html`,
  storage_path: `ws/${id}`,
  mime_type: kind === 'code' ? 'text/html' : 'image/png',
  size_bytes: 1000,
  workspace_id: 'ws',
  archived: false,
  ...extra,
});

test('a run makes a pasted page from its outline and pictures, at any size', async () => {
  const files = new Map([
    ['ws/kyma', FRAMER],
    ['ws/kyma.jpg', await tall(5000)],
    [
      'ws/mine',
      '<!doctype html><html><head><title>Mine</title></head><body><h1>Hi</h1></body></html>',
    ],
  ]);
  const admin = adminWith(files);
  const big = row('kyma', 'code', { size_bytes: 2_500_000 });
  const got = await prepareRefs(admin, [row('photo', 'image'), big], {
    rebuild: true,
    room: 2,
  });
  assert.equal(got.codes.length, 1);
  const [code] = got.codes;
  assert.deepEqual(code.rebuild, {
    url: 'https://studio.framer.ai/',
    pictures: 1,
    shows: 'whole',
    shown: 100,
  });
  assert.match(code.text, /^Title: STUDIO\n/);
  assert.doesNotMatch(code.text, /<html|ssr-variant/);
  assert.equal(got.images[0], 'https://signed.test/ws/photo');
  assert.match(got.images[1], /^data:image\/jpeg;base64,/);
  const none = await prepareRefs(admin, [big], { rebuild: true, room: 0 });
  assert.equal(none.images.length, 0);
  assert.equal(none.codes[0].rebuild.shows, 'none');
  files.delete('ws/kyma.jpg');
  files.set('ws/kyma.page.jpg', await tall(400));
  const first = await prepareRefs(admin, [big], { rebuild: true, room: 3 });
  assert.equal(first.codes[0].rebuild.shows, 'first');
  assert.equal(first.images.length, 1);
  await assert.rejects(prepareRefs(admin, [big]), /under 400 KB/);
  const mine = await prepareRefs(admin, [row('mine', 'code')], {
    rebuild: true,
    room: 3,
  });
  assert.equal(mine.codes[0].rebuild, undefined);
  assert.match(mine.codes[0].text, /<h1>Hi<\/h1>/);
  await assert.rejects(
    prepareRefs(admin, [row('mine', 'code', { size_bytes: PAGE_MAX + 1 })], {
      rebuild: true,
    }),
    /under 400 KB/,
  );
});

const rebuildInput = (pictures, shows = 'whole') => ({
  model: 'gemini-4-carbon',
  prompt: 'Make this for a design agency, in Chinese, in light mode.',
  format: 'site',
  images: [],
  codes: [
    {
      name: 'STUDIO.html',
      mime: 'text/html',
      text: 'Title: STUDIO\n[Section: Hero]',
      rebuild: {
        url: 'https://studio.framer.ai/',
        pictures,
        shows,
        shown: 100,
      },
    },
  ],
});

test('the page model is told what it gets of a pasted page, and to make it new', async () => {
  const req = await geminiRequest(rebuildInput(0, 'none'));
  const said = req.contents[0].parts.map((p) => p.text || '').join('\n');
  assert.match(
    said,
    /A web page to make this from: STUDIO\.html, pasted from https:\/\/studio\.framer\.ai\//,
  );
  assert.match(
    said,
    /<pasted-page>\nTitle: STUDIO\n\[Section: Hero\]\n<\/pasted-page>/,
  );
  assert.match(said, /Make the file new/);
  assert.doesNotMatch(said, /Current page|attached image/);
  const [text] = claudeContent(rebuildInput(3)).filter((b) =>
    b.text?.includes('<pasted-page>'),
  );
  assert.match(
    text.text,
    /The last 3 attached images are pictures of it as it looks, not pictures for the page to show: the page cut into strips laid side by side/,
  );
});

test('Claude takes a picture made for the run as data', async () => {
  const body = await tall(400);
  const block = await claudeImage(
    `data:image/jpeg;base64,${body.toString('base64')}`,
  );
  assert.equal(block.source.type, 'base64');
  assert.equal(block.source.media_type, 'image/jpeg');
  const huge = await claudeImage(
    `data:image/jpeg;base64,${(await tall(9000)).toString('base64')}`,
  );
  const m = await sharp(Buffer.from(huge.source.data, 'base64')).metadata();
  assert.ok(m.height <= 2576, String(m.height));
});
