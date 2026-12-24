import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import {
  cleanPath,
  homeOf,
  ownSlug,
  siteSlug,
  siteAddresses,
  pageFor,
} from '../../src/backend/previewLinks.js';
import {
  moveLinks,
  renameLinks,
  removeLinks,
  linksTo,
  deadLinks,
  withSiteChrome,
  renameTitle,
} from '../../src/backend/siteFinish.js';
import { buildSystem } from '../../src/backend/designSystem.js';
import { pageInStep } from '../../src/backend/siteSync.js';
import { openDoc, run, serialize } from '../../src/backend/design/designDoc.js';
import { readMeta, metaOps } from '../../src/backend/design/pageMeta.js';

withDom();

const NAV = (hrefs) =>
  `<nav class="fc-nav" data-fil-component="nav">${hrefs.map(([t, h]) => `<a href="${h}">${t}</a>`).join(' ')}</nav>`;
const PAGE = (body, title = 'Page') => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<title>${title}</title>
<style>body{margin:0}</style>
</head><body>
${body}
</body></html>
`;
const hrefs = (text) =>
  [...text.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)</g)].map(
    (m) => `${m[2]}→${m[1]}`,
  );

test('a page’s address is its path, else its name; the home page is the one marked so', () => {
  const pages = [
    { id: 'a', name: 'Lumen', c: {} },
    { id: 'b', name: 'Untitled page', c: {} },
    { id: 'c', name: 'Menu', c: { path: 'our-menu' } },
  ];
  assert.deepEqual(
    pages.map((p) => siteSlug(pages, p)),
    ['', 'untitled', 'our-menu'],
  );
  const marked = pages.map((p) =>
    p.id === 'b' ? { ...p, c: { home: true } } : p,
  );
  assert.equal(homeOf(marked).id, 'b');
  assert.deepEqual(
    marked.map((p) => siteSlug(marked, p)),
    ['lumen', '', 'our-menu'],
  );
  assert.equal(ownSlug({ name: 'Home' }), 'home-page');
  assert.equal(
    siteSlug(
      [
        { id: 'x', name: 'Start', c: { home: true } },
        { id: 'h', name: 'Home' },
      ],
      { id: 'h', name: 'Home' },
    ),
    'home-page',
  );
  assert.equal(cleanPath('/Our Menu/'), 'our-menu');
  assert.equal(cleanPath('menu.html'), 'menu');
  assert.equal(cleanPath('/blog/first post'), 'blog-first-post');
  assert.equal(cleanPath('  '), '');
  const list = marked.map((p) => ({ ...p, key: p.id }));
  assert.equal(pageFor('index.html', list).id, 'b');
  assert.equal(pageFor('lumen.html', list).id, 'a');
  assert.equal(pageFor('our-menu.html', list).id, 'c');
  assert.equal(pageFor('menu.html', list), null);
  assert.ok(
    siteAddresses(list).has('untitled-page') &&
      !siteAddresses(list).has('menu'),
  );
});

test('a page moved to a new path: every link to it follows, the others stay', () => {
  const home = PAGE(
    `${NAV([
      ['Home', 'index.html'],
      ['Story', 'untitled.html'],
      ['About', 'about.html'],
    ])}<p><a href="untitled.html#team">Our team</a></p>`,
  );
  const out = renameLinks(home, { from: 'untitled', to: 'our-story' });
  assert.deepEqual(hrefs(out), [
    'Home→index.html',
    'Story→our-story.html',
    'About→about.html',
    'Our team→our-story.html#team',
  ]);
  const words = renameLinks(PAGE(NAV([['Untitled page', 'our-story.html']])), {
    from: 'our-story',
    to: 'our-story',
    fromName: 'Untitled page',
    toName: 'Our story',
  });
  assert.deepEqual(hrefs(words), ['Our story→our-story.html']);
  assert.equal(renameLinks(home, { from: 'untitled', to: 'untitled' }), home);
});

test('a new home page and the old one trade addresses at once, links following each', () => {
  const page = PAGE(
    NAV([
      ['Home', 'index.html'],
      ['Landing', 'landing.html'],
      ['Menu', 'menu.html'],
    ]),
  );
  const out = moveLinks(page, [
    { from: 'landing', to: '' },
    { from: '', to: 'lumen' },
  ]);
  assert.deepEqual(hrefs(out), [
    'Home→lumen.html',
    'Landing→index.html',
    'Menu→menu.html',
  ]);
  const naive = renameLinks(renameLinks(page, { from: 'landing', to: '' }), {
    from: '',
    to: 'lumen',
  });
  assert.deepEqual(hrefs(naive), [
    'Home→lumen.html',
    'Landing→lumen.html',
    'Menu→menu.html',
  ]);
});

test('deleting a page takes its navigation’s links out, when asked, and leaves the rest', () => {
  const page = PAGE(
    `<nav><ul><li><a href="index.html">Home</a></li><li><a href="menu.html">Menu</a></li></ul></nav>
<header class="fc-bar" data-fil-component="bar"><a href="index.html">Home</a> <a href="menu.html">Menu</a></header>
<main><p>See the <a href="menu.html">menu</a>.</p></main>
<footer><a href="menu.html">Menu</a></footer>`,
  );
  assert.deepEqual(linksTo(page, 'menu'), { nav: 3, other: 1 });
  const out = removeLinks(page, 'menu');
  assert.deepEqual(hrefs(out), [
    'Home→index.html',
    'Home→index.html',
    'menu→menu.html',
  ]);
  assert.equal((out.match(/<li>/g) || []).length, 1);
  assert.deepEqual(linksTo(out, 'menu'), { nav: 0, other: 1 });
  assert.equal(removeLinks(page, 'careers'), page);
});

test('links that lead nowhere: pages the site hasn’t got, places the page hasn’t got', () => {
  const page = PAGE(`${NAV([
    ['Home', 'index.html'],
    ['Menu', 'menu.html'],
    ['About', 'about.html'],
    ['Shop', 'https://shop.example.com'],
  ])}
<section id="team"><a href="#team">Team</a> <a href="#press">Press</a> <a href="#">Top</a> <a href="mailto:hi@x.co">Mail</a> <a href="about.html#story">Story</a></section>`);
  const dead = deadLinks(page, new Set(['', 'menu']));
  assert.deepEqual(
    dead.map((x) => [x.href, x.text, x.slug, x.hash]),
    [
      ['about.html', 'About', 'about', null],
      ['#press', 'Press', null, 'press'],
      ['about.html#story', 'Story', 'about', null],
    ],
  );
  assert.deepEqual(
    deadLinks(page, new Set(['', 'menu', 'about'])).map((x) => x.href),
    ['#press'],
  );
});

test('a blank page of a site starts with its navigation and footer, in step', () => {
  const sys = buildSystem({
    name: 'Lumen system',
    tokens: [{ name: '--color-accent', value: '#2f6b4f', type: 'color' }],
    components: [
      {
        key: 'nav-bar',
        name: 'Nav bar',
        markup:
          '<nav class="fc-nav-bar" data-fil-component="nav-bar"><b data-fil-part="p1">Lumen</b><a href="index.html" data-fil-part="p2">Home</a><a href="about.html" data-fil-part="p3">About</a></nav>',
        css: '.fc-nav-bar{display:flex}',
      },
      {
        key: 'site-footer',
        name: 'Site footer',
        markup:
          '<footer class="fc-site-footer" data-fil-component="site-footer"><p data-fil-part="p1">© Lumen</p></footer>',
        css: '.fc-site-footer{padding:24px}',
      },
      {
        key: 'card',
        name: 'Card',
        markup:
          '<article class="fc-card" data-fil-component="card"><h3 data-fil-part="p1">Card</h3></article>',
        css: '.fc-card{padding:8px}',
      },
    ],
  });
  const blank = PAGE(
    '<main class="fil-blank" data-name="Content"><h1>About</h1></main>',
    'About',
  );
  const page = pageInStep(withSiteChrome(blank, sys), {
    system: { text: sys, node: 'SYS' },
    slug: 'about',
  });
  const order = [...page.matchAll(/data-fil-component="([\w-]+)"/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(order, ['nav-bar', 'site-footer']);
  const body = page.slice(page.indexOf('<body'));
  assert.ok(
    body.indexOf('fc-nav-bar') < body.indexOf('fil-blank') &&
      body.indexOf('fil-blank') < body.indexOf('fc-site-footer'),
  );
  assert.match(
    page,
    /<style data-fil-components(="")?>[\s\S]*\.fc-nav-bar\{display:flex\}[\s\S]*\.fc-site-footer/,
  );
  assert.match(page, /data-fil-ch="/);
  assert.match(
    page,
    /<a\b(?=[^>]*href="about.html")(?=[^>]*aria-current="page")/,
  );
  assert.equal(withSiteChrome(page, sys), page);
  assert.equal(
    withSiteChrome(
      blank,
      buildSystem({ name: 'S', tokens: [], components: [] }),
    ),
    blank,
  );
});

test('a page’s settings are written to its head as standard tags, and undone', () => {
  const d = openDoc(PAGE('<h1>Hi</h1>', 'Untitled page'), 'html');
  assert.deepEqual(readMeta(d.doc), {
    title: 'Untitled page',
    description: '',
    image: '',
    noindex: false,
  });
  const ops = metaOps(d, {
    title: 'Menu — Lumen & Co',
    description: 'Our coffees, "roasted" weekly.',
    image: 'facet:asset/11111111-2222-4333-8444-555555555555',
    noindex: true,
  });
  const { undo } = run(d, ops);
  const out = serialize(d);
  assert.match(out, /<title>Menu — Lumen (&amp;|&) Co<\/title>/);
  assert.match(
    out,
    /<meta name="description" content="Our coffees, &quot;roasted&quot; weekly.">/,
  );
  assert.match(
    out,
    /<meta property="og:image" content="facet:asset\/11111111-2222-4333-8444-555555555555">/,
  );
  assert.match(out, /<meta name="robots" content="noindex">/);
  assert.ok(out.indexOf('name="robots"') < out.indexOf('<style>'));
  assert.doesNotMatch(out, /data-fil-id/);
  assert.deepEqual(readMeta(d.doc), {
    title: 'Menu — Lumen & Co',
    description: 'Our coffees, "roasted" weekly.',
    image: 'facet:asset/11111111-2222-4333-8444-555555555555',
    noindex: true,
  });
  run(
    d,
    metaOps(d, { description: 'Fresh beans.', noindex: false, image: '' }),
  );
  const again = serialize(d);
  assert.match(again, /<meta name="description" content="Fresh beans.">/);
  assert.doesNotMatch(again, /robots|og:image/);
  assert.deepEqual(metaOps(d, { description: 'Fresh beans.' }), []);
  const back = openDoc(PAGE('<h1>Hi</h1>', 'Untitled page'), 'html');
  const step = run(back, metaOps(back, { title: 'Menu', noindex: true }));
  run(back, step.undo);
  assert.deepEqual(readMeta(back.doc), {
    title: 'Untitled page',
    description: '',
    image: '',
    noindex: false,
  });
  assert.ok(undo.length >= 4);
});

test('a page renamed: its title follows when it was its name', () => {
  const page = PAGE('<h1>Hi</h1>', 'Untitled page');
  assert.match(
    renameTitle(page, 'Untitled page', 'Menu & more'),
    /<title>Menu &amp; more<\/title>/,
  );
  assert.equal(
    renameTitle(PAGE('<h1>Hi</h1>', 'Lumen Coffee — Roasted'), 'Lumen', 'Home'),
    PAGE('<h1>Hi</h1>', 'Lumen Coffee — Roasted'),
  );
});
