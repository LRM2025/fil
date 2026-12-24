import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANN_W,
  cardAt,
  categoryOf,
  leader,
  movedTo,
  placeFor,
} from '../../src/backend/annotations.js';

const node = { id: 'n', x: 100, y: 200, w: 300, h: 240 };

test('a note placed on a node sits beside it, level with the click, and follows it', () => {
  const place = placeFor(250, 300, node);
  assert.deepEqual(place, { node: 'n', dx: 348, dy: 82, x: 448, y: 282 });
  assert.deepEqual(cardAt(place, { ...node, x: 0, y: 0 }), { x: 348, y: 82 });
  assert.equal(placeFor(250, 900, node).dy, node.h - 40);
});

test('a note placed on empty canvas stands alone, where it was left', () => {
  const place = placeFor(40, 60, null);
  assert.deepEqual(place, { node: null, x: 40, y: 42 });
  assert.deepEqual(cardAt(place, null), { x: 40, y: 42 });
  assert.deepEqual(
    cardAt({ node: 'gone', dx: 5, dy: 5, x: 700, y: 80 }, null),
    {
      x: 700,
      y: 80,
    },
  );
});

test('moving a card keeps its offset from its node', () => {
  assert.deepEqual(movedTo({}, 520.4, 310.6, node), {
    dx: 420,
    dy: 111,
    x: 520,
    y: 311,
  });
  assert.deepEqual(movedTo({}, 10, 20, null), { x: 10, y: 20 });
});

test('the line runs from the card’s side facing the node to the node’s edge', () => {
  let { from, to } = leader({ x: 460, y: 250 }, node);
  assert.deepEqual(from, { x: 460, y: 268 });
  assert.deepEqual(to, { x: 400, y: 268 });
  ({ from, to } = leader({ x: -300, y: 100 }, node));
  assert.deepEqual(from, { x: -300 + ANN_W, y: 118 });
  assert.deepEqual(to, { x: 100, y: 200 });
});

test('a card below its node joins it top to bottom', () => {
  const { from, to } = leader({ x: 120, y: 520 }, node);
  assert.deepEqual(from, { x: 250, y: 520 });
  assert.deepEqual(to, { x: 250, y: 440 });
});

test('categories are Figma’s four, anything else a plain note', () => {
  assert.equal(categoryOf('accessibility').label, 'Accessibility');
  assert.equal(categoryOf(null).label, 'Note');
  assert.equal(categoryOf('nope').color, null);
});
