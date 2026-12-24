import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import {
  KEY_PROVIDERS,
  keyProvider,
  needsKey,
} from '../src/data/providerKeys.js';

/* Provider keys. This is the only module that holds them.

   A key saved in Settings › API keys is sealed (AES-256-GCM, bound to its
   owner and provider) before it reaches the database, and opened only here,
   in memory, for the provider's own client to send (keyFor). The browser is
   told which providers have a key and a key's last characters, never more.
   `redact` takes every key out of text on its way anywhere else: answers,
   saved rows and the log. */

let store = null; // { db, vault, owner }
const saved = new Map(); // provider → { key, last4, at, testedAt, ok }
const fromEnv = new Map(); // provider → key, from .env.local

const box = (vault) =>
  Buffer.from(
    hkdfSync('sha256', Buffer.from(vault, 'hex'), 'fil', 'provider-keys', 32),
  );
const bound = (owner, provider) => Buffer.from(`${owner}/${provider}`);
function seal(key, provider) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', box(store.vault), iv);
  c.setAAD(bound(store.owner, provider));
  const text = Buffer.concat([c.update(key, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), text]
    .map((x) => (typeof x === 'string' ? x : x.toString('base64url')))
    .join('.');
}
function unseal(sealed, provider) {
  const [v, iv, tag, text] = sealed.split('.');
  if (v !== 'v1') throw new Error('Unknown seal');
  const d = createDecipheriv(
    'aes-256-gcm',
    box(store.vault),
    Buffer.from(iv, 'base64url'),
    { authTagLength: 16 },
  );
  d.setAAD(bound(store.owner, provider));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    d.update(Buffer.from(text, 'base64url')),
    d.final(),
  ]).toString('utf8');
}

/** Opens the saved keys, and those in the file `env` (.env.local). Keys
    already in the environment are taken out of it and not used: one set for
    another program shouldn't pay for Fil's runs. */
export async function connectKeys({ db, vault, owner, env = null }) {
  store = { db, vault, owner };
  saved.clear();
  fromEnv.clear();
  const file =
    env && existsSync(env) ? parseEnv(readFileSync(env, 'utf8')) : {};
  for (const p of KEY_PROVIDERS) {
    delete process.env[p.env];
    const key = file[p.env]?.trim();
    if (key) fromEnv.set(p.id, key);
  }
  for (const k of ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL'])
    delete process.env[k];
  const { rows } = await db.query(
    'select * from public.provider_keys where user_id = $1',
    [owner],
  );
  for (const r of rows) {
    try {
      saved.set(r.provider, {
        key: unseal(r.sealed, r.provider),
        last4: r.last4,
        at: r.created_at,
        testedAt: r.tested_at,
        ok: r.test_ok,
      });
    } catch {
      // vault.key changed or the row did: it can't be opened, so it's asked
      // for again rather than sent as something it isn't.
      console.error(
        `The saved ${keyProvider(r.provider)?.name || r.provider} key can’t be opened. Add it again in Settings › API keys.`,
      );
    }
  }
}

const valueOf = (id) => saved.get(id)?.key || fromEnv.get(id) || '';
export const hasKey = (id) => !!valueOf(id);
/** The key to send to provider `id`, and to nobody else. Without one, an
    error that says which key is needed. */
export function keyFor(id) {
  const key = valueOf(id);
  if (!key) throw missingKey(id);
  return key;
}
export const missingKey = (id, what) =>
  Object.assign(new Error(needsKey(id, what)), {
    code: 'missing_key',
    provider: id,
    status: 400,
    safe: true,
  });

/** What changes whenever a key does, for clients kept between requests. */
export const keyMark = (id) =>
  createHmac('sha256', 'fil').update(valueOf(id)).digest('hex').slice(0, 16);

const last4 = (key) => (key.length >= 12 ? key.slice(-4) : '');
/** Each provider's state for Settings: never a key. */
export const listKeys = () =>
  KEY_PROVIDERS.map((p) => {
    const s = saved.get(p.id);
    const env = fromEnv.get(p.id);
    return {
      id: p.id,
      set: !!(s || env),
      from: s ? 'settings' : env ? 'env' : null,
      last4: s ? s.last4 : env ? last4(env) : null,
      savedAt: s?.at || null,
      testedAt: s?.testedAt || null,
      ok: s?.ok ?? null,
      // Whether Test can ask the provider without spending anything.
      testable: Object.hasOwn(CHECKS, p.id),
    };
  });

/** Why `key` can't be a key, or ''. */
export function keyProblem(key) {
  if (typeof key !== 'string' || !key.trim()) return 'Paste a key first.';
  if (key.trim().length < 8) return 'That’s too short to be a key.';
  if (key.trim().length > 4000) return 'That’s too long to be a key.';
  return /[^\x21-\x7e]/.test(key.trim())
    ? 'A key has no spaces or special characters. Copy it again.'
    : '';
}

export async function saveKey(id, given) {
  if (!keyProvider(id))
    throw Object.assign(new Error('Unknown provider.'), {
      status: 400,
      safe: true,
    });
  const why = keyProblem(given);
  if (why) throw Object.assign(new Error(why), { status: 400, safe: true });
  const key = given.trim();
  const { rows } = await store.db.query(
    `insert into public.provider_keys(user_id, provider, sealed, last4) values($1, $2, $3, $4)
     on conflict (user_id, provider) do update set sealed = excluded.sealed, last4 = excluded.last4, created_at = now(), tested_at = null, test_ok = null
     returning created_at`,
    [store.owner, id, seal(key, id), last4(key)],
  );
  saved.set(id, {
    key,
    last4: last4(key),
    at: rows[0].created_at,
    testedAt: null,
    ok: null,
  });
}

export async function removeKey(id) {
  await store.db.query(
    'delete from public.provider_keys where user_id = $1 and provider = $2',
    [store.owner, id],
  );
  saved.delete(id);
}

const bearer = (k) => ({ authorization: `Bearer ${k}` });
// A free request to each provider that says whether its key works.
const CHECKS = {
  anthropic: (k) => [
    'https://api.anthropic.com/v1/models?limit=1',
    { 'x-api-key': k, 'anthropic-version': '2023-06-01' },
  ],
  openai: (k) => ['https://api.openai.com/v1/models', bearer(k)],
  google: (k) => [
    'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
    { 'x-goog-api-key': k },
  ],
  elevenlabs: (k) => [
    'https://api.elevenlabs.io/v1/models',
    { 'xi-api-key': k },
  ],
  fal: (k) => [
    'https://api.fal.ai/v1/models/usage',
    { authorization: `Key ${k}` },
  ],
  byteplus: (k) => [
    'https://ark.ap-southeast.bytepluses.com/api/v3/contents/generations/tasks?page_num=1&page_size=1',
    bearer(k),
  ],
  higgsfield: (k) => [
    'https://api.higgsfield.ai/requests/00000000-0000-4000-8000-000000000000/status',
    { authorization: `Key ${k}` },
  ],
  xai: (k) => ['https://api.x.ai/v1/api-key', bearer(k)],
  minimax: (k) => [
    'https://api.minimax.io/v1/get_voice',
    { ...bearer(k), 'content-type': 'application/json' },
    '{"voice_type":"system"}',
  ],
  bfl: (k) => ['https://api.bfl.ai/v1/credits', { 'x-key': k }],
  magnific: (k) => [
    'https://api.magnific.com/v1/ai/image-upscaler-precision-v2',
    { 'x-magnific-api-key': k },
  ],
  openrouter: (k) => ['https://openrouter.ai/api/v1/key', bearer(k)],
  moonshot: (k) => ['https://api.moonshot.ai/v1/models', bearer(k)],
  meta: (k) => ['https://api.meta.ai/v1/models', bearer(k)],
  tripo: (k) => ['https://openapi.tripo3d.ai/v3/user/balance', bearer(k)],
  meshy: (k) => ['https://api.meshy.ai/openapi/v1/balance', bearer(k)],
  heygen: (k) => [
    'https://api.heygen.com/v2/user/remaining_quota',
    { 'x-api-key': k },
  ],
};
const WRONG =
  /api.?key.{0,40}(not valid|invalid|incorrect|format)|(invalid|incorrect).{0,20}(api.?key|credential|token)|login fail|unauthori[sz]ed/i;

/** Asks provider `id` whether its key works: { ok: true | false | null,
    says }. null: it couldn't be told. Nothing is made or charged. */
export async function testKey(id) {
  const name = keyProvider(id)?.name;
  const check = Object.hasOwn(CHECKS, id) && CHECKS[id];
  if (!check)
    return {
      ok: null,
      says: `${name || 'This provider'} has no free check. The key is tried on the first run.`,
    };
  const [url, headers, body] = check(keyFor(id));
  let result;
  try {
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers,
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    // Read only to tell a wrong key; never passed on.
    const text = (await response.text()).slice(0, 4000);
    const limited = /missing_permissions/.test(text); // a working key, kept to some uses
    if (
      !limited &&
      (response.status === 401 ||
        response.status === 403 ||
        (response.status !== 404 && WRONG.test(text)))
    )
      result = { ok: false, says: `${name} didn’t accept this key.` };
    else if (
      limited ||
      response.ok ||
      response.status === 404 ||
      response.status === 429
    )
      result = { ok: true, says: 'Works' };
    else
      result = {
        ok: null,
        says: `${name} couldn’t check it just now (${response.status}).`,
      };
  } catch {
    result = { ok: null, says: `${name} didn’t answer. Try again shortly.` };
  }
  const s = saved.get(id);
  if (s && result.ok !== null) {
    s.testedAt = new Date().toISOString();
    s.ok = result.ok;
    await store.db.query(
      'update public.provider_keys set tested_at = now(), test_ok = $3 where user_id = $1 and provider = $2',
      [store.owner, id, result.ok],
    );
  }
  return result;
}

const HIDDEN = '[key hidden]';
// How providers quote a key back, its middle starred out.
const STARRED = /\b[A-Za-z0-9_-]{2,16}\*{4,}[A-Za-z0-9_-]{0,8}/g;
// A key cut short, as an error keeps only its first words, still starts as
// the key does: this many characters of one are enough to know it by.
const HEAD = 16;
/** `text` with every run in it that starts as `key` does taken out. */
function hideStarts(text, key) {
  if (key.length < HEAD + 8) return text;
  const head = key.slice(0, HEAD);
  let out = '';
  let at = 0;
  for (let i = text.indexOf(head); i !== -1; i = text.indexOf(head, at)) {
    let n = HEAD;
    while (n < key.length && text[i + n] === key[n]) n++;
    out += text.slice(at, i) + HIDDEN;
    at = i + n;
  }
  return out + text.slice(at);
}
/** `text` with every key Fil holds taken out, however it's written there:
    whole, encoded, cut short, or one half of a key made of two (id:secret). */
export function redact(text) {
  if (typeof text !== 'string' || !text) return text;
  let out = text;
  for (const id of new Set([...saved.keys(), ...fromEnv.keys()]))
    for (const key of [saved.get(id)?.key, fromEnv.get(id)]) {
      if (!key || key.length < 8) continue;
      for (const form of new Set([
        key,
        encodeURIComponent(key),
        JSON.stringify(key).slice(1, -1),
        Buffer.from(key).toString('base64').replace(/=+$/, ''),
      ]))
        if (out.includes(form)) out = out.split(form).join(HIDDEN);
      for (const part of [key, ...(key.includes(':') ? key.split(':') : [])]) {
        if (part !== key && part.length >= HEAD)
          out = out.split(part).join(HIDDEN);
        out = hideStarts(out, part);
      }
    }
  return out;
}
/** A provider's own words, safe to show: no key, whole or starred. */
export const redactError = (text) =>
  redact(String(text ?? '')).replace(STARRED, HIDDEN);

/** Keeps keys out of the log. */
export function guardLog(target = console) {
  const clean = (v) => {
    if (typeof v === 'string') return redactError(v);
    if (v instanceof Error) return redactError(v.stack || v.message);
    if (v && typeof v === 'object') {
      try {
        return JSON.parse(redactError(JSON.stringify(v)));
      } catch {
        return '[object]';
      }
    }
    return v;
  };
  const had = {};
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) {
    had[m] = target[m];
    target[m] = (...args) => had[m].apply(target, args.map(clean));
  }
  return () => Object.assign(target, had);
}
