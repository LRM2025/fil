import { homeOf } from './previewLinks.js';

/* A website's pages on the canvas. Each page stays a canvas item of its own
   (its file, its versions, its id for the Design tab and the MCP), and the
   canvas draws a site's pages together in one Website node, a tile each, as a
   React app shows its pages. That node is one of the pages, the host: the page
   the others name (`host` on their content, written when a page is added or the
   node moves), else the one placed first (top, then left), so which page is the
   home page never moves it. A site is the pages one design system feeds, or,
   without one, the pages sharing a `pageOf` root.

   The site's parts, its design system and the data its pages show, are
   drawn in the Website node too, a tile each after the pages, until one is
   dragged out (`detached` on its content): then it's a node of its own
   again, linked to the Website node, till it's attached back. */

const PAGE_FORMATS = ['site', 'website'];
const PART_FORMATS = ['system', 'data'];

/** Whether node `n` ({ id, kind, c }) can be one of a Website node's pages:
    a Code node making a page (not a React app, a design system or data). */
export const isSitePage = (n) =>
  n?.kind === 'code' && PAGE_FORMATS.includes(n.c?.format);

/** Whether node `n` can be one of a Website node's parts: a Code node
    making a design system or site data. */
export const isSitePart = (n) =>
  n?.kind === 'code' && PART_FORMATS.includes(n.c?.format);

// Top, then left, then id: the same on every screen.
const byPlace = (a, b) =>
  (a.y ?? 0) - (b.y ?? 0) ||
  (a.x ?? 0) - (b.x ?? 0) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The Website nodes of a canvas's `nodes` ({ id, kind, c, x, y }) and
    `edges` ({ from, to }): `hostOf` (a page or part shown in another node
    → that node), `pagesOf` (a Website node → its pages' ids, the home page
    first, the host among them), `partsOf` (a Website node → its parts'
    ids, the design system first) and `detachedOf` (a part dragged out of
    its site → the node it would be drawn in again). `isHome(id)`, when
    given, says which page is the home page (as the studio's addresses
    have it); else homeOf. Sites of one page are listed only with a part
    in them. */
export function siteHosts(nodes, edges, { isHome = null } = {}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const groups = new Map();
  const groupOf = new Map();
  const join = (key, p) => {
    if (groupOf.has(p.id)) return;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
    groupOf.set(p.id, key);
  };
  // The pages each design system feeds (a page fed by two: the first).
  for (const e of edges) {
    const s = byId.get(e.from),
      p = byId.get(e.to);
    if (s?.kind === 'code' && s.c?.format === 'system' && isSitePage(p))
      join(s.id, p);
  }
  // Without a system, a page made beside another is of that page's site.
  for (const p of nodes) {
    const root = p.c?.pageOf && byId.get(p.c.pageOf);
    if (!isSitePage(p) || !isSitePage(root)) continue;
    const key = groupOf.get(root.id) ?? 'of:' + root.id;
    join(key, root);
    join(key, p);
  }
  // Its parts: the system its pages are grouped by, and the data feeding
  // one of its pages (data feeding two sites: the first).
  const partsIn = new Map();
  const partOf = new Map();
  const addPart = (key, s) => {
    if (partOf.has(s.id)) return;
    if (!partsIn.has(key)) partsIn.set(key, []);
    partsIn.get(key).push(s);
    partOf.set(s.id, key);
  };
  for (const key of groups.keys())
    if (isSitePart(byId.get(key))) addPart(key, byId.get(key));
  for (const e of edges) {
    const d = byId.get(e.from),
      key = groupOf.get(e.to);
    if (key != null && d?.c?.format === 'data' && isSitePart(d))
      addPart(key, d);
  }
  const hostOf = new Map(),
    pagesOf = new Map(),
    partsOf = new Map(),
    detachedOf = new Map();
  for (const [key, list] of groups) {
    const parts = partsIn.get(key) || [];
    const ids = new Set(list.map((p) => p.id));
    // The page the others name, the most named when they differ.
    const count = new Map();
    for (const p of list)
      if (p.c?.host && p.c.host !== p.id && ids.has(p.c.host))
        count.set(p.c.host, (count.get(p.c.host) || 0) + 1);
    const placed = [...list].sort(byPlace);
    const host =
      [...count].sort(
        (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
      )[0]?.[0] ?? placed[0].id;
    const attached = parts.filter((s) => !s.c?.detached);
    for (const s of parts) if (s.c?.detached) detachedOf.set(s.id, host);
    if (list.length < 2 && !attached.length) continue;
    const home = (isHome && placed.find((p) => isHome(p.id))) || homeOf(placed);
    pagesOf.set(host, [
      home.id,
      ...placed.filter((p) => p !== home).map((p) => p.id),
    ]);
    for (const p of list) if (p.id !== host) hostOf.set(p.id, host);
    if (!attached.length) continue;
    // The design system first, then the data as the links have them.
    const sys = attached.filter((s) => s.c.format === 'system');
    partsOf.set(
      host,
      [...sys, ...attached.filter((s) => !sys.includes(s))].map((s) => s.id),
    );
    for (const s of attached) hostOf.set(s.id, host);
  }
  return { hostOf, pagesOf, partsOf, detachedOf };
}

/** `id` as the canvas shows it: a page or part drawn in a Website node is
    that node. */
export const shownIn = (hostOf, id) => hostOf.get(id) ?? id;

/** A Website node's `pages` (how many) and parts (their formats) in words,
    for what deleting it takes: "2 pages", "1 page, its design system and
    data". */
export function sitePartsWords(pages, formats = []) {
  const sys = formats.includes('system'),
    data = formats.includes('data');
  const parts =
    sys && data
      ? 'its design system and data'
      : sys
        ? 'its design system'
        : data
          ? 'its data'
          : '';
  return (
    `${pages} ${pages === 1 ? 'page' : 'pages'}` + (parts ? `, ${parts}` : '')
  );
}
