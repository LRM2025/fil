/* A canvas's items, all of them, for every read of a whole canvas. A read
   answers 1,000 rows at most, with no word that there were more, and with no
   order which ones changes as rows are written. A canvas that fits is read
   as it always was, in one request and in the same order: its first page and
   a node's inputs go by that order, and ids would shuffle them. One that
   doesn't is read by pages, oldest first (rows from before created_at was
   kept before the rest), where a new row only adds to the end; as
   server/jobs.js's allItems does. */
import { allRows, PAGE } from './allRows.js';

// How many pages a canvas over the cap took last time, on this device: the
// next read asks for them all at once. Nothing is kept for one that fits.
const keptPages = (id) => {
  try {
    return Number(localStorage.getItem('facet.pages.canvas.' + id)) || 0;
  } catch {
    return 0;
  }
};
const keepPages = (id, pages) => {
  try {
    if (pages > 1)
      localStorage.setItem('facet.pages.canvas.' + id, String(pages));
    else localStorage.removeItem('facet.pages.canvas.' + id);
  } catch {
    /* ignore */
  }
};

/** Canvas `id`'s items through client `db`, `columns` of each: { data, error }
    like a query. */
export async function readItems(db, id, columns = '*') {
  const query = () =>
    db
      .from('canvas_items')
      .select(columns)
      .eq('canvas_id', id)
      .eq('deleted', false);
  const pages = keptPages(id);
  if (!pages) {
    const first = await query();
    if (first.error || first.data.length < PAGE) return first;
  }
  const all = await allRows(
    (from, to) =>
      query()
        .order('created_at', { nullsFirst: true })
        .order('id')
        .range(from, to),
    pages || 2,
  );
  if (all.data) keepPages(id, Math.ceil((all.data.length + 1) / PAGE));
  return all;
}

/** The rows on a canvas once `read`, a read begun at `start`, lands on `here`
    (a Map by id): what it found, but a row here that's newer stays, and a row
    it didn't find goes unless `touched` says it changed since `start`. */
export function mergeItems(here, read, touched, start) {
  const m = new Map(read.map((r) => [r.id, r]));
  for (const [id, r] of here) {
    const fresh = m.get(id);
    if (fresh ? fresh.version < r.version : touched[id] > start) m.set(id, r);
  }
  return m;
}
