import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import { resolveAgentMedia } from '../../server/agentMedia.js';
import { askedPage } from '../../src/backend/design/agentOutline.js';
import { buildSystem, componentsOf } from '../../src/backend/designSystem.js';
import {
  withNavLink,
  withFooterLink,
  withFooterHome,
  homeLinks,
  placesOf,
  footerLinks,
  currentLinks,
  deadLinks,
} from '../../src/backend/siteFinish.js';

withDom();

test('a new page of the site is planned as a page, not an edit', () => {
  const raw = {
    reply: '',
    page: {
      name: ' “Philosophy.” ',
      prompt: '  A page on forma’s thesis:\n monolithic, silent.  ',
    },
    edit: true,
    look: [0],
    media: [
      {
        kind: 'image',
        target: null,
        prompt: 'Concrete',
        alt: '',
        name: 'Hero',
        shape: '16:9',
        size: 'large',
        transparent: false,
      },
    ],
  };
  assert.deepEqual(resolveAgentMedia(raw, [], 1, { newPage: true }), {
    page: {
      name: 'Philosophy',
      prompt: 'A page on forma’s thesis: monolithic, silent.',
    },
    edit: false,
    media: [],
    look: [],
  });
  assert.equal(resolveAgentMedia(raw, [], 1).page, undefined);
  assert.equal(resolveAgentMedia(raw, [], 1).edit, true);
  assert.deepEqual(
    resolveAgentMedia({ ...raw, reply: 'It’s in Pages already.' }, [], 0, {
      newPage: true,
    }),
    { reply: 'It’s in Pages already.', edit: false, media: [], look: [] },
  );
  assert.deepEqual(
    resolveAgentMedia(
      {
        reply: '',
        page: { name: '', prompt: '' },
        edit: true,
        look: [],
        media: [],
      },
      [],
      0,
      { newPage: true },
    ),
    { edit: true, media: [], look: [] },
  );
});

test('a page asked for in so many words is named without the planner', () => {
  const pages = {
    'Create a contact page': 'Contact',
    "Let's create the philosophy page": 'Philosophy',
    'Let’s create the philosophy page.': 'Philosophy',
    'add a pricing page': 'Pricing',
    'Make an About Us page with our story': 'About Us',
    'Can you create another page for a blog page? Add a button that goes to the blog':
      'Blog',
    'add a page called FAQ': 'FAQ',
    'make a new page about our team': 'Team',
    'add a page for case studies': 'Case Studies',
    'create a contact page and link it in the footer': 'Contact',
    'build a careers page: open roles, perks': 'Careers',
  };
  for (const [asked, name] of Object.entries(pages))
    assert.equal(askedPage(asked), name, asked);
  for (const asked of [
    'add a section to the page',
    'make the home page darker',
    'make the contact page bigger',
    'Create a landing page for forma',
    'add a contact form to this page',
    'Can you set up the SEO for the page?',
    "don't create a new page, add a section",
    'create a new page',
    'create another page',
    'add a team section about the page',
  ])
    assert.equal(askedPage(asked), '', asked);
});

const NAV = (links) => ({
  key: 'site-nav',
  name: 'Site nav',
  css: '.site-nav { display: flex; }',
  markup: `<nav class="site-nav" data-fil-component="site-nav"><a href="index.html" data-fil-part="p1">forma</a>${links}</nav>`,
});
const navLinks = (sys) => {
  const doc = new DOMParser().parseFromString(
    `<!doctype html><html><body>${componentsOf(sys).find((m) => m.key === 'site-nav').markup}</body></html>`,
    'text/html',
  );
  return [...doc.querySelectorAll('a')].map((a) => [
    a.textContent.trim(),
    a.getAttribute('href'),
  ]);
};

test('a one-page site’s link to a part of the page goes to the new page instead', () => {
  const sys = buildSystem({
    name: 'forma system',
    components: [
      NAV(
        '<a href="#index" data-fil-part="p2">Index</a> <a href="#philosophy" data-fil-part="p3">Philosophy</a> <a href="#architecture" data-fil-part="p4">Architecture</a>',
      ),
    ],
  });
  const next = withNavLink(sys, { name: 'Philosophy', slug: 'philosophy' });
  assert.ok(next);
  assert.deepEqual(navLinks(next), [
    ['forma', 'index.html'],
    ['Index', 'index.html#index'],
    ['Philosophy', 'philosophy.html'],
    ['Architecture', 'index.html#architecture'],
  ]);
  assert.equal(
    withNavLink(next, { name: 'Philosophy', slug: 'philosophy' }),
    null,
  );
});

test('a page the navigation doesn’t name yet gets a link of its own', () => {
  const sys = buildSystem({
    name: 'forma system',
    components: [
      NAV(' <a href="#philosophy" data-fil-part="p2">Philosophy</a>'),
    ],
  });
  const next = withNavLink(sys, { name: 'Geometry', slug: 'geometry' });
  assert.deepEqual(navLinks(next), [
    ['forma', 'index.html'],
    ['Philosophy', 'index.html#philosophy'],
    ['Geometry', 'geometry.html'],
  ]);
});

test('a link to a part of the home page isn’t the home page’s current link', () => {
  const page =
    '<!doctype html><html><head></head><body><nav><a href="index.html">forma</a><a href="index.html#index">Index</a><a href="philosophy.html">Philosophy</a></nav></body></html>';
  const current = (text) =>
    [...text.matchAll(/<a\b([^>]*)>([^<]*)/g)]
      .filter((m) => /aria-current="page"/.test(m[1]))
      .map((m) => m[2]);
  assert.deepEqual(current(currentLinks(page, '')), ['forma']);
  assert.deepEqual(current(currentLinks(page, 'philosophy')), ['Philosophy']);
});

test('a new page asked for in the footer, or with a change on another page, says so apart from its brief', () => {
  const raw = (page) => ({
    reply: '',
    page,
    remove: { name: '' },
    edit: false,
    look: [],
    media: [],
  });
  const pages = ['Home', 'About', 'Pricing'];
  const plain = resolveAgentMedia(
    raw({
      name: 'Contact',
      prompt: 'A contact page.',
      footer: false,
      also: '',
      alsoOn: '',
    }),
    [],
    0,
    { newPage: true, pages },
  );
  assert.deepEqual(plain.page, { name: 'Contact', prompt: 'A contact page.' });
  const footer = resolveAgentMedia(
    raw({
      name: 'Contact',
      prompt: 'A contact page.',
      footer: true,
      also: '',
      alsoOn: '',
    }),
    [],
    0,
    { newPage: true, pages },
  );
  assert.deepEqual(footer.page, {
    name: 'Contact',
    prompt: 'A contact page.',
    footer: true,
  });
  const here = resolveAgentMedia(
    raw({
      name: 'Careers',
      prompt: 'Open roles.',
      footer: false,
      also: 'Point the hero’s button at careers.html.',
      alsoOn: '',
    }),
    [],
    0,
    { newPage: true, pages },
  );
  assert.deepEqual(here.page, {
    name: 'Careers',
    prompt: 'Open roles.',
    also: 'Point the hero’s button at careers.html.',
  });
  const there = resolveAgentMedia(
    raw({
      name: 'Team',
      prompt: 'The people.',
      footer: false,
      also: 'Link team.html from the intro.',
      alsoOn: 'the about page',
    }),
    [],
    0,
    { newPage: true, pages },
  );
  assert.deepEqual(there.page, {
    name: 'Team',
    prompt: 'The people.',
    also: 'Link team.html from the intro.',
    alsoOn: 'About',
  });
  const nowhere = resolveAgentMedia(
    raw({
      name: 'Team',
      prompt: 'The people.',
      footer: false,
      also: 'Link it.',
      alsoOn: 'Blog',
    }),
    [],
    0,
    { newPage: true, pages },
  );
  assert.equal(nowhere.page.alsoOn, undefined);
});

const FOOTER = (links) => ({
  key: 'site-footer',
  name: 'Site footer',
  css: '',
  markup: `<footer class="site-footer" data-fil-component="site-footer"><p data-fil-part="p1">© Orbit</p><div class="links">${links}</div></footer>`,
});
test('a new page linked from the site’s footer, as from its navigation', () => {
  const sys = buildSystem({
    name: 'Orbit system',
    components: [
      NAV('<a href="about.html" data-fil-part="p2">About</a>'),
      FOOTER(
        '<a href="privacy.html" data-fil-part="p2">Privacy</a> <a href="terms.html" data-fil-part="p3">Terms</a>',
      ),
    ],
  });
  const next = withFooterLink(sys, { name: 'Contact', slug: 'contact' });
  const doc = new DOMParser().parseFromString(
    `<!doctype html><html><body>${componentsOf(next).find((m) => m.key === 'site-footer').markup}</body></html>`,
    'text/html',
  );
  assert.deepEqual(
    [...doc.querySelectorAll('a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]),
    [
      ['Privacy', 'privacy.html'],
      ['Terms', 'terms.html'],
      ['Contact', 'contact.html'],
    ],
  );
  assert.equal(footerLinks(next, 'contact'), true);
  assert.deepEqual(navLinks(next), navLinks(sys));
  assert.equal(
    withFooterLink(next, { name: 'Contact', slug: 'contact' }),
    null,
  );
  const bare = buildSystem({
    name: 'Orbit system',
    components: [NAV('<a href="about.html" data-fil-part="p2">About</a>')],
  });
  assert.equal(
    withFooterLink(bare, { name: 'Contact', slug: 'contact' }),
    null,
  );
  assert.equal(footerLinks(bare, 'contact'), false);
});

test('a menu of list items gets the new page as an item of its own', () => {
  const nav = {
    key: 'nav-bar',
    name: 'Nav bar',
    css: '',
    markup: `<nav class="fc-nav-bar" data-fil-component="nav-bar"><a href="index.html" class="fc-nav-bar__brand" data-fil-part="p1"><span>forma</span></a><div class="fc-nav-bar__group"><ul class="fc-nav-bar__links">
  <li><a href="index.html" class="fc-nav-bar__link" data-fil-part="p3">Index</a></li>
  <li><a href="#philosophy" class="fc-nav-bar__link" data-fil-part="p4">Philosophy</a></li>
  <li><a href="#process" class="fc-nav-bar__link" data-fil-part="p7">Geometry</a></li>
</ul><div class="fc-nav-bar__actions"><a href="#early-access" class="fc-nav-bar__cta" data-fil-part="p8"><span>Acquire Build</span></a></div></div></nav>`,
  };
  const footer = {
    key: 'site-footer',
    name: 'Site footer',
    css: '',
    markup: `<footer class="fc-site-footer" data-fil-component="site-footer"><div><h3>Navigation</h3><ul><li><a href="index.html" class="fc-site-footer__link">00 / Index</a></li><li><a href="#philosophy" class="fc-site-footer__link">01 / Philosophy</a></li><li><a href="#architecture" class="fc-site-footer__link">02 / Specifications</a></li></ul></div><div><h3>Editions</h3><ul><li><a href="#early-access" class="fc-site-footer__link">macOS Universal</a></li><li><a href="#early-access" class="fc-site-footer__link">Linux AppImage</a></li><li><a href="#process" class="fc-site-footer__link">Local Model Weights</a></li></ul></div></footer>`,
  };
  const sys = buildSystem({ name: 'forma system', components: [nav, footer] });
  const parse = (key, s) =>
    new DOMParser().parseFromString(
      `<!doctype html><html><body>${componentsOf(s).find((m) => m.key === key).markup}</body></html>`,
      'text/html',
    );
  const next = withNavLink(sys, { name: 'Contact', slug: 'contact' });
  const doc = parse('nav-bar', next);
  assert.deepEqual(
    [...doc.querySelectorAll('ul > li > a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
      a.className,
    ]),
    [
      ['Index', 'index.html', 'fc-nav-bar__link'],
      ['Philosophy', 'index.html#philosophy', 'fc-nav-bar__link'],
      ['Geometry', 'index.html#process', 'fc-nav-bar__link'],
      ['Contact', 'contact.html', 'fc-nav-bar__link'],
    ],
  );
  assert.equal(
    doc.querySelector('a[href="contact.html"]').getAttribute('data-fil-part'),
    'p9',
  );
  assert.equal(doc.querySelectorAll('.fc-nav-bar__cta').length, 1);
  assert.equal(doc.querySelectorAll('.fc-nav-bar__actions a').length, 1);
  const withFooter = parse(
    'site-footer',
    withFooterLink(next, { name: 'Contact', slug: 'contact' }),
  );
  assert.deepEqual(
    [...withFooter.querySelectorAll('ul')].map(
      (ul) => ul.querySelectorAll('li').length,
    ),
    [4, 3],
  );
  assert.equal(
    withFooter.querySelector('ul li:last-child a').getAttribute('href'),
    'contact.html',
  );
});

test('a new page’s links to parts of the home page go there', () => {
  const footer = {
    key: 'site-footer',
    name: 'Site footer',
    css: '',
    markup: `<footer class="fc-site-footer" data-fil-component="site-footer"><ul><li><a href="index.html">00 / Index</a></li><li><a href="#philosophy">01 / Philosophy</a></li><li><a href="#top">Back to top</a></li><li><a href="#topics">Topics</a></li></ul><a href="mailto:atelier@forma.browser">atelier@forma.browser</a></footer>`,
  };
  const sys = buildSystem({ name: 'forma system', components: [footer] });
  const homed = withFooterHome(sys);
  const links = [
    ...new DOMParser()
      .parseFromString(
        `<!doctype html><html><body>${componentsOf(homed).find((m) => m.key === 'site-footer').markup}</body></html>`,
        'text/html',
      )
      .querySelectorAll('a'),
  ].map((a) => a.getAttribute('href'));
  assert.deepEqual(links, [
    'index.html',
    'index.html#philosophy',
    '#top',
    'index.html#topics',
    'mailto:atelier@forma.browser',
  ]);
  assert.equal(withFooterHome(homed), null);

  const home =
    '<!doctype html><html><head></head><body><section id="hero"></section><section id="early-access"></section><section id="interfaces"></section></body></html>';
  const page = `<!doctype html><html><head></head><body>
<header class="fc-nav-bar" data-fil-component="nav-bar"><a href="#early-access">Acquire Build</a></header>
<section id="hero"><a href="#early-access">Download Apple Silicon</a> <a href="#interfaces">Inspect UI</a> <a href="#hero">Up</a> <a href="#contact-form">Write</a> <a href="#nowhere">Gone</a></section>
<section id="contact-form"></section></body></html>`;
  const next = homeLinks(page, placesOf(home));
  const hrefs = [
    ...new DOMParser().parseFromString(next, 'text/html').querySelectorAll('a'),
  ].map((a) => [a.textContent, a.getAttribute('href')]);
  assert.deepEqual(hrefs, [
    ['Acquire Build', '#early-access'],
    ['Download Apple Silicon', 'index.html#early-access'],
    ['Inspect UI', 'index.html#interfaces'],
    ['Up', '#hero'],
    ['Write', '#contact-form'],
    ['Gone', '#nowhere'],
  ]);
  assert.deepEqual(
    deadLinks(next, new Set(['', 'contact'])).map((l) => l.href),
    ['#early-access', '#nowhere'],
  );
  assert.equal(homeLinks(next, placesOf(home)), next);
});
