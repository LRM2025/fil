import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import { buildSystem, withComponent } from '../../src/backend/designSystem.js';
import {
  instanceMarkup,
  mainHash,
  mainsOf,
  markOwnChanges,
  markOwnIn,
  pushedMarkup,
  resetOverrideOps,
  syncPage,
  syncedMarkup,
} from '../../src/backend/design/components.js';
import { syncData } from '../../src/backend/design/dataBind.js';
import { fanOut } from '../../src/backend/design/dataEdit.js';
import { openDoc, ID } from '../../src/backend/design/designDoc.js';
import { splitSite, nameSystem } from '../../src/backend/siteFinish.js';
import { readData, plainOf } from '../../src/backend/siteData.js';

withDom();

const art = (shapes) =>
  `<div class="fc-spec-card__art" aria-hidden="true"><svg viewBox="0 0 160 140">${shapes}</svg></div>`;
const LAYERS =
  '<rect x="40" y="40" width="80" height="50"></rect><rect x="30" y="50" width="80" height="50"></rect>';
const CODE =
  '<rect x="15" y="25" width="130" height="90" rx="6"></rect><polyline points="30,60 42,70 30,80"></polyline>';
const PEOPLE =
  '<circle cx="50" cy="70" r="16"></circle><line x1="66" y1="70" x2="94" y2="70"></line><rect x="94" y="54" width="32" height="32" rx="6"></rect>';
const GAUGE =
  '<path d="M30 100 A50 50 0 0 1 130 100"></path><line x1="80" y1="100" x2="112" y2="66"></line>';

const card = (fig, title, shapes, extra = '') =>
  `<article class="fc-spec-card" data-fil-component="spec-card"${extra}><span class="fc-spec-card__fig" data-fil-part="p1" data-fil-bind="fig">${fig}</span>${art(shapes)}<div class="fc-spec-card__body"><h3 class="fc-spec-card__title" data-fil-part="p2" data-fil-bind="title">${title}</h3></div></article>`;
const MAIN = {
  key: 'spec-card',
  name: 'Spec card',
  markup: card('FIG 0.1', 'Purpose-built', LAYERS),
  css: '.fc-spec-card { padding: 24px; } .fc-spec-card__art svg { stroke: var(--color-line); fill: none; }',
};
const SYS = withComponent(
  buildSystem({
    name: 'Orbit system',
    tokens: [{ name: '--color-line', value: '#2b2f36', type: 'color' }],
    components: [],
  }),
  MAIN,
);
const main = () => mainsOf(SYS).find((m) => m.key === 'spec-card');
const DATA = {
  specs: [
    { slug: 'engineers', fig: 'FIG 0.1', title: 'Built for engineers' },
    { slug: 'agents', fig: 'FIG 0.2', title: 'Agents as teammates' },
    { slug: 'fast', fig: 'FIG 0.3', title: 'Fast by default' },
  ],
};
const plain = (data) => plainOf(readData(JSON.stringify(data), 'json'));

const doc = (html) => new DOMParser().parseFromString(html, 'text/html');
const page = (cards) =>
  `<!doctype html><html><head><title>Orbit</title><style data-fil-components>/*fil:spec-card@${mainHash(main())}*/\n${main().css}</style></head><body><div class="spec-grid" data-fil-each="specs">${cards}</div></body></html>`;
const shapes = (s) => doc(`<svg>${s}</svg>`).querySelector('svg').innerHTML;
const drawings = (html) =>
  Object.fromEntries(
    [...doc(html).querySelectorAll('article')].map((a) => [
      a.querySelector('h3').textContent,
      a.querySelector('svg').innerHTML,
    ]),
  );
const drawn = (o) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shapes(v)]));
const hashed = (i) => ` data-fil-ch="${mainHash(main())}" data-fil-i="${i}"`;

test('a drawing of its own in an instance is marked as its own, an untouched one is not', () => {
  const d = doc(
    page(
      card('FIG 0.1', 'Purpose-built', LAYERS, hashed(0)) +
        card('FIG 0.2', 'Agents as teammates', PEOPLE, hashed(1)),
    ),
  );
  const [same, own] = d.querySelectorAll('article');
  assert.equal(markOwnChanges(d, same, main()), false);
  assert.equal(same.querySelector('[data-fil-o]'), null);
  assert.equal(markOwnChanges(d, own, main()), true);
  assert.equal(own.querySelector('svg').getAttribute('data-fil-o'), 'text');
  assert.equal(own.querySelector('h3').getAttribute('data-fil-o'), 'text');
  assert.equal(
    own.querySelector('.fc-spec-card__art').hasAttribute('data-fil-o'),
    false,
  );
  const spaced = doc(
    page(
      card(
        'FIG 0.1',
        'Purpose-built',
        LAYERS.replace('<rect x="40" y="40"', '\n  <rect y="40"  x="40"'),
        hashed(0),
      ),
    ),
  );
  const sp = spaced.querySelector('article');
  assert.equal(markOwnChanges(spaced, sp, main()), false);
  const tinted = doc(
    page(
      card('FIG 0.1', 'Purpose-built', LAYERS, hashed(0)).replace(
        'class="fc-spec-card__art"',
        'class="fc-spec-card__art" style="color: red"',
      ),
    ),
  );
  markOwnChanges(tinted, tinted.querySelector('article'), main());
  assert.equal(
    tinted.querySelector('.fc-spec-card__art').getAttribute('data-fil-o'),
    'style',
  );
});

test('an own drawing (not a part) stays when the instance is brought up to a changed main', () => {
  const d = doc(
    page(card('FIG 0.2', 'Agents as teammates', PEOPLE, hashed(1))),
  );
  const inst = d.querySelector('article');
  markOwnChanges(d, inst, main());
  const changed = {
    ...main(),
    markup: main()
      .markup.replace(LAYERS, GAUGE)
      .replace('<article ', '<article style="padding: 32px" '),
    hash: 'changed',
  };
  const { html, lost } = syncedMarkup(d, inst, changed);
  assert.deepEqual(lost, []);
  const out = doc(html).querySelector('article');
  assert.equal(out.querySelector('svg').innerHTML, shapes(PEOPLE));
  assert.equal(out.querySelector('h3').textContent, 'Agents as teammates');
  assert.match(out.getAttribute('style'), /padding: 32px/);
  inst.querySelector('svg').setAttribute(ID, 's1');
  const reset = resetOverrideOps(
    d,
    inst,
    inst.querySelector('svg'),
    main(),
    'text',
  );
  assert.equal(reset[0].t, 'html');
  assert.equal(shapes(reset[0].h), shapes(LAYERS));
  const pushed = pushedMarkup(d, inst, main());
  assert.match(pushed.markup, /<circle cx="50"/);
});

test('a style of its own on a layer that is not a part stays through an update', () => {
  const d = doc(page(card('FIG 0.1', 'Purpose-built', LAYERS, hashed(0))));
  const inst = d.querySelector('article');
  const box = inst.querySelector('.fc-spec-card__art');
  box.setAttribute('style', 'color: #4ea7fc');
  box.setAttribute('data-fil-o', 'style:color');
  const { html } = syncedMarkup(d, inst, { ...main(), hash: 'changed' });
  assert.match(
    doc(html).querySelector('.fc-spec-card__art').getAttribute('style'),
    /color: #4ea7fc/,
  );
});

test('a list of instances filled in again keeps each card’s own drawing', () => {
  const text = page(
    card('FIG 0.1', 'Built for engineers', CODE, hashed(0)) +
      card('FIG 0.2', 'Agents as teammates', PEOPLE, hashed(1)) +
      card('FIG 0.3', 'Fast by default', GAUGE, hashed(2)),
  );
  const want = drawn({
    'Built for engineers': CODE,
    'Agents as teammates': PEOPLE,
    'Fast by default': GAUGE,
  });
  assert.deepEqual(drawings(syncData(text, plain(DATA))), want);
  const renamed = {
    specs: DATA.specs.map((s, i) =>
      i === 1 ? { ...s, title: 'Agents beside you' } : s,
    ),
  };
  assert.equal(
    drawings(syncData(text, plain(renamed)))['Agents beside you'],
    shapes(PEOPLE),
  );
  const moved = { specs: [DATA.specs[2], DATA.specs[0], DATA.specs[1]] };
  const out = syncData(text, plain(moved));
  assert.deepEqual(drawings(out), want);
  assert.deepEqual(
    [...doc(out).querySelectorAll('article')].map((a) => [
      a.getAttribute('data-fil-i'),
      a.querySelector('h3').textContent,
    ]),
    [
      ['0', 'Fast by default'],
      ['1', 'Built for engineers'],
      ['2', 'Agents as teammates'],
    ],
  );
  const fewer = drawings(
    syncData(text, plain({ specs: [DATA.specs[0], DATA.specs[2]] })),
  );
  assert.deepEqual(
    fewer,
    drawn({ 'Built for engineers': CODE, 'Fast by default': GAUGE }),
  );
  const more = drawings(
    syncData(
      text,
      plain({
        specs: [
          ...DATA.specs,
          { slug: 'safe', fig: 'FIG 0.4', title: 'Safe by design' },
        ],
      }),
    ),
  );
  assert.equal(Object.keys(more).length, 4);
  assert.equal(more['Safe by design'], shapes(CODE));
  assert.equal(more['Agents as teammates'], shapes(PEOPLE));
});

test('a list of plain entries still repeats its first entry', () => {
  const plainCard = (t, shapes, i) =>
    `<article data-fil-i="${i}"><h3 data-fil-bind="title">${t}</h3><svg>${shapes}</svg></article>`;
  const text = `<!doctype html><html><head><title>T</title></head><body><div data-fil-each="specs">${plainCard('Built for engineers', CODE, 0)}${plainCard('Agents as teammates', PEOPLE, 1)}</div></body></html>`;
  const out = drawings(syncData(text, plain(DATA)));
  assert.deepEqual(Object.values(out), [CODE, CODE, CODE].map(shapes));
});

test('an agent’s page with a drawing per card keeps them through the canvas’s finish', () => {
  const edited = page(
    card('FIG 0.1', 'Built for engineers', CODE, hashed(0)) +
      card('FIG 0.2', 'Agents as teammates', PEOPLE, hashed(1)) +
      card('FIG 0.3', 'Fast by default', GAUGE, hashed(2)),
  ).replace(
    '<head>',
    '<head><style data-fil-tokens data-system="SYS">:root { --color-line: #2b2f36; /* color */ }</style>',
  );
  const r = splitSite(edited, {
    name: 'Orbit',
    systemText: SYS,
    data: { text: JSON.stringify(DATA), kind: 'json' },
  });
  let out = syncPage(nameSystem(r.page, 'SYS'), SYS, 'SYS');
  out = syncData(out, plain(DATA));
  assert.deepEqual(
    drawings(out),
    drawn({
      'Built for engineers': CODE,
      'Agents as teammates': PEOPLE,
      'Fast by default': GAUGE,
    }),
  );
  const changedSys = SYS.replace('padding: 24px', 'padding: 28px');
  assert.notEqual(mainHash(mainsOf(changedSys)[0]), mainHash(main()));
  const later = syncData(syncPage(out, changedSys, 'SYS'), plain(DATA));
  assert.deepEqual(
    drawings(later),
    drawn({
      'Built for engineers': CODE,
      'Agents as teammates': PEOPLE,
      'Fast by default': GAUGE,
    }),
  );
  const bare = edited.replace(/ data-fil-ch="[^"]*"/g, '');
  const kept = syncData(syncPage(bare, SYS, 'SYS'), plain(DATA));
  assert.equal(drawings(kept)['Fast by default'], shapes(GAUGE));
});

test('a change in one card of a list of instances stays in that card; a plain list’s goes to every entry', () => {
  const d = openDoc(
    page(
      card('FIG 0.1', 'Built for engineers', CODE, hashed(0)) +
        card('FIG 0.2', 'Agents as teammates', PEOPLE, hashed(1)),
    ) + '',
    'html',
  );
  const id = (el) => el.getAttribute(ID);
  const svg = d.doc.querySelectorAll('svg')[1];
  const ops = fanOut(d, [
    { t: 'attr', id: id(svg), n: 'stroke', v: '#4ea7fc' },
  ]);
  assert.equal(ops.length, 1);
  const plainDoc = openDoc(
    `<!doctype html><html><head><title>T</title></head><body><div data-fil-each="specs"><article data-fil-i="0"><h3>A</h3><svg></svg></article><article data-fil-i="1"><h3>B</h3><svg></svg></article></div></body></html>`,
    'html',
  );
  const psvg = plainDoc.doc.querySelector('svg');
  assert.equal(
    fanOut(plainDoc, [{ t: 'attr', id: id(psvg), n: 'stroke', v: '#4ea7fc' }])
      .length,
    2,
  );
});

test('a new instance carries no own changes', () => {
  const d = doc(`<body>${instanceMarkup(main())}</body>`);
  assert.equal(markOwnChanges(d, d.querySelector('article'), main()), false);
});

test('an agent’s edit of a page apart from its parts lands with each card’s drawing marked as its own', () => {
  const edited = page(
    card('FIG 0.1', 'Built for engineers', CODE, hashed(0)) +
      card('FIG 0.2', 'Agents as teammates', PEOPLE, hashed(1)),
  );
  const marked = markOwnIn(edited, SYS);
  assert.notEqual(marked, edited);
  assert.equal(
    [...doc(marked).querySelectorAll('svg[data-fil-o="text"]')].length,
    2,
  );
  assert.equal(markOwnIn(marked, SYS), marked);
  assert.equal(
    markOwnIn(page(card('FIG 0.1', 'Purpose-built', LAYERS, hashed(0))), SYS),
    page(card('FIG 0.1', 'Purpose-built', LAYERS, hashed(0))),
  );
  const old = edited.replaceAll(mainHash(main()), 'older');
  assert.equal(markOwnIn(old, SYS), old);
  const later = syncData(
    syncPage(marked, SYS.replace('padding: 24px', 'padding: 28px'), 'SYS'),
    plain(DATA),
  );
  assert.deepEqual(
    drawings(later),
    drawn({
      'Built for engineers': CODE,
      'Agents as teammates': PEOPLE,
      'Fast by default': CODE,
    }),
  );
});
