import test from 'node:test';
import assert from 'node:assert/strict';
import { searchCanvasNodes } from '../../src/backend/commandSearch.js';

const canvases = [
  { id: 'autumn', name: 'Autumn launch' },
  { id: 'winter', name: 'Winter ideas' },
];
const node = (id, name, type = 'doc', extra = {}) => ({
  id,
  content: { type, name },
  ...extra,
});

test('node names match from the first character, ignoring case and outer spaces', () => {
  const items = { autumn: [node('brief', 'Launch brief')] };
  for (const q of ['l', 'LaUnCh', '  launch brief  ', 'brief']) {
    assert.deepEqual(searchCanvasNodes(canvases, items, q), [
      {
        node: 'brief',
        canvas: 'autumn',
        name: 'Launch brief',
        kind: 'doc',
        canvasName: 'Autumn launch',
      },
    ]);
  }
  assert.deepEqual(
    searchCanvasNodes(canvases, items, 'autumn'),
    [],
    'canvas names do not masquerade as node matches',
  );
  assert.deepEqual(searchCanvasNodes(canvases, items, '  '), []);
  assert.deepEqual(searchCanvasNodes(canvases, items, 'unmatched'), []);
});

test('duplicate names keep distinct canvas and node destinations', () => {
  const items = {
    autumn: [node('a', 'Launch brief'), node('b', 'Launch brief')],
    winter: [node('c', 'Launch brief')],
  };
  assert.deepEqual(
    searchCanvasNodes(canvases, items, 'launch').map((n) => [n.canvas, n.node]),
    [
      ['autumn', 'a'],
      ['autumn', 'b'],
      ['winter', 'c'],
    ],
  );
  assert.equal(searchCanvasNodes(canvases, items, 'launch', 2).length, 2);
});

test('stale, trashed and non-node index entries never appear', () => {
  const items = {
    autumn: [
      node('deleted', 'Launch brief', 'doc', { deleted: true }),
      node('edge', 'Launch link', 'edge'),
      node('section', 'Launch section', 'section'),
      node('annotation', 'Launch note', 'annotation'),
      { id: 'broken', content: null },
      node('nameless', null),
      node('live', 'Launch prompt', 'note'),
    ],
    stale: [node('stale', 'Launch brief')],
    trash: [node('trash', 'Launch brief')],
  };
  const available = [
    ...canvases,
    { id: 'trash', name: 'Trash', deleted_at: '2026-10-18' },
  ];
  assert.deepEqual(
    searchCanvasNodes(available, items, 'launch').map((n) => [n.node, n.kind]),
    [['live', 'text']],
  );
  assert.deepEqual(
    searchCanvasNodes(canvases, {}, 'launch'),
    [],
    'unloaded canvases',
  );
});

test('named files, generation nodes, documents and video edits are searchable without outputs', () => {
  const kinds = [
    'note',
    'text',
    'image',
    'video',
    '3d',
    'code',
    'audio',
    'asset',
    'doc',
    'movie',
  ];
  const items = {
    autumn: kinds.map((kind) => node(kind, 'Launch ' + kind, kind)),
  };
  assert.equal(
    searchCanvasNodes(canvases, items, 'launch').length,
    kinds.length,
  );
});
