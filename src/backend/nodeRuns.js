/* The runs a generation node keeps (its content's `jobs`, oldest first,
   `jobId` the newest) and the ones its gallery shows. A new version of a
   file it made (a save, an update from its design system or data, an AI
   edit) takes that file's place in the gallery once it has its own:
   `replaced` maps the run that made the old file to the run of the new
   one. Replaced runs stay among its runs, so the canvas still finds the
   node an old version is on, and the Design tab's Version history lists
   them. A site's parts (its pages, a React app, its design system and its
   data), a calendar, a task list, a Kanban board and a post are one file each,
   so their gallery is that file as it is now. The canvas and the MCP both keep
   runs this way. */

export const MAX_RUNS = 24;
// Replaced runs kept beyond the ones shown, for finding their node; a
// site part keeps only its last few runs (its history is its files'
// own). A node's content has to stay well under 16 KB.
const MAX_REPLACED = 16;
const MAX_ONE_FILE = 12;
// The formats whose node is one file, shown as it is now (a calendar or
// task list ticked, or a post switched to another platform, is a new
// version of its one file).
export const ONE_FILE = [
  'site',
  'react',
  'system',
  'data',
  'calendar',
  'tasks',
  'kanban',
  'deck',
  'post',
];

/** Every run a node's content lists, oldest first. */
export const jobsOf = (c) => c?.jobs || (c?.jobId ? [c.jobId] : []);

/** Whether node content `c` is a web page's or HTML document's whose page
    is `asset`: a document keeps its page as `pageId`, beside its text. */
export const docPageIs = (c, asset) =>
  c?.type === 'doc' && !!asset?.id && c.pageId === asset.id;

/** A web page's or HTML document's content fields once `asset`, a new
    version of its page (saved in Design, the agent's edit), is its page:
    a web page shows that rather than the live site. */
export const pageOn = (c, asset) => ({
  pageId: asset.id,
  ...(c?.live ? { live: false } : {}),
});

/** The file node content `c` shows as its own: a file node's, or a web
    page's or HTML document's page. A new version saved takes its place
    there (no run of the node's lists the one before). */
export const fileOn = (c) =>
  (c?.type === 'asset' ? c.assetId : c?.type === 'doc' ? c.pageId : null) ||
  null;

/** The file node content `c` keeps its new versions on, to find an older
    version's node by: fileOn's, or a one-file node's (a site's part,
    Slides, a calendar…) as it is now, `now` (its newest run's file). Such
    a node lists only its last runs, so its first file drops off it. */
export const headOn = (c, now) =>
  fileOn(c) || (ONE_FILE.includes(c?.format) ? now?.id || null : null);

/** What a change to file `asset` is saved as a new version of: its node's
    newest, `head`, when that was saved since, from it (the change made to
    a version looked at, or in a view a moment behind), so the new version
    follows on from every one before it; else `asset`. */
export const saveOver = (asset, head, madeFrom) =>
  head?.id &&
  head.id !== asset?.id &&
  savesFrom(head.id, asset.id, madeFrom) > 0
    ? head
    : asset;

/** The newest version of file `asset` on its node (content `c`), when one
    was saved from it since (an agent's edit made elsewhere, a save from
    the MCP or another tab): a file node's or page's own file, a one-file
    node's file as it is now (`head`), or the file of the run that took its
    run's place in the gallery, and the one that took that one's, and so
    on (withRun's `replaced`); else `asset`. `assetOf(id)`, `fileOf(job)`
    and `jobOf(asset)` look files and runs up; one not here yet isn't newer. */
export function newestOnNode(
  c,
  asset,
  { head = null, assetOf, fileOf, jobOf, madeFrom },
) {
  if (!c || !asset?.id) return asset;
  const later = (a) =>
    a?.id &&
    a.id !== asset.id &&
    !a.archived &&
    savesFrom(a.id, asset.id, madeFrom) > 0
      ? a
      : null;
  const own = fileOn(c);
  if (own) return later(assetOf(own)) || asset;
  if (ONE_FILE.includes(c.format)) return later(head) || asset;
  let job = jobOf(asset);
  for (const seen = new Set(); job && c.replaced?.[job] && !seen.has(job); ) {
    seen.add(job);
    job = c.replaced[job];
  }
  return later(fileOf(job)) || asset;
}

/** The file node content `c` shows, when file `asset` isn't on its line at
    all: a version saved beside it, from an older one (two tabs', saved with no
    guard), so what's saved from `asset` would never reach the node; else null.
    Not while this copy is ahead of its node (its save is on its way), and only
    a file known to be a version of something, so a run not heard of yet is
    never taken for one saved beside it. */
export function offNode(c, asset, { assetOf, madeFrom }) {
  const own = fileOn(c);
  if (!own || !asset?.id || own === asset.id || !madeFrom(own)) return null;
  if (
    savesFrom(asset.id, own, madeFrom) > 0 ||
    savesFrom(own, asset.id, madeFrom) > 0
  )
    return null;
  const file = assetOf(own);
  return file && !file.archived ? file : null;
}

/** Whether node content `c` shows file `asset`, a version saved on from it,
    or (listing its runs) lists it: a copy of a node shows the same file and
    goes its own way from there, so that file's versions may be on another. */
export function isOnNode(c, asset, { jobOf, madeFrom }) {
  if (!c || !asset?.id) return false;
  const own = fileOn(c);
  return own
    ? savesFrom(own, asset.id, madeFrom) >= 0
    : jobsOf(c).includes(jobOf(asset));
}

/** How many saves file `id` is from file `of` (0: the same file), going
    back through the file each was saved from (`madeFrom(id)`, or null);
    -1 when `id` isn't a version of `of`. */
export function savesFrom(id, of, madeFrom) {
  for (let n = 0, seen = new Set(); id && n < 1000 && !seen.has(id); n++) {
    if (id === of) return n;
    seen.add(id);
    id = madeFrom(id);
  }
  return -1;
}

/** Node content `c`'s run fields once `job` joins them (or several, in
    order): its own new run, or, with `from` (the run that made the file
    it's a new version of), that file's new version. */
export function withRun(c, job, from = null) {
  const added = [].concat(job);
  const all = [...jobsOf(c).filter((j) => !added.includes(j)), ...added];
  if (ONE_FILE.includes(c?.format))
    return {
      jobId: added.at(-1),
      jobs: all.slice(-MAX_ONE_FILE),
      replaced: {},
    };
  const replaced = { ...(c?.replaced || {}) };
  if (from && !added.includes(from) && jobsOf(c).includes(from))
    replaced[from] = added.at(-1);
  const gone = all.filter((j) => replaced[j]);
  const keep = new Set([
    ...gone.slice(-MAX_REPLACED),
    ...all.filter((j) => !replaced[j]).slice(-MAX_RUNS),
  ]);
  // A replaced run goes with the run that replaced it, or it'd show again.
  for (let changed = true; changed; ) {
    changed = false;
    for (const j of keep)
      if (replaced[j] && !keep.has(replaced[j])) {
        keep.delete(j);
        changed = true;
      }
  }
  const jobs = all.filter((j) => keep.has(j));
  return {
    jobId: added.at(-1),
    jobs,
    replaced: Object.fromEntries(
      Object.entries(replaced).filter(([k]) => keep.has(k)),
    ),
  };
}

/** The runs node content `c`'s gallery shows, newest first, given `has`
    (whether a run has its file): a site part's newest with one; any other
    node's runs but those a newer version with its file replaced. */
export function shownRuns(c, has) {
  const all = jobsOf(c).slice().reverse();
  if (ONE_FILE.includes(c?.format)) {
    const now = all.find(has);
    return now ? [now] : [];
  }
  const replaced = c?.replaced || {};
  return all.filter((j) => !(replaced[j] && has(replaced[j])));
}

/** Whether run `r` makes a new version of a file (a save, a restore, an
    agent's edit), the file it was made from being
    generation_jobs.source_asset. A new file made from another, such as a
    site's design system made from its page (a 'create' run), isn't one. */
export const revisesFile = (r) =>
  !!r?.source_asset && !/^create:/.test(r.provider_request_id || '');

/** The ids of the files in `assets` a newer version has taken the place
    of, so the Library lists each file once, as it is now: a file a later
    version was made from (`lineage`, runs with the file they were made
    from, generation_jobs.source_asset), and a run a canvas node (`nodes`,
    their contents) no longer shows (shownRuns). A new file made from
    another, such as a site's design system made from its page (a
    'create' run), isn't a version of it. A version counts once it has its
    file, so a run still going leaves the file it revises listed. */
export function olderVersions(assets, lineage = [], nodes = []) {
  const files = new Map();
  for (const a of assets) {
    // Files a run makes along the way aren't its outputs.
    if (/\/prepared-\d+$/.test(a.storage_path)) continue;
    const job = a.storage_path.split('/')[1];
    files.set(job, [...(files.get(job) || []), a.id]);
  }
  const has = (j) => files.has(j);
  const old = new Set();
  for (const r of lineage)
    if (revisesFile(r) && has(r.id)) old.add(r.source_asset);
  for (const c of nodes) {
    const shown = new Set(shownRuns(c, has));
    for (const j of jobsOf(c))
      if (!shown.has(j) && (ONE_FILE.includes(c.format) || c.replaced?.[j]))
        for (const id of files.get(j) || []) old.add(id);
  }
  return old;
}
