/* Nodes in the Trash. A
   node deleted on a canvas goes to the Trash, and its files go with it
   unless another node still shows them, so the Library doesn't keep listing
   what was deleted. Restoring it puts it back where it was, with its files
   and the links and notes deleted with it; deleting it forever takes those
   files too. Links, notes and sections aren't listed: they come back with
   their nodes. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// The keys of node content naming one of its files: its file, the variant
// picked on it, its page, PDF, video edit's export, long text and run.
// private.item_refs reads the same, with each run of `jobs` and each of a
// Drive's `files`.
export const REF_KEYS = [
  'assetId',
  'pick',
  'pageId',
  'pdfId',
  'out',
  'textId',
  'jobId',
];

/** The ids node content `c` names as its files: files by id, runs by their
    job's id (a run's files are in its folder). */
export function nodeRefs(c) {
  const out = new Set();
  for (const k of REF_KEYS) out.add(c?.[k]);
  if (Array.isArray(c?.jobs)) for (const j of c.jobs) out.add(j);
  if (Array.isArray(c?.files)) for (const f of c.files) out.add(f?.id);
  return [...out].filter((r) => typeof r === 'string' && UUID.test(r));
}

/** Whether content `c` is listed in the Trash once deleted: a node, not a
    link, a note on one, a section or a page of the canvas (canvasPages.js:
    its nodes are listed on their own). */
export const listed = (c) =>
  !['edge', 'annotation', 'section', 'sheet'].includes(c?.type);

/** Who may delete node `row` in the Trash forever: the canvas's owner, or
    whoever deleted or made it. */
export const canEraseNode = (role, row, userId) =>
  role === 'owner' ||
  (role === 'editor' &&
    !!userId &&
    (row?.deleted_by === userId || row?.created_by === userId));

/** The workspace's files `assets` (newest first) by what names them, for
    nodeFiles: the node each went to the Trash with, its id and its run. */
export function fileIndex(assets) {
  const went = new Map(),
    byId = new Map(),
    byRun = new Map();
  const add = (m, k, a) => (m.get(k) || m.set(k, []).get(k)).push(a);
  for (const a of assets) {
    if (a.trashed_with) add(went, a.trashed_with, a);
    byId.set(a.id, a);
    add(byRun, a.storage_path?.split('/')[1], a);
  }
  return { went, byId, byRun };
}

/** The files node `row` took to the Trash, newest first; else (none went,
    or it was deleted before the Trash had nodes) the ones it names, for its
    card's picture. `index`: fileIndex's. */
export function nodeFiles(row, index) {
  const went = index.went.get(row.id);
  if (went) return went;
  const out = new Set();
  for (const r of nodeRefs(row.content)) {
    if (index.byId.has(r)) out.add(index.byId.get(r));
    for (const a of index.byRun.get(r) || []) out.add(a);
  }
  return [...out];
}

/** The node's kind, as the canvas names and draws it. */
export const nodeKind = (c) =>
  c?.type === 'note' ? 'text' : c?.type || 'text';

/** A line of what node content `c` says (a prompt's or a document's text,
    a generation's prompt), for its card. */
export const nodeWords = (c) =>
  String(
    (typeof c?.text === 'string' && c.text) ||
      (typeof c?.prompt === 'string' && c.prompt) ||
      '',
  )
    .trim()
    // Markdown's marks aren't words.
    .replace(/^\s*(#{1,6}|[-*+>]|\d+\.)\s+/gm, '')
    .replace(/[*_`~]+/g, '')
    .replace(/\s*\n\s*/g, ' · ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);

/** Workspace `w`'s nodes in the Trash, newest first, at most `limit`, read
    through client `db`. */
export async function loadTrashedNodes(db, w, limit = 500) {
  const { data, error } = await db
    .from('canvas_items')
    .select('id,canvas_id,content,deleted_at,deleted_by,created_by')
    .eq('workspace_id', w)
    .eq('deleted', true)
    .not('deleted_at', 'is', null)
    .order('deleted_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).filter((r) => listed(r.content));
}

/** Brings nodes `ids` back from the Trash where they were, through `db`. */
export async function restoreNodes(db, ids) {
  const { error } = await db.rpc('restore_canvas_items', { items: ids });
  if (error) throw new Error(error.message);
}
