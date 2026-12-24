/* Signed links matched to the paths they were asked for (supabase.js
   signPaths). Callers keep each link by the place its path had in the
   request, so an answer left out shifts every link after it onto the next file:
   with one picture left out, every file after it in the library gets its
   neighbour's link. A page's link can then lead to a huge video, which the
   studio would read as the page to draw its picture (pageThumbs.js). So a link
   goes only to the path it names: an answer naming another file, or none that's
   missing, is no link, never the next file's. */

/** `links` (the server's answers: { path, signedUrl, error }) as one for
    each of `paths`, in its order. An answer that names no path stands for
    the path at its place only when there's one answer a path. */
export function matchLinks(paths, links) {
  const list = Array.isArray(links) ? links : [];
  const by = new Map();
  for (const l of list)
    if (l && typeof l.path === 'string' && !by.has(l.path)) by.set(l.path, l);
  const even = list.length === paths.length;
  return paths.map((path, i) => {
    const named = by.get(path);
    if (named) return named;
    const at = even ? list[i] : null;
    if (at && typeof at.path !== 'string') return { ...at, path };
    return { path, signedUrl: null, error: 'Not found' };
  });
}
