/* A linked canvas's nodes, read as the studio opens instead of after its
   workspace has loaded: the workspace's files take a few requests in a row,
   and the canvas opens only once it has both. The canvas takes them when it
   opens (WorkspaceCanvas's load), and reads them again once its live
   updates are on, for any change made in between. A canvas made here
   opens on the rows its saves returned (seedEarly). */
import { readItems } from './canvasItems.js';

// Nodes read this long ago are read again instead.
const KEEP = 15000;
const early = new Map();

/** Starts reading canvas `id`'s nodes through client `db`, once. */
export function readEarly(db, id) {
  if (!id || !db || early.has(id)) return;
  const rows = readItems(db, id).catch((error) => ({ data: null, error }));
  const entry = { at: performance.now(), rows };
  early.set(id, entry);
  setTimeout(() => early.get(id) === entry && early.delete(id), KEEP);
}

/** Canvas `id`'s nodes as they were just saved (a new canvas's, by
    createCanvas), taken instead of reading them back when it opens. */
export function seedEarly(id, rows) {
  if (!id) return;
  const entry = {
    at: performance.now(),
    rows: Promise.resolve({ data: rows, error: null }),
  };
  early.set(id, entry);
  setTimeout(() => early.get(id) === entry && early.delete(id), KEEP);
}

/** What was read early for canvas `id`, once: { at, rows }, `rows` a
    query's { data, error }, or null. */
export function takeEarly(id) {
  const entry = early.get(id);
  early.delete(id);
  return entry && performance.now() - entry.at < KEEP ? entry : null;
}
