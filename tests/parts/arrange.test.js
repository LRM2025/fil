import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  alignBoxes,
  distributeBoxes,
  rowsOf,
  tidyBoxes,
} from '../../src/backend/design/arrange.js';

const box = (id, x, y, w, h) => ({ id, x, y, w, h });
const moved = (boxes, moves) =>
  boxes.map((b) => [
    b.id,
    b.x + (moves[b.id]?.dx || 0),
    b.y + (moves[b.id]?.dy || 0),
  ]);

test('several layers line up along the box around them', () => {
  const b = [box('a', 10, 0, 20, 10), box('b', 50, 30, 40, 10)];
  assert.deepEqual(moved(b, alignBoxes(b, 'l')), [
    ['a', 10, 0],
    ['b', 10, 30],
  ]);
  assert.deepEqual(moved(b, alignBoxes(b, 'r')), [
    ['a', 70, 0],
    ['b', 50, 30],
  ]);
  assert.deepEqual(moved(b, alignBoxes(b, 'c')), [
    ['a', 40, 0],
    ['b', 30, 30],
  ]);
  assert.deepEqual(moved(b, alignBoxes(b, 't')), [
    ['a', 10, 0],
    ['b', 50, 0],
  ]);
  assert.deepEqual(moved(b, alignBoxes(b, 'b')), [
    ['a', 10, 30],
    ['b', 50, 30],
  ]);
  assert.deepEqual(moved(b, alignBoxes(b, 'm')), [
    ['a', 10, 15],
    ['b', 50, 15],
  ]);
  assert.deepEqual(alignBoxes([b[0]], 'l'), {});
});

test('distributing evens the gaps and leaves the ends alone', () => {
  const b = [
    box('a', 0, 0, 10, 10),
    box('b', 15, 0, 10, 10),
    box('c', 90, 0, 10, 10),
  ];
  const m = distributeBoxes(b, 'x');
  assert.deepEqual(moved(b, m), [
    ['a', 0, 0],
    ['b', 45, 0],
    ['c', 90, 0],
  ]);
  const w = [
    box('a', 0, 0, 10, 10),
    box('c', 30, 0, 30, 10),
    box('b', 90, 0, 10, 10),
  ];
  assert.deepEqual(moved(w, distributeBoxes(w, 'x')), [
    ['a', 0, 0],
    ['c', 35, 0],
    ['b', 90, 0],
  ]);
  const shuffled = [b[2], b[0], b[1]];
  assert.deepEqual(distributeBoxes(shuffled, 'x').b, { dx: 30, dy: 0 });
  const v = [
    box('a', 0, 0, 10, 10),
    box('b', 0, 12, 10, 10),
    box('c', 0, 100, 10, 10),
  ];
  assert.deepEqual(moved(v, distributeBoxes(v, 'y')), [
    ['a', 0, 0],
    ['b', 0, 50],
    ['c', 0, 100],
  ]);
  assert.deepEqual(distributeBoxes(b.slice(0, 2), 'x'), {});
});

test('layers read as rows', () => {
  const b = [
    box('b', 120, 4, 100, 50),
    box('a', 0, 0, 100, 50),
    box('c', 0, 90, 100, 50),
  ];
  assert.deepEqual(
    rowsOf(b).map((r) => r.items.map((x) => x.id)),
    [['a', 'b'], ['c']],
  );
});

test('tidying evens rows up to the gaps most of them have', () => {
  const b = [
    box('a', 0, 0, 100, 50),
    box('b', 120, 6, 100, 50),
    box('c', 244, -2, 100, 50),
    box('d', 3, 90, 100, 50),
    box('e', 118, 92, 100, 50),
  ];
  const m = tidyBoxes(b);
  const at = Object.fromEntries(moved(b, m).map(([id, x, y]) => [id, [x, y]]));
  assert.deepEqual(at.a, [0, -2]);
  assert.deepEqual(at.b, [120, -2]);
  assert.deepEqual(at.c, [240, -2]);
  assert.equal(at.d[0], 0);
  assert.equal(at.e[0], 120);
  assert.equal(at.d[1], at.e[1]);
  const o = [box('a', 0, 0, 100, 50), box('b', 60, 0, 100, 50)];
  const out = Object.fromEntries(
    moved(o, tidyBoxes(o)).map(([id, x]) => [id, x]),
  );
  assert.equal(out.b, 100);
  assert.deepEqual(tidyBoxes([o[0]]), {});
});
