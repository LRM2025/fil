import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groupVersions,
  withOrigin,
  namedVersions,
  withVersionName,
} from '../../src/backend/design/versions.js';

const at = (min) =>
  new Date(new Date(2026, 9, 10, 12, 0).getTime() - min * 60e3).toISOString();
const v = (job, kind, min, extra = {}) => ({
  jobId: job,
  assetId: 'a' + job,
  kind,
  at: at(min),
  by: 'me',
  ...extra,
});

test('a stretch of saves is one entry; other kinds stand on their own', () => {
  const rows = [
    v(1, 'design', 0),
    v(2, 'design', 2),
    v(3, 'design', 9),
    v(4, 'revision', 12),
    v(5, 'design', 20),
    v(6, 'design', 70),
    v(7, 'generated', 90),
  ];
  const g = groupVersions(rows);
  assert.deepEqual(
    g.map((x) => [x.jobId, x.saves?.map((s) => s.jobId) || null]),
    [
      [1, [1, 2, 3]],
      [4, null],
      [5, [5]],
      [6, [6]],
      [7, null],
    ],
  );
});

test('another person’s saves aren’t folded in; cells typed on the canvas are', () => {
  const rows = [
    v(1, 'design', 0),
    v(2, 'design', 1, { by: 'them' }),
    v(3, 'design', 2),
    v(4, 'design', 3, { note: 'Products › Honey › Name' }),
    v(5, 'design', 4),
  ];
  const g = groupVersions(rows);
  assert.deepEqual(
    g.map((x) => [x.jobId, x.saves?.map((s) => s.jobId) || null]),
    [
      [1, [1]],
      [2, [2]],
      [3, [3, 4, 5]],
    ],
  );
  assert.deepEqual(groupVersions(null), []);
});

test('a page kept in step with the same file folds; another file or kind starts anew', () => {
  const sync = (job, min, note) => v(job, 'sync', min, { note });
  const rows = [
    sync(1, 0, 'Updated from Features data'),
    sync(2, 1, 'Updated from Features data'),
    sync(3, 2, 'Updated from Features system'),
    sync(4, 3, 'Updated from Features data'),
    v(5, 'design', 4),
    sync(6, 5, 'Links to Pricing'),
    sync(7, 6, 'Links to Pricing'),
    sync(8, 50, 'Updated from Features data'),
  ];
  const g = groupVersions(rows);
  assert.deepEqual(
    g.map((x) => [x.jobId, x.saves?.map((s) => s.jobId) || null]),
    [
      [1, [1, 2]],
      [3, [3]],
      [4, [4]],
      [5, [5]],
      [6, null],
      [7, null],
      [8, [8]],
    ],
  );
});

test('a stretch’s times: a range, or one time within a minute', async () => {
  const { stretchTime } = await import('../../src/backend/design/versions.js');
  const t = (iso) => iso.slice(11, 16);
  assert.equal(
    stretchTime(
      [{ at: '2026-10-10T16:10:00Z' }, { at: '2026-10-10T15:42:00Z' }],
      t,
    ),
    '15:42 – 16:10',
  );
  assert.equal(
    stretchTime(
      [{ at: '2026-10-10T15:42:40Z' }, { at: '2026-10-10T15:42:05Z' }],
      t,
    ),
    '15:42',
  );
});

test('a day of steady editing reads as its hours', () => {
  const rows = Array.from({ length: 10 }, (_, i) => v(i + 1, 'design', i * 20));
  const g = groupVersions(rows);
  assert.ok(g.length >= 3, g.length);
  for (const x of g)
    assert.ok(
      Date.parse(x.saves[0].at) - Date.parse(x.saves.at(-1).at) < 60 * 60e3,
    );
});

test('the file a history began as is in it: an upload, a file never edited, a run’s other file', async () => {
  const up = {
    id: 'up',
    name: 'Chair.glb',
    storage_path: 'ws/f1/Chair.glb',
    created_at: at(300),
    created_by: 'me',
  };
  const files = new Map([[up.id, up]]);
  const fileOf = async (id) => files.get(id) || null;
  const chain = [
    {
      jobId: 'j2',
      assetId: 'a2',
      kind: 'design',
      from: 'a1',
      at: at(0),
      by: 'me',
    },
    {
      jobId: 'j1',
      assetId: 'a1',
      kind: 'design',
      from: 'up',
      at: at(60),
      by: 'me',
    },
  ];
  const head = { id: 'a2', storage_path: 'ws/j2/output-0' };
  const got = await withOrigin(chain, head, fileOf);
  assert.deepEqual(
    got.map((r) => [r.jobId, r.assetId, r.kind]),
    [
      ['j2', 'a2', 'design'],
      ['j1', 'a1', 'design'],
      ['file:up', 'up', 'upload'],
    ],
  );
  assert.equal(got[2].note, 'Chair.glb');
  assert.equal(got[2].at, up.created_at);
  assert.ok(!('from' in got[2]));
  assert.deepEqual(
    (await withOrigin([], up, fileOf)).map((r) => [r.assetId, r.kind]),
    [['up', 'upload']],
  );
  const made = [
    {
      jobId: 'j3',
      assetId: 'x0',
      kind: 'design',
      from: 'g1',
      at: at(0),
      by: 'me',
    },
    {
      jobId: 'g',
      assetId: 'g0',
      kind: 'generated',
      from: null,
      at: at(90),
      by: 'me',
    },
  ];
  assert.deepEqual(
    (
      await withOrigin(
        made,
        { id: 'x3', storage_path: 'ws/j3/output-1' },
        fileOf,
      )
    ).map((r) => r.assetId),
    ['x3', 'g1'],
  );
  assert.equal((await withOrigin(made, head, fileOf)).length, 2);
  const create = [
    {
      jobId: 'c',
      assetId: 'c0',
      kind: 'create',
      from: 'page',
      at: at(0),
      by: 'me',
    },
  ];
  assert.equal((await withOrigin(create, head, fileOf)).length, 1);
  assert.equal((await withOrigin(chain, head, fileOf, 2)).length, 2);
});

test('a version’s name is kept by its run, tidied, and taken off when empty', () => {
  assert.deepEqual(withVersionName(null, 'a', '  Before   the redesign '), {
    a: 'Before the redesign',
  });
  assert.deepEqual(withVersionName({ a: 'One', b: 'Two' }, 'a', ''), {
    b: 'Two',
  });
  assert.equal(withVersionName({}, 'a', 'x'.repeat(200)).a.length, 80);
  const many = Object.fromEntries(
    Array.from({ length: 200 }, (_, i) => [`j${i}`, `n${i}`]),
  );
  const kept = withVersionName(many, 'new', 'Latest');
  assert.equal(Object.keys(kept).length, 200);
  assert.equal(kept.new, 'Latest');
  assert.equal(kept.j0, undefined);
});

test('a named version stands on its own in the history', () => {
  const at = (m) => new Date(Date.UTC(2026, 9, 31, 10, m)).toISOString();
  const rows = [
    { jobId: 'c', kind: 'design', by: 'u', at: at(3) },
    { jobId: 'b', kind: 'design', by: 'u', at: at(2) },
    { jobId: 'a', kind: 'design', by: 'u', at: at(1) },
  ];
  assert.equal(groupVersions(rows).length, 1, 'three saves, one stretch');
  const named = namedVersions(rows, { b: 'Before the redesign' });
  assert.equal(named[1].name, 'Before the redesign');
  const shown = groupVersions(named);
  assert.deepEqual(
    shown.map((v) => v.jobId),
    ['c', 'b', 'a'],
  );
  assert.equal(shown[1].saves, undefined);
  assert.equal(namedVersions(rows, undefined), rows);
});
