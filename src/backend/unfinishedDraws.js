/* Pictures this browser began drawing and never finished (pageThumbs.js):
   kept before each draw starts and let go when it ends, however it ends, so
   one still kept on the next visit is one whose tab stopped (or was closed)
   while drawing it. A file whose drawing was begun twice in a row without
   ending is left alone here for a week: one that stops the page can't stop
   it on every visit. Marked looked at only once its drawing had worked, a page
   that stops the studio would be picked again after every reload. */

const KEY = 'fil.pageThumbs.unfinished';
// Begun this many times without ending: left alone. One is a tab closed
// mid-draw as often as a page that stops it.
export const STUCK_AFTER = 2;
// For this long after its last try.
export const STUCK_FOR = 7 * 24 * 3600 * 1000;

const local = () => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** { id: { n, at } } kept in `store`, those tried within STUCK_FOR of `now`. */
function load(store, now) {
  try {
    const all = JSON.parse(store?.getItem(KEY) || '{}') || {};
    const since = now - STUCK_FOR;
    return Object.fromEntries(
      Object.entries(all).filter(([, e]) => e && e.n > 0 && e.at > since),
    );
  } catch {
    return {};
  }
}

function save(store, all) {
  try {
    if (Object.keys(all).length) store?.setItem(KEY, JSON.stringify(all));
    else store?.removeItem(KEY);
  } catch {
    // Storage full or off: a draw that stops the page may be tried again.
  }
}

/** Keeps that file `id`'s picture is being drawn, before it starts. */
export function beginDraw(id, { store = local(), now = Date.now() } = {}) {
  const all = load(store, now);
  all[id] = { n: (all[id]?.n || 0) + 1, at: now };
  save(store, all);
}

/** Lets go of file `id`'s draw: it ended, worked or not. */
export function endDraw(id, { store = local(), now = Date.now() } = {}) {
  const all = load(store, now);
  if (!(id in all)) return;
  delete all[id];
  save(store, all);
}

/** The ids of files whose drawing was begun STUCK_AFTER times in a row
    without ending, within STUCK_FOR: not to be drawn here. */
export function stuckDraws({ store = local(), now = Date.now() } = {}) {
  const all = load(store, now);
  return new Set(Object.keys(all).filter((id) => all[id].n >= STUCK_AFTER));
}
