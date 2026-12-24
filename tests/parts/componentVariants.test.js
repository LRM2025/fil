import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import {
  buildSystem,
  componentHash,
  componentsOf,
  withComponent,
  withTokens,
} from '../../src/backend/designSystem.js';
import {
  instanceMarkup,
  mainHash,
  mainsOf,
  pickable,
  propsOf,
  propOps,
  pushedMarkup,
  resetOverrideOps,
  syncedMarkup,
  variantOf,
  ownChanges,
} from '../../src/backend/design/components.js';
import { pageInStep } from '../../src/backend/siteSync.js';

withDom();

const CARD = {
  key: 'card',
  name: 'Product card',
  markup:
    '<article class="fc-card" data-fil-component="card"><h3 data-fil-part="p1">Sunrise</h3><p data-fil-part="p2">Citrus</p><span class="badge" data-fil-part="p3" hidden>New</span></article>',
  css: '.fc-card { padding: 20px; border: 1px solid var(--color-line); }',
};
const FEATURED =
  '<article class="fc-card" data-fil-component="card" style="border-color: var(--color-accent); border-width: 2px"><h3 data-fil-part="p1">Sunrise</h3><p data-fil-part="p2">Citrus</p><span class="badge" data-fil-part="p3">New</span></article>';
const HOVER =
  '<article class="fc-card" data-fil-component="card" style="transform: translateY(-2px); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12)"><h3 data-fil-part="p1" style="color: var(--color-accent)">Sunrise</h3><p data-fil-part="p2">Citrus</p><span class="badge" data-fil-part="p3" hidden>New</span></article>';
const TOKENS = [
  { name: '--color-line', value: '#e3dbd0', type: 'color' },
  { name: '--color-accent', value: '#b4532a', type: 'color' },
];
const withVariants = (variants) =>
  buildSystem({
    name: 'Lumen system',
    tokens: TOKENS,
    components: [{ ...CARD, variants }],
  });
const doc = () =>
  new DOMParser().parseFromString(
    '<!doctype html><html><head></head><body></body></html>',
    'text/html',
  );
const el = (d, html) => {
  const box = d.createElement('div');
  box.innerHTML = html;
  return box.firstElementChild;
};

test('a main’s variants are read back from its cell, each named, its labels left out', () => {
  const sys = withVariants([
    { name: 'Featured', markup: FEATURED },
    { name: 'Hover', markup: HOVER },
  ]);
  assert.match(sys, /<small data-fil-label>Default<\/small>/);
  assert.match(
    sys,
    /<small data-fil-label>Featured<\/small>\n<article class="fc-card" data-fil-component="card" style="[^"]*" data-fil-variant="Featured">/,
  );
  assert.match(sys, /data-fil-name="Product card" data-name="Product card">/);
  const [c] = componentsOf(sys);
  assert.equal(c.markup, CARD.markup);
  assert.deepEqual(
    c.variants.map((v) => v.name),
    ['Featured', 'Hover'],
  );
  assert.match(
    c.variants[0].markup,
    /^<article[^>]*data-fil-variant="Featured"/,
  );
  assert.equal(withComponent(sys, c), sys);
  const plain = buildSystem({ name: 'S', tokens: TOKENS, components: [CARD] });
  assert.equal(componentsOf(plain)[0].markup, CARD.markup);
  assert.equal(componentsOf(plain)[0].variants, undefined);
  assert.ok(!/data-fil-label/.test(plain));
});

test('a main without variants keeps its hash, so pages made before aren’t updated for nothing', () => {
  const plain = buildSystem({ name: 'S', tokens: TOKENS, components: [CARD] });
  const [m] = mainsOf(plain);
  assert.equal(mainHash(m), componentHash(CARD.markup, CARD.css));
  const a = mainsOf(withVariants([{ name: 'Featured', markup: FEATURED }]))[0];
  const b = mainsOf(
    withVariants([
      { name: 'Featured', markup: FEATURED.replace('2px', '3px') },
    ]),
  )[0];
  assert.notEqual(mainHash(a), mainHash(m));
  assert.notEqual(mainHash(a), mainHash(b));
});

test('an instance shows the variant it picks, and keeps it and its own changes through updates', () => {
  const d = doc();
  const [m] = mainsOf(withVariants([{ name: 'Featured', markup: FEATURED }]));
  assert.deepEqual(
    pickable(m).map((v) => v.name),
    ['Featured'],
  );
  const inst = el(d, instanceMarkup(m, 'Featured'));
  assert.equal(inst.getAttribute('data-fil-variant'), 'Featured');
  assert.equal(variantOf(inst, m), 'Featured');
  assert.match(inst.getAttribute('style'), /border-width: 2px/);
  inst.querySelector('h3').textContent = 'Night owl';
  inst.querySelector('h3').setAttribute('data-fil-o', 'text');
  const [m2] = mainsOf(
    withVariants([
      { name: 'Featured', markup: FEATURED.replace('2px', '4px') },
    ]),
  );
  const next = el(d, syncedMarkup(d, inst, m2).html);
  assert.equal(next.getAttribute('data-fil-variant'), 'Featured');
  assert.match(next.getAttribute('style'), /border-width: 4px/);
  assert.equal(next.querySelector('h3').textContent, 'Night owl');
  assert.equal(next.getAttribute('data-fil-ch'), mainHash(m2));
  const [m3] = mainsOf(
    buildSystem({ name: 'S', tokens: TOKENS, components: [CARD] }),
  );
  const back = el(d, syncedMarkup(d, inst, m3).html);
  assert.equal(back.hasAttribute('data-fil-variant'), false);
  assert.equal(back.hasAttribute('style'), false);
  assert.equal(back.querySelector('h3').textContent, 'Night owl');
});

test('a variant renamed in its system: the instances that showed it still do, by its new name', () => {
  const sys = withVariants([
    {
      name: 'Highlight',
      markup: FEATURED.replace(
        '<article ',
        '<article data-fil-aka="Featured" ',
      ),
    },
  ]);
  const [m] = mainsOf(sys);
  const d = doc();
  const inst = el(
    d,
    FEATURED.replace(
      '<article ',
      '<article data-fil-variant="Featured" data-fil-ch="old" ',
    ),
  );
  assert.equal(variantOf(inst, m), 'Highlight');
  const next = el(d, syncedMarkup(d, inst, m).html);
  assert.equal(next.getAttribute('data-fil-variant'), 'Highlight');
  assert.equal(next.hasAttribute('data-fil-aka'), false);
  assert.match(sys, /data-fil-aka="Featured"/);
});

test('the Hover variant is the main’s hover state: :hover CSS on its instances, not a variant to pick', () => {
  const [m] = mainsOf(withVariants([{ name: 'Hover', markup: HOVER }]));
  assert.deepEqual(pickable(m), []);
  assert.match(m.css, /\/\*fil:hover\*\//);
  assert.match(
    m.css,
    /\.fc-card:hover \{ transform: translateY\(-2px\) !important; box-shadow: 0 8px 24px rgba\(0, 0, 0, 0\.12\) !important; \}/,
  );
  assert.match(
    m.css,
    /\.fc-card:hover > :nth-child\(1\) \{ color: var\(--color-accent\) !important; \}/,
  );
  assert.match(
    m.css,
    /:where\(\.fc-card\) \{ transition: transform 0\.2s ease, box-shadow 0\.2s ease; \}/,
  );
  const d = doc();
  assert.equal(
    el(d, instanceMarkup(m, 'Hover')).hasAttribute('data-fil-variant'),
    false,
  );
});

test('the Design tab and the server bring a page’s instances up to date the same way', () => {
  const before = mainsOf(
    buildSystem({ name: 'S', tokens: TOKENS, components: [CARD] }),
  )[0];
  const sys = withVariants([
    { name: 'Featured', markup: FEATURED },
    { name: 'Hover', markup: HOVER },
  ]);
  const d = doc();
  const a = el(d, instanceMarkup(before));
  const b = el(d, instanceMarkup(before));
  b.setAttribute('data-fil-variant', 'Featured');
  b.querySelector('p').textContent = 'Dark chocolate';
  b.querySelector('p').setAttribute('data-fil-o', 'text');
  const page = withTokens(
    `<!doctype html><html><head><title>Shop</title><style data-fil-components>\n/*fil:card@${mainHash(before)}*/\n${before.css}\n</style></head><body><main>${a.outerHTML}${b.outerHTML}</main></body></html>`,
    TOKENS,
    { system: 'SYS' },
  );
  const server = pageInStep(page, { system: { text: sys, node: 'SYS' } });
  const [m] = mainsOf(sys);
  const client = [a, b].map((x) => syncedMarkup(d, x, m).html);
  const got = [
    ...new DOMParser()
      .parseFromString(server, 'text/html')
      .querySelectorAll('[data-fil-component]'),
  ].map((x) => x.outerHTML);
  assert.deepEqual(got, client);
  assert.match(got[1], /data-fil-variant="Featured"/);
  assert.match(got[1], /Dark chocolate/);
  assert.match(server, /\.fc-card:hover \{/);
  assert.equal(
    pageInStep(server, { system: { text: sys, node: 'SYS' } }),
    server,
  );
});

test('a layer of a main made a property is listed on its instances, its value kept through updates', () => {
  const d = doc();
  const root = el(
    d,
    CARD.markup.replace(/<(\w+)/g, (m, t) => m),
  );
  [root, ...root.querySelectorAll('*')].forEach((e, i) =>
    e.setAttribute('data-fil-id', 'n' + i),
  );
  const h3 = root.querySelector('h3');
  const ops = propOps(h3, root, 'text', 'Title');
  assert.deepEqual(ops, [
    { t: 'attr', id: 'n1', n: 'data-fil-prop', v: 'text:Title' },
  ]);
  h3.setAttribute('data-fil-prop', 'text:Title');
  const badge = root.querySelector('.badge');
  badge.setAttribute('data-fil-prop', 'visible:Show badge');
  const wrap = el(
    d,
    '<div class="fc-x" data-fil-component="x"><div><img src="a.png"></div></div>',
  );
  wrap
    .querySelectorAll('*')
    .forEach((e, i) => e.setAttribute('data-fil-id', 'w' + i));
  const imgOps = propOps(wrap.querySelector('img'), wrap, 'image', 'Photo');
  assert.deepEqual(imgOps[1], {
    t: 'attr',
    id: 'w1',
    n: 'data-fil-part',
    v: 'p1',
  });
  for (const e of [root, ...root.querySelectorAll('*')])
    e.removeAttribute('data-fil-id');
  const sys = buildSystem({
    name: 'S',
    tokens: TOKENS,
    components: [{ ...CARD, markup: root.outerHTML }],
  });
  const [m] = mainsOf(sys);
  const inst = el(d, instanceMarkup(m));
  assert.deepEqual(
    propsOf(inst).map((p) => `${p.kind}:${p.name}`),
    ['text:Title', 'visible:Show badge'],
  );
  inst.querySelector('.badge').removeAttribute('hidden');
  inst.querySelector('.badge').setAttribute('data-fil-o', 'hidden');
  const [m2] = mainsOf(
    buildSystem({
      name: 'S',
      tokens: TOKENS,
      components: [
        {
          ...CARD,
          markup: root.outerHTML,
          css: CARD.css + ' .fc-card h3 { margin: 0; }',
        },
      ],
    }),
  );
  const next = el(d, syncedMarkup(d, inst, m2).html);
  assert.equal(next.querySelector('.badge').hasAttribute('hidden'), false);
});

test('an instance’s changes pushed to its main, and one change of its own reset', () => {
  const d = doc();
  const sys = withVariants([{ name: 'Featured', markup: FEATURED }]);
  const raw = componentsOf(sys)[0];
  const [m] = mainsOf(sys);
  const inst = el(d, instanceMarkup(m, 'Featured'));
  [inst, ...inst.querySelectorAll('*')].forEach((e, i) =>
    e.setAttribute('data-fil-id', 'i' + i),
  );
  const h3 = inst.querySelector('h3');
  h3.setAttribute('style', 'color: red; letter-spacing: 1px');
  h3.setAttribute('data-fil-o', 'style:color style:letter-spacing');
  h3.setAttribute('class', 'fd-ab12');
  assert.deepEqual([...ownChanges(h3).props], ['color', 'letter-spacing']);
  const p = pushedMarkup(d, inst, raw);
  assert.equal(p.variant, 'Featured');
  assert.equal(p.count, 1);
  assert.match(
    p.markup,
    /<h3 (?=[^>]*data-fil-part="p1")(?=[^>]*style="color: red; letter-spacing: 1px")[^>]*>Sunrise<\/h3>/,
  );
  assert.ok(!/data-fil-(id|o|ch|variant)=|fd-ab12/.test(p.markup), p.markup);
  const ops = resetOverrideOps(d, inst, h3, m, 'style:color');
  assert.deepEqual(ops, [
    { t: 'style', id: 'i1', p: 'color', v: '' },
    { t: 'attr', id: 'i1', n: 'data-fil-o', v: 'style:letter-spacing' },
  ]);
  h3.textContent = 'Mine';
  h3.setAttribute('data-fil-o', 'text');
  assert.deepEqual(resetOverrideOps(d, inst, h3, m, 'text'), [
    { t: 'html', id: 'i1', h: 'Sunrise' },
    { t: 'attr', id: 'i1', n: 'data-fil-o', v: null },
  ]);
});

test('a model making a page reads a component’s variants, not its hover state', async () => {
  const { composeSystem } = await import('../../src/backend/designSystem.js');
  const read = composeSystem(
    withVariants([
      { name: 'Featured', markup: FEATURED },
      { name: 'Hover', markup: HOVER },
    ]),
  );
  assert.match(
    read,
    /Its variant "Featured": an instance shows it as this markup \(data-fil-variant="Featured" on its root\)/,
  );
  assert.ok(!/variant "Hover"/.test(read));
});

test('set_component keeps a main’s variants when it changes its CSS', () => {
  const sys = withVariants([{ name: 'Featured', markup: FEATURED }]);
  const had = componentsOf(sys)[0];
  const next = withComponent(sys, {
    ...had,
    css: had.css + ' .fc-card { margin: 0; }',
  });
  assert.deepEqual(
    componentsOf(next)[0].variants.map((v) => v.name),
    ['Featured'],
  );
});
