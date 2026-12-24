import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { openTestFil } from './fil.js';

/* A provider key goes in through Settings › API keys and reaches its
   provider, and nothing else: no answer, log line, saved row or file on disk
   has it. The providers are stand-ins; nothing here uses the network. */

const canary = (name) => `${name}-canary-${randomBytes(24).toString('hex')}`;
const OPENAI = canary('sk-openai');
const BFL = canary('bfl');
const CLAUDE = canary('sk-ant');

const sent = []; // every request to the world outside
let t;
let open = true;

let turnedDown = null; // what Claude answers

/** The world outside: OpenAI takes its key; Black Forest Labs turns the run
    down, quoting the key it was sent back. */
async function outside(input, init = {}) {
  const url = String(input?.url || input);
  const headers = Object.fromEntries(new Headers(init.headers).entries());
  sent.push({
    url,
    headers,
    body: typeof init.body === 'string' ? init.body : '',
  });
  if (url.startsWith('https://api.openai.com/v1/models'))
    return Response.json({ data: [] });
  if (url.startsWith('https://api.bfl.ai/v1/credits'))
    return Response.json({ credits: 100 });
  if (url.includes('.bfl.ai/') || url.startsWith('https://api.bfl.ai/'))
    return Response.json(
      { detail: `No access for ${headers['x-key']} on this model` },
      { status: 422 },
    );
  if (url.startsWith('https://api.anthropic.com/v1/'))
    return Response.json(
      {
        type: 'error',
        error: turnedDown.error,
        request_id: 'req_made_up',
      },
      { status: turnedDown.status },
    );
  throw new Error('Not in this test: ' + url);
}

const studio = (body) => t.studio(body);
const keys = (op, more) => t.keys(op, more);
const stateOf = (reply, id) => reply.data.keys.find((k) => k.id === id);
const run = (action, more = {}) =>
  studio({
    action,
    workspaceId: t.workspace,
    medium: 'image',
    model: 'flux-3-image',
    references: [],
    ...more,
  });

const clean = (text, where) => {
  for (const key of [OPENAI, BFL, CLAUDE])
    for (const form of [
      key,
      key.slice(0, 20),
      Buffer.from(key).toString('base64').slice(0, 40),
    ])
      assert.ok(!text.includes(form), `${where} has a key in it`);
};

before(
  async () => {
    t = await openTestFil(outside);
  },
  { timeout: 600_000 },
);

after(async () => {
  if (open) await t.close();
  await rm(t.dir, { recursive: true, force: true });
});

test('a feature with no key says which one it needs', async () => {
  const r = await run('quote', { id: randomUUID(), prompt: 'A red kite' });
  assert.equal(r.status, 403);
  assert.equal(r.data.cause, 'key');
  assert.equal(r.data.provider, 'bfl');
  assert.match(
    r.data.error,
    /Black Forest Labs key\. Add it in Settings › API keys/,
  );
});

test('a key is saved, tried, and never sent back', async () => {
  const openai = await keys('save', { id: 'openai', key: `  ${OPENAI}\n` });
  assert.equal(openai.status, 200);
  assert.deepEqual(openai.data.test, { ok: true, says: 'Works' });
  assert.equal(stateOf(openai, 'openai').set, true);
  assert.equal(stateOf(openai, 'openai').last4, OPENAI.slice(-4));
  const bfl = await keys('save', { id: 'bfl', key: BFL });
  assert.equal(bfl.data.test.ok, true);

  const list = await keys('list');
  assert.deepEqual(Object.keys(list.data), ['keys']);
  for (const id of ['openai', 'bfl']) {
    const k = stateOf(list, id);
    assert.deepEqual([k.set, k.from, k.ok], [true, 'settings', true]);
    assert.equal(k.last4.length, 4);
  }
  clean(list.text, 'The list');
});

test('a key request that’s wrong or too large is refused without quoting it', async () => {
  const large = await keys('save', {
    id: 'openai',
    key: OPENAI + 'x'.repeat(9000),
  });
  assert.equal(large.status, 413);
  const spaced = await keys('save', {
    id: 'openai',
    key: `${OPENAI} and more`,
  });
  assert.equal(spaced.status, 400);
  const unknown = await keys('save', { id: 'nobody', key: OPENAI });
  assert.equal(unknown.status, 400);
  for (const r of [large, spaced, unknown]) clean(r.text, 'A refusal');
});

test('a provider quoting the key back shows it nowhere', async () => {
  // The key is in the prompt too, as someone pasting in the wrong box does.
  const body = {
    id: randomUUID(),
    prompt: `A red kite ${BFL}`,
    ar: '1:1',
    res: '1k',
  };
  const quote = await run('quote', body);
  assert.equal(quote.status, 200, quote.text);
  assert.equal(quote.data.provider, 'bfl');
  const made = await run('generate', { ...body, quote: quote.data.token });
  assert.ok(
    sent.some(
      (r) =>
        r.url.includes('bfl.ai') &&
        !r.url.endsWith('/credits') &&
        r.headers['x-key'] === BFL,
    ),
    'the run reached its provider: ' + made.text,
  );
  assert.match(made.text, /\[key hidden\]/);
  clean(made.text, 'The answer');

  const { rows } = await t.fil.db.query('select * from public.generation_jobs');
  assert.ok(rows.length > 0);
  assert.match(JSON.stringify(rows), /\[key hidden\]/);
  clean(JSON.stringify(rows), 'A saved run');
});

test('the log has no key, whole, cut short or in an error', async () => {
  console.error('Said by a provider:', new Error(`Bad key ${BFL}`), {
    headers: { 'x-key': BFL },
  });
  console.warn(`Cut short: ${OPENAI.slice(0, 30)}`);
  assert.match(t.lines.join('\n'), /Said by a provider/);
  clean(t.lines.join('\n'), 'The log');
});

test('the browser can’t read the saved row', async () => {
  const { rows } = await t.fil.db.query(
    'select provider, sealed from public.provider_keys',
  );
  assert.equal(rows.length, 2);
  for (const r of rows) clean(r.sealed, 'The sealed key');
  const asked = await t.fil.data(
    new Request(`${t.origin}/rest/v1/provider_keys?select=*`, {
      headers: { authorization: `Bearer ${t.token}` },
    }),
  );
  const got = await asked.json();
  assert.ok(
    !asked.ok || got.length === 0,
    'provider_keys is open to the browser',
  );
});

test('each key went to its own provider, and never in an address', () => {
  for (const r of sent) {
    clean(r.url, 'An address');
    const all = JSON.stringify(r.headers) + r.body;
    if (all.includes(OPENAI))
      assert.equal(new URL(r.url).host, 'api.openai.com');
    if (JSON.stringify(r.headers).includes(BFL))
      assert.match(new URL(r.url).host, /(^|\.)bfl\.ai$/);
    assert.ok(!r.body.includes(OPENAI));
  }
});

test('Settings reads what runs cost and where the work is kept', async () => {
  const usage = await studio({ action: 'usage', days: 7, tz: 'UTC' });
  assert.equal(usage.status, 200, usage.text);
  assert.ok(Array.isArray(usage.data.rows));
  const about = await studio({ action: 'about' });
  assert.equal(about.data.folder, t.dir);
});

test('removing a key brings back what it says without one', async () => {
  const gone = await keys('remove', { id: 'bfl' });
  assert.deepEqual(Object.keys(gone.data), ['keys']);
  assert.deepEqual(
    [stateOf(gone, 'bfl').set, stateOf(gone, 'bfl').last4],
    [false, null],
  );
  const r = await run('quote', { id: randomUUID(), prompt: 'A red kite' });
  assert.equal(r.data.cause, 'key');
  assert.match(r.data.error, /Add it in Settings › API keys/);
  const untested = await keys('test', { id: 'bfl' });
  assert.equal(untested.status, 400);
  assert.equal(untested.data.cause, 'key');
});

test('Claude turning a small job down is said in plain words', async () => {
  const words = () =>
    studio({
      action: 'quickWords',
      workspaceId: t.workspace,
      way: 'spell',
      text: 'A red kyte',
    });
  turnedDown = {
    status: 401,
    error: { type: 'authentication_error', message: 'invalid x-api-key' },
  };
  await keys('save', { id: 'anthropic', key: CLAUDE });
  const wrong = await words();
  assert.equal(
    wrong.data.error,
    'Claude rejected the API key. Check your key in Settings › API keys.',
  );
  turnedDown = {
    status: 400,
    error: {
      type: 'invalid_request_error',
      message: 'Your credit balance is too low to access the Anthropic API.',
    },
  };
  const empty = await words();
  assert.equal(
    empty.data.error,
    'Claude rejected the request (400): Your credit balance is too low to access the Anthropic API.',
  );
  await keys('remove', { id: 'anthropic' });
});

test('no answer had a key in it, and no file on disk does', async () => {
  clean(t.said.join('\n'), 'An answer');
  await t.close({ keep: true });
  open = false;
  const files = (
    await readdir(t.dir, { recursive: true, withFileTypes: true })
  ).filter((f) => f.isFile());
  assert.ok(files.length > 10);
  for (const f of files) {
    const body = await readFile(join(f.parentPath, f.name));
    for (const key of [OPENAI, BFL])
      for (const form of [
        key,
        Buffer.from(key).toString('base64').slice(0, 40),
      ])
        assert.ok(body.indexOf(form) === -1, `${f.name} has a key in clear`);
  }
});
