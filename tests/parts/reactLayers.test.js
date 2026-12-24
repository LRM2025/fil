import test from 'node:test';
import assert from 'node:assert/strict';
import { frameLayers } from '../../src/backend/design/reactFrame.js';
import {
  cleanLayers,
  findLayer,
  firstElement,
  definedAt,
  openAtFirst,
} from '../../src/backend/design/reactLayers.js';
import {
  labelText,
  labelLevels,
} from '../../src/backend/design/stageLayout.js';

const KEY = '__reactFiber$abc123';
function el(tag, { src, cls, text = '', alt, kids = [] } = {}) {
  const e = {
    localName: tag,
    id: '',
    attrs: {
      ...(src ? { 'data-fil-src': src } : {}),
      ...(cls ? { class: cls } : {}),
      ...(alt ? { alt } : {}),
    },
    getAttribute: (k) => e.attrs[k] ?? null,
    kids,
  };
  e.firstElementChild = kids[0] || null;
  kids.forEach((k, i) => (k.nextElementSibling = kids[i + 1] || null));
  Object.defineProperty(e, 'textContent', {
    get: () => text + kids.map((k) => k.textContent).join(''),
  });
  return e;
}
function fibers(spec, parent = null) {
  const [type, props, kids = []] = spec;
  const f = {
    type,
    return: parent,
    child: null,
    sibling: null,
    stateNode: null,
  };
  const childFibers = kids.map((k) => fibers(k, f));
  childFibers.forEach((c, i) => (c.sibling = childFibers[i + 1] || null));
  f.child = childFibers[0] || null;
  if (typeof type === 'string') {
    f.stateNode = el(type, {
      ...props,
      kids: childFibers.map((c) => c.host).filter(Boolean),
    });
    f.stateNode[KEY] = f;
    f.host = f.stateNode;
  } else f.host = childFibers.find((c) => c.host)?.host || null;
  return f;
}
function App() {}
function Hero() {}
function Card() {}
const Memo = { $$typeof: Symbol.for('react.memo'), type: Card };
function e() {}

function appDoc() {
  const root = fibers([
    null,
    {},
    [
      [
        App,
        {},
        [
          [
            'main',
            { src: 'src/App.jsx:0', cls: 'page' },
            [
              [
                Hero,
                {},
                [
                  [
                    'section',
                    { src: 'src/components/Hero.jsx:0', cls: 'hero' },
                    [
                      [
                        'h1',
                        {
                          src: 'src/components/Hero.jsx:1',
                          text: 'Lanterns for long nights',
                        },
                      ],
                    ],
                  ],
                ],
              ],
              [
                Memo,
                {},
                [
                  [
                    Card,
                    {},
                    [
                      [
                        'article',
                        { src: 'src/components/Card.jsx:0' },
                        [
                          [
                            'img',
                            {
                              src: 'src/components/Card.jsx:1',
                              alt: 'A paper lantern',
                            },
                          ],
                        ],
                      ],
                    ],
                  ],
                ],
              ],
              [
                Memo,
                {},
                [
                  [
                    Card,
                    {},
                    [
                      [
                        'article',
                        { src: 'src/components/Card.jsx:0' },
                        [
                          [
                            'img',
                            {
                              src: 'src/components/Card.jsx:1',
                              alt: 'A glass lantern',
                            },
                          ],
                        ],
                      ],
                    ],
                  ],
                ],
              ],
              [
                e,
                {},
                [
                  [
                    'div',
                    {},
                    [['p', { src: 'src/App.jsx:1', text: 'Free shipping' }]],
                  ],
                ],
              ],
            ],
          ],
        ],
      ],
    ],
  ]);
  const main = root.child.child.stateNode;
  const rootEl = { querySelector: () => main, firstElementChild: main };
  return {
    getElementById: (id) => (id === 'root' ? rootEl : null),
    body: rootEl,
  };
}

test('the layers as React has them: components, by name, holding the elements they render', () => {
  const tree = frameLayers(appDoc(), 100);
  assert.equal(tree.length, 1);
  const app = tree[0];
  assert.deepEqual(
    [app.name, app.comp, app.file],
    ['App', true, 'src/App.jsx'],
  );
  const main = app.kids[0];
  assert.deepEqual(
    [main.id, main.tag, main.name, main.kind],
    ['src/App.jsx:0#0', 'main', 'page', 'frame'],
  );
  assert.deepEqual(
    main.kids.map((k) => k.name),
    ['Hero', 'Card', 'Card', 'Free shipping'],
    'memo around Card is Card once; a minified component and an element with no src are left out, their contents kept',
  );
  const [hero, card1, card2, note] = main.kids;
  assert.equal(hero.file, 'src/components/Hero.jsx');
  assert.deepEqual(hero.kids[0].kids[0], {
    id: 'src/components/Hero.jsx:1#0',
    src: 'src/components/Hero.jsx:1',
    idx: 0,
    tag: 'h1',
    name: 'Lanterns for long nights',
    kind: 'text',
    kids: [],
  });
  assert.equal(card1.kids[0].id, 'src/components/Card.jsx:0#0');
  assert.equal(card2.kids[0].id, 'src/components/Card.jsx:0#1');
  assert.deepEqual(
    [card2.kids[0].kids[0].name, card2.kids[0].kids[0].kind],
    ['A glass lantern', 'image'],
  );
  assert.notEqual(card1.id, card2.id);
  assert.equal(note.src, 'src/App.jsx:1');
  assert.equal(
    JSON.stringify(frameLayers(appDoc(), 3)).match(/"id"/g).length,
    3,
  );
  assert.equal(
    frameLayers(
      {
        getElementById: () => ({
          querySelector: () => null,
          firstElementChild: null,
        }),
      },
      10,
    ),
    null,
  );
});

test('layers from a frame are checked: what isn’t a layer goes, ids once, sizes capped', () => {
  const got = cleanLayers([
    {
      id: 'c:App:1',
      name: 'App',
      comp: true,
      file: 'src/App.jsx',
      kids: [
        {
          src: 'src/App.jsx:0',
          idx: 0,
          tag: 'MAIN',
          name: 'page',
          kind: 'frame',
          kids: [],
        },
        { src: 'javascript:alert(1)', tag: 'a' },
        { src: 'src/App.jsx:0', idx: 0, tag: 'main' },
      ],
    },
    { comp: true, name: 'lowercase' },
    { comp: true, name: 'Evil', file: '<script>' },
    'nope',
    { src: 'src/App.jsx:2', idx: -1, tag: 'p', kind: 'virus' },
  ]);
  assert.equal(got.length, 3);
  assert.deepEqual(got[0].kids, [
    {
      id: 'src/App.jsx:0#0',
      src: 'src/App.jsx:0',
      idx: 0,
      tag: 'main',
      name: 'page',
      kind: 'frame',
      kids: [],
    },
  ]);
  assert.equal(got[1].file, null);
  assert.deepEqual([got[2].idx, got[2].kind, got[2].name], [0, 'frame', 'p']);
  assert.equal(cleanLayers(null), null);
  const many = Array.from({ length: 50 }, (_, i) => ({
    src: `src/App.jsx:${i}`,
    tag: 'p',
  }));
  assert.equal(cleanLayers(many, { max: 10 }).length, 10);
});

test('finding a layer, its first element, and where a component is defined', () => {
  const tree = cleanLayers(frameLayers(appDoc(), 100));
  const card = findLayer(tree, tree[0].kids[0].kids[2].id);
  assert.equal(card.node.name, 'Card');
  assert.deepEqual(
    card.path.map((n) => n.name),
    ['App', 'page'],
  );
  assert.equal(firstElement(card.node).id, 'src/components/Card.jsx:0#1');
  assert.equal(firstElement(tree[0]).id, 'src/App.jsx:0#0');
  assert.equal(findLayer(tree, 'nothing'), null);
  const code =
    "import './Card.css';\n\nconst price = (n) => '$' + n;\n\nexport default function Card({ item }) {\n  return <article />;\n}";
  assert.equal(definedAt(code, 'Card'), 5);
  assert.equal(definedAt('const Hero = () => <section />;', 'Hero'), 1);
  assert.equal(
    definedAt('\n\nexport const Nav = memo(function Nav() {});', 'Nav'),
    3,
  );
  assert.equal(definedAt('class Shell extends Component {}', 'Shell'), 1);
  assert.equal(definedAt('nothing here', 'Card'), 1);
  const open = openAtFirst(tree);
  assert.ok(
    open.has('root') && open.has(tree[0].id) && open.has(tree[0].kids[0].id),
  );
  assert.ok(
    !open.has(tree[0].kids[0].kids[0].id),
    'Hero, which renders only elements, stays shut',
  );
});

test('frame names on the canvas, as long as there’s room for', () => {
  assert.deepEqual(labelText('Home', 'base', 1440, 0), [
    'Home',
    'Desktop 1440',
  ]);
  assert.deepEqual(labelText('Home', 'tablet', 810, 1), ['Home', 'Tablet']);
  assert.deepEqual(labelText('Home', 'phone', 390, 2), [null, 'Phone']);
  assert.deepEqual(labelText('Home', 'base', 1440, 2), ['Home', null]);
  assert.equal(labelText('Home', 'base', 1440, 3), null);
  const frames = [
    { key: '/', bp: 'base', w: 1440 },
    { key: '/', bp: 'phone', w: 390 },
  ];
  assert.deepEqual(
    labelLevels(frames, () => 'How it works', 1),
    { base: 0, phone: 0 },
  );
  assert.deepEqual(
    labelLevels(frames, () => 'How it works', 0.2),
    { base: 0, phone: 2 },
  );
});
