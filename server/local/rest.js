import { asRole } from './database.js';
import { json, readBody } from './reply.js';
import { redact } from '../keys.js';

/* The database over HTTP, as supabase-js asks for it (PostgREST's API: the
   parts of it Fil uses). Anything it doesn't know is refused rather than
   guessed at. Values are always parameters; names are checked and quoted. */

const BODY_MOST = 64 * 1024 * 1024;

const ident = (c) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(c)) throw refused('Unknown name ' + c);
  return '"' + c + '"';
};
const refused = (message, code = 'PGRST100', status = 400) =>
  Object.assign(new Error(message), { code, status });
// A column, or a path into a json one (content->meet->>node).
const PATH = /^([a-z_][a-z0-9_]*)((?:->>?[a-z0-9_]+)*)$/i;
const pathOf = (c) => {
  const m = PATH.exec(c);
  if (!m) throw refused('Unknown column ' + c);
  return (
    ident(m[1]) +
    m[2].replace(/(->>?)([a-z0-9_]+)/gi, (_, op, k) => `${op}'${k}'`)
  );
};

const STATUS = {
  42501: 403,
  23505: 409,
  23503: 409,
  PGRST202: 404,
  PGRST205: 404,
  '42P01': 404,
};
const failed = (e) =>
  json(
    {
      message: e.message,
      code: e.code || null,
      details: e.detail || null,
      hint: e.hint || null,
    },
    e.status || STATUS[e.code] || 400,
  );

/** The values of in.(a,"b,c"). */
const list = (s) =>
  (s.replace(/^\(|\)$/g, '').match(/"(?:[^"\\]|\\.)*"|[^,]+/g) || []).map(
    (v) => (v.startsWith('"') ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v),
  );

const OPS = {
  eq: '=',
  neq: '<>',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  like: 'like',
  ilike: 'ilike',
  ov: '&&',
  cs: '@>',
  cd: '<@',
};
const IS = { null: 'null', true: 'true', false: 'false', not_null: 'not null' };

/** One filter (`column=op.value`) as SQL, its value given to `arg`. */
function filter(column, expr, arg) {
  const c = pathOf(column);
  const not = expr.startsWith('not.');
  const e = not ? expr.slice(4) : expr;
  const dot = e.indexOf('.');
  const op = e.slice(0, dot);
  const v = e.slice(dot + 1);
  let sql;
  if (op === 'is') {
    if (!Object.hasOwn(IS, v)) throw refused('Unknown filter ' + expr);
    sql = `${c} is ${IS[v]}`;
  } else if (op === 'in') sql = `${c}::text = any(${arg(list(v))}::text[])`;
  else {
    if (!Object.hasOwn(OPS, op)) throw refused('Unknown filter ' + expr);
    sql = `${c} ${OPS[op]} ${arg(op.endsWith('like') ? v.replace(/\*/g, '%') : v)}`;
  }
  return not ? `not (${sql})` : sql;
}

/** Splits `text` at its commas, minding brackets and quotes. */
function split(text) {
  const out = [];
  let depth = 0;
  let quote = false;
  let at = 0;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (ch === '"' && text[i - 1] !== '\\') quote = !quote;
    if (!quote && ch === '(') depth++;
    if (!quote && ch === ')') depth--;
    if (i === text.length || (ch === ',' && !depth && !quote)) {
      out.push(text.slice(at, i).trim());
      at = i + 1;
    }
  }
  return out.filter(Boolean);
}

/** or=(a.gt.1,and(b.eq.2,c.lt.3)) as SQL. */
function logic(kind, tree, arg) {
  return split(tree.replace(/^\(|\)$/g, ''))
    .map((item) => {
      const nested = /^(not\.)?(and|or)(\(.*\))$/.exec(item);
      if (nested)
        return `${nested[1] ? 'not ' : ''}(${logic(nested[2], nested[3], arg)})`;
      const m = /^([a-z_][a-z0-9_]*(?:->>?[a-z0-9_]+)*)\.(.*)$/i.exec(item);
      if (!m) throw refused('Unknown filter ' + item);
      return filter(
        m[1],
        m[2].replace(
          /\."((?:[^"\\]|\\.)*)"$/,
          (_, v) => '.' + v.replace(/\\(.)/g, '$1'),
        ),
        arg,
      );
    })
    .join(kind === 'or' ? ' or ' : ' and ');
}

/** The relations a select takes with it, many to one: `alias:table(columns)`
    through the row's `<table>_id` (`user_id` for profiles). */
const embedsOf = (select) =>
  split(select || '')
    .filter((c) => c.includes('('))
    .map((c) => {
      const m = /^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/.exec(c);
      if (!m) throw refused('Unknown select ' + c);
      const [, alias, table, cols] = m;
      return {
        alias: alias || table,
        table,
        cols,
        key:
          table === 'profiles'
            ? 'user_id'
            : table.replace(/ies$/, 'y').replace(/s$/, '') + '_id',
      };
    });
function columns(select) {
  if (!select || select === '*') return '*';
  const own = split(select)
    .filter((c) => !c.includes('('))
    .map((c) => {
      if (c === '*') return '*';
      const m = /^(?:([a-z_][a-z0-9_]*):(?!:))?([^:]+)(?:::[a-z0-9_]+)?$/i.exec(
        c,
      );
      if (!m) throw refused('Unknown select ' + c);
      const name =
        m[1] || (m[2].includes('->') ? m[2].split(/->>?/).pop() : null);
      return name ? `${pathOf(m[2])} as ${ident(name)}` : pathOf(m[2]);
    });
  return [...own, ...embedsOf(select).map((e) => ident(e.key))].join(',');
}
async function withEmbeds(tx, rows, select) {
  const embeds = embedsOf(select);
  if (!embeds.length) return rows;
  const asked = new Set(
    split(select)
      .filter((c) => !c.includes('('))
      .map((c) => c.split(':').pop()),
  );
  for (const r of rows) {
    for (const e of embeds) {
      const got =
        r[e.key] == null
          ? []
          : (
              await tx.query(
                `select ${columns(e.cols)} from public.${ident(e.table)} where id = $1`,
                [r[e.key]],
              )
            ).rows;
      r[e.alias] = got[0] || null;
    }
    for (const e of embeds)
      if (!asked.has(e.key) && !asked.has('*')) delete r[e.key];
  }
  return rows;
}

const pgArray = (values) =>
  '{' +
  values
    .map((v) =>
      v === null ? 'NULL' : '"' + String(v).replace(/(["\\])/g, '\\$1') + '"',
    )
    .join(',') +
  '}';

export function restApi(db) {
  const functions = new Map();
  /** public.`name` taking arguments `keys`, or null. */
  async function functionOf(name, keys) {
    if (!functions.has(name))
      functions.set(
        name,
        (
          await db.query(
            `select p.proretset set, t.typname ret, coalesce(p.proargnames, '{}') names,
                    array(select format_type(x, null) from unnest(p.proargtypes) x) types
             from pg_proc p join pg_type t on t.oid = p.prorettype join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = $1`,
            [name],
          )
        ).rows,
      );
    return (
      functions
        .get(name)
        .find((p) =>
          keys.every((k) => p.names.slice(0, p.types.length).includes(k)),
        ) || null
    );
  }
  const arrays = new Map();
  /** The array columns of `table`: a JSON list goes into those as Postgres's
      own array. */
  async function arraysOf(table) {
    if (!arrays.has(table))
      arrays.set(
        table,
        new Set(
          (
            await db.query(
              "select column_name c from information_schema.columns where table_schema = 'public' and table_name = $1 and data_type = 'ARRAY'",
              [table],
            )
          ).rows.map((r) => r.c),
        ),
      );
    return arrays.get(table);
  }

  async function call(who, name, args) {
    const keys = Object.keys(args);
    const fn = await functionOf(name, keys);
    if (!fn)
      throw refused(
        `Could not find the function public.${name}(${keys.join(', ')})`,
        'PGRST202',
        404,
      );
    const values = [];
    const given = keys.map((k) => {
      const type = fn.types[fn.names.indexOf(k)];
      values.push(
        args[k] == null
          ? null
          : /json/.test(type)
            ? JSON.stringify(args[k])
            : args[k],
      );
      return `${ident(k)} => $${values.length}::${type}`;
    });
    const run = `public.${ident(name)}(${given.join(',')})`;
    return asRole(db, who, async (tx) => {
      if (fn.ret === 'void') {
        await tx.query(`select ${run}`, values);
        return new Response(null, { status: 204 });
      }
      const { rows } = await tx.query(
        fn.set
          ? `select to_jsonb(x) as r from ${run} x`
          : `select to_jsonb(${run}) as r`,
        values,
      );
      return json(fn.set ? rows.map((r) => r.r) : (rows[0]?.r ?? null));
    });
  }

  async function table(who, method, name, params, body, headers) {
    const args = [];
    const arg = (v) => (args.push(v), '$' + args.length);
    const listed =
      method === 'PATCH' || method === 'POST'
        ? await arraysOf(name)
        : new Set();
    const value = (k, v) =>
      Array.isArray(v) && listed.has(k)
        ? pgArray(v)
        : v !== null && typeof v === 'object'
          ? JSON.stringify(v)
          : v;
    const where = [];
    let order = '';
    let limit = '';
    let select = null;
    let onConflict = null;
    const whole = (v) => {
      if (!/^\d+$/.test(v)) throw refused('Not a number: ' + v);
      return v;
    };
    for (const [k, v] of params) {
      if (k === 'select') select = v;
      else if (k === 'order')
        order =
          ' order by ' +
          v
            .split(',')
            .map((o) => {
              const [c, ...mods] = o.split('.');
              const desc = mods.includes('desc');
              return `${pathOf(c)} ${desc ? 'desc' : 'asc'}${mods.includes('nullsfirst') ? ' nulls first' : mods.includes('nullslast') ? ' nulls last' : ''}`;
            })
            .join(',');
      else if (k === 'limit') limit += ' limit ' + whole(v);
      else if (k === 'offset') limit += ' offset ' + whole(v);
      else if (k === 'on_conflict') onConflict = v;
      else if (k === 'columns') continue;
      else if (k === 'or' || k === 'and') where.push(`(${logic(k, v, arg)})`);
      else where.push(filter(k, v, arg));
    }
    const w = where.length ? ' where ' + where.join(' and ') : '';
    const t = 'public.' + ident(name);
    const prefer = headers.get('prefer') || '';
    const single = (headers.get('accept') || '').includes('vnd.pgrst.object');
    const reading = method === 'GET' || method === 'HEAD';
    const back = /return=representation/.test(prefer);
    const counted = /count=(exact|planned|estimated)/.test(prefer);
    const returning = back ? ' returning ' + columns(select) : '';
    let sql;
    if (reading)
      sql = `select ${columns(select)} from ${t}${w}${order}${limit}`;
    else if (method === 'DELETE') sql = `delete from ${t}${w}${returning}`;
    else if (method === 'PATCH') {
      const set = Object.entries(body || {});
      if (!set.length)
        return back ? json([]) : new Response(null, { status: 204 });
      sql = `update ${t} set ${set.map(([k, v]) => `${ident(k)} = ${arg(value(k, v))}`).join(',')}${w}${returning}`;
    } else if (method === 'POST') {
      const rows = Array.isArray(body) ? body : [body || {}];
      if (!rows.length)
        return back ? json([], 201) : new Response(null, { status: 201 });
      const keys = [...new Set(rows.flatMap(Object.keys))];
      sql = keys.length
        ? `insert into ${t} (${keys.map(ident).join(',')}) values ${rows.map((r) => `(${keys.map((k) => (k in r ? arg(value(k, r[k])) : 'default')).join(',')})`).join(',')}`
        : `insert into ${t} default values`;
      const by = onConflict ? onConflict.split(',').map(ident) : null;
      if (/resolution=ignore-duplicates/.test(prefer))
        sql += ` on conflict${by ? ` (${by.join(',')})` : ''} do nothing`;
      else if (/resolution=merge-duplicates/.test(prefer))
        sql += ` on conflict (${(by || [ident('id')]).join(',')}) do update set ${keys.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(',')}`;
      sql += returning;
    } else throw refused('Unknown method ' + method, 'PGRST117', 405);
    return asRole(db, who, async (tx) => {
      const rows = await withEmbeds(
        tx,
        (await tx.query(sql, args)).rows,
        reading || back ? select : '',
      );
      let total = '*';
      if (counted)
        total = reading
          ? (await tx.query(`select count(*)::int n from ${t}${w}`, args))
              .rows[0].n
          : rows.length;
      const range = {
        'content-range': `${rows.length ? `0-${rows.length - 1}` : '*'}/${total}`,
      };
      if (method === 'HEAD')
        return new Response(null, { status: 200, headers: range });
      if (!reading && !back)
        return new Response(null, {
          status: method === 'POST' ? 201 : 204,
          headers: range,
        });
      if (single) {
        if (rows.length !== 1)
          // Thrown, so a write that should have touched one row is undone.
          throw Object.assign(
            refused(
              'JSON object requested, multiple (or no) rows returned',
              'PGRST116',
              406,
            ),
            { detail: `The result contains ${rows.length} rows` },
          );
        return json(rows[0], method === 'POST' ? 201 : 200, range);
      }
      return json(rows, method === 'POST' ? 201 : 200, range);
    });
  }

  /** A request under /rest/v1/, as `who`. */
  return async function rest(request, url, who) {
    try {
      const path = url.pathname.slice('/rest/v1/'.length);
      const reading = request.method === 'GET' || request.method === 'HEAD';
      const raw = reading
        ? Buffer.alloc(0)
        : await readBody(request, BODY_MOST);
      if (!raw) return json({ message: 'Too large' }, 413);
      // Whatever is written, a provider's key is taken out of it first.
      const body = raw.length
        ? JSON.parse(redact(raw.toString('utf8')))
        : reading
          ? Object.fromEntries(url.searchParams)
          : {};
      if (path.startsWith('rpc/')) return await call(who, path.slice(4), body);
      return await table(
        who,
        request.method,
        path,
        [...url.searchParams],
        body,
        request.headers,
      );
    } catch (e) {
      return failed(e instanceof SyntaxError ? refused('Invalid JSON') : e);
    }
  };
}
