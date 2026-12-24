/* A workspace's files, read again without reading them all again.

   The studio refreshes every minute a tab shows, and on every change to the
   workspace's files, runs and canvases. Reading every file each time would be
   most of the database's work (20 requests of 1,000 rows for a library of
   20,000).

   So after one whole read, a refresh asks only for the rows changed since
   (assets.updated_at) and for how many rows there are. The changed rows are put
   into the rows already held; if the count then differs (a file was deleted),
   everything is read again. A whole read also happens every WHOLE_EVERY,
   whatever the count says.

   A page that has just opened starts the same way, from the rows this
   browser kept (workspaceCache.js) instead of a whole read, which takes seconds
   for a large library. Its first read asks for what changed since the rows
   kept, and the whole read follows at the first refresh START_WAIT on if the
   last one is older than WHOLE_EVERY (a page refreshes a few times as it
   opens). */
import { allRows } from './allRows.js';

/** Changes are asked for from this long before the newest one held: a
    change's time is when its transaction began, so one that began earlier
    can land later. */
export const OVERLAP = 60_000;
/** A whole read at least this often. */
export const WHOLE_EVERY = 10 * 60_000;
/** A page that opened on kept rows reads them all no sooner than this. */
export const START_WAIT = 60_000;

const whole = (db, workspaceId, pages) =>
  allRows(
    (from, to) =>
      db
        .from('assets')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to),
    pages,
  );

/** The newest time any of `rows` was made or changed (the server's clock),
    as ms; 0 when there are none. */
export function newest(rows) {
  if (!rows?.length || !('updated_at' in rows[0])) return 0;
  let t = 0;
  for (const r of rows) {
    const at = Date.parse(r.updated_at || r.created_at);
    if (at > t) t = at;
  }
  return t;
}

/** What a page that has just opened reads from: workspace `data` as this
    browser kept it ({ assets, assetsAt }, assetsAt being when they were
    last all read), or null when nothing can be read from it (nothing kept,
    kept before assetsAt was, or rows without updated_at). `at` is now, so
    the first read asks only for changes however old the rows are; the
    caller then holds them as of `wholeAt`, so the whole read comes at the
    first refresh START_WAIT from now, or later if they were all read
    within WHOLE_EVERY (by another tab). */
export function heldFromKept(data, now = Date.now()) {
  if (!data?.assets?.length || !(data.assetsAt > 0) || !newest(data.assets))
    return null;
  return {
    rows: data.assets,
    at: now,
    wholeAt: Math.max(data.assetsAt, now - WHOLE_EVERY + START_WAIT),
  };
}

/** `rows` with `changed` put in (replacing rows of the same id), in the
    whole read's order: newest first, then by id. */
export function merge(rows, changed) {
  if (!changed.length) return rows;
  const by = new Map(rows.map((r) => [r.id, r]));
  for (const r of changed) by.set(r.id, r);
  return [...by.values()].sort(
    (a, b) =>
      (b.created_at > a.created_at) - (b.created_at < a.created_at) ||
      (a.id > b.id) - (a.id < b.id),
  );
}

/** The workspace's files. `held` is what the last call returned for this
    workspace ({ rows, at }), if any; `pages` how many pages a whole read
    took last time. Returns { data, error, whole } like a query: `whole`
    says whether everything was read. */
export async function readAssets(
  db,
  workspaceId,
  { held, pages = 1, now = Date.now() } = {},
) {
  const since = held && now - held.at < WHOLE_EVERY ? newest(held.rows) : 0;
  if (since) {
    const from = new Date(since - OVERLAP).toISOString();
    const [changed, count] = await Promise.all([
      allRows((a, b) =>
        db
          .from('assets')
          .select('*')
          .eq('workspace_id', workspaceId)
          .gte('updated_at', from)
          .order('updated_at')
          .order('id')
          .range(a, b),
      ),
      db
        .from('assets')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', workspaceId),
    ]);
    if (!changed.error && !count.error) {
      const data = merge(held.rows, changed.data);
      if (data.length === count.count)
        return { data, error: null, whole: false };
    }
  }
  const all = await whole(db, workspaceId, pages);
  return { ...all, whole: true };
}
