import { createHash, randomBytes } from 'node:crypto';
import { allItems, take, uuid } from './jobs.js';

/* Agent keys: what an MCP client sends as its Bearer token to act as the
   person who made it.
   Only a key's SHA-256 is stored; the plain key is shown once. */

export const KEY_PREFIX = 'fct_';
export const MAX_KEYS = 50;
export const hashKey = (key) => createHash('sha256').update(key).digest('hex');
export const isAgentKey = (s) =>
  typeof s === 'string' && /^fct_[A-Za-z0-9_-]{43}$/.test(s);

const COLUMNS =
  'id,name,hint,daily_credits,created_at,last_used_at,revoked_at,source';

/** The caller's keys, newest first, with what each did in the last 24
    hours, and the latest calls their agents made. */
export async function listKeys(admin, userId) {
  const keys = take(
    await admin
      .from('agent_keys')
      .select(COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50),
  );
  if (!keys.length) return { keys: [], activity: [] };
  const [today, recent] = await Promise.all([
    admin
      .from('agent_calls')
      .select('key_id,credits,job_id')
      .eq('user_id', userId)
      .gt('created_at', new Date(Date.now() - 864e5).toISOString())
      .limit(2000),
    admin
      .from('agent_calls')
      .select('key_id,client,tool,summary,credits,job_id,canvas_id,created_at')
      .eq('user_id', userId)
      // (Without one, it's a run's hold while its call goes on.)
      .not('summary', 'is', null)
      .order('created_at', { ascending: false })
      .limit(40),
  ]).then((r) => r.map(take));
  const cost = await costs(admin, [...today, ...recent]);
  const names = new Map(keys.map((k) => [k.id, k.name]));
  return {
    keys: keys.map((k) => {
      const mine = today.filter((c) => c.key_id === k.id);
      return {
        ...k,
        spent_today: mine.reduce((n, c) => n + cost(c), 0),
        calls_today: mine.length,
        client: recent.find((c) => c.key_id === k.id)?.client || null,
      };
    }),
    activity: recent.map((c) => ({
      ...c,
      credits: cost(c),
      key: names.get(c.key_id) || null,
    })),
  };
}

/** What each logged run costs, in cents: its cost once it's done, the most
    it may cost while it runs, nothing when it failed. */
async function costs(admin, calls) {
  const jobs = [...new Set(calls.map((c) => c.job_id).filter(Boolean))];
  const held = new Map();
  for (let i = 0; i < jobs.length; i += 100) {
    const { data } = await admin
      .from('run_costs')
      .select('job_id,maximum,charged,status')
      .in('job_id', jobs.slice(i, i + 100));
    for (const r of data || []) held.set(r.job_id, r);
  }
  return (c) => {
    const r = c.job_id && held.get(c.job_id);
    if (!r) return c.credits;
    if (r.status === 'refunded') return 0;
    return r.status === 'settled' ? (r.charged ?? r.maximum) : r.maximum;
  };
}

/** Throws unless `dailyCredits` is null (no cap) or 1 to 100,000. */
function checkCap(dailyCredits) {
  if (
    dailyCredits != null &&
    !(
      Number.isInteger(dailyCredits) &&
      dailyCredits >= 1 &&
      dailyCredits <= 100000
    )
  )
    throw Object.assign(new Error('A daily limit is from $0.01 to $1,000.'), {
      safe: true,
    });
}

/** Makes a key and returns it in plain text, the only time it's readable.
    `source`: 'key' when made under Agents, 'connect' when an app was
    approved in the browser (server/mcpAuth.js). */
export async function createKey(
  admin,
  userId,
  { name, dailyCredits, source = 'key' },
) {
  name = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if (!name || name.length > 60)
    throw Object.assign(new Error('Name the key in 1 to 60 characters.'), {
      safe: true,
    });
  checkCap(dailyCredits);
  const { count } = await admin
    .from('agent_keys')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('revoked_at', null);
  if (count >= MAX_KEYS)
    throw Object.assign(
      new Error(`You have ${MAX_KEYS} keys. Revoke one to make another.`),
      { safe: true },
    );
  const key = KEY_PREFIX + randomBytes(32).toString('base64url');
  const row = take(
    await admin
      .from('agent_keys')
      .insert({
        user_id: userId,
        name,
        hint: key.slice(-4),
        token_hash: hashKey(key),
        daily_credits: dailyCredits ?? null,
        source,
      })
      .select(COLUMNS)
      .single(),
  );
  return { key, row: { ...row, spent_today: 0, calls_today: 0 } };
}

export async function revokeKey(admin, userId, id) {
  if (!uuid(id)) throw Object.assign(new Error('Invalid key.'), { safe: true });
  take(
    await admin
      .from('agent_keys')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .is('revoked_at', null),
  );
  return { revoked: id };
}

/** Changes a live key's or app's daily cap (null: none). /mcp reads it on
    every call, so the next run is held to it. */
export async function setKeyCap(admin, userId, id, dailyCredits) {
  if (!uuid(id)) throw Object.assign(new Error('Invalid key.'), { safe: true });
  checkCap(dailyCredits);
  const rows = take(
    await admin
      .from('agent_keys')
      .update({ daily_credits: dailyCredits ?? null })
      .eq('id', id)
      .eq('user_id', userId)
      .is('revoked_at', null)
      .select('id'),
  );
  if (!rows?.length)
    throw Object.assign(
      new Error(
        'This key was revoked or disconnected, so it has no cap to change.',
      ),
      { safe: true },
    );
  return { id, daily_credits: dailyCredits ?? null };
}

/** The live key a Bearer token names, or null. Touches last_used_at at most
    once a minute. */
export async function keyFor(admin, token) {
  if (!isAgentKey(token)) return null;
  const { data: key, error } = await admin
    .from('agent_keys')
    .select('id,user_id,name,daily_credits,last_used_at,revoked_at')
    .eq('token_hash', hashKey(token))
    .maybeSingle();
  if (error || !key || key.revoked_at) return null;
  if (
    !key.last_used_at ||
    Date.now() - new Date(key.last_used_at).getTime() > 60000
  )
    await admin
      .from('agent_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', key.id);
  return key;
}

/** What a key's runs in the last 24 hours cost, the most each may cost counted while it runs. */
export async function spentToday(admin, keyId) {
  const since = new Date(Date.now() - 864e5).toISOString();
  const rows = await allItems(() =>
    admin
      .from('agent_calls')
      .select('credits,job_id')
      .eq('key_id', keyId)
      .gt('credits', 0)
      .gt('created_at', since),
  );
  const cost = await costs(admin, rows);
  return rows.reduce((n, r) => n + cost(r), 0);
}

// The last look at each key's limit: they go one after another.
const looks = new Map();
/** Room under key `ctx.key`'s daily limit for a run of up to `credits`:
    `{ spent }`, what's used already, when there isn't; else `{ hold }`, the
    run's most, noted as spent before the next run is looked at, so runs asked
    for at once can't each find the same room. The note waits in ctx.holds for
    the call's own line (logCall), or is settled when the call ends
    (settleHolds). Neither when the key has no limit, or the run is free. */
export async function holdCap(admin, ctx, credits, tool) {
  const { key } = ctx;
  if (!key?.daily_credits || !(credits > 0)) return {};
  const before = looks.get(key.id);
  const look = (async () => {
    await before;
    const spent = await spentToday(admin, key.id);
    if (spent + credits > key.daily_credits) return { spent };
    const row = take(
      await admin
        .from('agent_calls')
        .insert({
          key_id: key.id,
          user_id: ctx.user.id,
          client: ctx.client.slice(0, 60),
          tool,
          credits,
        })
        .select('id')
        .single(),
    );
    const hold = { id: row.id, jobId: null, ran: false };
    (ctx.holds ||= []).push(hold);
    return { hold };
  })();
  const over = look.then(
    () => {},
    () => {},
  );
  looks.set(key.id, over);
  try {
    return await look;
  } finally {
    if (looks.get(key.id) === over) looks.delete(key.id);
  }
}

/** The run `hold` is for has started, as job `jobId` when it has one: it
    counts from here, whatever the call comes to. */
export function heldRan(hold, jobId = null) {
  if (hold) Object.assign(hold, { ran: true, jobId });
}

/** A call's holds once it's over: those whose run started and that no line
    of its own took stay, with their job; the rest go. */
export async function settleHolds(admin, ctx) {
  for (const hold of ctx?.holds?.splice(0) || []) {
    const rows = admin.from('agent_calls');
    const { error } = await (
      hold.ran ? rows.update({ job_id: hold.jobId }) : rows.delete()
    ).eq('id', hold.id);
    if (error) console.warn('Could not settle an agent call', error.message);
  }
}

/** Records one tool call. Best effort: a call never fails for its log. */
export async function logCall(admin, ctx, entry) {
  if (!ctx.key) return;
  // The line of a run whose cost was held (holdCap) is that note's.
  const at = (ctx.holds || []).findIndex(
    (h) => entry.credits && h.ran && h.jobId === (entry.jobId || null),
  );
  const hold = at < 0 ? null : ctx.holds.splice(at, 1)[0];
  const rows = admin.from('agent_calls');
  const row = {
    key_id: ctx.key.id,
    user_id: ctx.user.id,
    client: ctx.client.slice(0, 60),
    tool: entry.tool,
    workspace_id: entry.workspaceId || null,
    canvas_id: entry.canvasId || null,
    job_id: entry.jobId || null,
    credits: entry.credits || 0,
    summary: entry.summary ? String(entry.summary).slice(0, 300) : null,
  };
  const { error } = hold
    ? await rows.update(row).eq('id', hold.id)
    : await rows.insert(row);
  if (error) console.warn('Could not log an agent call', error.message);
}
