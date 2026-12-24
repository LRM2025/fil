import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readAssets,
  merge,
  newest,
  heldFromKept,
  OVERLAP,
  WHOLE_EVERY,
  START_WAIT,
} from '../../src/backend/assetChanges.js';

function fake(rows, { failChanged = false } = {}) {
  const asked = [];
  const from = () => {
    const q = { filters: [], orders: [], head: false };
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
        let out = rows.filter((r) => q.filters.every((f) => f(r)));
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
const at = (m) => new Date(Date.UTC(2026, 10, 20, 12, m)).toISOString();
const row = (id, made, changed = null, w = W) => ({
  id,
  workspace_id: w,
  name: id,
  created_at: at(made),
  updated_at: changed == null ? null : at(changed),
});
const library = (n) =>
  Array.from({ length: n }, (_, i) =>
    row('f' + String(i).padStart(5, '0'), i % 50),
  );
const wholeReads = (asked) => asked.filter((q) => !q.gte && !q.head).length;

test('the first read is whole, newest first then by id', async () => {
  const rows = [
    row('b', 1),
    row('a', 1),
    row('c', 2),
    row('x', 9, null, 'other'),
  ];
  const { db, asked } = fake(rows);
  const r = await readAssets(db, W);
  assert.equal(r.whole, true);
  assert.deepEqual(
    r.data.map((x) => x.id),
    ['c', 'a', 'b'],
  );
  assert.equal(asked.length, 1);
});

test('a refresh of 2,500 files asks for the changes and a count, not the files', async () => {
  const rows = library(2500);
  rows.push(row('newest', 55, 55));
  const { db, asked } = fake(rows);
  const first = await readAssets(db, W, { pages: 3 });
  assert.equal(first.data.length, 2501);
  const held = { rows: first.data, at: 1000 };
  asked.length = 0;
  rows[7] = { ...rows[7], name: 'Renamed', updated_at: at(58) };
  rows.push(row('added', 59, 59));
  const r = await readAssets(db, W, { held, pages: 3, now: 2000 });
  assert.equal(r.whole, false);
  assert.equal(wholeReads(asked), 0);
  assert.equal(asked.length, 2);
  assert.equal(r.data.length, 2502);
  assert.equal(r.data[0].id, 'added');
  assert.equal(r.data.find((x) => x.id === rows[7].id).name, 'Renamed');
  const again = await readAssets(db, W, { pages: 3 });
  assert.deepEqual(r.data, again.data);
  assert.equal(
    asked.find((q) => q.gte).gte,
    new Date(Date.parse(at(55)) - OVERLAP).toISOString(),
  );
});

test('nothing changed: the rows held come back as they are', async () => {
  const rows = [row('a', 1, 3), row('b', 2)];
  const { db } = fake(rows);
  const first = await readAssets(db, W);
  const r = await readAssets(db, W, {
    held: { rows: first.data, at: 0 },
    now: 1,
  });
  assert.equal(r.whole, false);
  assert.deepEqual(r.data, first.data);
});

test('a deleted file is noticed by the count, and everything is read again', async () => {
  const rows = [row('a', 1, 3), row('b', 2), row('c', 3)];
  const { db, asked } = fake(rows);
  const first = await readAssets(db, W);
  rows.splice(1, 1);
  asked.length = 0;
  const r = await readAssets(db, W, {
    held: { rows: first.data, at: 0 },
    now: 1,
  });
  assert.equal(r.whole, true);
  assert.deepEqual(
    r.data.map((x) => x.id),
    ['c', 'a'],
  );
  rows.push(row('d', 9, 9));
  rows.splice(0, 1);
  const r2 = await readAssets(db, W, { held: { rows: r.data, at: 0 }, now: 1 });
  assert.equal(r2.whole, true);
  assert.deepEqual(
    r2.data.map((x) => x.id),
    ['d', 'c'],
  );
});

test('a file moved to another workspace leaves this one', async () => {
  const rows = [row('a', 1, 3), row('b', 2)];
  const { db } = fake(rows);
  const first = await readAssets(db, W);
  rows[1] = { ...rows[1], workspace_id: 'other', updated_at: at(9) };
  const r = await readAssets(db, W, {
    held: { rows: first.data, at: 0 },
    now: 1,
  });
  assert.deepEqual(
    r.data.map((x) => x.id),
    ['a'],
  );
});

test('before the migration (no updated_at), every read is whole', async () => {
  const rows = [row('a', 1), row('b', 2)].map(({ updated_at, ...r }) => r);
  const { db, asked } = fake(rows);
  const first = await readAssets(db, W);
  asked.length = 0;
  const r = await readAssets(db, W, {
    held: { rows: first.data, at: 0 },
    now: 1,
  });
  assert.equal(r.whole, true);
  assert.equal(asked.length, 1);
});

test('rows never changed since the migration count from when they were made', () => {
  assert.equal(
    newest([row('a', 1), row('b', 7), row('c', 2, 5)]),
    Date.parse(at(7)),
  );
  assert.equal(newest([]), 0);
});

test('a whole read every ten minutes, and when the changes can’t be read', async () => {
  const rows = [row('a', 1, 3)];
  const a = fake(rows);
  const first = await readAssets(a.db, W);
  const late = await readAssets(a.db, W, {
    held: { rows: first.data, at: 0 },
    now: WHOLE_EVERY,
  });
  assert.equal(late.whole, true);
  const b = fake(rows, { failChanged: true });
  const r = await readAssets(b.db, W, {
    held: { rows: first.data, at: 0 },
    now: 1,
  });
  assert.equal(r.whole, true);
  assert.equal(r.data.length, 1);
});

test('merge keeps the order and replaces by id', () => {
  const rows = [row('c', 3), row('a', 1), row('b', 1)];
  assert.equal(merge(rows, []), rows);
  const out = merge(rows, [{ ...row('a', 1, 4), name: 'A2' }, row('d', 2, 2)]);
  assert.deepEqual(
    out.map((x) => x.id),
    ['c', 'd', 'a', 'b'],
  );
  assert.equal(out[2].name, 'A2');
});

test('a page that has just opened reads only the changes since the rows kept, then everything at the next refresh', async () => {
  const rows = library(2500);
  rows.push(row('newest', 55, 55));
  const { db, asked } = fake(rows);
  const kept = (await readAssets(db, W, { pages: 3 })).data;
  const now = Date.parse(at(59)) + 2 * 86400_000;
  const assetsAt = now - 2 * 86400_000;
  rows[7] = { ...rows[7], name: 'Renamed', updated_at: at(58) };
  rows.push(row('added', 59, 59));
  asked.length = 0;
  const start = heldFromKept({ assets: kept, assetsAt }, now);
  const r = await readAssets(db, W, { held: start, pages: 3, now });
  assert.equal(r.whole, false);
  assert.equal(wholeReads(asked), 0);
  assert.equal(asked.length, 2);
  assert.equal(r.data[0].id, 'added');
  assert.equal(r.data.find((x) => x.id === rows[7].id).name, 'Renamed');
  assert.deepEqual(r.data, (await readAssets(db, W, { pages: 3 })).data);
  const held = { rows: r.data, at: start.wholeAt };
  const early = await readAssets(db, W, { held, pages: 3, now: now + 5000 });
  assert.equal(early.whole, false);
  const next = await readAssets(db, W, {
    held,
    pages: 3,
    now: now + START_WAIT,
  });
  assert.equal(next.whole, true);
  const fresh = heldFromKept({ assets: kept, assetsAt: now - 120_000 }, now);
  assert.equal(fresh.wholeAt, now - 120_000);
  const soon = await readAssets(db, W, {
    held: { rows: r.data, at: fresh.wholeAt },
    pages: 3,
    now: now + START_WAIT,
  });
  assert.equal(soon.whole, false);
});

test('a file deleted since the rows were kept: the first read is whole', async () => {
  const rows = [row('a', 1, 3), row('b', 2, 2), row('c', 3, 3)];
  const { db } = fake(rows);
  const kept = (await readAssets(db, W)).data;
  rows.splice(1, 1);
  const r = await readAssets(db, W, {
    held: heldFromKept({ assets: kept, assetsAt: 5 }, 10),
    now: 10,
  });
  assert.equal(r.whole, true);
  assert.deepEqual(
    r.data.map((x) => x.id),
    ['c', 'a'],
  );
});

test('nothing to start from: no rows kept, kept before assetsAt was, or rows without updated_at', () => {
  assert.equal(heldFromKept(null), null);
  assert.equal(heldFromKept({ assets: [], assetsAt: 5 }), null);
  assert.equal(heldFromKept({ assets: [row('a', 1, 1)] }), null);
  const { updated_at, ...old } = row('a', 1, 1);
  assert.equal(heldFromKept({ assets: [old], assetsAt: 5 }), null);
});
