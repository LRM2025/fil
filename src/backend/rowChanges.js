/* A workspace's canvases and version links, read again without reading
   them all again, as its files are (assetChanges.js).

   Reading them all at every refresh would be every canvas (`select *`: 303 KB
   for 264 canvases) and every run made from a file (generation_jobs with a
   source_asset: 2,800 rows in three requests, 471 KB), whatever had changed,
   and a workspace agents are writing to refreshes every few seconds.

   So after one whole read, a refresh asks a table only for the rows
   changed since (their updated_at) and for how many rows there are. The
   changed rows are put into the rows held; if the count then differs (a row was
   deleted, or left the filter), everything is read again. A whole read also
   happens every WHOLE_EVERY, whatever the count says. */
import { allRows } from './allRows.js';
import { newest, OVERLAP, WHOLE_EVERY } from './assetChanges.js';

const cmp = (a, b) => (a > b) - (a < b);

/** `rows` with `changed` put in (replacing rows of the same id), in
    `order` ([[column, ascending]]), then by id. */
export function mergeRows(rows, changed, order = []) {
  if (!changed.length) return rows;
  const by = new Map(rows.map((r) => [r.id, r]));
  for (const r of changed) by.set(r.id, r);
  return [...by.values()].sort((a, b) => {
    for (const [k, up] of order) {
      const d = cmp(a[k], b[k]);
      if (d) return up === false ? -d : d;
    }
    return cmp(a.id, b.id);
  });
}

/** The rows of `table` that `where(query)` narrows to, with columns
    `select`, in `order` ([[column, ascending]]). `held` is what the last
    call returned for the same rows ({ rows, at }, `at` being when they
    were last all read), if any. Returns { data, error, whole } like a
    query: `whole` says whether everything was read. */
export async function readRows(
  db,
  { table, select = '*', where = (q) => q, order = [], held, now = Date.now() },
) {
  const sorted = (q) =>
    order.reduce((x, [k, up]) => x.order(k, { ascending: up !== false }), q);
  const since = held && now - held.at < WHOLE_EVERY ? newest(held.rows) : 0;
  if (since) {
    const from = new Date(since - OVERLAP).toISOString();
    const [changed, count] = await Promise.all([
      allRows((a, b) =>
        where(db.from(table).select(select))
          .gte('updated_at', from)
          .order('updated_at')
          .order('id')
          .range(a, b),
      ),
      where(db.from(table).select('id', { count: 'exact', head: true })),
    ]);
    if (!changed.error && !count.error) {
      const data = mergeRows(held.rows, changed.data, order);
      if (data.length === count.count)
        return { data, error: null, whole: false };
    }
  }
  const all = await allRows((a, b) =>
    sorted(where(db.from(table).select(select))).range(a, b),
  );
  return { ...all, whole: true };
}

/** What the next call holds after `result` (readRows's), given what this
    one held: the rows, as of when they were last all read. */
export const heldAfter = (result, held, now = Date.now()) =>
  result.error
    ? held || null
    : { rows: result.data, at: result.whole ? now : held.at };
