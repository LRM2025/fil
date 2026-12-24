import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import { openDoc, run } from '../../src/backend/design/designDoc.js';
import { saveNote } from '../../src/backend/design/saveNote.js';

withDom();
const PAGE = `<!doctype html><html><head><title>Lumen</title></head><body><section data-name="Hero"><h1>Lumen Coffee</h1><p>Roasted weekly.</p></section><div data-name="Promo">Sale</div></body></html>`;

test('a save names its text, its styles by layer, and what was added or deleted', () => {
  const d = openDoc(PAGE, 'html');
  const id = (sel) => d.doc.querySelector(sel).getAttribute('data-fil-id');
  const step = (ops) => {
    const r = run(d, ops);
    return { ops: r.done, undo: r.undo };
  };
  const steps = [
    step([{ t: 'html', id: id('h1'), h: 'Lumen Coffee Co.' }]),
    { ops: [{ t: 'style', id: id('h1'), p: 'font-size', v: '72px' }] },
    { ops: [{ t: 'style', id: id('h1'), p: 'color', v: '#333' }] },
    step([{ t: 'remove', id: id('[data-name="Promo"]') }]),
  ];
  assert.equal(
    saveNote(d, steps),
    'Text “Lumen Coffee Co.” · Deleted Promo · Lumen Coffee Co.: font size, colour',
  );
  assert.equal(saveNote(d, []), null);
  const more = [
    ...steps,
    step([
      {
        t: 'insert',
        parent: id('section'),
        before: null,
        h: '<p data-name="Note">New</p>',
      },
    ]),
    { ops: [{ t: 'style', id: id('p'), p: 'padding-top', v: '4px' }] },
  ];
  assert.match(saveNote(d, more), / · 2 more$/);
});

test('the head and stylesheets are named, never quoted as code', () => {
  const d = openDoc(
    '<!doctype html><html><head><title>Lumen</title><style data-fil-tokens>:root { --color-bg: #fff; }</style><style data-fil-components>/*fil:nav@abc*/\n.fc-nav{}</style></head><body><h1>Hi</h1></body></html>',
    'html',
  );
  const id = (sel) => d.doc.querySelector(sel).getAttribute('data-fil-id');
  const steps = [
    {
      ops: [
        {
          t: 'html',
          id: id('style[data-fil-tokens]'),
          h: ':root { --color-bg: #000; }',
        },
      ],
    },
    {
      ops: [
        {
          t: 'html',
          id: id('style[data-fil-components]'),
          h: '/*fil:nav@def*/',
        },
      ],
    },
    { ops: [{ t: 'html', id: id('title'), h: 'Lumen Coffee' }] },
  ];
  const said = saveNote(d, steps);
  assert.equal(said, 'Design system values · Component styles · Title “Lumen”');
  assert.ok(!/[{}]|--color|\/\*/.test(said));
});

test('a design system’s style guide, written again from its tokens, isn’t quoted', () => {
  const d = openDoc(
    '<!doctype html><html><head><meta name="fil-system" content="1"><title>Orbit system</title><style data-fil-tokens>:root { --color-bg: #08090a; }</style></head><body><section data-fil-gen="colours"><h2>Colours</h2><div><b>color-bg</b><i>#08090a</i></div></section><section data-fil-gen="type"><h2>Type</h2><p>heading The quick brown fox</p></section></body></html>',
    'html',
  );
  const id = (sel) => d.doc.querySelector(sel).getAttribute('data-fil-id');
  const steps = [
    {
      ops: [
        {
          t: 'html',
          id: id('style[data-fil-tokens]'),
          h: ':root { --color-bg: #120a03; }',
        },
      ],
    },
    {
      ops: [
        {
          t: 'html',
          id: id('[data-fil-gen="colours"]'),
          h: '<h2>Colours</h2><div><b>color-bg</b><i>#120a03</i></div>',
        },
      ],
    },
    {
      ops: [
        {
          t: 'html',
          id: id('[data-fil-gen="type"] p'),
          h: 'heading The quick brown fox',
        },
      ],
    },
  ];
  assert.equal(saveNote(d, steps), 'Design system values');
});

test('a whole file put in its place says what it was when it’s named (a library’s update)', () => {
  const d = openDoc(PAGE, 'html');
  assert.equal(
    saveNote(d, [{ swap: { before: d, after: d } }]),
    'The whole page',
  );
  assert.equal(
    saveNote(d, [
      {
        swap: { before: d, after: d, note: 'Updated Button from Kinfolk Shop' },
      },
    ]),
    'Updated Button from Kinfolk Shop',
  );
  assert.equal(saveNote(d, [{ ops: [], undo: [], site: true }]), null);
});
