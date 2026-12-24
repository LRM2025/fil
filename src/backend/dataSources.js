import {
  parseCsv,
  fieldValue,
  typeOfField,
  isRef,
  FIELD_TYPES,
  nameFieldOf,
  slugOf,
  uniqueSlug,
  entryKeys,
  placeOf,
} from './siteData.js';

/* A list of a site's data kept in step with a link: a Google Sheet (its
   share link or its published one, read as CSV), any CSV, or a JSON file
   (an array of objects, or an object holding one at a path). The link and
   how its columns fill the list's fields live in the data file itself,
   under "$sources" ({ posts: { url, kind, path, key, map, syncedAt } }),
   so they travel with the data, its versions and its copies. Each row
   becomes an entry, known by its `key` column: an entry the source still
   has keeps what the source doesn't fill (its slug, fields of its own, its
   draft and publish-at marks); rows new to it are added, in the source's
   order, and entries the source no longer has are taken out.

   The server reads the link (server/dataSync.js, through fetchLink's
   public-host checks) and syncs on Sync now and on a schedule; the data
   editor (design/DataLink.jsx) previews the first import with these same
   functions. Plain functions on text, for the browser and the server. */

export const SOURCES = '$sources';
// What's read from a link at most, and how much of it is used.
export const SOURCE_MAX = 3 * 1024 * 1024;
export const SOURCE_ROWS = 5000;
export const SOURCE_COLUMNS = 100;
// How often a list is synced by itself, besides Sync now.
export const EVERY = { hour: 3600e3, day: 86400e3 };

const plain = (message) => Object.assign(new Error(message), { plain: true });
export const SHEET_PRIVATE =
  'That sheet isn’t shared, so Fil can’t read it. In Google Sheets choose Share › Anyone with the link can view, or File › Share › Publish to the web, then try again.';

/* ---------- the link ---------- */

/** A Google Sheet's link (its share, edit or published address) as the
    address its CSV is read from, its tab kept when the link names one
    (gid); null for any other link. */
export function sheetCsv(value) {
  let u;
  try {
    u = new URL(String(value ?? '').trim());
  } catch {
    return null;
  }
  if (u.hostname.toLowerCase() !== 'docs.google.com') return null;
  // A second account's link (/spreadsheets/u/1/d/…) is the same sheet.
  const path = u.pathname.replace(
    /^\/spreadsheets\/u\/\d+\//,
    '/spreadsheets/',
  );
  const hash = new URLSearchParams(u.hash.replace(/^#/, ''));
  const gid =
    [u.searchParams.get('gid'), hash.get('gid')].find(
      (g) => g && /^\d{1,12}$/.test(g),
    ) || null;
  // Published to the web: /spreadsheets/d/e/<id>/pubhtml (or /pub).
  let m = /^\/spreadsheets\/d\/e\/([\w-]{10,200})\/(pubhtml|pub)(\/.*)?$/.exec(
    path,
  );
  if (m) {
    const out = new URL(`https://docs.google.com/spreadsheets/d/e/${m[1]}/pub`);
    if (gid) {
      out.searchParams.set('gid', gid);
      out.searchParams.set('single', 'true');
    }
    out.searchParams.set('output', 'csv');
    return out.href;
  }
  m = /^\/spreadsheets\/d\/([\w-]{20,200})(\/[^?#]*)?$/.exec(path);
  if (!m) return null;
  // A query's CSV already (gviz/tq?tqx=out:csv): as it is.
  if (
    /^\/gviz\/tq\/?$/.test(m[2] || '') &&
    /out:csv/.test(u.searchParams.get('tqx') || '')
  )
    return `https://docs.google.com${path}${u.search}`;
  const out = new URL(`https://docs.google.com/spreadsheets/d/${m[1]}/export`);
  out.searchParams.set('format', 'csv');
  if (gid) out.searchParams.set('gid', gid);
  return out.href;
}

/** Link `value` as a source: { url (as given), read (the address read:
    a sheet's CSV), kind ('sheet', 'csv', 'json', or null when its
    contents tell) }. Throws a plain message for what can't be a source. */
export function sourceOf(value) {
  const s = String(value ?? '').trim();
  if (!s) throw plain('Paste a link to a Google Sheet, a CSV or a JSON file.');
  let u;
  try {
    u = new URL(s);
  } catch {
    throw plain('That isn’t a web address.');
  }
  if (!['http:', 'https:'].includes(u.protocol))
    throw plain('Only http and https links can be read.');
  if (s.length > 2000) throw plain('That link is too long.');
  const sheet = sheetCsv(u.href);
  if (sheet) return { url: u.href, read: sheet, kind: 'sheet' };
  if (
    u.hostname.toLowerCase() === 'docs.google.com' &&
    /^\/(document|presentation|forms)\//.test(u.pathname)
  )
    throw plain(
      'That’s a Google Doc, not a sheet. Link a Google Sheet, a CSV or a JSON file.',
    );
  const ext = /\.(csv|tsv|json)$/i.exec(u.pathname)?.[1]?.toLowerCase();
  return {
    url: u.href,
    read: u.href,
    kind: ext === 'json' ? 'json' : ext ? 'csv' : null,
  };
}

/** What a source is called where it's shown: "Google Sheet", else its
    host. */
export function sourceName(src) {
  if (src?.kind === 'sheet') return 'Google Sheet';
  try {
    return new URL(src?.url).hostname.replace(/^www\./, '');
  } catch {
    return 'a link';
  }
}

/* ---------- its rows ---------- */

/** The rows a source's text holds: { kind ('csv' or 'json'), columns,
    rows (objects by column), paths (a JSON file's lists: [{ path, rows }]),
    path (the one read) }. `kind` is what its link says, `type` the content
    type it came with, `path` the JSON list to read (its largest when not
    given, or not there). Throws a plain message for a source that's empty,
    broken, too big or a web page. */
export function readSource(text, { kind = null, type = '', path = null } = {}) {
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  const head = s.trimStart();
  // A page instead of a file: a sheet that isn't shared answers with its
  // sign-in page.
  if (
    /^(text\/html|application\/xhtml)/i.test(type) ||
    /^<(!doctype|html|head|body)\b/i.test(head)
  )
    throw plain(
      kind === 'sheet'
        ? SHEET_PRIVATE
        : 'That link is a web page, not a CSV or JSON file.',
    );
  if (!head.trim()) throw plain('That link has nothing in it.');
  const json =
    kind === 'json' ||
    (kind !== 'csv' &&
      kind !== 'sheet' &&
      (/json/i.test(type) || /^[[{]/.test(head)));
  return json ? readJsonSource(s, path) : readCsvSource(s);
}

function readCsvSource(text) {
  // Line breaks inside a cell kept as the data keeps them.
  const s = text.replace(/\r\n?/g, '\n');
  const first = s.slice(0, s.search(/\r?\n|$/));
  // A tab or a semicolon between cells where there are no commas.
  const sep = first.includes(',')
    ? ','
    : first.includes('\t')
      ? '\t'
      : first.includes(';')
        ? ';'
        : ',';
  const all = parseCsv(s, sep);
  if (all.length < 2) throw plain('That sheet has no rows under its header.');
  if (all.length - 1 > SOURCE_ROWS)
    throw plain(
      `That sheet has ${all.length - 1} rows. Up to ${SOURCE_ROWS.toLocaleString('en')} can be kept in step.`,
    );
  const columns = names(all[0]);
  if (columns.length > SOURCE_COLUMNS)
    throw plain(
      `That sheet has ${columns.length} columns. Up to ${SOURCE_COLUMNS} can be kept in step.`,
    );
  const rows = all
    .slice(1)
    .map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i] ?? ''])));
  return { kind: 'csv', columns, rows, paths: [], path: null };
}
// A name no column may have: it would be an object's prototype, not a key.
const UNSAFE_KEY = (k) => k === '__proto__';
// A header's names: blank ones called by their place, a second "Name"
// Name 2.
function names(head) {
  const seen = new Map();
  return head.map((h, i) => {
    const t = String(h).trim().slice(0, 100);
    const n = t && !UNSAFE_KEY(t) ? t : `Column ${i + 1}`;
    const k = (seen.get(n) || 0) + 1;
    seen.set(n, k);
    return k > 1 ? `${n} ${k}` : n;
  });
}

const isEntry = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
/** Where JSON value `v` holds a list of entries (an array of objects):
    [{ path, rows }], in the order they come, "" for the value itself and
    "data.items" inside it. */
export function jsonLists(v, at = '', depth = 0, out = []) {
  if (Array.isArray(v)) {
    const n = v.filter(isEntry).length;
    // A list of objects (a stray null or two aside).
    if (n && n >= v.length * 0.8) out.push({ path: at, rows: n });
  } else if (isEntry(v) && depth < 5) {
    for (const [k, x] of Object.entries(v))
      if (x && typeof x === 'object' && out.length < 40 && !k.includes('.'))
        jsonLists(x, at ? `${at}.${k}` : k, depth + 1, out);
  }
  return out;
}
/** The value at `path` ("data.items") in JSON value `v`. */
export const jsonAt = (v, path) =>
  (path ? String(path).split('.') : []).reduce(
    (x, k) => (x && typeof x === 'object' ? x[k] : undefined),
    v,
  );

function readJsonSource(s, path) {
  let v;
  try {
    v = JSON.parse(s);
  } catch (e) {
    throw plain(
      `That JSON can’t be read: ${String(e?.message || '').replace(/^JSON\.parse: /, '')}`,
    );
  }
  const paths = jsonLists(v);
  if (!paths.length)
    throw plain(
      'That JSON has no list of entries in it (an array of objects).',
    );
  const at = paths.some((p) => p.path === path)
    ? path
    : paths.reduce((a, b) => (b.rows > a.rows ? b : a)).path;
  const rows = jsonAt(v, at).filter(isEntry);
  if (rows.length > SOURCE_ROWS)
    throw plain(
      `That list has ${rows.length} entries. Up to ${SOURCE_ROWS.toLocaleString('en')} can be kept in step.`,
    );
  const columns = [];
  for (const r of rows)
    for (const k of Object.keys(r)) {
      if (columns.includes(k) || UNSAFE_KEY(k)) continue;
      if (columns.length >= SOURCE_COLUMNS)
        throw plain(
          `Its entries have over ${SOURCE_COLUMNS} fields. Up to ${SOURCE_COLUMNS} can be kept in step.`,
        );
      columns.push(k);
    }
  return { kind: 'json', columns, rows, paths, path: at };
}

/* ---------- columns into fields ---------- */

const norm = (x) =>
  String(x ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
const label = (k) =>
  String(k)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());

/** A new field's key for column `col`: its name as a key ("Price ($)" is
    price), never one of `fields`' or `taken`; null for a column with no
    letters or digits. */
export function fieldKeyFor(col, fields = [], taken = new Set()) {
  const n = norm(col);
  if (!n) return null;
  // (A key starting with a digit would read as a place in a path.)
  const base = /^\d/.test(n) ? `field_${n}` : n;
  let k = base.slice(0, 60);
  for (let i = 2; taken.has(k) || fields.some((x) => x.key === k); i++)
    k = `${base.slice(0, 56)}_${i}`;
  return k;
}

/** Columns matched to collection `c`'s fields by name (any case, spaces as
    _): { [column]: field key }; with `fresh`, a column no field is named
    for fills a new field named after it, else it's left out (null). Two
    columns never fill one field. */
export function autoMap(columns, c, { fresh = true } = {}) {
  const map = {};
  const taken = new Set();
  for (const col of columns) {
    const n = norm(col);
    const f =
      n &&
      c.fields.find(
        (x) => !taken.has(x.key) && (norm(x.key) === n || norm(x.name) === n),
      );
    const k = f?.key || (fresh ? fieldKeyFor(col, c.fields, taken) : null);
    map[col] = k;
    if (k) taken.add(k);
  }
  return map;
}

/** The column a source's entries are best known by: one filling the slug
    (or id, key, sku), else a name or title, else the first whose values
    are all there and all different; null when none is. */
export function keyColumn(columns, rows, map) {
  const whole = (col) => {
    const seen = new Set();
    for (const r of rows) {
      const v = keyText(r[col]);
      if (!v || seen.has(v)) return false;
      seen.add(v);
    }
    return rows.length > 0;
  };
  const used = columns.filter((col) => map[col]);
  for (const want of [
    ['slug'],
    ['id', 'key', 'sku', 'handle', 'code'],
    ['name', 'title', 'email', 'label'],
  ]) {
    const col = used.find(
      (x) =>
        (want.includes(norm(map[x])) || want.includes(norm(x))) && whole(x),
    );
    if (col) return col;
  }
  return used.find(whole) || used[0] || null;
}
const keyText = (v) =>
  v == null
    ? ''
    : Array.isArray(v)
      ? v.join(', ')
      : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v).trim();

/* ---------- values ---------- */

// Links that would run code, or read what isn't the site's.
const UNSAFE = /^(javascript|vbscript|data|file|blob):/i;
const pad = (n) => String(n).padStart(2, '0');

/** A date as the data keeps it (2026-11-03, or an ISO time): from
    11/3/2026 (day first when it must be), 3.11.2026, "Nov 3, 2026" or a
    time in ms; anything else as it was. */
export function dateValue(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number' && Number.isFinite(v)) {
    const d = new Date(v > 1e11 ? v : v * 1000);
    return Number.isFinite(d.getTime()) ? d.toISOString() : String(v);
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-][\d:]+)?)?$/.test(s)) return s;
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) {
    let [mo, d] = [+m[1], +m[2]];
    // 3.11.2026 and 25/12/2026 are day first.
    if (s.includes('.') || (mo > 12 && d <= 12)) [mo, d] = [d, mo];
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31
      ? `${m[3]}-${pad(mo)}-${pad(d)}`
      : s;
  }
  m = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  if (/[a-z]{3}/i.test(s) && /\d{4}/.test(s)) {
    const t = Date.parse(s);
    if (Number.isFinite(t)) {
      const d = new Date(t);
      return /\d:\d\d/.test(s)
        ? d.toISOString()
        : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
  }
  return s;
}

/** A number from what a sheet shows ("$1,200.50", "12%", "(4)"), or the
    text as it was when it isn't one. */
export function numberValue(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : '';
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = String(v ?? '').trim();
  if (!s) return '';
  const t = s.replace(/[\s,'$€£¥%]/g, '').replace(/^\((.+)\)$/, '-$1');
  const n = Number(t);
  return t && Number.isFinite(n) ? n : s;
}

const YES = /^(true|yes|y|1|on|x|✓|✔|checked|published|live)$/i;
/** Value `v` from a source as field `f` keeps it. `known`: the asset
    addresses (facet:asset/…) the data has already, the only ones a source
    may name; `ref(f, text)` the slug a reference's text names. */
export function sourceValue(
  v,
  f,
  { known = new Set(), ref = (_f, t) => t } = {},
) {
  const type = f.type;
  const missing = v == null || v === '';
  if (type === 'number') return missing ? '' : numberValue(v);
  if (type === 'boolean')
    return typeof v === 'boolean' ? v : !missing && YES.test(String(v).trim());
  if (type === 'date') return dateValue(v);
  if (type === 'json') {
    if (missing) return {};
    if (typeof v !== 'string') return v;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }
  if (type === 'tags' || type === 'references') {
    const list = missing
      ? []
      : Array.isArray(v)
        ? v
        : typeof v === 'object'
          ? [v]
          : String(v).split(/[,;|\n]/);
    const out = fieldValue(list, 'tags');
    return type === 'references'
      ? [...new Set(out.map((t) => ref(f, t)))]
      : out;
  }
  if (type === 'reference') {
    const t = fieldValue(v, 'reference');
    return t ? ref(f, t) : '';
  }
  const s = (
    missing
      ? ''
      : typeof v === 'object'
        ? Array.isArray(v) && v.every((x) => typeof x !== 'object')
          ? v.join(', ')
          : JSON.stringify(v)
        : String(v)
  ).trim();
  if (type === 'link' || type === 'image') {
    const bare = s.replace(/[\u0000-\u0020]+/g, '');
    if (UNSAFE.test(bare)) return '';
    // A library picture only when it's this data's already.
    if (/^facet:/i.test(bare)) return known.has(s) ? s : '';
    return s;
  }
  return s;
}

/* ---------- a list brought in step ---------- */

const same = (x, y) => x === y || JSON.stringify(x) === JSON.stringify(y);
const sameEntry = (a, b) => {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const k of keys) if (!same(a?.[k], b?.[k])) return false;
  return true;
};
const ASSETS = /facet:asset\/[0-9a-f-]{36}/gi;
const empty = (type) =>
  ({ number: '', boolean: false, tags: [], references: [], json: {} })[type] ??
  '';

/** A field type the mapping chose ("number", "reference:authors") as
    { type, to }, or null for one that isn't. */
export function typeChoice(v) {
  const [type, to] = String(v || '').split(':');
  if (!FIELD_TYPES.includes(type)) return null;
  return isRef(type) ? (to ? { type, to } : null) : { type };
}

/** An entry's name in a summary: its name or title, else its key. */
const nameOf = (c, it, keyField) => {
  const f =
    nameFieldOf(c.fields) ||
    c.fields.find((x) => x.type === 'text' && x.key !== 'slug')?.key;
  const v = (f && it?.[f]) || it?.[keyField] || it?.slug;
  return String(v ?? '').trim() || 'An entry';
};

/** Collection `key` of `data` (readData's) brought in step with a
    source's `table` (readSource's) as link `src` says (`key`: the column
    its entries are known by; `map`: { column: field }). Columns the map
    doesn't name yet fill a field of their name, if there's one. `types`
    sets fields' types first ({ field: 'number' }, the mapping's choices),
    a new field's otherwise told from its values. Returns { data (the same
    object when nothing changed), collection, changed, added, updated,
    removed (their names), same, moved, skipped ({ blank, twice }), unused
    (columns that fill nothing), drastic (most of a long list taken out) };
    throws a plain message when the rows can't be used. */
export function syncCollection(data, key, table, src, { types = {} } = {}) {
  const c = data.collections.find((x) => x.key === key && x.list);
  if (!c) throw plain('That list isn’t in the data any more.');
  const { columns, rows } = table;
  if (!rows.length) throw plain('That source has no rows.');
  // The columns it fills: the map's, then any new column with a field of
  // its name.
  const named = autoMap(columns, c, { fresh: false });
  const map = {};
  const filled = new Set();
  for (const col of columns) {
    const k = src.map && col in src.map ? src.map[col] : named[col];
    if (!k || String(k).startsWith('$') || UNSAFE_KEY(k) || filled.has(k))
      continue;
    map[col] = k;
    filled.add(k);
  }
  const unused = columns.filter(
    (col) => !map[col] && !(src.map && col in src.map),
  );
  if (!src.key || !columns.includes(src.key))
    throw plain(
      src.key
        ? `That source has no “${src.key}” column any more, and its entries are known by it.`
        : 'Choose the column its entries are known by.',
    );
  const keyField = map[src.key];
  if (!keyField)
    throw plain(
      `The “${src.key}” column must fill a field: its entries are known by it.`,
    );

  // Its fields: as they are, retyped where the mapping says, and a new one
  // for each column filling a field it doesn't have yet.
  let fieldsChanged = false;
  const fields = c.fields.map((f) => {
    const t = typeChoice(types[f.key]);
    if (!t || (t.type === f.type && (t.to || null) === (f.to || null)))
      return f.options ? { ...f, options: [...f.options] } : f;
    fieldsChanged = true;
    const { to: _t, options: _o, ...rest } = f;
    return { ...rest, ...t, ...(t.type === 'option' ? { options: [] } : {}) };
  });
  for (const [col, k] of Object.entries(map)) {
    if (fields.some((f) => f.key === k)) continue;
    const t = typeChoice(types[k]) || {
      type: typeOfField(
        k,
        rows.map((r) => guessable(r[col])),
      ),
    };
    fields.push({
      key: k,
      name: label(k),
      ...t,
      ...(t.type === 'option' ? { options: [] } : {}),
    });
    fieldsChanged = true;
  }
  const byKey = new Map(fields.map((f) => [f.key, f]));

  // References by the slug, or the name, of the entry they name.
  const targets = new Map();
  const ref = (f, t) => {
    if (!targets.has(f.to)) {
      const tc = data.collections.find((x) => x.key === f.to && x.list);
      const keys = tc ? entryKeys(tc.items) : [];
      const nk =
        tc &&
        (nameFieldOf(tc.fields) ||
          tc.fields.find((x) => x.type === 'text' && x.key !== 'slug')?.key);
      targets.set(f.to, {
        items: tc?.items || [],
        keys,
        byName: new Map(
          (tc?.items || []).map((it, i) => [
            String(it?.[nk] ?? '')
              .trim()
              .toLowerCase(),
            keys[i],
          ]),
        ),
      });
    }
    const tg = targets.get(f.to);
    const at = placeOf(tg.items, t);
    return at >= 0 ? tg.keys[at] : tg.byName.get(t.toLowerCase()) || t;
  };
  const known = new Set(JSON.stringify(c.items).match(ASSETS) || []);
  const value = (v, f) => {
    const out = sourceValue(v, f, { known, ref });
    // An option's choices grow with the ones the source has.
    if (f.type === 'option' && out && !f.options.includes(out)) {
      f.options.push(out);
      fieldsChanged = true;
    }
    return out;
  };

  const old = new Map();
  for (const it of c.items) {
    const k = keyText(it?.[keyField]);
    if (k && !old.has(k)) old.set(k, it);
  }
  const keyDef = byKey.get(keyField);
  const nameKey = nameFieldOf(fields);
  const slugged =
    fields.some((f) => f.key === 'slug') &&
    !Object.values(map).includes('slug');
  const slugs = new Set(
    c.items.map((it) => String(it?.slug ?? '')).filter(Boolean),
  );
  const seen = new Set();
  const skipped = { blank: 0, twice: 0 };
  const items = [];
  const added = [],
    updated = [],
    kept = new Set();
  for (const r of rows) {
    const k = keyText(sourceValue(r[src.key], keyDef, { known, ref }));
    if (!k) {
      skipped.blank++;
      continue;
    }
    if (seen.has(k)) {
      skipped.twice++;
      continue;
    }
    seen.add(k);
    const vals = {};
    for (const [col, fk] of Object.entries(map))
      vals[fk] = value(r[col], byKey.get(fk));
    const was = old.get(k);
    // Every field, in the fields' order; what it had of its own after.
    const next = {};
    for (const f of fields)
      next[f.key] =
        f.key in vals
          ? vals[f.key]
          : was && f.key in was
            ? was[f.key]
            : empty(f.type);
    for (const [x, v] of Object.entries(was || {}))
      if (!(x in next)) next[x] = v;
    if (!was && slugged) {
      next.slug = uniqueSlug(
        slugOf(nameKey ? next[nameKey] : k) || slugOf(k) || 'entry',
        slugs,
      );
      slugs.add(next.slug);
    }
    items.push(next);
    if (!was) added.push(nameOf({ fields }, next, keyField));
    else if (!sameEntry(was, next))
      updated.push(nameOf({ fields }, next, keyField));
    else kept.add(was);
  }
  if (!items.length)
    throw plain(
      `None of its rows has a “${src.key}”, so there’s nothing to keep in step.`,
    );
  const stay = new Set(
    items.map((it) => old.get(keyText(it[keyField]))).filter(Boolean),
  );
  const removed = c.items
    .filter((it) => !stay.has(it))
    .map((it) => nameOf(c, it, keyField));
  const before = c.items.filter((it) => stay.has(it));
  const after = items
    .map((it) => old.get(keyText(it[keyField])))
    .filter(Boolean);
  const moved = before.some((it, i) => it !== after[i]);
  const changed =
    fieldsChanged ||
    added.length > 0 ||
    updated.length > 0 ||
    removed.length > 0 ||
    moved;
  // Unchanged entries stay the very objects they were.
  const finalItems = items.map((it) => {
    const was = old.get(keyText(it[keyField]));
    return was && kept.has(was) ? was : it;
  });
  const collection = changed ? { ...c, fields, items: finalItems } : c;
  return {
    data: changed
      ? {
          ...data,
          collections: data.collections.map((x) => (x === c ? collection : x)),
        }
      : data,
    collection,
    changed,
    added,
    updated,
    removed,
    same: kept.size,
    moved,
    skipped,
    unused,
    map,
    drastic: c.items.length >= 10 && removed.length > c.items.length / 2,
  };
}
// Amounts as a sheet shows them: $1,200.50, 12%, (4).
const AMOUNT = /^\(?-?[$€£¥]?\s?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?\)?%?$/;
// A cell as its type is told: numbers (amounts too, but not 02134),
// true/false and dates as the data keeps them.
const guessable = (v) => {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  if (/^-?\d+(\.\d+)?$/.test(t)) return String(Number(t)) === t ? Number(t) : v;
  if (AMOUNT.test(t) && /[$€£¥,%()]/.test(t)) return numberValue(t);
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  const d = dateValue(t);
  return d !== t && /^\d{4}-\d{2}-\d{2}/.test(d) ? d : v;
};

/** "3 added, 1 changed, 2 removed" (and reordered), or "" when nothing
    did. */
export function syncSummary(r) {
  const parts = [];
  if (r.added?.length) parts.push(`${r.added.length} added`);
  if (r.updated?.length) parts.push(`${r.updated.length} changed`);
  if (r.removed?.length) parts.push(`${r.removed.length} removed`);
  if (!parts.length && r.moved) parts.push('reordered');
  return parts.join(', ');
}

/* ---------- the link kept in the data ---------- */

/** Link settings `s` as the data keeps them, or null when they aren't a
    link's: { url, kind, path, key, map, syncedAt }. */
export function cleanSource(s) {
  if (!s || typeof s !== 'object') return null;
  let src;
  try {
    src = sourceOf(s.url);
  } catch {
    return null;
  }
  const map = {};
  for (const [col, k] of Object.entries(
    s.map && typeof s.map === 'object' ? s.map : {},
  ).slice(0, SOURCE_COLUMNS * 2))
    if (col.length <= 100 && !UNSAFE_KEY(col))
      map[col] =
        typeof k === 'string' && /^[^$\s][^\s]{0,79}$/.test(k) && !UNSAFE_KEY(k)
          ? k
          : null;
  return {
    url: src.url,
    kind: ['sheet', 'csv', 'json'].includes(s.kind) ? s.kind : src.kind,
    ...(typeof s.path === 'string' && s.path.length <= 200
      ? { path: s.path }
      : {}),
    key: typeof s.key === 'string' ? s.key.slice(0, 100) : '',
    map,
    ...(typeof s.syncedAt === 'string' &&
    Number.isFinite(Date.parse(s.syncedAt))
      ? { syncedAt: s.syncedAt }
      : {}),
  };
}
/** The lists of `data` kept in step with a link: { [collection]: link }. */
export function sourcesOf(data) {
  const all = data?.extra?.[SOURCES];
  const out = {};
  if (!all || typeof all !== 'object') return out;
  for (const [k, s] of Object.entries(all)) {
    const c = data.collections.find((x) => x.key === k && x.list);
    const src = c && cleanSource(s);
    if (src) out[k] = src;
  }
  return out;
}
/** `data` with collection `key`'s link set to `src` (null takes it away). */
export function withSource(data, key, src) {
  const all = { ...(data.extra?.[SOURCES] || {}) };
  if (src) all[key] = src;
  else delete all[key];
  const extra = { ...(data.extra || {}) };
  if (Object.keys(all).length) extra[SOURCES] = all;
  else delete extra[SOURCES];
  return { ...data, extra };
}
