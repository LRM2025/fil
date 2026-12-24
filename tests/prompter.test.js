import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { openTestFil } from './fil.js';

/* The teleprompter hears you through ElevenLabs, which the page talks to
   itself: it gets a pass that opens one socket, never the key. */

const KEY = 'elevenlabs-canary-' + randomUUID();
const asked = [];
let t;

async function outside(input, init = {}) {
  const url = String(input?.url || input);
  const key = new Headers(init.headers).get('xi-api-key');
  if (url === 'https://api.elevenlabs.io/v1/models') return Response.json([]);
  if (url === 'https://api.elevenlabs.io/v1/single-use-token/realtime_scribe') {
    asked.push(key);
    return Response.json({ token: `pass-${asked.length}` });
  }
  throw new Error('Not in this test: ' + url);
}
const prompter = (op, more) => t.studio({ action: 'prompter', op, ...more });

before(
  async () => {
    t = await openTestFil(outside);
  },
  { timeout: 600_000 },
);
after(async () => {
  await t.close();
  await rm(t.dir, { recursive: true, force: true });
});

test('without a key it says which one it needs', async () => {
  const r = await prompter('start', { job: randomUUID() });
  assert.equal(r.status, 400);
  assert.equal(r.data.provider, 'elevenlabs');
  assert.match(r.data.error, /ElevenLabs key/);
});

test('a session gets passes, not the key, and its cost is kept', async () => {
  await t.keys('save', { id: 'elevenlabs', key: KEY });
  const job = randomUUID();
  const start = await prompter('start', { job });
  assert.deepEqual(start.data, { token: 'pass-1', block: 900 });
  assert.equal((await prompter('start', { job })).status, 409);
  assert.equal((await prompter('resume', { job })).data.token, 'pass-2');
  assert.deepEqual(asked, [KEY, KEY]);
  // An hour is claimed; it has been going for a moment.
  assert.equal((await prompter('end', { job, seconds: 3600 })).status, 200);
  assert.equal((await prompter('resume', { job })).status, 409);
  const { rows } = await t.fil.db.query(
    "select usd::float8 as usd from public.helper_costs where task = 'prompter'",
  );
  assert.equal(rows.length, 1);
  assert.ok(rows[0].usd > 0 && rows[0].usd < 0.01, `it cost ${rows[0].usd}`);
  for (const text of [...t.said, ...t.lines])
    assert.ok(!String(text).includes(KEY), 'the key got out');
});
