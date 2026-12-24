/* A link to a library file this tab doesn't list, signed now: one made after
   the tab opened (eye contact made again on a take, a Studio Sound made in
   another tab), which an edit already plays. Its row is read by its id and its
   path signed. Without it, an export in a tab opened before the file was made
   would stop, though the file is in storage: it has no link for it.

   The video editor and the canvas's export queue hand this to their
   MediaStore (media.js `link`); render.js settleSounds asks for it before it
   waits on a file, and an export stops, naming the clip, only when storage
   hasn't the file. */

/** File `id`'s link, signed now: `read(id)` gives its row (or null), `sign(paths)`
    signs paths as signPaths does ([{ path, signedUrl, error }]). Resolves to
    { url, row }, or null when there's no such file to be had: no row, or
    Storage has nothing at its path. A request that fails (a dropped
    connection) throws, so it's asked again later. */
export async function freshLink(id, { read, sign }) {
  if (!id || typeof read !== 'function' || typeof sign !== 'function')
    return null;
  const row = await read(id);
  if (!row?.storage_path) return null;
  const [r] = (await sign([row.storage_path])) || [];
  return r?.signedUrl ? { url: r.signedUrl, row } : null;
}

/** How long a link signed here is used for, in ms: an hour's link (LINK_TTL),
    let go ten minutes before it runs out. */
export const FRESH_FOR = 50 * 60 * 1000;

/** What an export says of a file Storage hasn't (fileParts.js and fileCache.js
    say the same of a 404). */
export const NOT_IN_STORAGE = 'It isn’t in storage any more.';
