/* Where a layer is in its page: the place of each element among its
   parent's children, from the body down. */

/** Element `el`'s path from `root` (the page's body): '' for the body,
    null when it isn't inside it. */
export function layerPath(el, root) {
  const parts = [];
  for (let e = el; e !== root; e = e.parentElement) {
    const p = e?.parentElement;
    if (!p) return null;
    parts.unshift([...p.children].indexOf(e));
  }
  return parts.join('.');
}

/** The element at `path` under `root`, or null when the page has none. */
export function atPath(root, path) {
  if (path == null || !root) return null;
  let e = root;
  for (const i of path ? String(path).split('.') : []) {
    e = e.children[+i];
    if (!e) return null;
  }
  return e;
}
