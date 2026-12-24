import test from 'node:test';
import assert from 'node:assert/strict';
import { arrangeCanvas } from '../../src/backend/canvasArrange.js';

const sized = (list) => new Map(list.map(([id, w, h]) => [id, { w, h }]));
const overlap = (a, b) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('wired nodes go left to right as they flow, each level with what feeds it', () => {
  const rects = sized([
    ['prompt', 288, 192],
    ['hero', 336, 456],
    ['alt', 336, 456],
    ['video', 312, 360],
  ]);
  const edges = [
    { from: 'prompt', to: 'hero' },
    { from: 'prompt', to: 'alt' },
    { from: 'hero', to: 'video' },
  ];
  const { at, frames } = arrangeCanvas({
    groups: [
      { title: '', layout: 'flow', ids: ['prompt', 'hero', 'alt', 'video'] },
    ],
    rects,
    edges,
  });
  assert.equal(frames.length, 0);
  assert.deepEqual(at.get('prompt'), { x: 0, y: 0 });
  assert.deepEqual(at.get('hero'), { x: 288 + 96, y: 0 });
  assert.deepEqual(at.get('alt'), { x: 288 + 96, y: 456 + 72 });
  assert.deepEqual(at.get('video'), { x: 288 + 96 + 336 + 96, y: 0 });
});

test('what only feeds sits right before what it feeds', () => {
  const rects = sized([
    ['brief', 280, 168],
    ['image', 336, 360],
    ['page', 336, 384],
    ['ref', 288, 264],
  ]);
  const { at } = arrangeCanvas({
    groups: [
      { title: '', layout: 'flow', ids: ['brief', 'image', 'page', 'ref'] },
    ],
    rects,
    edges: [
      { from: 'brief', to: 'image' },
      { from: 'image', to: 'page' },
      { from: 'ref', to: 'page' },
    ],
  });
  assert.equal(at.get('ref').x, at.get('image').x);
  assert.ok(at.get('page').x > at.get('ref').x);
});

test('nodes wired to nothing sit in rows, and grids, rows and columns keep the order given', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const rects = sized(ids.map((id) => [id, 312, 312]));
  const grid = arrangeCanvas({
    groups: [{ title: '', layout: 'flow', ids }],
    rects,
  }).at;
  assert.deepEqual(
    ids.map((id) => grid.get(id)),
    [0, 1, 2].flatMap((r) =>
      [0, 1, 2].map((c) => ({ x: c * (312 + 48), y: r * (312 + 72) })),
    ),
  );
  const row = arrangeCanvas({
    groups: [{ title: '', layout: 'row', ids }],
    rects,
  }).at;
  assert.ok(ids.every((id) => row.get(id).y === 0));
  const column = arrangeCanvas({
    groups: [{ title: '', layout: 'column', ids }],
    rects,
  }).at;
  assert.ok(
    ids.every(
      (id, i) => column.get(id).x === 0 && column.get(id).y === i * (312 + 72),
    ),
  );
});

test('groups with a title get a section around them, side by side, none overlapping', () => {
  const groups = Array.from({ length: 6 }, (_, g) => ({
    title: g === 5 ? '' : `Set ${g + 1}`,
    layout: 'flow',
    ids: Array.from({ length: g + 1 }, (_, i) => `${g}-${i}`),
  }));
  const rects = sized(
    groups.flatMap((g) =>
      g.ids.map((id, i) => [id, 280 + (i % 2) * 56, 200 + i * 37]),
    ),
  );
  const edges = groups.flatMap((g) =>
    g.ids.slice(1).map((id, i) => ({ from: g.ids[i], to: id })),
  );
  const { at, frames, box } = arrangeCanvas({
    groups,
    rects,
    edges,
    origin: { x: 1003, y: -490 },
  });
  assert.deepEqual(
    frames.map((f) => [f.group, f.title]),
    [0, 1, 2, 3, 4].map((i) => [i, `Set ${i + 1}`]),
  );
  assert.deepEqual([box.x, box.y], [1008, -480]);
  for (const [, p] of at) assert.ok(p.x % 24 === 0 && p.y % 24 === 0);
  const rect = (id) => ({ ...at.get(id), ...rects.get(id) });
  for (const f of frames)
    for (const g of groups)
      for (const id of g.ids) {
        const r = rect(id),
          inside =
            r.x >= f.x + 48 &&
            r.y >= f.y + 120 &&
            r.x + r.w <= f.x + f.w - 48 &&
            r.y + r.h <= f.y + f.h - 48;
        assert.equal(inside, g === groups[f.group], `${id} in ${f.title}`);
      }
  frames.forEach((a, i) =>
    frames.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b))),
  );
  const all = [...at.keys()].map(rect);
  all.forEach((a, i) =>
    all.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b))),
  );
  assert.ok(box.w > box.h * 0.8);
});

test('a loop of links still lays out', () => {
  const rects = sized([
    ['a', 280, 200],
    ['b', 280, 200],
    ['c', 280, 200],
  ]);
  const { at } = arrangeCanvas({
    groups: [{ title: 'Loop', layout: 'flow', ids: ['a', 'b', 'c'] }],
    rects,
    edges: [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'c', to: 'a' },
    ],
  });
  assert.equal(at.size, 3);
  const xs = new Set([...at.values()].map((p) => `${p.x},${p.y}`));
  assert.equal(xs.size, 3);
});
