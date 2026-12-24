import test from 'node:test';
import assert from 'node:assert/strict';
import {
  menuCommands,
  layerCommands,
  pageCommands,
  insertCommands,
  runCommand,
  fewerLayers,
} from '../../src/backend/design/commands.js';

const menus = [
  {
    label: 'Edit',
    items: [
      { label: 'Undo', v: 'undo', kbd: '⌘Z', disabled: true },
      { sep: true },
      { label: 'Find and replace', v: 'find', kbd: '⌘F' },
    ],
    run: (k) => 'edit:' + k,
  },
  {
    label: 'Object',
    items: [
      { label: 'Hide at Phone', v: 'hide', kbd: '⇧⌘H' },
      { label: 'Select same fill', v: 'same:fill' },
    ],
    run: (k) => 'object:' + k,
  },
];

test('a menu’s rows that are on become commands, with their keys', () => {
  const list = menuCommands(menus);
  assert.deepEqual(
    list.map((c) => c.l),
    ['Find and replace', 'Hide at Phone', 'Select same fill'],
  );
  assert.deepEqual(list[0].k, ['⌘', 'F']);
  assert.deepEqual(list[1].k, ['⇧', '⌘', 'H']);
  assert.equal(list[2].k, undefined);
  assert.deepEqual(
    list.map((c) => !!c.searched),
    [false, true, true],
  );
  assert.ok(list.every((c) => c.top && c.g === 'This page'));
});

test('commands run by what they say, with a colon in their value too', () => {
  const list = menuCommands(menus);
  assert.equal(runCommand(list[1].cmd, { menus: () => menus }), 'object:hide');
  assert.equal(
    runCommand(list[2].cmd, { menus: () => menus }),
    'object:same:fill',
  );
  const seen = [];
  const go = {
    layer: (id) => seen.push(['l', id]),
    page: (k) => seen.push(['p', k]),
    insert: (k) => seen.push(['i', k]),
  };
  runCommand('dz:l:n12', go);
  runCommand('dz:p:abc:def', go);
  runCommand('dz:i:faq', go);
  assert.deepEqual(seen, [
    ['l', 'n12'],
    ['p', 'abc:def'],
    ['i', 'faq'],
  ]);
  assert.equal(runCommand('other', go), undefined);
});

test('layers, pages and Insert’s items come up as you search', () => {
  const tree = {
    id: 'r',
    name: 'Page',
    kind: 'frame',
    kids: [
      {
        id: 'a',
        name: 'Tea card',
        kind: 'frame',
        kids: [
          { id: 'b', name: '', kids: [] },
          { id: 'c', name: 'Price', kind: 'text', kids: [] },
        ],
      },
    ],
  };
  const layers = layerCommands(tree, (k) => k);
  assert.deepEqual(
    layers.map((c) => [c.l, c.cmd, c.i]),
    [
      ['Tea card', 'dz:l:a', 'frame'],
      ['Price', 'dz:l:c', 'text'],
    ],
  );
  assert.ok(layers.every((c) => c.searched));
  assert.deepEqual(
    pageCommands([{ key: 'k', name: 'Teas' }]).map((c) => c.l),
    ['Go to Teas'],
  );
  const ins = insertCommands([
    { key: 'faq', label: 'FAQ', tip: 'FAQ', group: 'Blocks', icon: 'x' },
    { key: 'd', label: 'Describe', agent: true },
    { key: 'tt', label: 'T', tip: 'Add a thing' },
  ]);
  assert.deepEqual(
    ins.map((c) => c.l),
    ['Add FAQ', 'Add T'],
  );
});

test('a search shows no more than a dozen layers', () => {
  const list = [
    { g: 'This page' },
    ...Array.from({ length: 30 }, () => ({ g: 'Layers' })),
    { g: 'Pages' },
  ];
  const out = fewerLayers(list);
  assert.equal(out.filter((c) => c.g === 'Layers').length, 12);
  assert.equal(out.length, 14);
});
