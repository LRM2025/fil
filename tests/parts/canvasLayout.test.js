import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findBeside,
  findSpot,
  insertColumn,
} from '../../src/backend/canvasLayout.js';

const W = 336,
  GAP = 72,
  H = 364;
const node = (id, x, y = 0, w = W, h = 480) => ({ id, x, y, w, h });

function apply(nodes, { dx, moving }) {
  const set = new Set(moving);
  return nodes.map((n) => (set.has(n.id) ? { ...n, x: n.x + dx } : n));
}
const overlaps = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function insert({ nodes, edges = [], target, left = [], h = H }) {
  const t = nodes.find((n) => n.id === target);
  const refs = left.map((id) => nodes.find((n) => n.id === id));
  const out = insertColumn({
    nodes,
    edges,
    target: t,
    left: refs,
    w: W,
    h,
    gap: GAP,
  });
  const after = apply(nodes, out);
  const column = { id: 'new', x: out.x, y: t.y, w: W, h };
  for (const n of after)
    assert.ok(!overlaps(column, n), `the new column covers ${n.id}`);
  return { ...out, after: new Map(after.map((n) => [n.id, n])) };
}

test('a node sitting between the reference and the 3D node is pushed right, not covered', () => {
  const nodes = [
    node('photo', 0),
    node('armchair', 408, 0, W, 496),
    node('3d', 816),
    node('beyond', 1224, 40, 280, 193),
  ];
  const edges = [
    { from: 'photo', to: 'armchair' },
    { from: 'photo', to: '3d' },
  ];
  const out = insert({ nodes, edges, target: '3d', left: ['photo'] });
  assert.equal(out.x, 408);
  assert.equal(out.dx, 408);
  assert.deepEqual(new Set(out.moving), new Set(['armchair', '3d', 'beyond']));
  assert.equal(out.after.get('photo').x, 0);
  assert.equal(out.after.get('armchair').x, 816);
  assert.equal(out.after.get('3d').x, 1224);
  assert.equal(out.after.get('beyond').x, 1632);
});

test('a clear, wide gap takes the new node without moving anything', () => {
  const nodes = [node('photo', 0), node('3d', 816)];
  const out = insert({ nodes, target: '3d', left: ['photo'] });
  assert.equal(out.x, 408);
  assert.equal(out.dx, 0);
  assert.deepEqual(out.moving, []);
});

test('a tight gap pushes the target, its row and what it feeds', () => {
  const nodes = [
    node('photo', 0),
    node('3d', 408),
    node('rig', 816, 0, 280),
    node('animate', 600, 900, 280),
    node('other', 600, 1600),
  ];
  const edges = [
    { from: 'photo', to: '3d' },
    { from: '3d', to: 'animate' },
  ];
  const out = insert({ nodes, edges, target: '3d', left: ['photo'] });
  assert.equal(out.x, 408);
  assert.equal(out.dx, 408);
  assert.deepEqual(new Set(out.moving), new Set(['3d', 'rig', 'animate']));
  assert.equal(out.after.get('other').x, 600);
});

test('pushing a node in the gap also pushes what it would run into', () => {
  const nodes = [
    node('photo', 0),
    node('armchair', 408, 0, W, 900),
    node('3d', 816),
    node('lamp', 816, 600, 280, 200),
  ];
  const out = insert({ nodes, target: '3d', left: ['photo'] });
  assert.ok(out.moving.includes('lamp'));
  const a = out.after.get('armchair'),
    l = out.after.get('lamp');
  assert.ok(!overlaps(a, l));
});

test('without a reference on its left the new node takes the target’s place', () => {
  const nodes = [node('3d', 400, 100), node('next', 808, 100)];
  const out = insert({ nodes, target: '3d' });
  assert.equal(out.x, 400);
  assert.equal(out.dx, 408);
  assert.deepEqual(new Set(out.moving), new Set(['3d', 'next']));
});

test('a node below the target that a tall column reaches is pushed too', () => {
  const nodes = [
    node('photo', 0),
    node('page', 408, 0, 340, 400),
    node('below', 408, 700, 280, 200),
  ];
  const out = insert({
    nodes,
    target: 'page',
    left: ['photo'],
    h: 364 * 3 + 36 * 2,
  });
  assert.ok(out.moving.includes('below'));
  assert.equal(out.after.get('photo').x, 0);
});

test('references are never moved, even when downstream of what moves', () => {
  const nodes = [node('photo', 0), node('armchair', 408), node('3d', 816)];
  const edges = [
    { from: 'photo', to: '3d' },
    { from: 'armchair', to: 'photo' },
  ];
  const out = insert({ nodes, edges, target: '3d', left: ['photo'] });
  assert.ok(!out.moving.includes('photo'));
  assert.equal(out.after.get('photo').x, 0);
});

const snap = (v) => Math.round(v / 24) * 24;
function placeAll(rects, n, [x, y, w, h, dir]) {
  const taken = [...rects],
    out = [];
  for (let i = 0; i < n; i++) {
    const [sx, sy] = findSpot(taken, x, y, w, h, dir);
    const r = { id: `new ${i + 1}`, x: snap(sx), y: snap(sy), w, h };
    taken.push(r);
    out.push(r);
  }
  return out;
}
function assertApart(made, rects) {
  for (const m of made)
    for (const r of [...rects, ...made])
      if (r !== m)
        assert.ok(!overlaps(m, r), `${m.id} at ${m.x}, ${m.y} covers ${r.id}`);
}
const PAGE = { id: 'page', x: 360, y: 0, w: 340, h: 380 };
const BESIDE = [PAGE.x + PAGE.w + 72, PAGE.y, W, 360, 'right'];

test('one picture beside a page on an empty canvas goes level with it, as before', () => {
  assert.deepEqual(findSpot([PAGE], ...BESIDE), [772, 0]);
});

test('pictures a request starts together each get their own spot beside the page', () => {
  const made = placeAll([PAGE], 3, BESIDE);
  assert.deepEqual(
    made.map((m) => [m.x, m.y]),
    [
      [768, 0],
      [1128, 0],
      [1488, 0],
    ],
  );
  assertApart(made, [PAGE]);
});

test('on a crowded canvas pictures never land on a node', () => {
  const img = (id, x, y) => ({ id, x, y, w: W, h: 440 });
  const stride = [
    img('a', 240, -912),
    img('b', 1296, -912),
    img('c', 768, -888),
    img('d', 0, -432),
    img('e', 1536, -432),
    img('f', 528, -408),
    img('g', 1008, -408),
    { id: 'log', x: -464, y: 0, w: 260, h: 220 },
    PAGE,
    img('h', 1128, 0),
    img('i', 1488, 0),
    img('j', 1848, 0),
    img('k', 2208, 0),
    img('l', 2568, 0),
    img('m', 2928, 0),
    { id: 'prompt', x: 0, y: 48, w: 280, h: 180 },
    img('n', 768, 600),
    img('o', 1128, 624),
    img('p', 384, 696),
    { id: 'system', x: -72, y: 768, w: 340, h: 620 },
    img('q', 768, 1152),
    { id: 'data', x: -72, y: 1488, w: 340, h: 620 },
  ];
  for (const rects of [stride, [...stride, img('pile', 768, 0)]]) {
    const made = placeAll(rects, 3, BESIDE);
    assertApart(made, rects);
    assert.equal(new Set(made.map((m) => `${m.x},${m.y}`)).size, 3);
  }
});

test('a column with no room anywhere near goes on below everything in it', () => {
  const wall = [];
  for (let col = -5; col <= 5; col++)
    for (let row = -3; row <= 8; row++)
      wall.push({
        id: `${col},${row}`,
        x: col * 308,
        y: row * 400,
        w: 280,
        h: 360,
      });
  const made = placeAll(wall, 2, [0, 0, 280, 260, true]);
  assertApart(made, wall);
  for (const m of made) assert.equal(m.x, 0);
  assert.ok(made.every((m) => m.y > 8 * 400 + 360));
});

test('a kept picture lands right beside its source, whatever is around it', () => {
  const source = { x: 0, y: 0, w: 400, h: 300 };
  const box = { x: 0, y: 0, r: 400, b: 300 };
  assert.deepEqual(findBeside([source], box, 340, 300), [472, 0]);
  const section = { x: 460, y: -600, w: 3000, h: 1800 };
  const [x, y] = findBeside([source, section], box, 340, 300);
  const far = Math.max(Math.abs(x), Math.abs(y));
  assert.ok(far < 700, `${x}, ${y}`);
  assert.ok(
    x + 340 < section.x ||
      x > section.x + section.w ||
      y + 300 < section.y ||
      y > section.y + section.h,
    'outside it',
  );
  assert.ok(
    x + 340 < source.x ||
      x > source.x + source.w ||
      y + 300 < source.y ||
      y > source.y + source.h,
    'clear of its source',
  );
});
