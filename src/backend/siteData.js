/* A site's data: the content its pages show, kept in a data file on the
   canvas (a Code node of format "data") and edited as a CMS. Every kind of
   file reads into the same model, collections of entries, and writes back
   as itself:
   - JSON (the main one): each top-level key is a collection, a list of
     entries (an array of objects) or one entry (an object). An optional
     "$fields" map gives fields their types: { products: { photo: 'image' } },
     and what a reference points at or an option's choices: { posts: {
     author: { type: 'reference', to: 'authors' }, kind: { type: 'option',
     options: ['Essay', 'Recipe'] } } }. A reference holds the slug of an
     entry of `to`, a multi-reference (references) a list of them.
   - CSV: one collection, a row per entry.
   - SQL: each CREATE TABLE and the INSERT rows into it, a collection per
     table, written back as those statements.
   - Markdown: one entry, its front matter's fields and its body.
   Pages bind to it with data-fil-bind (see design/dataBind.js).

   Plain functions on text, for the browser and the server alike. */

export const DATA_MIMES = {
  json: 'application/json',
  csv: 'text/csv',
  sql: 'application/sql',
};
export const DATA_MAX = 2 * 1024 * 1024;
/** The data file kind of a MIME type (json, csv, sql, md), or null. */
export const dataKind = (mime) =>
  Object.entries(DATA_MIMES).find(([, m]) => m === mime)?.[0] ||
  (mime === 'text/markdown' ? 'md' : null);
export const isDataAsset = (a) =>
  a?.kind === 'code' && Object.values(DATA_MIMES).includes(a.mime_type);

export const FIELD_TYPES = [
  'text',
  'richtext',
  'number',
  'boolean',
  'date',
  'option',
  'image',
  'link',
  'tags',
  'reference',
  'references',
  'json',
];
/** Whether fields of `type` hold other entries' slugs. */
export const isRef = (type) => type === 'reference' || type === 'references';
// A field from its key, what $fields says of it (a type, or { type, to,
// options }) and its values: what a reference points at and an option's
// choices kept with it.
function fieldOf(k, said, values) {
  const own = said && typeof said === 'object' ? said : { type: said };
  const type = FIELD_TYPES.includes(own.type)
    ? own.type
    : typeOfField(k, values);
  const f = { key: k, name: label(k), type };
  if (isRef(type) && typeof own.to === 'string' && own.to) f.to = own.to;
  if (type === 'option')
    f.options = [
      ...new Set(
        (Array.isArray(own.options) ? own.options : [])
          .map(String)
          .filter(Boolean),
      ),
    ];
  return f;
}
const IMAGE_KEY =
  /(^|_|-|\b)(image|img|photo|picture|avatar|cover|logo|thumbnail|thumb|icon|banner|hero_image|poster)s?($|_|-|\b)/i;
const LINK_KEY = /(^|_|-|\b)(url|link|href|website|path)($|_|-|\b)/i;
const IMAGE_URL =
  /^(facet:(asset\/[\w-]+|slot(#[a-z0-9]+)?)|https?:\/\/\S+\.(png|jpe?g|gif|webp|avif|svg)(\?\S*)?)$/i;

/** A field's type, from the values it has and its name. */
export function typeOfField(key, values) {
  const vals = values.filter((v) => v != null && v !== '');
  if (!vals.length) return IMAGE_KEY.test(key) ? 'image' : 'text';
  if (vals.every((v) => typeof v === 'boolean')) return 'boolean';
  if (vals.every((v) => typeof v === 'number')) return 'number';
  if (
    vals.every((v) => Array.isArray(v) && v.every((x) => typeof x === 'string'))
  )
    return 'tags';
  if (vals.some((v) => typeof v === 'object')) return 'json';
  const s = vals.map(String);
  if (
    s.every((v) => IMAGE_URL.test(v)) ||
    (IMAGE_KEY.test(key) && s.every((v) => /^(facet:|https?:|\/|\.)/.test(v)))
  )
    return 'image';
  if (
    s.every((v) =>
      /^(https?:\/\/|mailto:|tel:|\/|#|\.{0,2}\/?[\w-]+\.html?(#.*)?$)/.test(v),
    ) ||
    (LINK_KEY.test(key) && s.every((v) => !/\s/.test(v)))
  )
    return 'link';
  if (
    s.every((v) => /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-][\d:]+)?)?$/.test(v))
  )
    return 'date';
  if (
    s.some(
      (v) =>
        /<\/?(p|br|strong|em|a|ul|ol|li|h\d)\b/i.test(v) ||
        v.length > 280 ||
        /\n\s*\n/.test(v),
    )
  )
    return 'richtext';
  return 'text';
}

const label = (k) =>
  String(k)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
// A collection from its entries: its fields in the order they first
// appear, typed (a $fields type wins). An entry's own marks ($status,
// $publishAt) aren't fields.
function collection(key, list, items, types = {}) {
  const keys = [];
  for (const it of items)
    if (it && typeof it === 'object' && !Array.isArray(it))
      for (const k of Object.keys(it))
        if (!k.startsWith('$') && !keys.includes(k)) keys.push(k);
  // A field $fields names that no entry has yet (a new collection's).
  for (const k of Object.keys(types || {}))
    if (
      !k.startsWith('$') &&
      !keys.includes(k) &&
      (isRef(types[k]?.type) || types[k]?.type === 'option')
    )
      keys.push(k);
  return {
    key,
    name: label(key),
    list,
    fields: keys.map((k) =>
      fieldOf(
        k,
        types?.[k],
        items.map((it) => it?.[k]),
      ),
    ),
    items: items.map((it) =>
      it && typeof it === 'object' && !Array.isArray(it)
        ? { ...it }
        : { value: it },
    ),
  };
}

/* ---------- reading ---------- */

/** The data in `text`, a file of `kind` (json, csv, sql, md):
    { kind, collections: [{ key, name, list, fields, items }], extra }.
    Throws a plain message when it can't be read. */
export function readData(text, kind = 'json', name = 'items') {
  const s = String(text ?? '');
  if (kind === 'json') return readJson(s);
  if (kind === 'csv')
    return { kind, collections: [readCsvCollection(s, keyOf(name))] };
  if (kind === 'sql') return readSql(s);
  if (kind === 'md')
    return { kind, collections: [readMarkdown(s, keyOf(name))] };
  throw plain('That isn’t a kind of data file the studio reads.');
}
const plain = (message) => Object.assign(new Error(message), { plain: true });
/** A name as a collection key: "Team members" is team_members. */
export const keyOf = (name) =>
  String(name || 'items')
    .toLowerCase()
    .replace(/\.\w+$/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'items';

function readJson(s) {
  let v;
  try {
    v = JSON.parse(s);
  } catch (e) {
    throw plain(
      `That JSON can’t be read: ${String(e?.message || '').replace(/^JSON\.parse: /, '')}`,
    );
  }
  // A file that's a list is one collection, written back as a list.
  const wasList = Array.isArray(v);
  if (wasList) v = { items: v };
  if (!v || typeof v !== 'object')
    throw plain('The data must be a JSON object of collections.');
  const types = v.$fields && typeof v.$fields === 'object' ? v.$fields : {};
  const collections = [];
  const loose = {};
  for (const [k, val] of Object.entries(v)) {
    if (k.startsWith('$')) continue;
    if (
      Array.isArray(val) &&
      val.every((x) => x && typeof x === 'object' && !Array.isArray(x))
    )
      collections.push(collection(k, true, val, types[k]));
    else if (val && typeof val === 'object' && !Array.isArray(val))
      collections.push(collection(k, false, [val], types[k]));
    else loose[k] = val;
  }
  // Values at the top: one entry of their own, as they are in the file.
  if (Object.keys(loose).length)
    collections.unshift({
      ...collection('$top', false, [loose], {}),
      name: 'Values',
    });
  return {
    kind: 'json',
    collections,
    ...(wasList ? { list: true } : {}),
    extra: Object.fromEntries(
      Object.entries(v).filter(([k]) => k.startsWith('$')),
    ),
  };
}

/** CSV rows (RFC 4180: quoted fields, "" for a quote, line breaks in
    quotes), its cells split at `sep` (a tab or a semicolon in some). */
export function parseCsv(s, sep = ',') {
  const rows = [];
  let row = [],
    cell = '',
    q = false;
  const text = s.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== ''));
}
// A cell's value: numbers and true/false as themselves.
const cellValue = (v) => {
  const t = v.trim();
  if (/^-?\d+(\.\d+)?$/.test(t) && String(Number(t)) === t) return Number(t);
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  return v;
};
function readCsvCollection(s, key) {
  if (/^\s*</.test(s))
    throw plain('That isn’t CSV: it starts like a web page.');
  const rows = parseCsv(s);
  if (!rows.length) return collection(key, true, [], {});
  const seen = new Map();
  const head = rows[0].map((h, i) => {
    const n = h.trim() || `column_${i + 1}`;
    const k = (seen.get(n) || 0) + 1;
    seen.set(n, k);
    return k > 1 ? `${n}_${k}` : n;
  });
  const items = rows
    .slice(1)
    .map((r) =>
      Object.fromEntries(head.map((h, i) => [h, cellValue(r[i] ?? '')])),
    );
  return collection(key, true, items, {});
}

/* SQL: CREATE TABLE and INSERT statements. */
// Statements split at semicolons outside strings and comments.
function statements(s) {
  const out = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < s.length && !(s[j] === c && s[j + 1] !== c))
        j += s[j] === c ? 2 : 1;
      cur += s.slice(i, j + 1);
      i = j;
    } else if (c === '-' && s[i + 1] === '-') {
      const e = s.indexOf('\n', i);
      i = e < 0 ? s.length : e;
    } else if (c === '/' && s[i + 1] === '*') {
      const e = s.indexOf('*/', i + 2);
      i = e < 0 ? s.length : e + 1;
    } else if (c === ';') {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const ident = (v) =>
  v
    .trim()
    .replace(/^["`[]|["`\]]$/g, '')
    .replace(/""/g, '"');
// A name as SQL writes it: quoted when it isn't a plain word, or is one of
// SQL's own (order, group, user…).
const RESERVED = new Set(
  'all and any as asc between by case check column constraint create default delete desc distinct drop else end exists false foreign from group having in index insert into is join key like limit not null offset on or order primary references select set table then to true union unique update user values when where'.split(
    ' ',
  ),
);
const sqlName = (n) =>
  /^[a-z_][a-z0-9_]*$/i.test(n) && !RESERVED.has(String(n).toLowerCase())
    ? n
    : `"${String(n).replace(/"/g, '""')}"`;
// Items in a list split at top-level commas.
function splitList(s) {
  const out = [];
  let depth = 0,
    cur = '',
    q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      cur += c;
      if (c === q && s[i + 1] === q) {
        cur += s[++i];
      } else if (c === q) q = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') q = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && !depth) {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// The (...) groups after VALUES.
function groups(s) {
  const out = [];
  let depth = 0,
    start = -1,
    q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === q && s[i + 1] === q) i++;
      else if (c === q) q = null;
      continue;
    }
    if (c === "'") q = c;
    else if (c === '(') {
      if (!depth++) start = i + 1;
    } else if (c === ')' && !--depth) out.push(s.slice(start, i));
  }
  return out;
}
const sqlValue = (v) => {
  const t = v.trim();
  if (/^null$/i.test(t)) return null;
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  const m = /^[eEnN]?'([\s\S]*)'$/.exec(t);
  return m ? m[1].replace(/''/g, "'") : t;
};
const SQL_TYPE = (t) =>
  /bool/i.test(t)
    ? 'boolean'
    : /int|real|num|dec|float|double|serial/i.test(t)
      ? 'number'
      : /date|time/i.test(t)
        ? 'date'
        : /json/i.test(t)
          ? 'json'
          : null;
function readSql(s) {
  const tables = new Map();
  const table = (name) => {
    if (!tables.has(name))
      tables.set(name, {
        columns: [],
        types: {},
        rows: [],
        defs: {},
        constraints: [],
        ifNot: false,
      });
    return tables.get(name);
  };
  for (const st of statements(s)) {
    // A seed file: tables and their rows (and indexes and transactions,
    // passed over). Anything else isn't data.
    if (
      !/^(create\s+(table|(unique\s+)?index)|insert\s+into|begin|commit|start\s+transaction|pragma)\b/i.test(
        st,
      )
    )
      throw plain(
        `SQL data is CREATE TABLE and INSERT statements; this has ${/^\s*(\w+)/.exec(st)?.[1]?.toUpperCase() || 'something else'} too.`,
      );
    // A name is a word, or quoted ("orders (old)", `x`, [x]).
    let m =
      /^create\s+table\s+(?:if\s+not\s+exists\s+)?("(?:[^"]|"")+"|`[^`]+`|\[[^\]]+\]|[\w.]+)\s*\(([\s\S]*)\)[^)]*$/i.exec(
        st,
      );
    if (m) {
      const t = table(
        ident(/^["`[]/.test(m[1]) ? m[1] : m[1].split('.').pop()),
      );
      t.ifNot = /^create\s+table\s+if\s+not\s+exists/i.test(st);
      // Each column's definition as written (its type and constraints),
      // and the table's own constraints, to write back as they were.
      for (const col of splitList(m[2])) {
        if (
          /^(primary|foreign|unique|check|constraint|key|index)\b/i.test(col)
        ) {
          t.constraints.push(col.trim());
          continue;
        }
        const [, n, type = ''] = /^([\w"`[\]]+)\s*([\s\S]*)$/.exec(col) || [];
        if (!n) continue;
        const c = ident(n);
        t.columns.push(c);
        t.defs[c] = type.trim();
        const ty = SQL_TYPE(type.split(/\s/)[0] || '');
        if (ty) t.types[c] = ty;
      }
      continue;
    }
    m =
      /^insert\s+into\s+("(?:[^"]|"")+"|`[^`]+`|\[[^\]]+\]|[\w.]+)\s*(?:\(([^)]*)\))?\s*values\s*([\s\S]*)$/i.exec(
        st,
      );
    if (m) {
      const t = table(
        ident(/^["`[]/.test(m[1]) ? m[1] : m[1].split('.').pop()),
      );
      const cols = m[2] ? splitList(m[2]).map(ident) : t.columns;
      for (const c of cols) if (!t.columns.includes(c)) t.columns.push(c);
      for (const g of groups(m[3])) {
        const vals = splitList(g).map(sqlValue);
        t.rows.push(
          Object.fromEntries(cols.map((c, i) => [c, vals[i] ?? null])),
        );
      }
    }
  }
  if (!tables.size)
    throw plain('That SQL has no CREATE TABLE or INSERT statements to read.');
  const collections = [...tables].map(([name, t]) => {
    const c = collection(
      name,
      true,
      t.rows.map((r) =>
        Object.fromEntries(t.columns.map((k) => [k, r[k] ?? null])),
      ),
      t.types,
    );
    // Columns with no rows yet are still fields.
    for (const k of t.columns)
      if (!c.fields.some((f) => f.key === k))
        c.fields.push({ key: k, name: label(k), type: t.types[k] || 'text' });
    return {
      ...c,
      sql: { defs: t.defs, constraints: t.constraints, ifNot: t.ifNot },
    };
  });
  return { kind: 'sql', collections };
}

/* Markdown: front matter (a small YAML: key: value, and lists) and body. */
function readMarkdown(s, key) {
  const m = /^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/.exec(s);
  const meta = {};
  let body = s;
  if (m) {
    body = m[2];
    let list = null;
    for (const line of m[1].split('\n')) {
      const item = /^\s*-\s+(.*)$/.exec(line);
      if (item && list) {
        meta[list].push(yamlValue(item[1]));
        continue;
      }
      const kv = /^([\w-]+)\s*:\s*(.*)$/.exec(line);
      if (!kv) continue;
      if (kv[2] === '') {
        list = kv[1];
        meta[list] = [];
      } else {
        list = null;
        meta[kv[1]] = yamlValue(kv[2]);
      }
    }
  }
  const c = collection(key, false, [{ ...meta, body: body.trim() }], {});
  const b = c.fields.find((f) => f.key === 'body');
  if (b) b.type = 'markdown';
  return c;
}
const yamlValue = (v) => {
  const t = v.trim();
  // Double quotes as JSON writes them (writeData), single as YAML does.
  if (/^"[\s\S]*"$/.test(t)) {
    try {
      return JSON.parse(t);
    } catch {
      return t.slice(1, -1);
    }
  }
  const q = /^'([\s\S]*)'$/.exec(t);
  if (q) return q[1].replace(/''/g, "'");
  if (/^\[.*\]$/.test(t))
    return t
      .slice(1, -1)
      .split(',')
      .map((x) => yamlValue(x))
      .filter((x) => x !== '');
  return cellValue(t);
};

/** A value as a field of `type` has it (typed in: "12" for a number is 12;
    a reference is an entry's slug, a multi-reference a list of them). */
export function fieldValue(v, type) {
  if (v == null || v === '')
    return type === 'tags' || type === 'references'
      ? []
      : type === 'boolean'
        ? false
        : v;
  if (type === 'tags' || type === 'references') {
    const list = Array.isArray(v)
      ? v
      : typeof v === 'object'
        ? [v]
        : String(v).split(',');
    return list
      .map((t) =>
        (t && typeof t === 'object'
          ? String(t.slug ?? t.id ?? '')
          : String(t)
        ).trim(),
      )
      .filter(Boolean);
  }
  if (type === 'reference')
    return (
      (Array.isArray(v)
        ? fieldValue(v[0], type)
        : typeof v === 'object'
          ? String(v.slug ?? v.id ?? '')
          : String(v).trim()) || ''
    );
  if (type === 'option')
    return Array.isArray(v)
      ? String(v[0] ?? '')
      : typeof v === 'object'
        ? ''
        : String(v);
  if (type === 'number') {
    const n = Number(String(v).replace(/[^\d.eE+-]/g, ''));
    return typeof v === 'number'
      ? v
      : Number.isFinite(n) && /\d/.test(String(v))
        ? n
        : v;
  }
  if (type === 'boolean')
    return typeof v === 'boolean'
      ? v
      : /^(true|yes|y|1|on)$/i.test(String(v).trim());
  if (type === 'json') return v;
  return Array.isArray(v)
    ? v.join(', ')
    : typeof v === 'object'
      ? JSON.stringify(v)
      : String(v);
}

/* ---------- writing ---------- */

/** `data` written as a file of its own kind. `original` is the text it was
    read from, for what only it has (a SQL table's own CREATE TABLE). */
export function writeData(data) {
  const { kind, collections } = data;
  if (kind === 'json') {
    const out = {};
    for (const c of collections) {
      if (c.key === '$top') Object.assign(out, c.items[0] || {});
      else out[c.key] = c.list ? c.items : c.items[0] || {};
    }
    // Types the studio couldn't tell from the values are kept, with what a
    // reference points at and an option's choices.
    const fields = {};
    const said = (f) =>
      isRef(f.type) && f.to
        ? { type: f.type, to: f.to }
        : f.type === 'option' && f.options?.length
          ? { type: f.type, options: f.options }
          : f.type;
    for (const c of collections) {
      const own = Object.fromEntries(
        c.fields
          .filter(
            (f) =>
              typeof said(f) === 'object' ||
              f.type !==
                typeOfField(
                  f.key,
                  c.items.map((it) => it[f.key]),
                ),
          )
          .map((f) => [f.key, said(f)]),
      );
      if (Object.keys(own).length && c.key !== '$top') fields[c.key] = own;
    }
    const extra = { ...(data.extra || {}) };
    if (Object.keys(fields).length) extra.$fields = fields;
    else delete extra.$fields;
    // A file that was a list stays one.
    if (
      data.list &&
      collections.length === 1 &&
      collections[0].key === 'items' &&
      !Object.keys(extra).length
    )
      return JSON.stringify(collections[0].items, null, 2) + '\n';
    return JSON.stringify({ ...extra, ...out }, null, 2) + '\n';
  }
  if (kind === 'csv') {
    const c = collections[0] || { fields: [], items: [] };
    const cell = (v) => {
      const t =
        v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
      return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    return (
      [
        c.fields.map((f) => cell(f.key)).join(','),
        ...c.items.map((it) => c.fields.map((f) => cell(it[f.key])).join(',')),
      ].join('\n') + '\n'
    );
  }
  if (kind === 'sql') {
    const q = (v) =>
      v == null
        ? 'NULL'
        : typeof v === 'boolean'
          ? v
            ? 'TRUE'
            : 'FALSE'
          : typeof v === 'number'
            ? String(v)
            : `'${(typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;
    const type = (f) =>
      ({ number: 'NUMERIC', boolean: 'BOOLEAN', date: 'DATE', json: 'JSONB' })[
        f.type
      ] || 'TEXT';
    return (
      collections
        .map((c) => {
          const own = c.sql || {};
          const keys = new Set(c.fields.map((f) => f.key));
          // Each field as it was defined (its type and constraints), a new
          // one as its type; the table's constraints on fields it still has.
          const defs = c.fields.map((f) =>
            `${sqlName(f.key)} ${own.defs?.[f.key] ?? type(f)}`.trim(),
          );
          const kept = (own.constraints || []).filter((k) =>
            [...k.matchAll(/\(([^()]*)\)/g)].every((m) =>
              m[1]
                .split(',')
                .map((x) => ident(x))
                .filter(Boolean)
                .every((x) => keys.has(x) || /^\d+$/.test(x) || /\s/.test(x)),
            ),
          );
          const create = `CREATE TABLE ${own.ifNot ? 'IF NOT EXISTS ' : ''}${sqlName(c.key)} (\n${[...defs, ...kept].map((x) => '  ' + x).join(',\n')}\n);`;
          if (!c.items.length) return create;
          const cols = c.fields.map((f) => f.key);
          return `${create}\n\nINSERT INTO ${sqlName(c.key)} (${cols.map(sqlName).join(', ')}) VALUES\n${c.items.map((it) => `  (${cols.map((k) => q(it[k])).join(', ')})`).join(',\n')};`;
        })
        .join('\n\n') + '\n'
    );
  }
  if (kind === 'md') {
    const c = collections[0];
    const it = c?.items[0] || {};
    const meta = Object.entries(it).filter(([k]) => k !== 'body');
    const yaml = (v) =>
      Array.isArray(v)
        ? '\n' + v.map((x) => `  - ${x}`).join('\n')
        : /[:#\n]|^\s|\s$/.test(String(v))
          ? JSON.stringify(String(v))
          : String(v);
    return (
      (meta.length
        ? `---\n${meta.map(([k, v]) => `${k}: ${yaml(v)}`).join('\n')}\n---\n\n`
        : '') +
      (it.body || '') +
      '\n'
    );
  }
  throw plain('That isn’t a kind of data file the studio writes.');
}

/* ---------- using it ---------- */

/** The data as pages read it: { [collection]: entries[] | entry }, values
    at the top as they are. Several files merge, later ones winning. Its
    references are named in "$refs" ({ posts: { author: 'authors' } }), so
    a path can follow one (getPath). */
export function plainOf(...datas) {
  const out = {};
  const refs = {};
  for (const d of datas.filter(Boolean))
    for (const c of d.collections) {
      if (c.key === '$top') Object.assign(out, c.items[0] || {});
      else {
        out[c.key] = c.list ? c.items : c.items[0] || {};
        const own = Object.fromEntries(
          c.fields
            .filter((f) => isRef(f.type) && f.to)
            .map((f) => [f.key, f.to]),
        );
        if (Object.keys(own).length) refs[c.key] = own;
        else delete refs[c.key];
      }
    }
  if (Object.keys(refs).length) out.$refs = refs;
  return out;
}

/* References: an entry's reference holds another entry's slug (its key,
   entryKey's), and a path follows it: author.name is the name of the
   entry author names. */
// Each entry of the data, to its collection's key (by the entry itself).
const homes = new WeakMap();
function homeOf(root, entry) {
  if (!root || typeof root !== 'object' || !entry || typeof entry !== 'object')
    return null;
  let m = homes.get(root);
  if (!m) {
    m = new Map();
    for (const [k, v] of Object.entries(root)) {
      if (k.startsWith('$')) continue;
      if (Array.isArray(v))
        for (const e of v)
          e && typeof e === 'object' && !m.has(e) && m.set(e, k);
      else if (v && typeof v === 'object') m.set(v, k);
    }
    homes.set(root, m);
  }
  return m.get(entry) ?? null;
}
// Each list's entries by their keys (and their own slugs and ids).
const places = new WeakMap();
/** Where in `list` the entry known as `key` is: its key (entryKeys'), its
    slug or its id; -1 when none is. */
export function placeOf(list, key) {
  if (!Array.isArray(list) || key == null || key === '') return -1;
  let m = places.get(list);
  if (!m) {
    m = new Map();
    entryKeys(list).forEach((k, i) => m.set(k, i));
    list.forEach((e, i) => {
      for (const own of [e?.slug, e?.id])
        if (own != null && own !== '' && !m.has(String(own)))
          m.set(String(own), i);
    });
    places.set(list, m);
  }
  return m.get(String(key)) ?? -1;
}
/** The collection field `key` of `entry` refers to (its collection's
    reference or multi-reference), or null. */
export function refTo(root, entry, key) {
  const home = homeOf(root, entry);
  return (home && root?.$refs?.[home]?.[key]) || null;
}
/** What reference value `v` names in collection `to`: [{ v, i }], each
    entry with its place there, in the order named (one for a reference,
    none for a slug no entry has). */
export function refEntries(root, to, v) {
  const list = root?.[to];
  if (!Array.isArray(list)) return [];
  return (Array.isArray(v) ? v : v == null || v === '' ? [] : [v])
    .map((s) =>
      placeOf(list, s && typeof s === 'object' ? (s.slug ?? s.id) : s),
    )
    .filter((i) => i >= 0)
    .map((i) => ({ v: list[i], i }));
}

/** The value at `path` (products.0.name, or name inside an entry's scope,
    falling back to the whole data). A reference on the way is followed
    (posts.0.author.name, author.name in a post); a multi-reference gives
    its entries (tags.0.name) or what each has (tags.name). Undefined when
    it isn't there. */
export function getPath(scope, path, root = scope) {
  const here = walkPath(scope, path, root);
  // An entry's own field is only its own; a path into another collection
  // (site.title) is the whole data's.
  return here === undefined && root !== scope && String(path).includes('.')
    ? walkPath(root, path, root)
    : here;
}
/** The value at `path` in `scope` itself (never the whole data's), its
    references followed through `root`. */
export const ownPath = (scope, path, root = scope) =>
  walkPath(scope, path, root);
function walkPath(from, path, root) {
  const refs = root?.$refs;
  const parts = String(path).split('.');
  let v = from;
  // The collection v is (or is an entry of), and whether it's the entries
  // a multi-reference named (whose fields are read from each).
  let home = refs ? (from === root ? null : homeOf(root, from)) : null;
  let many = false;
  for (let n = 0; n < parts.length; n++) {
    const part = parts[n];
    if (v == null || typeof v !== 'object') return undefined;
    // Only the data's own fields, never what every object has
    // (constructor, toString).
    if (Array.isArray(v)) {
      if (/^\d+$/.test(part)) {
        v = v[Number(part)];
        many = false;
      } else if (many)
        v = v
          .map((e) =>
            e && typeof e === 'object' && Object.hasOwn(e, part)
              ? e[part]
              : undefined,
          )
          .filter((x) => x != null);
      else return undefined;
      continue;
    }
    const next = Object.hasOwn(v, part) ? v[part] : undefined;
    if (refs && v === root && !part.startsWith('$')) home = part;
    else {
      const to = refs && home && refs[home]?.[part];
      if (to && n < parts.length - 1 && next != null) {
        const got = refEntries(root, to, next).map((x) => x.v);
        v = Array.isArray(next) ? got : got[0];
        home = to;
        many = Array.isArray(next);
        continue;
      }
      home = null;
    }
    v = next;
  }
  return v;
}
/** `path` (from the whole data's top, as getPath reads it) as the value
    it reads really is in the data: through a reference, the entry it
    names (posts.0.author.name is authors.2.name). The same path when it
    follows none; null when it ends in several entries' values (tags.name)
    or a reference that names nothing. */
export function realPath(root, path) {
  const refs = root?.$refs;
  if (!refs) return path;
  const parts = String(path).split('.');
  let v = root,
    home = null,
    out = [];
  for (let n = 0; n < parts.length; n++) {
    const part = parts[n];
    if (v == null || typeof v !== 'object') return path;
    if (Array.isArray(v)) {
      if (!/^\d+$/.test(part))
        return v.some((e) => e && typeof e === 'object') ? null : path;
      v = v[Number(part)];
      out.push(part);
      continue;
    }
    const next = Object.hasOwn(v, part) ? v[part] : undefined;
    const to = v !== root && home && refs[home]?.[part];
    if (v === root) home = part;
    else if (to && n < parts.length - 1 && next != null) {
      const got = refEntries(root, to, next);
      if (Array.isArray(next)) {
        // tags.0.name: the entry the first of them names.
        const k = parts[n + 1];
        if (!/^\d+$/.test(k ?? '')) return null;
        const x = got[Number(k)];
        if (!x) return null;
        out = [to, String(x.i)];
        v = x.v;
        n++;
      } else {
        if (!got[0]) return null;
        out = [to, String(got[0].i)];
        v = got[0].v;
      }
      home = to;
      continue;
    } else home = null;
    out.push(part);
    v = next;
  }
  return out.join('.');
}

/** `data` with the value at `path` set (a new copy); `path` names a
    collection, an entry (by index in a list) and a field:
    products.2.name, site.title. */
export function setPath(data, path, value) {
  const [key, ...rest] = String(path).split('.');
  return {
    ...data,
    collections: data.collections.map((c) => {
      if (c.key !== key && !(c.key === '$top' && rest.length === 0)) return c;
      if (c.key === '$top' && c.key !== key)
        return { ...c, items: [{ ...c.items[0], [key]: value }] };
      const i = c.list ? Number(rest[0]) : 0;
      const field = c.list ? rest.slice(1) : rest;
      if (!Number.isInteger(i) || !c.items[i] || !field.length) return c;
      const items = c.items.slice();
      items[i] = setIn(items[i], field, value);
      return { ...c, items };
    }),
  };
}
const setIn = (obj, parts, value) => {
  const [k, ...rest] = parts;
  const base = Array.isArray(obj) ? obj.slice() : { ...(obj || {}) };
  base[k] = rest.length ? setIn(base[k], rest, value) : value;
  return base;
};

/* ---------- entries: their slugs, addresses and order ---------- */

/** A name as an entry's slug: "Night owl" is night-owl. */
export const slugOf = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
/** `base`, or base-2, base-3… when `taken` (a Set or list) has it. */
export function uniqueSlug(base, taken) {
  const has = (s) =>
    taken instanceof Set ? taken.has(s) : (taken || []).includes(s);
  const b = base || 'entry';
  let s = b;
  for (let n = 2; has(s); n++) s = `${b}-${n}`;
  return s;
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whether `slug` still follows `name` (it was made from it, or there's
    none yet): a slug typed by hand stops following. */
export const followsName = (slug, name) => {
  const s = String(slug ?? '');
  const from = slugOf(name);
  return (
    !s || s === from || (!!from && new RegExp(`^${escRe(from)}-\\d+$`).test(s))
  );
};
/** The field that names an entry (name, title, label, heading), else
    null. */
export const nameFieldOf = (fields) =>
  (fields || []).find((f) => /^(name|title|label|heading)$/i.test(f.key))
    ?.key || null;
/** Entry `i` of `items` renamed from `before` to `after`: its slug, which
    follows its name until it's typed by hand (unique in the list), or null
    when it keeps the one it has. */
export function slugAfterRename(items, i, before, after) {
  const it = items?.[i];
  if (!it || !('slug' in it) || !followsName(it.slug, before)) return null;
  const taken = new Set(
    items.filter((_, j) => j !== i).map((x) => String(x?.slug ?? '')),
  );
  const next = uniqueSlug(slugOf(after) || 'entry', taken);
  return next === it.slug ? null : next;
}
/** What an entry is known by in addresses (products/<key>.html): its slug,
    id or key, else its name made a slug, else its place (1, 2…). */
export function entryKey(entry, i = 0) {
  const own =
    entry && typeof entry === 'object'
      ? (entry.slug ?? entry.id ?? entry.key)
      : null;
  const s = own != null && String(own).trim() !== '' ? String(own).trim() : '';
  if (s)
    return /^[\w~-][\w.~-]*$/.test(s) && !/\.\./.test(s)
      ? s
      : slugOf(s) || String(i + 1);
  const name =
    entry && typeof entry === 'object'
      ? (entry.name ?? entry.title ?? entry.label)
      : entry;
  return slugOf(name) || String(i + 1);
}
/** Each entry's key in `list`, unique (a second "honey" is honey-2). */
export function entryKeys(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((e, i) => {
    const k = uniqueSlug(entryKey(e, i), seen);
    seen.add(k);
    return k;
  });
}
/** `data` with collection `key`'s entries in a new order: `order` lists
    their places as they were ([2, 0, 1] puts the third first). Entries it
    leaves out keep their places after. The same data when nothing moved. */
export function reorderEntries(data, key, order) {
  let moved = false;
  const collections = data.collections.map((c) => {
    if (c.key !== key || !c.list) return c;
    const seen = new Set();
    const idx = order.filter(
      (i) =>
        Number.isInteger(i) &&
        i >= 0 &&
        i < c.items.length &&
        !seen.has(i) &&
        seen.add(i),
    );
    const rest = c.items.map((_, i) => i).filter((i) => !seen.has(i));
    const all = [...idx, ...rest];
    if (all.every((v, i) => v === i)) return c;
    moved = true;
    return { ...c, items: all.map((i) => c.items[i]) };
  });
  return moved ? { ...data, collections } : data;
}
/** The order of a collection's entries after some of them (`shown`, their
    places in the order a page lists them) were put in the order `next`:
    each takes one of the places those entries had, the others stay. */
export function orderAfterMove(count, shown, next) {
  const slots = [...shown].sort((a, b) => a - b);
  const out = Array.from({ length: count }, (_, i) => i);
  slots.forEach((slot, k) => {
    if (next[k] != null) out[slot] = next[k];
  });
  return out;
}

/* ---------- drafts and entries that go live later ---------- */

/** An entry's status (its own marks, never a field): "$status": "draft"
    keeps it out of the site as it's downloaded; "$publishAt" (an ISO time)
    keeps it out until then. The studio shows them all. */
export const STATUS = '$status';
export const PUBLISH_AT = '$publishAt';
/** What entry `it` is at `now` (ms): 'draft', 'scheduled' (with `at`, its
    time) or 'live'. */
export function entryStatus(it, now = Date.now()) {
  if (!it || typeof it !== 'object') return { status: 'live' };
  if (it[STATUS] === 'draft') return { status: 'draft' };
  const at = it[PUBLISH_AT] ? Date.parse(it[PUBLISH_AT]) : NaN;
  return Number.isFinite(at) && at > now
    ? { status: 'scheduled', at }
    : { status: 'live' };
}
/** `data` (readData's) as a download of the site has it at `now`: each list
    without its drafts and the entries whose time hasn't come (the same data
    when it has none). */
export function liveData(data, now = Date.now()) {
  let changed = false;
  const collections = data.collections.map((c) => {
    if (!c.list) return c;
    const items = c.items.filter(
      (it) => entryStatus(it, now).status === 'live',
    );
    if (items.length === c.items.length) return c;
    changed = true;
    return { ...c, items };
  });
  return changed ? { ...data, collections } : data;
}

/* ---------- a CSV brought into a collection ---------- */

/** CSV `text` read into collection `c` (readData's): its columns matched to
    the fields by key or name (any case, spaces as _), each other column a
    new field typed by what it holds; each value made its field's type, a
    reference's from the slug or the name of the entry it names in
    `collections` (the data's), an option's choices growing with the new
    ones it has. `replace` puts the rows in place of the entries; else a
    row with the slug of an entry changes that entry, and the rest are
    added (each a slug made from its name, where the entries have slugs).
    Returns { collection, rows, added, updated, matched, fresh (the new
    fields' keys), unnamed (references that name no entry) }; throws a
    plain message when it can't be read. */
export function csvImport(c, text, { replace = false, collections = [] } = {}) {
  const s = String(text ?? '');
  if (/^\s*</.test(s))
    throw plain('That isn’t CSV: it starts like a web page.');
  const rows = parseCsv(s);
  if (rows.length < 2) throw plain('That CSV has no rows under its header.');
  const norm = (x) =>
    String(x ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  const fields = c.fields.map((f) => ({
    ...f,
    ...(f.options ? { options: [...f.options] } : {}),
  }));
  const cols = rows[0].map((h, i) => {
    const n = norm(h);
    return {
      i,
      n,
      f:
        (n && fields.find((x) => norm(x.key) === n || norm(x.name) === n)) ||
        null,
    };
  });
  const fresh = [];
  for (const col of cols) {
    if (col.f || !col.n || col.n.startsWith('$')) continue;
    // Two columns with one name: the first's.
    const had = fresh.find((k) => k === col.n);
    if (had) continue;
    const vals = rows.slice(1).map((r) => cellValue(r[col.i] ?? ''));
    col.f = { key: col.n, name: label(col.n), type: typeOfField(col.n, vals) };
    fields.push(col.f);
    fresh.push(col.n);
  }
  // A reference's entry, by its slug (or key, or id), else by its name.
  let unnamed = 0;
  const targets = new Map();
  const refKey = (f, v) => {
    if (!targets.has(f.to)) {
      const t = collections.find((x) => x.key === f.to && x.list);
      const keys = t ? entryKeys(t.items) : [];
      const nameKey =
        t &&
        (nameFieldOf(t.fields) ||
          t.fields.find((x) => x.type === 'text' && x.key !== 'slug')?.key);
      const byName = new Map(
        (t?.items || []).map((it, i) => [
          String(it?.[nameKey] ?? '')
            .trim()
            .toLowerCase(),
          keys[i],
        ]),
      );
      targets.set(f.to, { items: t?.items || [], keys, byName });
    }
    const t = targets.get(f.to);
    const at = placeOf(t.items, v);
    const k = at >= 0 ? t.keys[at] : t.byName.get(v.toLowerCase());
    if (!k) unnamed++;
    return k || v;
  };
  const value = (f, raw) => {
    const t = String(raw ?? '');
    if (f.type === 'reference') return t.trim() ? refKey(f, t.trim()) : '';
    if (f.type === 'references')
      return t
        .split(/[,;|]/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => refKey(f, x));
    if (f.type === 'option') {
      const v = t.trim();
      if (v && !f.options.includes(v)) f.options.push(v);
      return v;
    }
    if (f.type === 'json') {
      try {
        return t.trim() ? JSON.parse(t) : {};
      } catch {
        return t;
      }
    }
    if (['number', 'boolean', 'tags'].includes(f.type))
      return fieldValue(t.trim() === '' ? '' : cellValue(t), f.type);
    return t;
  };
  const made = rows.slice(1).map((r) => {
    const e = {};
    for (const col of cols)
      if (col.f) e[col.f.key] = value(col.f, r[col.i] ?? '');
    return e;
  });
  const nameKey = nameFieldOf(fields);
  const slugged = fields.some((f) => f.key === 'slug');
  let items = replace ? [] : c.items.slice();
  const slugs = new Set(items.map((it) => String(it?.slug ?? '')));
  let added = 0,
    updated = 0;
  for (const e of made) {
    const at =
      !replace && e.slug != null && e.slug !== ''
        ? items.findIndex((it) => String(it?.slug ?? '') === String(e.slug))
        : -1;
    if (at >= 0) {
      items[at] = { ...items[at], ...e };
      updated++;
      continue;
    }
    if (slugged && (e.slug == null || e.slug === ''))
      e.slug = uniqueSlug(slugOf(nameKey ? e[nameKey] : '') || 'entry', slugs);
    if (e.slug != null) slugs.add(String(e.slug));
    items.push(e);
    added++;
  }
  // Every entry has every field, in the fields' order (its own marks after).
  items = items.map((it) => {
    const o = {};
    for (const f of fields)
      o[f.key] = it && f.key in it ? it[f.key] : fieldValue('', f.type);
    for (const [k, v] of Object.entries(it || {})) if (!(k in o)) o[k] = v;
    return o;
  });
  return {
    collection: { ...c, fields, items },
    rows: made.length,
    added,
    updated,
    matched: cols
      .filter((x) => x.f && !fresh.includes(x.f.key))
      .map((x) => x.f.key),
    fresh,
    unnamed,
  };
}

/* ---------- changes made in two places ---------- */

const same = (x, y) => x === y || JSON.stringify(x) === JSON.stringify(y);
/** What each entry of a list is known by: a field every entry of them has,
    each its own (slug, id), else its place. */
function idOf(lists) {
  const all = lists.flat();
  const key = ['slug', 'id', 'key'].find((k) =>
    lists.every((l) => {
      const seen = new Set(l.map((it) => it?.[k]));
      return (
        seen.size === l.length &&
        !seen.has(undefined) &&
        !seen.has(null) &&
        !seen.has('')
      );
    }),
  );
  return key && all.length ? (it) => String(it[key]) : null;
}
/** One value from three: theirs where only they changed it, ours where we
    did (and a conflict when both did, differently). */
function pick(b, m, t, out) {
  if (same(m, b)) return t;
  if (same(t, b) || same(m, t)) return m;
  out.conflicts++;
  return m;
}
function mergeEntry(b, m, t, out) {
  const keys = [...new Set([...Object.keys(m), ...Object.keys(t)])];
  const res = {};
  for (const k of keys) {
    const v = pick(b?.[k], m[k], t[k], out);
    // A field taken out on either side, and not changed on the other.
    if (v !== undefined) res[k] = v;
  }
  return res;
}
function mergeItems(b, m, t, out) {
  if (same(m, b)) return t;
  if (same(t, b)) return m;
  const id = idOf([b, m, t]);
  if (!id) {
    if (b.length !== m.length || b.length !== t.length) {
      out.conflicts++;
      return m;
    }
    return m.map((x, i) => mergeEntry(b[i], x, t[i], out));
  }
  const bs = new Map(b.map((x) => [id(x), x])),
    ts = new Map(t.map((x) => [id(x), x])),
    ms = new Set(m.map(id));
  const res = [];
  for (const x of m) {
    const was = bs.get(id(x)),
      theirs = ts.get(id(x));
    if (!was) res.push(x);
    // Taken out there, and not changed here.
    else if (!theirs) {
      if (!same(x, was)) {
        out.conflicts++;
        res.push(x);
      }
    } else res.push(mergeEntry(was, x, theirs, out));
  }
  // Added there.
  for (const x of t) if (!bs.has(id(x)) && !ms.has(id(x))) res.push(x);
  return res;
}
/** `mine` (data changed here since `base`) with the changes `theirs` made
    to `base` elsewhere: each value is theirs where only they changed it,
    mine otherwise. Entries match by their slug or id, else their place.
    Returns { data, conflicts }: how many values both changed (mine kept). */
export function mergeData(base, mine, theirs) {
  const out = { conflicts: 0 };
  const by = (d) => new Map(d.collections.map((c) => [c.key, c]));
  const B = by(base),
    T = by(theirs);
  const collections = [];
  for (const m of mine.collections) {
    const b = B.get(m.key),
      t = T.get(m.key);
    if (!b) collections.push(m);
    else if (!t) {
      if (!same(m, b)) {
        out.conflicts++;
        collections.push(m);
      }
    } else if (same(m, b)) collections.push(t);
    else if (same(t, b)) collections.push(m);
    else {
      const fields = [
        ...m.fields,
        ...t.fields.filter(
          (f) =>
            !m.fields.some((x) => x.key === f.key) &&
            !b.fields.some((x) => x.key === f.key),
        ),
      ];
      collections.push({
        ...m,
        fields,
        items: mergeItems(b.items, m.items, t.items, out),
      });
    }
  }
  const ms = new Set(mine.collections.map((c) => c.key));
  for (const t of theirs.collections)
    if (!B.has(t.key) && !ms.has(t.key)) collections.push(t);
  return {
    data: {
      ...mine,
      ...(same(mine.extra, base.extra) ? { extra: theirs.extra } : {}),
      collections,
    },
    conflicts: out.conflicts,
  };
}

/** Data file texts of `kind` merged as mergeData merges them: `mine`
    (saved here from `base`) with what `theirs` (saved from it elsewhere
    meanwhile) changed. { text, conflicts }. */
export function mergedDataText(
  base,
  mine,
  theirs,
  kind = 'json',
  name = 'items',
) {
  const r = mergeData(
    readData(base, kind, name),
    readData(mine, kind, name),
    readData(theirs, kind, name),
  );
  return { text: writeData(r.data), conflicts: r.conflicts };
}

/** Site data files ({ name, mime, text }) as a model reads them for a
    page: their collections merged, as JSON, each list's entries in full
    while they fit in `max` characters (then its first ones and how many
    more there are). */
export function composeData(files, max = 60000) {
  const datas = [];
  for (const f of files) {
    try {
      datas.push(readData(f.text, dataKind(f.mime) || 'json', f.name));
    } catch {
      /* a file that doesn't read isn't shown */
    }
  }
  const plain = plainOf(...datas);
  let out = JSON.stringify(plain, null, 1);
  for (
    let keep = 40;
    out.length > max && keep >= 2;
    keep = Math.floor(keep / 2)
  ) {
    const short = Object.fromEntries(
      Object.entries(plain).map(([k, v]) => [
        k,
        Array.isArray(v) && v.length > keep
          ? [...v.slice(0, keep), { $more: v.length - keep }]
          : v,
      ]),
    );
    out = JSON.stringify(short, null, 1);
  }
  return out.length > max ? out.slice(0, max - 1) + '…' : out;
}

/** A one-line summary of the data, for a card: "3 collections · 24
    entries". */
export function dataSummary(data) {
  const entries = data.collections.reduce((n, c) => n + c.items.length, 0);
  const cs = data.collections.length;
  return `${cs} ${cs === 1 ? 'collection' : 'collections'} · ${entries} ${entries === 1 ? 'entry' : 'entries'}`;
}
