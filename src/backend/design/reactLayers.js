/* A React app's layers (frameLayers in reactFrame.js, read in its frame)
   as the Design tab's Layers shows them, and where a layer is written.
   Pure: they run without a browser. */

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const KINDS = new Set([
  'frame',
  'text',
  'link',
  'button',
  'image',
  'video',
  'canvas',
  'svg',
  'input',
  'list',
]);
const NAME = /^[A-Z][\w$.]*$/;
const SRC = /^[\w./-]+:\d+$/;

/** The layers as the frame says they are, checked (an app's own code
    could post anything): components ({ id, name, comp, file, kids }) and
    elements ({ id, src, idx, tag, name, kind, kids }), at most `max` of
    them, `depth` deep. Null when it hasn't any to say. */
export function cleanLayers(list, { max = 2000, depth = 80 } = {}) {
  if (!Array.isArray(list)) return null;
  let n = 0;
  const ids = new Set();
  const walk = (xs, d) => {
    const out = [];
    if (!Array.isArray(xs) || d > depth) return out;
    for (const x of xs) {
      if (n >= max) break;
      if (!x || typeof x !== 'object') continue;
      let node;
      if (x.comp === true) {
        const name = str(x.name, 80);
        if (!NAME.test(name)) continue;
        const file = str(x.file, 300);
        // Its plain props, as React has them (words, numbers, yes or no).
        // (And an object's or a list's plain values, one level in.)
        const plain = (v) =>
          typeof v === 'string'
            ? v.slice(0, 160)
            : typeof v === 'boolean' ||
                (typeof v === 'number' && Number.isFinite(v))
              ? v
              : undefined;
        const NAME_K = /^[A-Za-z_$][\w$-]{0,60}$/;
        const props = {};
        if (x.props && typeof x.props === 'object' && !Array.isArray(x.props))
          for (const [k, v] of Object.entries(x.props).slice(0, 24)) {
            if (!NAME_K.test(k)) continue;
            if (plain(v) !== undefined) props[k] = plain(v);
            else if (Array.isArray(v))
              props[k] = v
                .slice(0, 20)
                .map(plain)
                .filter((y) => y !== undefined);
            else if (v && typeof v === 'object')
              props[k] = Object.fromEntries(
                Object.entries(v)
                  .slice(0, 16)
                  .filter(([f, y]) => NAME_K.test(f) && plain(y) !== undefined)
                  .map(([f, y]) => [f, plain(y)]),
              );
          }
        node = {
          id: str(x.id, 120) || 'c:' + name,
          name,
          comp: true,
          file: SRC.test(file + ':0') ? file : null,
          props,
        };
      } else {
        const src = str(x.src, 300);
        if (!SRC.test(src)) continue;
        const idx = Number.isInteger(x.idx) && x.idx >= 0 ? x.idx : 0;
        const tag = str(x.tag, 40).toLowerCase();
        node = {
          id: src + '#' + idx,
          src,
          idx,
          tag,
          name: str(x.name, 80) || tag,
          kind: KINDS.has(x.kind) ? x.kind : 'frame',
        };
      }
      // (Each once.)
      if (ids.has(node.id)) continue;
      ids.add(node.id);
      n++;
      node.kids = walk(x.kids, d + 1);
      out.push(node);
    }
    return out;
  };
  return walk(list, 0);
}

/** Layer `id` in `list`, and the layers it's in, outermost first:
    { node, path }, or null. */
export function findLayer(list, id) {
  const path = [];
  const look = (xs) => {
    for (const x of xs || []) {
      if (x.id === id) return x;
      path.push(x);
      const got = look(x.kids);
      if (got) return got;
      path.pop();
    }
    return null;
  };
  const node = look(list);
  return node ? { node, path } : null;
}

/** The first element a layer is or holds: what selecting it on the page
    selects (a component's own root). */
export function firstElement(node) {
  if (!node) return null;
  if (node.src) return node;
  for (const k of node.kids || []) {
    const got = firstElement(k);
    if (got) return got;
  }
  return null;
}

/** The line component `name` is defined on in `code` (function Name,
    const Name =, class Name), or 1. */
export function definedAt(code, name) {
  const n = String(name || '').replace(/[^\w$]/g, (c) => '\\' + c);
  if (!n) return 1;
  const m = new RegExp(
    `\\b(?:function\\s*\\*?\\s*${n}\\b|(?:const|let|var)\\s+${n}\\s*=|class\\s+${n}\\b)`,
  ).exec(String(code || ''));
  return m ? String(code).slice(0, m.index).split('\n').length : 1;
}

/** The layers open when a page's are first shown: the page, what's at its
    top, and the way to its components a few levels in (an App, its
    layout, its header, the page, its footer), so the page's parts read at
    once; what a component renders stays shut. */
export function openAtFirst(list, { depth = 4, top = 1 } = {}) {
  const out = new Set(['root']);
  // Whether `x` holds a component within `n` levels.
  const holds = (x, n) =>
    n > 0 && (x.kids || []).some((k) => k.comp || holds(k, n - 1));
  const walk = (xs, d) => {
    for (const x of xs || []) {
      if (!x.kids?.length || d >= depth) continue;
      if (d < top || holds(x, 2) || (x.comp && !out.has(x.id) && d < 2))
        out.add(x.id);
      walk(x.kids, d + 1);
    }
  };
  walk(list, 0);
  return out;
}
