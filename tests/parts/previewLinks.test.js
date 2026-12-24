import test from 'node:test';
import assert from 'node:assert/strict';
import {
  guardLinks,
  isExternal,
  linkSlug,
  pageFor,
  pageSlug,
} from '../../src/backend/previewLinks.js';

test('a preview’s links name pages by slug, and other sites stay other sites', () => {
  for (const [href, slug] of [
    ['about.html', 'about'],
    ['/about', 'about'],
    ['./about/', 'about'],
    ['about.html#team', 'about'],
    ['/pricing?plan=pro', 'pricing'],
    ['index.html', ''],
    ['/', ''],
    ['home.htm', ''],
    ['https://example.com/about', null],
    ['//cdn.example.com/x', null],
    ['mailto:hi@example.com', null],
    ['tel:+15551234', null],
    ['data:text/html,hi', null],
  ])
    assert.equal(linkSlug(href), slug, href);
  assert.ok(
    isExternal('https://x.dev') &&
      isExternal('mailto:a@b.c') &&
      !isExternal('about.html'),
  );
  assert.equal(pageSlug('Ember & Oak — Café'), 'ember-and-oak-cafe');
  const pages = [
    { name: 'Ember & Oak' },
    { name: 'Pricing page' },
    { name: 'About us' },
  ];
  assert.equal(pageFor('pricing.html', pages).name, 'Pricing page');
  assert.equal(pageFor('/pricing-page', pages).name, 'Pricing page');
  assert.equal(pageFor('ember-oak.html', pages).name, 'Ember & Oak');
  assert.equal(pageFor('about-us', pages).name, 'About us');
  assert.equal(pageFor('index.html', pages).name, 'Ember & Oak');
  assert.equal(
    pageFor('index.html', [...pages, { name: 'Home' }]).name,
    'Home',
  );
  assert.equal(pageFor('careers.html', pages), null);
  assert.equal(pageFor('https://example.com', pages), null);
});

test('the link guard goes first in the page’s head, and only in the preview', () => {
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>x</title></head><body><a href="about.html">About</a></body></html>';
  const out = guardLinks(html);
  assert.match(
    out,
    /^<!doctype html><html lang="en"><head><script data-fil-guard>/,
  );
  assert.ok(
    out.endsWith(
      '<meta charset="utf-8"><title>x</title></head><body><a href="about.html">About</a></body></html>',
    ),
  );
  assert.match(guardLinks('<p>no head</p>'), /^<script data-fil-guard>/);
  assert.doesNotMatch(out.slice(0, out.indexOf('</script>')), /<\/script/i);
});
