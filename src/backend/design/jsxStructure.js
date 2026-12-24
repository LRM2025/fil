import { parse } from '@babel/parser';

/* A React app's structure changed in its code, as a person would change
   it: an element deleted, duplicated beside itself, moved before, after or
   into another, or a new one added, each on lines of its own where it was
   written that way, indented as its neighbours are. Elements are numbered
   as jsxElements numbers them (jsxSource.js, the preview's data-fil-src).

   Only an element JSX holds as a child is moved, copied or deleted: one a
   component returns, one a list repeats for each item, or one a condition
   shows is the code's to change ({ error } says which). Each edit says
   where the element it leaves selected now starts (`at`), so the studio
   can select it once the app runs again. Pure. */

/** Elements that can't hold others. */
export const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const SKIP = new Set([
  'loc',
  'start',
  'end',
  'extra',
  'leadingComments',
  'trailingComments',
  'innerComments',
  'range',
]);
const nameOf = (n) =>
  n.type === 'JSXIdentifier'
    ? n.name
    : n.type === 'JSXMemberExpression'
      ? `${nameOf(n.object)}.${nameOf(n.property)}`
      : n.type === 'JSXNamespacedName'
        ? `${n.namespace.name}:${n.name.name}`
        : '';

/** Module `path`'s JSX elements (its `code`) in source order, each with
    where it's written: [{ start, end, name, host, selfClosing, openEnd,
    closeStart, place, parent, sibs }]. `place` is 'child' (a child of an
    element or a fragment), 'return' (what a function returns), 'list'
    (what a list's map gives for each item) or 'expr' (a condition, a
    prop, anything else); `parent` is the index of the element it's a
    child of (-1 for a fragment's, or none); `sibs` the indexes of the
    elements beside it, itself among them, in order. A fragment's child
    has `frag`, the fragment: { start, openEnd, closeStart, place (as an
    element's), ends (whether its last child is an element, not code such
    as {route === '/' ? … : …}) }. Null when the code doesn't parse. */
export function jsxPlaces(code, path = 'src/App.jsx') {
  let ast;
  try {
    ast = parse(code, {
      sourceType: 'module',
      plugins: ['jsx', ...(/\.tsx?$/.test(path) ? ['typescript'] : [])],
    });
  } catch {
    return null;
  }
  const found = [];
  const visit = (node, up) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'JSXElement') found.push({ node, up });
    const next = [...up, node];
    for (const key of Object.keys(node)) {
      if (SKIP.has(key)) continue;
      const v = node[key];
      if (Array.isArray(v)) for (const x of v) visit(x, next);
      else if (v && typeof v.type === 'string') visit(v, next);
    }
  };
  visit(ast.program, []);
  found.sort((a, b) => a.node.start - b.node.start);
  const index = new Map(found.map((f, i) => [f.node, i]));
  // Where a node whose ancestors are `up` is written (jsxPlaces' place).
  const placeOf = (up) => {
    const p = up.at(-1);
    if (p && (p.type === 'JSXElement' || p.type === 'JSXFragment'))
      return 'child';
    for (let i = up.length - 1; i >= 0; i--) {
      const a = up[i];
      if (
        /^(ConditionalExpression|LogicalExpression|JSXExpressionContainer|JSXAttribute)$/.test(
          a.type,
        )
      )
        break;
      if (/Function/.test(a.type)) {
        const call = up[i - 1];
        const list =
          call?.type === 'CallExpression' &&
          call.arguments.includes(a) &&
          call.callee.type === 'MemberExpression' &&
          /^(map|flatMap)$/.test(call.callee.property?.name || '');
        return list ? 'list' : 'return';
      }
    }
    return 'expr';
  };
  return found.map(({ node: n, up }) => {
    const p = up.at(-1);
    const place = placeOf(up);
    const last =
      p?.type === 'JSXFragment'
        ? p.children
            .filter((c) => !(c.type === 'JSXText' && !c.value.trim()))
            .at(-1)
        : null;
    const frag =
      p?.type === 'JSXFragment'
        ? {
            start: p.start,
            openEnd: p.openingFragment.end,
            closeStart: p.closingFragment.start,
            place: placeOf(up.slice(0, -1)),
            ends: last?.type === 'JSXElement',
          }
        : null;
    const sibs =
      place === 'child'
        ? p.children
            .filter((c) => c.type === 'JSXElement')
            .map((c) => index.get(c))
        : [index.get(n)];
    const name = nameOf(n.openingElement.name);
    return {
      start: n.start,
      end: n.end,
      name,
      host:
        n.openingElement.name.type === 'JSXIdentifier' && /^[a-z]/.test(name),
      selfClosing: !!n.openingElement.selfClosing,
      openEnd: n.openingElement.end,
      closeStart: n.closingElement ? n.closingElement.start : null,
      place,
      parent: place === 'child' && p.type === 'JSXElement' ? index.get(p) : -1,
      sibs,
      ...(frag ? { frag } : {}),
    };
  });
}

/** The element of module `path` starting at `start`, by its number; -1. */
export function indexAt(code, path, start) {
  return jsxPlaces(code, path)?.findIndex((e) => e.start === start) ?? -1;
}

/** Whether element `el` (of jsxPlaces) can hold others: a DOM element that
    isn't void. */
export const canHold = (el) => !!el?.host && !VOID.has(el.name);

/* ---------- lines ---------- */
const lineStart = (code, i) => code.lastIndexOf('\n', i - 1) + 1;
const lineEnd = (code, i) => {
  const j = code.indexOf('\n', i);
  return j < 0 ? code.length : j;
};
const indentAt = (code, i) => /^[ \t]*/.exec(code.slice(lineStart(code, i)))[0];
// Whether code from `s` to `e` has its line(s) to itself.
const ownLines = (code, s, e) =>
  /^[ \t]*$/.test(code.slice(lineStart(code, s), s)) &&
  /^[ \t]*$/.test(code.slice(e, lineEnd(code, e)));
// One step of the module's indent: a tab or two spaces, as it's written.
const stepOf = (code) =>
  /^\t/m.test(code) && !/^ {2}/m.test(code) ? '\t' : '  ';
// Element source `src`, written at indent `from`, moved to indent `to`.
const reindent = (src, from, to) =>
  src
    .split('\n')
    .map((l, i) =>
      !i
        ? l
        : l.startsWith(from)
          ? to + l.slice(from.length)
          : to + l.replace(/^[ \t]*/, ''),
    )
    .join('\n');

/** `code` without `s`…`e`, its lines too when it had them to itself:
    { code, from, to } (the range taken out). */
function cut(code, s, e) {
  if (ownLines(code, s, e)) {
    const from = lineStart(code, s);
    const end = lineEnd(code, e);
    const to = end < code.length ? end + 1 : end;
    return { code: code.slice(0, from) + code.slice(to), from, to };
  }
  return { code: code.slice(0, s) + code.slice(e), from: s, to: e };
}

/** `code` with element source `src` (written at indent `from`) put
    `where` ('before', 'after' or 'inside', as the last child) element
    `ref`: { code, at } (where it starts now). */
function put(code, ref, where, src, from) {
  if (where === 'before' || where === 'after') {
    if (ownLines(code, ref.start, ref.end)) {
      const ind = indentAt(code, ref.start);
      const text = reindent(src, from, ind);
      if (where === 'before') {
        const pos = lineStart(code, ref.start);
        return {
          code: code.slice(0, pos) + ind + text + '\n' + code.slice(pos),
          at: pos + ind.length,
        };
      }
      return {
        code: code.slice(0, ref.end) + '\n' + ind + text + code.slice(ref.end),
        at: ref.end + 1 + ind.length,
      };
    }
    const pos = where === 'before' ? ref.start : ref.end;
    return { code: code.slice(0, pos) + src + code.slice(pos), at: pos };
  }
  const tag = indentAt(code, ref.start);
  const kid = tag + stepOf(code);
  const text = reindent(src, from, kid);
  if (ref.selfClosing) {
    // <div /> → <div>…</div>
    const close = code.lastIndexOf('/>', ref.end);
    const open = code.slice(0, close).replace(/[ \t\r\n]*$/, '');
    const head = open + '>\n' + kid;
    return {
      code: head + text + '\n' + tag + `</${ref.name}>` + code.slice(ref.end),
      at: head.length,
    };
  }
  const inner = code.slice(ref.openEnd, ref.closeStart);
  if (!inner.trim()) {
    const head = code.slice(0, ref.openEnd) + '\n' + kid;
    return {
      code: head + text + '\n' + tag + code.slice(ref.closeStart),
      at: head.length,
    };
  }
  if (
    /^[ \t]*$/.test(code.slice(lineStart(code, ref.closeStart), ref.closeStart))
  ) {
    const pos = lineStart(code, ref.closeStart);
    const ind = indentAt(code, ref.closeStart) + stepOf(code);
    return {
      code:
        code.slice(0, pos) +
        ind +
        reindent(src, from, ind) +
        '\n' +
        code.slice(pos),
      at: pos + ind.length,
    };
  }
  return {
    code: code.slice(0, ref.closeStart) + src + code.slice(ref.closeStart),
    at: ref.closeStart,
  };
}

// Why element `el` stays where it's written, or null.
const fixed = (el) => (el.place === 'child' ? null : el.place);

/** `code` without element `k` (a component used there for the last
    time, its import too): { code } or { error }. */
export function removeAt(code, path, k) {
  const el = jsxPlaces(code, path)?.[k];
  if (!el) return { error: 'gone' };
  if (fixed(el)) return { error: fixed(el) };
  const out = cut(code, el.start, el.end).code;
  return {
    code:
      el.host || !/^[A-Z][\w$]*$/.test(el.name)
        ? out
        : withoutImport(out, el.name),
  };
}
// `code` without its import of component `name`, when nothing in it uses
// that name any more.
function withoutImport(code, name) {
  const line = new RegExp(
    `^import\\s+${name.replace(/\$/g, '\\$')}\\s+from\\s+['"][^'"]+['"];?[ \\t]*\\r?\\n`,
    'm',
  );
  const rest = code.replace(line, '');
  return rest !== code &&
    !new RegExp(`(^|[^\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(rest)
    ? rest
    : code;
}

/** `code` with element `k` copied right after itself: { code, at } (the
    copy's start) or { error }. */
export function duplicateAt(code, path, k) {
  const el = jsxPlaces(code, path)?.[k];
  if (!el) return { error: 'gone' };
  if (fixed(el)) return { error: fixed(el) };
  return put(
    code,
    el,
    'after',
    code.slice(el.start, el.end),
    indentAt(code, el.start),
  );
}

/** `code` with element `k` moved `where` ('before', 'after' or 'inside')
    element `t`: { code, at } (its new start) or { error }. */
export function moveAt(code, path, k, t, where) {
  const els = jsxPlaces(code, path);
  const el = els?.[k],
    to = els?.[t];
  if (!el || !to) return { error: 'gone' };
  if (fixed(el)) return { error: fixed(el) };
  if (k === t || (to.start >= el.start && to.end <= el.end))
    return { error: 'itself' };
  if (where === 'inside' ? !canHold(to) : fixed(to))
    return { error: where === 'inside' ? 'hold' : fixed(to) };
  // Already there: nothing to change.
  const sibs = el.sibs,
    i = sibs.indexOf(k);
  if (
    where !== 'inside' &&
    to.parent === el.parent &&
    sibs.includes(t) &&
    ((where === 'after' && sibs[i - 1] === t) ||
      (where === 'before' && sibs[i + 1] === t))
  )
    return { error: 'same' };
  if (where === 'inside' && el.parent === t && sibs.at(-1) === k)
    return { error: 'same' };
  const src = code.slice(el.start, el.end);
  const c = cut(code, el.start, el.end);
  const len = c.to - c.from;
  const at = (n) => (n == null ? n : n >= c.to ? n - len : n);
  const ref = {
    ...to,
    start: at(to.start),
    end: at(to.end),
    openEnd: at(to.openEnd),
    closeStart: at(to.closeStart),
  };
  return put(c.code, ref, where, src, indentAt(code, el.start));
}

/** `code` with new element source `src` put `where` ('inside' or 'after')
    element `k`, or ('end') last in the fragment it's a child of, after any
    code there: { code, at } or { error }. */
export function insertAt(code, path, k, where, src) {
  const el = jsxPlaces(code, path)?.[k];
  if (!el) return { error: 'gone' };
  if (where === 'end')
    return el.frag
      ? put(
          code,
          { ...el.frag, name: '', selfClosing: false },
          'inside',
          src,
          '',
        )
      : { error: 'hold' };
  if (where === 'inside' ? !canHold(el) : fixed(el))
    return { error: where === 'inside' ? 'hold' : fixed(el) };
  return put(code, el, where, src, '');
}

/** The element beside element `k` (`dir` -1 before it, 1 after it) among
    the ones its parent holds: its index, or -1. */
export function siblingOf(code, path, k, dir) {
  const el = jsxPlaces(code, path)?.[k];
  if (!el || el.place !== 'child') return -1;
  return el.sibs[el.sibs.indexOf(k) + dir] ?? -1;
}

/** Where something added to a page module with nothing selected goes, at
    the end of the page: into the element it returns ({ k, where: 'inside'
    }), or last in the fragment it returns: after its last element ({ k,
    where: 'after' }), or after the code it ends with, such as a route's
    {route === '/about' ? … : …} ({ k, where: 'end' }, insertAt); null. */
export function addSpot(code, path) {
  const els = jsxPlaces(code, path);
  if (!els) return null;
  const root = els.findIndex((e) => e.place === 'return' && canHold(e));
  if (root >= 0) return { k: root, where: 'inside' };
  // (The fragment it returns, not one inside a condition in it.)
  const kids = els.filter((e) => e.place === 'child' && e.parent === -1);
  const kid = kids.find((e) => e.frag?.place === 'return') || kids[0];
  if (!kid) return null;
  return {
    k: kid.sibs.at(-1),
    where: kid.frag && !kid.frag.ends ? 'end' : 'after',
  };
}

const SRC = /^[\w./-]+:\d+$/;
const atOf = (src) => {
  const i = src.lastIndexOf(':');
  return { path: src.slice(0, i), k: Number(src.slice(i + 1)) };
};
/** Where a place the preview names, as something is dragged onto it
    (reactFrame.js dropSpots: { src, where, up, comp }), is in the code:
    { path, k, where } for insertAt, or null where the code doesn't allow
    one. `places(path)` is module `path`'s jsxPlaces. Beside an element
    only where JSX holds it as a child; inside only what can hold others.
    Beside a component's own outermost element (`comp`: its name, and which
    of that name it is among those the element `up` holds) is beside the
    component, where it's used. */
export function placeOfSpot(sp, places) {
  if (
    !sp ||
    !SRC.test(sp.src || '') ||
    !['before', 'after', 'inside'].includes(sp.where)
  )
    return null;
  let { path, k } = atOf(sp.src);
  if (sp.comp && SRC.test(sp.up || '')) {
    const up = atOf(sp.up);
    const same = (places(up.path) || [])
      .map((e, i) =>
        e.place === 'child' && e.parent === up.k && e.name === sp.comp.name
          ? i
          : -1,
      )
      .filter((i) => i >= 0);
    if (same[sp.comp.n] == null) return null;
    path = up.path;
    k = same[sp.comp.n];
  }
  const el = places(path)?.[k];
  if (!el || (sp.where === 'inside' ? !canHold(el) : el.place !== 'child'))
    return null;
  return { path, k, where: sp.where };
}
