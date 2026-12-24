import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readRows,
  mergeRows,
  heldAfter,
} from '../../src/backend/rowChanges.js';
import { OVERLAP, WHOLE_EVERY } from '../../src/backend/assetChanges.js';

function fake(tables, { failChanged = false } = {}) {
  const asked = [];
  const from = (table) => {
    const q = { table, filters: [], orders: [], head: false };
    const b = {
      select(cols, opts) {
        q.cols = cols;
        q.head = !!opts?.head;
        return b;
      },
      eq(k, v) {
        q.filters.push((r) => r[k] === v);
        return b;
      },
      not(k, op, v) {
        assert.equal(op, 'is');
        q.filters.push((r) => (r[k] ?? null) !== v);
        return b;
      },
      gte(k, v) {
        q.gte = v;
        q.filters.push((r) => r[k] != null && r[k] >= v);
        return b;
      },
      order(k, o) {
        q.orders.push([k, o?.ascending === false ? -1 : 1]);
        return b;
      },
      range(a, z) {
        q.range = [a, z];
        return b;
      },
      then(done, fail) {
        asked.push(q);
        if (failChanged && q.gte)
          return Promise.resolve({ data: null, error: { message: 'no' } }).then(
            done,
            fail,
          );
        let out = tables[table].filter((r) => q.filters.every((f) => f(r)));
        if (q.head)
          return Promise.resolve({
            data: null,
            count: out.length,
            error: null,
          }).then(done, fail);
        out = [...out].sort((x, y) => {
          for (const [k, d] of q.orders) {
            if (x[k] === y[k]) continue;
            return (x[k] > y[k] ? 1 : -1) * d;
          }
          return 0;
        });
        if (q.range) out = out.slice(q.range[0], q.range[1] + 1);
        return Promise.resolve({ data: out, error: null }).then(done, fail);
      },
    };
    return b;
  };
  return { db: { from }, asked };
}

const W = 'w1';
const at = (m) => new Date(Date.UTC(2026, 10, 25, 12, m)).toISOString();
const T = Date.parse(at(30));
const canvas = (id, made, changed = null, w = W) => ({
  id,
  workspace_id: w,
  name: id,
  created_at: at(made),
  updated_at: changed == null ? null : at(changed),
});
const link = (id, source, changed, w = W) => ({
  id,
  workspace_id: w,
  source_asset: source,
  provider_request_id: null,
  updated_at: at(changed),
});
const canvases = (held) => ({
  table: 'canvases',
  where: (q) => q.eq('workspace_id', W),
  order: [['created_at']],
  held,
  now: T,
});
const links = (held) => ({
  table: 'generation_jobs',
  select: 'id,source_asset,provider_request_id,updated_at',
  where: (q) => q.eq('workspace_id', W).not('source_asset', 'is', null),
  order: [['id']],
  held,
  now: T,
});
const wholeReads = (asked) => asked.filter((q) => !q.gte && !q.head).length;
const ids = (r) => r.data.map((x) => x.id);

test('the first read is whole, in the order asked for', async () => {
  const { db, asked } = fake({
    canvases: [canvas('b', 2), canvas('a', 1), canvas('x', 0, null, 'other')],
  });
  const r = await readRows(db, canvases());
  assert.equal(r.whole, true);
  assert.deepEqual(ids(r), ['a', 'b']);
  assert.equal(asked.length, 1);
});

test('a refresh of 264 canvases asks for the changes and a count, not the canvases', async () => {
  const rows = Array.from({ length: 264 }, (_, i) =>
    canvas('c' + String(i).padStart(3, '0'), i % 20, i === 0 ? 5 : null),
  );
  const { db, asked } = fake({ canvases: rows });
  const held = heldAfter(await readRows(db, canvases()), null, T);
  asked.length = 0;
  rows[7] = { ...rows[7], name: 'renamed', updated_at: at(29) };
  rows.push(canvas('new', 28, 28));
  const r = await readRows(db, canvases(held));
  assert.equal(r.whole, false);
  assert.equal(wholeReads(asked), 0);
  assert.equal(asked.length, 2);
  assert.equal(
    asked.find((q) => q.gte).gte,
    new Date(Date.parse(at(19)) - OVERLAP).toISOString(),
  );
  assert.equal(r.data.length, 265);
  assert.equal(r.data.find((x) => x.id === 'c007').name, 'renamed');
  const again = await readRows(db, canvases());
  assert.deepEqual(ids(r), ids(again));
  assert.equal(heldAfter(r, held, T + 5).at, T);
});

test('a canvas deleted for good is noticed by the count, and everything is read again', async () => {
  const rows = [canvas('a', 1, 3), canvas('b', 2, 4), canvas('c', 3, 5)];
  const { db, asked } = fake({ canvases: rows });
  const held = heldAfter(await readRows(db, canvases()), null, T);
  rows.splice(1, 1);
  asked.length = 0;
  const r = await readRows(db, canvases(held));
  assert.equal(r.whole, true);
  assert.deepEqual(ids(r), ['a', 'c']);
  assert.equal(heldAfter(r, held, T + 5).at, T + 5);
});

test('canvases without updated_at (before the migration) are read whole each time', async () => {
  const bare = (id, made) => ({ id, workspace_id: W, created_at: at(made) });
  const { db, asked } = fake({ canvases: [bare('a', 1), bare('b', 2)] });
  const held = heldAfter(await readRows(db, canvases()), null, T);
  asked.length = 0;
  const r = await readRows(db, canvases(held));
  assert.equal(r.whole, true);
  assert.equal(asked.length, 1);
});

test('everything is read again once the last whole read is old, or when the changes fail', async () => {
  const rows = [canvas('a', 1, 3)];
  const old = fake({ canvases: rows });
  const r = await readRows(old.db, canvases({ rows, at: T - WHOLE_EVERY }));
  assert.equal(r.whole, true);
  const bad = fake({ canvases: rows }, { failChanged: true });
  const r2 = await readRows(bad.db, canvases({ rows, at: T }));
  assert.equal(r2.whole, true);
  assert.deepEqual(ids(r2), ['a']);
});

test('version links: a run that gains or loses its file is read', async () => {
  const jobs = [
    link('j1', 'f1', 1),
    link('j2', 'f1', 2),
    link('j3', null, 3),
    link('j9', 'f9', 1, 'other'),
  ];
  const { db, asked } = fake({ generation_jobs: jobs });
  const first = await readRows(db, links());
  assert.deepEqual(ids(first), ['j1', 'j2']);
  let held = heldAfter(first, null, T);
  jobs.push(link('j0', 'f2', 10));
  asked.length = 0;
  let r = await readRows(db, links(held));
  assert.equal(r.whole, false);
  assert.deepEqual(ids(r), ['j0', 'j1', 'j2']);
  held = heldAfter(r, held, T);
  jobs[2] = { ...jobs[2], source_asset: 'f3', updated_at: at(12) };
  r = await readRows(db, links(held));
  assert.equal(r.whole, false);
  assert.deepEqual(ids(r), ['j0', 'j1', 'j2', 'j3']);
  held = heldAfter(r, held, T);
  jobs[0] = { ...jobs[0], source_asset: null };
  r = await readRows(db, links(held));
  assert.equal(r.whole, true);
  assert.deepEqual(ids(r), ['j0', 'j2', 'j3']);
});

test('a read that failed keeps what was held', () => {
  const held = { rows: [canvas('a', 1, 2)], at: T };
  assert.equal(
    heldAfter({ data: null, error: { message: 'no' } }, held, T + 1),
    held,
  );
  assert.equal(
    heldAfter({ data: null, error: { message: 'no' } }, null, T + 1),
    null,
  );
  assert.deepEqual(mergeRows(held.rows, [], [['created_at']]), held.rows);
});
