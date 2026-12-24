/* What's been seen in a video's frames (clipsPlayer.js): its camera bubble
   and screen window (`looks`, by the moment and the reading's framing of
   the piece looking) and its face (`faces`, by the moment), with the
   picture's size, kept by the video (its file's id) in this browser's
   IndexedDB. Clips, Keep and Reframe look on the video's own clock
   (clipsBubble.js clockTimes, clipsPlayer.js faceTimes), so a moment one of
   them looked at is there for the others, and after a reload, instead of
   being sought and looked at again. Best effort: without IndexedDB (or with
   it failing) it's kept for the page. */

const DB = 'fil-scans';
const STORE = 'scans';
// This many videos are kept, the longest unused let go.
const MOST = 30;
// Kept a moment after the last look, not at each.
const SAVE_MS = 1500;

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
const ask = (db, mode, go) =>
  new Promise((resolve) => {
    try {
      const req = go(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

/** A moment's key: its time to the hundredth of a second. */
export const momentOf = (t) => String(Math.round(t * 100) / 100);
/** The reading's framing of stacked piece `p`, which a look at its frames
    goes by (clipsPlayer.js lookOf). */
export const framingOf = (p) =>
  [p.screen, p.face, p.win, p.area, p.head]
    .map((b) => (b || []).join(','))
    .join(';');

const scans = new Map();
/** Video `key`'s scan: `faces` and `looks` (Maps), `size` ({ w, h } or
    null), `ready` (resolves once what was kept is read) and `keep()` (saves
    it a moment later). Without a `key`, one kept for the page only. */
export function scanOf(key) {
  if (key && scans.has(key)) return scans.get(key);
  const scan = {
    faces: new Map(),
    looks: new Map(),
    size: null,
    ready: Promise.resolve(),
    keep: () => {},
  };
  if (!key) return scan;
  scans.set(key, scan);
  let timer = null;
  scan.ready = open().then(async (db) => {
    const r = db && (await ask(db, 'readonly', (s) => s.get(key)));
    if (!r) return;
    // Anything looked at before it was read stays.
    for (const [k, v] of r.faces || [])
      if (!scan.faces.has(k)) scan.faces.set(k, v);
    for (const [k, v] of r.looks || [])
      if (!scan.looks.has(k)) scan.looks.set(k, v);
    scan.size ||= r.size || null;
  });
  scan.keep = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const db = await open();
      if (!db) return;
      await ask(db, 'readwrite', (s) =>
        s.put(
          {
            at: Date.now(),
            size: scan.size,
            faces: [...scan.faces],
            looks: [...scan.looks],
          },
          key,
        ),
      );
      // The longest unused let go, past MOST.
      const all = await ask(db, 'readonly', (s) => s.getAll());
      const keys = await ask(db, 'readonly', (s) => s.getAllKeys());
      if (!all || !keys || keys.length <= MOST) return;
      const old = keys
        .map((k, i) => [k, all[i]?.at || 0])
        .sort((a, b) => a[1] - b[1]);
      for (const [k] of old.slice(0, keys.length - MOST))
        await ask(db, 'readwrite', (s) => s.delete(k));
    }, SAVE_MS);
  };
  return scan;
}
