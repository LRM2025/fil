const NODE_KINDS = new Set([
  'note',
  'text',
  'image',
  'video',
  '3d',
  'code',
  'audio',
  'asset',
  'doc',
  'movie',
  'drive',
  'clips',
]);

/** Named nodes on the canvases currently available to the workspace.
    Iterate the current canvas list, never stale entries kept in the index. */
export function searchCanvasNodes(canvases, items, query, limit = 15) {
  const q = query.trim().toLowerCase();
  if (!q || limit < 1) return [];
  const found = [];
  for (const canvas of canvases) {
    if (canvas.deleted_at) continue;
    for (const row of items[canvas.id] || []) {
      const c = row.content;
      if (row.deleted || !NODE_KINDS.has(c?.type) || typeof c.name !== 'string')
        continue;
      if (!c.name.toLowerCase().includes(q)) continue;
      found.push({
        node: row.id,
        canvas: canvas.id,
        name: c.name,
        kind: c.type === 'note' ? 'text' : c.type,
        canvasName: canvas.name,
      });
      if (found.length === limit) return found;
    }
  }
  return found;
}
