import {
  readData,
  setPath,
  FIELD_TYPES,
  isRef,
  fieldValue,
  placeOf,
  entryKeys,
  STATUS,
  PUBLISH_AT,
} from './siteData.js';
import {
  tokensOf,
  mergeTokens,
  withGuide,
  withComponent,
  componentsOf,
  cleanToken,
  variantName,
} from './designSystem.js';
import { partEls } from './design/components.js';
import { pageSlug } from './previewLinks.js';

/* What changes a site's shared parts, as a CMS and a design tool change
   them: its data (fields set, entries added and removed) and its design
   system (its tokens, and its components' mains, which every instance
   follows). The MCP's set_data, set_variables and set_component make their
   changes this way (server/mcpTools.js), and so does the Design tab's
   agent, from the DATA and SYSTEM blocks of its reply (agentReply.js
   siteChanges; WorkspaceCanvas.jsx finishSite). A change that can't be
   made throws, saying why (`change` set on the error). Components need a
   DOMParser (server/siteDom.js withDom on the server). */

const refused = (message) =>
  Object.assign(new Error(message), { change: true });
const UNSAFE = ['__proto__', 'constructor', 'prototype'];
/** A new field `key`, typed by `value` as a JSON file's fields are. */
const fieldFor = (key, value) =>
  readData(JSON.stringify({ x: [{ [key]: value }] }), 'json').collections[0]
    ?.fields[0] || { key, name: key, type: 'text' };

/** Data `d` (readData's) with changes `ops` made, in order: `fields`
    ([{ collection, field, type, to, options }], a field given its type: a
    reference or multi-reference the list `to` it points at, an option its
    choices), `set` ([{ path, value }], path collection.entry.field, the
    entry by its slug or its place), `add` ([{ collection, entry, at }])
    and `remove` ([{ collection, entry }]). An option's value must be one
    of its choices, a reference's the slug of an entry it can name. `name`
    is what the data is called, for what's said. With `create`, an entry
    added to a collection the data hasn't got makes it (in a JSON file of
    collections). */
export function changeData(
  d,
  ops = {},
  { name = 'The data', create = false } = {},
) {
  const coll = (key) => {
    const c = d.collections.find((x) => x.key === key);
    if (!c)
      throw refused(
        `“${name}” has no collection called ${key}. It has ${d.collections.map((x) => x.key).join(', ')}.`,
      );
    return c;
  };
  // A value an option or a reference can hold, else why not.
  const fits = (f, v) => {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
    if (f.type === 'option' && !(f.options || []).includes(String(v)))
      throw refused(
        `${f.key}: “${v}” isn’t one of its choices (${(f.options || []).join(', ') || 'none yet'}). Add it with fields first.`,
      );
    if (!isRef(f.type) || !f.to) return;
    const list = d.collections.find((x) => x.key === f.to)?.items || [];
    for (const k of Array.isArray(v) ? v : [v]) {
      if (typeof k !== 'string' || placeOf(list, k) < 0) {
        const some = entryKeys(list).slice(0, 12);
        throw refused(
          `${f.key} names an entry of ${f.to} by its slug: ${JSON.stringify(k)} isn’t one${some.length ? ` (${some.join(', ')}${list.length > 12 ? '…' : ''})` : ''}.`,
        );
      }
    }
    if (f.type === 'reference' && Array.isArray(v))
      throw refused(
        `${f.key} names one entry of ${f.to}: give its slug, not a list.`,
      );
  };
  for (const x of ops.fields || []) {
    const c = coll(String(x?.collection ?? ''));
    const key = String(x?.field ?? '');
    const type = String(x?.type ?? '');
    if (!/^[A-Za-z_][\w-]{0,47}$/.test(key) || UNSAFE.includes(key))
      throw refused(
        `${key || 'A field'}: a field’s name is a word, such as author or kind.`,
      );
    if (!FIELD_TYPES.includes(type))
      throw refused(`${key}: its type is one of ${FIELD_TYPES.join(', ')}.`);
    if ((isRef(type) || type === 'option') && d.kind !== 'json')
      throw refused(
        `“${name}” is ${d.kind.toUpperCase()}: only JSON data keeps reference and option fields.`,
      );
    const f = { key, name: key, type };
    if (isRef(type)) {
      const to = String(x?.to ?? '');
      if (!d.collections.some((y) => y.key === to && y.list))
        throw refused(
          `${key}: a ${type === 'reference' ? 'reference' : 'multi-reference'} points at a list of the data with to: ${
            d.collections
              .filter((y) => y.list)
              .map((y) => y.key)
              .join(', ') || 'it has none'
          }.`,
        );
      f.to = to;
    }
    if (type === 'option') {
      f.options = [
        ...new Set(
          (Array.isArray(x?.options) ? x.options : [])
            .map((o) => String(o).trim())
            .filter(Boolean),
        ),
      ];
      if (!f.options.length)
        throw refused(
          `${key}: an option field needs its choices, such as options: ["Essay", "Recipe"].`,
        );
    }
    const had = c.fields.find((y) => y.key === key);
    d = {
      ...d,
      collections: d.collections.map((y) =>
        y !== c
          ? y
          : {
              ...c,
              fields: had
                ? c.fields.map((z) =>
                    z === had ? { ...f, name: had.name } : z,
                  )
                : [...c.fields, f],
              items: c.items.map((it) => ({
                ...it,
                [key]: fieldValue(it?.[key], type),
              })),
            },
      ),
    };
  }
  const indexIn = (c, which) => {
    let i =
      typeof which === 'number'
        ? which
        : c.items.findIndex((it) => it.slug === which || it.id === which);
    // "2" is its place, when no entry is called that.
    if (i < 0 && /^\d+$/.test(String(which))) i = Number(which);
    if (!(i >= 0 && i < c.items.length))
      throw refused(`${c.key} has no entry ${JSON.stringify(which)}.`);
    return i;
  };
  for (const s of ops.set || []) {
    const [key, ...rest] = String(s?.path ?? '').split('.');
    if ([key, ...rest].some((p) => !p || UNSAFE.includes(p)))
      throw refused(
        `${s?.path} isn’t a path to a value: collection.entry.field, such as products.honey.price.`,
      );
    // A value at the top of a JSON file, by its own name.
    const top = d.collections.find((x) => x.key === '$top');
    if (!rest.length && !d.collections.some((x) => x.key === key) && top) {
      d = setPath(d, key, s.value);
      continue;
    }
    const c = coll(key);
    if (
      !c.list &&
      /^\d+$/.test(rest[0] || '') &&
      !c.fields.some((x) => x.key === rest[0])
    )
      throw refused(
        `${key} is one entry, not a list: set ${key}.${c.fields[0]?.key || 'name'}.`,
      );
    if (c.list ? rest.length < 2 : !rest.length)
      throw refused(
        c.list
          ? `${s.path}: name an entry of ${key} and its field, such as ${key}.${c.items[0]?.slug || 0}.${c.fields[0]?.key || 'name'}.`
          : `${s.path}: name a field of ${key}, such as ${key}.${c.fields[0]?.key || 'name'}.`,
      );
    // An entry named by its slug, as well as by its place.
    const path = c.list
      ? [
          key,
          indexIn(c, /^\d+$/.test(rest[0]) ? Number(rest[0]) : rest[0]),
          ...rest.slice(1),
        ].join('.')
      : s.path;
    const field = c.list ? rest[1] : rest[0];
    const whole = rest.length === (c.list ? 2 : 1);
    const own = whole && c.fields.find((f) => f.key === field);
    if (own) fits(own, s.value);
    let value =
      own && (isRef(own.type) || own.type === 'option')
        ? fieldValue(s.value, own.type)
        : s.value;
    // An entry's own marks: a draft ($status), or a time it goes live at
    // ($publishAt).
    if (whole && field.startsWith('$')) {
      if (!c.list || ![STATUS, PUBLISH_AT].includes(field))
        throw refused(
          `${field}: an entry of a list has $status ("draft" or "published") and $publishAt (a time) of its own, and no other $ field.`,
        );
      const off = value == null || value === '';
      if (field === STATUS && !off && !['draft', 'published'].includes(value))
        throw refused(`${s.path}: $status is "draft" or "published".`);
      if (field === PUBLISH_AT && !off && !Number.isFinite(Date.parse(value)))
        throw refused(
          `${s.path}: $publishAt is a time, such as 2026-11-02T09:00:00Z.`,
        );
      value =
        off || value === 'published'
          ? null
          : field === PUBLISH_AT
            ? new Date(value).toISOString()
            : value;
    }
    d = setPath(d, path, value);
    // A field the collection hadn't got is one of its fields now (an
    // entry's own marks, $status, aren't fields).
    if (whole && !own && !field.startsWith('$'))
      d = {
        ...d,
        collections: d.collections.map((y) =>
          y.key === key
            ? { ...y, fields: [...y.fields, fieldFor(field, s.value)] }
            : y,
        ),
      };
  }
  for (const x of ops.add || []) {
    if (!x?.entry || typeof x.entry !== 'object' || Array.isArray(x.entry))
      throw refused('An added entry is an object of its fields.');
    const key = String(x.collection ?? '');
    if (create && key && !d.collections.some((y) => y.key === key)) {
      if (!/^[a-z][a-z0-9_]{0,47}$/.test(key))
        throw refused(
          `${key}: a new collection’s name is lowercase words joined by _, such as team_members.`,
        );
      if (d.kind !== 'json' || d.list)
        throw refused(
          `“${name}” is one ${d.kind === 'json' ? 'list' : d.kind.toUpperCase() + ' table'}: it can’t hold another collection.`,
        );
      // Its fields as its first entry has them, typed as a JSON file's are.
      const made = readData(JSON.stringify({ [key]: [] }), 'json')
        .collections[0];
      d = { ...d, collections: [...d.collections, made] };
    }
    const c = coll(key);
    if (!c.list)
      throw refused(
        `${c.key} is one entry, not a list: set its fields with set.`,
      );
    let entry = x.entry;
    // Its slug, which pages and agents find it by: its own, unique, or one
    // made from its name.
    if (c.items.length && c.items.every((it) => it?.slug)) {
      const slugs = new Set(c.items.map((it) => it.slug));
      if (entry.slug != null && slugs.has(entry.slug))
        throw refused(
          `${c.key} has an entry called ${entry.slug} already: give this one its own slug.`,
        );
      if (entry.slug == null) {
        const stem = pageSlug(entry.name || entry.title || 'entry') || 'entry';
        let slug = stem;
        for (let k = 2; slugs.has(slug); k++) slug = `${stem}-${k}`;
        entry = { slug, ...entry };
      }
    }
    for (const f of c.fields) if (f.key in entry) fits(f, entry[f.key]);
    const items = c.items.slice();
    items.splice(
      Number.isInteger(x.at)
        ? Math.max(0, Math.min(items.length, x.at))
        : items.length,
      0,
      entry,
    );
    // Fields it brings that the collection hasn't got.
    const fields = [...c.fields];
    for (const k of Object.keys(entry))
      if (!k.startsWith('$') && !fields.some((f) => f.key === k))
        fields.push(fieldFor(k, entry[k]));
    d = {
      ...d,
      collections: d.collections.map((y) =>
        y === c ? { ...c, items, fields } : y,
      ),
    };
  }
  for (const x of ops.remove || []) {
    const c = coll(String(x?.collection ?? ''));
    const i = indexIn(c, x.entry);
    d = {
      ...d,
      collections: d.collections.map((y) =>
        y === c ? { ...c, items: c.items.filter((_, j) => j !== i) } : y,
      ),
    };
  }
  return d;
}

/** Design system `text` with `variables` ({ name: value }) set as its
    tokens: each one it has takes the new value (keeping what it says of
    itself), and a new one is added. */
export function withVariables(text, variables = {}) {
  const vars = Object.entries(variables || {});
  for (const [k, v] of vars)
    if (!/^--[\w-]{1,100}$/.test(k) || !cleanToken({ name: k, value: v }))
      throw refused(
        `${k}: a variable is --name, and its value can’t have ; { } < > or comments.`,
      );
  if (!vars.length) return text;
  const tokens = tokensOf(text);
  return withGuide(
    text,
    mergeTokens(
      tokens,
      vars.map(([name, value]) => {
        const d = tokens.find((t) => t.name === name)?.description;
        return cleanToken({ name, value, ...(d ? { description: d } : {}) });
      }),
    ),
  );
}

const blankBody = () =>
  new DOMParser().parseFromString(
    '<!doctype html><html><head></head><body></body></html>',
    'text/html',
  ).body;

/** Design system `text` with component `c` ({ key, name, markup, css,
    variants }) added, or changed where it has one with that key: its
    markup one element, its root marked as the component with its class,
    its parts numbered when none are, and a part that showed the site's
    data still showing it when the new markup doesn't say otherwise.
    What's left out stays as it was. { text, had }. */
export function withComponentChange(text, c) {
  const key = String(c?.key || '').toLowerCase();
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(key))
    throw refused(
      'A component’s key is lowercase words joined by hyphens, such as product-card.',
    );
  const had = componentsOf(text).find((x) => x.key === key);
  if (!had && (!c.markup || c.css == null))
    throw refused(`There’s no ${key} yet: give its markup and css to add it.`);
  let markup = c.markup ?? had.markup;
  const box = blankBody();
  box.innerHTML = String(markup);
  const root = box.firstElementChild;
  if (!root || box.children.length !== 1)
    throw refused(
      'A component’s markup is one element, with everything else inside it.',
    );
  root.setAttribute('data-fil-component', key);
  root.classList.add(`fc-${key}`);
  if (!root.querySelector('[data-fil-part]'))
    partEls(root).forEach((e, i) =>
      e.setAttribute('data-fil-part', `p${i + 1}`),
    );
  // A part that showed the site's data still does, when the new markup
  // doesn't say otherwise (by part, as instances keep their content).
  if (had && c.markup != null) {
    const old = blankBody();
    old.innerHTML = had.markup;
    const binds = (e) =>
      [...e.attributes].filter((x) => /^data-fil-bind(-|$)/.test(x.name));
    const parts = (r) =>
      new Map(
        [r, ...r.querySelectorAll('[data-fil-part]')]
          .filter((e) => e.hasAttribute('data-fil-part'))
          .map((e) => [e.getAttribute('data-fil-part'), e]),
      );
    const was = parts(old.firstElementChild || old);
    for (const [p, e] of parts(root)) {
      const from = was.get(p);
      if (from && !binds(e).length)
        for (const x of binds(from)) e.setAttribute(x.name, x.value);
    }
  }
  markup = root.outerHTML;
  // Its variants: those given (each one element, marked as the component,
  // its parts numbered as the main's are), else those it has.
  let variants = had?.variants || [];
  if (c.variants != null) {
    if (!Array.isArray(c.variants) || c.variants.length > 8)
      throw refused('variants is a list of at most 8 { name, markup }.');
    const seen = new Set();
    variants = c.variants.map((v) => {
      const vname = variantName(v?.name);
      if (!vname || seen.has(vname.toLowerCase()))
        throw refused(
          'Each variant needs a name of its own, such as Featured or Hover.',
        );
      seen.add(vname.toLowerCase());
      box.innerHTML = String(v.markup || '');
      const vr = box.firstElementChild;
      if (!vr || box.children.length !== 1)
        throw refused(
          `Variant ${vname}: its markup is one element, as the component’s is.`,
        );
      vr.setAttribute('data-fil-component', key);
      vr.classList.add(`fc-${key}`);
      if (!vr.querySelector('[data-fil-part]'))
        partEls(vr).forEach((e, i) =>
          e.setAttribute('data-fil-part', `p${i + 1}`),
        );
      return { name: vname, markup: vr.outerHTML };
    });
  }
  return {
    text: withComponent(text, {
      key,
      name:
        c.name ||
        had?.name ||
        key.replace(/-/g, ' ').replace(/^./, (x) => x.toUpperCase()),
      markup,
      css: c.css ?? had.css,
      variants,
    }),
    had: !!had,
  };
}

/** Design system `text` with an agent's `changes` ({ variables,
    components }) made, each that can be: { text, done, failed }, `done`
    saying what changed and `failed` why a change wasn't made. */
export function changeSystem(text, changes = {}) {
  let s = text;
  const done = [],
    failed = [];
  const vars = Object.entries(changes.variables || {});
  // Each variable alone, so one that can't be set leaves the others.
  for (const [k, v] of vars)
    try {
      const next = withVariables(s, { [k]: v });
      if (next !== s) done.push(k);
      s = next;
    } catch (e) {
      failed.push(e.message);
    }
  for (const c of changes.components || [])
    try {
      const out = withComponentChange(s, c);
      if (out.text !== s)
        done.push(`${out.had ? 'the' : 'a new'} ${c.key} component`);
      s = out.text;
    } catch (e) {
      failed.push(e.message);
    }
  return { text: s, done, failed };
}

/** Data `d` with an agent's `changes` ({ set, add, remove }) made, each
    that can be: { data, done, failed } (changeData's, one at a time). */
export function changeDataEach(d, changes = {}, opts = {}) {
  const done = [],
    failed = [];
  for (const [kind, list] of [
    ['set', changes.set],
    ['add', changes.add],
    ['remove', changes.remove],
  ])
    for (const op of list || [])
      try {
        d = changeData(d, { [kind]: [op] }, opts);
        done.push(kind);
      } catch (e) {
        failed.push(e.message);
      }
  return { data: d, done, failed };
}

/** An agent's data changes ({ set, add, remove }) shared out among the
    data files feeding a site (`keys`: each file's collection keys, in
    order): each change goes to the file that has its collection, and one
    none of them has to the first. One { set, add, remove } a file. */
export function changesByFile(changes = {}, keys = []) {
  const out = keys.map(() => ({}));
  if (!out.length) return out;
  const at = (key) =>
    Math.max(
      0,
      keys.findIndex((k) => k.includes(key)),
    );
  for (const kind of ['set', 'add', 'remove'])
    for (const op of changes[kind] || []) {
      const key =
        kind === 'set' ? String(op.path).split('.')[0] : String(op.collection);
      (out[at(key)][kind] ||= []).push(op);
    }
  return out;
}
