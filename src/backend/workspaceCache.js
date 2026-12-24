/* The studio as it last loaded in this browser, kept in IndexedDB, so it
   opens on it at once and refreshes behind it, instead of waiting a few
   requests in a row (the workspace's rows, then their links) before
   anything shows. One record: the workspaces, each workspace's rows as read
   (assets without links), its canvases' snapshots, the signed links to their
   files (linkCache.js), which last an hour, and the server's last answers about
   each workspace (what can be done there, and with which keys). Read while the
   studio's code loads (App.jsx), so it's there for the studio's first render;
   written a moment after each load. Best effort throughout: without IndexedDB
   (or with it failing) the studio loads as before. */

const DB = 'fil-studio';
const STORE = 'kept';
// A read that takes longer than this doesn't hold the studio up.
const WAIT = 400;

let opening = null;
function open() {
  opening ||= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

// The person read, their record once read (null when there's none), the
// read on its way, and what was kept while it was (applied to the record
// once it's read, so a slow read isn't written over).
let who = null,
  record = null,
  reading = null,
  held = null;
const base = (r) => ({ spaces: null, links: null, data: {}, ...r });

/** Starts reading `userId`'s record, once; resolves when it's read, or
    after WAIT, whichever is first. */
export function readKept(userId) {
  if (!userId) return Promise.resolve(null);
  if (who === userId && reading) return reading;
  who = userId;
  record = null;
  held = [];
  const read = open().then(
    (db) =>
      db &&
      new Promise((resolve) => {
        try {
          const req = db
            .transaction(STORE, 'readonly')
            .objectStore(STORE)
            .get(userId);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
  reading = Promise.race([
    read.then((r) => {
      if (who !== userId) return null;
      const changes = held;
      held = null;
      record = r || null;
      for (const change of changes || []) record = change(base(record));
      if (changes?.length) save();
      return record;
    }),
    new Promise((resolve) => setTimeout(() => resolve(null), WAIT)),
  ]);
  return reading;
}

/** `userId`'s record, if it's been read: { spaces, links, data, answers }. */
export function kept(userId) {
  return who === userId ? record : null;
}

// A record is a few MB for a big workspace (2.7 MB for 2,119 files), so
// it's written once a load's changes have all come (a moment after the
// last), and no sooner than GAP after the write before, rather than with
// every refresh, which come every few seconds while runs go.
const GAP = 15000;
let timer = null,
  wrote = 0;
function save() {
  clearTimeout(timer);
  timer = setTimeout(
    async () => {
      timer = null;
      wrote = Date.now();
      const userId = who,
        value = record;
      const db = await open();
      if (!db || !value || who !== userId) return;
      try {
        db.transaction(STORE, 'readwrite')
          .objectStore(STORE)
          .put(value, userId);
      } catch {
        // Full or off: the next load reads it all again.
      }
    },
    Math.max(1500, wrote + GAP - Date.now()),
  );
}
function edit(userId, change) {
  if (!userId) return;
  if (who !== userId) {
    who = userId;
    reading = Promise.resolve(null);
    record = null;
    held = null;
  }
  if (held) held.push(change);
  else {
    record = change(base(record));
    save();
  }
}

/** Keeps `userId`'s workspaces and the one open. */
export const keepSpaces = (userId, spaces) =>
  edit(userId, (r) => ({ ...r, spaces }));

/** Keeps workspace `id`'s rows (`rows`: projects, assets, members, canvases,
    jobs, lineage, stars, snaps), as read at `at`; `assetsAt` is when the assets
    were last all read (assetChanges.js). */
export const keepWorkspace = (userId, id, rows) =>
  edit(userId, (r) => ({
    ...r,
    data: { ...r.data, [id]: { ...r.data[id], ...rows, at: Date.now() } },
  }));

/** Keeps the signed links (linkCache.js's maps, as plain objects). */
export const keepLinkRecord = (userId, links) =>
  edit(userId, (r) => ({ ...r, links }));

/** The server's last answer to `name` for `key` (a workspace), as kept by
    keepAnswer, for the studio to show until it answers again. */
export const keptAnswer = (userId, name, key) =>
  kept(userId)?.answers?.[name]?.[key];
/** Keeps the server's answer to `name` (capabilities) for `key`; only a changed
    one is written. */
export function keepAnswer(userId, name, key, value) {
  if (!userId || !key) return;
  const was = keptAnswer(userId, name, key);
  if (was !== undefined && JSON.stringify(was) === JSON.stringify(value))
    return;
  edit(userId, (r) => ({
    ...r,
    answers: {
      ...r.answers,
      [name]: { ...r.answers?.[name], [key]: value },
    },
  }));
}
