import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import {
  buildSystem,
  componentsOf,
  tokensOf,
  withComponent,
} from '../../src/backend/designSystem.js';
import {
  instanceMarkup,
  mainHash,
  mainsOf,
  syncPage,
} from '../../src/backend/design/components.js';
import {
  libraryChanges,
  librariesTaken,
  linkedMains,
  readFrom,
  rekey,
  tokenLinks,
  withLibraryMain,
  withLibraryTokens,
  withLibraryUpdate,
  withoutLink,
} from '../../src/backend/design/libraries.js';

withDom();

const LIB = 'lib-node-1';
const BUTTON = {
  key: 'button',
  name: 'Button',
  markup:
    '<a class="fc-button" data-fil-component="button" data-fil-part="p1" href="#">Order</a>',
  css: '.fc-button { padding: 14px 24px; border-radius: var(--radius-pill); background: var(--color-accent); color: var(--color-on-accent); }',
};
const card = (btn) =>
  `<article class="fc-product-card" data-fil-component="product-card"><h3 class="fc-product-card__title" data-fil-part="p1">Chamomile</h3>${btn}</article>`;
const CARD = {
  key: 'product-card',
  name: 'Product card',
  markup: card(
    `<a class="fc-button" data-fil-component="button" data-fil-ch="old" data-fil-part="p2" href="#">Order</a>`,
  ),
  css: '.fc-product-card { padding: var(--space-6); border-radius: var(--radius-lg); background: var(--color-surface); font-family: var(--font-heading); }',
};
const libTokens = [
  { name: '--color-accent', value: '#4d6b4f', type: 'color' },
  { name: '--color-on-accent', value: '#ffffff', type: 'color' },
  { name: '--color-surface', value: '#fbf8f1', type: 'color' },
  { name: '--radius-pill', value: '999px', type: 'dimension' },
  { name: '--radius-lg', value: '28px', type: 'dimension' },
  { name: '--space-6', value: '24px', type: 'dimension' },
  {
    name: '--font-heading',
    value: "'Fraunces', Georgia, serif",
    type: 'fontFamily',
  },
  { name: '--color-sage', value: '#dfe6d3', type: 'color' },
];
const FONT =
  'https://fonts.googleapis.com/css2?family=Fraunces:wght@400;600&display=swap';
const library = (over = {}) => ({
  node: LIB,
  text: buildSystem({
    name: 'Kinfolk Tea system',
    tokens: over.tokens || libTokens,
    components: over.components || [BUTTON, CARD],
    fonts: [FONT],
  }),
});
const OWN_BUTTON = {
  key: 'button',
  name: 'Button',
  markup:
    '<button class="fc-button" data-fil-component="button" data-fil-part="p1">Go</button>',
  css: '.fc-button { padding: 8px; }',
};
const site = () =>
  buildSystem({
    name: 'Driftline system',
    tokens: [
      { name: '--color-accent', value: '#1f6feb', type: 'color' },
      { name: '--space-6', value: '24px', type: 'dimension' },
    ],
    components: [OWN_BUTTON],
  });

test('a main keeps where it came from in its cell, and reads it back', () => {
  const s = withComponent(site(), {
    ...CARD,
    key: 'card',
    from: `${LIB}:product-card:abc:def`,
  });
  const c = componentsOf(s).find((x) => x.key === 'card');
  assert.equal(c.from, `${LIB}:product-card:abc:def`);
  assert.deepEqual(readFrom(c.from), {
    node: LIB,
    key: 'product-card',
    hash: 'abc',
    local: 'def',
  });
  assert.equal(readFrom('nonsense'), null);
  assert.equal(componentsOf(site())[0].from, undefined);
  assert.equal(
    mainsOf(s).find((m) => m.key === 'card').from,
    `${LIB}:product-card:abc:def`,
  );
});

test('keys are renamed whole: classes, parts and instances, never a longer key', () => {
  const map = new Map([['button', 'button-2']]);
  const out = rekey(
    '.fc-button, .fc-button__label, .fc-button-group:hover, .x.fc-button > i { } <a class="fc-button fcd-1" data-fil-component="button">',
    map,
  );
  assert.equal(
    out,
    '.fc-button-2, .fc-button-2__label, .fc-button-group:hover, .x.fc-button-2 > i { } <a class="fc-button-2 fcd-1" data-fil-component="button-2">',
  );
});

test('a component from a library becomes a main here, linked, with what it holds and the variables it needs', () => {
  const lib = library();
  const r = withLibraryMain(site(), lib, 'product-card');
  assert.ok(r);
  assert.equal(r.key, 'product-card');
  assert.deepEqual(r.added, ['button-2', 'product-card']);
  const here = new Map(mainsOf(r.text).map((m) => [m.key, m]));
  assert.ok(
    here.has('button') && here.has('button-2') && here.has('product-card'),
  );
  assert.match(here.get('button').markup, /<button class="fc-button"/);
  assert.match(
    here.get('button-2').markup,
    /class="fc-button-2" data-fil-component="button-2"/,
  );
  assert.match(here.get('button-2').css, /^\.fc-button-2 \{/);
  const nested = /<a [^>]*data-fil-component="button-2"[^>]*>/.exec(
    here.get('product-card').markup,
  )[0];
  assert.match(
    nested,
    new RegExp(`data-fil-ch="${mainHash(here.get('button-2'))}"`),
  );
  assert.match(nested, /class="fc-button-2"/);
  const links = linkedMains(r.text);
  const full = new Map(mainsOf(lib.text).map((m) => [m.key, m]));
  assert.equal(links.get('product-card').node, LIB);
  assert.equal(links.get('product-card').from, 'product-card');
  assert.equal(
    links.get('product-card').hash,
    mainHash(full.get('product-card')),
  );
  assert.equal(
    links.get('product-card').local,
    mainHash(here.get('product-card')),
  );
  assert.equal(links.get('button-2').from, 'button');
  assert.deepEqual(librariesTaken(r.text), [LIB]);
  const tokens = new Map(tokensOf(r.text).map((t) => [t.name, t.value]));
  assert.equal(tokens.get('--color-accent'), '#1f6feb');
  assert.equal(tokens.get('--space-6'), '24px');
  assert.equal(tokens.get('--radius-lg'), '28px');
  assert.equal(tokens.get('--font-heading'), "'Fraunces', Georgia, serif");
  assert.ok(!tokens.has('--color-sage'));
  assert.deepEqual(r.tokens.sort(), [
    '--color-on-accent',
    '--color-surface',
    '--font-heading',
    '--radius-lg',
    '--radius-pill',
  ]);
  assert.ok(
    r.text.includes(FONT.replace(/&/g, '&amp;')) || r.text.includes(FONT),
  );
  const link = tokenLinks(r.text).get(LIB);
  assert.equal(link.all, false);
  assert.equal(link.base.get('--radius-lg'), '28px');
  const again = withLibraryMain(r.text, lib, 'product-card');
  assert.equal(again.key, 'product-card');
  assert.deepEqual(again.added, []);
  assert.equal(again.text, r.text);
  assert.equal(withLibraryMain(site(), lib, 'nope'), null);
});

test('a page’s instance of it follows an update from the library, its own changes kept', () => {
  const lib = library();
  const sys1 = withLibraryMain(site(), lib, 'product-card').text;
  const m1 = mainsOf(sys1).find((m) => m.key === 'product-card');
  const own = instanceMarkup(m1).replace(
    '<h3 class="fc-product-card__title" data-fil-part="p1">Chamomile</h3>',
    '<h3 class="fc-product-card__title" data-fil-part="p1" data-fil-o="text">Earl grey</h3>',
  );
  const page = `<!doctype html><html><head><title>Shop</title></head><body><main>${own}</main></body></html>`;
  assert.equal(syncPage(page, sys1, 'sys'), page);
  assert.equal(libraryChanges(sys1, lib).count, 0);
  const lib2 = library({
    components: [
      BUTTON,
      {
        ...CARD,
        css: CARD.css + ' .fc-product-card { border: 1px solid #e0d8c6; }',
      },
    ],
  });
  const ch = libraryChanges(sys1, lib2);
  assert.equal(ch.count, 1);
  assert.deepEqual(
    ch.mains.map((m) => [m.key, m.changed, m.edited, m.gone]).sort(),
    [
      ['button-2', false, false, false],
      ['product-card', true, false, false],
    ],
  );
  const up = withLibraryUpdate(sys1, lib2);
  assert.deepEqual(up.mains, ['product-card']);
  const m2 = mainsOf(up.text).find((m) => m.key === 'product-card');
  assert.match(m2.css, /border: 1px solid #e0d8c6/);
  assert.notEqual(mainHash(m2), mainHash(m1));
  assert.equal(libraryChanges(up.text, lib2).count, 0);
  assert.equal(
    mainsOf(up.text).find((m) => m.key === 'button').markup,
    mainsOf(sys1).find((m) => m.key === 'button').markup,
  );
  const after = syncPage(page, up.text, 'sys');
  assert.notEqual(after, page);
  assert.match(after, /Earl grey/);
  assert.match(after, new RegExp(`data-fil-ch="${mainHash(m2)}"`));
  assert.match(after, /border: 1px solid #e0d8c6/);
});

test('a main changed here is known as changed here; detached, it stays as it is', () => {
  const lib = library();
  const sys1 = withLibraryMain(site(), lib, 'product-card').text;
  const raw = componentsOf(sys1).find((c) => c.key === 'product-card');
  const edited = withComponent(sys1, {
    ...raw,
    css: raw.css + ' .fc-product-card { gap: 4px; }',
  });
  assert.equal(
    libraryChanges(edited, lib).mains.find((m) => m.key === 'product-card')
      .edited,
    true,
  );
  const free = withoutLink(edited, 'product-card');
  assert.ok(!linkedMains(free).has('product-card'));
  assert.ok(linkedMains(free).has('button-2'));
  assert.equal(
    mainsOf(free).find((m) => m.key === 'product-card').css,
    mainsOf(edited).find((m) => m.key === 'product-card').css,
  );
  const lib2 = library({
    components: [BUTTON, { ...CARD, css: CARD.css + ' .x {}' }],
  });
  assert.equal(libraryChanges(free, lib2).count, 0);
  const gone = libraryChanges(sys1, library({ components: [BUTTON] }));
  assert.equal(gone.mains.find((m) => m.key === 'product-card').gone, true);
  assert.deepEqual(
    withLibraryUpdate(sys1, library({ components: [BUTTON] })).mains,
    [],
  );
});

test('using a library’s colours and type takes them all, and its changes later, keeping one changed here', () => {
  const lib = library();
  const s1 = withLibraryTokens(site(), lib);
  const t1 = new Map(tokensOf(s1).map((t) => [t.name, t.value]));
  assert.equal(t1.get('--color-accent'), '#4d6b4f');
  assert.equal(t1.get('--color-sage'), '#dfe6d3');
  assert.equal(tokenLinks(s1).get(LIB).all, true);
  assert.ok(s1.includes('family=Fraunces'));
  assert.equal(libraryChanges(s1, lib).count, 0);
  const mine = s1.replace('--color-sage: #dfe6d3;', '--color-sage: #c9d6bf;');
  const theirs = libTokens.map((t) =>
    t.name === '--color-sage'
      ? { ...t, value: '#e6ecdc' }
      : t.name === '--color-surface'
        ? { ...t, value: '#ffffff' }
        : t,
  );
  const lib2 = library({
    tokens: [
      ...theirs,
      { name: '--color-clay', value: '#b86b4b', type: 'color' },
    ],
  });
  const ch = libraryChanges(mine, lib2);
  assert.deepEqual(
    ch.tokens.changed.map((t) => t.name),
    ['--color-surface'],
  );
  assert.deepEqual(
    ch.tokens.mine.map((x) => [x.token.name, x.here.value]),
    [['--color-sage', '#c9d6bf']],
  );
  assert.deepEqual(
    ch.tokens.added.map((t) => t.name),
    ['--color-clay'],
  );
  assert.equal(ch.count, 3);
  const up = withLibraryUpdate(mine, lib2);
  const t2 = new Map(tokensOf(up.text).map((t) => [t.name, t.value]));
  assert.equal(t2.get('--color-sage'), '#c9d6bf');
  assert.equal(t2.get('--color-surface'), '#ffffff');
  assert.equal(t2.get('--color-clay'), '#b86b4b');
  assert.deepEqual(up.kept, ['--color-sage']);
  assert.equal(libraryChanges(up.text, lib2).count, 0);
  const all = withLibraryUpdate(mine, lib2, { replaceMine: true });
  assert.equal(
    new Map(tokensOf(all.text).map((t) => [t.name, t.value])).get(
      '--color-sage',
    ),
    '#e6ecdc',
  );
  assert.deepEqual(all.kept, []);
  assert.match(up.text, /#b86b4b/);
});

test('a variable deleted here stays deleted; one a component brought in isn’t all of them', () => {
  const lib = library();
  const s1 = withLibraryMain(site(), lib, 'button').text;
  const lib2 = library({
    tokens: [
      ...libTokens,
      { name: '--color-clay', value: '#b86b4b', type: 'color' },
    ],
  });
  assert.equal(libraryChanges(s1, lib2).tokens.added.length, 0);
  const s2 = withLibraryTokens(site(), lib);
  const gone = s2.replace(/\n\s*--color-sage: #dfe6d3;[^\n]*/, '');
  assert.ok(!tokensOf(gone).some((t) => t.name === '--color-sage'));
  const lib3 = library({
    tokens: libTokens.map((t) =>
      t.name === '--color-sage' ? { ...t, value: '#000000' } : t,
    ),
  });
  assert.equal(libraryChanges(gone, lib3).count, 0);
});

test('a main’s breakpoint edits in the library come with it', () => {
  const lib = library();
  const text = lib.text
    .replace(
      'class="fc-button" data-fil-component="button"',
      'class="fc-button fd-ab12c" data-fil-component="button"',
    )
    .replace(
      '</head>',
      '<style data-fil-design>\n@media (max-width: 809px) {\n  .fd-ab12c { padding: 10px !important; }\n}\n</style>\n</head>',
    );
  const r = withLibraryMain(site(), { node: LIB, text }, 'button');
  const m = mainsOf(r.text).find((x) => x.key === r.key);
  assert.match(m.markup, /fcd-ab12c/);
  assert.match(m.css, /\.fcd-ab12c \{ padding: 10px !important; \}/);
});
