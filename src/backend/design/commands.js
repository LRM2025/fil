/* What ⌘K offers while a page or an app is open in the Design tab: every row
   of its Fil menu, its layers by name, the site's other pages and what Insert
   adds. Each is read from what the editor holds as ⌘K opens. A few show before
   anything's typed; the rest come up as you search. */

const SHOWN_FIRST = new Set([
  'find',
  'history',
  'keys',
  'fit',
  'play',
  'save',
  'review',
]);
const ICONS = { File: 'file', Edit: 'pencil', View: 'eye', Object: 'frame' };
const NAME_MOST = 80;

const keysOf = (kbd) =>
  kbd && !/^[A-Za-z ]{2,}$/.test(kbd) ? [...kbd] : undefined;

/** A Fil menu's rows (FilMenu.jsx: [{ label, items }]) as commands; what's
    switched off now isn't offered. */
export function menuCommands(menus, where = 'This page') {
  return (menus || []).flatMap((m, i) =>
    (m.items || [])
      .filter((it) => it.v != null && !it.disabled && it.label)
      .map((it) => ({
        g: where,
        l: it.label,
        sub: m.label,
        i: it.icon || ICONS[m.label] || 'chev-r',
        k: keysOf(it.kbd),
        cmd: `dz:m:${i}:${it.v}`,
        top: true,
        searched: !SHOWN_FIRST.has(it.v),
      })),
  );
}

/** A page's layers (designDoc.js layersOf), named, as commands to go to each. */
export function layerCommands(tree, iconOf = () => 'frame') {
  const out = [];
  const walk = (n, top) => {
    if (!top && n.name)
      out.push({
        g: 'Layers',
        l: n.name.slice(0, NAME_MOST),
        sub: 'Layer',
        i: iconOf(n.kind),
        cmd: `dz:l:${n.id}`,
        top: true,
        searched: true,
      });
    for (const k of n.kids || []) walk(k);
  };
  if (tree) walk(tree, true);
  return out;
}

/** The site's other pages as commands. */
export const pageCommands = (pages) =>
  (pages || []).map((p) => ({
    g: 'Pages',
    l: `Go to ${p.name}`,
    sub: 'Page',
    i: 'file',
    cmd: `dz:p:${p.key}`,
    top: true,
    searched: true,
  }));

/** Insert's items as commands (the one that's for the agent isn't one). */
export const insertCommands = (items) =>
  (items || [])
    .filter((it) => !it.agent && it.key)
    .map((it) => ({
      g: 'Insert',
      l: `Add ${it.tip && !/^(Add|Insert)/.test(it.tip) ? it.tip : it.label}`,
      sub: `Insert, ${it.group || ''}`,
      i: it.icon || 'plus',
      cmd: `dz:i:${it.key}`,
      top: true,
      searched: true,
    }));

/** Runs command `key` by what it says: `go` { menus, layer, page, insert }. */
export function runCommand(key, go) {
  const m = /^dz:m:(\d+):(.*)$/.exec(key);
  if (m) return go.menus?.()?.[+m[1]]?.run?.(m[2]);
  const o = /^dz:([lpi]):(.*)$/.exec(key);
  if (!o) return undefined;
  return { l: go.layer, p: go.page, i: go.insert }[o[1]]?.(o[2]);
}

/** Of a search's results, no more than `most` layers. */
export function fewerLayers(list, most = 12) {
  let n = 0;
  return list.filter((c) => c.g !== 'Layers' || ++n <= most);
}
