import test from 'node:test';
import assert from 'node:assert/strict';
import {
  byLastEdit,
  fingerprint,
  focusOf,
  hasSnapshot,
  outdated,
  parseSnapshot,
  pickSnapshots,
  snapshotName,
  STALE,
} from '../../src/backend/canvasThumb.js';

const C1 = '0d4c2f1e-1111-4a2b-8c3d-9e8f7a6b5c4d';
const C2 = '7f3e9a10-2222-4b5c-9d6e-0f1a2b3c4d5e';
const node = (over = {}) => ({
  id: 'n1',
  kind: 'image',
  shown: 'image',
  gen: true,
  x: 10,
  y: 20,
  w: 300,
  h: 436,
  asset: { id: 'a1', kind: 'image', thumb: 'https://x/t.webp' },
  ...over,
});
const board = (nodes, links = []) => ({ nodes, links });

test('a snapshot name carries its canvas, fingerprint, nodes and last edit', () => {
  const name = snapshotName(C1, 'k3x9z', 7, '2026-10-03T06:00:59.900Z', 'webp');
  assert.equal(name, `${C1}.k3x9z.7.1791007259.webp`);
  assert.deepEqual(parseSnapshot(name), {
    canvas: C1,
    sig: 'k3x9z',
    nodes: 7,
    edited: '2026-10-03T06:00:59.000Z',
  });
  for (const bad of [
    'thumb.webp',
    `${C1}.k3x9z.7.1791007259.svg`,
    `${C1}.K3X9Z.7.1791007259.webp`,
    `../${C1}.k3x9z.7.1791007259.webp`,
  ])
    assert.equal(parseSnapshot(bad), null);
});

test('the fingerprint changes only with what the snapshot draws', () => {
  const a = fingerprint(board([node()]));
  assert.equal(a, fingerprint(board([node()])));
  assert.equal(a, fingerprint(board([node({ x: 10.2, name: 'Hero' })])));
  for (const other of [
    node({ x: 40 }),
    node({ w: 320 }),
    node({ asset: { id: 'a2', kind: 'image', thumb: 'https://x/u.webp' } }),
    node({ asset: { id: 'a1', kind: 'image' } }),
  ])
    assert.notEqual(a, fingerprint(board([other])));
  assert.notEqual(a, fingerprint(board([node()], [{ from: 'n1', to: 'n2' }])));
});

test('each canvas keeps its newest snapshot and lists the older ones', () => {
  const name = (c, sig, t) => snapshotName(c, sig, 3, t, 'webp');
  const { newest, older } = pickSnapshots([
    { name: name(C1, 'a', '2026-10-01'), created_at: '2026-10-01T00:00:00Z' },
    { name: name(C1, 'b', '2026-10-02'), created_at: '2026-10-02T00:00:00Z' },
    { name: name(C2, 'c', '2026-10-01'), created_at: '2026-10-01T00:00:00Z' },
    { name: 'unrelated.png', created_at: '2026-10-03T00:00:00Z' },
  ]);
  assert.deepEqual([...newest.keys()].sort(), [C1, C2].sort());
  assert.equal(newest.get(C1).sig, 'b');
  assert.deepEqual(older, [name(C1, 'a', '2026-10-01')]);
});

test('a drawing someone saved already, newest or not, isn’t saved again', () => {
  const t = '2026-10-23T05:16:45Z';
  const files = pickSnapshots([
    {
      name: snapshotName(C1, 'a', 5, t, 'webp'),
      created_at: '2026-10-23T05:16:52Z',
    },
    {
      name: snapshotName(C1, 'b', 5, t, 'webp'),
      created_at: '2026-10-23T05:23:35Z',
    },
    {
      name: snapshotName(C2, 'a', 5, t, 'png'),
      created_at: '2026-10-23T05:00:00Z',
    },
  ]);
  assert.equal(outdated(files.newest.get(C1), 'a', t), true);
  assert.equal(hasSnapshot(files, C1, 'a', 5, t), true);
  assert.equal(hasSnapshot(files, C1, 'b', 5, t), true);
  assert.equal(hasSnapshot(files, C2, 'a', 5, t), true);
  assert.equal(hasSnapshot(files, C1, 'c', 5, t), false);
  assert.equal(hasSnapshot(files, C1, 'a', 6, t), false);
  assert.equal(hasSnapshot(files, C1, 'a', 5, '2026-10-26T00:00:00Z'), false);
  assert.equal(hasSnapshot(pickSnapshots([]), C1, 'a', 5, t), false);
});

test('a snapshot is redrawn when it changed or the canvas was edited since', () => {
  const at = '2026-10-03T06:00:00.000Z';
  const saved = { sig: 'abc', edited: at };
  assert.ok(outdated(undefined, 'abc', at));
  assert.ok(outdated(saved, 'abd', at));
  assert.ok(!outdated(saved, 'abc', at));
  const later = (ms) => new Date(Date.parse(at) + ms).toISOString();
  assert.ok(!outdated(saved, 'abc', later(STALE - 1000)));
  assert.ok(outdated(saved, 'abc', later(STALE + 1000)));
});

test('a chosen thumbnail redraws the snapshot, and only it changes the fingerprint', () => {
  const plain = fingerprint(board([node(), node({ id: 'n2', x: 400 })]));
  assert.equal(
    plain,
    fingerprint({
      ...board([node(), node({ id: 'n2', x: 400 })]),
      focus: null,
    }),
  );
  const one = fingerprint({
    ...board([node(), node({ id: 'n2', x: 400 })]),
    focus: 'n1',
  });
  const two = fingerprint({
    ...board([node(), node({ id: 'n2', x: 400 })]),
    focus: 'n2',
  });
  assert.notEqual(plain, one);
  assert.notEqual(one, two);
});

test('the chosen node is found only while it is on the canvas', () => {
  const b = board([node(), node({ id: 'n2', x: 400 })]);
  assert.equal(focusOf(b), null);
  assert.equal(focusOf({ ...b, focus: 'n2' }).x, 400);
  assert.equal(focusOf({ ...b, focus: 'gone' }), null);
});

test('canvases list most recently edited first, else newest made first', () => {
  const made = (id, created_at) => ({ id, name: id, created_at });
  const old = made('old', '2026-10-01T00:00:00Z'),
    mid = made('mid', '2026-10-05T00:00:00Z'),
    unsnapped = made('new', '2026-10-09T00:00:00Z');
  const snaps = new Map([
    ['old', { edited: '2026-10-15T00:00:00.000Z' }],
    ['mid', { edited: '2026-10-06T00:00:00.000Z' }],
  ]);
  const ids = (list) => list.map((c) => c.id);
  const list = [old, mid, unsnapped];
  assert.deepEqual(ids(byLastEdit(list, snaps)), ['old', 'new', 'mid']);
  assert.deepEqual(ids(byLastEdit(list, null)), ['new', 'mid', 'old']);
  assert.deepEqual(ids(list), ['old', 'mid', 'new']);
});
