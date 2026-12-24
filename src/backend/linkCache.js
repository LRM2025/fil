/* Signed links to library files: { url, at } by storage path, where `at` is
   when it was signed and `url` is null for a file that isn't there. They
   last an hour and are reused until ten minutes before, and the browser
   keeps them (workspaceCache.js), so a reload or a new tab signs nothing it
   already has and the browser's cache keeps the images, because their links
   stay the same. A tab also keeps them in sessionStorage, for a browser
   without IndexedDB. */
import { kept, keepLinkRecord } from './workspaceCache.js';

export const LINK_TTL = 3600;
const FRESH = (LINK_TTL - 600) * 1000;
// A file that wasn't there yet (a model's thumbnail or view version) is
// looked for again sooner.
const RETRY = 200000;
const KEY = 'fil.links';

/** Whether `entry` can still be used at `at`. */
export const fresh = (entry, at = Date.now()) =>
  !!entry && at - entry.at < (entry.url ? FRESH : RETRY);

function store() {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/** The links kept for `userId`, as a Map for each of `names`: the
    browser's and this tab's, the newer of each. */
export function savedLinks(names, userId) {
  const browser = kept(userId)?.links || {};
  let tab = {};
  try {
    tab = JSON.parse(store()?.getItem(KEY) || '{}') || {};
  } catch {
    // Starts empty.
  }
  const at = Date.now();
  return Object.fromEntries(
    names.map((name) => {
      const links = new Map();
      for (const from of [browser[name], tab[name]])
        for (const [path, e] of Object.entries(from || {}))
          if (fresh(e, at) && !(links.get(path)?.at >= e.at))
            links.set(path, e);
      return [name, links];
    }),
  );
}

/** Keeps `maps`' links for `userId`. Best effort: storage can be full or
    off. */
export function keepLinks(maps, userId) {
  const at = Date.now();
  const out = {};
  for (const [name, map] of Object.entries(maps)) {
    const o = (out[name] = {});
    for (const [path, e] of map) if (e.url && fresh(e, at)) o[path] = e;
  }
  keepLinkRecord(userId, out);
  try {
    store()?.setItem(KEY, JSON.stringify(out));
  } catch {
    // The next reload signs them again.
  }
}
