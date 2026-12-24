import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import {
  readData,
  writeData,
  plainOf,
  slugOf,
  uniqueSlug,
  followsName,
  slugAfterRename,
  entryKey,
  entryKeys,
  reorderEntries,
  orderAfterMove,
} from '../../src/backend/siteData.js';
import {
  syncData,
  renderData,
  fullPath,
  parseWhere,
  whereText,
  linkEntries,
  linksEntries,
  detailOf,
  tidyRich,
  richValue,
  richHtml,
  richPlain,
  markdownHtml,
  htmlMarkdown,
} from '../../src/backend/design/dataBind.js';
import {
  detailPages,
  detailTemplate,
  relinkAt,
  entryLinkOf,
  withEntry,
} from '../../src/backend/detailPages.js';

withDom();
const read = (html) => new DOMParser().parseFromString(html, 'text/html');

const DATA = {
  site: { name: 'Lumen Coffee' },
  products: [
    {
      slug: 'sunrise',
      name: 'Sunrise blend',
      notes: 'Citrus, honey',
      price: 16,
      featured: true,
      tags: ['light'],
      body: '<p>Bright, with <strong>honey</strong>.</p>',
    },
    {
      slug: 'night-owl',
      name: 'Night owl',
      notes: 'Dark chocolate',
      price: 18,
      featured: false,
      tags: ['dark', 'bold'],
      body: '',
    },
    {
      slug: 'decaf',
      name: 'Gentle decaf',
      notes: 'Caramel',
      price: 15,
      featured: true,
      tags: [],
      body: '',
    },
  ],
  $fields: { products: { body: 'richtext' } },
};
const data = () => readData(JSON.stringify(DATA), 'json');
const plain = () => plainOf(data());

const LIST_PAGE = `<!doctype html>
<html lang="en"><head><title>Lumen</title></head>
<body>
<nav data-fil-component="nav-bar"><a href="index.html">Home</a><a href="about.html">About</a></nav>
<section class="grid" data-fil-each="products"><article class="card"><h3 data-fil-bind="name">x</h3><p data-fil-bind="notes">y</p></article></section>
</body></html>`;

test('a detail page shows one entry: its body, head and full paths are that entry’s', () => {
  const page = `<!doctype html><html><head><title data-fil-bind="name">x</title><meta name="description" data-fil-bind-content="notes"></head>
<body data-fil-entry="products" data-fil-entry-at="night-owl"><h1 data-fil-bind="name">x</h1><p data-fil-bind="site.name">y</p><a data-fil-bind-href="@url">self</a>
<ul data-fil-each="tags"><li data-fil-bind=".">t</li></ul>
<div data-fil-each="products"><span data-fil-bind="name">o</span></div></body></html>`;
  assert.equal(detailOf(page), 'products');
  assert.equal(detailOf(LIST_PAGE), null);
  const out = read(syncData(page, plain()));
  assert.equal(out.querySelector('title').textContent, 'Night owl');
  assert.equal(
    out.querySelector('meta[name=description]').getAttribute('content'),
    'Dark chocolate',
  );
  assert.equal(out.querySelector('h1').textContent, 'Night owl');
  assert.equal(out.querySelector('p').textContent, 'Lumen Coffee');
  assert.equal(
    out.querySelector('a').getAttribute('href'),
    'products/night-owl.html',
  );
  assert.deepEqual(
    [...out.querySelectorAll('li')].map((x) => x.textContent),
    ['dark', 'bold'],
  );
  assert.deepEqual(
    [...out.querySelectorAll('div span')].map((x) => x.textContent),
    ['Sunrise blend', 'Night owl', 'Gentle decaf'],
  );
  assert.equal(
    fullPath(out.querySelector('h1'), 'name', plain()),
    'products.1.name',
  );
  assert.equal(
    fullPath(out.querySelector('title'), 'name', plain()),
    'products.1.name',
  );
  assert.equal(
    fullPath(out.querySelector('li'), '.', plain()),
    'products.1.tags.0',
  );
  assert.equal(
    read(syncData(page.replace('night-owl', 'gone'), plain())).querySelector(
      'h1',
    ).textContent,
    'Sunrise blend',
  );
  assert.equal(
    read(syncData(withEntry(page, 'decaf'), plain())).querySelector('h1')
      .textContent,
    'Gentle decaf',
  );
});

test('detailPages makes a page per entry at products/<slug>.html, its links from one folder down', () => {
  const page = `<!doctype html><html><head><title data-fil-bind="name">x</title><link rel="stylesheet" href="design-system/tokens.css"><style>.a{background:url(images/bg.png)}</style></head>
<body data-fil-entry="products"><nav><a href="index.html">Home</a><a href="#top">Top</a><a href="https://x.com">X</a><a href="/abs">Abs</a></nav>
<h1 data-fil-bind="name">x</h1><img src="images/a.png" srcset="images/a.png 1x, images/a2.png 2x"><a href="mailto:a@b.c">mail</a><a data-fil-bind-href="@url">me</a></body></html>`;
  const pages = detailPages(page, plain());
  assert.deepEqual(
    pages.map((p) => p.path),
    ['products/sunrise.html', 'products/night-owl.html', 'products/decaf.html'],
  );
  const night = read(pages[1].html);
  assert.equal(night.querySelector('h1').textContent, 'Night owl');
  assert.equal(night.querySelector('title').textContent, 'Night owl');
  const hrefs = [...night.querySelectorAll('a')].map((a) =>
    a.getAttribute('href'),
  );
  assert.deepEqual(hrefs, [
    '../index.html',
    '#top',
    'https://x.com',
    '/abs',
    'mailto:a@b.c',
    '../products/night-owl.html',
  ]);
  assert.equal(
    night.querySelector('link').getAttribute('href'),
    '../design-system/tokens.css',
  );
  assert.equal(
    night.querySelector('img').getAttribute('src'),
    '../images/a.png',
  );
  assert.equal(
    night.querySelector('img').getAttribute('srcset'),
    '../images/a.png 1x, ../images/a2.png 2x',
  );
  assert.match(
    night.querySelector('style').textContent,
    /url\(\.\.\/images\/bg\.png\)/,
  );
  assert.match(pages[1].html, /^<!doctype html>/i);
  const raw = detailPages(page, plain(), { relink: false });
  assert.match(raw[0].html, /href="index\.html"/);
  assert.equal(relinkAt(raw[0].html), detailPages(page, plain())[0].html);
  assert.deepEqual(detailPages(LIST_PAGE, plain()), []);
  assert.deepEqual(detailPages(page, { products: [] }), []);
  const keys = entryKeys([
    { slug: 'a' },
    { slug: 'a' },
    { name: 'Café Crème' },
    { title: '' },
    { slug: '../x' },
  ]);
  assert.deepEqual(keys, ['a', 'a-2', 'cafe-creme', '4', 'x']);
  assert.equal(entryKey({ id: 42 }, 0), '42');
});

test('entry links name their collection and entry', () => {
  assert.deepEqual(entryLinkOf('products/night-owl.html'), {
    collection: 'products',
    key: 'night-owl',
  });
  assert.deepEqual(entryLinkOf('../products/night-owl.html#notes'), {
    collection: 'products',
    key: 'night-owl',
  });
  assert.deepEqual(entryLinkOf('/posts/hello'), {
    collection: 'posts',
    key: 'hello',
  });
  assert.equal(entryLinkOf('about.html'), null);
  assert.equal(entryLinkOf('https://x.com/products/a.html'), null);
  assert.equal(entryLinkOf('a/b/c.html'), null);
});

test('a new detail page keeps the page’s head, header and footer, the entry bound between', () => {
  const page = `<!doctype html><html><head><title>Lumen — Coffee</title><style data-fil-tokens>:root { --color-muted: #6e655b; /* color */ --font-heading: Georgia, serif; /* fontFamily */ }</style><script type="application/json" data-fil-data>{}</script></head>
<body class="b"><nav class="fc-nav" data-fil-component="nav-bar"><a href="index.html">Home</a></nav><section class="hero"><h1>Hi</h1></section><section data-fil-each="products"><article>x</article></section><footer>© Lumen</footer><script>1</script></body></html>`;
  const c = data().collections.find((x) => x.key === 'products');
  const t = detailTemplate({
    text: page,
    collection: c,
    back: { href: 'index.html', label: 'All products' },
  });
  const doc = read(t);
  assert.equal(doc.body.getAttribute('data-fil-entry'), 'products');
  assert.equal(doc.body.getAttribute('class'), 'b');
  assert.deepEqual(
    [...doc.body.children].map((k) => k.localName),
    ['nav', 'main', 'footer', 'script'],
  );
  assert.equal(
    doc.querySelector('title').getAttribute('data-fil-bind'),
    'name',
  );
  assert.equal(
    doc
      .querySelector('meta[name=description]')
      .getAttribute('data-fil-bind-content'),
    'notes',
  );
  assert.equal(doc.querySelector('script[data-fil-data]'), null);
  assert.equal(doc.querySelector('h1').getAttribute('data-fil-bind'), 'name');
  assert.equal(
    doc.querySelector('.fil-entry-lead').getAttribute('data-fil-bind'),
    'notes',
  );
  assert.equal(
    doc.querySelector('.fil-entry-body').getAttribute('data-fil-bind-html'),
    'body',
  );
  assert.deepEqual(
    [...doc.querySelectorAll('.fil-entry-facts dt')].map((x) => x.textContent),
    ['Price', 'Tags'],
  );
  assert.equal(
    doc.querySelector('.fil-entry-back').getAttribute('href'),
    'index.html',
  );
  assert.match(
    doc.querySelector('style[data-fil-entry-css]').textContent,
    /var\(--font-heading\)/,
  );
  assert.match(
    doc.querySelector('style[data-fil-entry-css]').textContent,
    /var\(--color-muted\)/,
  );
  const filled = read(syncData(t, plain()));
  assert.equal(filled.querySelector('h1').textContent, 'Sunrise blend');
  assert.equal(filled.querySelector('title').textContent, 'Sunrise blend');
  assert.equal(
    filled.querySelector('.fil-entry-body strong').textContent,
    'honey',
  );
  assert.equal(filled.querySelector('.fil-entry-facts dd').textContent, '16');
});

test('a list sorted, filtered and cut short from its marks', () => {
  const names = (attrs) => {
    const doc = read(
      LIST_PAGE.replace(
        'data-fil-each="products"',
        `data-fil-each="products" ${attrs}`,
      ),
    );
    renderData(doc.documentElement, plain());
    return [...doc.querySelectorAll('.grid h3')]
      .filter((h) => !h.parentElement.hasAttribute('hidden'))
      .map((h) => h.textContent);
  };
  assert.deepEqual(names(''), ['Sunrise blend', 'Night owl', 'Gentle decaf']);
  assert.deepEqual(names('data-fil-sort="price"'), [
    'Gentle decaf',
    'Sunrise blend',
    'Night owl',
  ]);
  assert.deepEqual(names('data-fil-sort="-price" data-fil-limit="2"'), [
    'Night owl',
    'Sunrise blend',
  ]);
  assert.deepEqual(names('data-fil-where="featured"'), [
    'Sunrise blend',
    'Gentle decaf',
  ]);
  assert.deepEqual(names('data-fil-where="!featured"'), ['Night owl']);
  assert.deepEqual(names('data-fil-where="price>15"'), [
    'Sunrise blend',
    'Night owl',
  ]);
  assert.deepEqual(names('data-fil-where="price<16"'), ['Gentle decaf']);
  assert.deepEqual(names('data-fil-where="tags=dark"'), ['Night owl']);
  assert.deepEqual(names('data-fil-where="slug!=decaf" data-fil-sort="name"'), [
    'Night owl',
    'Sunrise blend',
  ]);
  assert.deepEqual(names('data-fil-where="price>99"'), []);
  for (const s of [
    'featured',
    '!featured',
    'price>15',
    'price<15',
    'tags=dark',
    'slug!=decaf',
  ])
    assert.equal(whereText(parseWhere(s)), s);
  assert.deepEqual(parseWhere('cat = coffee beans'), {
    path: 'cat',
    op: 'eq',
    value: 'coffee beans',
  });
  assert.equal(parseWhere(''), null);
  assert.equal(whereText(null), null);
});

test('a list’s entries linked to their pages, and unlinked', () => {
  const doc = read(LIST_PAGE);
  const list = doc.querySelector('[data-fil-each]');
  renderData(doc.documentElement, plain());
  assert.equal(linksEntries(list), false);
  linkEntries(list, true);
  renderData(doc.documentElement, plain());
  assert.equal(linksEntries(list), true);
  const links = [...list.children];
  assert.deepEqual(
    links.map((a) => a.getAttribute('href')),
    ['products/sunrise.html', 'products/night-owl.html', 'products/decaf.html'],
  );
  assert.deepEqual(
    links.map((a) => a.getAttribute('data-fil-i')),
    ['0', '1', '2'],
  );
  assert.equal(links[1].querySelector('h3').textContent, 'Night owl');
  assert.equal(fullPath(links[1], '@url', plain()), 'products.1.@url');
  linkEntries(list, false);
  renderData(doc.documentElement, plain());
  assert.deepEqual(
    [...list.children].map((k) => [k.localName, k.getAttribute('data-fil-i')]),
    [
      ['article', '0'],
      ['article', '1'],
      ['article', '2'],
    ],
  );
  assert.equal(list.querySelector('a'), null);
});

test('reordering entries is a move in the data, written back as each kind of file', () => {
  assert.deepEqual(orderAfterMove(3, [0, 1, 2], [2, 0, 1]), [2, 0, 1]);
  assert.deepEqual(orderAfterMove(4, [0, 2], [2, 0]), [2, 1, 0, 3]);
  const d = data();
  const moved = reorderEntries(d, 'products', [2, 0, 1]);
  assert.deepEqual(
    plainOf(moved).products.map((p) => p.slug),
    ['decaf', 'sunrise', 'night-owl'],
  );
  assert.equal(reorderEntries(d, 'products', [0, 1, 2]), d);
  assert.equal(reorderEntries(d, 'nope', [1, 0]), d);
  assert.deepEqual(
    JSON.parse(writeData(moved)).products.map((p) => p.slug),
    ['decaf', 'sunrise', 'night-owl'],
  );
  const back = reorderEntries(moved, 'products', [1, 2, 0]);
  assert.deepEqual(JSON.parse(writeData(back)), JSON.parse(writeData(d)));
  const csv = readData(
    'slug,name,price\na,Alpha,1\nb,"Beta, two",2\nc,Gamma,3\n',
    'csv',
    'items.csv',
  );
  const csv2 = reorderEntries(csv, 'items', [2, 0, 1]);
  assert.equal(
    writeData(csv2),
    'slug,name,price\nc,Gamma,3\na,Alpha,1\nb,"Beta, two",2\n',
  );
  assert.deepEqual(
    readData(writeData(csv2), 'csv', 'items.csv').collections[0].items,
    csv2.collections[0].items,
  );
  const sql = readData(
    "CREATE TABLE posts (id INTEGER PRIMARY KEY, title TEXT NOT NULL);\nINSERT INTO posts (id, title) VALUES (1, 'One'), (2, 'Two''s');",
    'sql',
  );
  const sql2 = reorderEntries(sql, 'posts', [1, 0]);
  const text = writeData(sql2);
  assert.match(text, /id INTEGER PRIMARY KEY/);
  assert.match(text, /\(2, 'Two''s'\),\n {2}\(1, 'One'\);/);
  assert.deepEqual(readData(text, 'sql').collections[0].items, [
    { id: 2, title: "Two's" },
    { id: 1, title: 'One' },
  ]);
});

test('a slug follows its entry’s name until it’s typed by hand', () => {
  assert.equal(slugOf('Night Owl & Co.'), 'night-owl-and-co');
  assert.equal(slugOf('Crème brûlée'), 'creme-brulee');
  assert.equal(uniqueSlug('a', new Set(['a', 'a-2'])), 'a-3');
  assert.equal(followsName('new-entry', 'New entry'), true);
  assert.equal(followsName('night-owl-2', 'Night owl'), true);
  assert.equal(followsName('', 'Anything'), true);
  assert.equal(followsName('owl', 'Night owl'), false);
  const items = [
    { slug: 'new-entry', name: 'New entry' },
    { slug: 'morning-light', name: 'Morning Light' },
  ];
  let it = items.slice();
  let name = 'New entry';
  for (const next of ['M', 'Mo', 'Morning', 'Morning Light']) {
    const s = slugAfterRename(it, 0, name, next);
    it = it.map((x, j) =>
      j === 0 ? { ...x, name: next, ...(s ? { slug: s } : {}) } : x,
    );
    name = next;
  }
  assert.equal(it[0].slug, 'morning-light-2');
  assert.equal(
    slugAfterRename(
      [{ slug: 'house', name: 'Morning' }],
      0,
      'Morning',
      'Evening',
    ),
    null,
  );
  assert.equal(slugAfterRename([{ name: 'A' }], 0, 'A', 'B'), null);
});

test('rich text round trips: HTML stays HTML, Markdown and plain text stay Markdown', () => {
  assert.equal(
    tidyRich(
      'Bright and <b>sweet</b> finish<div>Second <i>line</i></div><div><br></div><h2>Notes</h2><ul><li>Citrus</li></ul><p><br></p><script>x()</script>',
    ),
    '<p>Bright and <strong>sweet</strong> finish</p><p>Second <em>line</em></p><h2>Notes</h2><ul><li>Citrus</li></ul>',
  );
  assert.equal(
    tidyRich(
      '<p><span>Plain</span> <a href="javascript:alert(1)" onclick="x">link</a></p>',
    ),
    '<p>Plain <a href="#">link</a></p>',
  );
  const html =
    '<p>Bright, with <strong>honey</strong>.</p><h3>More</h3><ol><li>One</li><li>Two</li></ol>';
  assert.equal(richValue(richHtml(html, 'richtext'), 'richtext', html), html);
  const md =
    'Bright, with **honey** and *cocoa*.\n\n## Notes\n\n- Citrus\n- Cocoa\n\nSee [the farm](https://x.com).';
  assert.equal(richValue(richHtml(md, 'richtext'), 'richtext', md), md);
  assert.equal(richValue(markdownHtml('Plain'), 'markdown', ''), 'Plain');
  assert.equal(
    richValue(richHtml('One.\n\nTwo.', 'richtext'), 'richtext', 'One.\n\nTwo.'),
    'One.\n\nTwo.',
  );
  const v = richValue('<p>So <b>good</b></p>', 'richtext', '');
  const doc = read(
    `<html><body><div data-fil-bind-html="body"></div></body></html>`,
  );
  renderData(doc.documentElement, { body: v });
  assert.equal(doc.querySelector('div strong').textContent, 'good');
  assert.equal(htmlMarkdown(markdownHtml(md)), md);
  assert.equal(
    richPlain('<p>So <strong>good</strong></p><ul><li>A</li></ul>'),
    'So good A',
  );
  assert.equal(
    richPlain('## Hi\n\n**Bold** and [link](x)'),
    'Hi Bold and link',
  );
});

test('an image bound to nothing has no src (it would load the page)', () => {
  const doc = read(
    '<html><body><div data-fil-each="items"><img data-fil-bind="photo" src="old.png"></div></body></html>',
  );
  renderData(doc.documentElement, {
    items: [{ photo: 'a.png' }, { photo: '' }],
  });
  const imgs = [...doc.querySelectorAll('img')];
  assert.equal(imgs[0].getAttribute('src'), 'a.png');
  assert.equal(imgs[1].hasAttribute('src'), false);
});

test('a layer shown only while its data says so, on the page and live on a tile', async () => {
  const { holds, boundHtml } =
    await import('../../src/backend/design/dataBind.js');
  const { patchBound } = await import('../../src/backend/livePatch.js');
  const page = `<!doctype html><html><head></head><body>
<ul data-fil-each="products"><li><b data-fil-bind="name">x</b><i class="badge" data-fil-if="featured">Featured</i><s data-fil-if="!featured">Plain</s><em data-fil-if="price>16">Pricey</em></li></ul>
<p class="sale" data-fil-if="site.sale">Sale on</p></body></html>`;
  const shown = (doc) =>
    [...doc.querySelectorAll('li')].map((li) =>
      [...li.querySelectorAll('i, s, em')]
        .filter((x) => !x.hasAttribute('hidden'))
        .map((x) => x.textContent)
        .join(' '),
    );
  const doc = read(syncData(page, plain()));
  assert.deepEqual(shown(doc), ['Featured', 'Plain Pricey', 'Featured']);
  assert.equal(doc.querySelector('.sale').hasAttribute('hidden'), false);
  const off = read(syncData(page, { ...plain(), site: { sale: false } }));
  assert.equal(off.querySelector('.sale').hasAttribute('hidden'), true);
  assert.equal(holds({ featured: true }, 'featured'), true);
  assert.equal(holds({ featured: true }, '!featured'), false);
  assert.equal(holds({ price: 18 }, 'price>16'), true);
  const was = read(syncData(page, plain()));
  const d2 = plain();
  d2.products[1].featured = true;
  assert.equal(patchBound(was, read(syncData(page, d2))), true);
  assert.deepEqual(shown(was), ['Featured', 'Featured Pricey', 'Featured']);
  assert.equal(boundHtml('So **good**'), '<p>So <strong>good</strong></p>');
  assert.equal(
    boundHtml('<p>So <b onclick="x">good</b></p>'),
    '<p>So <b>good</b></p>',
  );
});

test('links to an entry’s own page lead somewhere when its collection has a detail page', async () => {
  const { deadLinks } = await import('../../src/backend/siteFinish.js');
  const { siteAddresses } = await import('../../src/backend/previewLinks.js');
  const page =
    '<a href="products/night-owl.html">Night owl</a><a href="menu.html">Menu</a><a href="journal/first.html">First</a>';
  const pages = [
    { key: 'h', name: 'Home', slug: '' },
    { key: 'p', name: 'Product', slug: 'product', detail: 'products' },
  ];
  assert.deepEqual(
    deadLinks(read(page), siteAddresses(pages)).map((x) => x.href),
    ['menu.html', 'journal/first.html'],
  );
});
