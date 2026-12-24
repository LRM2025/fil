import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import { splitSite, nameSystem } from '../../src/backend/siteFinish.js';
import { pageInStep } from '../../src/backend/siteSync.js';

withDom();

const RUN = `<!doctype html><html lang="en"><head><title>Shop</title>
<style data-fil-tokens>:root { --color-accent: #b4532a; /* color */ }</style>
<style data-fil-css="card">.fc-card { padding: 20px; }</style>
<style data-fil-css="btn">.fc-btn { color: var(--color-accent); }</style>
</head><body>
<section class="grid">
<article class="fc-card" data-fil-component="card"><h3 data-fil-part="p1">Sunrise blend</h3><p data-fil-part="p2">Citrus</p><a class="fc-btn" data-fil-component="btn" href="buy.html" data-fil-part="p3">Buy</a></article>
<article class="fc-card" data-fil-component="card"><h3 data-fil-part="p1">Night owl</h3><p data-fil-part="p2">Cocoa</p><a class="fc-btn" data-fil-component="btn" href="buy.html" data-fil-part="p3">Buy</a></article>
<article class="fc-card" data-fil-component="card"><h3 data-fil-part="p1">Decaf</h3><p data-fil-part="p2">Almond</p><a class="fc-btn" data-fil-component="btn" href="buy.html" data-fil-part="p3">Order</a></article>
</section>
<a class="fc-btn" data-fil-component="btn" href="about.html">About us</a>
</body></html>`;

test('a site run’s components keep each use’s own content', () => {
  const r = splitSite(RUN, { name: 'Shop' });
  assert.deepEqual(r.components, ['card', 'btn']);
  const page = pageInStep(nameSystem(r.page, 'SYS'), {
    system: { text: r.system.text, node: 'SYS' },
    slug: '',
  });
  const titles = [...page.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((m) => m[1]);
  assert.deepEqual(titles, ['Sunrise blend', 'Night owl', 'Decaf']);
  const buttons = [...page.matchAll(/<a\b[^>]*fc-btn[^>]*>([^<]*)<\/a>/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(buttons, ['Buy', 'Buy', 'Order', 'About us']);
  assert.match(
    page,
    /<h3 (?=[^>]*data-fil-part="p1")(?=[^>]*data-fil-o="text")[^>]*>Night owl</,
  );
  assert.match(page, /<a (?=[^>]*href="about\.html")[^>]*>About us<\/a>/);
});

test('the server reads a page that leaves out its <html>, <head> or <body> as a browser does', async () => {
  const { wholeDocument, sameHtml } = await import('../../server/siteDom.js');
  const bare =
    '<!doctype html><meta charset="utf-8"><title>Hi</title><style>p{color:red}</style><h1 data-fil-bind="site.name">Old</h1><p>Text</p>';
  const whole = wholeDocument(bare);
  assert.match(
    whole,
    /^<!doctype html>\n<html><head><meta charset="utf-8"><title>Hi<\/title><style>p\{color:red\}<\/style><\/head><body><h1/,
  );
  const doc = new DOMParser().parseFromString(bare, 'text/html');
  assert.equal(doc.documentElement.localName, 'html');
  assert.equal(doc.title, 'Hi');
  assert.equal(doc.body.querySelector('h1').textContent, 'Old');
  assert.match(
    wholeDocument(
      '<html lang="en"><title>T</title><body class="x"><p>a</p></body></html>',
    ),
    /<html lang="en"><head><title>T<\/title><\/head><body class="x"><p>a<\/p><\/body><\/html>/,
  );
  const full = '<!doctype html><html><head></head><body><p>a</p></body></html>';
  assert.equal(wholeDocument(full), full);
  assert.ok(!sameHtml(bare, bare.replace('Text', 'Other')));
  assert.ok(sameHtml(bare, wholeDocument(bare)));
  const { pageInStep } = await import('../../src/backend/siteSync.js');
  const after = pageInStep(bare, { plain: { site: { name: 'Lumen' } } });
  assert.match(after, /<h1 data-fil-bind="site.name">Lumen<\/h1><p>Text<\/p>/);
  assert.match(after, /<title>Hi<\/title>/);
});
