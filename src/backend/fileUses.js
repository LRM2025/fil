/* Where a file is used: every canvas node that holds it. A node shows a
   file directly (its file, its pick, its PDF, a run that made it), or
   names it somewhere in what it holds: a video edit's clips, a post's
   media, a page's pictures. The second is the rule the server deletes by
   (private.files_shown): the file's id anywhere in a node's content. */

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

// Each read of the canvases is searched once, when first asked.
const found = new WeakMap();

/** Every id named in the canvases' nodes: id → [{ canvas, node }].
    `items`: { canvasId: [{ id, content }] } (useCanvasFiles). */
export function mentionsOf(items) {
  if (!items) return new Map();
  let m = found.get(items);
  if (m) return m;
  m = new Map();
  for (const [canvas, rows] of Object.entries(items))
    for (const { id: node, content } of rows || []) {
      const text = JSON.stringify(content ?? null);
      if (text.length < 36) continue;
      for (const id of new Set(text.match(UUID) || [])) {
        const at = m.get(id);
        if (at) at.push({ canvas, node });
        else m.set(id, [{ canvas, node }]);
      }
    }
  found.set(items, m);
  return m;
}

/** Every canvas node using `asset` in `index` (useCanvasFiles), once each:
    the nodes showing it first, then those that name it. Files a run makes
    along the way (the image a 3D model was made from) aren't its outputs. */
export function usesOf(index, asset) {
  const path = asset.storage_path || '';
  const run = /\/prepared-\d+$/.test(path) ? null : path.split('/')[1];
  const seen = new Set();
  const out = [];
  for (const at of [
    ...(index.files?.get(asset.id) || []),
    ...((run && index.runs?.get(run)) || []),
    ...(mentionsOf(index.items).get(asset.id) || []),
  ]) {
    if (seen.has(at.node)) continue;
    seen.add(at.node);
    out.push(at);
  }
  return out;
}

/** The canvases among `uses`, once each, in order. */
export const canvasesIn = (uses) => [...new Set(uses.map((u) => u.canvas))];
