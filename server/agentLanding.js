import { take } from './jobs.js';
import { withRun, jobsOf } from '../src/backend/nodeRuns.js';
import { mergeLines, mergedApp } from '../src/backend/design/mergeApp.js';
import { isReactText, bareApp } from '../src/backend/reactApp.js';
import { withDom, wholeDocument } from './siteDom.js';

/* A Design agent's edit lands on the page as it is when the edit is done, not
   as it was when it was asked for. While it works, someone can save the page
   (another tab, an agent through Fil's MCP), and the tab that asked may be
   closed, so the server puts the two together as the run finishes: the agent's page is made again on top of the newest
   version saved on the page's node since, with that version's changes in it,
   and it's that version the run is made from (its source_asset), on top of
   the node. Line by line (React apps: modules, then lines, mergeApp.js), and
   where both changed the same lines of a page, by its elements and
   properties as the open tab merges (mergedEditDeep); where that fails too,
   it lands as before, and an open tab's merge or the version history takes
   it from there.

   The agent's run stays the run that made the page, so the canvas takes it in
   step with its site as usual (WorkspaceCanvas finishSite, which reads what
   changed from the version it's made from), and an open tab lands it as
   usual: what was saved meanwhile is already in it (fileHistory.sideOf finds
   nothing beside it). */

// The most a page compared line by line may be (mergeApp's sameLines stops
// at about 2,000 lines a side).
const MOST = 2 * 1024 * 1024;
const norm = (s) => String(s ?? '').replace(/\r\n?/g, '\n');

/** The agent's page `mine`, an edit of `base`, with what `theirs` (saved
    from `base` while it worked) changed in it; null when both changed the
    same lines, or there's nothing of theirs to add. */
export function mergedEdit(base, mine, theirs) {
  const b = norm(base),
    m = norm(mine),
    t = norm(theirs);
  if (t === b || t === m) return null;
  if (m === b) return t;
  // An app is compared without the studio's runtime, which the agent's page
  // has without (it's written in as it's saved: outputFile).
  if (isReactText(m) && isReactText(b) && isReactText(t)) {
    const [bb, bm, bt] = [b, m, t].map(bareApp);
    if (bt === bb || bt === bm) return null;
    const r = mergedApp(bb, bm, bt);
    return r.clash.length ? null : r.text;
  }
  return mergeLines(b, m, t);
}

const PAGE = /<html[\s>]/i;
/** As mergedEdit, and where both changed the same lines of a whole page, by
    its elements, attributes, style properties and words instead
    (design/mergeDoc.js mergedText, as the open Design tab merges, on the
    server's DOM): the agent's way where both changed the same thing, theirs
    everywhere else. Written out as the tab writes a merge (`data-x=""` for a
    bare attribute, and the like). Null when that fails too. */
export async function mergedEditDeep(base, mine, theirs) {
  const lines = mergedEdit(base, mine, theirs);
  if (lines != null) return lines;
  const [b, m, t] = [base, mine, theirs].map(norm);
  if (
    t === b ||
    t === m ||
    isReactText(m) ||
    ![b, m, t].every((x) => PAGE.test(x))
  )
    return null;
  try {
    withDom();
    const { mergedText } = await import('../src/backend/design/mergeDoc.js');
    return (
      mergedText('html', wholeDocument(b), wholeDocument(m), wholeDocument(t))
        .text || null
    );
  } catch (e) {
    console.warn(
      'An edit couldn’t be put together with what was saved meanwhile',
      e?.message,
    );
    return null;
  }
}

/** Node content `c` with run `job` its newest, in the place of version run
    `side` (as a version saved in the Design tab goes: WorkspaceCanvas
    versionOf). */
export const onTopOf = (c, job, side) => ({
  ...c,
  ...withRun(c, job, side),
  pick: null,
});

const jobOfFile = (a) => a?.storage_path?.split('/')[1] || null;
const textOf = async (admin, a) =>
  norm(
    await take(
      await admin.storage.from('library').download(a.storage_path),
    ).text(),
  );
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The page node that agent run `jobId` was asked on (its runs list it), on
    canvas `canvasId`: { id, version, content }, or null. */
async function nodeOfRun(admin, canvasId, jobId) {
  // (A run is on one node; a few more when it's been pasted.)
  const rows = take(
    await admin
      .from('canvas_items')
      .select('id,content,version,deleted')
      .eq('canvas_id', canvasId)
      .eq('deleted', false)
      .contains('content', { jobs: [jobId] })
      .limit(20),
  );
  return (rows || []).find((r) => jobsOf(r.content).includes(jobId)) || null;
}

/** Node `node` (nodeOfRun's) with run `jobId` on top of version run `side`,
    saved against its version, tried again while the canvas saves it too.
    Whether it went on. */
async function putOnTop(admin, node, jobId, side) {
  let row = node;
  for (let i = 0; i < 6; i++) {
    if (!row || row.deleted || !jobsOf(row.content).includes(jobId))
      return false;
    const done = take(
      await admin
        .from('canvas_items')
        .update({
          content: onTopOf(row.content, jobId, side),
          version: row.version + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', row.id)
        .eq('version', row.version)
        .eq('deleted', false)
        .select('id'),
    );
    if (done?.length) return true;
    await sleep(Math.min(2000, 150 * 2 ** i));
    row = take(
      await admin
        .from('canvas_items')
        .select('id,content,version,deleted')
        .eq('id', row.id)
        .maybeSingle(),
    );
  }
  return false;
}

/** Agent run `job`'s page `file` ({ html }) made again on top of what was
    saved on its node while it worked: { file, side } (side: the version it's
    now made from), or null to save it as it is. `versions`: studio.js's
    newestFrom and runsOnNode. */
export async function onMeanwhile(
  admin,
  job,
  file,
  { newestFrom, runsOnNode },
) {
  if (typeof file?.html !== 'string' || file.html.length > MOST) return null;
  // (Read again: the file it edits and its canvas are set as it starts.)
  const row = take(
    await admin
      .from('generation_jobs')
      .select('workspace_id,canvas_id,source_asset')
      .eq('id', job.id)
      .maybeSingle(),
  );
  if (!row?.source_asset || !row.canvas_id) return null;
  const from = take(
    await admin
      .from('assets')
      .select('id,storage_path,workspace_id,archived,size_bytes')
      .eq('id', row.source_asset)
      .maybeSingle(),
  );
  if (!from || from.workspace_id !== row.workspace_id || from.size_bytes > MOST)
    return null;
  // A direction kept off the node, or a branch's edit: nothing of the node's.
  const node = await nodeOfRun(admin, row.canvas_id, job.id);
  if (!node) return null;
  const side = await newestFrom(
    admin,
    row.workspace_id,
    from.id,
    await runsOnNode(admin, node.content, from),
  );
  if (!side || side.id === from.id || side.archived || side.size_bytes > MOST)
    return null;
  const merged = await mergedEditDeep(
    await textOf(admin, from),
    file.html,
    await textOf(admin, side),
  );
  if (merged == null) return null;
  return { file: { ...file, html: merged }, side, node };
}

/** Once its page is saved: the run on top of the node, from `side`. */
export async function landOnTop(admin, job, { side, node }) {
  return putOnTop(admin, node, job.id, jobOfFile(side));
}
