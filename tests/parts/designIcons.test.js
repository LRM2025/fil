import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import * as LIB from '../../src/data/iconLibrary.js';
import {
  ICON,
  POPULAR,
  iconList,
  iconOf,
  iconAttrs,
  iconSvg,
  searchIcons,
  namedFor,
  iconLabel,
} from '../../src/backend/design/icons.js';
import { BLOCK_ITEMS } from '../../src/backend/design/blocks.js';
import {
  SECTION_KINDS,
  sectionLook,
} from '../../src/backend/design/sections.js';

withDom();

const list = iconList(LIB);
const dom = (html) =>
  new DOMParser().parseFromString(
    `<!doctype html><html><body>${html}</body></html>`,
    'text/html',
  ).body.firstElementChild;

test('the library has Lucide’s icons and brands’ logos, each drawn on a 24 × 24 grid', () => {
  const outline = list.filter((i) => !i.brand);
  const brands = list.filter((i) => i.brand);
  assert.ok(outline.length > 1500, `${outline.length} icons`);
  assert.ok(brands.length >= 100, `${brands.length} logos`);
  assert.equal(new Set(list.map((i) => i.id)).size, list.length);
  for (const i of list) {
    assert.match(i.id, /^(lucide|brand):[a-z0-9-]+$/);
    assert.ok(i.label && i.body, i.id);
    assert.ok(
      !/<(script|style|a|foreignObject|image)\b|on[a-z]+=|javascript:/i.test(
        i.body,
      ),
      i.id,
    );
  }
  for (const n of POPULAR)
    assert.ok(
      list.some((i) => i.id === 'lucide:' + n),
      n,
    );
  for (const b of [
    'brand:x',
    'brand:instagram',
    'brand:youtube',
    'brand:github',
    'brand:tiktok',
    'brand:dribbble',
  ])
    assert.ok(
      list.some((i) => i.id === b),
      b,
    );
});

test('a search finds an icon by its name first, then by a word for it', () => {
  const names = (q, o) => searchIcons(list, q, o).map((i) => i.name);
  assert.equal(names('heart')[0], 'heart');
  assert.equal(names('Arrow right')[0], 'arrow-right');
  assert.ok(names('shopping').includes('shopping-cart'));
  assert.ok(names('love').includes('heart'));
  assert.deepEqual(names('git', { brands: true }).slice(0, 2), [
    'github',
    'gitlab',
  ]);
  assert.ok(!names('git').includes('github'));
  assert.equal(
    searchIcons(list, '').length,
    list.filter((i) => !i.brand).length,
  );
  assert.deepEqual(names('zzzz-nothing'), []);
});

test('an icon goes on the page drawn in currentColor, saying which it is', () => {
  const heart = list.find((i) => i.id === 'lucide:heart');
  const el = dom(iconSvg(heart));
  assert.equal(el.localName, 'svg');
  assert.equal(el.getAttribute(ICON), 'lucide:heart');
  assert.equal(el.getAttribute('stroke'), 'currentColor');
  assert.equal(el.getAttribute('fill'), 'none');
  assert.equal(el.getAttribute('width'), '24');
  assert.equal(el.getAttribute('aria-hidden'), 'true');
  assert.equal(el.getAttribute('data-name'), 'Heart');
  assert.ok(el.querySelector('path'));
  const gh = list.find((i) => i.id === 'brand:github');
  const g = dom(iconSvg(gh, { size: 32 }));
  assert.equal(g.getAttribute('fill'), 'currentColor');
  assert.equal(g.getAttribute('stroke'), null);
  assert.equal(g.getAttribute('width'), '32');
  assert.equal(g.getAttribute('data-name'), 'GitHub');
});

test('a swap keeps the stroke it had, and clears an outline’s for a logo', () => {
  const star = list.find((i) => i.id === 'lucide:star');
  assert.equal(iconAttrs(star, { stroke: '1.5' })['stroke-width'], '1.5');
  const x = list.find((i) => i.id === 'brand:x');
  const a = iconAttrs(x);
  assert.equal(a.fill, 'currentColor');
  assert.equal(a.stroke, null);
  assert.equal(a['stroke-linecap'], null);
  assert.deepEqual(iconOf('brand:x'), { set: 'brand', name: 'x', brand: true });
  assert.equal(iconOf('<svg>'), null);
  assert.equal(namedFor('lucide:heart', 'Heart'), true);
  assert.equal(namedFor('lucide:heart', 'Like button'), false);
  assert.equal(namedFor('brand:buymeacoffee', 'Buy Me a Coffee'), true);
  assert.equal(namedFor(null, null), true);
  assert.equal(namedFor(null, 'Logo'), false);
  assert.equal(iconLabel('lucide:arrow-up-right'), 'Arrow up right');
});

test('the icons in blocks and sections are the library’s, so they swap', () => {
  const ids = new Set(list.map((i) => i.id));
  const ctx = {
    id: (s) => s,
    pages: [],
    brand: 'Orbit',
    pics: [],
    lists: [
      { list: null, key: 'posts', name: 'posts', choices: [], sorts: [] },
    ],
    look: sectionLook([]),
  };
  const html = [
    ...BLOCK_ITEMS.filter((i) => !i.embed).map(
      (i) =>
        i.make(ctx, i.ask ? 'https://buy.stripe.com/test_x' : undefined).html,
    ),
    ...SECTION_KINDS.flatMap((k) => k.layouts.map((l) => l.make(ctx).html)),
  ].join('');
  const marked = [...html.matchAll(/<svg data-fil-icon="([^"]+)"/g)].map(
    (m) => m[1],
  );
  assert.ok(marked.length >= 10);
  for (const m of marked) assert.ok(ids.has(m), m);
  assert.equal((html.match(/<svg\b/g) || []).length, marked.length);
});
