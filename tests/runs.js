import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openTestFil } from './fil.js';
import { pretend } from './providers.js';

/* Fil for tests of what runs cost: opened on pretend providers whose answers
   a test can change, with runs held and read back as Usage counts them. */

// What claudeSays' answers use.
export const USED = { input: 10_000, output: 5000 };

/** Claude's answer to every request: `text`, stopped for `stop`. */
export function claudeSays({ stop = 'end_turn', text = '{}', sent = [] } = {}) {
  return async (url, init) => {
    if (!url.startsWith('https://api.anthropic.com/v1/messages')) return null;
    const asked = JSON.parse(init.body);
    sent.push(asked);
    const usage = { input_tokens: USED.input, output_tokens: USED.output };
    const message = {
      id: 'msg_test',
      type: 'message',
      role: 'assistant',
      model: asked.model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { ...usage, output_tokens: 1 },
    };
    if (!asked.stream)
      return Response.json({
        ...message,
        content: [{ type: 'text', text }],
        stop_reason: stop,
        usage,
      });
    const events = [
      { type: 'message_start', message },
      {
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'text', text: '' },
      },
      {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text },
      },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'message_delta',
        delta: { stop_reason: stop, stop_sequence: null },
        usage,
      },
      { type: 'message_stop' },
    ];
    return new Response(
      events
        .map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
        .join(''),
      { headers: { 'content-type': 'text/event-stream' } },
    );
  };
}

export const ok = ({ data, error }) => {
  assert.equal(error, null, error?.message);
  return data;
};
/** Opens Fil with keys for the providers of `keys`. Returns { t, admin,
    canvas } and what the tests use, below. */
export async function openRuns(keys) {
  let answer = null;
  const t = await openTestFil(
    async (input, init) =>
      (await answer?.(String(input?.url || input), init)) ||
      pretend(input, init),
  );
  for (const id of keys)
    await t.keys('save', { id, key: `pretend-${id}-${'k'.repeat(24)}` });
  const { adminClient } = await import('../server/jobs.js');
  const admin = adminClient();
  const canvas = randomUUID();
  ok(
    await admin.from('canvases').insert({
      id: canvas,
      workspace_id: t.workspace,
      name: 'Board',
      created_by: t.fil.owner,
    }),
  );
  /** A run started for up to `cost` cents; `model`'s, waiting to go. */
  async function held(cost = 100, model = 'x', more = {}) {
    const id = randomUUID();
    ok(
      await admin.rpc('reserve_paid_generation', {
        job_id: id,
        w: t.workspace,
        p: null,
        u: t.fil.owner,
        medium_name: 'video',
        model_name: model,
        prompt_text: 'x',
        cost,
        source: 'personal',
        fingerprint: id,
      }),
    );
    ok(
      await admin
        .from('generation_jobs')
        .update({ status: 'queued', ...more })
        .eq('id', id),
    );
    return id;
  }
  /** How run `id` ended: { status, error, usd, cost } in cents, as Usage and
    a key's limit count it. */
  async function ended(id) {
    const { rows } = await t.fil.db.query(
      `select j.status, j.error, j.credits, (j.usage->>'usd')::float as usd,
       case when c.status = 'refunded' then 0 else coalesce(c.charged, c.maximum) end as cost
     from public.generation_jobs j join public.run_costs c on c.job_id = j.id
     where j.id = $1`,
      [id],
    );
    const { credits, ...run } = rows[0];
    assert.equal(credits, run.cost, 'the run says what was counted');
    return run;
  }
  const spentInAll = async () =>
    Number(
      (
        await t.fil.db.query(
          `select coalesce(sum(cents), 0) as cents from public.spending($1, now() - interval '1 day', 'UTC')`,
          [t.fil.owner],
        )
      ).rows[0].cents,
    );
  /** What agent key `name` spent today, in cents. */
  async function spentOf(name) {
    const { spentToday } = await import('../server/agentKeys.js');
    const { rows } = await t.fil.db.query(
      'select id from public.agent_keys where name = $1',
      [name],
    );
    return spentToday(admin, rows[0].id);
  }
  /** A file in the library: its id. */
  async function keep(kind, name, type, body, ms) {
    const path = `${t.workspace}/${randomUUID()}/${name}`;
    ok(
      await admin.storage
        .from('library')
        .upload(path, body, { contentType: type }),
    );
    return ok(
      await admin
        .from('assets')
        .insert({
          workspace_id: t.workspace,
          name,
          kind,
          storage_path: path,
          mime_type: type,
          size_bytes: body.length,
          created_by: t.fil.owner,
          duration_ms: ms,
        })
        .select('id')
        .single(),
    ).id;
  }
  /** A node on the canvas: its id. */
  async function put(content) {
    const id = randomUUID();
    ok(
      await admin.from('canvas_items').insert({
        id,
        canvas_id: canvas,
        workspace_id: t.workspace,
        created_by: t.fil.owner,
        content: { x: 0, y: 0, w: 320, z: 1, ...content },
      }),
    );
    return id;
  }

  /** Agent key `name`, which may spend `cents` a day: its `use(tool, args)`,
    a tool's answer ({ bad, text }), and `spent()`, what it spent today. */
  async function agent(name, cents) {
    const made = await t.studio({
      action: 'createAgentKey',
      name,
      dailyCredits: cents,
    });
    const auth = /fct_[\w-]{43}/.exec(made.text)[0];
    let n = 0;
    const call = (tool, args) => ({
      jsonrpc: '2.0',
      id: ++n,
      method: 'tools/call',
      params: { name: tool, arguments: args },
    });
    const said = ({ result }) => ({
      bad: !!result.isError,
      text: result.content.map((c) => c.text || '').join('\n'),
    });
    return {
      use: async (tool, args = {}) =>
        said((await t.ask('/mcp', call(tool, args), { auth })).data),
      /** The answers to `calls` ([tool, args] each), sent as one batch. */
      batch: async (calls) =>
        (
          await t.ask(
            '/mcp',
            calls.map((c) => call(...c)),
            { auth },
          )
        ).data.map(said),
      spent: () => spentOf(name),
    };
  }
  return {
    t,
    admin,
    canvas,
    held,
    ended,
    spentInAll,
    spentOf,
    keep,
    put,
    agent,
    /** The test's own answer to a request, before the pretend providers' (null: theirs). */
    answer: (fn) => {
      answer = fn;
    },
  };
}
