/* A canvas's pages, as in Figma: each page a canvas of its own, with its own
   nodes, sections and annotations, listed at the top of Layers and switched
   between there or from the canvas's name.

   A page is a canvas item { type: 'sheet', name, rank, home } (a "sheet"
   in the data, since a site's pages are pages already), and an item on
   one names it as `sheet`. An item naming none, or a page that's gone, is
   on the home page: the one flagged `home`, else the first. So every
   canvas made before pages is one page with no item rewritten, and a
   canvas with no page items shows one, "Page 1" (id null), until a
   second is added. A link shows only between two items on one page, and
   an annotation on a node is on its node's page.

   Pages are canvas_items rows like sections, saved, undone and kept live the
   same way. The server reads them too (server/canvasGraph.js graphOf,
   mcpTools.js). */

export const SHEET = 'sheet';
export const FIRST_PAGE = 'Page 1';
export const PAGE_NAME_MAX = 80;
export const isSheet = (c) => c?.type === SHEET;

const nameOf = (c) =>
  String(c?.name ?? '')
    .trim()
    .slice(0, PAGE_NAME_MAX) || 'Page';

/** The pages among `items` (a Map, or [id, content] pairs; gone ones left
    out), in order: [{ id, name, rank, home }], exactly one of them home.
    With none, the one page every canvas has: id null. */
export function pagesOf(items) {
  const list = [];
  for (const [id, c] of items)
    if (isSheet(c) && !c._gone)
      list.push({
        id,
        name: nameOf(c),
        rank: Number(c.rank) || 0,
        home: !!c.home,
      });
  if (!list.length)
    return [{ id: null, name: FIRST_PAGE, rank: 0, home: true }];
  list.sort(
    (a, b) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const home = list.find((p) => p.home) || list[0];
  return list.map((p) => ({ ...p, home: p === home }));
}

/** The home page of `pages`: where an item naming no page is. */
export const homeOf = (pages) => pages.find((p) => p.home) || pages[0];

/** The page `want` (an id) of `pages` while it's there, else home. */
export const pageIn = (pages, want) =>
  pages.find((p) => p.id === want) || homeOf(pages);

/** The page an item is on, from its content `c`: a page is its own, a
    link its first end's, an annotation on a node its node's (`contentOf`
    reads another item), anything else the page it names while that's one
    of `pages`, else home. */
export function pageOfItem(id, c, pages, contentOf = () => null) {
  if (!c) return undefined;
  if (isSheet(c)) return id;
  const ids = new Set(pages.map((p) => p.id)),
    home = homeOf(pages).id;
  const own = (x) => (x?.sheet && ids.has(x.sheet) ? x.sheet : home);
  if (c.type === 'edge') return own(contentOf(c.from));
  if (c.type === 'annotation' && c.node) {
    const n = contentOf(c.node);
    return own(n || c);
  }
  return own(c);
}

/** The ids of the items of `items` (a Map of id → content) on page `page`
    (an id of `pages`): each by pageOfItem, a link only while both its ends
    are there. Pages themselves aren't on any. */
export function onPage(items, pages, page) {
  const contentOf = (id) => items.get(id);
  const out = new Set();
  for (const [id, c] of items) {
    if (!c || c._gone || isSheet(c) || c.type === 'edge') continue;
    if (pageOfItem(id, c, pages, contentOf) === page) out.add(id);
  }
  for (const [id, c] of items)
    if (c?.type === 'edge' && !c._gone && out.has(c.from) && out.has(c.to))
      out.add(id);
  return out;
}

/** The rows of `rows` ({ id, content }) on the canvas's first page, as
    its card on Home shows it, as Figma's file thumbnail: all of them on a
    canvas of one page. */
export function firstPageRows(rows) {
  const items = new Map(
    rows.filter((r) => !r.deleted).map((r) => [r.id, r.content]),
  );
  const pages = pagesOf(items);
  if (pages[0].id == null) return rows;
  const on = onPage(items, pages, pages[0].id);
  return rows.filter((r) => on.has(r.id));
}

/** The page each of new items `items` ([{ id, content }], links among
    them) goes on: one it names, else the page of what it's wired to, a
    node already on the canvas (`pageOf(id)`: its page, undefined when it
    isn't there) or another new one, through links among them. A Map of id
    → page id for those that get one; the rest go on the home page. */
export function pagesForNew(items, pageOf) {
  const fresh = new Set(items.map((i) => i.id));
  const out = new Map();
  for (const i of items)
    if (i.content?.sheet && i.content.type !== 'edge')
      out.set(i.id, i.content.sheet);
  const links = items
    .filter((i) => i.content?.type === 'edge')
    .map((i) => i.content);
  for (let grew = true; grew; ) {
    grew = false;
    for (const e of links)
      for (const [a, b] of [
        [e.from, e.to],
        [e.to, e.from],
      ]) {
        if (!fresh.has(b) || out.has(b)) continue;
        const p = fresh.has(a) ? out.get(a) : pageOf(a);
        if (p == null) continue;
        out.set(b, p);
        grew = true;
      }
  }
  return out;
}

/** A new page's name: "Page 2" for a canvas of one, past any taken. */
export function nextPageName(pages) {
  const taken = new Set(pages.map((p) => p.name.toLowerCase()));
  let n = pages.length + 1;
  while (taken.has(`page ${n}`)) n++;
  return `Page ${n}`;
}

/** A copy's name: "Shots copy", then "Shots copy 2" and on. */
export function copyName(pages, name) {
  const taken = new Set(pages.map((p) => p.name.toLowerCase()));
  const base = `${name} copy`.slice(0, PAGE_NAME_MAX);
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

/** The items a canvas of `pages` saves to add a page named `name` after
    page `after` (an id; the last when it's not one): [[id, content]],
    `newId()` naming each. A canvas of one implicit page saves that page
    first, as home, with the name it shows. The new page is the last pair. */
export function addPage(pages, name, after, newId) {
  const out = [];
  let list = pages;
  if (pages.length === 1 && pages[0].id == null) {
    const home = { id: newId(), name: pages[0].name, rank: 0, home: true };
    out.push([home.id, { type: SHEET, name: home.name, rank: 0, home: true }]);
    list = [home];
  }
  const i = list.findIndex((p) => p.id === after);
  const at = i < 0 ? list.length - 1 : i;
  const lo = list[at].rank,
    hi = list[at + 1]?.rank;
  const rank = hi == null ? Math.floor(lo) + 1 : (lo + hi) / 2;
  out.push([newId(), { type: SHEET, name, rank }]);
  return out;
}

/** The ranks that move page `id` of `pages` to place `to` (0 first):
    [[id, rank]] for the pages whose rank changes, numbered 0, 1, 2… */
export function movePage(pages, id, to) {
  const list = pages.filter((p) => p.id !== id);
  const me = pages.find((p) => p.id === id);
  if (!me) return [];
  list.splice(Math.max(0, Math.min(to, list.length)), 0, me);
  return list
    .map((p, i) => [p.id, i])
    .filter(([pid, r]) => pages.find((p) => p.id === pid).rank !== r);
}

/** Where page `page` of canvas `canvas` was left (canvasSpot.js): the
    canvas's own spot for its home page, as before it had pages. */
export const spotKey = (canvas, page, pages) =>
  !page || page === homeOf(pages).id ? canvas : `${canvas}/${page}`;

/** The page each canvas showed last in this browser (`storage`,
    localStorage when it's there), so it opens on it again. */
export function canvasLastPages(storage = () => localStorage, now = Date.now) {
  const KEY = 'fil.canvasPages',
    MAX = 200;
  const all = () => {
    try {
      const v = JSON.parse(storage().getItem(KEY) || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  };
  return {
    get: (canvas) =>
      typeof all()[canvas]?.page === 'string' ? all()[canvas].page : null,
    set(canvas, page) {
      if (!canvas) return;
      const kept = all();
      if (page) kept[canvas] = { page, at: now() };
      else delete kept[canvas];
      const ids = Object.keys(kept);
      if (ids.length > MAX)
        for (const old of ids
          .sort((a, b) => (kept[a].at || 0) - (kept[b].at || 0))
          .slice(0, ids.length - MAX))
          delete kept[old];
      try {
        storage().setItem(KEY, JSON.stringify(kept));
      } catch {
        /* Private windows can refuse storage: it opens on home next time. */
      }
    },
  };
}

export const lastPages = canvasLastPages();
