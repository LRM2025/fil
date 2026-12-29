import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { mp4Of } from './mediaBytes.js';
import { picture, tone } from './providers.js';
import { USED, claudeSays, ok, openRuns } from './runs.js';

/* An agent key's daily limit (server/agentKeys.js): the most a run may cost
   is held before the next one is looked at, so runs asked for together keep
   to it, and everything an agent can spend on counts. The providers are
   pretend. */

let w, t, admin, canvas;
before(async () => {
  w = await openRuns([
    'anthropic',
    'cleanvoice',
    'elevenlabs',
    'ideogram',
    'openai',
  ]);
  ({ t, admin, canvas } = w);
});
after(() => w.t.close());

const idIn = ({ text }) => /\[([0-9a-f]{8}-[0-9a-f-]{27})\]/.exec(text)[1];
/** The cents in a price an answer gives: "$0.12". */
const centsIn = (text) => Math.round(100 * /\$(\d+\.\d\d)/.exec(text)[1]);
const limit = async (name, cents) =>
  ok(
    await admin
      .from('agent_keys')
      .update({ daily_credits: cents })
      .eq('name', name),
  );
/** Agent key `name`'s lines, oldest first. */
const lines = async (name) =>
  (
    await t.fil.db.query(
      `select c.tool, c.credits, c.job_id, c.summary from public.agent_calls c
       join public.agent_keys k on k.id = c.key_id where k.name = $1 order by c.id`,
      [name],
    )
  ).rows;
const paid = async (name) => (await lines(name)).filter((l) => l.credits > 0);

test('runs asked for together keep to the limit', async () => {
  const name = 'Together';
  const { use, batch, spent } = await w.agent(name, 1000);
  const make = async (i) => {
    const prompt = idIn(
      await use('add_prompt', { canvas_id: canvas, text: `Bottle ${i}` }),
    );
    return idIn(
      await use('add_node', {
        canvas_id: canvas,
        kind: 'image',
        model: 'ideogram-4.5',
        inputs: [prompt],
      }),
    );
  };
  const nodes = [];
  for (let i = 0; i < 9; i++) nodes.push(await make(i));
  const run = (node_id, max_cents = 500) => ({
    canvas_id: canvas,
    node_id,
    max_cents,
  });
  const priced = await use('generate', run(nodes[0], 0));
  const each = centsIn(priced.text);
  assert.ok(each > 0, priced.text);
  assert.deepEqual(await paid(name), [], 'a price holds nothing');

  // Room for three of them, and one cent short of a fourth.
  await limit(name, each * 4 - 1);
  const all = [
    ...(
      await Promise.all([
        batch(nodes.slice(0, 5).map((n) => ['generate', run(n)])),
        ...nodes.slice(5).map((n) => use('generate', run(n))),
      ])
    ).flat(),
  ];
  const ran = all.filter((a) => /^Generating/.test(a.text));
  const no = all.filter((a) => a.bad && /would go over/.test(a.text));
  assert.equal(ran.length, 3, all.map((a) => a.text).join('\n'));
  assert.equal(no.length, 6);
  // What's used is never more than what ran.
  for (const a of no)
    assert.ok(centsIn(a.text.split(' a day and ')[1]) <= each * 3, a.text);
  // A line for each run, with its job, and none for those refused.
  const rows = await paid(name);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.job_id && r.summary));
  assert.ok((await spent()) <= each * 3);
});

test('the 3D agent keeps to the limit', async () => {
  const name = 'Models';
  const { use } = await w.agent(name, 30);
  const glb = await w.keep(
    '3d',
    'fox.glb',
    'model/gltf-binary',
    await readFile(
      new URL('../public/templates/3d/char-fox.glb', import.meta.url),
    ),
  );
  const node_id = await w.put({ type: 'asset', name: 'Fox', assetId: glb });
  const edit = (max_cents) =>
    use('edit_model', {
      canvas_id: canvas,
      node_id,
      prompt: 'Add a campfire',
      max_cents,
    });
  const over = await edit(300);
  assert.equal(over.bad, true, over.text);
  assert.match(over.text, /may spend \$0\.30 a day.*would go over/);
  const { content } = ok(
    await admin
      .from('canvas_items')
      .select('content')
      .eq('id', node_id)
      .single(),
  );
  assert.equal(content.agentRuns, undefined, 'no run waits on the node');
  assert.deepEqual(await paid(name), []);
});

test('captions and a cleaned voice count toward the limit', async () => {
  const name = 'Editor';
  const { use, spent } = await w.agent(name, 10_000);
  const film = await w.keep(
    'video',
    'talk.mp4',
    'video/mp4',
    mp4Of(120, { talk: true }),
    120_000,
  );
  const node = await w.put({ type: 'asset', name: 'Talk', assetId: film });
  const cut = `Cut ${randomUUID().slice(0, 8)}`;
  const made = await use('make_video', {
    canvas_id: canvas,
    node_ids: [node],
    name: cut,
  });
  assert.equal(made.bad, false, made.text);
  const movie = ok(
    await admin
      .from('canvas_items')
      .select('id,content')
      .eq('canvas_id', canvas),
  ).find((r) => r.content.type === 'movie' && r.content.name === cut).id;
  const captions = (max_cents) =>
    use('edit_video', {
      canvas_id: canvas,
      node_id: movie,
      commands: [{ op: 'captions', generate: true }],
      max_cents,
    });
  const priced = await captions(0);
  assert.match(priced.text, /nothing made/);
  assert.equal(await spent(), 0);
  await captions(500);
  const [line] = await paid(name);
  assert.ok(line?.job_id && line.summary, JSON.stringify(await lines(name)));
  const heard = await spent();
  assert.ok(heard > 0);

  const sound = await w.keep(
    'audio',
    'take.wav',
    'audio/wav',
    tone(120),
    120_000,
  );
  const take = await w.put({
    type: 'asset',
    name: 'Take',
    assetId: sound,
    rec: { of: 'mic' },
  });
  const clean = () =>
    use('update_node', {
      canvas_id: canvas,
      node_id: take,
      clean_now: true,
      max_cents: 500,
    });
  // Nothing more fits: it isn't started.
  await limit(name, heard);
  const over = await clean();
  assert.equal(over.bad, true, over.text);
  assert.match(over.text, /so cleaning at .* would go over/);
  assert.equal((await paid(name)).length, 1);
  await limit(name, 10_000);
  const cleaned = await clean();
  assert.equal(cleaned.bad, false, cleaned.text);
  const rows = await paid(name);
  assert.equal(rows.length, 2);
  assert.ok(rows[1].job_id && rows[1].summary);
  assert.ok((await spent()) > heard);
});

test('Claude looking for several things at once is held once, and counted at what it used', async () => {
  const { tokenUsd } = await import('../server/models.js');
  const cost = tokenUsd('claude-sonnet-5-6', USED) * 100;
  const name = 'Finds';
  const { use, spent } = await w.agent(name, 5);
  const image = await w.keep(
    'image',
    'desk.png',
    'image/png',
    await picture('Desk'),
  );
  const node_id = await w.put({ type: 'asset', name: 'Desk', assetId: image });
  const find = (...what) =>
    use('edit_image', {
      canvas_id: canvas,
      node_id,
      prompt: 'Make it red',
      areas: what.map((x) => ({ find: x })),
      max_cents: 0,
    });
  const sent = [];
  w.answer(claudeSays({ stop: 'refusal', sent }));
  const over = await find('the cup', 'the lamp', 'the pen');
  assert.match(over.text, /up to \$0\.06, would go over/);
  assert.equal(sent.length, 0, 'nothing was asked');
  await limit(name, 1000);
  assert.equal((await find('the cup', 'the lamp', 'the pen')).bad, true);
  w.answer(null);
  assert.equal(sent.length, 3);
  assert.equal(await spent(), Math.ceil(cost * 3));
  assert.equal((await paid(name)).length, 1);
});

test('a call that fails before its run starts gives back what it held', async () => {
  const { holdCap, heldRan, logCall, settleHolds, spentToday } =
    await import('../server/agentKeys.js');
  await w.agent('Held', 100);
  const key = ok(
    await admin
      .from('agent_keys')
      .select('id,name,daily_credits')
      .eq('name', 'Held')
      .single(),
  );
  const call = () => ({
    key,
    user: { id: t.fil.owner },
    client: 'Test',
    holds: [],
  });
  const one = call();
  assert.ok((await holdCap(admin, one, 60, 'generate')).hold);
  assert.deepEqual(await holdCap(admin, call(), 60, 'generate'), { spent: 60 });
  // One that fits still runs beside one that didn't.
  const small = call();
  const { hold } = await holdCap(admin, small, 40, 'generate');
  assert.ok(hold);
  await settleHolds(admin, one);
  assert.equal(await spentToday(admin, key.id), 40);
  // Started, it stays, whether or not the call got to say so.
  heldRan(hold);
  await settleHolds(admin, small);
  assert.equal(await spentToday(admin, key.id), 40);
  // And its own line takes the note's place.
  const said = call();
  heldRan((await holdCap(admin, said, 50, 'edit_model')).hold);
  await logCall(admin, said, { tool: 'edit_model', credits: 50, summary: 'x' });
  await settleHolds(admin, said);
  assert.equal(await spentToday(admin, key.id), 90);
  assert.equal((await lines('Held')).length, 2);
  // Nothing to hold: a free run, or a key with no limit.
  const free = call();
  assert.deepEqual(await holdCap(admin, free, 0, 'generate'), {});
  free.key = { ...key, daily_credits: null };
  assert.deepEqual(await holdCap(admin, free, 500, 'generate'), {});
});

test('every run of a busy day is counted', async () => {
  const { spentToday } = await import('../server/agentKeys.js');
  await w.agent('Busy', 2000);
  const { id } = ok(
    await admin.from('agent_keys').select('id').eq('name', 'Busy').single(),
  );
  await t.fil.db.query(
    `insert into public.agent_calls(key_id, user_id, client, tool, credits, summary)
     select $1, $2, 'Test', 'generate', 1, 'x' from generate_series(1, 1500)`,
    [id, t.fil.owner],
  );
  assert.equal(await spentToday(admin, id), 1500);
});
