import { ID, byId, stamp, unstamp } from './designDoc.js';
import {
  EACH,
  ITEM,
  ENTRY,
  ENTRY_AT,
  ENTRY_URL,
  fullPath,
  renderData,
  detailEntry,
  detailHost,
  linkEntries,
  linksEntries,
} from './dataBind.js';
import { getPath, refTo } from '../siteData.js';
import { instanceOf } from './components.js';

/* Editing a page bound to its site's data in the Design tab (dataBind.js):
   - A list's entries are copies of one design, as in Framer: a change to
     a layer in any of them (its style, its layers, a word that isn't
     data) is made in all of them, so they stay one design. An entry that
     is a component's instance is an instance of its own, as in Figma: a
     change in it is its own (its main changes them all).
   - What's bound is the data's: typing into a bound text, or a bound
     image picked, changes that entry only, and goes back to the data when
     the page is saved. */

const BINDING = /^data-fil-bind(?:-([\w:-]+))?$/;
const bindsOf = (el) =>
  [...(el?.attributes || [])]
    .map((a) => [BINDING.exec(a.name), a.value.trim()])
    .filter(([m]) => m)
    .map(([m, path]) => ({ attr: m[1] || 'text', path }));
// What the data holds (not an address the studio works out, @url).
const ownBindsOf = (el) => bindsOf(el).filter((b) => !b.path.startsWith('@'));

/** The list entry `el` is in (the nearest), as { list, item }, or null. */
export function itemOf(el) {
  for (let e = el; e && e.parentElement; e = e.parentElement)
    if (e.parentElement.hasAttribute?.(EACH))
      return { list: e.parentElement, item: e };
  return null;
}
/** `el`'s place in `root` (child indexes), or null when it isn't in it. */
const pathIn = (root, el) => {
  if (!root || !el || (el !== root && !root.contains(el))) return null;
  const p = [];
  for (let e = el; e && e !== root; e = e.parentElement)
    p.unshift([...e.parentElement.children].indexOf(e));
  return p;
};
const at = (root, path) => path.reduce((e, i) => e?.children[i] || null, root);

/** The element whose bound content `el` is part of: itself when it binds
    text or rich text, else the rich text from the data around it. */
export function boundHost(el) {
  if (!el?.getAttribute) return null;
  if (ownBindsOf(el).some((b) => b.attr === 'text' || b.attr === 'html'))
    return el;
  return el.parentElement?.closest?.('[data-fil-bind-html]') || null;
}
/** Whether `op` on `el` changes data rather than design: typing into a
    bound text or into rich text from the data (however it's formatted),
    or setting a bound attribute (an image's src). */
export function isDataOp(op, el) {
  if (op.t === 'html') return !!boundHost(el);
  const binds = ownBindsOf(el);
  if (op.t === 'attr')
    return binds.some(
      (b) =>
        b.attr === op.n ||
        (b.attr === 'text' &&
          op.n === 'src' &&
          /^(img|source|video)$/.test(el.localName)),
    );
  return false;
}

/** `ops` with each change to a layer inside a list entry made in every
    entry of that list too (the same layer by its place), except changes
    to data and changes in an instance in the entry (its own). Moving or
    removing an entry itself stays as it is. */
export function fanOut(d, ops) {
  const out = [];
  for (const op of ops) {
    const id = op.t === 'insert' ? op.parent : op.id;
    const el = id && byId(d, id);
    const it = el && itemOf(el);
    const inst = it && instanceOf(el);
    if (
      !it ||
      !op.t ||
      op.t === 'sheet' ||
      op.t === 'three' ||
      (el === it.item && ['remove', 'move', 'replace'].includes(op.t)) ||
      isDataOp(op, el) ||
      (inst && it.item.contains(inst))
    ) {
      out.push(op);
      continue;
    }
    const path = pathIn(it.item, el);
    const into = op.t === 'move' ? byId(d, op.parent) : null;
    // A layer moved out of its entry is just that layer.
    if (!path || (into && !it.item.contains(into) && into !== it.item)) {
      out.push(op);
      continue;
    }
    const beforePath = op.before ? pathIn(it.item, byId(d, op.before)) : null;
    const intoPath = into ? pathIn(it.item, into) : null;
    for (const other of it.list.children) {
      if (other === it.item) {
        out.push(op);
        continue;
      }
      const t = at(other, path);
      if (!t?.getAttribute(ID)) continue;
      const mapped = { ...op };
      if (op.t === 'insert') mapped.parent = t.getAttribute(ID);
      else mapped.id = t.getAttribute(ID);
      if (op.before)
        mapped.before =
          (beforePath && at(other, beforePath)?.getAttribute(ID)) || null;
      if (into) {
        const p = at(other, intoPath);
        if (!p) continue;
        mapped.parent = p.getAttribute(ID);
      }
      // New layers get ids of their own in each entry.
      if (typeof op.h === 'string' && /data-fil-id=/.test(op.h))
        mapped.h = stamp(d, unstamp(op.h));
      out.push(mapped);
    }
  }
  return out;
}

/** Ops filling element `el` from the data now (its text, attributes and
    lists), with `attrs` set on it first (a list it now repeats for; null
    takes one away); `change(clone)` changes it before (its entries made
    links). */
export function fillOps(d, el, plain, attrs = {}, change = null) {
  const scope = scopeOf(el, plain);
  const clone = el.cloneNode(true);
  for (const [k, v] of Object.entries(attrs))
    v == null ? clone.removeAttribute(k) : clone.setAttribute(k, v);
  change?.(clone);
  renderData(
    clone,
    scope ?? plain,
    (x) => {
      for (const e of [x, ...x.querySelectorAll('[' + ID + ']')])
        e.removeAttribute(ID);
      return x;
    },
    plain,
  );
  // Its own data, as plain ops; a list inside it, rendered whole.
  if (clone.outerHTML === el.outerHTML) return [];
  return [
    {
      t: 'replace',
      id: el.getAttribute(ID),
      h: stamp(d, clone.outerHTML, false),
    },
  ];
}
/** The detail page entry `el` is part of (its page's), or undefined. */
function detailScope(el, plain) {
  const host = detailHost(el);
  return host ? detailEntry(host, plain, plain)?.entry : undefined;
}
/** What `el`'s bindings read from: the list entry it's in, else its
    detail page's entry, else the whole data. */
export function scopeOf(el, plain) {
  const it = itemOf(el);
  if (it) return entryOf(it.item, plain);
  return detailScope(el, plain) ?? plain;
}
/** The data entry a list entry shows, from the data. */
export function entryOf(item, plain) {
  const chain = [];
  for (let e = item; e && e.parentElement; e = e.parentElement)
    if (e.parentElement.hasAttribute?.(EACH)) chain.unshift(e);
  let scope = detailScope(item, plain) ?? plain;
  for (const e of chain) {
    const path = e.parentElement.getAttribute(EACH).trim();
    // A multi-reference's entries, by their places in their collection.
    const to =
      scope !== plain && !path.includes('.') ? refTo(plain, scope, path) : null;
    let list = to ? plain[to] : getPath(scope, path, plain);
    if (list === undefined && scope !== plain) list = getPath(plain, path);
    const i = Number(e.getAttribute('data-fil-i'));
    scope = Array.isArray(list) && Number.isInteger(i) ? list[i] : undefined;
  }
  return scope;
}

/** A detail page's entry and the others it can show, for its pager:
    { path, index, key, entries: [{ key, name }] }, or null for a page
    that isn't one. */
export function detailInfo(d, plain) {
  const body = d?.doc?.body;
  if (!body?.hasAttribute(ENTRY) || !plain) return null;
  const e = detailEntry(body, plain, plain);
  const path = body.getAttribute(ENTRY).trim();
  if (!e) return { path, index: -1, key: null, entries: [] };
  const named = (x, i) =>
    String(
      [x?.name, x?.title, x?.label, x?.heading, x?.slug].find(
        (v) => v != null && String(v).trim(),
      ) ?? `Entry ${i + 1}`,
    );
  return {
    path,
    index: e.index,
    key: e.key,
    entries: e.list.map((x, i) => ({ key: e.keys[i], name: named(x, i) })),
  };
}
/** Ops showing the entry known as `key` on detail page `d`: which one it
    shows, and what's bound filled in from it. */
export function entryOps(d, plain, key) {
  const body = d.doc.body;
  if (!body?.hasAttribute(ENTRY) || body.getAttribute(ENTRY_AT) === key)
    return [];
  const bodyId = body.getAttribute(ID);
  const was = body.getAttribute(ENTRY_AT);
  // Read with it set, then set back: the ops make the change.
  body.setAttribute(ENTRY_AT, key);
  let ops;
  try {
    const binds = (el) =>
      [...el.attributes].some(
        (a) =>
          a.name === EACH ||
          a.name === 'data-fil-if' ||
          /^data-fil-bind(-|$)/.test(a.name),
      );
    const roots = [...d.doc.querySelectorAll('[' + ID + ']')].filter((el) => {
      if (el === body || !binds(el)) return false;
      for (let a = el.parentElement; a && a !== body; a = a.parentElement)
        if (binds(a)) return false;
      return true;
    });
    ops = roots.flatMap((el) => fillOps(d, el, plain));
  } finally {
    if (was == null) body.removeAttribute(ENTRY_AT);
    else body.setAttribute(ENTRY_AT, was);
  }
  return [{ t: 'attr', id: bodyId, n: ENTRY_AT, v: key }, ...ops];
}

/** Ops making list `list`'s entries links to their own pages (`on`), or
    plain again. */
export function linkOps(d, list, plain, on) {
  if (!list?.hasAttribute(EACH) || linksEntries(list) === on) return [];
  return fillOps(d, list, plain, {}, (clone) => linkEntries(clone, on));
}

/** A list's entries put in another order by `ops` (each a move of one of
    them within the list, as a drag or ⌘[ makes): { list, from, order }:
    the list, its entries' places in the data as it shows them, and as it
    would. Null for ops that do anything else. */
export function entryMoveOf(d, ops) {
  if (!ops.length || !ops.every((o) => o.t === 'move')) return null;
  let list = null;
  for (const o of ops) {
    const el = byId(d, o.id);
    const p = el?.parentElement;
    if (
      !p?.hasAttribute(EACH) ||
      !el.hasAttribute(ITEM) ||
      o.parent !== p.getAttribute(ID)
    )
      return null;
    if (list && list !== p) return null;
    list = p;
  }
  const kids = [...list.children].filter((k) => k.hasAttribute(ID));
  const ids = kids.map((k) => k.getAttribute(ID));
  const order = ids.slice();
  for (const o of ops) {
    const at = order.indexOf(o.id);
    if (at < 0) return null;
    order.splice(at, 1);
    const b = o.before ? order.indexOf(o.before) : -1;
    order.splice(b < 0 ? order.length : b, 0, o.id);
  }
  const place = (id) => Number(byId(d, id)?.getAttribute(ITEM));
  const from = ids.filter((id) => byId(d, id).hasAttribute(ITEM)).map(place);
  const to = order.filter((id) => byId(d, id).hasAttribute(ITEM)).map(place);
  if (
    from.some((n) => !Number.isInteger(n)) ||
    from.every((n, i) => n === to[i])
  )
    return null;
  return { list, from, order: to, moved: place(ops[0].id) };
}

/** What a layer can be bound to where it is: the fields of the entry it's
    in (inside a list, or a detail page's), else each single entry's
    fields, as paths. Lists a layer can repeat for: the data's
    collections. */
export function bindable(el, plain) {
  const it = itemOf(el);
  const entry = it ? entryOf(it.item, plain) : (detailScope(el, plain) ?? null);
  const fields = [];
  const lists = [];
  if (entry && typeof entry === 'object')
    for (const [k, v] of Object.entries(entry)) {
      if (k.startsWith('$')) continue;
      // A reference: the fields of the entry it names (author.name), or
      // for several, a list of them.
      const to = refTo(plain, entry, k);
      const target = to && plain[to];
      if (to && Array.isArray(v))
        lists.push({ path: k, label: k, count: v.length, to });
      if (to && !Array.isArray(v) && Array.isArray(target)) {
        const keys = [
          ...new Set(target.flatMap((x) => Object.keys(x || {}))),
        ].filter((f) => !f.startsWith('$'));
        for (const f of keys) {
          const x = getPath(entry, `${k}.${f}`, plain);
          if (x == null || typeof x !== 'object' || Array.isArray(x))
            fields.push({
              path: `${k}.${f}`,
              label: `${k} › ${f}`,
              value: x,
              to,
            });
        }
        continue;
      }
      if (v == null || typeof v !== 'object' || Array.isArray(v))
        fields.push({ path: k, label: k, value: v });
    }
  for (const [k, v] of Object.entries(plain || {})) {
    if (k.startsWith('$')) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [f, x] of Object.entries(v))
        if (x == null || typeof x !== 'object' || Array.isArray(x))
          fields.push({ path: `${k}.${f}`, label: `${k} › ${f}`, value: x });
    }
    // A value at the top of the data (outside a list's entries).
    else if (!it && (v == null || typeof v !== 'object'))
      fields.push({ path: k, label: k, value: v });
  }
  const top = Object.entries(plain || {})
    .filter(([k, v]) => !k.startsWith('$') && Array.isArray(v))
    .map(([k, v]) => ({ path: k, label: k, count: v.length }));
  if (entry && typeof entry === 'object')
    for (const [k, v] of Object.entries(entry))
      if (
        !k.startsWith('$') &&
        Array.isArray(v) &&
        !lists.some((l) => l.path === k)
      )
        lists.push({ path: k, label: k, count: v.length });
  return { fields, lists: [...lists, ...top] };
}

/** Where `el`'s content comes from, for the inspector: each binding with
    its full path and the value the data has now. */
export function bindingsFor(el, plain) {
  return bindsOf(el).map((b) => {
    const full = fullPath(el, b.path, plain);
    // An entry's address is worked out, not held: as the page has it.
    if (b.path === ENTRY_URL)
      return {
        ...b,
        full,
        value: el.getAttribute(b.attr === 'text' ? 'href' : b.attr) || '',
        page: true,
      };
    return { ...b, full, value: getPath(plain, full) };
  });
}
