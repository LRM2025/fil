/* A file's versions as its history shows them (DesignHistory, VersionMenu).
   Every save is a version, kept (nothing is folded away on the server:
   older versions may be shared, favourited or in use), but a run of small
   ones reads as one moment, the newest standing for the rest, opened to
   see each:
   - an editing session: the Design tab saves as it goes, and cells typed on the
     canvas save a moment's worth at a time;
   - a page kept in step with the same data or design system as it changes.
   A new moment starts with another kind of change (a run, an AI edit, a
   restore), a pause of half an hour, an hour's stretch, or a new day. */

/** A file's versions as version_chain reads them (newest first, each made
    from a file of the run after it), made whole: each older version is the
    very file the newer one was made from (a run's file isn't always its
    first), the newest is `asset` itself when its run is the newest, and
    the file it all began from is there too when no run is listed for it
    (an upload, or a file never edited: the history's Original).
    `fileOf(id)` reads a file ({ id, name, storage_path, created_at,
    created_by, prompt, model }); `most` is how many version_chain reads at
    once (the rest come on asking). */
export async function withOrigin(rows, asset, fileOf, most = 200) {
  const out = (rows || []).map((r) => ({ ...r }));
  if (out[0] && asset?.id && asset.storage_path?.split('/')[1] === out[0].jobId)
    out[0].assetId = asset.id;
  for (let i = 0; i + 1 < out.length; i++)
    if (out[i].from) out[i + 1].assetId = out[i].from;
  const last = out.at(-1);
  // Where it began: a file made from another (a site's data, from its
  // page) begins at its making, and a chain cut at its most goes on later.
  const start = !last
    ? asset?.id
    : last.from && last.kind !== 'create' && out.length < most
      ? last.from
      : null;
  if (!start || out.some((r) => r.assetId === start)) return out;
  const f =
    start === asset?.id && asset.created_at
      ? asset
      : await Promise.resolve(fileOf(start)).catch(() => null);
  if (!f?.id) return out;
  return [
    ...out,
    {
      jobId: 'file:' + f.id,
      assetId: f.id,
      kind: /\/output-\d+$/.test(f.storage_path || '') ? 'generated' : 'upload',
      note: f.name || null,
      prompt: f.prompt || null,
      model: f.model || null,
      by: f.created_by,
      at: f.created_at,
      credits: 0,
    },
  ];
}

// A name's longest, and how many a file keeps.
export const VERSION_NAME_MAX = 80;
const VERSION_NAMES_MAX = 200;
/** A node's version names, by run (its `versionNames`), with `jobId`'s set to
    `name`, or taken off when that's empty. */
export function withVersionName(names, jobId, name) {
  const next = { ...(names || {}) };
  const clean = String(name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, VERSION_NAME_MAX);
  delete next[jobId];
  if (clean) next[jobId] = clean;
  // (Oldest named goes first.)
  return Object.fromEntries(Object.entries(next).slice(-VERSION_NAMES_MAX));
}
/** `rows` with the names `names` gives them. */
export const namedVersions = (rows, names) =>
  names
    ? (rows || []).map((r) =>
        names[r.jobId] ? { ...r, name: names[r.jobId] } : r,
      )
    : rows;

/** The day a version was made, as the history heads it. */
export const day = (iso) => {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(Date.now() - 864e5);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Today';
  if (same(d, y)) return 'Yesterday';
  return d.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  });
};

/** When a stretch of saves (newest first) went: "3:42 – 4:10 PM", or one
    time when they're the same minute. */
export const stretchTime = (saves, time) => {
  const from = time(saves.at(-1).at),
    to = time(saves[0].at);
  return from === to ? to : `${from} – ${to}`;
};
// Saves by one person this close together are one stretch of editing, an
// hour at most (a day's steady editing reads as its hours).
const STRETCH = 30 * 60e3;
const LONGEST = 60 * 60e3;
/** What a version folds into a moment with: someone's edits ('edit'), or
    a page updated from the same file ('sync:' and its note); null when it
    stands on its own, as one with a name does. */
const foldOf = (v) =>
  v.name
    ? null
    : v.kind === 'design'
      ? 'edit'
      : v.kind === 'sync' && /^Updated from /.test(v.note || '')
        ? 'sync:' + v.note
        : null;
/** Versions as the history shows them, newest first: a stretch of one
    kind of fold by one person on one day, each within STRETCH of the
    next, as one entry (the newest, with `saves`: all of them, newest
    first); every other version on its own. */
export function groupVersions(rows) {
  const out = [];
  for (const v of rows || []) {
    const g = out.at(-1);
    const fold = foldOf(v);
    if (
      fold &&
      g?.saves &&
      g.fold === fold &&
      g.by === v.by &&
      day(g.at) === day(v.at) &&
      Date.parse(g.saves.at(-1).at) - Date.parse(v.at) < STRETCH &&
      Date.parse(g.at) - Date.parse(v.at) < LONGEST
    )
      g.saves.push(v);
    else out.push(fold ? { ...v, fold, saves: [v] } : v);
  }
  return out;
}
