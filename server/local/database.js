import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';

/* Fil's database: Postgres itself, run inside this process (PGlite) and kept
   in a folder. Every request runs in a transaction of its own as the role it
   came as, so the access rules in schema.sql hold here as they would on a
   server. */

const HERE = new URL('../db/', import.meta.url);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opens the database in folder `dir` (or in memory, for tests), making it
    the first time and applying any newer migrations. */
export async function openDatabase(dir = null) {
  const db = new PGlite({
    ...(dir ? { dataDir: dir } : {}),
    extensions: { pgcrypto },
  });
  await db.waitReady;
  await db.exec(
    'create schema if not exists fil; create table if not exists fil.applied(name text primary key, at timestamptz not null default now())',
  );
  const done = new Set(
    (await db.query('select name from fil.applied')).rows.map((r) => r.name),
  );
  const apply = async (name, sql) => {
    if (done.has(name)) return;
    // All of a file or none of it.
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.exec('set local search_path to public');
      await tx.query('insert into fil.applied(name) values($1)', [name]);
    });
  };
  await apply(
    'platform',
    'create extension if not exists pgcrypto;\n' +
      (await readFile(new URL('platform.sql', HERE), 'utf8')),
  );
  await apply('schema', await readFile(new URL('schema.sql', HERE), 'utf8'));
  const migrations = new URL('migrations/', HERE);
  for (const f of (await readdir(migrations).catch(() => []))
    .filter((f) => f.endsWith('.sql'))
    .sort())
    await apply(f, await readFile(new URL(f, migrations), 'utf8'));
  await db.exec('set search_path to public');
  return db;
}

/** The one person this copy of Fil is for, made the first time. */
export async function ownerOf(db) {
  const { rows } = await db.query(
    'select id from auth.users order by created_at limit 1',
  );
  if (rows[0]) return rows[0].id;
  const id = randomUUID();
  await db.query(
    "insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values($1, 'you@fil.local', now(), $2)",
    [id, JSON.stringify({ full_name: 'You' })],
  );
  return id;
}

/** Runs `fn(tx)` in a transaction as `who`: 'service', 'anon' or a person's
    id. */
export function asRole(db, who, fn) {
  if (who !== 'service' && who !== 'anon' && !UUID.test(who))
    throw new Error('Unknown role');
  const role =
    who === 'service'
      ? 'service_role'
      : who === 'anon'
        ? 'anon'
        : 'authenticated';
  return db.transaction(async (tx) => {
    await tx.query(
      "select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)",
      [role === 'authenticated' ? who : '', role],
    );
    await tx.exec(`set local role ${role}`);
    return fn(tx);
  });
}
