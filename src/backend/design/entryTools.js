import { ID, byId, stamp } from './designDoc.js';
import {
  EACH,
  ITEM,
  ENTRY,
  ENTRY_URL,
  SHOW_IF,
  PAGED,
  PAGE_AT,
  PAGER,
  SELF,
  entryHref,
  linksEntries,
  parseWheres,
  wheresText,
  holds,
  boundHtml,
  detailHost,
  instanceEntry,
  listPaging,
} from './dataBind.js';
import {
  entryOps,
  linkOps,
  fillOps,
  detailInfo,
  fanOut,
  itemOf,
  scopeOf,
  bindable,
} from './dataEdit.js';
import {
  reorderEntries,
  orderAfterMove,
  entryKeys,
  getPath,
  typeOfField,
  refTo,
  isRef,
  entryStatus,
} from '../siteData.js';
import { detailTemplate, entryLinkOf, pagerHtml } from '../detailPages.js';

/* The Design tab's work with a site's collections on a page (DesignEditor
   wires it in): a list's entries moved on the page move in the data, a
   list sorted, filtered or cut short, its entries linked to their pages,
   a detail page made, and the entry a detail page shows. Made on each
   render from what the editor has then: `doc` and `hist` are its refs,
   `pageData()` the site's data as the page reads it now, `commit` its
   change, `saveData(src, data, note, { show })` saves a data file of the
   page's (shown on the page at once unless `show` is false) as the stage's
   cells do, `select(ids)` its selection. */

const named = (it, i) =>
  String(
    [it?.name, it?.title, it?.label, it?.heading, it?.slug].find(
      (v) => v != null && String(v).trim(),
    ) ?? `Entry ${i + 1}`,
  );

export function entryTools({
  doc,
  hist,
  pageData,
  commit,
  saveData,
  toast,
  select,
  studio,
  site,
  base,
  opened,
  sysNode,
  tokens,
  flush,
  serialize,
  unsaved,
}) {
  // The data file a collection is in (the last that has it, as pages read
  // them), and the collection.
  const sourceOf = (path) => {
    const pd = pageData();
    const src =
      pd &&
      [...pd.sources]
        .reverse()
        .find((s) => s.data.collections.some((c) => c.key === path && c.list));
    return src
      ? { src, c: src.data.collections.find((c) => c.key === path) }
      : null;
  };
  // The site's pages, as the Pages list has them, of this page's site.
  const sitePages = () => {
    const mine = new Set(
      (site?.pagesOf?.(base.current) || []).map((x) => x.key),
    );
    return (studio?.list || []).filter(
      (x) => x.kind === 'page' && mine.has(x.key),
    );
  };

  /** A list's entries moved on the page (`em`, entryMoveOf's), moved in
      the data instead: the data file saves the new order, this page and
      every other showing it follow, and undo puts it back. */
  function moveEntries(em) {
    const path = em.list.getAttribute(EACH).trim();
    const sort = em.list.getAttribute('data-fil-sort');
    if (sort) {
      toast(
        `${path} is sorted by ${sort.replace(/^-/, '')}, so its entries keep that order. Set Sort to Data order to arrange them by hand.`,
        { bad: true },
      );
      return false;
    }
    const got = sourceOf(path);
    if (!got) {
      toast(
        `These entries follow the data’s order: reorder them in ${pageData()?.sources?.[0]?.name || 'the site’s data'}.`,
        { bad: true },
      );
      return false;
    }
    const { src, c } = got;
    const next = orderAfterMove(c.items.length, em.from, em.order);
    const data = reorderEntries(src.data, path, next);
    if (data === src.data) return false;
    const name = named(c.items[em.moved], em.moved);
    const listId = em.list.getAttribute(ID);
    const top = hist.current.done.at(-1);
    saveData(src, data, `Moved ${name} in ${c.name}`.slice(0, 120));
    // Undo and redo move it in the data too (the page's own steps put the
    // list back as it was).
    const back = c.items.map((_, k) => next.indexOf(k));
    const step = hist.current.done.at(-1);
    const again = (order, what) => () => {
      const now = sourceOf(path);
      if (!now) return;
      const d = reorderEntries(now.src.data, path, order);
      if (d !== now.src.data)
        saveData(now.src, d, `${what} ${name} in ${c.name}`.slice(0, 120), {
          show: false,
        });
    };
    if (step && step !== top)
      step.data = {
        undo: again(back, 'Moved back'),
        redo: again(next, 'Moved'),
      };
    // It stays selected, in its new place.
    const at = next.indexOf(em.moved);
    const el = [...(byId(doc.current, listId)?.children || [])].find(
      (k) => Number(k.getAttribute(ITEM)) === at,
    );
    if (el?.getAttribute(ID)) select([el.getAttribute(ID)]);
    toast(
      `Moved ${name} in ${c.name}: the data’s order, and every page showing it.`,
      { quiet: true },
    );
    return true;
  }

  /** The detail page shows the entry known as `key`. */
  function showEntry(key) {
    const pd = pageData();
    if (!pd || !doc.current) return false;
    return commit(entryOps(doc.current, pd.plain, key), { force: true });
  }
  /** Link `href` followed in a preview, when it's an entry's page of this
      site: its collection's detail page opens on it. Whether it was. */
  function openEntryLink(href) {
    const e = entryLinkOf(href);
    const p = e && sitePages().find((x) => x.detail === e.collection);
    if (!p) return false;
    if (p.key === studio.current) showEntry(e.key);
    else {
      studio.open(p.key);
      studio.pulse?.(p.key, { entry: e.key });
    }
    return true;
  }
  /** List element `list` with `attrs` set (sort, filter, limit; null to
      take one away), filled in again: one undo step. */
  function setList(list, attrs) {
    const pd = pageData();
    if (!pd) return false;
    return commit(fillOps(doc.current, list, pd.plain, attrs), { force: true });
  }
  /** List `list`'s entries made links to their own pages, or not. */
  function linkList(list, on) {
    const pd = pageData();
    if (!pd) return false;
    const done = commit(linkOps(doc.current, list, pd.plain, on), {
      force: true,
    });
    if (done)
      toast(
        on
          ? 'Each entry links to its own page now.'
          : 'The entries aren’t links any more.',
        { quiet: true },
      );
    return done;
  }

  /** List `list` shown `size` entries a page (none: all of them), with a
      pager after it: Previous and Next (`style` 'pages') or Load more
      ('more'). The page's pager follows its first paged list, so one is
      made where there's none, and goes with the last paged list. One undo
      step. */
  function setPaging(list, size, style = 'pages') {
    const pd = pageData();
    const d = doc.current;
    if (!pd || !d) return false;
    const attrs = { [PAGED]: size > 0 ? String(size) : null, [PAGE_AT]: null };
    const ops = fillOps(d, list, pd.plain, attrs);
    const pagers = [...d.doc.querySelectorAll(`[${PAGER}]`)];
    const others = [...d.doc.querySelectorAll(`[${EACH}][${PAGED}]`)].filter(
      (x) => x !== list,
    );
    const styleOf = (p) =>
      p.querySelector('[data-fil-more]') ? 'more' : 'pages';
    if (
      size > 0 &&
      (!pagers.length || pagers.some((p) => styleOf(p) !== style))
    ) {
      for (const p of pagers)
        ops.push({ t: 'remove', id: p.getAttribute(ID), ws: true });
      const probe = list.cloneNode(true);
      for (const [k, v] of Object.entries(attrs))
        v == null ? probe.removeAttribute(k) : probe.setAttribute(k, v);
      const paging = listPaging(probe, scopeOf(list, pd.plain), pd.plain);
      const at =
        pagers[0]?.parentElement && pagers[0].parentElement !== list
          ? pagers[0]
          : list;
      ops.push({
        t: 'insert',
        parent: at.parentElement.getAttribute(ID),
        before: at.nextElementSibling?.getAttribute(ID) || null,
        h: stamp(d, pagerHtml(style, paging, tokens)),
      });
    } else if (!(size > 0) && !others.length)
      for (const p of pagers)
        ops.push({ t: 'remove', id: p.getAttribute(ID), ws: true });
    return commit(ops, { force: true });
  }

  /** What the inspector's Data section shows of list `el` (a
      data-fil-each), with its actions. */
  function listInfo(el) {
    const path = el.getAttribute(EACH).trim();
    const pd = pageData();
    // The entry it's in (a detail page's, a list's), for "same as this
    // entry"; a multi-reference of that entry's repeats for the entries it
    // names, from their collection.
    const self = pd ? scopeOf(el, pd.plain) : null;
    const inEntry = !!self && self !== pd.plain && typeof self === 'object';
    const to = inEntry ? refTo(pd.plain, self, path) : null;
    const all = to ? self[path] : pd?.plain?.[path];
    const got = sourceOf(to || path);
    const plain = pd?.plain || {};
    // Each field's choices for a filter's value: an option's, and the
    // entries a reference can name.
    const choicesOf = (f) => {
      if (f.type === 'option')
        return (f.options || []).map((o) => ({ v: o, label: o }));
      const list = isRef(f.type) && f.to ? plain[f.to] : null;
      if (!Array.isArray(list)) return null;
      const keys = entryKeys(list);
      return list.map((x, i) => ({ v: keys[i], label: named(x, i) }));
    };
    const fields =
      got?.c.fields.filter(
        (f) => !['json', 'richtext', 'markdown', 'image'].includes(f.type),
      ) || [];
    const sort = el.getAttribute('data-fil-sort') || '';
    const limit = parseInt(el.getAttribute('data-fil-limit'), 10);
    const size = parseInt(el.getAttribute(PAGED), 10);
    const pager = doc.current?.doc?.querySelector(`[${PAGER}]`);
    const paging = size > 0 && pd ? listPaging(el, self || plain, plain) : null;
    const wheres = parseWheres(el.getAttribute('data-fil-where'));
    const detail = to
      ? null
      : sitePages().find((x) => x.detail === path) || null;
    const setWheres = (list) =>
      setList(el, { 'data-fil-where': wheresText(list) });
    return {
      path,
      name: got?.c.name || path,
      count: [...el.children].filter((k) => k.hasAttribute(ITEM)).length,
      total: Array.isArray(all) ? all.length : null,
      // Drafts and entries waiting for their time: shown here, not
      // published.
      waiting: Array.isArray(all)
        ? all.filter((it) => entryStatus(it).status !== 'live').length
        : 0,
      // Its entries are instances, each with its own changes.
      instances: instanceEntry(el.firstElementChild),
      fields: fields.map((f) => ({
        key: f.key,
        type: f.type,
        label: f.name || f.key,
        choices: choicesOf(f),
      })),
      sort: sort
        ? { key: sort.replace(/^-/, ''), desc: sort.startsWith('-') }
        : null,
      // Its filters, all kept; "leave this entry out" apart.
      wheres: wheres.filter((w) => w.path !== SELF),
      inEntry,
      notSelf: wheres.some((w) => w.path === SELF && w.op === 'unset'),
      limit: limit > 0 ? limit : null,
      paged:
        size > 0
          ? {
              size,
              pages: paging?.pages || 1,
              style: pager?.querySelector('[data-fil-more]') ? 'more' : 'pages',
            }
          : null,
      linked: linksEntries(el),
      detail: detail ? { key: detail.key, name: detail.name } : null,
      onAttrs: (attrs) => setList(el, attrs),
      onWheres: (list) =>
        setWheres([...list, ...wheres.filter((w) => w.path === SELF)]),
      onNotSelf: (on) =>
        setWheres([
          ...wheres.filter((w) => w.path !== SELF),
          ...(on ? [{ path: SELF, op: 'unset' }] : []),
        ]),
      onPaging: (n, style) => setPaging(el, n, style),
      onLink: (on) => linkList(el, on),
      onDetail: () => newDetailPage(path),
      onOpenDetail: detail ? () => studio.open(detail.key) : null,
    };
  }

  /** A new detail page for collection `path`, made from this page (its
      head, header and footer) and opened: free, one entry at a time. */
  async function newDetailPage(path) {
    const got = sourceOf(path);
    if (!got || !studio || !doc.current) return false;
    await flush?.();
    const { c } = got;
    const taken = new Set((studio.list || []).map((p) => p.name));
    let name = `${c.name} detail`;
    for (let i = 2; taken.has(name); i++) name = `${c.name} detail ${i}`;
    const pages = site?.pagesOf?.(base.current) || [];
    const here = pages.find((x) => x.here);
    const list =
      here && !sitePages().find((x) => x.key === here.key)?.detail
        ? here
        : pages.find((x) => x.href === 'index.html') || null;
    const text = detailTemplate({
      text: serialize(),
      collection: c,
      tokens,
      back: list
        ? { href: list.href, label: `All ${String(c.name).toLowerCase()}` }
        : null,
    });
    try {
      const made = await studio.create({
        mode: 'blank',
        detail: path,
        from: base.current,
        opened,
        name,
        unsaved: unsaved(),
        system: sysNode,
        text,
      });
      if (made)
        toast(
          `${name} shows one entry of ${c.name} at a time; each gets its own page at ${path}/<slug>.html.`,
          { quiet: true },
        );
      return !!made;
    } catch (e) {
      toast(e?.message || 'The page couldn’t be made.', { bad: true });
      return false;
    }
  }

  /** What layer `el` can be bound to (dataEdit's bindable), each field
      with its type, from the data files: rich text, a link, yes or no. */
  function can(el) {
    const pd = pageData();
    const b = bindable(el, pd.plain);
    const types = new Map();
    for (const s of pd.sources)
      for (const c of s.data.collections)
        for (const f of c.fields) {
          types.set(`${c.key}.${f.key}`, f.type);
          if (c.key === '$top') types.set(f.key, f.type);
        }
    // An entry's own fields: its collection's types (a reference's, the
    // collection it names).
    const coll =
      itemOf(el)?.list.getAttribute(EACH)?.trim() ||
      detailHost(el)?.getAttribute(ENTRY)?.trim() ||
      null;
    const typeOf = (f) =>
      (f.to && types.get(`${f.to}.${f.path.split('.').pop()}`)) ||
      (coll && types.get(`${coll}.${f.path}`)) ||
      types.get(f.path) ||
      typeOfField(f.path.split('.').pop(), [f.value]);
    return {
      ...b,
      fields: b.fields.map((f) => ({ ...f, type: typeOf(f) })),
    };
  }
  /** Layer `el` (and its copies in a list's other entries) bound to the
      data, as `spec` says, showing the data's value now: "name" its text
      (an image's picture), "html:body" its rich text, "href:url" a link's
      address, "if:featured" whether it shows. One undo step. */
  function bind(el, spec) {
    const pd = pageData();
    const d = doc.current;
    const m = /^(html|href|if):(.*)$/.exec(spec);
    const kind = m ? m[1] : 'text';
    const path = m ? m[2] : spec;
    const n =
      kind === 'html'
        ? 'data-fil-bind-html'
        : kind === 'href'
          ? 'data-fil-bind-href'
          : kind === 'if'
            ? SHOW_IF
            : /^(img|source|video)$/.test(el.localName)
              ? 'data-fil-bind-src'
              : 'data-fil-bind';
    const id = el.getAttribute(ID);
    // Its text and its rich text are one or the other.
    const other =
      n === 'data-fil-bind-html'
        ? 'data-fil-bind'
        : n === 'data-fil-bind'
          ? 'data-fil-bind-html'
          : null;
    const marks = fanOut(d, [
      { t: 'attr', id, n, v: path },
      ...(other && el.hasAttribute(other)
        ? [{ t: 'attr', id, n: other, v: null }]
        : []),
    ]);
    const fills = [];
    for (const k of marks) {
      if (k.n !== n) continue;
      const t = byId(d, k.id);
      const scope = t ? scopeOf(t, pd.plain) : pd.plain;
      if (kind === 'if') {
        fills.push({
          t: 'attr',
          id: k.id,
          n: 'hidden',
          v: holds(scope, path, pd.plain) ? null : '',
        });
        continue;
      }
      let v = getPath(scope, path, pd.plain);
      if (v === undefined) v = getPath(pd.plain, path);
      if (v === undefined) continue;
      if (kind === 'html') {
        fills.push({ t: 'html', id: k.id, h: stamp(d, boundHtml(v)) });
        continue;
      }
      v = Array.isArray(v)
        ? v.join(', ')
        : typeof v === 'object' && v
          ? JSON.stringify(v)
          : String(v ?? '');
      if (n === 'data-fil-bind-src')
        fills.push({ t: 'attr', id: k.id, n: 'src', v });
      else if (kind === 'href')
        fills.push({ t: 'attr', id: k.id, n: 'href', v });
      else
        fills.push({
          t: 'html',
          id: k.id,
          h: v.replace(/&/g, '&amp;').replace(/</g, '&lt;'),
        });
    }
    if (!commit([...marks, ...fills], { force: true })) return false;
    const from = pd.sources.map((s) => s.name).join(', ');
    toast(
      kind === 'if'
        ? `Shows only when ${path.startsWith('!') ? `${path.slice(1)} isn’t set` : `${path} is set`} in ${from}.`
        : kind === 'href'
          ? `Links to ${path} from ${from} now.`
          : `Shows ${path}${kind === 'html' ? ' as rich text' : ''} from ${from} now.`,
      { quiet: true },
    );
    return true;
  }
  /** `el` shown whatever the data says again (in every entry). */
  function unbindIf(el) {
    const d = doc.current;
    const marks = fanOut(d, [
      { t: 'attr', id: el.getAttribute(ID), n: SHOW_IF, v: null },
    ]);
    return commit(
      [
        ...marks,
        ...marks.map((k) => ({ t: 'attr', id: k.id, n: 'hidden', v: null })),
      ],
      { force: true },
    );
  }

  /** Link `el` (an <a> in a list's entry) to its entry's page, in every
      entry, or not: { path, on, set(on) }, or null for any other layer. */
  function entryLink(el) {
    const pd = pageData();
    const it = el && pd && el.localName === 'a' ? itemOf(el) : null;
    if (!it) return null;
    const path = it.list.getAttribute(EACH).trim();
    return {
      path,
      on: el.getAttribute('data-fil-bind-href') === ENTRY_URL,
      set: (on) => {
        const d = doc.current;
        const marks = fanOut(d, [
          {
            t: 'attr',
            id: el.getAttribute(ID),
            n: 'data-fil-bind-href',
            v: on ? ENTRY_URL : null,
          },
        ]);
        const fills = [];
        if (on) {
          // (A multi-reference's entries are pages of their own collection.)
          const scope = scopeOf(it.list, pd.plain);
          const to = scope !== pd.plain ? refTo(pd.plain, scope, path) : null;
          const all = to
            ? pd.plain[to]
            : (getPath(scope, path, pd.plain) ?? pd.plain[path]);
          const keys = entryKeys(all);
          for (const m of marks) {
            const i = Number(itemOf(byId(d, m.id))?.item.getAttribute(ITEM));
            if (Number.isInteger(i) && keys[i])
              fills.push({
                t: 'attr',
                id: m.id,
                n: 'href',
                v: entryHref(to || path, keys[i]),
              });
          }
        }
        if (commit([...marks, ...fills], { force: true }))
          toast(
            on
              ? 'Each entry’s link opens its own page now.'
              : 'The link no longer follows its entry.',
            { quiet: true },
          );
      },
    };
  }

  return {
    moveEntries,
    showEntry,
    openEntryLink,
    listInfo,
    linkList,
    entryLink,
    can,
    bind,
    unbindIf,
    newDetailPage,
    /** The detail page's pager, or null for a page that isn't one. */
    detail: () => detailInfo(doc.current, pageData()?.plain),
    /** Collections a detail page can be made for: [{ key, name, count }]. */
    collections: () => {
      const pd = pageData();
      if (!pd) return [];
      const seen = new Map();
      for (const s of pd.sources)
        for (const c of s.data.collections)
          if (c.list)
            seen.set(c.key, {
              key: c.key,
              name: c.name,
              count: c.items.length,
            });
      return [...seen.values()];
    },
  };
}
