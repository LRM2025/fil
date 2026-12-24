import test from 'node:test';
import assert from 'node:assert/strict';
import { menuFind } from '../../src/backend/menuFind.js';

const items = [
  { h: 'Add a prompt and its node' },
  { v: 'audio', label: 'Audio', sub: 'Voiceovers, sound effects and music' },
  { v: 'md', label: 'Markdown', sub: 'Headings, lists and links as you write' },
  { v: 'txt', label: 'Plain text', sub: 'Just words, no formatting' },
  { sep: 1 },
  {
    label: 'Record',
    sub: 'You, your screen or your voice',
    disabled: true,
    items: [
      { v: 'rec:camera', label: 'Camera', sub: 'You, on camera' },
      { v: 'rec:screen', label: 'Screen', sub: 'Your screen, with you in it' },
    ],
  },
  {
    label: 'Logo explorations',
    sub: 'Wordmark, Monogram and 2 more',
    items: [
      { v: 'logo:wordmark', label: 'Wordmark', sub: 'Image · 1:1' },
      { v: 'logo:monogram', label: 'Monogram', sub: 'Image · 1:1' },
    ],
  },
  {
    v: 'deck:templates',
    label: 'Slides',
    sub: 'Edit, present and export',
    items: [{ v: 'deck:blank', label: 'Blank deck' }],
  },
];

const labels = (q) => menuFind(items, q).map((it) => it.h ?? it.label);

test('an empty find leaves the menu as it is', () => {
  assert.equal(menuFind(items, ''), items);
  assert.equal(menuFind(items, '   '), items);
});

test('rows match by name or line, every word, any case', () => {
  assert.deepEqual(labels('mark'), [
    'Markdown',
    'Logo explorations',
    'Wordmark',
  ]);
  assert.deepEqual(labels('MUSIC'), ['Audio']);
  assert.deepEqual(labels('plain text'), ['Plain text']);
  assert.deepEqual(labels('zzz'), []);
});

test('a submenu row matched by its name stays itself, with its submenu', () => {
  const [slides] = menuFind(items, 'slides');
  assert.equal(slides.v, 'deck:templates');
  assert.equal(slides.items.length, 1);
});

test('items inside a submenu come up under its name, to pick at once', () => {
  assert.deepEqual(labels('wordmark'), ['Logo explorations', 'Wordmark']);
  assert.deepEqual(labels('logo mono'), ['Logo explorations', 'Monogram']);
  assert.deepEqual(labels('blank'), ['Slides', 'Blank deck']);
  const [h, kid] = menuFind(items, 'wordmark');
  assert.equal(h.h, 'Logo explorations');
  assert.equal(kid.v, 'logo:wordmark');
});

test("a closed row's items come up closed too", () => {
  const found = menuFind(items, 'camera');
  assert.deepEqual(
    found.map((it) => it.h ?? it.label),
    ['Record', 'Camera'],
  );
  assert.equal(found[1].disabled, true);
});
