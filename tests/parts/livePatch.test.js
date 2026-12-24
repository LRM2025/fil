import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import { patchBound, withPatcher } from '../../src/backend/livePatch.js';
import { syncData } from '../../src/backend/design/dataBind.js';

withDom();

const PAGE = `<!doctype html><html><head><title data-fil-bind="site.name">Shop</title></head><body>
<h1 class="hero" data-fil-bind="site.tagline">Old</h1>
<a data-fil-bind-href="site.link" href="#">Visit</a>
<ul data-fil-each="products"><li><b data-fil-bind="name">Name</b><img data-fil-bind="photo" src="a.png"></li></ul>
<script>/* the page's own */</script>
</body></html>`;
const data = (over = {}) => ({
  site: {
    name: 'Mossa',
    tagline: 'Grown slowly',
    link: 'https://mossa.example',
    ...over.site,
  },
  products: over.products || [
    { name: 'Honey', photo: 'h.png' },
    { name: 'Oils', photo: 'o.png' },
  ],
});
const read = (html) => new DOMParser().parseFromString(html, 'text/html');

test('a page takes its data’s changes where they’re bound, keeping what its scripts did', () => {
  const doc = read(syncData(PAGE, data()));
  doc.querySelector('h1').classList.add('in');
  doc.querySelectorAll('li')[1].classList.add('seen');
  const next = read(
    syncData(
      PAGE,
      data({
        site: { tagline: 'Grown in the hills', link: 'https://mossa.shop' },
        products: [
          { name: 'Honey', photo: 'h.png' },
          { name: 'Olive oil', photo: 'o2.png' },
        ],
      }),
    ),
  );
  assert.equal(patchBound(doc, next), true);
  assert.equal(doc.querySelector('h1').textContent, 'Grown in the hills');
  assert.ok(doc.querySelector('h1').classList.contains('in'));
  assert.equal(
    doc.querySelector('a').getAttribute('href'),
    'https://mossa.shop',
  );
  const items = doc.querySelectorAll('li');
  assert.equal(items[1].querySelector('b').textContent, 'Olive oil');
  assert.equal(items[1].querySelector('img').getAttribute('src'), 'o2.png');
  assert.ok(items[1].classList.contains('seen'));
  assert.equal(doc.querySelector('title').textContent, 'Mossa');
});

test('a list that grew or shrank can’t be filled in where it is', () => {
  const doc = read(syncData(PAGE, data()));
  const before = doc.documentElement.outerHTML;
  const next = read(
    syncData(PAGE, data({ products: [{ name: 'Honey', photo: 'h.png' }] })),
  );
  assert.equal(patchBound(doc, next), false);
  assert.equal(doc.documentElement.outerHTML, before);
});

test('the listener goes at the end of the page’s body, and can’t end its script early', () => {
  const html = withPatcher(PAGE);
  assert.match(html, /<script data-fil-studio>[\s\S]*<\/script>\n?<\/body>/);
  const script = /<script data-fil-studio>([\s\S]*?)<\/script>/.exec(html)[1];
  assert.ok(!/<\/(?!\\)/.test(script.replace(/<\\\//g, '')));
  assert.doesNotThrow(() => new Function(script));
});
