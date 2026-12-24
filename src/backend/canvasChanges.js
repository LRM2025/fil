/* A workspace's canvases' nodes, read again without reading them all again.

   The Library and the command menu say where each file shows, from every
   canvas's nodes (CanvasCards.jsx useCanvasFiles). Reading every node of every
   canvas on each visit, contents and all, takes dozens of requests and
   megabytes once there are hundreds of canvases.

   So each canvas is read whole once, and a visit after that asks only for
   the nodes changed since (canvas_items.updated_at, which every save,
   delete and restore sets), deleted ones included, and puts them into the
   rows held. Everything is read again every ITEMS_WHOLE_EVERY, in case one was
   missed. The same way a library is read (assetChanges.js). Pure, so it can be
   checked without a database. */

/** Changes are asked for from this long before the newest one held: a
    change's time is when its transaction began, so one that began earlier
    can land later. */
export const ITEMS_OVERLAP = 60_000;
/** Every canvas read whole again at least this often, on a visit. */
export const ITEMS_WHOLE_EVERY = 30 * 60_000;
/** How many canvases a request for changes names: their ids go in the
    address, which has to stay well under what servers on the way take. */
export const CHANGES_OF = 60;

/** The newest time any of `rows` was made or changed (the server's clock),
    as ms, or `was` when that's newer or the rows carry none. */
export function newestItem(rows, was = 0) {
  let t = was;
  for (const r of rows || []) {
    const at = Date.parse(r.updated_at || r.created_at);
    if (at > t) t = at;
  }
  return t;
}

/** `list` in runs of at most `n`. */
export function runsOf(list, n) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

/** `items` ({ canvasId: rows }, as useCanvasFiles holds them) with the
    `changed` rows put in: a node new or changed on a canvas that's held
    takes its place (in the whole read's order, by id), a deleted one
    leaves. Canvases not held are left alone, and so is a node already held
    as it is: with nothing to change, `items` itself comes back, so nothing
    is drawn again. */
export function putChanges(items, changed) {
  const touched = new Map();
  for (const r of changed || []) {
    const rows = items[r.canvas_id];
    if (!rows) continue;
    let by = touched.get(r.canvas_id);
    if (!by) {
      by = { rows: new Map(rows.map((x) => [x.id, x])), dirty: false };
      touched.set(r.canvas_id, by);
    }
    const was = by.rows.get(r.id);
    if (r.deleted) {
      if (was) {
        by.rows.delete(r.id);
        by.dirty = true;
      }
    } else if (!was || was.updated_at !== r.updated_at) {
      // As a whole read sends it, without the mark only changes carry.
      const { deleted, ...row } = r;
      by.rows.set(r.id, row);
      by.dirty = true;
    }
  }
  let next = items;
  for (const [canvas, by] of touched) {
    if (!by.dirty) continue;
    if (next === items) next = { ...items };
    next[canvas] = [...by.rows.values()].sort(
      (a, b) => (a.id > b.id) - (a.id < b.id),
    );
  }
  return next;
}
